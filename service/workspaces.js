import { sanitizeWorkspaceState } from '../public/workspace-state.js';

const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };
const name = value => {
  const result = typeof value === 'string' ? value.trim() : '';
  if(!result || result.length>100)fail(400,'工作区名称须为 1–100 个字符。');
  return result;
};
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) ? value : fail(400,'工作区标识无效。');
const revision = value => Number.isSafeInteger(value) && value>0 ? value : fail(400,'工作区版本无效。');
const data = value => {
  try { return JSON.stringify(sanitizeWorkspaceState(value)); }
  catch (error) { return fail(400,error.message); }
};
const cover = value => value == null ? null : id(value);
const rowItem = (row,includeData=true) => ({
  id:row.id,name:row.name,revision:row.revision,createdAt:row.created_at,updatedAt:row.updated_at,
  coverAssetId:row.cover_asset_id || null,coverUrl:row.cover_asset_id && row.cover_exists!==0 ? `/api/assets/${encodeURIComponent(row.cover_asset_id)}/original` : null,
  ...(includeData?{data:sanitizeWorkspaceState(JSON.parse(row.data_json))}:{snapshotCount:Number(row.snapshot_count)||0})
});
const snapshotItem = row => ({id:row.id,workspaceId:row.workspace_id,label:row.label,kind:row.kind,createdAt:row.created_at});
const resultItem = result => ({item:rowItem(result.row),activeId:result.activeId});

export function createWorkspacesService({store,clock,ids}) {
  const next = () => id(ids.next());
  const now = () => clock.now();
  const source = body => ({fromId:id(body.fromId),fromData:data(body.fromData),expectedRevision:revision(body.expectedRevision)});
  return {
    async list() {
      const result = await store.list();
      return {items:result.rows.map(row=>rowItem(row,false)),activeId:result.activeId};
    },
    async get(value) {
      const row = await store.get(id(value));
      if(!row)fail(404,'工作区不存在。');
      return rowItem(row);
    },
    async getSnapshot(value,snapshotId) {
      const row=await store.getSnapshot(id(value),id(snapshotId));
      if(!row)fail(404,'历史快照不存在。');
      return {...snapshotItem(row),data:sanitizeWorkspaceState(JSON.parse(row.data_json))};
    },
    async bootstrap(body) {
      return resultItem(await store.bootstrap({id:next(),name:'默认工作区',data:data(body.data),now:now()}));
    },
    async create(body) {
      const activate = body.activate === true;
      return resultItem(await store.create({id:next(),name:name(body.name),data:data(body.data),coverAssetId:cover(body.coverAssetId),activate,
        ...(activate && body.fromId ? source(body) : {}),now:now()}));
    },
    async patch(value,body) {
      const changes = {};
      if(Object.hasOwn(body,'name'))changes.name=name(body.name);
      if(Object.hasOwn(body,'data'))changes.data=data(body.data);
      if(Object.hasOwn(body,'coverAssetId'))changes.coverAssetId=cover(body.coverAssetId);
      return rowItem(await store.patch({id:id(value),changes,expectedRevision:body.expectedRevision==null?null:revision(body.expectedRevision),now:now()}));
    },
    async switch(body) {
      return resultItem(await store.switch({...source(body),targetId:id(body.targetId),now:now()}));
    },
    remove:value=>store.remove(id(value)),
    async listSnapshots(value) { return {items:(await store.listSnapshots(id(value))).map(snapshotItem)}; },
    async snapshot(value,body) {
      const kind = ['manual','generation','recovery'].includes(body.kind) ? body.kind : 'manual';
      const label = name(body.label || {manual:'手动存档',generation:'提交生成',recovery:'恢复未同步草稿'}[kind]);
      return snapshotItem(await store.snapshot({id:next(),workspaceId:id(value),kind,label,data:data(body.data),now:now()}));
    },
    async restore(value,body) {
      return rowItem(await store.restore({workspaceId:id(value),snapshotId:id(body.snapshotId),restoreId:next(),currentData:data(body.currentData),expectedRevision:revision(body.expectedRevision),now:now()}));
    },
    removeSnapshot:(value,snapshotId)=>store.removeSnapshot(id(value),id(snapshotId))
  };
}
