import { nativeFiles } from './files.js';
import { PocketNative } from './providers.js';
import { createPortableBackup,backupPreferences } from '../../service/portable-backup.js';

export function openPortableBackup(database,media,assets) {
  return createPortableBackup({
    ...database,
    ids:{next:()=>crypto.randomUUID()},clock:{now:Date.now},
    files:{...nativeFiles,readText:async path=>(await nativeFiles.read(path)).toString('utf8')},
    archive:{
      build:(id,manifest,entries)=>PocketNative.backupBuild({id,manifest,entries}),
      pick:()=>PocketNative.backupPick(),
      copy:(id,entries)=>PocketNative.backupCopy({id,entries}),
      clear:id=>PocketNative.backupClear({id}),
      async export(path) {
        const name=`nai-pocket-local-${new Date().toISOString().slice(0,10)}.zip`;
        return (await PocketNative.exportFile({path,name,mime:'application/zip'})).saved;
      }
    },
    preferences:{
      read(){
        const values={};
        for(const key of ['nai-pocket-theme','nai-pocket-skin','nai-pocket-show-translations','nai-pocket-dense-tags','nai-pocket-focus-mode','nai-pocket-restore-merge']){
          try{values[key]=localStorage.getItem(key);}catch{}
        }
        return backupPreferences(values);
      },
      write(value){for(const [key,data] of Object.entries(backupPreferences(value)))localStorage.setItem(key,data);}
    },
    async registerMedia({assetIds,imageIds}) {
      for(const id of assetIds)await media.registerAsset(await assets.get(id));
      for(let offset=0;offset<imageIds.length;offset+=200)await media.registerIds(imageIds.slice(offset,offset+200));
    }
  });
}
