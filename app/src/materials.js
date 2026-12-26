import { Buffer } from 'buffer';
import { createMaterialsStore } from '../../service/storage/materials.js';
import { createMaterialsService } from '../../service/materials.js';
import { nativeFiles, nativeImages, localPath } from './files.js';
import { hashBytes } from './codecs.js';

export function openAssetThumbnails(assets) {
  const thumbs = new Map();
  return async function thumbnail(id) {
    const row = await assets.get(id);
    if (!row) throw new Error('素材没有预览图。');
    const target = localPath('input-thumbnails', `${row.id}.webp`);
    try { return await nativeFiles.read(target); } catch (error) {
      if (!(error.code === 'OS-PLUG-FILE-0008' || /does not exist|not found|no such file/i.test(error.message))) throw error;
    }
    if (!thumbs.has(id)) {
      const task = nativeImages.preview(localPath('input-assets', row.stored_name), target, 320).finally(() => thumbs.delete(id));
      thumbs.set(id, task);
    }
    await thumbs.get(id);
    return nativeFiles.read(target);
  };
}

export function openMaterials(database,assets,thumbnail=openAssetThumbnails(assets)) {
  return createMaterialsService({ store:database.store(createMaterialsStore(database.db,database.transaction)),assets,cache:assets.vibeCache,
    binary:Buffer,hash:hashBytes,ids:{next:()=>crypto.randomUUID()},clock:{now:()=>Date.now()},thumbnail
  });
}
