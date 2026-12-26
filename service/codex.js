import { CODEX_SITE, MEDIA_FALLBACK, normalizeCodexIndex, metaView, imageUrl, slimEntry, parseCodexParams, normalizeCodexData, queryCodexData, findCodexEntry, validCodexEntryKey, withCurrentIndex, CODEX_DATA_FORMAT } from '../public/codex-core.js';
export { CODEX_SITE, parseCodexParams } from '../public/codex-core.js';

// Read-only access to the QuickTagCloud 法典 (community prompt codexes), used as
// an in-app reference. Only fixed data paths on known hosts are fetched — never
// a caller-supplied URL. Codexes are cached on disk by id@version and served to
// the app as small pages; image URLs follow the site's own media.js rules.

export function createCodexService({ cache, http = { fetch: (...args) => globalThis.fetch(...args) }, clock = { now: () => Date.now() } }) {
const DATA_HOSTS = new Set(['novelai.quicktagcloud.com', 'prompt-vault-gallery.pages.dev']);
const INDEX_TTL_MS = 30 * 60 * 1000;
// Raw files are parsed once and kept compact (1.9.47); the cap only guards against a runaway file.
const MAX_BYTES = 96 * 1024 * 1024;
const MEMORY_SLOTS = 3;

let indexCache = null;   // { at, codexes, media }
const memory = new Map(); // codexId -> { version, data }
const inflight = new Map();
let cacheRevision = 0;
let cacheWork = Promise.resolve();
let clearing = null;
function serializeCache(work) {
  const task = cacheWork.then(work);
  cacheWork = task.catch(() => {});
  return task;
}
function clearCache(clearFiles) {
  cacheRevision++;
  indexCache = null;
  memory.clear();
  inflight.clear();
  const task = serializeCache(clearFiles).finally(() => { if (clearing === task) clearing = null; });
  clearing = task;
  return task;
}

const text = value => typeof value === 'string' ? value : '';
const safeName = value => String(value).replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 160);

function allowedUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || !DATA_HOSTS.has(url.hostname) || url.username || url.password) return null;
  return url.href;
}

async function fetchJson(url, { timeoutMs = 30_000 } = {}) {
  const safe = allowedUrl(url);
  if (!safe) throw Object.assign(new Error('法典数据地址不在允许范围内。'), { status: 502 });
  const response = await http.fetch(safe, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw Object.assign(new Error(`法典数据源返回 HTTP ${response.status}。`), { status: 502 });
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_BYTES) throw Object.assign(new Error('法典数据过大。'), { status: 502 });
  const body = await response.text();
  if (new TextEncoder().encode(body).length > MAX_BYTES) throw Object.assign(new Error('法典数据过大。'), { status: 502 });
  return JSON.parse(body);
}

async function codexIndex() {
  if (clearing) await clearing.catch(() => {});
  if (indexCache && clock.now() - indexCache.at < INDEX_TTL_MS) return indexCache;
  const revision = cacheRevision;
  const file = 'index.json';
  try {
    const [list, media] = await Promise.all([
      fetchJson(`${CODEX_SITE}/data/codexes.json`),
      fetchJson(`${CODEX_SITE}/data/media.json`).catch(() => MEDIA_FALLBACK)
    ]);
    const { raw, media: normalizedMedia } = normalizeCodexIndex(list, media);
    const index = { at: clock.now(), raw, media: normalizedMedia };
    await serializeCache(async () => {
      if (revision !== cacheRevision) return;
      indexCache = index;
      await cache.write(file, { raw, media: index.media });
    });
    return index;
  } catch (error) {
    // Offline or upstream trouble: fall back to the last good index.
    const saved = !indexCache ? await cache.read(file) : null;
    if (saved && revision === cacheRevision) {
      indexCache = { at: clock.now() - INDEX_TTL_MS + 60_000, raw: saved.raw, media: saved.media };
    }
    if (!indexCache) throw error;
  }
  return indexCache;
}

async function listCodexes() {
  const index = await codexIndex();
  return { site: CODEX_SITE, codexes: index.raw.map(metaView) };
}

async function loadCodex(id) {
  if (clearing) await clearing.catch(() => {});
  const revision = cacheRevision;
  const index = await codexIndex();
  const meta = index.raw.find(item => item.id === id);
  if (!meta) throw Object.assign(new Error('没有这部法典。'), { status: 404 });
  const version = text(meta.version) || 'unversioned';
  const hit = memory.get(id);
  if (hit && hit.version === version) { memory.delete(id); memory.set(id, hit); return hit.data; }
  if (inflight.has(id)) return inflight.get(id);
  const task = (async () => {
    // The disk keeps the compact form (`.c2.json`); a raw file cached by an earlier release is
    // converted on first use instead of being downloaded again.
    const file = `${safeName(id)}@${safeName(version)}.c2.json`;
    let data = await cache.read(file);
    if (data?.format !== CODEX_DATA_FORMAT) {
      let raw = await cache.read(`${safeName(id)}@${safeName(version)}.json`);
      if (!raw) {
        const primary = meta.dataUrl ? String(meta.dataUrl) : `${CODEX_SITE}/data/${encodeURIComponent(id)}.json`;
        try { raw = await fetchJson(primary, { timeoutMs: 90_000 }); }
        catch (error) {
          if (!meta.fallbackDataUrl) throw error;
          raw = await fetchJson(new URL(String(meta.fallbackDataUrl), `${CODEX_SITE}/`).href, { timeoutMs: 90_000 });
        }
      }
      data = normalizeCodexData(meta, raw, index.media);
      raw = null;
      await serializeCache(() => revision === cacheRevision ? cache.replace(`${safeName(id)}@`, file, data) : undefined);
    }
    data = withCurrentIndex(data, meta, index.media);
    if (revision !== cacheRevision) return data;
    memory.set(id, { version, data });
    while (memory.size > MEMORY_SLOTS) memory.delete(memory.keys().next().value);
    return data;
  })().finally(() => { if (inflight.get(id) === task) inflight.delete(id); });
  if (revision === cacheRevision) inflight.set(id, task);
  return task;
}

async function queryCodex(id, { path: rawPath = '', q = '', offset = 0, limit = 40, entry } = {}) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(id))) throw Object.assign(new Error('法典编号无效。'), { status: 400 });
  if (entry !== undefined && !validCodexEntryKey(entry)) {
    throw Object.assign(new Error('法典条目标识无效。'), { status: 400 });
  }
  const data = await loadCodex(id);
  if (entry !== undefined) {
    const item = findCodexEntry(data, entry);
    if (!item) throw Object.assign(new Error('该条目已不在这部法典中。'), { status: 404 });
    return { entry: item, meta: data.meta };
  }
  return queryCodexData(data, { path: rawPath, q, offset, limit });
}

const __test = { imageUrl, slimEntry, allowedUrl, parseCodexParams, reset() { indexCache = null; memory.clear(); } };

return { codexIndex, listCodexes, queryCodex, clearCache, __test };
}
