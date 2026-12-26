// Independently implemented NovelAI interchange format. Protocol research is documented in
// docs/endfield/CREATION-ROADMAP.md; no Plana implementation code is included.
export const VIBE_MODELS = Object.freeze({
  'nai-diffusion-3': 'v3', 'nai-diffusion-4-full': 'v4full',
  'nai-diffusion-4-curated-preview': 'v4curated', 'nai-diffusion-4-5-full': 'v4-5full',
  'nai-diffusion-4-5-curated': 'v4-5curated'
});
const reverseModels = Object.assign(Object.create(null),Object.fromEntries(Object.entries(VIBE_MODELS).map(([model, key]) => [key, model])));
export const hasVibeModel = model => typeof model === 'string' && Object.hasOwn(VIBE_MODELS,model);
export const validVibeKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function vibeInformation(value = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw new Error('Information Extracted 必须是 0–1 的数字。');
  return value;
}
export function checkedBase64(value, limit = 24 * 1024 * 1024) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(limit / 3) * 4
    || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('素材数据不是有效的 Base64，或文件过大。');
  return value;
}
export function parseVibeFile(raw) {
  if (typeof raw === 'string') {
    if (raw.length > 48 * 1024 * 1024) throw new Error('Vibe 文件最大 48 MB，请分批导入。');
    try { raw = JSON.parse(raw); } catch { throw new Error('Vibe 文件不是有效的 JSON。'); }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1) throw new Error('不支持这个 Vibe 文件版本。');
  const bundle = raw.identifier === 'novelai-vibe-transfer-bundle';
  const rows = bundle ? raw.vibes : [raw];
  if (!Array.isArray(rows) || !rows.length || rows.length > 64) throw new Error('每次支持导入 1–64 份 Vibe。');
  return rows.map(row => {
    if (row?.identifier !== 'novelai-vibe-transfer' || row.version !== 1) throw new Error('文件内含无效的 Vibe 条目。');
    const image = row.image ? checkedBase64(row.image) : null;
    const thumbnail = typeof row.thumbnail === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(row.thumbnail)
      ? row.thumbnail.split(',')[1] : null;
    if (thumbnail) checkedBase64(thumbnail, 1024 * 1024);
    const encodings = [], unsupported = [], seen = new Map();
    for (const [key, group] of Object.entries(row.encodings || {})) {
      if (!group || typeof group !== 'object' || Array.isArray(group)) throw new Error('Vibe 编码分组格式无效。');
      for (const entry of Object.values(group)) {
        if (!entry || typeof entry !== 'object') throw new Error('Vibe 编码条目格式无效。');
        const model = reverseModels[key];
        if (!model || typeof entry.params?.information_extracted !== 'number') { unsupported.push(key); continue; }
        const info=vibeInformation(entry.params.information_extracted), encoding=checkedBase64(entry.encoding, 2 * 1024 * 1024);
        const identity=JSON.stringify([model,info]);
        if (seen.has(identity)) {
          if(seen.get(identity)!==encoding) throw new Error('文件含有相同模型、提取量但不同内容的编码。');
          continue;
        }
        seen.set(identity,encoding);
        encodings.push({ model, informationExtracted: info, encoding });
        if (encodings.length > 128) throw new Error('单份素材最多保留 128 组编码，请拆分文件。');
      }
    }
    // Refuse silent loss on round trip, and never guess an unknown model or IE.
    if (unsupported.length) throw new Error(`包含未支持的模型或缺少提取参数的编码（${[...new Set(unsupported)].slice(0, 5).join('、')}），为避免错误复用或丢失，请先用原工具另存兼容文件。`);
    if (!image && !encodings.length) throw new Error('这份 Vibe 既没有原图，也没有可用编码。');
    const informationExtracted = vibeInformation(row.importInfo?.information_extracted ?? encodings[0]?.informationExtracted ?? 1);
    const strength = row.importInfo?.strength ?? 0.6;
    if (typeof strength !== 'number' || !Number.isFinite(strength) || strength < 0 || strength > 1) throw new Error('Vibe 参考强度必须在 0–1 之间。');
    return { image, thumbnail, name: String(row.name || '导入 Vibe').slice(0, 100), encodings,
      params: { strength, informationExtracted, model: reverseModels[row.importInfo?.model] || (hasVibeModel(row.importInfo?.model) ? row.importInfo.model : encodings[0]?.model || 'nai-diffusion-4-5-full') } };
  });
}
export async function exportVibeFile({ name, image, thumbnail, params, encodings, createdAt }, hash) {
  const output = { identifier: 'novelai-vibe-transfer', version: 1, type: image ? 'image' : 'encoding',
    id: await hash(new TextEncoder().encode(image || JSON.stringify(encodings))), name, createdAt,
    encodings: {}, importInfo: { model: params.model, strength: params.strength, information_extracted: params.informationExtracted } };
  if (image) output.image = image;
  if (thumbnail) output.thumbnail = thumbnail;
  for (const entry of encodings) {
    if(!hasVibeModel(entry.model))continue;
    const key = VIBE_MODELS[entry.model];
    if (!key) continue;
    const info = vibeInformation(entry.informationExtracted);
    const digest = await hash(new TextEncoder().encode(`information_extracted:${String(info)}`));
    (output.encodings[key] ||= {})[digest] = { encoding: entry.encoding, params: { information_extracted: info } };
  }
  return output;
}
