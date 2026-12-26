import { sanitizeWorkspaceState } from '../public/workspace-state.js';
import { inspirationTags } from '../public/inspiration-state.js';
import { hasVibeModel,vibeInformation,validVibeKey } from '../public/vibe-format.js';
import { imageExtension } from '../public/image-bytes.js';
import { savedBooruPost, savedBooruTag } from './storage/booru-library.js';

export const BACKUP_SECTIONS=Object.freeze({
  materials:'Vibe、角色参考与组合',workspaces:'创作工作区与历史',inspiration:'灵感库与方案',
  artists:'画师收藏与备注',preferences:'主题与界面偏好',gallery:'图库图片、生成参数和文件夹'
});
const EXPLICIT_PREFS={
  'nai-pocket-theme':['system','light','dark','blue-coral','rose-night'],
  'nai-pocket-skin':['endfield','atelier','prism','aurora','folio'],
  'nai-pocket-show-translations':['0','1'],'nai-pocket-dense-tags':['0','1'],'nai-pocket-focus-mode':['0','1'],
  'nai-pocket-restore-merge':['append','replace']
};
export function backupPreferences(input){
  return Object.fromEntries(Object.entries(EXPLICIT_PREFS).filter(([key,values])=>values.includes(input?.[key])).map(([key])=>[key,input[key]]));
}
const tableSpecs={
  material_items:'id kind content_key asset_id thumb_id name category character_name outfit_name note favorite params_json created_at updated_at used_at',
  material_sets:'id name kind data_json updated_at',
  vibe_cache_entries:'content_key model information stored_name created_at',
  creation_workspaces:'id name data_json cover_asset_id revision created_at updated_at',
  creation_workspace_snapshots:'id workspace_id label kind data_json created_at',
  snippets:'id name category tags_json created_at updated_at',
  snippet_details:'snippet_id content_kind target note favorite preview_asset_id content_key',
  booru_saved_tags:'id category tag translation created_at',
  booru_saved_posts:'id asset_id post_json created_at',
  schemes:'id name data_json is_default cover_image_id created_at updated_at',
  artist_preferences:'artist favorite note updated_at',
  gallery_folders:'id name created_at',
  gallery_folder_members:'image_id folder_id',
  images:'id job_id batch_id original_name thumb_name preview_name mime width height bytes thumb_bytes preview_bytes prompt negative_prompt params_json seed favorite note created_at kind',
  input_assets:'id stored_name original_name mime width height bytes sha256 created_at',
  jobs:'id batch_id position status request_json seed initiated_at created_at finished_at image_id'
};
const sections={
  materials:['material_items','material_sets'],workspaces:['creation_workspaces','creation_workspace_snapshots'],
  inspiration:['snippets','snippet_details','schemes','booru_saved_tags','booru_saved_posts'],artists:['artist_preferences'],preferences:[],gallery:['images','gallery_folders','gallery_folder_members']
};
const optionalTables = new Set(['booru_saved_tags','booru_saved_posts']);
const states={creation_workspaces:'data_json',creation_workspace_snapshots:'data_json',schemes:'data_json',images:'params_json'};
const assetFields={material_items:['asset_id','thumb_id'],creation_workspaces:['cover_asset_id'],snippet_details:['preview_asset_id'],booru_saved_posts:['asset_id']};
const record=(x)=>x&&typeof x==='object'&&!Array.isArray(x);
const id=x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x);
const assetId=x=>typeof x==='string'&&/^[a-f0-9-]{16,80}$/i.test(x);
const validEntry=x=>typeof x==='string'&&/^files\/\d{6}\.bin$/.test(x);
const imageMimes=['image/png','image/jpeg','image/webp'];
const numberFields=new Set('created_at updated_at used_at favorite revision is_default width height bytes thumb_bytes preview_bytes seed'.split(' '));
const fail=message=>{throw new Error(message);};
const json=value=>{try{return JSON.parse(value);}catch{fail('备份的记录数据无效。');}};
const fields=table=>tableSpecs[table].split(' ');
const selected=value=>{
  if(!Array.isArray(value)||!value.length||value.some(key=>!Object.hasOwn(sections,key)))fail('请选择有效的备份类别。');
  return [...new Set(value)];
};
function mediaRefs(state,asset,vibe) {
  const image=ref=>ref?.source==='asset'?asset(ref.id):null;
  if(state.imageWorkflow)for(const key of ['baseImage','maskImage']){
    const ref=state.imageWorkflow[key],next=image(ref);state.imageWorkflow[key]=next?{source:'asset',id:next}:null;
  }
  for(const item of [...(state.referenceControl?.precise||[]),...(state.referenceControl?.vibes||[])]) {
    if(item.vibeKey)vibe(item.vibeKey);
    const next=image(item.image);item.image=next?{source:'asset',id:next}:null;
  }
}
function materialItemParams(raw) {
  const out={};
  for(const key of ['model','strength','informationExtracted','type','fidelity'])if(typeof raw?.[key]==='string'||Number.isFinite(raw?.[key]))out[key]=raw[key];
  return out;
}
function project(row,table) {
  const result=Object.fromEntries(fields(table).map(key=>[key,row[key]??null]));
  if(states[table])result[states[table]]=JSON.stringify(sanitizeWorkspaceState(json(result[states[table]])));
  if(table==='material_items')result.params_json=JSON.stringify(materialItemParams(json(result.params_json)));
  if(table==='material_sets'){
    const list=json(result.data_json);
    if(!Array.isArray(list)||list.length>16)fail('参考组合格式无效。');
    result.data_json=JSON.stringify(list.map(item=>({
      image:item?.image?.source==='asset'&&assetId(item.image.id)?{source:'asset',id:item.image.id}:null,
      ...(validVibeKey(item?.vibeKey)?{vibeKey:item.vibeKey}:{}),params:materialItemParams(item?.params)
    })));
  }
  if(table==='snippets')result.tags_json=JSON.stringify(inspirationTags(json(result.tags_json)));
  if(table==='booru_saved_tags')Object.assign(result,savedBooruTag(result));
  if(table==='booru_saved_posts'){
    if(!assetId(result.asset_id))fail('画廊收藏缺少本机图片。');
    result.post_json=JSON.stringify(savedBooruPost(result.id,json(result.post_json)));
  }
  return result;
}
function walkRow(row,table,asset,vibe) {
  for(const field of assetFields[table]||[])if(row[field])row[field]=asset(row[field]);
  if(states[table]){
    const state=json(row[states[table]]);
    mediaRefs(state,asset,vibe);row[states[table]]=JSON.stringify(state);
  }
  if(table==='material_items'&&row.kind==='vibe')vibe(row.content_key);
  if(table==='material_sets'){
    const items=json(row.data_json);
    mediaRefs({referenceControl:{vibes:items}},asset,vibe);row.data_json=JSON.stringify(items);
  }
  return row;
}
const MAX_ROWS=60000,MAX_JSON=24*1024*1024;
const COPY_PATH=/^(?:input-assets|vibe-cache|originals|thumbnails|previews)\/[\w./-]+$/;
const safePath=x=>COPY_PATH.test(x)&&!x.includes('..')&&!x.includes('//')&&!x.endsWith('/');
function assertFieldTypes(row,table) {
  if(!record(row))fail('备份中含无效记录。');
  // Only fields explicitly allowed by this version ever reach SQL.
  for(const key of fields(table)){
    const value=row[key];
    if(value==null){
      if(!['asset_id','thumb_id','cover_asset_id','preview_asset_id','cover_image_id','content_key','width','height'].includes(key))fail(`备份缺少 ${table}.${key}。`);
    }else if(numberFields.has(key)){
      if(!Number.isSafeInteger(value)||value<0)fail(`备份数值无效：${key}。`);
    }else if(typeof value!=='string'||value.length>4*1024*1024)fail(`备份字段无效：${key}。`);
  }
  for(const key of ['id','snippet_id','workspace_id','image_id','folder_id'])if(key in row&&!id(row[key]))fail('备份中的记录标识无效。');
  if(table==='input_assets'&&(!assetId(row.id)||!imageMimes.includes(row.mime)||!validVibeKey(row.sha256)||!row.bytes))fail('素材图片记录无效。');
  if(table==='images'&&(!imageMimes.includes(row.mime)||!row.bytes||!row.thumb_bytes))fail('图库图片记录无效。');
  if(table==='vibe_cache_entries'){
    if(!validVibeKey(row.content_key)||!hasVibeModel(row.model))fail('Vibe 编码索引无效。');
    vibeInformation(Number(row.information));
  }
  if(['material_items','material_sets'].includes(table)&&!['vibe','precise'].includes(row.kind))fail('参考素材类型无效。');
  if(table==='material_items'&&!validVibeKey(row.content_key))fail('参考素材键无效。');
  if(table==='creation_workspace_snapshots'&&!['manual','generation','restore','recovery'].includes(row.kind))fail('工作区历史记录无效。');
}
export function parsePortableBackup(raw) {
  if(typeof raw!=='string'||raw.length>MAX_JSON)fail('备份清单过大。');
  const manifest=json(raw);
  if(manifest?.format!=='nai-pocket-local-backup'||manifest.version!==1||!record(manifest.tables))fail('此备份版本与当前应用不兼容。');
  const picked=selected(manifest.sections);
  const permitted=[...picked.flatMap(key=>sections[key]),'input_assets','vibe_cache_entries'];
  const tables={};let count=0;
  for(const table of permitted) {
    const rows=manifest.tables[table] ?? (optionalTables.has(table)?[]:null);
    if(!Array.isArray(rows)||((count+=rows.length)>MAX_ROWS))fail('备份记录过多或清单不完整。');
    const seen=new Set();
    tables[table]=rows.map(row=>{
      assertFieldTypes(row,table);
      for(const key of table==='images'?['original_name','thumb_name','preview_name']:['input_assets','vibe_cache_entries'].includes(table)?['stored_name']:[])
        if((key!=='preview_name'||row[key])&&!validEntry(row[key]))fail('备份文件索引无效。');
      const key=row.id??row.snippet_id??row.artist??(table==='gallery_folder_members'?`${row.image_id}/${row.folder_id}`:`${row.content_key}/${row.model}/${row.information}`);
      if(seen.has(key))fail('备份清单含重复标识。');seen.add(key);
      return project(row,table);
    });
  }
  return {sections:picked,tables,preferences:backupPreferences(manifest.preferences),createdAt:Number(manifest.createdAt)||0};
}

