import assert from 'node:assert/strict';
import path from 'node:path';
export async function runPromptSyncChecks({page,generationCalls,temporary}) {
  await page.emulateMedia({reducedMotion:'reduce'}); await page.setViewportSize({width:390,height:844});
  const ready=()=>page.waitForFunction(()=>document.querySelector('#appView')?.getAttribute('aria-busy')==='false');
  await ready();
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'null')?.data);
  const text=()=>page.locator('#promptPreview').inputValue();
  const add=async(group,raw)=>{const input=page.locator(`[data-tag-input="${group}"]`);if(!await input.isVisible())await page.locator(`[data-section-add="${group}"]`).click();await input.fill(raw);await input.press('Enter');};
  const setText=async(raw)=>{if(!await page.locator('#promptPreview').isVisible())await page.locator('[data-edit-text]').click();await page.locator('#promptPreview').fill(raw);};
  const cards=async()=>{if(await page.locator('#promptPreview').isVisible())await page.locator('[data-edit-text]').click();};
  await add('misc','synthetic fixture');
  await add('style','forest'); // intentional user grouping, must not be reclassified.
  await page.locator('#addCharacterButton').click();
  const originalId=await page.locator('[data-character-card]').first().getAttribute('data-character-card');
  await setText('Character 1 Name: Sample\nCharacter 1 Prompt: 1.2::blue hair::\nGlobal Prompt: synthetic fixture, forest, sky');
  await cards();
  assert.match(await text(),/Global Prompt: synthetic fixture, forest, sky/);
  assert.equal(await page.locator('.tag-chip[data-group="style"]').count(),1,'existing classification retained');
  assert.equal(await page.locator('[data-character-card]').first().getAttribute('data-character-card'),originalId,'original character id survives text edit');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'null')?.data?.prompt?.includes('forest, sky'));
  assert.equal((await draft()).characters[0].promptTags[0].weight,1.2);
  await page.locator('[data-section-clear="scene"]').click();
  assert.doesNotMatch(await text(),/sky/);
  await add('camera','wide shot, upper body'); assert.match(await text(),/wide shot, upper body/);
  await page.locator('[data-history="undo"]').click(); assert.doesNotMatch(await text(),/wide shot/);
  await page.locator('[data-history="redo"]').click(); assert.match(await text(),/wide shot/);
  // Legacy .7 draft with stale empty text but populated card state: explicitly choose the cards.
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'null')?.data?.prompt?.includes('wide shot'));
  const saved=await draft();
  await page.addInitScript(data=>{if(sessionStorage.getItem('sync-fixture-injected'))return;sessionStorage.setItem('sync-fixture-injected','1');delete data.promptSyncVersion;data.directMode=true;data.prompt='';data.previewPrompt='';localStorage.setItem('nai-pocket-editor-draft',JSON.stringify({v:1,savedAt:Date.now(),data}));},saved);
  await page.reload();await ready();await page.getByRole('button',{name:'使用卡片',exact:true}).click();
  assert.match(await text(),/wide shot/);
  assert.equal(await page.locator('[data-character-card]').first().getAttribute('data-character-card'),originalId);
  // Import from the reference while the editor was last used in text mode.
  await setText((await text()).replace('synthetic fixture', 'synthetic fixture, moon'));
  await page.locator('[data-tab="codex"]').click();
  await page.locator('#referenceCodex').click();
  await page.locator('[data-codex-quick]').click();
  await page.locator('[data-codex-quick-add]').click();
  assert.match(await text(),/moon/);
  assert.match(await text(),/synthetic codex tag/);
  assert.match(await text(),/Character 1 Prompt: .*blue hair/);
  await page.locator('[data-codex-quick]').click();
  await page.locator('[data-codex-quick-replace]').click();
  assert.match(await text(),/synthetic codex tag/);
  assert.doesNotMatch(await text(),/moon|Character 1 Prompt/);
  await page.locator('[data-tab="editor"]').click();
  // Clearing in text and re-adding cards must produce a nonempty real generation request.
  await setText(''); await cards();
  assert.equal((await text()).trim(),'');
  assert.equal(await page.locator('.tag-chip[data-group]').count(),0);
  await add('misc','synthetic fixture, 1girl');
  await page.locator('[data-tab="codex"]').click(); await page.locator('#referenceBooru').click(); await page.locator('.booru-card').first().click();
  await page.locator('.booru-import-actions .booru-primary').click();
  assert.match(await text(),/blue_hair/,'gallery import works without automatic classification');
  // Configure a synthetic relay that the offline native bridge answers, not a real generation service.
  const relay=await page.evaluate(async()=>{const res=await fetch('/api/providers/relays',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Sync fixture',apiUrl:'https://relay.example.test/v1/generate',key:'synthetic-sync-key-12345'})});return res.json();});
  await page.reload(); await ready();
  await page.locator('#openSettingsButton').click(); await page.locator('#generationProvider').selectOption(relay.providerId);await page.locator('#closeSettingsButton').click();
  await page.locator('#floatingGenerateButton').click();
  await page.waitForFunction(()=>document.querySelector('#floatingGenerateButton')?.disabled===false);
  const deadline=Date.now()+10000;while(!generationCalls.length&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
  assert.ok(generationCalls.length);assert.match(generationCalls.at(-1).payload.input,/synthetic fixture/);assert.match(generationCalls.at(-1).payload.input,/blue_hair/);
  await page.screenshot({path:path.join(temporary,'prompt-sync.png')});
  // A legacy draft may contain an intentional text edit. Dismissing the choice must not generate or overwrite it.
  const legacyText={...saved,directMode:true,prompt:'synthetic legacy text',previewPrompt:'Global Prompt: synthetic legacy text'};
  delete legacyText.promptSyncVersion;
  await page.addInitScript(data=>{if(sessionStorage.getItem('sync-fixture-text-injected'))return;sessionStorage.setItem('sync-fixture-text-injected','1');localStorage.setItem('nai-pocket-editor-draft',JSON.stringify({v:1,savedAt:Date.now(),data}));},legacyText);
  await page.reload();await ready();
  await page.getByRole('button',{name:'稍后决定',exact:true}).click();
  assert.equal(await page.locator('#promptPreview').getAttribute('readonly'),'');
  const callCount=generationCalls.length;
  await page.locator('#floatingGenerateButton').click();
  await page.getByRole('button',{name:'使用文本',exact:true}).click();
  assert.equal(generationCalls.length,callCount,'unresolved recovery does not submit a request');
  assert.match(await text(),/synthetic legacy text/);
  assert.doesNotMatch(await text(),/wide shot/);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'null')?.data?.promptSyncVersion===1);
  console.log('PASS text/card synchronization, role identity, weights, clear, add, undo/redo, legacy draft recovery, Codex append/replace, gallery import and real queued request');
}
