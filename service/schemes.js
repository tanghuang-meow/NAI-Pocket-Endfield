import { normalizeArtistPreference } from './artist-browser.js';
import { defaultInspirationTarget, inspirationContentKey, inspirationTags, INSPIRATION_TARGETS, naturalInspiration } from '../public/inspiration-state.js';

function safeJson(value, fallback = {}) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export class SchemesServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(status, message) {
  throw new SchemesServiceError(status, message);
}

const cleanField=(value,limit,label,{required=false}={})=>{
  if(value!=null&&typeof value!=='string')fail(400,`${label}格式无效。`);
  const text=String(value??'').trim();
  if((required&&!text)||text.length>limit)fail(400,`${label}需为 ${required?1:0}–${limit} 字符。`);
  return text;
};
function inspirationRow(row){
  let tags=[];
  try {tags=inspirationTags(JSON.parse(row.tags_json));}catch {/* legacy invalid content remains editable */}
  const kind=row.content_kind==='text'&&tags.length===1?'text':'tags';
  const target=INSPIRATION_TARGETS.includes(row.target)?row.target:defaultInspirationTarget(row.category);
  return {id:row.id,name:row.name,category:row.category,kind,target,tags,text:kind==='text'?tags[0].text:'',
    note:row.note||'',favorite:Boolean(row.favorite),previewAssetId:row.preview_asset_id||null,
    previewUrl:row.preview_asset_id?`/api/assets/${encodeURIComponent(row.preview_asset_id)}/original`:null,
    createdAt:row.created_at,updatedAt:row.updated_at};
}
async function normalizeInspiration(body){
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'灵感数据无效。');
  const name=cleanField(body.name,100,'名称',{required:true}),category=cleanField(body.category??'其他',50,'分类',{required:true}),note=cleanField(body.note,2000,'备注');
  const kind=body.kind??'tags';
  if(!['tags','text'].includes(kind))fail(400,'灵感类型无效。');
  let target=body.target??defaultInspirationTarget(category);
  target=typeof target==='string'?target.replace(/^character:.+:(prompt|uc)$/,'character:$1'):target;
  if(!INSPIRATION_TARGETS.includes(target))fail(400,'默认目标分区无效。');
  if(Object.hasOwn(body,'favorite')&&typeof body.favorite!=='boolean')fail(400,'收藏状态无效。');
  const previewAssetId=body.previewAssetId??null;
  if(previewAssetId!==null&&(typeof previewAssetId!=='string'||!(/^[0-9a-f-]{16,80}$/i.test(previewAssetId))))fail(400,'预览图片引用无效。');
  let tags;
  try{tags=kind==='text'?naturalInspiration(body.text):inspirationTags(body.tags);}catch(error){fail(400,error.message);}
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(inspirationContentKey(kind,target,tags)));
  const contentKey=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  return {name,category,note,kind,target,tags,contentKey,favorite:body.favorite===true,previewAssetId};
}

