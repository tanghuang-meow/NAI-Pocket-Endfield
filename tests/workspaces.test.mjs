import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { APP_SCHEMA } from '../service/storage/schema.js';
import { WORKSPACE_SCHEMA,createWorkspacesStore } from '../service/storage/workspaces.js';
import { createWorkspacesService } from '../service/workspaces.js';
import { runSteps } from '../service/port-flow.js';
import { executeAndroidSql } from '../app/tests/android-sqlite-statements.mjs';

const db=new DatabaseSync(':memory:');
executeAndroidSql(db,APP_SCHEMA.replace(WORKSPACE_SCHEMA,''));
db.prepare('INSERT INTO snippets VALUES(?,?,?,?,?,?)').run('existing','保留片段','style','["artist:fixture"]',1,1);
executeAndroidSql(db,APP_SCHEMA);
const transaction=program=>{
  db.exec('BEGIN');
  try{const result=runSteps(program());db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
};
let serial=0;
const service=createWorkspacesService({store:createWorkspacesStore(db,transaction),clock:{now:()=>serial},ids:{next:()=>`item${++serial}`}});
const ref={source:'asset',id:'a'.repeat(24)};
const draft={prompt:'',negativePrompt:'no text',characters:[{id:'A',enabled:false,centers:[{x:.2,y:.9}],promptTags:[{text:'hat',weight:1.2}]}],
  groups:{misc:[]},imageWorkflow:{baseImage:ref,maskImage:ref,mode:'inpaint'},referenceControl:{mode:'vibe',vibes:[{vibeKey:'b'.repeat(64),strength:.6,informationExtracted:1}],precise:[{image:ref,type:'costume'}]},
  provider:'relay-a',officialAccountId:'internal',apiKey:'do not retain'};
const a=(await service.bootstrap({data:draft})).item;
assert.equal(a.data.prompt,'');
assert.equal(a.data.characters[0].enabled,false);
assert.equal(a.data.imageWorkflow.maskImage.id,ref.id);
assert.equal(a.data.referenceControl.vibes[0].vibeKey,'b'.repeat(64));
assert.equal(a.data.referenceControl.precise[0].type,'costume');
assert.ok(!('provider' in a.data)&&!('officialAccountId' in a.data)&&!('apiKey' in a.data));
assert.equal(db.prepare('SELECT name FROM snippets WHERE id=?').get('existing').name,'保留片段');
const b=(await service.create({name:'另一项',data:{prompt:'different'},activate:true,fromId:a.id,fromData:{...draft,prompt:'before switch'},expectedRevision:a.revision})).item;
assert.equal((await service.bootstrap({data:{prompt:'ignored'}})).item.id,b.id);
assert.equal((await service.get(a.id)).data.prompt,'before switch');
await assert.rejects(service.switch({fromId:b.id,targetId:a.id,fromData:{prompt:'not committed'},expectedRevision:b.revision+1}),{status:409});
assert.equal((await service.list()).activeId,b.id);
assert.equal((await service.get(b.id)).data.prompt,'different');
const snapshot=await service.snapshot(b.id,{kind:'manual',label:'存档',data:{prompt:'older'}});
const restored=await service.restore(b.id,{snapshotId:snapshot.id,currentData:{prompt:'unsaved'},expectedRevision:b.revision});
assert.equal(restored.data.prompt,'older');
const recovery=(await service.listSnapshots(b.id)).items.find(item=>item.kind==='restore');
assert.equal((await service.getSnapshot(b.id,recovery.id)).data.prompt,'unsaved');
await assert.rejects(async()=>service.remove(b.id),{status:409});
await service.remove(a.id);
assert.equal((await service.list()).items.length,1);
db.close();
console.log('PASS workspace migration, active-state isolation, revision conflicts, snapshots, and redaction.');
