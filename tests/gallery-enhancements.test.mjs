import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { APP_SCHEMA } from '../service/storage/schema.js';
import { createGalleryIndex,GALLERY_INDEX_SCHEMA } from '../service/gallery-index.js';
import { createGalleryService,TRASH_KEEP_MS } from '../service/gallery.js';
import { createGalleryStore } from '../service/storage/gallery.js';
import { createImageTextIndex, IMAGE_SEARCH_SCHEMA } from '../service/storage/image-search.js';
import { runSteps } from '../service/port-flow.js';
import * as cursors from '../public/gallery-utils.js';
import { executeAndroidSql } from '../app/tests/android-sqlite-statements.mjs';

const db=new DatabaseSync(':memory:');
const legacy=APP_SCHEMA.replace(GALLERY_INDEX_SCHEMA,'');
executeAndroidSql(db,legacy);
const job=db.prepare("INSERT INTO jobs(id,batch_id,position,status,request_json,seed,initiated_at,created_at) VALUES(?,'run',1,'completed',?,42,?,?)");
const image=db.prepare(`INSERT INTO images(id,job_id,batch_id,original_name,thumb_name,mime,width,height,bytes,thumb_bytes,prompt,negative_prompt,params_json,seed,created_at,favorite)
  VALUES(?,?,'run','synthetic.png','synthetic.webp','image/png',512,768,1800000,16000,?,'error not positive',?,42,?,?)`);
const day=TRASH_KEEP_MS;
let now=50*day;
function seed(id,prompt,state,{favorite=0,at=now}={}){
  job.run('job-'+id,'{}',at,at);
  image.run(id,'job-'+id,prompt,typeof state==='string'?state:JSON.stringify(state),at,favorite);
}
const old={model:'nai-diffusion-5-full',characters:[
  {name:'银狼',enabled:true,promptTags:[{text:'blue hair',weight:1},{text:'secret inactive tag',enabled:false}],ucTags:[{text:'forbidden hands'}]},
  {name:'不在图里',enabled:false,promptTags:[{text:'missing role'}]}
],unused:'z'.repeat(4096)};
db.exec('BEGIN');
for(let i=0;i<20000;i++){
  const chosen=i%7===0;
  seed(`img-${String(i).padStart(5,'0')}`,chosen?'rainy city, 1.2::artist:sample_artist::':'dunes at sunrise',
    chosen?old:{model:'nai-diffusion-4-5-full',unused:old.unused},{favorite:i%2,at:40*day+Math.floor(i/4)});
}
seed('legacy-unknown','plain text','{malformed',{at:45*day});
db.exec('COMMIT');
const dbSize=()=> (db.prepare('PRAGMA page_count').get().page_count-db.prepare('PRAGMA freelist_count').get().freelist_count)*db.prepare('PRAGMA page_size').get().page_size;
const legacyBytes=dbSize();
executeAndroidSql(db,APP_SCHEMA);
executeAndroidSql(db,IMAGE_SEARCH_SCHEMA);
assert.equal(db.prepare('SELECT count(*) AS n FROM gallery_filter_index').get().n,0,'upgrade does not parse the old gallery at startup');
const tx=program=>{db.exec('BEGIN');try{const result=runSteps(program());db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
let yields=0;
const index=createGalleryIndex({db,serial:work=>work(),delay:async()=>{yields++;}});
const textIndex=createImageTextIndex({db,serial:work=>work(),delay:async()=>{}});
const deleted=[];
const gallery=createGalleryService({store:createGalleryStore(db,tx),cursors,effects:{prepareFilters:index.ready,prepareTextSearch:textIndex,deleteGalleryRows:async rows=>{deleted.push(...rows.map(r=>r.id));}},clock:{now:()=>now}});
const search=values=>gallery.list(new URLSearchParams({cursor:'',limit:'30',...values}));
const rss=process.memoryUsage().rss,t0=performance.now();
const constraints={model:'nai-diffusion-5-full',role:'银狼，blue_hair',artist:'artist:Sample Artist',positive:'rainy city',favorite:'no',since:String(40*day),until:String(41*day)};
const first=await search(constraints),indexedMs=performance.now()-t0;
assert.equal(first.total,1429);
assert.ok(yields>400,'backfill cooperatively yields between bounded batches');
const nextStart=performance.now();
const second=await search({...constraints,cursor:first.nextCursor,snapshot:first.snapshotCursor,count:'0'});
const warmMs=performance.now()-nextStart;
assert.equal(second.total,null,'continuation uses the previous count');
assert.equal(new Set([...first.images,...second.images].map(row=>row.id)).size,60);
assert.equal((await search({role:'不在图里'})).total,0);
assert.equal((await search({role:'secret inactive tag'})).total,0);
assert.equal((await search({positive:'forbidden hands'})).total,0);
assert.equal((await search({model:'unknown'})).images[0].id,'legacy-unknown');
assert.deepEqual(await gallery.modelFilters(),['nai-diffusion-4-5-full','nai-diffusion-5-full']);
assert.equal((await gallery.linkedJob(first.images[0].id)).seed,42);
assert.equal(await gallery.linkedJob('nonexistent'),null);
const sqliteBytes=dbSize()-legacyBytes;
assert.ok(sqliteBytes<5*1024*1024,'derived index is small compared with the original snapshots');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM image_search').get().n,0);
assert.equal((await search({q:'rainy city',model:'nai-diffusion-5-full'})).total,2858,'plain search recovers legacy records and combines with model filter');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM image_search').get().n,20001);
const target=first.images[0].id;
assert.equal((await gallery.trashSettings()).days,1);
await gallery.updateTrashSettings(7);
await assert.rejects(gallery.updateTrashSettings(4),{status:400});
await gallery.deleteImages([target]);
assert.equal((await gallery.listTrash()).images[0].expiresAt,now+7*day);
assert.equal((await search(constraints)).total,1428);
now+=3*day;
assert.equal((await gallery.purgeExpiredTrash()).purged,0);
await gallery.restoreTrash([target]);
assert.equal((await search(constraints)).total,1429,'restored image is indexed again');
await gallery.deleteImages([target]);
now+=3*day;
await gallery.updateTrashSettings(3);
assert.equal((await gallery.purgeExpiredTrash()).purged,1);
assert.deepEqual(deleted,[target]);
assert.equal((await gallery.trashSettings()).days,3);
assert.equal((await gallery.listTrash()).images.length,0);
console.log(`PASS 20,001 legacy images: index ${(sqliteBytes/1048576).toFixed(2)} MiB, backfill ${indexedMs.toFixed(0)} ms, subsequent filtered page ${warmMs.toFixed(1)} ms, Node RSS delta ${((process.memoryUsage().rss-rss)/1048576).toFixed(1)} MiB. Filters, cursor, linked task and trash expiry verified.`);
db.close();