// Store methods may return values or promises. Atomic commands own their entire
// read/write sequence; clock.now and ids.next are called only when needed.
export function createSchemesService({ store, clock, ids, sanitizeState, includeArtistPreferences = false }) {
  const writePorts = { now: () => clock.now(), nextId: () => ids.next() };
  let lastInspirationOperation=null;
  return {
    async listSchemes() {
      const rows = await store.listSchemes();
      return rows.map(row => ({
        id: row.id,
        name: row.name,
        data: safeJson(row.data_json),
        isDefault: Boolean(row.is_default),
        coverImageId: row.cover_exists ? row.cover_image_id : null,
        coverThumbUrl: row.cover_exists ? `/api/images/${row.cover_image_id}/thumbnail` : null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }));
    },

    async createScheme(body) {
      const name = String(body.name || '').trim().slice(0, 100);
      if (!name) fail(400, '方案名称不能为空。');
      if (!body.data || typeof body.data !== 'object') fail(400, '方案数据无效。');
      // Checkpoints retain missing Img2Img/Inpaint media; queue validation is strict.
      const data = sanitizeState(body.data, { allowMissingMedia: true });
      const result = await store.createScheme({
        name, data, requestedCover: body.coverImageId,
        makeDefault: body.isDefault === true
      }, writePorts);
      if (!result) fail(409, '已有同名方案；请换一个名称。');
      return result;
    },

    async getScheme(id) {
      const row = await store.getScheme(id);
      if (!row) fail(404, '方案不存在。');
      return row;
    },

    async updateScheme(id, body, row) {
      if (!row) row = await store.getScheme(id);
      if (!row) fail(404, '方案不存在。');
      const name = String(body.name || row.name).trim().slice(0, 100);
      const data = sanitizeState(body.data || safeJson(row.data_json), { allowMissingMedia: true });
      await store.updateScheme({
        id, name, data, row,
        replaceCover: Object.prototype.hasOwnProperty.call(body, 'coverImageId'),
        requestedCover: String(body.coverImageId || '').trim(),
        makeDefault: body.isDefault === true
      }, writePorts);
      return { ok: true };
    },

    async deleteScheme(id) {
      if (!await store.deleteScheme(id)) fail(404, '方案不存在。');
      return { ok: true };
    },

    async listSnippets() {
      const rows = await store.listSnippets();
      return rows.map(row => ({
        id: row.id, name: row.name, category: row.category,
        tags: safeJson(row.tags_json, []), createdAt: row.created_at, updatedAt: row.updated_at
      }));
    },

    async saveSnippet(body) {
      const name = String(body.name || '').trim().slice(0, 100);
      const category = String(body.category || 'style').trim().slice(0, 50);
      const tags = Array.isArray(body.tags) ? body.tags.slice(0, 200) : [];
      if (!name || !tags.length) fail(400, '片段名称和 Tag 不能为空。');
      return store.saveSnippet({ name, category, tags }, writePorts);
    },

    async deleteSnippet(id) {
      if (!await store.deleteSnippet(id)) fail(404, '片段不存在。');
      return { ok: true };
    },

    async listInspirations(query={}){
      const bound=(value,fallback,max)=>Math.min(max,Math.max(0,Number.isFinite(Number(value))?Math.floor(Number(value)):fallback));
      const result=await store.listInspirations({query:cleanField(query.q,200,'搜索词'),category:cleanField(query.category,50,'分类'),
        favoriteOnly:query.favorite==='1',sort:['recent','oldest','name'].includes(query.sort)?query.sort:'recent',
        limit:Math.max(1,bound(query.limit??40,40,60)),offset:bound(query.offset,0,100000)});
      return {total:result.total,categories:result.categories,items:result.rows.map(inspirationRow)};
    },

    async saveInspiration(body){return store.saveInspiration(await normalizeInspiration(body),writePorts);},
    async updateInspiration(id,body){return store.updateInspiration(String(id),await normalizeInspiration(body),writePorts);},
    async manageInspirations(body){
      if(!body||!Array.isArray(body.ids)||!body.ids.length||body.ids.length>100||
        body.ids.some(id=>typeof id!=='string'||!id||id.length>100))fail(400,'请选择 1–100 条灵感。');
      const ids=[...new Set(body.ids)],action=body.action;
      if(!['favorite','category','delete'].includes(action))fail(400,'未知的批量操作。');
      let value=null;
      if(action==='category')value=cleanField(body.value,50,'分类',{required:true});
      if(action==='favorite'){if(typeof body.value!=='boolean')fail(400,'收藏状态无效。');value=body.value;}
      const {count,before,after}=await store.manageInspirations({ids,action,value},writePorts);
      const undoId=writePorts.nextId();
      lastInspirationOperation={undoId,before,after};
      return {ok:true,count,undoId};
    },
    async undoInspirations(body){
      const entry=lastInspirationOperation;
      if(!entry||body?.undoId!==entry.undoId)fail(409,'只能撤销本次打开应用后的最近一次批量整理。');
      const result=await store.undoInspirations(entry);
      if(lastInspirationOperation===entry)lastInspirationOperation=null;
      return result;
    },

    async exportBackup() {
      const { schemes, snippets, artistPreferences } = await store.exportBackup({ includeArtistPreferences });
      return {
        format: 'nai-pocket-backup-v1', exportedAt: clock.now(),
        schemes: schemes.map(item => ({ name: item.name, is_default: item.is_default, created_at: item.created_at, updated_at: item.updated_at, data: safeJson(item.data_json) })),
        snippets: snippets.map(item => ({ name: item.name, category: item.category, created_at: item.created_at, updated_at: item.updated_at, tags: safeJson(item.tags_json, []) })),
        ...(includeArtistPreferences ? { artistPreferences: artistPreferences.map(item => ({ artist: item.artist, favorite: Boolean(item.favorite), note: item.note })) } : {})
      };
    },

    async importBackup(body) {
      if (body.format !== 'nai-pocket-backup-v1') fail(400, '备份格式不正确。');
      const schemes = Array.isArray(body.schemes) ? body.schemes.slice(0, 500) : [];
      const snippets = Array.isArray(body.snippets) ? body.snippets.slice(0, 1000) : [];
      // Native-only optional v1 extension: validate before the shared transaction.
      
      let artistPreferences;
      if (includeArtistPreferences && Object.hasOwn(body, 'artistPreferences')) {
        if (!Array.isArray(body.artistPreferences) || body.artistPreferences.length > 50000) fail(400, '画师备份格式无效，最多支持 50000 条记录。');
        const records = body.artistPreferences.map(item => normalizeArtistPreference(item));
        artistPreferences = [...new Map(records.map(item => [item.artist, item])).values()];
      }
      const now = clock.now();
      const schemeRecords = [];
      for (const item of schemes) {
        if (!item?.name || !item?.data) continue;
        let data;
        try { data = sanitizeState(item.data, { allowMissingMedia: true }); } catch { continue; }
        schemeRecords.push({ name: String(item.name).slice(0, 100), data });
      }
      const snippetRecords = [];
      for (const item of snippets) {
        if (!item?.name || !Array.isArray(item.tags)) continue;
        snippetRecords.push({
          name: String(item.name).slice(0, 100),
          category: String(item.category || 'style').slice(0, 50), tags: item.tags.slice(0, 200)
        });
      }
      await store.importBackup({ schemes: schemeRecords, snippets: snippetRecords, now, ...(artistPreferences ? { artistPreferences } : {}) }, writePorts);
      return { ok: true, schemes: schemes.length, snippets: snippets.length, ...(artistPreferences ? { artistPreferences: artistPreferences.length } : {}) };
    }
  };
}
