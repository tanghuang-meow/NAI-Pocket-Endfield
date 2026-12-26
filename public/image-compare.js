import { tokenizePrompt,parseTagToken,formatTag } from './prompt-utils.js';
import { NAI_MODEL_IDS,characterLimitForModel,supportsCharacterPrompt,supportsPreciseReference,supportsVibeTransfer } from './model-utils.js';

const own=(obj,key)=>obj!=null&&Object.hasOwn(obj,key);
const value=(obj,key)=>own(obj,key)&&obj[key]!==undefined&&obj[key]!==null?obj[key]:null;
const string=x=>typeof x==='string'?x:null;
const scalar=x=>typeof x==='number'&&Number.isFinite(x)||typeof x==='string'||typeof x==='boolean'?x:null;
const known=x=>x!==null&&x!==undefined;
const keyOf=t=>String(t).trim().replace(/\s+/g,' ').toLowerCase();
const rounded=n=>Number(n.toFixed(6));

// Compare the effective weight of each member of a weighted bundle. Reuse the
// editor's grammar, and leave unrecognised natural-language syntax intact.
export function comparisonTags(raw,weight=1,depth=0) {
  if(typeof raw!=='string')return null;
  const result=[];
  for(const token of tokenizePrompt(raw)){
    const tag=parseTagToken(token),effective=rounded(weight*tag.weight);
    if(depth<8&&tag.bundle&&tokenizePrompt(tag.text).length>1){
      result.push(...comparisonTags(tag.text,effective,depth+1));continue;
    }
    if(tag.text)result.push({text:tag.text,key:keyOf(tag.text),weight:effective,raw:formatTag({text:tag.text,weight:effective,enabled:true})});
  }
  return result;
}

// Match by name, keeping duplicates and preferring identical weights. Unknown
// input is not an empty string and must never be presented as a mass deletion.
export function diffPrompt(a,b) {
  const left=comparisonTags(a),right=comparisonTags(b);
  if(!left||!right)return {unknown:true,rows:[...(left||[]).map(a=>({status:'unknown',a,b:null})),...(right||[]).map(b=>({status:'unknown',a:null,b}))]};
  const byKey=new Map();
  right.forEach((tag,i)=>{if(!byKey.has(tag.key))byKey.set(tag.key,[]);byKey.get(tag.key).push(i);});
  const paired=new Map(),used=new Set();
  left.forEach((tag,i)=>{const j=byKey.get(tag.key)?.find(j=>!used.has(j)&&Math.abs(tag.weight-right[j].weight)<.000001);if(j!==undefined){paired.set(i,j);used.add(j);}});
  left.forEach((tag,i)=>{if(paired.has(i))return;const j=byKey.get(tag.key)?.find(j=>!used.has(j));if(j!==undefined){paired.set(i,j);used.add(j);}});
  const rows=left.map((a,i)=>{const b=right[paired.get(i)]||null;return {a,b,status:!b?'removed':Math.abs(a.weight-b.weight)>=.000001?'weight':'same'};});
  right.forEach((b,i)=>{if(!used.has(i))rows.push({a:null,b,status:'added'});});
  return {unknown:false,rows};
}

