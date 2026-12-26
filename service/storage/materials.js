import { flow } from '../port-flow.js';

export const MATERIAL_SCHEMA = `CREATE TABLE IF NOT EXISTS material_items (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('vibe','precise')), content_key TEXT NOT NULL,
  asset_id TEXT, thumb_id TEXT, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
  character_name TEXT NOT NULL DEFAULT '', outfit_name TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  favorite INTEGER NOT NULL DEFAULT 0, params_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, used_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE(kind, content_key)
);
CREATE INDEX IF NOT EXISTS idx_material_kind_updated ON material_items(kind, updated_at DESC, id);
CREATE TABLE IF NOT EXISTS vibe_cache_entries (
  content_key TEXT NOT NULL, model TEXT NOT NULL, information TEXT NOT NULL, stored_name TEXT NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY(content_key, model, information)
);
CREATE TABLE IF NOT EXISTS material_sets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('vibe','precise')),
  data_json TEXT NOT NULL, updated_at INTEGER NOT NULL
);`;

export function createMaterialsStore(db, transaction) {
  function* writeRow(row) {
      yield db.prepare(`INSERT INTO material_items(id,kind,content_key,asset_id,thumb_id,name,category,character_name,outfit_name,note,favorite,params_json,created_at,updated_at,used_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,character_name=excluded.character_name,outfit_name=excluded.outfit_name,note=excluded.note,favorite=excluded.favorite,params_json=excluded.params_json,updated_at=excluded.updated_at`)
        .run(row.id,row.kind,row.content_key,row.asset_id,row.thumb_id,row.name,row.category,row.character_name,row.outfit_name,row.note,row.favorite,row.params_json,row.created_at,row.updated_at,row.used_at);
  }
  return {
    get: flow(function* (id) { return yield db.prepare('SELECT * FROM material_items WHERE id=?').get(id); }),
    byContent: flow(function* (kind, key) { return yield db.prepare('SELECT * FROM material_items WHERE kind=? AND content_key=?').get(kind, key); }),
    list: flow(function* ({ kind, q = '', category = '', favorite = false, sort = 'recent', limit = 60, offset = 0 }) {
      const where = ['kind=?'], args = [kind];
      if (q) { where.push("instr(lower(name || ' ' || note || ' ' || character_name || ' ' || outfit_name),lower(?))>0"); args.push(q); }
      if (category) { where.push('category=?'); args.push(category); }
      if (favorite) where.push('favorite=1');
      const order = { recent: 'updated_at DESC,id', oldest: 'created_at ASC,id', name: 'name COLLATE NOCASE,id', used: 'used_at DESC,updated_at DESC,id' }[sort] || 'updated_at DESC,id';
      const total = (yield db.prepare(`SELECT COUNT(*) AS total FROM material_items WHERE ${where.join(' AND ')}`).get(...args)).total;
      const rows = yield db.prepare(`SELECT * FROM material_items WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, offset);
      const categories = (yield db.prepare("SELECT DISTINCT category FROM material_items WHERE kind=? AND category<>'' ORDER BY category").all(kind)).map(x => x.category);
      return { rows, total, categories };
    }),
    put: flow(writeRow),
    putMany: flow(function* (rows) { return yield transaction(function* () { for(const row of rows) yield* writeRow(row); }); }),
    batch: flow(function* (ids, action, value, now) {
      // Recent-use metadata can run after references have already appeared in
      // the editor. One statement cannot leave a transaction open on reload.
      if(action==='used'){
        if(ids.length)yield db.prepare(`UPDATE material_items SET used_at=? WHERE id IN (${ids.map(()=>'?').join(',')})`).run(now,...ids);
        return;
      }
      return yield transaction(function* () {
        for (const id of ids) {
          if (!(yield db.prepare('SELECT id FROM material_items WHERE id=?').get(id))) throw new Error('部分素材已不存在，请刷新后再操作。');
        }
        for (const id of ids) {
          if (action === 'delete') yield db.prepare('DELETE FROM material_items WHERE id=?').run(id);
          else if (action === 'favorite') yield db.prepare('UPDATE material_items SET favorite=?,updated_at=? WHERE id=?').run(value ? 1 : 0, now, id);
          else if (action === 'category') yield db.prepare('UPDATE material_items SET category=?,updated_at=? WHERE id=?').run(value, now, id);
        }
      });
    }),
    cache: flow(function* (key, model, info) { return yield db.prepare('SELECT * FROM vibe_cache_entries WHERE content_key=? AND model=? AND information=?').get(key,model,String(info)); }),
    encodings: flow(function* (key) { return yield db.prepare('SELECT model,information,stored_name FROM vibe_cache_entries WHERE content_key=? ORDER BY model,information').all(key); }),
    putCache: flow(function* (key, model, info, name, now) { yield db.prepare('INSERT INTO vibe_cache_entries VALUES (?,?,?,?,?) ON CONFLICT(content_key,model,information) DO UPDATE SET stored_name=excluded.stored_name,created_at=excluded.created_at').run(key,model,String(info),name,now); }),
    sets: flow(function* (kind) { return yield db.prepare('SELECT * FROM material_sets WHERE kind=? ORDER BY updated_at DESC').all(kind); }),
    putSet: flow(function* (id, kind, name, data, now) { yield db.prepare('INSERT INTO material_sets VALUES (?,?,?,?,?)').run(id,name,kind,JSON.stringify(data),now); }),
    deleteSet: flow(function* (id) { yield db.prepare('DELETE FROM material_sets WHERE id=?').run(id); })
  };
}
