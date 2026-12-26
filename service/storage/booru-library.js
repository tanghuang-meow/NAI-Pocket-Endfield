import { BOORU_CATEGORIES } from '../../public/booru-core.js';

export const BOORU_LIBRARY_SCHEMA = `
CREATE TABLE IF NOT EXISTS booru_saved_tags (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  tag TEXT NOT NULL,
  translation TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(category, tag)
);
CREATE INDEX IF NOT EXISTS idx_booru_saved_tags_recent ON booru_saved_tags(category, created_at DESC, id);
CREATE TABLE IF NOT EXISTS booru_saved_posts (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES input_assets(id) ON DELETE CASCADE,
  post_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booru_saved_posts_recent ON booru_saved_posts(created_at DESC, id);
`;

const postId = /^[1-9]\d{0,12}$/;
const fail = (status, message) => Object.assign(new Error(message), { status });
const tagName = value => typeof value === 'string' && /^[^\s,，\x00-\x1f]{1,300}$/u.test(value);

export function savedBooruTag(value) {
  if (!BOORU_CATEGORIES.includes(value?.category) || !tagName(value.tag)) throw fail(400, '画廊标签或分类无效。');
  return { category: value.category, tag: value.tag, translation: String(value.translation || '').trim().slice(0, 500) };
}

export function savedBooruPost(id, value) {
  if (!postId.test(id) || id !== value?.id || !['g', 's', 'q', 'e'].includes(value.rating)) {
    throw fail(400, '画廊图片资料无效。');
  }
  const tags = Object.fromEntries(BOORU_CATEGORIES.map(category => {
    const list = value.tags?.[category];
    if (!Array.isArray(list) || list.length > 1000 || !list.every(tagName)) throw fail(400, '画廊图片标签无效。');
    return [category, list];
  }));
  const stats = Object.fromEntries(['width', 'height', 'size', 'score', 'favorites'].map(key =>
    [key, Number.isSafeInteger(value[key]) ? value[key] : 0]));
  return { id, ...stats, tags, rating: value.rating, date: String(value.date || '').slice(0, 30),
    source: `https://danbooru.donmai.us/posts/${id}`, original: value.original === true };
}

export function openBooruLibrary({ db, serial, transaction }, { booru, assets }) {
  const post = id => db.prepare('SELECT * FROM booru_saved_posts WHERE id=?').get(id);
  const pending = new Map();
  const view = row => ({ ...savedBooruPost(row.id, JSON.parse(row.post_json)), assetId: row.asset_id, saved: true });
  return {
    async tags({ category = '', offset = 0 } = {}) {
      const where = BOORU_CATEGORIES.includes(category) ? ' WHERE category=?' : '';
      return serial(() => db.prepare(`SELECT * FROM booru_saved_tags${where} ORDER BY created_at DESC,id LIMIT 41 OFFSET ?`)
        .all(...(where ? [category, offset] : [offset])));
    },
    saveTags(entries) {
      if (!Array.isArray(entries) || !entries.length || entries.length > 5000) throw fail(400, '请选择有效的画廊标签。');
      const tags = entries.map(savedBooruTag);
      return serial(() => transaction(function* () {
        let added = 0;
        const write = db.prepare('INSERT OR IGNORE INTO booru_saved_tags VALUES (?,?,?,?,?)');
        const update = db.prepare("UPDATE booru_saved_tags SET translation=? WHERE category=? AND tag=? AND translation<>?");
        const now = Date.now();
        for (const { category, tag, translation } of tags) {
          const result = yield write.run(crypto.randomUUID(), category, tag, translation, now);
          added += result.changes;
          if (!result.changes && translation) yield update.run(translation, category, tag, translation);
        }
        return { added };
      }));
    },
    async removeTag(id) {
      await serial(() => db.prepare('DELETE FROM booru_saved_tags WHERE id=?').run(id));
      return { ok: true };
    },
    async posts(offset) {
      const rows = await serial(() => db.prepare('SELECT * FROM booru_saved_posts ORDER BY created_at DESC,id LIMIT 41 OFFSET ?').all(offset));
      return rows.map(view);
    },
    async get(id) {
      const row = await serial(() => post(id));
      if (!row) throw fail(404, '这张图片还未收藏。');
      return view(row);
    },
    async has(id) { return Boolean(await serial(() => post(id))); },
    savePost(id, signal) {
      if (pending.has(id)) return pending.get(id);
      const task = (async () => {
        const existing = await serial(() => post(id));
        if (existing) return view(existing);
        const detail = await booru.detail(id, { signal });
        let original = detail.original;
        let image;
        try { image = await booru.image(id, original ? 'original' : 'sample', { signal }); }
        catch (error) {
          if (!original || ![403, 404, 413].includes(error.status)) throw error;
          original = false;
          image = await booru.image(id, 'preview', { signal });
        }
        signal?.throwIfAborted();
        const asset = await assets.save(image.bytes, { mime: image.type, originalName: image.name });
        const snapshot = savedBooruPost(id, { ...detail, original });
        await serial(() => db.prepare('INSERT OR IGNORE INTO booru_saved_posts VALUES (?,?,?,?)')
          .run(id, asset.id, JSON.stringify(snapshot), Date.now()));
        return view(await serial(() => post(id)));
      })().finally(() => pending.delete(id));
      pending.set(id, task);
      return task;
    },
    async removePost(id) {
      await pending.get(id)?.catch(() => {});
      await serial(() => db.prepare('DELETE FROM booru_saved_posts WHERE id=?').run(id));
      return { ok: true };
    }
  };
}
