import { parseVibeFile, exportVibeFile, hasVibeModel, vibeInformation, validVibeKey } from '../public/vibe-format.js';
import { PRECISE_REFERENCE_TYPES, supportsPreciseReference, supportsOutfitReference, preciseStrengthMax } from '../public/model-utils.js';
import { imageDimensionsFromBytes,detectImageMime } from '../public/image-bytes.js';

const text = (value, limit) => String(value || '').trim().slice(0, limit);
const number = (value, fallback, max) => {
  const n = value ?? fallback;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > max) throw new Error(`参数必须在 0–${max} 之间。`);
  return n;
};
function parameters(kind, raw = {}) {
  const model = text(raw.model, 80) || (kind === 'vibe' ? 'nai-diffusion-4-5-full' : 'nai-diffusion-5-full');
  if (kind === 'vibe') {
    if (!hasVibeModel(model)) throw new Error('这个模型暂不支持 Vibe，请选择 V3/V4/V4.5。');
    return { model, strength: number(raw.strength, .6, 1), informationExtracted: vibeInformation(raw.informationExtracted ?? 1) };
  }
  if (!supportsPreciseReference(model)) throw new Error('这个模型不支持精确参考。');
  const type = raw.type || 'character';
  if (!PRECISE_REFERENCE_TYPES.includes(type) || (type === 'costume' && !supportsOutfitReference(model))) throw new Error('所选模型不支持这种参考类型。');
  return { model, type, strength: number(raw.strength, .6, preciseStrengthMax(model)), fidelity: number(raw.fidelity, .5, 1) };
}
function publicItem(row) {
  return { id: row.id, kind: row.kind, name: row.name, category: row.category, characterName: row.character_name,
    outfitName: row.outfit_name, note: row.note, favorite: Boolean(row.favorite), params: JSON.parse(row.params_json),
    image: row.asset_id ? { source: 'asset', id: row.asset_id } : null, vibeKey: row.kind === 'vibe' ? row.content_key : undefined,
    hasThumbnail: Boolean(row.asset_id || row.thumb_id), createdAt: row.created_at, updatedAt: row.updated_at, usedAt: row.used_at };
}
export function createMaterialsService({ store, assets, cache, binary, hash, ids, clock, thumbnail }) {
  async function requireItem(id) { const row = await store.get(id); if (!row) throw new Error('素材已不存在。'); return row; }
  async function put(body, existing = null, staged = null) {
    const kind = existing?.kind || body.kind;
    if (!['vibe','precise'].includes(kind)) throw new Error('素材类型无效。');
    let assetId = existing?.asset_id || body.image?.id || null, key = existing?.content_key, thumbId = existing?.thumb_id || null;
    if (!existing) {
      if (assetId) { const asset = await assets.get(assetId); if (!asset) throw new Error('本地参考图片不存在。'); if(asset.bytes>24*1024*1024)throw new Error('素材图片最大 24 MB。');if(!asset.width||!asset.height||asset.width*asset.height>20000000)throw new Error('素材图片尺寸无效或超过 2000 万像素。');key = asset.sha256; }
      else if (kind === 'vibe' && validVibeKey(body.vibeKey) && (await cache.list(body.vibeKey)).length) key = body.vibeKey;
      else throw new Error('请先选择图片或导入有效的编码文件。');
      const duplicate = staged?.find(x=>x.kind===kind&&x.content_key===key) || await store.byContent(kind,key);
      if (duplicate) return { ...publicItem(duplicate), duplicate: true };
      if (body.thumbId && await assets.get(body.thumbId)) thumbId = body.thumbId;
    }
    const params = parameters(kind,body.params || (existing ? JSON.parse(existing.params_json) : {}));
    const name = text(body.name ?? existing?.name, 100);
    if (!name) throw new Error('请输入素材名称。');
    const row = { ...existing, id: existing?.id || ids.next(), kind, content_key: key, asset_id: assetId, thumb_id: thumbId, name,
      category: text(body.category ?? existing?.category,60), character_name: text(body.characterName ?? existing?.character_name,100),
      outfit_name: text(body.outfitName ?? existing?.outfit_name,100), note: text(body.note ?? existing?.note,2000),
      favorite: (body.favorite ?? Boolean(existing?.favorite)) ? 1 : 0, params_json: JSON.stringify(params),
      created_at: existing?.created_at || clock.now(), updated_at: clock.now(), used_at: existing?.used_at || 0 };
    if(staged)staged.push(row);else await store.put(row); return publicItem(row);
  }
  const service = {
    create: body => put(body),
    async update(id,body) { return put(body,await requireItem(id)); },
    async list(query) {
      const result = await store.list({ kind: query.kind === 'precise' ? 'precise' : 'vibe', q: text(query.q,200), category: text(query.category,60),
        favorite: query.favorite === 'true', sort: query.sort, limit: Math.min(60,Math.max(1,Math.floor(Number(query.limit) || 40))), offset: Math.max(0,Math.floor(Number(query.offset) || 0)) });
      return { items: result.rows.map(publicItem), total: result.total, categories: result.categories };
    },
    async detail(id) {
      const row = await requireItem(id);
      if (row.kind === 'vibe') {
        const params = JSON.parse(row.params_json);
        // Discover the previous generation cache only for the saved defaults, without encoding.
        await cache.get(row.content_key,params.model,params.informationExtracted);
      }
      return { ...publicItem(row), encodings: row.kind === 'vibe' ? (await cache.list(row.content_key)).map(x => ({model:x.model,informationExtracted:Number(x.information)})) : [] };
    },
    async thumbnail(id) { const row = await requireItem(id); return thumbnail(row.asset_id || row.thumb_id); },
    async validateReferences(body) {
      if(!Array.isArray(body.items)||body.items.length>16)throw new Error('每次最多添加 16 份参考。');
      for(const item of body.items){
        if(item.image){if(!await assets.get(item.image.id))throw new Error('参考原图已不存在。');}
        else if(body.kind==='vibe'){
          if(!await cache.get(item.vibeKey,body.model,vibeInformation(item.params?.informationExtracted)))throw new Error('这份纯编码 Vibe 没有当前模型与提取量的编码，请换回已编码参数。');
        }else throw new Error('参考原图已不存在。');
      }
      return {ok:true};
    },
    async batch(body) {
      const selected = [...new Set(body.ids || [])];
      if (!selected.length || selected.length > 100 || !selected.every(x => typeof x === 'string')) throw new Error('每次请选择 1–100 份素材。');
      if (!['delete','favorite','category','used'].includes(body.action)) throw new Error('不支持的批量操作。');
      await store.batch(selected,body.action,body.action === 'category' ? text(body.value,60) : body.value === true,clock.now());
      return { ok: true, count: selected.length };
    },
    async importFile(raw) {
      const parsed = parseVibeFile(raw); // Validate every entry before touching local files.
      for(const part of parsed){
        for(const text of [part.image,part.thumbnail].filter(Boolean)){
          const bytes=binary.from(text,'base64'),dims=imageDimensionsFromBytes(bytes);
          if(!detectImageMime(bytes,'')||!dims||dims.width*dims.height>20000000)throw new Error('Vibe 内嵌图片无效或像素过大。');
        }
      }
      const items = [], staged = [];
      for (const part of parsed) {
        let image = null, thumbId = null;
        if (part.image) image = (await assets.save(binary.from(part.image,'base64'),{originalName:part.name})).ref;
        else if (part.thumbnail) thumbId = (await assets.save(binary.from(part.thumbnail,'base64'),{originalName:'Vibe 缩略图'})).id;
        const key = image ? (await assets.get(image.id)).sha256 : await hash(new TextEncoder().encode(JSON.stringify(part.encodings.slice().sort((a,b) => `${a.model}|${a.informationExtracted}`.localeCompare(`${b.model}|${b.informationExtracted}`)))));
        for (const enc of part.encodings) await cache.remember(key,enc.model,enc.informationExtracted,binary.from(enc.encoding,'base64'));
        items.push(await put({ kind:'vibe', name:part.name, image, thumbId, vibeKey:key, params:part.params },null,staged));
      }
      await store.putMany(staged);
      return { items };
    },
    async exportFile(id) {
      const row = await requireItem(id);
      if (row.kind !== 'vibe') throw new Error('只有 Vibe 素材可以导出为 .naiv4vibe。');
      await service.detail(id);
      const imageBytes = row.asset_id ? (await assets.resolve({ source:'asset',id:row.asset_id })).buffer : null;
      const image = imageBytes ? imageBytes.toString('base64') : null;
      const thumb = row.asset_id || row.thumb_id ? await service.thumbnail(id) : null;
      return exportVibeFile({ name:row.name,image,thumbnail:thumb ? `data:image/webp;base64,${binary.from(thumb).toString('base64')}` : null,
        params:JSON.parse(row.params_json),createdAt:row.created_at,
        encodings:(await cache.entries(row.content_key,{maxBytes:32*1024*1024-(imageBytes?.length||0)-(thumb?.length||0)})).map(x => ({model:x.model,informationExtracted:x.informationExtracted,encoding:binary.from(x.bytes).toString('base64')})) },hash);
    },
    async sets(kind) { return (await store.sets(kind === 'precise' ? 'precise' : 'vibe')).map(row => ({id:row.id,name:row.name,kind:row.kind,items:JSON.parse(row.data_json),updatedAt:row.updated_at})); },
    async saveSet(body) {
      const kind = body.kind, name = text(body.name,100);
      if (!name || !['vibe','precise'].includes(kind) || !Array.isArray(body.items) || !body.items.length || body.items.length > 16) throw new Error('组合需要名称及 1–16 份参考。');
      const items = [];
      for (const item of body.items) {
        const params = parameters(kind,item.params);
        const asset = item.image?.source === 'asset' ? await assets.get(item.image.id) : null;
        if (!asset && !(kind === 'vibe' && validVibeKey(item.vibeKey) && await cache.get(item.vibeKey,params.model,params.informationExtracted))) throw new Error('组合中有失效或缺少对应模型编码的参考素材。');
        items.push({ image:asset ? {source:'asset',id:asset.id}:null, ...(kind === 'vibe' && validVibeKey(item.vibeKey) ? {vibeKey:item.vibeKey}:{}), params });
      }
      const id = ids.next(); await store.putSet(id,kind,name,items,clock.now()); return {id};
    },
    async deleteSet(id) { await store.deleteSet(id); return {ok:true}; }
  };
  return service;
}
