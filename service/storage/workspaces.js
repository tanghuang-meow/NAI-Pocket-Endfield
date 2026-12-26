import { flow } from '../port-flow.js';

// Append-only schema: no existing draft, scheme, image or account row changes.
export const WORKSPACE_SCHEMA = `CREATE TABLE IF NOT EXISTS creation_workspaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, data_json TEXT NOT NULL, cover_asset_id TEXT,
  revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS creation_workspace_snapshots (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('manual','generation','restore','recovery')),
  data_json TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspace_snapshot ON creation_workspace_snapshots(workspace_id, created_at DESC, id);
CREATE TABLE IF NOT EXISTS creation_workspace_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

export const MAX_WORKSPACES = 50;
export const MAX_WORKSPACE_SNAPSHOTS = 40;
const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };

export function createWorkspacesStore(db,transaction) {
  function* active() { return (yield db.prepare("SELECT value FROM creation_workspace_state WHERE key='active'").get())?.value || null; }
  function* setActive(id) { yield db.prepare("INSERT INTO creation_workspace_state(key,value) VALUES ('active',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(id); }
  function* get(id) { return yield db.prepare('SELECT * FROM creation_workspaces WHERE id=?').get(id); }
  function* requireItem(id) {
    const row = yield* get(id);
    if(!row)fail(404,'工作区不存在。');
    return row;
  }
  function* verifyActive(id) { if((yield* active()) !== id)fail(409,'当前工作区已变化，请重新打开工作区管理。'); }
  function verifyRevision(row,expected) { if(expected !== row.revision) fail(409,'工作区已有新的保存记录，请重新读取后再操作。'); }
  function* validatedCover(cover) {
    if(cover == null || cover === '') return null;
    if(!(yield db.prepare('SELECT id FROM input_assets WHERE id=?').get(cover))) fail(404,'封面图片不存在。');
    return cover;
  }
  function* insert({id,name,data,coverAssetId,now}) {
    const count = Number((yield db.prepare('SELECT COUNT(*) AS total FROM creation_workspaces').get()).total);
    if(count >= MAX_WORKSPACES) fail(409,`最多保留 ${MAX_WORKSPACES} 个工作区，请先整理旧项目。`);
    const cover = yield* validatedCover(coverAssetId);
    yield db.prepare('INSERT INTO creation_workspaces(id,name,data_json,cover_asset_id,revision,created_at,updated_at) VALUES (?,?,?,?,1,?,?)').run(id,name,data,cover,now,now);
    return yield* get(id);
  }
  function* update(row,changes,now) {
    const next = {
      name:changes.name ?? row.name, data_json:changes.data ?? row.data_json,
      cover_asset_id:Object.hasOwn(changes,'coverAssetId') ? yield* validatedCover(changes.coverAssetId) : row.cover_asset_id
    };
    if(Object.keys(next).every(key=>next[key] === row[key]))return row;
    const result=yield db.prepare('UPDATE creation_workspaces SET name=?,data_json=?,cover_asset_id=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').run(next.name,next.data_json,next.cover_asset_id,now,row.id,row.revision);
    if(!Number(result.changes))fail(409,'工作区已有新的保存记录，请重新读取后再操作。');
    return yield* get(row.id);
  }
  function* saveSource({fromId,fromData,expectedRevision,now}) {
    yield* verifyActive(fromId);
    const source = yield* requireItem(fromId);
    verifyRevision(source,expectedRevision);
    return yield* update(source,{data:fromData},now);
  }
  function* snapshot({id,workspaceId,label,kind,data,now}) {
    yield* requireItem(workspaceId);
    yield db.prepare('INSERT INTO creation_workspace_snapshots(id,workspace_id,label,kind,data_json,created_at) VALUES (?,?,?,?,?,?)').run(id,workspaceId,label,kind,data,now);
    // Keep the latest 40 snapshots. Prefer retaining explicit archives over
    // automatic generation history when the cap is reached.
    const prune = yield db.prepare(`SELECT id FROM creation_workspace_snapshots WHERE workspace_id=? AND id<>?
      ORDER BY CASE kind WHEN 'manual' THEN 0 WHEN 'recovery' THEN 1 WHEN 'restore' THEN 1 ELSE 2 END, created_at DESC,id DESC
      LIMIT -1 OFFSET ?`).all(workspaceId,id,MAX_WORKSPACE_SNAPSHOTS-1);
    for(const row of prune) yield db.prepare('DELETE FROM creation_workspace_snapshots WHERE id=?').run(row.id);
    return yield db.prepare('SELECT * FROM creation_workspace_snapshots WHERE id=?').get(id);
  }
  return {
    list:flow(function* () {
      return {rows:yield db.prepare(`SELECT w.id,w.name,w.cover_asset_id,w.revision,w.created_at,w.updated_at,
        (SELECT COUNT(*) FROM creation_workspace_snapshots s WHERE s.workspace_id=w.id) AS snapshot_count,
        CASE WHEN a.id IS NULL THEN 0 ELSE 1 END AS cover_exists
        FROM creation_workspaces w LEFT JOIN input_assets a ON a.id=w.cover_asset_id ORDER BY w.updated_at DESC,w.id`).all(),activeId:yield* active()};
    }),
    get:flow(get),
    bootstrap:flow(function* (record) { return yield transaction(function* () {
      let id = yield* active(), row = id ? yield* get(id) : null;
      if(!row)row = yield db.prepare('SELECT * FROM creation_workspaces ORDER BY updated_at DESC,id LIMIT 1').get();
      if(!row)row = yield* insert(record);
      if(id !== row.id)yield* setActive(row.id);
      return {row,activeId:row.id};
    }); }),
    create:flow(function* (record) { return yield transaction(function* () {
      const current = yield* active();
      if(record.activate && current)yield* saveSource(record);
      const row = yield* insert(record);
      if(record.activate)yield* setActive(row.id);
      return {row,activeId:record.activate?row.id:current};
    }); }),
    // A single conditional UPDATE does not leave an open native transaction
    // if Android closes or reloads the WebView during an autosave.
    patch:flow(function* ({id,changes,expectedRevision,now}) {
      const row = yield* requireItem(id);
      if(Object.hasOwn(changes,'data') && expectedRevision == null)fail(409,'保存草稿需要工作区版本。');
      if(expectedRevision != null)verifyRevision(row,expectedRevision);
      return yield* update(row,changes,now);
    }),
    switch:flow(function* (record) { return yield transaction(function* () {
      const target = yield* requireItem(record.targetId);
      const saved = yield* saveSource(record);
      yield* setActive(target.id);
      return {row:target.id===saved.id?saved:target,activeId:target.id};
    }); }),
    remove:flow(function* (id) { return yield transaction(function* () {
      if((yield* active()) === id)fail(409,'请先切换到其他工作区再删除。');
      yield* requireItem(id);
      yield db.prepare('DELETE FROM creation_workspace_snapshots WHERE workspace_id=?').run(id);
      yield db.prepare('DELETE FROM creation_workspaces WHERE id=?').run(id);
      return {ok:true};
    }); }),
    listSnapshots:flow(function* (id) {
      yield* requireItem(id);
      return yield db.prepare('SELECT id,workspace_id,label,kind,created_at FROM creation_workspace_snapshots WHERE workspace_id=? ORDER BY created_at DESC,id DESC').all(id);
    }),
    getSnapshot:flow(function* (id,snapshotId) {
      return yield db.prepare('SELECT * FROM creation_workspace_snapshots WHERE workspace_id=? AND id=?').get(id,snapshotId);
    }),
    snapshot:flow(function* (record) { return yield transaction(function* () { return yield* snapshot(record); }); }),
    restore:flow(function* (record) { return yield transaction(function* () {
      yield* verifyActive(record.workspaceId);
      const row = yield* requireItem(record.workspaceId);
      verifyRevision(row,record.expectedRevision);
      const target = yield db.prepare('SELECT * FROM creation_workspace_snapshots WHERE id=? AND workspace_id=?').get(record.snapshotId,record.workspaceId);
      if(!target)fail(404,'历史快照不存在。');
      // The current (possibly newer than the autosave) state is archived in
      // the same transaction, so a restore is reversible.
      if(record.currentData !== target.data_json)yield* snapshot({...record,id:record.restoreId,kind:'restore',label:'恢复前的状态',data:record.currentData});
      return yield* update(row,{data:target.data_json},record.now);
    }); }),
    removeSnapshot:flow(function* (id,snapshotId) {
      const result = yield db.prepare('DELETE FROM creation_workspace_snapshots WHERE workspace_id=? AND id=?').run(id,snapshotId);
      if(!Number(result.changes))fail(404,'历史快照不存在。');
      return {ok:true};
    })
  };
}
