import { tokenizePrompt, parseTagToken, formatTag } from '../public/prompt-utils.js';

// A disposable projection. Writes invalidate it without copying snapshots.
export const GALLERY_INDEX_SCHEMA = `
CREATE TABLE IF NOT EXISTS gallery_filter_index (
  id TEXT PRIMARY KEY, ready INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL DEFAULT '',
  role_text TEXT NOT NULL DEFAULT '', artist_text TEXT NOT NULL DEFAULT '', positive_text TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_gallery_filter_pending ON gallery_filter_index(id) WHERE ready=0;
CREATE INDEX IF NOT EXISTS idx_gallery_filter_model ON gallery_filter_index(model,id) WHERE ready=1;
CREATE TRIGGER IF NOT EXISTS gallery_filter_insert AFTER INSERT ON images BEGIN INSERT OR REPLACE INTO gallery_filter_index(id) VALUES (new.id); END;
CREATE TRIGGER IF NOT EXISTS gallery_filter_update AFTER UPDATE OF prompt,params_json,kind ON images BEGIN INSERT OR REPLACE INTO gallery_filter_index(id) VALUES (new.id); END;
CREATE TRIGGER IF NOT EXISTS gallery_filter_delete AFTER DELETE ON images BEGIN DELETE FROM gallery_filter_index WHERE id=old.id; END;
`;

export const gallerySearchText = value => String(value ?? '').normalize('NFKC').toLowerCase()
  .replace(/_+/g,' ').replace(/\s+/g,' ').trim();
export const gallerySearchTerms = value => [...new Set(String(value || '').slice(0,160).split(/[,，]/)
  .map(gallerySearchText).filter(Boolean))].slice(0,8);

function list(text) {
  try { const parsed=JSON.parse(text);return Array.isArray(parsed)?parsed.slice(0,24):null; }
  catch { return null; }
}
function words(prompt,depth=0) {
  if(typeof prompt!=='string'||!prompt||depth>5)return [];
  return tokenizePrompt(prompt).flatMap(token=>{
    const tag=parseTagToken(token);
    return tag.bundle&&tag.text!==token&&tokenizePrompt(tag.text).length>1?words(tag.text,depth+1):tag.text?[tag.text]:[];
  });
}
const tagText = tags => Array.isArray(tags)?tags.filter(tag=>tag?.enabled!==false).map(tag=>typeof tag==='string'?tag:formatTag(tag)).join(', '):'';
const indexText = tokens => [...new Set(tokens.map(gallerySearchText).filter(Boolean))].join(' , ').slice(0,48000);

function project(row) {
  const roles=(list(row.roles)||[]).filter(role=>role&&role.enabled!==false);
  const sentRoles=list(row.sent_roles);
  const roleWords=[],positive=words(row.sent_prompt??row.prompt);
  for(let i=0;i<(sentRoles?.length??roles.length);i++){
    const role=roles[i],prompt=sentRoles?sentRoles[i]?.char_caption:role?.prompt||tagText(role?.promptTags);
    const terms=words(prompt);
    if(role?.name)roleWords.push(role.name);
    roleWords.push(...terms);positive.push(...terms);
  }
  const artists=positive.filter(term=>/^artist\s*:/i.test(term)).map(term=>term.replace(/^artist\s*:\s*/i,''));
  if(row.rotation_artist)artists.push(row.rotation_artist);
  const model=String(row.model||row.request_model||'').trim().slice(0,100);
  return [row.id,model,indexText(roleWords),indexText(artists),indexText(positive)];
}

const LIMIT=48;
const fragment = (path,length) => `CASE WHEN json_valid(i.params_json) THEN substr(json_extract(i.params_json,'${path}'),1,${length}) END`;
const select=`SELECT f.id,substr(i.prompt,1,48000) AS prompt,
  ${fragment('$.model',100)} AS model,${fragment('$.apiPayload.model',100)} AS request_model,
  ${fragment('$.apiPayload.input',48000)} AS sent_prompt,
  ${fragment('$.characters',96000)} AS roles,
  ${fragment('$.apiPayload.parameters.v4_prompt.caption.char_captions',96000)} AS sent_roles,
  CASE WHEN i.kind='rotation' AND json_valid(j.request_json) THEN substr(json_extract(j.request_json,'$.experiment.artist'),1,160) END AS rotation_artist
  FROM gallery_filter_index f JOIN images i ON i.id=f.id LEFT JOIN jobs j ON j.id=i.job_id
  WHERE f.ready=0 ORDER BY f.id LIMIT ?`;

export function createGalleryIndex({db,serial,delay=()=>new Promise(resolve=>setTimeout(resolve,0))}) {
  let building=null,initialized=false;
  async function build() {
    if(!initialized)await serial(async()=>{
      const ready=await db.prepare("SELECT value FROM app_state WHERE key='gallery_filter_index_v1'").get();
      if(!ready){
        await db.prepare('INSERT OR IGNORE INTO gallery_filter_index(id) SELECT id FROM images').run();
        await db.prepare("INSERT OR IGNORE INTO app_state(key,value) VALUES ('gallery_filter_index_v1','1')").run();
      }
      initialized=true;
    });
    for(;;){
      const updated=await serial(async()=>{
        const rows=await db.prepare(select).all(LIMIT);
        if(!rows.length)return 0;
        await db.prepare(`INSERT INTO gallery_filter_index(id,model,role_text,artist_text,positive_text,ready)
          VALUES ${rows.map(()=>'(?,?,?,?,?,1)').join(',')}
          ON CONFLICT(id) DO UPDATE SET model=excluded.model,role_text=excluded.role_text,artist_text=excluded.artist_text,positive_text=excluded.positive_text,ready=1`).run(...rows.flatMap(project));
        return rows.length;
      });
      if(!updated)return;
      // Release the database and UI event loop between bounded batches.
      await delay();
    }
  }
  return { ready(){ if(!building)building=build().finally(()=>{building=null;});return building; } };
}
