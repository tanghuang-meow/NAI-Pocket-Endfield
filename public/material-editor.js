import { supportsPreciseReference,supportsVibeTransfer,preciseReferenceTypeFor,preciseStrengthMax,preciseReferenceWhileInpainting } from './model-utils.js';

export function mergeMaterialReferences(state,kind,items) {
  if(!['vibe','precise'].includes(kind)||!items.length)throw new Error('请选择参考素材。');
  if(kind==='vibe'&&!supportsVibeTransfer(state.model))throw new Error('当前模型暂不支持 Vibe，请先切换到 V3/V4/V4.5。');
  if(kind==='precise'&&!supportsPreciseReference(state.model,state.params?.effort))throw new Error('当前模型或 Medium 模式不支持精确参考。');
  if(kind==='precise'&&state.imageWorkflow?.mode==='inpaint'&&!preciseReferenceWhileInpainting(state.model))throw new Error('V5 重绘暂不支持精确参考。请先切换生成方式或模型。');
  const control=structuredClone(state.referenceControl||{mode:'none',vibes:[],precise:[]}),field=kind==='vibe'?'vibes':'precise';
  const list=control[field].filter(x=>x.image||(kind==='vibe'&&x.vibeKey));
  const key=x=>`${x.image?.id||x.vibeKey}|${kind==='vibe'?x.informationExtracted:x.type}|${x.strength}|${x.fidelity??''}`;
  const have=new Set(list.map(key));
  for(const item of items){
    const p=item.params||{};
    if(kind==='precise'&&(!item.image||!preciseReferenceTypeFor(state.model,p.type)||p.strength>preciseStrengthMax(state.model)))throw new Error('素材参考类型或强度不适合当前模型，请先调整素材参数或切换模型。');
    const next=kind==='vibe'?{image:item.image||null,...(item.vibeKey?{vibeKey:item.vibeKey}:{}),strength:p.strength,informationExtracted:p.informationExtracted}
      :{image:item.image,type:p.type,strength:p.strength,fidelity:p.fidelity};
    if(!have.has(key(next))){list.push(next);have.add(key(next));}
  }
  if(list.length>16)throw new Error('最多同时使用 16 份参考，请先移除一些。');
  control[field]=list;control.mode=kind;return control;
}
