import assert from 'node:assert/strict';
import { compareImages,diffPrompt,comparisonTags,applyComparisonSelection } from '../public/image-compare.js';
import { createDefaultGenerationState } from '../public/generation-state.js';

const tags=diffPrompt('sky, 1.2::cloud, mountain::, forest, sky, {blue}', 'sky, mountain, 1.2::cloud::, river, 1.5::sky::, blue');
assert.deepEqual(tags.rows.map(r=>r.status),['same','same','weight','removed','weight','weight','added']);
assert.equal(tags.rows.find(r=>r.a?.text===' mountain')?.a?.weight??tags.rows.find(r=>r.a?.text==='mountain').a.weight,1.2);
assert.equal(comparisonTags('{flower, leaf}')[1].weight,1.05);
assert.equal(diffPrompt(null,'sky').unknown,true);
assert.equal(diffPrompt(null,'sky').rows[0].status,'unknown');
assert.equal(diffPrompt('','sky').rows[0].status,'added');
assert.equal(diffPrompt('sky','').rows[0].status,'removed');
const A={width:832,height:1216,seed:123,params_json:JSON.stringify({
  model:'nai-diffusion-4-5-full',prompt:'sky, forest',negativePrompt:'lowres',params:{width:832,height:1216,steps:28,scale:5,qualityToggle:true},
  characters:[{enabled:true,promptTags:[{text:'blue hair',weight:1}],ucTags:[],centers:[{x:.2,y:.5}]}],v4Options:{useCoords:true}
})};
const B={width:832,height:1216,seed:456,params_json:JSON.stringify({
  model:'nai-diffusion-4-5-full',prompt:'forest, river',negativePrompt:'lowres',params:{width:832,height:1216,steps:32,scale:6},
  apiPayload:{model:'nai-diffusion-4-5-full',input:'forest, river',parameters:{steps:32,scale:6,v4_prompt:{caption:{base_caption:'forest, river',char_captions:[{char_caption:'1.2::blue hair::',centers:[{x:.8,y:.5}]}]},use_coords:true},v4_negative_prompt:{caption:{base_caption:'lowres',char_captions:[{char_caption:''}]}}}}
})};
const diff=compareImages(A,B);
assert.equal(diff.fields.find(f=>f.id==='params.steps').status,'changed');
assert.equal(diff.fields.find(f=>f.id==='params.qualityToggle').status,'unknown');
assert.equal(diff.fields.find(f=>f.id==='params.qualityToggle').b.value,null);
assert.equal(diff.sections.find(s=>s.id==='role:0:positive').rows[0].status,'weight');
assert.equal(diff.roles[0].status,'changed');
const absent=compareImages({params_json:'{}',params:{model:'not-real'}},B);
assert.equal(absent.fields.find(f=>f.id==='model').status,'unknown','do not use corrected/default state when raw data is missing');
assert.equal(absent.sections[0].unknown,true);
assert.equal(absent.roleCounts[0],null);
const state=createDefaultGenerationState();state.groups.misc=[{id:'keep',text:'forest',weight:1,enabled:true}];state.groups.style=[{id:'artist',text:'artist:sample',weight:1,enabled:true}];
state.negativePrompt='lowres';state.seed=2;
let id=0;
const next=applyComparisonSelection(state,[
  {kind:'parameter',path:'params.steps',value:32},
  {kind:'parameter',path:'seed',value:456},
  {kind:'tag',section:'positive',tag:{text:'forest',weight:1.5}},
  {kind:'tag',section:'positive',tag:{text:'river',weight:1}},
  {kind:'tag',section:'negative',tag:{text:'lowres',weight:1.2}},
  {kind:'position',index:0,positions:[{x:.8,y:.5}]},
  {kind:'tag',section:'role:0:positive',tag:{text:'blue hair',weight:1.2}}
],'misc',{newId:()=>String(++id)});
assert.equal(next.params.steps,32);assert.equal(next.seedMode,'fixed');assert.equal(next.seed,456);
assert.equal(next.groups.misc[0].id,'keep');assert.equal(next.groups.misc[0].weight,1.5);assert.equal(next.groups.misc.length,2);
assert.deepEqual(next.groups.style,state.groups.style);assert.equal(next.negativePrompt,'1.2::lowres::');
assert.equal(next.characters[0].promptTags[0].text,'blue hair');assert.equal(state.groups.misc[0].weight,1,'original never mutated');
assert.equal(next.v4Options.useCoords,true);assert.deepEqual(next.characters[0].centers,[{x:.8,y:.5}]);
assert.throws(()=>applyComparisonSelection(state,[{kind:'parameter',path:'provider',value:'other'}],'misc'),/不可应用/);
state.imageWorkflow.mode='inpaint';state.imageWorkflow.maskImage={source:'asset',id:'mask'};
assert.throws(()=>applyComparisonSelection(state,[{kind:'parameter',path:'params.width',value:1024}],'misc'),/Mask/);
state.referenceControl.mode='vibe';assert.throws(()=>applyComparisonSelection(state,[{kind:'parameter',path:'model',value:'nai-diffusion-5-full'}],'misc'),/不兼容/);
console.log('image compare: weighted bundles, duplicate tags, existing/unknown metadata, character positions, selective apply and state protection passed');
