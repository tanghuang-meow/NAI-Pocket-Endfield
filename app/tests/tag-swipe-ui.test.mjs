import assert from 'node:assert/strict';

// Browser-generated input, including actual scrolling, pointer cancellation,
// and compatibility clicks. No synthetic DOM events or access to editor state.
export async function runTagSwipeChecks({ page }) {
  const chips = page.locator('#editorTab .tag-chip[data-group="scene"]');
  const multi = page.locator('#tagMultiSelectButton');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: point ? [{ ...point, id: 1, radiusX: 3, radiusY: 3 }] : []
  });
  async function swipeTouch(start, ...points) {
    await touch('touchStart', start);
    for (const p of points) await touch('touchMove', p);
    await touch('touchEnd');
  }
  async function swipeMouse(start, ...points) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (const p of points) await page.mouse.move(p.x, p.y);
    await page.mouse.up();
  }
  // Multi-select and inline controls can move rows. Always hit-test the
  // displayed buttons again, never reuse coordinates across a layout change.
  async function row(list = chips) {
    await list.first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    // Wait for responsive reflow and momentum from the preceding vertical swipe
    // to settle. CDP dispatches a touch on a later compositor frame.
    await list.first().evaluate(async node => {
      const frame = () => new Promise(requestAnimationFrame);
      let top, frames = 0;
      for (let i = 0; i < 40 && frames < 3; i++) {
        await frame();
        const current = node.getBoundingClientRect().top;
        frames = current === top ? frames + 1 : 0;
        top = current;
      }
    });
    const points = await list.locator('.tag-copy').evaluateAll(buttons => buttons.slice(0, 3).map(button => {
      const r = button.getBoundingClientRect();
      const point = { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      if (!button.contains(document.elementFromPoint(point.x, point.y))) throw Error('Tag is obscured');
      return point;
    }));
    assert.equal(points.length, 3);
    assert.ok(points.every(p => Math.abs(p.y - points[0].y) < 12), 'test tags fit one row');
    return points;
  }
  async function selection(expected, batch, description) {
    assert.equal(await multi.getAttribute('aria-pressed'), String(batch), description);
    assert.deepEqual(await chips.locator('.tag-copy[aria-pressed="true"] strong').allTextContents(), expected, description);
    assert.deepEqual(await chips.evaluateAll(nodes => nodes.filter(n => n.classList.contains('selected'))
      .map(n => n.querySelector('strong').textContent)), expected, description);
    if (batch) assert.match(await page.locator('#tagBatchActions').innerText(), new RegExp(`已选 ${expected.length} 个 Tag`));
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 760 });
  await page.waitForFunction(() => document.querySelector('#appView')?.getAttribute('aria-busy') === 'false');
  await page.locator('[data-tab="editor"]').click();
  const input = page.locator('[data-tag-input="scene"]');
  if (!await input.isVisible()) await page.locator('[data-section-add="scene"]').click();
  const firstThree = ['aa', 'bb', 'cc'];
  const tags = [...firstThree, ...Array.from({ length: 25 }, (_, i) => 'scroll test ' + i)];
  await input.fill(tags.join(', '));
  await input.press('Enter');
  await chips.last().waitFor();
  const original = await page.locator('#promptPreview').inputValue();

  const [start] = await row();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await touch('touchStart', start);
  for (const dy of [15, 34, 60, 95]) await touch('touchMove', { x: start.x + 4, y: start.y - dy });
  await page.waitForFunction(y => window.scrollY > y + 10, scrollBefore, { timeout: 2000 });
  // Lift after a brief stationary hold so the scroll does not fling the list
  // during the next palette/viewport change.
  await page.waitForTimeout(180);
  await touch('touchEnd');
  await selection([], false, 'vertical movement scrolls without selecting');

  for (const [theme, width, swipe] of [
    ['light', 360, swipeTouch], ['dark', 390, swipeMouse],
    ['blue-coral', 430, swipeTouch], ['rose-night', 1280, swipeMouse]
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator('#openSettingsButton').click();
    await page.locator('#appearanceTheme').selectOption(theme);
    await page.locator('#closeSettingsButton').click();
    let [a, b, c] = await row();
    // Cross the middle chip in one move, covering both directions. Start
    // touch swipes away from the left edge where the OS owns back gestures.
    if (swipe === swipeTouch) await swipe(c, a);
    else await swipe(a, c);
    await selection(firstThree, true, theme + ' directly enters multi-select and covers skipped tags');
    [a, b, c] = await row();
    await swipe(c, b, c);
    await selection(['aa'], true, theme + ' reversing direction does not toggle a chip twice');
    [a, b, c] = await row();
    await swipe(c, a);
    await selection(firstThree, true, theme + ' unselected origin adds across an existing selection');
    [a, b, c] = await row();
    await touch('touchStart', a);
    await touch('touchMove', c);
    await touch('touchCancel');
    await selection(firstThree, true, theme + ' cancellation restores previous selection');
    if (theme === 'light') {
      await touch('touchStart', c);
      await touch('touchMove', a);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ ...a, id: 1 }, { ...b, id: 2 }]
      });
      await touch('touchEnd');
      await selection(firstThree, true, 'a second finger cancels the preview');
    }
    assert.equal(await page.locator('#promptPreview').inputValue(), original, 'selection never changes weights or prompt text');
    await multi.click();
    await selection([], false, 'leaving multi-select clears the selection');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await swipeTouch((await row())[0]);
  await chips.first().locator('.tag-copy[aria-pressed="true"]').waitFor({ timeout: 2000 });
  await selection(['aa'], false, 'single tap retains normal mode');
  const [selected] = await row();
  await swipeTouch(selected, { x: selected.x + 48, y: selected.y });
  await selection(['aa'], false, 'selected tag still adjusts weight');
  const afterScrub = await page.locator('#promptPreview').inputValue();
  assert.notEqual(afterScrub, original);
  assert.equal(await chips.first().locator('.chip-weight').textContent(), '×1.2');
  const [held, , across] = await row();
  await touch('touchStart', held);
  await touch('touchMove', { x: held.x + 49, y: held.y });
  await touch('touchCancel');
  assert.equal(await chips.first().locator('.chip-weight').textContent(), '×1.2');
  assert.equal(await page.locator('#promptPreview').inputValue(), afterScrub, 'cancelled scrub is just a preview');
  await touch('touchStart', held);
  await page.locator('.tag-drag-ghost').waitFor({ timeout: 2000 });
  const dragScroll = await page.evaluate(() => scrollY);
  await touch('touchMove', { x: held.x, y: held.y - 60 });
  await touch('touchMove', { x: held.x, y: held.y - 115 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => scrollY), dragScroll, 'vertical drag after hold does not scroll the page');
  await touch('touchMove', across);
  await touch('touchMove', { x: across.x, y: across.y + 65 });
  await touch('touchCancel');
  assert.equal(await page.locator('.tag-drag-ghost').count(), 0);
  await selection(['aa'], false, 'long press retains drag ownership and cancellation cleans up');
  assert.equal(await page.locator('#promptPreview').inputValue(), afterScrub, 'dragging cannot scrub weight or select other chips');
  assert.deepEqual(await chips.locator('.chip-line strong').allTextContents(), tags);
  await page.locator('[data-history="undo"]').click();
  assert.equal(await page.locator('#promptPreview').inputValue(), original, 'weight scrub makes just one history entry');
  await page.locator('#commandMenuButton').click();
  await page.locator('#quickDeleteButton').click();
  const [quick, , far] = await row();
  await swipeMouse(quick, { x: quick.x + 12, y: quick.y });
  await swipeTouch(far, quick);
  await selection([], false, 'a swipe in quick delete mode never selects or deletes');
  assert.deepEqual(await chips.locator('.chip-line strong').allTextContents(), tags);
  await page.keyboard.press('Escape');
  await page.locator('[data-edit-side="negative"]').click();
  await page.locator('#ucChipInput').fill('uu, vv, ww');
  await page.locator('#ucChipInput').press('Enter');
  const uc = page.locator('#ucChipList .tag-chip[data-uc-chip]');
  await uc.last().waitFor();
  const [ucA, , ucC] = await row(uc);
  await swipeTouch(ucC, ucA);
  assert.equal(await uc.locator('[aria-pressed="true"]').count(), 3);
  await page.locator('[data-edit-side="positive"]').click();
  await page.locator('#addCharacterButton').click();
  const character = page.locator('[data-character-card]').last();
  const characterInput = character.locator('[data-character-input$=":prompt"]');
  if (!await characterInput.isVisible()) await character.locator('.character-tile-name').click();
  await characterInput.fill('dd, ee, ff');
  await characterInput.press('Enter');
  const characterChips = character.locator('.tag-chip[data-character-kind="prompt"]');
  await characterChips.last().waitFor();
  const [chA, , chC] = await row(characterChips);
  await swipeMouse(chA, chC);
  assert.equal(await characterChips.locator('[aria-pressed="true"]').count(), 3);
  assert.match(await page.locator('#tagBatchActions').innerText(), /已选 6 个 Tag/);
  await page.locator('[data-tag-batch="move"]').selectOption('g|misc');
  // Batch moves use source-list order (characters before global UC).
  assert.deepEqual(await page.locator('.tag-chip[data-group="misc"] strong').allTextContents(), ['dd', 'ee', 'ff', 'uu', 'vv', 'ww']);
  await page.locator('[data-history="undo"]').click();
  assert.deepEqual(await characterChips.locator('strong').allTextContents(), ['dd', 'ee', 'ff']);
  assert.match(await page.locator('#negativePrompt').inputValue(), /uu, vv, ww/);
  await cdp.detach();
  console.log('PASS tag swipe selection, reverse, cancellation, native scroll, weight scrub and hold-to-drag across four palettes');
}
