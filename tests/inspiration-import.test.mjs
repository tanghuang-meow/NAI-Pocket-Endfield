import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { APP_SCHEMA } from '../service/storage/schema.js';
import { SNIPPET_DETAILS_SCHEMA,createSchemesStore } from '../service/storage/schemes.js';
import { createSchemesService } from '../service/schemes.js';
import { createPngInspector } from '../service/inspect-png.js';
import { createDefaultGenerationState } from '../public/generation-state.js';
import { selectiveFields,mergeSelectiveState,readOtherMetadata } from '../public/selective-import.js';
import { inspirationText,applyInspirationsToState } from '../public/inspiration-state.js';
import { runSteps } from '../service/port-flow.js';
import { extractStandardImageMetadata } from '../public/png-metadata.js';
import { makePngFixture } from './png-metadata-fixtures.mjs';

const db=new DatabaseSync(':memory:');
db.exec(APP_SCHEMA.replace(SNIPPET_DETAILS_SCHEMA,''));
db.prepare('INSERT INTO snippets VALUES(?,?,?,?,?,?)').run('before','旧片段','scene','["forest"]',1,1);
db.exec(APP_SCHEMA);
let i=0;
const tx=program=>{
  db.exec('BEGIN');
  try{const result=runSteps(program());db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
};
const service=createSchemesService({store:createSchemesStore(db,tx),clock:{now:()=>++i},ids:{next:()=>`test-${++i}`},sanitizeState:x=>x});
assert.deepEqual((await service.listSnippets())[0].tags,['forest']);
assert.equal((await service.listInspirations()).items[0].target,'scene');
assert.equal((await service.saveInspiration({name:'duplicate',category:'test',target:'scene',tags:['forest']})).id,'before');
assert.match(inspirationText(['artist:fixture']),/artist:fixture/);
const item=await service.saveInspiration({name:'自然语言',kind:'text',text:'A forest, with distant lights',note:'cinematic',category:'构图',favorite:true});
assert.equal((await service.listInspirations({q:'cinematic',favorite:'1'})).items[0].id,item.id);
await assert.rejects(service.manageInspirations({ids:[item.id,'not-found'],action:'delete'}),{status:404});
assert.equal((await service.listInspirations({favorite:'1'})).total,1);
await service.manageInspirations({ids:['before'],action:'category',value:'空镜'});
assert.equal((await service.listInspirations({category:'空镜'})).items[0].target,'scene');
const deleted=await service.manageInspirations({ids:['before'],action:'delete'});
assert.equal((await service.listInspirations({category:'空镜'})).total,0);
await service.undoInspirations({undoId:deleted.undoId});
assert.equal((await service.listInspirations({category:'空镜'})).items[0].id,'before');
const state=createDefaultGenerationState();
const natural=(await service.listInspirations({favorite:'1'})).items[0];
const result=applyInspirationsToState(state,[natural,natural],{target:'misc',newId:()=> 'tag'});
assert.equal(result.added,1);assert.equal(result.skipped,1);assert.equal(state.groups.misc.length,0);
assert.equal(result.groups.misc[0].text,'A forest, with distant lights');
assert.equal(result.groups.misc[0].bundle,true);
db.close();

const a1111='portrait\nNegative prompt: blur\nSteps: 24, Sampler: Euler a, CFG scale: 6, Seed: 0, Size: 512x768, Model: example';
const graph={
  1:{class_type:'CLIPTextEncode',inputs:{text:'unconnected'}},
  2:{class_type:'CLIPTextEncode',inputs:{text:'correct'}},
  3:{class_type:'CLIPTextEncode',inputs:{text:'negative'}},
  4:{class_type:'EmptyLatentImage',inputs:{width:768,height:512}},
  5:{class_type:'KSampler',inputs:{positive:['2',0],negative:['3',0],latent_image:['4',0],steps:32,cfg:6,seed:42}}
};
assert.equal(readOtherMetadata({prompt:JSON.stringify(graph)}).prompt,'correct');
assert.equal(readOtherMetadata({prompt:JSON.stringify({...graph,6:graph[5]})}).prompt,undefined);
assert.equal(readOtherMetadata({parameters:a1111}).params.height,768);
const {inspectNovelAiPng}=createPngInspector({extractStandardImageMetadata,extractStealthMetadata:async()=>null});
const fixture=entries=>makePngFixture({width:64,height:64,rgba:Buffer.alloc(64*64*4,127),entries:entries.map(([key,value])=>({key,value,type:'tEXt'}))});
const info=await inspectNovelAiPng(fixture([['parameters',a1111]]),{alternateFormats:true});
assert.equal(info.alternate.format,'A1111');
const fields=selectiveFields(info,state);
assert.equal(fields.find(row=>row.key==='seed').value,0);
assert.equal(fields.find(row=>row.key==='params.sampler').value,null);
assert.equal(fields.find(row=>row.key==='params.width').value,512);
const next=mergeSelectiveState(state,state,['seed','params.width'], 'replace',fields);
assert.equal(next.seedMode,'fixed');assert.equal(next.params.width,512);assert.equal(next.params.height,state.params.height);
const nai=await inspectNovelAiPng(fixture([['Software','NovelAI'],['Comment','{"steps":19,"prompt":"forest","seed":7}']]),{alternateFormats:true});
const naiFields=selectiveFields(nai,{...state,params:{...state.params,...nai.params}});
assert.equal(naiFields.find(row=>row.key==='params.steps').value,19);
assert.equal(naiFields.find(row=>row.key==='params.width').value,null);
assert.equal(naiFields.find(row=>row.key==='model').value,null);
assert.throws(()=>mergeSelectiveState(state,state,['model'],'replace',naiFields),/已有记录/);
console.log('PASS inspiration migration, deduplication and atomic management; file format evidence and selective import preserve unknown fields.');
