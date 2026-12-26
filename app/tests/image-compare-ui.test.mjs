import assert from 'node:assert/strict';
import path from 'node:path';
import { createDefaultGenerationState } from '../../public/generation-state.js';

export async function runComparisonChecks({page,db,generationCalls,temporary}){
  await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.querySelector('#appView')?.getAttribute('aria-busy')==='false');
  async function call(url,body){
    const r=await page.evaluate(async({url,body})=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,data:await r.json()};},{url,body});
    assert.equal(r.status,200,JSON.stringify(r.data));return r.data;
  }
  const relay=await call('/api/providers/relays',{name:'Compare fixture',apiUrl:'https://relay.example.test/v1/generate',key:'synthetic-compare-key'});
  const make=(seed,prompt,steps)=>({...createDefaultGenerationState(),provider:relay.providerId,prompt,negativePrompt:'lowres',seedMode:'fixed',seed,
    params:{...createDefaultGenerationState().params,steps,qualityToggle:false,ucPreset:0}});
  await call('/api/jobs/enqueue',{state:make(111,'forest, sky',28),count:1});
  await call('/api/jobs/enqueue',{state:make(222,'1.2::forest::, river',32),count:1});
  let end=Date.now()+15000;while(db.prepare('SELECT COUNT(*) AS n FROM images').get().n<2&&Date.now()<end)await new Promise(r=>setTimeout(r,50));
  assert.equal(generationCalls.length,2);
  await page.locator('[data-tab="gallery"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('.gallery-card[data-gallery-id]').length===2);
  const a=db.prepare('SELECT id FROM images WHERE seed=111').get().id,b=db.prepare('SELECT id FROM images WHERE seed=222').get().id;
  await page.locator('#gallerySelectToggle').click();assert.equal(await page.locator('#galleryCompareSelected').isDisabled(),true);
  await page.locator(`[data-gallery-id="${a}"] img`).click();assert.equal(await page.locator('#galleryCompareSelected').isDisabled(),true);
  await page.locator(`[data-gallery-id="${b}"] img`).click();await page.locator('#galleryCompareSelected').click();
  const dialog=page.locator('[data-image-compare]'),stage=dialog.locator('.comparison-stage');
  await stage.waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('.comparison-stage img')].every(x=>x.complete&&x.naturalWidth>0));
  await dialog.getByRole('button',{name:'放大两图'}).click();assert.equal(await stage.getAttribute('data-zoom'),'1.25');
  const box=await dialog.locator('.comparison-pane').first().boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+15,box.y+box.height/2+10,{steps:3});await page.mouse.up();
  const transforms=await stage.locator('img').evaluateAll(imgs=>imgs.map(img=>img.style.transform));
  assert.equal(transforms[0],transforms[1],'same-sized images pan synchronously');assert.doesNotMatch(transforms[0],/^translate\(0px, 0px\)/);
  await dialog.getByRole('button',{name:'看 B',exact:true}).click();assert.equal(await stage.getAttribute('data-layout'),'single');
  assert.equal(await stage.getAttribute('data-active'),'1');
  await dialog.getByRole('button',{name:'并排',exact:true}).click();assert.equal(await stage.getAttribute('data-zoom'),'1.25');
  await dialog.getByRole('button',{name:'复位',exact:true}).click();assert.equal(await stage.getAttribute('data-zoom'),'1.00');
  const row=dialog.locator('[data-compare-field="params.steps"]');assert.match(await row.textContent(),/28.*32/);
  const added=dialog.locator('[data-compare-tag="positive"][data-change="added"]').filter({hasText:'river'});await added.waitFor();
  const changed=dialog.locator('[data-compare-tag="positive"][data-change="weight"]').filter({hasText:'forest'});await changed.waitFor();
  assert.match(await changed.textContent(),/1.2/);
  assert.equal(await dialog.locator('[data-compare-field="params.width"]').count(),0,'differences-only hides equal fields');
  await dialog.getByRole('checkbox',{name:'只显示差异'}).uncheck();assert.equal(await dialog.locator('[data-compare-field="params.width"]').count(),1);
  await row.locator('input').check();await added.locator('input').check();await changed.locator('input').check();
  await dialog.getByRole('button',{name:'应用所选',exact:true}).click();await page.locator('.confirm-sheet-accept').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data?.params?.steps===32);
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data);
  assert.ok((await draft()).groups.misc.some(x=>x.text==='river'));
  assert.equal((await draft()).groups.misc.find(x=>x.text==='forest').weight,1.2);
  await dialog.getByRole('button',{name:'撤销本次应用',exact:true}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data?.params?.steps===28);
  assert.ok(!(await draft()).groups.misc.some(x=>x.text==='river'));
  // Reopen across palette modes and narrow layouts. No extra generation requests.
  for(const theme of ['light','dark','blue-coral','rose-night']){
    await dialog.locator('.material-header button').click();
    await page.locator('#mobileMoreButton').click();await page.locator('#mobileMoreDialog').getByRole('button',{name:/SETTINGS/}).click();
    await page.locator('#appearanceTheme').selectOption(theme);await page.locator('#closeSettingsButton').click();
    await page.locator('#galleryCompareSelected').click();await stage.waitFor();
    for(const width of [360,390,430]){await page.setViewportSize({width,height:844});assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true,`${theme}/${width}`);}
    await page.screenshot({path:path.join(temporary,`compare-${theme}.png`)});
    if(theme==='light'){await dialog.locator('[data-compare-tag=positive][data-change=weight]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(temporary,'compare-tag-differences.png')});}
  }
  await dialog.getByRole('button',{name:'返回编辑器'}).click();
  assert.equal(generationCalls.length,2);
  console.log(`PASS gallery compare: two actual synthetic generation records, shared zoom, A/B switch, tag weight/add/delete, selective application, undo, four palettes and widths. Screenshots: ${temporary}`);
}
