import { tokenizePrompt,parseTagToken,formatTag } from './prompt-utils.js';
import { NAI_MODEL_IDS,characterLimitForModel,supportsCharacterPrompt,supportsPreciseReference,supportsVibeTransfer } from './model-utils.js';

const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const known=(value,key)=>value&&Object.hasOwn(value,key)&&value[key]!=null;
const text=value=>typeof value==='string';
const scalar=value=>['string','boolean'].includes(typeof value)||Number.isFinite(value);
const safeJSON=value=>{try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}};
const tagText=tags=>tags?.map(formatTag).filter(Boolean).join(', ')||'';
export const IMPORT_GROUPS={scene:'场景',camera:'镜头',style:'画风',misc:'其他'};
const modelFields=[
  ['width','宽度','width'],['height','高度','height'],['steps','Steps','steps'],['scale','CFG','scale','cfg'],
  ['sampler','采样器','sampler','sampler_name'],['noiseSchedule','噪声计划','noise_schedule','noiseSchedule'],
  ['cfgRescale','CFG Rescale','cfg_rescale','cfgRescale'],['qualityToggle','Quality','qualityToggle','quality_toggle','tag_hint_qt'],
  ['ucPreset','UC 预设','ucPreset','uc_preset','tag_hint_uc_preset'],['preferBrownian','Brownian','prefer_brownian','preferBrownian'],
  ['varietyBoost','Variety+','skip_cfg_above_sigma','varietyBoost'],['nativeAlpha','原生透明','straight_alpha','tag_hint_transparent_background','nativeAlpha'],
  ['sm','SMEA','sm'],['smDyn','SMEA Dyn','sm_dyn','smDyn'],['deliberateEulerAncestralBug','Euler 兼容','deliberate_euler_ancestral_bug','deliberateEulerAncestralBug'],
  ['effort','Effort','effort']
];