const PARAMS=[
  ['width','宽度','width'],['height','高度','height'],['steps','Steps','steps'],['scale','CFG','scale'],
  ['sampler','采样器','sampler'],['noiseSchedule','噪声计划','noise_schedule'],['cfgRescale','CFG Rescale','cfg_rescale'],
  ['qualityToggle','自动 Quality',null],['ucPreset','UC 预设',null],['preferBrownian','Brownian','prefer_brownian'],
  ['sm','SMEA','sm'],['smDyn','SMEA Dyn','sm_dyn'],['deliberateEulerAncestralBug','Euler 兼容模式','deliberate_euler_ancestral_bug'],
  ['varietyBoost','Variety+','skip_cfg_above_sigma'],['nativeAlpha','原生透明','straight_alpha'],['furryMode','Furry',null],
  ['effort','Effort',null]
];
function recordedState(image){
  // getImage supplies an unmodified serialized snapshot as well as the
  // restoration-friendly effective state. Comparison must use the original.
  if(typeof image?.params_json==='string'){try{return JSON.parse(image.params_json)||{};}catch{return {};}}
  return image?.params&&typeof image.params==='object'?image.params:{};
}
function charText(tags){return Array.isArray(tags)?tags.filter(t=>t?.enabled!==false).map(formatTag).filter(Boolean).join(', '):null;}
function charactersOf(state,sent){
  const pos=sent?.v4_prompt?.caption?.char_captions,neg=sent?.v4_negative_prompt?.caption?.char_captions;
  if(Array.isArray(pos)){
    return pos.map((c,i)=>({positive:string(c?.char_caption),negative:Array.isArray(neg)?string(neg[i]?.char_caption):null,
      positions:sent.v4_prompt?.use_coords===true?value(c,'centers'):sent.v4_prompt?.use_coords===false?'AI 自动':null}));
  }
  if(!Array.isArray(state.characters))return null;
  return state.characters.filter(c=>c?.enabled!==false).map(c=>({positive:charText(c.promptTags),negative:charText(c.ucTags),
    positions:state.v4Options?.useCoords===true?value(c,'centers'):state.v4Options?.useCoords===false?'AI 自动':null}));
}
function describe(image){
  const state=recordedState(image),sent=state?.apiPayload?.parameters,params=state.params;
  const rows=[];
  const add=(id,label,x,apply=null,source='快照')=>rows.push({id,label,value:scalar(x),apply:known(x)?apply:null,source});
  add('outputWidth','成图宽度',value(image,'width'),null,'成图');add('outputHeight','成图高度',value(image,'height'),null,'成图');
  const model=string(state.model);
  add('model','编辑器模型',model,NAI_MODEL_IDS.includes(model)?{path:'model',value:model}:null);
  add('requestModel','实际请求模型',string(state.apiPayload?.model),null,'请求');
  const seed=scalar(value(image,'seed'))??scalar(value(sent,'seed'))??scalar(value(state,'seed'));
  add('seed','Seed',seed,typeof seed==='number'?{path:'seed',value:seed}:null,'记录');
  for(const [id,label,wire] of PARAMS){
    const actual=wire?scalar(value(sent,wire)):null,saved=scalar(value(params,id));
    const hasActual=known(actual);
    add('params.'+id,label,hasActual?actual:saved,known(saved)?{path:'params.'+id,value:saved}:null,hasActual?'请求':'快照');
    // A changed request value may differ from saved editor value (e.g. inpainting);
    // only allow applying exactly what is displayed when they agree.
    const row=rows.at(-1);if(hasActual&&saved!==actual||id==='furryMode')row.apply=null;
  }
  for(const [id,label] of [['useCoords','角色位置引导'],['useOrder','角色顺序'],['negativeUseOrder','角色负面顺序'],['legacyUc','Legacy UC']]){
    const v=scalar(value(state.v4Options,id));add('v4Options.'+id,label,v,typeof v==='boolean'?{path:'v4Options.'+id,value:v}:null);
  }
  add('action','生成方式',string(state.apiPayload?.action)??string(state.imageWorkflow?.mode),null,known(state.apiPayload?.action)?'请求':'快照');
  for(const [id,label] of [
    ['n_samples','请求张数'],['extra_noise_seed','Extra Noise Seed'],['image_format','请求图片格式'],
    ['dynamic_thresholding','Dynamic Thresholding'],['params_version','参数版本'],
    ['add_original_image','叠加原图'],['upscaled_enhance','Max Enhance'],
    ['controlnet_strength','ControlNet 强度'],['controlnet_model','ControlNet 模型']
  ])add('request.'+id,label,value(sent,id),null,'请求');
  for(const [id,label,wire] of [['strength','图生图强度','strength'],['noise','图生图噪声','noise'],['colorCorrect','颜色校正','color_correct']]){
    const actual=value(sent,wire)??value(sent?.img2img,wire);
    const saved=state.imageWorkflow?.mode==='img2img'||state.imageWorkflow?.mode==='inpaint'?value(state.imageWorkflow,id):null;
    add('workflow.'+id,label,actual??saved,null,known(actual)?'请求':'快照');
  }
  add('referenceMode','参考方式',string(state.referenceControl?.mode));
  const ref=state.referenceControl;
  if(ref?.mode==='vibe'&&Array.isArray(ref.vibes))add('referenceSummary','参考参数',JSON.stringify(ref.vibes.map(x=>({strength:x.strength,informationExtracted:x.informationExtracted}))));
  else if(ref?.mode==='precise'&&Array.isArray(ref.precise))add('referenceSummary','参考参数',JSON.stringify(ref.precise.map(x=>({type:x.type,strength:x.strength,fidelity:x.fidelity}))));
  else add('referenceSummary','参考参数',ref?.mode==='none'?'无':null);
  const positive=string(sent?.v4_prompt?.caption?.base_caption)??string(sent?.prompt)??string(state.apiPayload?.input)??string(state.prompt);
  const negative=string(sent?.v4_negative_prompt?.caption?.base_caption)??string(sent?.negative_prompt)??string(state.negativePrompt);
  return {rows,positive,negative,characters:charactersOf(state,sent),promptSource:sent?'实际请求优先':'已保存快照'};
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export function compareImages(a,b){
  const A=describe(a),B=describe(b),fields=A.rows.map((left,i)=>{
    const right=B.rows[i];return {id:left.id,label:left.label,a:left,b:right,status:!known(left.value)||!known(right.value)?'unknown':same(left.value,right.value)?'same':'changed'};
  });
  const sections=[{id:'positive',label:'全局正向',a:A.positive,b:B.positive},{id:'negative',label:'全局负向',a:A.negative,b:B.negative}];
  const roles=[];
  for(let i=0;i<Math.max(A.characters?.length||0,B.characters?.length||0);i++){
    const ca=A.characters?.[i],cb=B.characters?.[i];
    const missing=(characters,c)=>characters===null?null:c??{positive:'',negative:'',positions:null};
    const left=missing(A.characters,ca),right=missing(B.characters,cb);
    sections.push({id:`role:${i}:positive`,label:`角色 ${i+1} · 正向`,a:left?.positive??null,b:right?.positive??null},
      {id:`role:${i}:negative`,label:`角色 ${i+1} · 负向`,a:left?.negative??null,b:right?.negative??null});
    roles.push({id:i+1,a:left?.positions??null,b:right?.positions??null,status:!known(left?.positions)||!known(right?.positions)?'unknown':same(left.positions,right.positions)?'same':'changed'});
  }
  return {fields,sections:sections.map(s=>({...s,...diffPrompt(s.a,s.b)})),roles,roleCounts:[A.characters?.length??null,B.characters?.length??null],sources:[A.promptSource,B.promptSource]};
}

export function applyComparisonSelection(raw,selection,group,{newId=()=>crypto.randomUUID()}={}){
  if(!['scene','camera','style','misc'].includes(group))throw new Error('目标分区无效。');
  if(!Array.isArray(selection)||!selection.length)throw new Error('请选择要应用的内容。');
  const state=structuredClone(raw);
  const validPaths=new Set(['model','seed',...PARAMS.map(p=>'params.'+p[0]),'v4Options.useCoords','v4Options.useOrder','v4Options.negativeUseOrder','v4Options.legacyUc']);
  const paramChanges=selection.filter(x=>x.kind==='parameter');
  for(const change of paramChanges){
    if(!validPaths.has(change.path)||scalar(change.value)===null)throw new Error('包含不可应用的生成参数。');
    if(change.path==='model'){
      if(!NAI_MODEL_IDS.includes(change.value))throw new Error('当前版本无法使用该模型。');
      state.model=change.value;
    }else if(change.path==='seed'){
      if(!Number.isInteger(change.value)||change.value<0||change.value>4294967295)throw new Error('Seed 超过有效范围。');
      state.seed=change.value;state.seedMode='fixed';
    }else{
      const [section,key]=change.path.split('.');
      if(section==='params'&&['width','height'].includes(key)&&state.imageWorkflow?.mode==='inpaint'&&state.imageWorkflow.maskImage&&state.params[key]!==change.value)throw new Error('当前重绘已有 Mask，不能直接改变尺寸。请先保存工作区或退出重绘。');
      state[section][key]=change.value;
    }
  }
  const refs=state.referenceControl;
  if(refs?.mode==='vibe'&&!supportsVibeTransfer(state.model)||refs?.mode==='precise'&&!supportsPreciseReference(state.model,state.params.effort)){
    throw new Error('所选模型与当前参考方式不兼容，请先停用参考，再应用模型。');
  }
  const makeTag=t=>({id:newId(),text:t.text,exactText:t.text,weight:t.weight,enabled:true,translation:''});
  function mergeTags(list,t){
    if(!t||typeof t.text!=='string'||!t.text.trim()||!Number.isFinite(t.weight))throw new Error('标签数据无效。');
    const key=keyOf(t.text),found=list.find(x=>keyOf(x.text)===key);
    if(found){Object.assign(found,{weight:t.weight,enabled:true,preserveRaw:false,raw:''});return;}
    // Do not add a duplicate already inside a weighted bundle. The editor
    // can split it explicitly, which avoids destroying the user's grouping.
    if(list.some(x=>x.bundle&&comparisonTags(formatTag(x))?.some(t=>t.key===key)))throw new Error(`「${t.text}」位于现有组合标签中，请先拆分该组合后再更新。`);
    list.push(makeTag(t));
  }
  function roleAt(index){
    const limit=characterLimitForModel(state.model);
    if(!supportsCharacterPrompt(state.model)||index>=limit||index<0||!Number.isInteger(index))throw new Error('当前模型不支持这个角色位置。');
    const active=state.characters.filter(c=>c.enabled!==false);
    while(active.length<=index){
      if(state.characters.length>=limit)throw new Error('角色槽位已满，请先整理角色列表。');
      const character={id:newId(),name:'',enabled:true,centers:[{x:.5,y:.5}],promptTags:[],ucTags:[]};state.characters.push(character);active.push(character);
    }
    return active[index];
  }
  for(const entry of selection.filter(x=>x.kind==='position')){
    if(!Array.isArray(entry.positions)||!entry.positions.length||entry.positions.length>4||
      entry.positions.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)||p.x<0||p.x>1||p.y<0||p.y>1))throw new Error('角色坐标缺失或无效。');
    roleAt(entry.index).centers=structuredClone(entry.positions);state.v4Options.useCoords=true;
  }
  for(const entry of selection.filter(x=>x.kind==='tag')){
    if(entry.section==='positive'){mergeTags(state.groups[group],entry.tag);continue;}
    if(entry.section==='negative'){
      const tags=tokenizePrompt(state.negativePrompt).map(t=>parseTagToken(t));mergeTags(tags,entry.tag);state.negativePrompt=tags.map(formatTag).join(', ');continue;
    }
    const role=entry.section?.match(/^role:(\d+):(positive|negative)$/);
    if(!role)throw new Error('标签分区无效。');
    mergeTags(roleAt(Number(role[1]))[role[2]==='positive'?'promptTags':'ucTags'],entry.tag);
  }
  // Hydration always regenerates the canonical synchronized text from cards.
  state.promptSyncVersion=1;state.directMode=false;state.previewPrompt='';
  return state;
}