export function createPortableBackup({db,serial,transaction,files,archive,preferences,ids,clock,registerMedia=async()=>{}}) {
  const pickTable=(table,where='',args=[])=>db.prepare(`SELECT ${fields(table).join(',')} FROM ${table}${where} LIMIT ?`).all(...args,MAX_ROWS+1);
  const first=(table,where,...args)=>db.prepare(`SELECT ${fields(table).join(',')} FROM ${table} WHERE ${where} LIMIT 1`).get(...args);
  const insert=(table,row)=>db.prepare(`INSERT INTO ${table}(${fields(table).join(',')}) VALUES(${fields(table).map(()=>'?').join(',')})`).run(...fields(table).map(key=>row[key]??null));
  const hasFile=path=>files.stat(path).then(stat=>stat.isFile).catch(()=>false);
  const counts=tables=>Object.fromEntries(Object.entries(sections).map(([key,names])=>[key,names.filter(x=>!['snippet_details','gallery_folder_members'].includes(x)).reduce((n,table)=>n+(tables[table]?.length||0),0)]));
  let busy=false;
  const exclusive=async work=>{if(busy)fail('另一个备份操作正在执行。');busy=true;try{return await work();}finally{busy=false;}};
  async function exportPlan(request) {
    const keys=selected(request),tables={},assets=new Set(),vibes=new Set(),entries=[],byPath=new Map();
    let total=0;
    function addFile(tier,name){
      const path=`${tier}/${name}`;
      if(!safePath(path))fail('本地文件路径无效，未创建备份。');
      if(byPath.has(path))return byPath.get(path);
      if(entries.length>=MAX_ROWS)fail('这次备份的图片过多，请取消图库备份后重试。');
      const entry=`files/${String(entries.length+1).padStart(6,'0')}.bin`;
      entries.push({entry,path});byPath.set(path,entry);return entry;
    }
    for(const table of keys.flatMap(key=>sections[key])){
      if(states[table]){
        const column=states[table];
        const size=await db.prepare(`SELECT COALESCE(SUM(length(${column})),0) AS size FROM ${table}`).get();
        if(Number(size.size)>MAX_JSON)fail('所选创作记录过多，请分开备份。');
      }
      const rows=await pickTable(table);
      if((total+=rows.length)>MAX_ROWS)fail('备份记录过多，请分开备份。');
      tables[table]=rows.map(raw=>{
        const row=walkRow(project(raw,table),table,key=>{assets.add(key);return key;},key=>vibes.add(key));
        if(table==='images'){
          row.original_name=addFile('originals',row.original_name);
          row.thumb_name=addFile('thumbnails',row.thumb_name);
          row.preview_name='';row.preview_bytes=0;
        }
        if(table==='schemes'&&!keys.includes('gallery'))row.cover_image_id=null;
        return row;
      });
    }
    tables.input_assets=[];
    const allAssets=(await pickTable('input_assets')).filter(row=>assets.has(row.id));
    const found=new Set(allAssets.map(row=>row.id));
    if([...assets].some(key=>!found.has(key)))fail('所选资料引用了缺失的本地图片，请整理后重试。');
    for(const row of allAssets){
      tables.input_assets.push({...row,stored_name:addFile('input-assets',row.stored_name)});
      vibes.add(row.sha256);
    }
    tables.vibe_cache_entries=(await pickTable('vibe_cache_entries')).filter(row=>vibes.has(row.content_key)).map(row=>({...row,stored_name:addFile('vibe-cache',row.stored_name)}));
    const manifest=JSON.stringify({format:'nai-pocket-local-backup',version:1,sections:keys,tables,
      preferences:keys.includes('preferences')?backupPreferences(preferences.read()):{},createdAt:clock.now()});
    if(new TextEncoder().encode(manifest).length>MAX_JSON)fail('所选记录过多，请分开备份。');
    return {manifest,entries,counts:counts(tables)};
  }
  async function restoreTables(manifest,picked,duplicate,session,checks) {
    const wanted=selected(picked);
    if(wanted.some(key=>!manifest.sections.includes(key)))fail('所选类别不在此次备份中。');
    const tables=manifest.tables,report={added:0,skipped:0,assetIds:[],imageIds:[]},moves=[];
    const assetMap=new Map(),workspaceMap=new Map(),imageMap=new Map(),snippetMap=new Map(),folderMap=new Map();
    const needAssets=new Set(),needVibes=new Set();
    const cloneRows=table=>tables[table]?.map(row=>({...row}))||[];
    const remapAsset=old=>assetMap.get(old)||null;
    for(const table of wanted.flatMap(key=>sections[key]))
      for(const row of cloneRows(table))walkRow(row,table,key=>{needAssets.add(key);return key;},key=>needVibes.add(key));
    function move(entry,path,{bytes,sha256}={}) {
      if(!validEntry(entry)||!safePath(path))fail('恢复文件引用无效。');
      const check=checks.get(entry);
      if(!check||!check.bytes||bytes!=null&&check.bytes!==bytes||sha256&&check.sha256!==sha256)fail('备份媒体与校验记录不一致。');
      moves.push({entry,path});
    }
    const put=async(table,row)=>{await insert(table,row);report.added++;};
    const safeId=(value,existing)=>!existing&&id(value)?value:ids.next();
    const miss=()=>{report.skipped++;};
    let copied=false;
    try{
      await transaction(function*(){return yield (async()=>{
        for(const row of cloneRows('input_assets'))if(needAssets.has(row.id)){
          const old=row.id;
          needVibes.add(row.sha256);
          const match=await first('input_assets','sha256=?',row.sha256);
          if(match&&await hasFile(`input-assets/${match.stored_name}`)){assetMap.set(old,match.id);continue;}
          row.id=match?.id||safeId(old,await first('input_assets','id=?',old));
          const entry=row.stored_name;
          row.stored_name=`${ids.next()}.${imageExtension(row.mime)}`;
          move(entry,`input-assets/${row.stored_name}`,{bytes:row.bytes,sha256:row.sha256});
          if(match)await db.prepare('UPDATE input_assets SET stored_name=? WHERE id=?').run(row.stored_name,match.id);
          else await insert('input_assets',row);
          assetMap.set(old,row.id);report.assetIds.push(row.id);
        }
        if([...needAssets].some(key=>!assetMap.has(key)))fail('备份缺少所选资料需要的图片。');
        for(const row of cloneRows('vibe_cache_entries'))if(needVibes.has(row.content_key)){
          const current=await first('vibe_cache_entries','content_key=? AND model=? AND information=?',row.content_key,row.model,row.information);
          if(current&&await hasFile(`vibe-cache/${current.stored_name}`)){miss();continue;}
          const entry=row.stored_name;
          if(checks.get(entry)?.bytes>2*1024*1024)fail('备份中的 Vibe 编码过大。');
          row.stored_name=`${ids.next()}.bin`;
          move(entry,`vibe-cache/${row.stored_name}`);
          if(current)await db.prepare('UPDATE vibe_cache_entries SET stored_name=?,created_at=? WHERE content_key=? AND model=? AND information=?').run(row.stored_name,row.created_at,row.content_key,row.model,row.information);
          else await put('vibe_cache_entries',row);
        }
        for(const key of wanted){
          if(key==='preferences')continue;
          for(const table of sections[key])for(const raw of cloneRows(table)){
            const row=walkRow(raw,table,remapAsset,()=>{});
            if(table==='images'){
              const old=row.id,existing=await first('images','id=?',old);
              if(existing&&duplicate==='keep'){imageMap.set(old,existing.id);miss();continue;}
              row.id=safeId(old,existing||await db.prepare('SELECT id FROM image_trash WHERE id=?').get(old));
              row.job_id=ids.next();row.batch_id=ids.next();
              const original=`${ids.next()}.${imageExtension(row.mime)}`,thumb=`${ids.next()}.webp`;
              move(row.original_name,`originals/${original}`,{bytes:row.bytes});
              move(row.thumb_name,`thumbnails/${thumb}`,{bytes:row.thumb_bytes});
              row.original_name=original;row.thumb_name=thumb;row.preview_name='';row.preview_bytes=0;
              await insert('jobs',{id:row.job_id,batch_id:row.batch_id,position:1,status:'completed',request_json:'{}',seed:row.seed,
                initiated_at:row.created_at,created_at:row.created_at,finished_at:row.created_at,image_id:row.id});
              await put(table,row);imageMap.set(old,row.id);report.imageIds.push(row.id);continue;
            }
            if(table==='gallery_folders'){
              const old=row.id,existing=await first(table,'name=? COLLATE NOCASE',row.name);
              if(existing){folderMap.set(old,existing.id);miss();continue;}
              row.id=safeId(old,await first(table,'id=?',old));await put(table,row);folderMap.set(old,row.id);continue;
            }
            if(table==='gallery_folder_members'){
              const image=imageMap.get(row.image_id),folder=folderMap.get(row.folder_id);
              if(image&&folder)await db.prepare('INSERT OR IGNORE INTO gallery_folder_members VALUES (?,?)').run(image,folder);
              continue;
            }
            if(table==='artist_preferences'){
              if(await first(table,'artist=?',row.artist)){miss();continue;}
              await put(table,row);continue;
            }
            if(table==='booru_saved_tags'||table==='booru_saved_posts'){
              const match=table==='booru_saved_tags'?await first(table,'category=? AND tag=?',row.category,row.tag):await first(table,'id=?',row.id);
              if(match){miss();continue;}
              if(table==='booru_saved_tags')row.id=safeId(row.id,await first(table,'id=?',row.id));
              await put(table,row);continue;
            }
            if(table==='material_items'&&(await first(table,'kind=? AND content_key=?',row.kind,row.content_key))){miss();continue;}
            if(table==='snippet_details'){
              row.snippet_id=snippetMap.get(row.snippet_id);
              if(row.snippet_id)await insert(table,row);
              continue;
            }
            if(table==='creation_workspace_snapshots'){
              row.workspace_id=workspaceMap.get(row.workspace_id);
              if(!row.workspace_id){miss();continue;}
              const snapshotCount=await db.prepare('SELECT COUNT(*) AS n FROM creation_workspace_snapshots WHERE workspace_id=?').get(row.workspace_id);
              if(Number(snapshotCount.n)>=40){miss();continue;}
            }
            const old=row.id;
            const existing=await first(table,'id=?',old);
            let named=null;
            if(['snippets','schemes'].includes(table))named=await first(table,'name=? COLLATE NOCASE',row.name);
            if((existing||named)&&duplicate==='keep'){miss();continue;}
            if(table==='creation_workspaces'){
              const existing=await db.prepare('SELECT COUNT(*) AS n FROM creation_workspaces').get();
              if(Number(existing.n)>=50)fail('恢复会超过 50 个工作区，请先整理现有工作区。');
            }
            if(named){
              const base=row.name.slice(0,80);let i=1;
              do{row.name=`${base}（备份 ${i++}）`;}while(await first(table,'name=? COLLATE NOCASE',row.name));
            }
            row.id=safeId(old,existing);
            if(table==='schemes'){row.is_default=0;row.cover_image_id=imageMap.get(row.cover_image_id)||null;}
            if(table==='creation_workspaces')row.revision=1;
            await put(table,row);
            if(table==='creation_workspaces')workspaceMap.set(old,row.id);
            if(table==='snippets')snippetMap.set(old,row.id);
          }
        }
        if(moves.length){await archive.copy(session,moves);copied=true;}
      })();});
    }catch(error){
      // Copy is all-or-nothing on the native side. If SQLite commit fails
      // after a successful copy, only this operation's unique paths are removed.
      if(copied)for(const {path} of moves)await files.remove(path).catch(()=>{});
      throw error;
    }
    if(wanted.includes('preferences')){
      // Preferences live outside SQLite and are not rows in report.added.
      try{
        await preferences.write(manifest.preferences);
        report.preferencesRestored=Object.keys(manifest.preferences).length;
      }catch{report.preferencesSkipped=true;}
    }
    return report;
  }
  function checkMap(raw) {
    const map=new Map();
    for(const line of raw.trim().split('\n')){
      const parts=line.split(' ');
      if(parts.length!==3||!validVibeKey(parts[0])||!/^\d+$/.test(parts[1]))fail('备份校验记录无效。');
      if(parts[2]==='manifest.json')continue;
      if(!validEntry(parts[2])||map.has(parts[2]))fail('备份校验索引无效。');
      map.set(parts[2],{sha256:parts[0],bytes:Number(parts[1])});
    }
    return map;
  }
  let staged=null;
  return {
    export:keys=>exclusive(async()=>{
      const plan=await serial(()=>exportPlan(keys)),session=ids.next();
      try{
        const built=await archive.build(session,plan.manifest,plan.entries);
        return {saved:await archive.export(built.path),bytes:built.bytes,counts:plan.counts};
      }finally{await archive.clear(session).catch(()=>{});}
    }),
    open:()=>exclusive(async()=>{
      if(staged){await archive.clear(staged.session);staged=null;}
      const result=await archive.pick();
      if(result.cancelled)return {cancelled:true};
      const session=result.id;
      try{
        const [manifest,checks]=await Promise.all([files.readText(`backup-exchange/${session}/manifest.json`),files.readText(`backup-exchange/${session}/checksums.txt`)]);
        const parsed=parsePortableBackup(manifest);
        staged={session,manifest:parsed,checks:checkMap(checks)};
        return {sections:parsed.sections,counts:counts(parsed.tables),createdAt:parsed.createdAt,bytes:result.bytes};
      }catch(error){await archive.clear(session).catch(()=>{});throw error;}
    }),
    restore:(keys,duplicate)=>exclusive(async()=>{
      if(!staged)fail('请先选择一个备份文件。');
      const valid=selected(keys);
      if(!['keep','copy'].includes(duplicate))fail('重复项处理方式无效。');
      const {manifest,session,checks}=staged;
      // Restore gallery before schemes so cover IDs can follow the new image.
      const ordered=[...(valid.includes('gallery')?['gallery']:[]),...valid.filter(key=>key!=='gallery')];
      const result=await serial(()=>restoreTables(manifest,ordered,duplicate,session,checks));
      staged=null;await archive.clear(session).catch(()=>{});
      try{await registerMedia(result);}catch{result.refresh=true;}
      return result;
    }),
    cancel:()=>exclusive(async()=>{if(staged){await archive.clear(staged.session);staged=null;}})
  };
}
