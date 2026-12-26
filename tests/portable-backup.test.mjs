import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { APP_SCHEMA } from '../service/storage/schema.js';
import { createPortableBackup,parsePortableBackup } from '../service/portable-backup.js';
import { runSteps } from '../service/port-flow.js';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=new Map(),sessions=new Map(),images=new Set();
let exported=null,failCopy=false,registryCalls=0;
function port(db,settings) {
  return createPortableBackup({
    db, serial:op=>op(),clock:{now:()=>101},ids:{next:randomUUID},
    async transaction(program){
      db.exec('BEGIN');
      try{await runSteps(program());db.exec('COMMIT');}
      catch(error){db.exec('ROLLBACK');throw error;}
    },
    files:{async stat(path){return {isFile:files.has(path)};},async readText(path){return files.get(path).toString();},async remove(path){files.delete(path);}},
    preferences:{read:()=>settings,write:value=>Object.assign(settings,value)},
    archive:{
      async build(id,manifest,entries){
        const data=new Map(entries.map(({entry,path})=>[entry,files.get(path)]));
        assert.ok([...data.values()].every(Boolean));
        sessions.set(id,{manifest,data});return {path:id,bytes:200};
      },
      async export(id){exported=sessions.get(id);return true;},
      async clear(id){
        sessions.delete(id);
        for(const path of files.keys())if(path.startsWith(`backup-exchange/${id}/`))files.delete(path);
      },
      async pick(){
        const id=randomUUID(),dir=`backup-exchange/${id}/`;
        sessions.set(id,exported);
        const all=[['manifest.json',Buffer.from(exported.manifest)],...exported.data];
        files.set(dir+'manifest.json',Buffer.from(exported.manifest));
        files.set(dir+'checksums.txt',Buffer.from(all.map(([name,bytes])=>`${hash(bytes)} ${bytes.length} ${name}`).join('\n')));
        return {id,bytes:200};
      },
      async copy(id,moves){
        if(failCopy)throw new Error('simulated disk full');
        for(const {entry,path} of moves){assert.equal(files.has(path),false);files.set(path,sessions.get(id).data.get(entry));}
      }
    },
    async registerMedia(result){registryCalls++;for(const id of result.imageIds)images.add(id);}
  });
}
const schema=()=>{const db=new DatabaseSync(':memory:');db.exec(APP_SCHEMA);return db;};
const src=schema(),target=schema(),other=schema();
const media=Buffer.from('synthetic only'),digest=hash(media),from=randomUUID(),existing=randomUUID(),work=randomUUID();
src.prepare('INSERT INTO input_assets VALUES(?,?,?,?,?,?,?,?,?)').run(from,'fixture.png','fixture','image/png',64,64,media.length,digest,1);
target.prepare('INSERT INTO input_assets VALUES(?,?,?,?,?,?,?,?,?)').run(existing,'dedup.png','dedup','image/png',64,64,media.length,digest,1);
files.set('input-assets/fixture.png',media);files.set('input-assets/dedup.png',media);
const data=JSON.stringify({negativePrompt:'synthetic blocks',provider:'private-relay',officialAccountId:'DO-NOT-EXPORT',token:'DO-NOT-EXPORT',
  imageWorkflow:{baseImage:{source:'asset',id:from}},groups:{misc:[{text:'fixture'}]},
  referenceControl:{mode:'vibe',vibes:[{image:{source:'asset',id:from},strength:.4,informationExtracted:1}]}});
