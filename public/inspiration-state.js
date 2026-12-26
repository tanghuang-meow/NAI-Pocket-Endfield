import { cloneTagForStorage, formatTag, parseTagToken, tokenizePrompt } from './prompt-utils.js';

export const INSPIRATION_GROUPS = ['scene', 'camera', 'style', 'misc'];
export const INSPIRATION_TARGETS = [...INSPIRATION_GROUPS, 'negative', 'character:prompt', 'character:uc'];
export function defaultInspirationTarget(category) {
  return INSPIRATION_TARGETS.includes(category) ? category : 'misc';
}

// Always keep the same tag representation as the editor, including a weighted
// bundle's original syntax. IDs/order belong to the destination, not a library entry.
export function inspirationTags(items) {
  if (!Array.isArray(items) || !items.length || items.length > 200) throw new Error('请选择 1–200 个标签。');
  return items.map(item => {
    const parsed = typeof item === 'string' ? parseTagToken(item) : item;
    if (!parsed || typeof parsed.text !== 'string' || !parsed.text.trim()) throw new Error('包含无效或空白标签。');
    const copy = cloneTagForStorage(parsed);
    if (copy.text.length > 1000 || copy.exactText.length > 1200 || copy.translation.length > 1000 || copy.raw.length > 3000 ||
      copy.originalText.length > 1000 || copy.originalExactText.length > 1200 ||
      !Number.isFinite(copy.weight) || !Number.isFinite(copy.originalWeight) || Math.abs(copy.weight) > 1000000 || Math.abs(copy.originalWeight) > 1000000) {
      throw new Error('单个标签太长或权重超出有效范围。');
    }
    delete copy.id; delete copy.originalOrder;
    return copy;
  });
}

export function naturalInspiration(text) {
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 1000) throw new Error('自然语言 Prompt 需为 1–1000 字符。');
  const value = text.trim();
  return inspirationTags([{text:value,exactText:value,weight:1,enabled:true,bundle:true,preserveRaw:false,originalText:value,originalExactText:value}]);
}

export function inspirationText(tags) {
  return tags.map(tag => formatTag({...typeof tag==='string'?parseTagToken(tag):tag,enabled:true})).join(', ');
}

export function parseInspirationText(raw, oldTags = []) {
  const previous = new Map(oldTags.map(value => {
    const tag=typeof value==='string'?parseTagToken(value):value;
    return [formatTag({...tag,enabled:true}),tag];
  }));
  return inspirationTags(tokenizePrompt(raw).map(token => previous.get(token) || parseTagToken(token)));
}

// Include the actual ordered prompt, weight, and disabled state, but not private
// annotations or transient editor IDs. Deduplication must not overwrite saved text.
export function inspirationContentKey(kind,target,tags) {
  return JSON.stringify([kind,target,tags.map(tag => [formatTag({...tag,enabled:true}),tag.enabled !== false])]);
}

function identity(tag) {
  return String(tag?.text ?? '').trim().replace(/\s+/g,' ').toLowerCase();
}

export function applyInspirationsToState(raw,items,{target,mode='append',newId=()=>crypto.randomUUID()}={}) {
  if (!Array.isArray(items) || !items.length || items.length>100 || !['append','replace'].includes(mode)) throw new Error('请选择要应用的灵感及方式。');
  const state=structuredClone(raw), incoming=items.flatMap(item => item.kind==='text'?naturalInspiration(item.text ?? item.tags?.[0]?.text):inspirationTags(item.tags));
  if(incoming.length > 1000) throw new Error('一次最多应用 1000 个标签。');
  const global=INSPIRATION_GROUPS.includes(target), negative=target==='negative';
  const match=typeof target==='string'&&target.match(/^character:(.+):(prompt|uc)$/);
  let owner=null, key=null, existing=[];
  if(global) {owner=state.groups;key=target;existing=owner?.[key];}
  else if(negative) existing=tokenizePrompt(state.negativePrompt||'').map(token=>parseTagToken(token));
  else if(match){
    owner=state.characters.find(character=>character.id===match[1]);key=match[2]==='prompt'?'promptTags':'ucTags';existing=owner?.[key];
  }
  if(!Array.isArray(existing))throw new Error('目标分区已不存在，请重新选择。');
  const list=mode==='append'?[...existing]:[],dedup=new Set(list.map(identity));
  const allGlobal=Object.values(state.groups||{}).flat(),maxOrder=Math.max(-1,...allGlobal.map(item=>typeof item?.originalOrder==='number'&&Number.isFinite(item.originalOrder)?item.originalOrder:-1));
  let order=maxOrder+1, added=0;
  for(const tag of incoming){
    if(negative&&tag.enabled===false)continue; // Global negative is plain text, do not turn disabled tags on.
    const id=identity(tag);
    if(dedup.has(id))continue;
    dedup.add(id);list.push({...tag,id:newId(),originalOrder:global&&state.promptOrderMode==='original'?order++:null});added++;
  }
  if(!added&&mode==='replace')throw new Error('这些素材没有可应用的标签，目标保持不变。');
  if(list.length>1000)throw new Error('目标分区最多保存 1000 个标签，请缩小本次选择。');
  if(negative) {
    const append=list.slice(existing.length).map(formatTag).filter(Boolean).join(', ');
    state.negativePrompt=mode==='replace'?list.map(formatTag).filter(Boolean).join(', '):append?[String(state.negativePrompt||'').trim(),append].filter(Boolean).join(', '):String(state.negativePrompt||'');
  }else owner[key]=list;
  return { ...state, added, skipped:incoming.length-added };
}
