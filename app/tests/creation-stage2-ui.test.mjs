import assert from 'node:assert/strict';
import path from 'node:path';
import { makePngFixture } from '../../tests/png-metadata-fixtures.mjs';
import { extractStandardImageMetadata } from '../../public/png-metadata.js';

export async function runCreationStage2Checks({page,db,temporary,downloadEvents,generationCalls}) {
  const ready=()=>page.waitForFunction(()=>document.querySelector('#appView')?.getAttribute('aria-busy')==='false'&&!document.body.classList.contains('native-booting'));
  const dialog=selector=>page.locator(`dialog[${selector}]`);
  const workspace=()=>dialog('data-workspace-library');
  const inspiration=()=>dialog('data-inspiration-library');
  const edit=()=>dialog('data-inspiration-edit');
  const confirm=()=>page.locator('.confirm-sheet').getByRole('button',{name:'确定',exact:true});
  const close=surface=>surface.getByRole('button',{name:'关闭',exact:true}).click();
  const openSchemes=async()=>{
    await page.locator('#mobileMoreButton').click();
    await page.locator('#mobileMoreDialog').getByRole('button',{name:/SCHEMES/}).click();
  };
  const openWorkspace=async()=>{await openSchemes();await page.locator('#openWorkspaceLibrary').click();await workspace().getByRole('button',{name:'新建',exact:true}).waitFor();};
  const addTag=async(value)=>{
    const input=page.locator('[data-tag-input=misc]');
    if(!await input.isVisible())await page.locator('[data-section-add=misc]').click();
    await input.fill(value);await input.press('Enter');
  };
  const saveName=async(value)=>{
    await page.locator('#confirmSheetInput').fill(value);await confirm().click();
  };
  const waitPrompt=text=>page.waitForFunction(text=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data?.prompt?.includes(text),text);
  await ready();
  const firstId=db.prepare("SELECT value FROM creation_workspace_state WHERE key='active'").get().value;
  await addTag('old local draft');
  await waitPrompt('old local draft');await openWorkspace();
  await workspace().getByRole('button',{name:'复制当前',exact:true}).click();await saveName('漫画草稿');
  await workspace().getByText('当前：漫画草稿', {exact:false}).waitFor();await close(workspace());
  await page.locator('[data-tab=editor]').click();await addTag('second workspace');await waitPrompt('second workspace');
  // Reload while the edit is still recent. The active project and last write survive.
  await page.reload();await ready();await waitPrompt('second workspace');
  const secondId=db.prepare("SELECT value FROM creation_workspace_state WHERE key='active'").get().value;
  assert.notEqual(secondId,firstId);
  assert.doesNotMatch(db.prepare('SELECT data_json FROM creation_workspaces WHERE id=?').get(firstId).data_json,/second workspace/);
  await openWorkspace();await workspace().getByRole('button',{name:'手动存档',exact:true}).click();await saveName('第一幕');
  await workspace().getByText('第一幕',{exact:true}).waitFor();await close(workspace());
  await page.locator('[data-tab=editor]').click();await addTag('later unsaved');await openWorkspace();
  await workspace().locator('.creation-row').filter({hasText:'漫画草稿'}).getByRole('button',{name:'历史',exact:true}).click();
  await workspace().locator('.creation-row').filter({hasText:'第一幕'}).getByRole('button',{name:'恢复',exact:true}).click();await confirm().click();
  await workspace().waitFor({state:'detached'});await waitPrompt('second workspace');
  assert.match(db.prepare("SELECT data_json FROM creation_workspace_snapshots WHERE kind='restore'").get().data_json,/later unsaved/);

  await openSchemes();await page.locator('#openInspirationLibrary').click();
  await inspiration().getByRole('button',{name:'新增',exact:true}).click();
  await edit().getByLabel('名称',{exact:true}).fill('雾中的车站');await edit().getByLabel('内容类型').selectOption('text');
  await edit().getByLabel('Prompt',{exact:true}).fill('A distant platform, in heavy fog');
  await edit().getByLabel('默认添加到').selectOption('scene');await edit().getByRole('button',{name:'保存',exact:true}).click();
  await inspiration().getByText('雾中的车站',{exact:true}).waitFor();
  await inspiration().getByRole('button',{name:'应用',exact:true}).click();
  const apply=page.locator('dialog.creation-dialog').filter({has:page.getByRole('heading',{name:'应用灵感'})});
  assert.equal(await apply.getByLabel('添加到').inputValue(),'scene');
  await apply.getByRole('button',{name:'应用',exact:true}).click();await waitPrompt('heavy fog');
  await page.locator('.command-quick [data-history=undo]').click();
  await page.waitForFunction(()=>!document.querySelector('#promptPreview').value.includes('heavy fog'));

  const data=makePngFixture({width:64,height:64,rgba:Buffer.alloc(64*64*4,255),
    entries:[{type:'tEXt',key:'Software',value:'NovelAI'},{type:'tEXt',key:'Comment',value:'{"prompt":"imported rain","steps":19,"seed":7}'}]});
  await page.locator('#inspectImageFile').setInputFiles({name:'meta-fixture.png',mimeType:'image/png',buffer:data});
  await page.locator('#inspectSelectiveImport').click();
  const advanced=dialog('data-selective-import');
  assert.equal(await advanced.locator('input[value="params.width"]').isDisabled(),true);
  assert.equal(await advanced.locator('input[value="params.steps"]').isEnabled(),true);
  await advanced.locator('input[value="params.steps"]').check();
  await advanced.getByRole('button',{name:'导出所选 JSON',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[data-selective-import]').inert);
  assert.deepEqual(JSON.parse(downloadEvents.at(-1).bytes).fields,{'params.steps':19});
  await advanced.getByLabel('导入方式').selectOption('workspace');
  await advanced.getByRole('button',{name:'应用所选',exact:true}).click();
  await saveName('导入参数');
  await advanced.waitFor({state:'detached'});
  assert.equal(JSON.parse(db.prepare("SELECT data_json FROM creation_workspaces WHERE name='导入参数'").get().data_json).params.steps,19);
  await page.locator('#inspectImageFile').setInputFiles({name:'meta-fixture.png',mimeType:'image/png',buffer:data});
  await page.locator('#inspectSaveClean').click();
  await page.waitForFunction(()=>!document.querySelector('#inspectSaveClean').disabled);
  assert.deepEqual(extractStandardImageMetadata(downloadEvents.at(-1).bytes).metadata,{});
  await page.locator('#closeInspectDialog').click();
  await page.locator('#openSettingsButton').click();
  await page.locator('#appearanceSkin').selectOption('prism');
  await page.locator('#closeSettingsButton').click();
  await openSchemes();await page.locator('#openPortableBackup').click();
  const backup=dialog('data-portable-backup');
  assert.equal(await backup.getByLabel('图库图片、生成参数和文件夹').isChecked(),false);
  const preferences=backup.getByLabel('主题与界面偏好');
  assert.equal(await preferences.isChecked(),false);
  await preferences.check();
  await backup.getByRole('button',{name:'导出所选',exact:true}).click();
  await backup.getByText('已导出备份文件。',{exact:true}).waitFor();
  const manifest=JSON.parse(downloadEvents.at(-1).bytes);
  assert.equal(manifest.tables.creation_workspaces.length,3);
  assert.equal(manifest.preferences['nai-pocket-skin'],'prism');
  await page.evaluate(()=>localStorage.setItem('nai-pocket-skin','endfield'));
  await backup.getByRole('button',{name:'打开 ZIP 备份'}).click();
  const restore=backup.getByRole('button',{name:'恢复所选',exact:true});
  await restore.waitFor();
  assert.equal(await preferences.isChecked(),false);
  await preferences.check();
  await restore.click();
  await backup.getByText(/已恢复 .*条记录.*项界面偏好/).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('nai-pocket-skin')),'prism');
  await backup.getByRole('button',{name:'打开 ZIP 备份'}).click();
  await restore.waitFor();
  for(const box of await backup.getByRole('checkbox').all())await box.uncheck();
  await preferences.check();
  await restore.click();
  const count=Object.keys(manifest.preferences).length;
  await backup.getByText(`已恢复 ${count} 项界面偏好。重启应用后生效。`,{exact:true}).waitFor();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM creation_workspaces').get().n,3);
  await close(backup);
  async function checkWidths(surface,theme,name) {
    for(const width of [360,390,430]){
      await page.setViewportSize({width,height:844});
      assert.ok(await surface.evaluate(node=>node.scrollWidth<=node.clientWidth+1),`${name}/${theme}/${width} does not overflow`);
    }
  }
  for(const theme of ['light','dark','blue-coral','rose-night']){
    await page.locator('#openSettingsButton').click();await page.locator('#appearanceTheme').selectOption(theme);await page.locator('#closeSettingsButton').click();
    await openWorkspace();
    await checkWidths(workspace(),theme,'workspace');
    await page.screenshot({path:path.join(temporary,`workspace-${theme}.png`)});
    await close(workspace());
    await page.locator('#openInspirationLibrary').click();
    await checkWidths(inspiration(),theme,'inspiration');await close(inspiration());
    await page.locator('#openPortableBackup').click();
    await checkWidths(backup,theme,'backup');await close(backup);
  }
  await page.locator('[data-tab=editor]').click();
  await page.locator('[data-wf-toggle=base]').click();
  await page.locator('[data-wf-mode=inpaint]').click();
  if(!await page.locator('#imagePickerDialog').evaluate(d=>d.open))await page.locator('[data-wf-add=base]').click();
  await page.locator('#workflowImageFile').setInputFiles({name:'inpaint-fixture.png',mimeType:'image/png',buffer:data});
  await page.locator('#imagePickerDialog').waitFor({state:'hidden'});
  const mask=page.locator('#inpaintMaskCanvas');
  await mask.waitFor();
  await page.waitForFunction(()=>document.querySelector('#inpaintBaseImage')?.complete&&document.querySelector('#inpaintMaskCanvas')?.width===64);
  await mask.scrollIntoViewIfNeeded();
  const box=await mask.boundingBox();
  await page.mouse.move(box.x+box.width*.25,box.y+box.height*.5);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.75,box.y+box.height*.5,{steps:4});
  await page.mouse.up();
  await page.locator('#workspaceQuickSwitch').click();
  await workspace().getByRole('button',{name:'新建',exact:true}).click();
  await page.getByText(/当前有未保存的重绘选区或 Mask/).waitFor();
  assert.equal(await page.locator('#confirmSheetInput').count(),0);
  await close(workspace());
  await page.locator('#saveWorkspaceMask').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nai-pocket-editor-draft')||'{}').data?.imageWorkflow?.maskImage?.id);
  await page.locator('#workspaceQuickSwitch').click();
  await workspace().locator('.creation-row').filter({hasText:'漫画草稿'}).getByRole('button',{name:'切换',exact:true}).click();
  await workspace().waitFor({state:'detached'});
  assert.ok(JSON.parse(db.prepare("SELECT data_json FROM creation_workspaces WHERE name='导入参数'").get().data_json).imageWorkflow.maskImage);
  assert.equal(generationCalls.length,0);
  console.log(`PASS stage 2 UI: workspace/snapshot restart, unsaved Mask protection, inspiration/undo, selective import/export/clean copy, backup transport and four themes. Screenshots: ${temporary}`);
}
