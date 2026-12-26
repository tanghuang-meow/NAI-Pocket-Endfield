import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { makePngFixture } from '../../tests/png-metadata-fixtures.mjs';

export async function runGalleryEnhancementChecks({page,db,dataRoot,media,temporary}) {
  const ready=()=>page.waitForFunction(()=>document.querySelector('#appView')?.getAttribute('aria-busy')==='false'&&!document.body.classList.contains('native-booting'));
  const request=(url,method='GET',body)=>page.evaluate(async({url,method,body})=>{
    const r=await fetch(url,{method,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(!r.ok)throw new Error((await r.json()).error);
    return r.json();
  },{url,method,body});
  await ready();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-tab=gallery]').click();
  await page.locator('#galleryScopeTrash').click();
  const retention=page.locator('#galleryTrashDays');
  await page.getByText('回收站是空的。',{exact:true}).waitFor();
  assert.equal(await retention.inputValue(),'1','an empty bin has a retention control');
  await retention.selectOption('7');
  await page.getByText(/删除后保留 7 天/).waitFor();
  await retention.selectOption('1');
  const shortening=page.locator('.confirm-sheet').filter({hasText:'缩短回收站保留时间'});
  await shortening.getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await retention.inputValue(),'7');
  await retention.selectOption('3');
  await shortening.getByRole('button',{name:'确认缩短',exact:true}).click();
  await page.getByText(/删除后保留 3 天/).waitFor();

  const image=makePngFixture({width:64,height:64,rgba:Buffer.alloc(64*64*4,200)});
  for(const [dir,name] of [['originals','enhanced.png'],['thumbnails','enhanced.webp']]){
    await fs.mkdir(path.join(dataRoot,dir),{recursive:true});await fs.writeFile(path.join(dataRoot,dir,name),image);
  }
  const j=db.prepare("INSERT INTO jobs(id,batch_id,position,status,request_json,seed,attempts,initiated_at,created_at) VALUES (?,'test-batch',1,'completed','{}',42,1,?,?)");
  const i=db.prepare(`INSERT INTO images(id,job_id,batch_id,original_name,thumb_name,mime,width,height,bytes,thumb_bytes,prompt,negative_prompt,params_json,seed,created_at,favorite)
    VALUES (?,?,'test-batch','enhanced.png','enhanced.webp','image/png',64,64,?,? ,?,'',?,42,?,?)`);
  const t=Date.now()-40_000;
  const n=1280,fixtureId='enhance-01279';
  db.exec('BEGIN');
  for(let k=0;k<n;k++){
    const id=`enhance-${String(k).padStart(5,'0')}`,job=`job-${id}`,at=t+k;
    j.run(job,at,at);
    const state=k===n-1?{model:'nai-diffusion-5-full',characters:[{name:'银狼',promptTags:[{text:'blue hair',weight:1}]}]}:{model:'nai-diffusion-4-5-full'};
    i.run(id,job,image.length,image.length,k===n-1?'rainy city, artist:sample':'dunes',JSON.stringify(state),at,k%2);
  }
  db.prepare("INSERT INTO job_logs(job_id,level,phase,message,created_at) VALUES (?,'info','completed','测试任务已完成',?)").run(`job-${fixtureId}`,t);
  db.exec('COMMIT');
  await page.reload();await ready();
  await page.locator('[data-tab=gallery]').click();
  const cards=page.locator('#galleryGrid [data-gallery-id]');
  await cards.first().waitFor();
  assert.ok([...media].filter(([url])=>url.startsWith('/api/images/')).length<500,'startup does not register all 1,280 gallery records');
  await page.locator('#galleryAdvancedFilters').click();
  const filters=page.locator('[data-gallery-filters]');
  await filters.getByLabel('模型',{exact:true}).selectOption('nai-diffusion-5-full');
  await filters.getByLabel('角色',{exact:true}).fill('银狼');
  await filters.getByLabel('画师',{exact:true}).fill('sample');
  await filters.getByLabel('正向提示词',{exact:true}).fill('rainy city');
  await filters.getByLabel('收藏状态').selectOption('only');
  await filters.getByRole('button',{name:'应用筛选'}).click();
  await page.waitForFunction(()=>document.querySelector('#galleryResultSummary').textContent.includes('1 / 1'));
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(x=>x.dataset.galleryId)),[fixtureId]);
  await cards.first().locator('img').click();
  await page.locator('#dialogGalleryJob').click();
  const details=page.locator('[data-gallery-job]');
  await details.getByText('测试任务已完成',{exact:true}).waitFor();
  assert.ok((await details.textContent()).includes(`job-${fixtureId}`));
  await details.getByRole('button',{name:'关闭',exact:true}).click();
  await page.locator('#closeDialogButton').click();
  const model = page.locator('#galleryModelFilter');
  assert.equal(await model.inputValue(),'nai-diffusion-5-full','advanced and quick filters share a selection');
  await page.reload(); await ready();
  await page.locator('[data-tab=gallery]').click();
  assert.equal(await model.inputValue(),'nai-diffusion-5-full','model selection survives relaunch');
  await page.waitForFunction(()=>document.querySelector('#galleryResultSummary').textContent.includes('1 / 1'));
  assert.deepEqual(await cards.evaluateAll(nodes=>nodes.map(x=>x.dataset.galleryId)),[fixtureId]);
  await model.selectOption('nai-diffusion-4-5-full');
  await page.waitForFunction(()=>document.querySelector('#galleryResultSummary').textContent.includes('/ 1279'));
  await page.locator('#galleryAdvancedFilters').click();
  assert.equal(await filters.getByLabel('模型',{exact:true}).inputValue(),'nai-diffusion-4-5-full');
  for(const width of [360,390,430]){
    await page.setViewportSize({width,height:844});
    assert.ok(await filters.evaluate(d=>d.scrollWidth<=d.clientWidth+1),`filters fit width ${width}`);
  }
  await page.screenshot({path:path.join(temporary,'gallery-filter-mobile.png')});
  await filters.getByRole('button',{name:'清除筛选'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#galleryGrid [data-gallery-id]').length===30);
  for(let p=0;p<8;p++){
    const first=await cards.first().getAttribute('data-gallery-id'),last=await cards.last().getAttribute('data-gallery-id');
    await page.locator('#loadMoreButton').click();
    await page.waitForFunction(last=>Array.from(document.querySelectorAll('#galleryGrid [data-gallery-id]')).at(-1)?.dataset.galleryId!==last,last);
    assert.ok(await cards.count()<=184,'mounted card window stays bounded');
    if(p<5)assert.equal(await cards.first().getAttribute('data-gallery-id'),first);
  }
  assert.ok(await page.locator('#loadEarlierGallery').isVisible());
  await page.locator('#loadEarlierGallery').click();
  await page.waitForFunction(()=>document.querySelectorAll('#galleryGrid [data-gallery-id]').length===30);
  for(let offset=0;offset<n;offset+=60)await request(`/api/images?limit=60&offset=${offset}`);
  assert.ok([...media].filter(([url])=>url.startsWith('/api/images/')).length<=3600);
  await request(`/api/images/${fixtureId}`);
  assert.ok(media.has(`/api/images/${fixtureId}/thumbnail`),'evicted image is registered on detail lookup');

  const ids=Array.from({length:61},(_,k)=>`enhance-${String(k+1).padStart(5,'0')}`);
  await request('/api/images/batch-delete','POST',{ids});
  await page.locator('#galleryScopeTrash').click();
  await page.getByText('1–60 / 61',{exact:true}).waitFor();
  assert.equal(await retention.inputValue(),'3','policy survives reload');
  await page.locator('#galleryTrashNext').click();
  await page.getByText('61–61 / 61',{exact:true}).waitFor();
  await page.locator('#galleryTrashRestoreAll').click();
  await page.getByText('回收站是空的。',{exact:true}).waitFor();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM images').get().n,n,'restore all includes hidden pages');
  const session=await page.context().newCDPSession(page);await session.send('Performance.enable');
  const heap=(await session.send('Performance.getMetrics')).metrics.find(metric=>metric.name==='JSHeapUsedSize')?.value;
  console.log(`PASS gallery UI with 1,280 synthetic records: filters, job logs, bounded cards/routes, persisted trash policy/paging, restore all. Chromium JS heap at finish ${(heap/1048576).toFixed(1)} MiB. Screenshot: ${temporary}`);
}
