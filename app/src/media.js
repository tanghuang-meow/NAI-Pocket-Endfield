import { createMediaService } from '../../service/media.js';
import { createGalleryService } from '../../service/gallery.js';
import { createGalleryStore } from '../../service/storage/gallery.js';
import { createGalleryFoldersStore } from '../../service/storage/gallery-folders.js';
import * as cursors from '../../public/gallery-utils.js';
import { nativeFiles, nativeImages, localPath } from './files.js';
import { PocketNative } from './providers.js';
import { createGalleryIndex } from '../../service/gallery-index.js';
import { createImageTextIndex } from '../../service/storage/image-search.js';

export const GALLERY_MEDIA_ROUTE_LIMIT = 3600;

export function openMedia(database, resourceStatus) {
  const { db, serial, transaction } = database;
  const registered = new Map();
  let registering=Promise.resolve();
  const registerSerial=work=>{
    const result=registering.then(work);registering=result.catch(()=>{});return result;
  };
  // A WebView restart can leave the Java map alive while this map is new.
  void registerSerial(()=>PocketNative.registerMedia({entries:[],clearGallery:true})).catch(()=>{});
  const roots = { original: 'originals', thumbnail: 'thumbnails', preview: 'previews' };
  const locate = (tier, name) => localPath(roots[tier], name);
  const read = (sql, id) => serial(() => db.prepare(sql).get(id));
  const media = createMediaService({ files: { ...nativeFiles, locate, previewName: row => `${row.original_name.split('/').slice(0, -1).join('/')}/${row.id}.webp`.replace(/^\//, '') }, images: nativeImages,
    store: {
      getThumbnail: id => read('SELECT thumb_name FROM images WHERE id=?', id),
      getOriginal: id => read('SELECT original_name,mime,created_at FROM images WHERE id=?', id),
      getPreview: id => read('SELECT id,original_name,preview_name,preview_bytes,mime FROM images WHERE id=?', id),
      updatePreview: (id, name, bytes) => serial(async () => (await db.prepare('UPDATE images SET preview_name=?,preview_bytes=? WHERE id=?').run(name, bytes, id)).changes)
    }
  });
  async function registerRows(rows, remove = false, trash = false) {
    const entries = rows.flatMap(row => ['original', 'thumbnail', 'preview'].map(tier => {
      const actual=tier==='preview'&&!row.preview_name?(trash?'thumbnail':'original'):tier;
      return {route:`/api/images/${trash?'trash/':''}${row.id}/${tier}`,remove,
        path:locate(actual,actual==='original'?row.original_name:actual==='thumbnail'?row.thumb_name:row.preview_name),
        mime:actual==='original'?row.mime:'image/webp'};
    }));
    return registerSerial(async()=>{
      const changed=entries.filter(entry=>!remove&&registered.get(entry.route)!==`${entry.path}|${entry.mime}`);
      for(let i=0;i<changed.length;i+=500)await PocketNative.registerMedia({entries:changed.slice(i,i+500)});
      if(remove){
        for(let i=0;i<entries.length;i+=500)await PocketNative.registerMedia({entries:entries.slice(i,i+500)});
      }
      for(const entry of entries){
        registered.delete(entry.route);
        if(!remove)registered.set(entry.route,`${entry.path}|${entry.mime}`);
      }
      if(registered.size>GALLERY_MEDIA_ROUTE_LIMIT){
        const excess=registered.size-GALLERY_MEDIA_ROUTE_LIMIT,evicted=[];
        for(const route of registered.keys()){evicted.push({route,remove:true});if(evicted.length===excess)break;}
        for(let i=0;i<evicted.length;i+=500)await PocketNative.registerMedia({entries:evicted.slice(i,i+500)});
        for(const entry of evicted)registered.delete(entry.route);
      }
    });
  }
  async function registerAsset(row) {
    if (row) await PocketNative.registerMedia({ entries: [{ route: `/api/assets/${row.id}/original`, path: localPath('input-assets', row.stored_name), mime: row.mime }] });
  }
  const filters=createGalleryIndex(database);
  const gallery = createGalleryService({ store: database.store(createGalleryStore(db, transaction)), cursors, effects: { resourceStatus,prepareFilters:filters.ready,prepareTextSearch:createImageTextIndex(database),
    async afterTrash(rows) { await registerRows(rows, true); await registerRows(rows, false, true); },
    async afterRestore(rows,{all}={}) { await registerRows(rows, true, true); if(!all)await registerRows(rows); },
    async deleteGalleryRows(rows) {
      for (const row of rows) {
        await nativeFiles.remove(locate('original', row.original_name)); await nativeFiles.remove(locate('thumbnail', row.thumb_name));
        if (row.preview_name) await nativeFiles.remove(locate('preview', row.preview_name));
      }
      await serial(() => transaction(function* () {
        for (const row of rows) { yield db.prepare('DELETE FROM images WHERE id=?').run(row.id); yield db.prepare('UPDATE jobs SET image_id=NULL WHERE id=?').run(row.job_id); }
      }));
      await registerRows(rows, true);
      await registerRows(rows, true, true);
      return {};
    }
  } });
  async function registerAssets() {
    // Existing workspaces can reference any input asset directly; gallery
    // images, in contrast, are registered only by lists and detail requests.
    let last='';
    for(;;){
      const rows=await serial(()=>db.prepare('SELECT id,stored_name,mime FROM input_assets WHERE id>? ORDER BY id LIMIT 200').all(last));
      if(!rows.length)break;
      await PocketNative.registerMedia({entries:rows.map(row=>({route:`/api/assets/${row.id}/original`,path:localPath('input-assets',row.stored_name),mime:row.mime}))});
      last=rows.at(-1).id;
    }
  }
  async function registerIds(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    for(let i=0;i<unique.length;i+=250){
      const batch=unique.slice(i,i+250);
      await registerRows(await serial(() => db.prepare(`SELECT id,original_name,thumb_name,preview_name,mime FROM images WHERE id IN (${batch.map(() => '?').join(',')})`).all(...batch)));
    }
  }
  async function registerTrashIds(ids) {
    for(let i=0;i<ids.length;i+=200){
      const batch=ids.slice(i,i+200);
      const rows=await serial(()=>db.prepare(`SELECT id,thumb_name,
        CASE WHEN json_valid(row_json) THEN json_extract(row_json,'$.original_name') END AS original_name,
        CASE WHEN json_valid(row_json) THEN json_extract(row_json,'$.preview_name') END AS preview_name,
        CASE WHEN json_valid(row_json) THEN json_extract(row_json,'$.mime') END AS mime
        FROM image_trash WHERE id IN (${batch.map(()=>'?').join(',')})`).all(...batch));
      await registerRows(rows.filter(row=>row.original_name&&row.thumb_name&&row.mime),false,true);
    }
  }
  async function trashMedia(id, tier) {
    const row = await gallery.getTrashImage(id);
    let actualTier = tier === 'preview' && !row.preview_name ? 'thumbnail' : tier;
    if (actualTier === 'preview') {
      const available = await nativeFiles.stat(locate('preview', row.preview_name)).then(stat => stat.isFile).catch(() => false);
      if (!available) actualTier = 'thumbnail';
    }
    return {
      file: locate(actualTier, actualTier === 'original' ? row.original_name : actualTier === 'thumbnail' ? row.thumb_name : row.preview_name),
      mime: actualTier === 'original' ? row.mime : 'image/webp'
    };
  }
  return { media, gallery, folders: database.store(createGalleryFoldersStore(db, transaction)), registerRows, registerIds, registerTrashIds, trashMedia, registerAsset, registerAssets };
}
