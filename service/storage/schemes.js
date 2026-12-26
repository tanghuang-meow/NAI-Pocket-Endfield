import { flow } from '../port-flow.js';
import { defaultInspirationTarget, inspirationContentKey, inspirationTags } from '../../public/inspiration-state.js';

// Additive migration: the existing snippets table stays the one source of
// truth for content. Legacy installations need no destructive rewrite.
export const SNIPPET_DETAILS_SCHEMA = `CREATE TABLE IF NOT EXISTS snippet_details (
  snippet_id TEXT PRIMARY KEY REFERENCES snippets(id) ON DELETE CASCADE,
  content_kind TEXT NOT NULL DEFAULT 'tags' CHECK(content_kind IN ('tags','text')),
  target TEXT NOT NULL DEFAULT 'misc',
  note TEXT NOT NULL DEFAULT '',
  favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
  preview_asset_id TEXT REFERENCES input_assets(id) ON DELETE SET NULL,
  content_key TEXT
);
CREATE INDEX IF NOT EXISTS idx_snippet_details_favorite ON snippet_details(favorite);
CREATE INDEX IF NOT EXISTS idx_snippet_details_content ON snippet_details(content_key);
`;
const joinedSnippet = `SELECT s.*,d.content_kind,d.target,d.note,d.favorite,
  CASE WHEN a.id IS NULL THEN NULL ELSE d.preview_asset_id END AS preview_asset_id
  FROM snippets s LEFT JOIN snippet_details d ON d.snippet_id=s.id
  LEFT JOIN input_assets a ON a.id=d.preview_asset_id`;