function a1111(value) {
  if(!text(value)||value.length>250000)return null;
  const lines=value.trim().split(/\r?\n/), tail=lines.at(-1)?.trim();
  if(!/^Steps:\s*\d+\s*,/.test(tail||'')||!/(?:^|,\s*)Seed:\s*\d+/.test(tail))return null;
  const pairs=Object.fromEntries([...tail.matchAll(/(?:^|,\s*)([\w .-]+):\s*("(?:\\.|[^"])*"|[^,]*)/g)].map(x=>[x[1].trim(),x[2].trim()]));
  const negative=lines.findIndex(line=>line.startsWith('Negative prompt:'));
  const out={format:'A1111',prompt:lines.slice(0,negative<0?-1:negative).join('\n').trim(),raw:pairs,params:{}};
  if(negative>=0)out.negativePrompt=[lines[negative].slice(16),...lines.slice(negative+1,-1)].join('\n').trim();
  const size=pairs.Size?.match(/^(\d+)\s*x\s*(\d+)$/i);
  if(size)[out.params.width,out.params.height]=size.slice(1).map(Number);
  for(const [key,label] of [['steps','Steps'],['scale','CFG scale']])if(pairs[label]&&Number.isFinite(Number(pairs[label])))out.params[key]=Number(pairs[label]);
  if(Number.isSafeInteger(Number(pairs.Seed)))out.seed=Number(pairs.Seed);
  return out;
}
function comfy(value) {
  const graph=safeJSON(value);
  if(!plain(graph)||Object.keys(graph).length>15000)return null;
  const samplers=Object.values(graph).filter(node=>['KSampler','KSamplerAdvanced'].includes(node?.class_type));
  if(!samplers.length)return null;
  // A graph with multiple generation passes does not prove which pass defined
  // the saved image. Refuse to guess rather than use an unrelated text node.
  if(samplers.length!==1)return {format:'ComfyUI',params:{},raw:{samplerCount:samplers.length},warning:'图中有多个采样节点，无法确定这张图对应哪一组参数。'};
  const sampler=samplers[0],inputs=sampler.inputs||{};
  const connected=(link,type)=>Array.isArray(link)&&graph[String(link[0])]?.class_type===type?graph[String(link[0])].inputs:null;
  const out={format:'ComfyUI',params:{},raw:{}};
  for(const [key,wire] of [['prompt','positive'],['negativePrompt','negative']]){
    const value=connected(inputs[wire],'CLIPTextEncode')?.text;
    if(text(value))out[key]=value;
  }
  for(const [key,wire] of [['steps','steps'],['scale','cfg']])if(Number.isFinite(inputs[wire]))out.params[key]=inputs[wire];
  const image=connected(inputs.latent_image,'EmptyLatentImage');
  for(const key of ['width','height'])if(Number.isFinite(image?.[key]))out.params[key]=image[key];
  if(Number.isSafeInteger(inputs.seed??inputs.noise_seed))out.seed=inputs.seed??inputs.noise_seed;
  for(const key of ['sampler_name','scheduler','denoise','add_noise','start_at_step','end_at_step'])if(scalar(inputs[key]))out.raw[key]=inputs[key];
  const checkpoint=connected(inputs.model,'CheckpointLoaderSimple')?.ckpt_name;
  if(text(checkpoint))out.raw.checkpoint=checkpoint;
  return out;
}
export function readOtherMetadata(metadata) {
  const entries=Object.fromEntries(Object.entries(metadata||{}).map(([key,value])=>[key.toLowerCase(),value]));
  return comfy(entries.prompt) || a1111(entries.parameters) || a1111(entries.comment) || a1111(entries.usercomment) || null;
}

// Work from recorded evidence, not the normalized editor defaults.
export function selectiveFields(source,state,{snapshot=false}={}) {
  const raw=source.rawParameters||{},alt=source.alternate;
  const pos=snapshot?known(source,'groups')||text(source.prompt):alt?text(alt.prompt):text(raw.prompt)||text(raw.v4_prompt?.caption?.base_caption)||Boolean(source.description||source.prompt);
  const neg=snapshot?text(source.negativePrompt):alt?text(alt.negativePrompt):text(raw.uc)||text(raw.negative_prompt)||text(raw.v4_negative_prompt?.caption?.base_caption);
  const groups=Object.entries(IMPORT_GROUPS).map(([key,label])=>({
    key:`group:${key}`,label,value:pos&&(!snapshot||known(source.groups,key)||!known(source,'groups'))?tagText(state.groups[key]):null
  }));
  const rows=[...groups,{key:'negative',label:'全局负面',value:neg?state.negativePrompt:null}];
  const captions=raw.v4_prompt?.caption?.char_captions,uc=raw.v4_negative_prompt?.caption?.char_captions;
  (state.characters||[]).forEach((role,i)=>{
    const record=snapshot?source.characters?.[i]:source.characters?.[i];
    const hasRecord=Boolean(record);
    const hasPositive=snapshot?Array.isArray(record?.promptTags)||text(record?.prompt):text(captions?.[i]?.char_caption)||Boolean(record?.prompt);
    const hasNegative=snapshot?Array.isArray(record?.ucTags)||text(record?.uc):text(uc?.[i]?.char_caption)||Boolean(record?.uc);
    const hasCoords=snapshot?Array.isArray(record?.centers):Array.isArray(captions?.[i]?.centers);
    for(const [field,label,value,present] of [
      ['promptTags','正面',tagText(role.promptTags),hasPositive],
      ['ucTags','负面',tagText(role.ucTags),hasNegative],
      ['centers','坐标',role.centers,hasCoords],
      ['identity','名称与启用状态',{name:role.name,enabled:role.enabled},snapshot&&hasRecord&&(known(record,'name')||known(record,'enabled'))]
    ])rows.push({key:`role:${i}:${field}`,label:`角色 ${i+1} · ${label}`,value:present?value:null});
  });
  const modelKnown=snapshot?NAI_MODEL_IDS.includes(source.model):source.modelDetected===true&&source.modelSource!=='params-version';
  rows.push({key:'model',label:'模型',value:modelKnown?state.model:null});
  const seed=snapshot?source.seed:alt?alt.seed:raw.seed;
  rows.push({key:'seed',label:'Seed',value:Number.isInteger(seed)&&seed>=0&&seed<=4294967295?seed:null});
  for(const [key,label,...wires] of modelFields) {
    const present=snapshot?known(source.params,key):alt?known(alt.params,key):wires.some(wire=>known(raw,wire))||(key==='effort'&&state.params.effort==='medium');
    // SD samplers have different semantics; their raw value can still be viewed.
    const v=alt?alt.params[key]:state.params[key];
    rows.push({key:`params.${key}`,label,value:present&&scalar(v)?v:null});
  }
  for(const [key,label,present] of [
    ['useCoords','角色位置引导',known(raw.v4_prompt,'use_coords')||Array.isArray(captions)&&state.v4Options.useCoords===true],
    ['useOrder','角色顺序',known(raw.v4_prompt,'use_order')],
    ['negativeUseOrder','角色负面顺序',known(raw.v4_negative_prompt,'use_order')],
    ['legacyUc','Legacy UC',known(raw.v4_negative_prompt,'legacy_uc')]
  ])rows.push({key:`v4Options.${key}`,label,value:(snapshot?known(source.v4Options,key):present)?Boolean(state.v4Options[key]):null});
  rows.push({key:'workflow',label:'图像工作流',value:(snapshot?known(source.imageWorkflow,'mode'):!alt&&source.imageRecovery?.status&&source.imageRecovery.status!=='none')?
    {mode:state.imageWorkflow.mode,operation:source.imageRecovery?.operation||state.imageTool?.type,status:source.imageRecovery?.status}:null});
  rows.push({key:'references',label:'Vibe / 精确参考',value:snapshot&&known(source.referenceControl,'mode')?
    {mode:state.referenceControl.mode,vibes:state.referenceControl.vibes?.length,precise:state.referenceControl.precise?.length}:null});
  if(Object.keys(state.params.advancedOverrides||{}).length)rows.push({key:'advanced',label:'其它高级参数',value:state.params.advancedOverrides});
  return rows;
}

export function mergeSelectiveState(base,source,keys,mode,fields,newId=()=>crypto.randomUUID()) {
  if(!['append','replace'].includes(mode))throw new Error('导入方式无效。');
  const fieldMap=new Map(fields.filter(row=>row.value!==null&&row.value!==undefined).map(row=>[row.key,row.value]));
  if(!keys.length||keys.some(key=>!fieldMap.has(key)))throw new Error('请选择已有记录的参数。');
  const state=structuredClone(base),append=mode==='append';
  const identity=tag=>String(tag?.text||'').trim().replace(/\s+/g,' ').toLowerCase();
  let order=0;
  for(const tag of Object.values(state.groups).flat())if(Number.isFinite(tag.originalOrder))order=Math.max(order,tag.originalOrder+1);
  const mergeTags=(existing,incoming,group=false)=>{
    const seen=new Set(existing.map(identity));
    if(!append)return incoming.map(tag=>({...tag,id:newId()}));
    const out=[...existing];
    for(const tag of incoming){const key=identity(tag);if(seen.has(key))continue;seen.add(key);out.push({...tag,id:newId(),...(group?{originalOrder:order++}:{})});}
    return out;
  };
  if(keys.includes('model'))state.model=source.model;
  const limit=characterLimitForModel(state.model);
  for(const key of keys) {
    if(key.startsWith('group:')){
      const group=key.slice(6);
      state.groups[group]=mergeTags(state.groups[group],source.groups[group],true);
    }else if(key==='negative'){
      if(!append)state.negativePrompt=source.negativePrompt;
      else {
        const existing=tokenizePrompt(state.negativePrompt).map(parseTagToken);
        const tail=mergeTags(existing,tokenizePrompt(source.negativePrompt).map(parseTagToken)).slice(existing.length).map(formatTag).filter(Boolean);
        state.negativePrompt=[state.negativePrompt,...tail].filter(Boolean).join(', ');
      }
    }else if(key.startsWith('role:')){
      const [,index,field]=key.split(':'),i=Number(index);
      if(!supportsCharacterPrompt(state.model)||i>=limit)throw new Error('当前模型的角色槽位不足。');
      const role=source.characters[i];
      while(state.characters.length<=i)state.characters.push({id:newId(),name:'',enabled:true,centers:[{x:.5,y:.5}],promptTags:[],ucTags:[]});
      const target=state.characters[i];
      if(field==='promptTags'||field==='ucTags')target[field]=mergeTags(target[field],role[field]);
      else if(field==='centers')target.centers=structuredClone(role.centers);
      else if(field==='identity'){target.name=role.name;target.enabled=role.enabled;}
    }else if(key==='seed'){state.seed=fieldMap.get(key);state.seedMode='fixed';}
    else if(key==='advanced')state.params.advancedOverrides={...state.params.advancedOverrides,...source.params.advancedOverrides};
    else if(key==='workflow'){
      for(const field of ['imageWorkflow','imageTool','imageRecovery','workflowMetadata'])state[field]=structuredClone(source[field]);
    }else if(key==='references')state.referenceControl=structuredClone(source.referenceControl);
    else if(key.includes('.')){
      const [section,field]=key.split('.');state[section][field]=fieldMap.get(key);
    }
  }
  if(state.characters.length>limit)throw new Error('所选模型无法保留当前角色。');
  if(state.referenceControl?.mode==='vibe'&&!supportsVibeTransfer(state.model)||state.referenceControl?.mode==='precise'&&!supportsPreciseReference(state.model,state.params.effort))throw new Error('模型与当前参考方式不兼容。');
  if(!keys.includes('workflow')&&state.imageWorkflow?.maskImage&&(base.params.width!==state.params.width||base.params.height!==state.params.height))throw new Error('当前重绘已有 Mask，无法单独修改尺寸。');
  if(keys.some(key=>key.startsWith('group:'))&&!append){
    state.promptOrderMode=keys.filter(key=>key.startsWith('group:')).length===4?source.promptOrderMode:'grouped';
  }
  state.promptSyncVersion=1;state.directMode=false;state.previewPrompt='';
  return state;
}
