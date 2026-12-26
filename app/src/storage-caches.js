export const DANBOORU_MEMORY_CACHE = 'danbooru-memory';
export const CODEX_DISK_CACHE = 'codex-cache';
export const STORAGE_CACHES = Object.freeze({
  'artist-cache': '画师例图缓存',
  previews: '图库预览缓存',
  'input-thumbnails': '素材缩略图缓存',
  [DANBOORU_MEMORY_CACHE]: 'Danbooru 临时图片（内存）',
  [CODEX_DISK_CACHE]: '法典离线缓存'
});