function matchingContent(rows, record, excluding='') {
  const key=inspirationContentKey(record.kind,record.target,record.tags);
  return rows.find(row=>{
    if(row.id===excluding)return false;
    try{return inspirationContentKey(row.content_kind||'tags',row.target||defaultInspirationTarget(row.category),inspirationTags(JSON.parse(row.tags_json)))===key;}
    catch{return false;}
  });
}
const storageError=(status,message)=>Object.assign(new Error(message),{status});
// The row ports retain SQLite column names so a native SQLite adapter can use
// the same storage contract. Atomic commands keep SQL and transactions here.
export function createSchemesStore(db, transaction) {
  return {
    listSchemes: flow(function* () {
      return (yield db.prepare(`
        SELECT s.*, CASE WHEN i.id IS NULL THEN 0 ELSE 1 END AS cover_exists
        FROM schemes s
        LEFT JOIN images i ON i.id=s.cover_image_id
        ORDER BY s.is_default DESC, s.updated_at DESC
      `).all());
    }),

    getScheme: flow(function* (id) {
      return (yield db.prepare('SELECT * FROM schemes WHERE id=?').get(id));
    }),

    createScheme: flow(function* ({ name, data, requestedCover, makeDefault }, { now, nextId }) {
      if ((yield db.prepare('SELECT id FROM schemes WHERE name=?').get(name))) return null;
      requestedCover = String(requestedCover || '').trim();
      const coverImageId = requestedCover && (yield db.prepare('SELECT id FROM images WHERE id=?').get(requestedCover)) ? requestedCover : null;
      const timestamp = now();
      const id = nextId();
      (yield transaction(function* () {
        if (makeDefault) (yield db.prepare('UPDATE schemes SET is_default=0').run());
        (yield db.prepare(`
          INSERT INTO schemes(id,name,data_json,is_default,cover_image_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?)
        `).run(id, name, JSON.stringify(data), makeDefault ? 1 : 0, coverImageId, timestamp, timestamp));
      }));
      return { id, name, isDefault: makeDefault, coverImageId };
    }),

    updateScheme: flow(function* ({ id, name, data, row, replaceCover, requestedCover, makeDefault }, { now }) {
      let coverImageId = row.cover_image_id || null;
      if (replaceCover) {
        coverImageId = requestedCover && (yield db.prepare('SELECT id FROM images WHERE id=?').get(requestedCover)) ? requestedCover : null;
      }
      (yield transaction(function* () {
        if (makeDefault) (yield db.prepare('UPDATE schemes SET is_default=0').run());
        (yield db.prepare('UPDATE schemes SET name=?,data_json=?,is_default=?,cover_image_id=?,updated_at=? WHERE id=?')
          .run(name, JSON.stringify(data), makeDefault ? 1 : row.is_default, coverImageId, now(), id));
      }));
    }),

    deleteScheme: flow(function* (id) {
      return Number((yield db.prepare('DELETE FROM schemes WHERE id=?').run(id)).changes);
    }),

    listSnippets: flow(function* () {
      return (yield db.prepare('SELECT * FROM snippets ORDER BY category, updated_at DESC').all());
    }),

    saveSnippet: flow(function* ({ name, category, tags }, { now, nextId }) {
      const timestamp = now();
      const existing = (yield db.prepare('SELECT id FROM snippets WHERE name=?').get(name));
      const id = existing?.id || nextId();
      yield transaction(function*(){
        (yield db.prepare(`
          INSERT INTO snippets(id,name,category,tags_json,created_at,updated_at) VALUES (?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,tags_json=excluded.tags_json,updated_at=excluded.updated_at
        `).run(id, name, category, JSON.stringify(tags), timestamp, timestamp));
        if(existing)yield db.prepare("UPDATE snippet_details SET content_kind='tags',content_key=NULL WHERE snippet_id=?").run(id);
      });
      return { created: !existing, data: { id, name } };
    }),

    deleteSnippet: flow(function* (id) {
      return yield transaction(function*(){
        yield db.prepare('DELETE FROM snippet_details WHERE snippet_id=?').run(id);
        return Number((yield db.prepare('DELETE FROM snippets WHERE id=?').run(id)).changes);
      });
    }),

    listInspirations: flow(function* ({query,category,favoriteOnly,sort,limit,offset}) {
      const filters=[],values=[];
      if(query){
        filters.push("(instr(lower(s.name),lower(?))>0 OR instr(lower(s.category),lower(?))>0 OR instr(lower(COALESCE(d.note,'')),lower(?))>0 OR instr(lower(s.tags_json),lower(?))>0)");
        values.push(query,query,query,query);
      }
      if(category){filters.push('s.category=?');values.push(category);}
      if(favoriteOnly)filters.push('d.favorite=1');
      const where=filters.length?` WHERE ${filters.join(' AND ')}`:'';
      const order=sort==='name'?'s.name COLLATE NOCASE ASC,s.id ASC':sort==='oldest'?'s.created_at ASC,s.id ASC':'s.updated_at DESC,s.id DESC';
      const total=(yield db.prepare(`SELECT count(*) AS total FROM snippets s LEFT JOIN snippet_details d ON d.snippet_id=s.id${where}`).get(...values)).total;
      const categories=(yield db.prepare('SELECT DISTINCT category FROM snippets ORDER BY category COLLATE NOCASE').all()).map(row=>row.category);
      return {total,categories,rows:yield db.prepare(`${joinedSnippet}${where} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...values,limit,offset)};
    }),

    getInspiration: flow(function* (id) {return yield db.prepare(`${joinedSnippet} WHERE s.id=?`).get(id);}),

    saveInspiration: flow(function* (record,{now,nextId}) {
      return yield transaction(function*(){
        const rows=yield db.prepare(`${joinedSnippet} WHERE d.content_key IS NULL OR d.content_key=?`).all(record.contentKey);
        const duplicate=matchingContent(rows,record);
        if(duplicate)return {duplicate:true,id:duplicate.id,name:duplicate.name};
        if(yield db.prepare('SELECT id FROM snippets WHERE lower(name)=lower(?)').get(record.name))throw storageError(409,'已有同名灵感，请换一个名称。');
        if((yield db.prepare('SELECT count(*) AS count FROM snippets').get()).count>=10000)throw storageError(400,'灵感库最多保存 10000 条记录。');
        if(record.previewAssetId&&!(yield db.prepare('SELECT id FROM input_assets WHERE id=?').get(record.previewAssetId)))throw storageError(400,'预览图片不存在，请重新选择。');
        const id=nextId(),at=now();
        yield db.prepare('INSERT INTO snippets(id,name,category,tags_json,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(id,record.name,record.category,JSON.stringify(record.tags),at,at);
        yield db.prepare('INSERT INTO snippet_details(snippet_id,content_kind,target,note,favorite,preview_asset_id,content_key) VALUES (?,?,?,?,?,?,?)').run(id,record.kind,record.target,record.note,record.favorite?1:0,record.previewAssetId,record.contentKey);
        return {id,name:record.name,duplicate:false};
      });
    }),

    updateInspiration: flow(function* (id,record,{now}) {
      return yield transaction(function*(){
        if(!(yield db.prepare('SELECT id FROM snippets WHERE id=?').get(id)))throw storageError(404,'灵感已不存在。');
        if(yield db.prepare('SELECT id FROM snippets WHERE id<>? AND lower(name)=lower(?)').get(id,record.name))throw storageError(409,'已有同名灵感，请换一个名称。');
        const rows=yield db.prepare(`${joinedSnippet} WHERE d.content_key IS NULL OR d.content_key=?`).all(record.contentKey);
        const duplicate=matchingContent(rows,record,id);
        if(duplicate)throw storageError(409,`相同内容已存在于「${duplicate.name}」。原记录未修改。`);
        if(record.previewAssetId&&!(yield db.prepare('SELECT id FROM input_assets WHERE id=?').get(record.previewAssetId)))throw storageError(400,'预览图片不存在，请重新选择。');
        yield db.prepare('UPDATE snippets SET name=?,category=?,tags_json=?,updated_at=? WHERE id=?').run(record.name,record.category,JSON.stringify(record.tags),now(),id);
        yield db.prepare(`INSERT INTO snippet_details(snippet_id,content_kind,target,note,favorite,preview_asset_id,content_key) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT(snippet_id) DO UPDATE SET content_kind=excluded.content_kind,target=excluded.target,note=excluded.note,favorite=excluded.favorite,preview_asset_id=excluded.preview_asset_id,content_key=excluded.content_key`)
          .run(id,record.kind,record.target,record.note,record.favorite?1:0,record.previewAssetId,record.contentKey);
        return {ok:true,id};
      });
    }),

    manageInspirations: flow(function* ({ids,action,value},{now}) {
      return yield transaction(function*(){
        const getState=function* (id){
          return {snippet:yield db.prepare('SELECT * FROM snippets WHERE id=?').get(id),
            detail:yield db.prepare('SELECT * FROM snippet_details WHERE snippet_id=?').get(id)};
        };
        const before=[];
        for(const id of ids){
          const state=yield* getState(id);
          if(!state.snippet)throw storageError(404,'部分灵感已不存在，请刷新后重试。');
          before.push(state);
        }
        for(const {snippet:row} of before){
          if(action==='delete'){
            yield db.prepare('DELETE FROM snippet_details WHERE snippet_id=?').run(row.id);
            yield db.prepare('DELETE FROM snippets WHERE id=?').run(row.id);
          }else if(action==='category'){
            // Create the detail row first, so moving a legacy category does
            // not silently change its original destination.
            yield db.prepare('INSERT INTO snippet_details(snippet_id,target) VALUES (?,?) ON CONFLICT(snippet_id) DO NOTHING').run(row.id,defaultInspirationTarget(row.category));
            yield db.prepare('UPDATE snippets SET category=?,updated_at=? WHERE id=?').run(value,now(),row.id);
          }else{
            yield db.prepare(`INSERT INTO snippet_details(snippet_id,target,favorite) VALUES (?,?,?) ON CONFLICT(snippet_id) DO UPDATE SET favorite=excluded.favorite`)
              .run(row.id,defaultInspirationTarget(row.category),value?1:0);
            yield db.prepare('UPDATE snippets SET updated_at=? WHERE id=?').run(now(),row.id);
          }
        }
        const after=[];
        for(const id of ids)after.push(yield* getState(id));
        return {ok:true,count:ids.length,before,after};
      });
    }),

    undoInspirations:flow(function* ({before,after}) {
      return yield transaction(function*(){
        for(let i=0;i<before.length;i++){
          const {id,name}=before[i].snippet;
          const snippet=yield db.prepare('SELECT * FROM snippets WHERE id=?').get(id);
          const detail=yield db.prepare('SELECT * FROM snippet_details WHERE snippet_id=?').get(id);
          if(JSON.stringify({snippet,detail})!==JSON.stringify(after[i])||
            (!snippet&&(yield db.prepare('SELECT id FROM snippets WHERE name=? COLLATE NOCASE').get(name))))
            throw storageError(409,'这些灵感后来又有修改，无法直接撤销。');
        }
        for(const {snippet:s,detail:d} of before){
          yield db.prepare(`INSERT INTO snippets(id,name,category,tags_json,created_at,updated_at) VALUES(?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET category=excluded.category,updated_at=excluded.updated_at`).run(s.id,s.name,s.category,s.tags_json,s.created_at,s.updated_at);
          yield db.prepare('DELETE FROM snippet_details WHERE snippet_id=?').run(s.id);
          if(d)yield db.prepare('INSERT INTO snippet_details(snippet_id,content_kind,target,note,favorite,preview_asset_id,content_key) VALUES(?,?,?,?,?,?,?)')
            .run(d.snippet_id,d.content_kind,d.target,d.note,d.favorite,d.preview_asset_id,d.content_key);
        }
        return {ok:true,count:before.length};
      });
    }),

    exportBackup: flow(function* ({ includeArtistPreferences = false } = {}) {
      const schemes = (yield db.prepare('SELECT name,data_json,is_default,created_at,updated_at FROM schemes ORDER BY updated_at DESC').all());
      const snippets = (yield db.prepare('SELECT name,category,tags_json,created_at,updated_at FROM snippets ORDER BY updated_at DESC').all());
      const artistPreferences = includeArtistPreferences ? (yield db.prepare('SELECT artist,favorite,note FROM artist_preferences ORDER BY artist').all()) : undefined;
      return { schemes, snippets, ...(includeArtistPreferences ? { artistPreferences } : {}) };
    }),

    importBackup: flow(function* ({ schemes, snippets, now, artistPreferences }, { nextId }) {
      (yield transaction(function* () {
        for (const item of schemes) {
          const id = (yield db.prepare('SELECT id FROM schemes WHERE name=?').get(item.name))?.id || nextId();
          (yield db.prepare(`
            INSERT INTO schemes(id,name,data_json,is_default,created_at,updated_at) VALUES (?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json,updated_at=excluded.updated_at
          `).run(id, item.name, JSON.stringify(item.data), 0, now, now));
        }
        for (const item of snippets) {
          const id = (yield db.prepare('SELECT id FROM snippets WHERE name=?').get(item.name))?.id || nextId();
          (yield db.prepare(`
            INSERT INTO snippets(id,name,category,tags_json,created_at,updated_at) VALUES (?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET category=excluded.category,tags_json=excluded.tags_json,updated_at=excluded.updated_at
          `).run(id, item.name, item.category, JSON.stringify(item.tags), now, now));
          yield db.prepare("UPDATE snippet_details SET content_kind='tags',content_key=NULL WHERE snippet_id=?").run(id);
        }
        for (const item of artistPreferences || []) {
          (yield db.prepare(`INSERT INTO artist_preferences(artist,favorite,note,updated_at) VALUES (?,?,?,?)
            ON CONFLICT(artist) DO UPDATE SET favorite=excluded.favorite,note=excluded.note,updated_at=excluded.updated_at`)
            .run(item.artist, item.favorite ? 1 : 0, item.note, now));
        }
      }));
    })
  };
}
