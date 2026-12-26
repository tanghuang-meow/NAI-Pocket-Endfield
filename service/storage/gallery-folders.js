import { flow } from '../port-flow.js';

const failure = (status, message) => Object.assign(new Error(message), { status });
const folderName = value => {
  const name = String(value ?? '').trim();
  if (!name || name.length > 32 || /[\r\n\x00-\x1f]/.test(name)) throw failure(400, '文件夹名称须为 1–32 个字符。');
  if (['全部', '未分类'].includes(name)) throw failure(400, '这是系统分类名称。');
  return name;
};

export function createGalleryFoldersStore(db, transaction) {
  const list = flow(function* () {
    return yield db.prepare('SELECT id,name FROM gallery_folders ORDER BY created_at,id').all();
  });
  const checkName = flow(function* (name, id = '') {
    if (yield db.prepare('SELECT id FROM gallery_folders WHERE name=? COLLATE NOCASE AND id<>?').get(name, id)) throw failure(409, '已存在同名文件夹。');
  });
  return {
    list,
    create: flow(function* (id, rawName) {
      const name = folderName(rawName);
      yield checkName(name);
      yield db.prepare('INSERT INTO gallery_folders(id,name,created_at) VALUES (?,?,?)').run(id, name, Date.now());
      return { id, name };
    }),
    rename: flow(function* (id, rawName) {
      const name = folderName(rawName);
      yield checkName(name, id);
      if (!(yield db.prepare('UPDATE gallery_folders SET name=? WHERE id=?').run(name, id)).changes) throw failure(404, '文件夹不存在。');
      return { id, name };
    }),
    remove: flow(function* (id) {
      if (!(yield db.prepare('DELETE FROM gallery_folders WHERE id=?').run(id)).changes) throw failure(404, '文件夹不存在。');
      return { ok: true };
    }),
    assign: flow(function* (rawIds, rawFolders, mode) {
      const ids = [...new Set(Array.isArray(rawIds) ? rawIds.filter(x => typeof x === 'string' && x.length <= 160) : [])];
      const folders = [...new Set(Array.isArray(rawFolders) ? rawFolders.filter(x => typeof x === 'string' && x.length <= 80) : [])];
      if (!ids.length || ids.length > 200 || !['add', 'move'].includes(mode) || !Array.isArray(rawFolders) || (mode === 'add' && !folders.length)) throw failure(400, '请选择有效的图片和目标文件夹。');
      if (folders.length > 500) throw failure(400, '一次选择的文件夹过多。');
      return yield transaction(function* () {
        for (const id of folders) if (!(yield db.prepare('SELECT id FROM gallery_folders WHERE id=?').get(id))) throw failure(404, '目标文件夹已不存在。');
        let count = 0;
        for (const id of ids) {
          if (!(yield db.prepare('SELECT id FROM images WHERE id=?').get(id))) continue;
          if (mode === 'move') yield db.prepare('DELETE FROM gallery_folder_members WHERE image_id=?').run(id);
          for (const folder of folders) yield db.prepare('INSERT OR IGNORE INTO gallery_folder_members(image_id,folder_id) VALUES (?,?)').run(id, folder);
          count++;
        }
        return { count };
      });
    })
  };
}