src.prepare('INSERT INTO creation_workspaces VALUES(?,?,?,?,?,?,?)').run(work,'实验',data,from,1,1,1);
src.prepare('INSERT INTO creation_workspace_snapshots VALUES(?,?,?,?,?,?)').run('snapshot',work,'存档','manual',data,1);
src.prepare("INSERT INTO creation_workspace_state VALUES ('active',?)").run(work);
src.prepare('INSERT INTO vibe_cache_entries VALUES(?,?,?,?,?)').run(digest,'nai-diffusion-4-5-full','1','fixture.bin',1);
files.set('vibe-cache/fixture.bin',Buffer.from([1,2,3]));
src.prepare('INSERT INTO jobs(id,batch_id,position,status,request_json,seed,initiated_at,created_at) VALUES(?,?,?,?,?,?,?,?)').run('job','batch',1,'completed','{"apiKey":"DO-NOT-EXPORT"}',22,1,1);
src.prepare('INSERT INTO images(id,job_id,batch_id,original_name,thumb_name,mime,width,height,bytes,thumb_bytes,prompt,negative_prompt,params_json,seed,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run('image','job','batch','fixture.png','fixture.webp','image/png',64,64,media.length,media.length,'synthetic','',data,22,1);
src.prepare('INSERT INTO gallery_folder_members VALUES(?,?)').run('image','default-art');
files.set('originals/fixture.png',media);files.set('thumbnails/fixture.webp',media);
const settings={'nai-pocket-theme':'rose-night','nai-pocket-skin':'aurora','nai-pocket-key':'DO-NOT-EXPORT','nai-pocket-generation-route':'DO-NOT-EXPORT'};
const restorePrefs={'nai-pocket-theme':'dark','nai-pocket-skin':'folio'};
const exportPort=port(src,settings),restorePort=port(target,restorePrefs);
assert.equal((await exportPort.export(['workspaces','gallery','preferences'])).saved,true);
assert.doesNotMatch(exported.manifest,/DO-NOT-EXPORT|private-relay|fixture\.png/);
assert.throws(()=>parsePortableBackup(exported.manifest.replace('"version":1','"version":99')),/不兼容/);
await restorePort.open();
failCopy=true;
await assert.rejects(restorePort.restore(['workspaces','gallery'],'keep'),/simulated disk full/);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM images').get().n,0);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM creation_workspaces').get().n,0);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM jobs').get().n,0);
assert.equal(registryCalls,0);
failCopy=false;
await restorePort.restore(['workspaces','gallery'],'keep');
assert.equal(JSON.parse(target.prepare('SELECT data_json FROM creation_workspaces').get().data_json).imageWorkflow.baseImage.id,existing);
assert.equal(target.prepare('SELECT cover_asset_id FROM creation_workspaces').get().cover_asset_id,existing);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM input_assets').get().n,1);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM vibe_cache_entries').get().n,1);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM creation_workspace_state').get().n,0);
assert.equal(target.prepare('SELECT folder_id FROM gallery_folder_members').get().folder_id,'default-art');
assert.equal(restorePrefs['nai-pocket-theme'],'dark');assert.ok(images.has('image'));
assert.equal(restorePrefs['nai-pocket-skin'],'folio','data-only restore preserves current skin');
await restorePort.open();await restorePort.restore(['gallery','workspaces','preferences'],'keep');
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM images').get().n,1);
assert.equal(target.prepare('SELECT COUNT(*) AS n FROM creation_workspace_snapshots').get().n,1);
assert.equal(restorePrefs['nai-pocket-theme'],'rose-night');
assert.equal(restorePrefs['nai-pocket-skin'],'aurora','explicit preference restore applies the saved skin');
const legacy=JSON.parse(exported.manifest);
delete legacy.preferences['nai-pocket-skin'];
legacy.preferences['nai-pocket-theme']='light';
exported.manifest=JSON.stringify(legacy);
await restorePort.open();
const legacyReport=await restorePort.restore(['preferences'],'keep');
assert.equal(legacyReport.added,0);
assert.equal(legacyReport.preferencesRestored,1);
assert.equal(restorePrefs['nai-pocket-theme'],'light');
assert.equal(restorePrefs['nai-pocket-skin'],'aurora','a pre-skin backup never resets the current skin');
const selective=port(other,{});
await selective.open();await selective.restore(['gallery'],'copy');
assert.equal(other.prepare('SELECT COUNT(*) AS n FROM images').get().n,1);
assert.equal(other.prepare('SELECT COUNT(*) AS n FROM creation_workspaces').get().n,0);
await exportPort.export(['preferences']);
await restorePort.open();
assert.equal((await restorePort.restore(['preferences'],'keep')).preferencesRestored,2);
const readOnlyPrefs=port(target,Object.freeze({}));
await readOnlyPrefs.open();
const failedPrefs=await readOnlyPrefs.restore(['preferences'],'keep');
assert.equal(failedPrefs.preferencesSkipped,true);
assert.equal(failedPrefs.preferencesRestored,undefined);
await port(src,{}).export(['preferences']);
await restorePort.open();
assert.equal((await restorePort.restore(['preferences'],'keep')).preferencesRestored,0);
src.prepare('INSERT INTO booru_saved_tags VALUES (?,?,?,?,?)').run('saved-tag','artist','fixture_artist','示例画师',1);
src.prepare('INSERT INTO booru_saved_posts VALUES (?,?,?,?)').run('123',from,JSON.stringify({
  id:'123',rating:'g',original:true,tags:{artist:['fixture_artist'],general:['sky'],character:[],copyright:[],meta:[]}
}),1);
await exportPort.export(['inspiration']);
const old = JSON.parse(exported.manifest);
delete old.tables.booru_saved_tags;
delete old.tables.booru_saved_posts;
assert.deepEqual(parsePortableBackup(JSON.stringify(old)).tables.booru_saved_posts, [], 'older inspiration backup still imports');
await restorePort.open();
await restorePort.restore(['inspiration'],'keep');
assert.equal(target.prepare('SELECT asset_id FROM booru_saved_posts').get().asset_id, existing);
assert.equal(target.prepare('SELECT translation FROM booru_saved_tags').get().translation, '示例画师');
await restorePort.open();
await restorePort.restore(['inspiration'],'copy');
assert.equal(target.prepare('SELECT count(*) AS n FROM booru_saved_posts').get().n, 1);
for(const db of [src,target,other])db.close();
console.log('PASS local backup: explicit data allowlist, selection, file deduplication, reference remapping, duplicates, and rollback on disk failure.');
