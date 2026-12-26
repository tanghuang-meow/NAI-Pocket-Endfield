import { metadataValue } from '../public/png-metadata.js';
import { checkedBase64,VIBE_MODELS,hasVibeModel,vibeInformation } from '../public/vibe-format.js';
import { detectImageMime } from '../public/image-bytes.js';

// Only recover actual bytes from the explicit NovelAI reference fields. A
// missing model, hash, identifier or redacted marker cannot prove compatibility.
export function embeddedVibeFiles(normalized,metadata,binary){
  const raw=normalized.rawParameters||{},refs=raw.reference_image_multiple;
  if(!Array.isArray(refs)||!refs.length)return {files:[],skipped:0,reason:'没有内嵌 Vibe 内容；只有成图或强度记录不能还原原参考。'};
  const modelCandidates=[raw.model,raw.model_id,raw.modelId,metadataValue(metadata,'Model','model_id'),metadataValue(metadata,'Source')]
    .filter(hasVibeModel);
  const models=[...new Set(modelCandidates)],model=models.length===1?models[0]:null;
  if(!model||normalized.model!==model)return {files:[],skipped:refs.length,reason:'缺少明确且一致的 Vibe 模型标识，未猜测编码适用模型。'};
  const files=[];let skipped=Math.max(0,refs.length-16);
  for(let i=0;i<Math.min(refs.length,16);i++){
    try{
      const text=checkedBase64(refs[i]);
      if(/^[0-9a-f]{32,128}$/i.test(text))throw new Error('只有摘要');
      const info=vibeInformation(raw.reference_information_extracted_multiple?.[i]);
      // Missing IE is unknown even though the normal UI default is 1.
      if(typeof raw.reference_information_extracted_multiple?.[i]!=='number')throw new Error('缺少提取量');
      const strength=raw.reference_strength_multiple?.[i];
      if(typeof strength!=='number'||!Number.isFinite(strength)||strength<0||strength>1)throw new Error('缺少有效强度');
      const bytes=binary.from(text,'base64'),mime=detectImageMime(bytes,'');
      // Very short opaque strings commonly contain only a content digest. Do
      // not turn these into a supposedly reusable encoding.
      if(!mime&&bytes.length<=64)throw new Error('只有标识');
      const row={identifier:'novelai-vibe-transfer',version:1,type:mime?'image':'encoding',
        name:`图片内嵌 Vibe ${i+1}`,importInfo:{model,strength,information_extracted:info},encodings:{}};
      if(mime)row.image=text;
      else row.encodings[VIBE_MODELS[model]]={imported:{encoding:checkedBase64(text,2*1024*1024),params:{information_extracted:info}}};
      files.push(row);
    }catch{skipped++;}
  }
  return {files,skipped,reason:files.length?'':'没有可用的原图或完整编码；摘要与缺失参数均未复用。'};
}
