import { hasVibeModel, vibeInformation, validVibeKey } from '../public/vibe-format.js';

// Immutable content key + exact model + exact IE. Strength is deliberately not part of the key.
export function createVibeCache({ store, files, hash, clock }) {
  const inFlight = new Map();
  function check(key, model, info) {
    if (!validVibeKey(key) || !hasVibeModel(model)) throw new Error('这个模型不支持 Vibe 编码。');
    vibeInformation(info);
  }
  async function remember(key, model, info, bytes) {
    check(key, model, info);
    if (!bytes?.length || bytes.length > 2 * 1024 * 1024) throw new Error('Vibe 编码为空或过大。');
    // Keep existing good data if the imported copy claims the same identity.
    const existing=await get(key,model,info,{allowMissing:true});
    if(existing)return existing;
    const name = `${await hash(new TextEncoder().encode(`${key}|${model}|${String(info)}`))}.bin`;
    await files.write(name, bytes);
    await store.putCache(key, model, info, name, clock.now());
    return bytes;
  }
  async function get(key, model, info, {allowMissing=false}={}) {
    check(key, model, info);
    const record = await store.cache(key, model, info);
    if (record) {
      const bytes = await files.read(record.stored_name);
      if (!bytes?.length) {
        if (allowMissing) return null;
        throw new Error('本地 Vibe 编码文件损坏，请重新导入。');
      }
      return bytes;
    }
    // Previous app cache used six decimals. Reuse only when that cannot merge distinct IE values.
    if (Number(info.toFixed(6)) !== info) return null;
    const old = `${await hash(new TextEncoder().encode(`${key}|${model}|${info.toFixed(6)}`))}.bin`;
    const bytes = await files.read(old);
    if (!bytes?.length) return null;
    await store.putCache(key,model,info,old,clock.now());
    return bytes;
  }
  return { get, remember, list: key => store.encodings(key),
    async entries(key,{maxBytes=32*1024*1024}={}) {
      const result = [];let size=0;
      for (const row of await store.encodings(key)) {
        const bytes = await files.read(row.stored_name);
        if (!bytes?.length) throw new Error('编码文件缺失，未导出不完整的 Vibe。');
        size+=bytes.length;
        if(size>maxBytes)throw new Error('素材的原图与编码过大，无法安全地导出单个 Vibe 文件。');
        result.push({ model: row.model, informationExtracted: Number(row.information), bytes });
      }
      return result;
    },
    async encode(key, model, info, producer) {
      const cached = await get(key,model,info);
      if (cached) return cached;
      const jobKey = `${key}|${model}|${String(info)}`;
      if (inFlight.has(jobKey)) return inFlight.get(jobKey);
      const pending = (async () => remember(key,model,info,await producer()))();
      inFlight.set(jobKey,pending);
      try { return await pending; } finally { if (inFlight.get(jobKey) === pending) inFlight.delete(jobKey); }
    }
  };
}
