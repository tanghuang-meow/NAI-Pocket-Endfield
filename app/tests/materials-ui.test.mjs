import assert from 'node:assert/strict';
import path from 'node:path';
import { makePngFixture } from '../../tests/png-metadata-fixtures.mjs';

export async function runMaterialChecks({page,db,generationCalls,encodingCalls,downloadEvents,temporary}){
  await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});
  const ready=()=>page.waitForFunction(()=>document.querySelector('#appView')?.getAttribute('aria-busy')==='false');await ready();
  const call=async(url,method='GET',body)=>{
    const r=await page.evaluate(async({url,method,body})=>{const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};},{url,method,body});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;
  };
  const open=async()=>{await page.locator('#mobileMoreButton').click();await page.locator('#mobileMoreDialog').getByRole('button',{name:/SCHEMES/}).click();await page.locator('#openMaterialLibrary').click();await page.locator('[data-material-library]').waitFor();};
  const library=()=>page.locator('[data-material-library]');
  const close=()=>library().locator('.material-header').getByRole('button',{name:'关闭',exact:true}).click();
  const pure={identifier:'novelai-vibe-transfer',version:1,type:'encoding',name:'测试纯编码',encodings:{'v4-5full':{x:{encoding:'AQIDBA==',params:{information_extracted:1}}}},importInfo:{model:'nai-diffusion-4-5-full',strength:.7,information_extracted:1}};
  await open();await library().locator('[data-material-import]').setInputFiles({name:'fixture.naiv4vibe',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pure))});
  await library().locator('.material-card').waitFor();assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,1);
  await library().locator('.material-card').getByRole('button',{name:'编辑',exact:true}).click();
  const edit=page.locator('.material-small');await edit.locator('[data-material-field=category]').fill('夜景');await edit.locator('[data-material-field=note]').fill('保留编码与参数');await edit.locator('[data-material-field=favorite]').check();await edit.getByRole('button',{name:'保存',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.material-card small')?.textContent.includes('夜景'));
  await library().locator('.material-card').getByRole('button',{name:'导出',exact:true}).click();
  for(let i=0;!downloadEvents.length&&i<200;i++)await page.waitForTimeout(50);
  assert.ok(downloadEvents.at(-1)?.name.endsWith('.naiv4vibe'),'native export keeps interoperable extension');
  assert.equal(encodingCalls.length,0,'management never encodes');
  await library().locator('.material-card').getByRole('button',{name:'添加',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-vibe-index]')?.textContent.includes('仅编码'));
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data?.referenceControl?.vibes?.[0]?.vibeKey);
  const relay=await call('/api/providers/relays','POST',{name:'Material fixture',apiUrl:'https://relay.example.test/v1/generate',key:'synthetic-material-key'});
  await page.reload();await ready();
  assert.equal(await page.locator('[data-vibe-index]').count(),1,'encoded-only vibe survives relaunch');
  await page.locator('#openSettingsButton').click();await page.locator('#generationProvider').selectOption(relay.providerId);await page.locator('#closeSettingsButton').click();
  const input=page.locator('[data-tag-input=misc]');if(!await input.isVisible())await page.locator('[data-section-add=misc]').click();await input.fill('synthetic material fixture');await input.press('Enter');
  await page.locator('#floatingGenerateButton').click();
  const deadline=Date.now()+15000;while(!generationCalls.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));
  assert.equal(generationCalls.length,1);assert.equal(generationCalls[0].payload.parameters.reference_image_multiple[0],'AQIDBA==');assert.equal(generationCalls[0].payload.parameters.reference_strength_multiple[0],.7);assert.equal(encodingCalls.length,0);
  await open();await library().getByRole('button',{name:'保存当前组合',exact:true}).click();await page.locator('#confirmSheetInput').fill('夜景组合');await page.locator('.confirm-sheet').getByRole('button',{name:'确定',exact:true}).click();
  await page.waitForTimeout(150);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_sets').get().n,1);
  await library().locator('[data-material-import]').setInputFiles({name:'原图.png',mimeType:'image/png',buffer:makePngFixture({rgba:Buffer.from(Array.from({length:64*64*4},(_,i)=>i%4===3?255:i%4===0?Math.floor(i/256)*3:i%4===1?96:180))})});
  await page.waitForFunction(()=>document.querySelectorAll('.material-card').length===2);
  await page.waitForFunction(()=>[...document.querySelectorAll('.material-picture img')].some(x=>x.complete&&x.naturalWidth>0));
  const original=db.prepare('SELECT * FROM material_items WHERE asset_id IS NOT NULL').get();
  for(const theme of ['light','dark','blue-coral','rose-night']){
    await close();await page.locator('#openSettingsButton').click();await page.locator('#appearanceTheme').selectOption(theme);await page.locator('#closeSettingsButton').click();await open();
    for(const width of [360,390,430]){await page.setViewportSize({width,height:844});assert.equal(await library().evaluate(d=>d.scrollWidth<=d.clientWidth+1),true,`${theme}/${width} no horizontal overflow`);}
    await page.screenshot({path:path.join(temporary,`materials-${theme}.png`)});
  }
  await library().locator('.material-card input[type=checkbox]').first().check();await library().locator('.material-card input[type=checkbox]').last().check();
  await library().locator('.material-batch').getByRole('button',{name:'分类',exact:true}).click();await page.locator('#confirmSheetInput').fill('批量分类');await page.locator('.confirm-sheet').getByRole('button',{name:'确定',exact:true}).click();
  await page.waitForTimeout(100);assert.equal(db.prepare("SELECT COUNT(*) AS n FROM material_items WHERE category='批量分类'").get().n,2);
  await close();
  // The same source can be a character reference without duplicating the original file.
  await call('/api/materials','POST',{kind:'precise',name:'角色 A · 校服',image:{source:'asset',id:original.asset_id},characterName:'角色 A',outfitName:'校服',params:{model:'nai-diffusion-5-full',type:'costume',strength:2}});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM input_assets').get().n,1);
  await open();await library().getByRole('button',{name:'角色与服装参考',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.material-card')?.textContent.includes('角色 A'));
  assert.match(await library().textContent(),/校服/);await close();
  await page.reload();await ready();assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,3);
  // A historical generated picture can restore its actual encoded-only reference,
  // and an external file can recover only the data that really exists in metadata.
  await page.locator('[data-tab="gallery"]').click();await page.locator('.gallery-card[data-gallery-id]').first().locator('img').click();
  await page.locator('#gallerySaveHistoryReferences').click();await page.locator('.material-small').getByRole('button',{name:'收藏所选'}).click();
  await page.locator('.material-small').waitFor({state:'detached'});assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,3);
  await page.locator('#imageDialog').evaluate(d=>d.close());
  await open();
  const embedded=Buffer.alloc(128,8).toString('base64');
  const metadata={model:'nai-diffusion-4-5-full',prompt:'fixture',seed:7,steps:28,reference_image_multiple:[embedded,'b'.repeat(64)],reference_strength_multiple:[.65,.6],reference_information_extracted_multiple:[.9,1]};
  const image=makePngFixture({rgba:Buffer.alloc(64*64*4,127),entries:[{key:'Software',value:'NovelAI'},{key:'Comment',value:JSON.stringify(metadata)}]});
  await library().locator('[data-material-recover]').setInputFiles({name:'embedded.png',mimeType:'image/png',buffer:image});
  await page.waitForFunction(()=>[...document.querySelectorAll('.material-card')].some(x=>x.textContent.includes('图片内嵌 Vibe')));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,4);await close();
  // Save a Danbooru original using the existing local fetch pipeline.
  await page.locator('[data-tab="codex"]').click();await page.locator('.booru-card').first().click();
  await page.locator('dialog[open]').getByRole('button',{name:'收藏为参考图',exact:true}).click();
  await page.locator('.material-small [data-material-field=character]').fill('角色 A');
  await page.locator('.material-small [data-material-field=outfit]').fill('旅行装');
  await page.locator('.material-small [data-material-field=model]').selectOption('nai-diffusion-5-curated');
  await page.locator('.material-small [data-material-field=type]').selectOption('character_mainoutfit');
  await page.locator('.material-small').getByRole('button',{name:'保存',exact:true}).click();
  await page.locator('.material-small').waitFor({state:'detached'});assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items WHERE character_name=?').get('角色 A').n,2);
  await page.locator('dialog[open]').evaluate(d=>d.close());
  await page.locator('[data-tab="editor"]').click();
  await page.locator('#model').selectOption('nai-diffusion-5-curated',{force:true});
  await open();await library().getByRole('button',{name:'角色与服装参考',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.material-card').length===2);
  await library().locator('.material-card input[type=checkbox]').first().check();await library().locator('.material-card input[type=checkbox]').last().check();
  await library().getByRole('button',{name:'添加所选到编辑器',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-pr-index]').length===2);
  assert.equal(await page.locator('[data-ref-outfit]:checked').count(),1,'V5 same outfit switch reflects library params');
  await page.locator('#floatingGenerateButton').click();
  for(let i=0;generationCalls.length<2&&i<300;i++)await page.waitForTimeout(50);
  assert.equal(generationCalls.length,2);const request=generationCalls.at(-1).payload;
  assert.equal(request.model,'nai-diffusion-5-curated');
  assert.deepEqual(request.parameters.director_reference_descriptions.map(x=>x.caption.base_caption).sort(),['character_mainoutfit','costume']);
  assert.ok(request.parameters.director_reference_strength_values.includes(2));
  assert.equal(request.parameters.director_reference_images.length,2);
  assert.equal(request.parameters.director_reference_secondary_strength_values.every(x=>x===0),true);
  await page.reload();await ready();assert.equal(await page.locator('[data-pr-index]').count(),2,'precise references survive reload');
  // Collection entry points must all preserve the existing editor references.
  const before=db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n;
  if(!await page.locator('[data-pr-index] [data-ref-save]').first().isVisible())await page.locator('[data-wf-toggle=precise]').click();
  await page.locator('[data-pr-index] [data-ref-save]').first().click();
  await page.locator('.material-small').getByRole('button',{name:'保存',exact:true}).click();await page.locator('.material-small').waitFor({state:'detached'});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,before,'current editor collection deduplicates');
  await page.locator('[data-tab="gallery"]').click();await page.locator('.gallery-card[data-gallery-id]').first().locator('img').click();
  await page.locator('[data-material-gallery=precise]').click();await page.locator('.material-small').getByRole('button',{name:'保存',exact:true}).click();await page.locator('.material-small').waitFor({state:'detached'});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,before+1,'gallery detail collects original');
  await page.locator('#imageDialog').evaluate(d=>d.close());
  await open();await library().getByRole('button',{name:'从图库选择',exact:true}).click();await page.locator('[data-picker-gallery-id]').first().click();
  await page.locator('.material-small').getByRole('button',{name:'保存',exact:true}).click();await page.locator('.material-small').waitFor({state:'detached'});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM material_items').get().n,before+2);
  await page.locator('[data-tab="editor"]').click();assert.equal(await page.locator('[data-pr-index]').count(),2,'collection does not alter current editing references');
  assert.equal(encodingCalls.length,0);
  console.log(`PASS material library: local import/export/edit/searchable metadata, pure encoding generation with zero encode requests, relaunch, shared reference assets, combinations, multi-select and four themes. Screenshots: ${temporary}`);
}
