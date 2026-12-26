import assert from 'node:assert/strict';

export async function runReferenceNavigationChecks({ page, calls }) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 800 });
  const ready = () => page.locator('#appView[aria-busy="false"]').waitFor();
  const openReference = () => page.locator('[data-tab="codex"]').click();
  const booruTab = page.locator('#referenceBooru');
  const codexTab = page.locator('#referenceCodex');
  const post = id => page.locator(`.booru-card[data-post="${id}"]`).waitFor();
  const query = page.locator('#booruQuery');
  const jumpPage = page.locator('#booruJumpPage');
  const jump = async number => {
    await jumpPage.fill(String(number));
    await page.locator('#booruJumpSubmit').click();
  };
  const fit = async selector => {
    assert.ok(await page.locator(selector).evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
    }), `${selector} fits a 360px viewport`);
  };

  await ready();
  await openReference();
  assert.equal(await booruTab.getAttribute('aria-selected'), 'true');
  await post(100);
  await fit('#booruJumpForm');
  await query.fill('sky');
  await page.locator('#booruSearchForm [type=submit]').click();
  await page.waitForFunction(() => !document.querySelector('#booruJumpSubmit').disabled);
  const firstJumpCall = calls.length;
  await jump(17);
  await post(1700);
  assert.equal(await page.locator('.booru-card').first().getAttribute('data-post'), '1700');
  assert.deepEqual(calls.slice(firstJumpCall).map(call => call.page), ['17'], 'direct jump fetches only the selected page');
  assert.match(calls.at(-1).tags, /\bsky\b/);
  await page.locator('#booruForwardFive').click();
  await post(2200);
  await page.locator('#booruBackFive').click();
  await post(1700);
  await jump(99);
  await page.getByText('第 99 页没有结果，保留第 17 页。').waitFor();
  await post(1700);

  await page.reload();
  await ready();
  await openReference();
  assert.equal(await booruTab.getAttribute('aria-selected'), 'true');
  await post(1700);
  assert.equal(await jumpPage.inputValue(), '17');
  assert.equal(await query.inputValue(), 'sky');

  await page.locator('#booruChannel').selectOption('week');
  await page.waitForFunction(() => !document.querySelector('#booruJumpSubmit').disabled);
  await jump(9);
  await post(900);
  assert.equal(calls.at(-1).path, '/explore/posts/popular.json');
  assert.equal(calls.at(-1).page, '9');
  console.log('PASS Danbooru direct jumps, ±5, ranking pagination, empty-page protection and page restore');

  await codexTab.click();
  const landscape = page.locator('[data-codex-cat="风景"]');
  const total = count => page.getByText(`${count} 条`, { exact: true }).waitFor();
  const detail = page.locator('#codexDetail');
  const title = () => detail.locator('.codex-detail-head strong').textContent();
  const backToList = () => detail.getByRole('button', { name: '返回列表' }).click();
  const random = page.locator('#codexRandom');
  await page.evaluate(() => { Math.random = () => 0.999; });
  await total(82);
  // Text-only cards can be shorter than their floating quick-action menu.
  // Every part of both choices must stay visible above the next card.
  for (const skin of ['atelier', 'prism', 'aurora', 'folio', 'endfield']) {
    await page.setViewportSize({ width: 430, height: 844 });
    await page.locator('#openSettingsButton').click();
    await page.locator('#appearanceSkin').selectOption(skin);
    await page.locator('#closeSettingsButton').click();
    const card = page.locator('.codex-card.text-only').first();
    const quick = card.locator('[data-codex-quick]');
    await quick.click();
    const reachable = await card.locator('.codex-quick-menu button').evaluateAll(buttons => buttons.map(button => {
      const r = button.getBoundingClientRect();
      return [r.top + 3, r.top + r.height / 2, r.bottom - 3].every(
        y => button.contains(document.elementFromPoint(r.x + r.width / 2, y)));
    }));
    assert.deepEqual(reachable, [true, true], skin + ' Codex quick actions are not clipped');
    await quick.click();
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await random.click();
  assert.equal(await title(), 'Rainy portrait', 'the whole book includes entries in other categories');
  await backToList();

  await landscape.click();
  await total(81);
  await random.click();
  assert.equal(await title(), 'Sunny landscape', 'a category excludes entries from its siblings');
  await backToList();
  await page.locator('#codexSourceButton').click();
  await page.locator('[data-codex-book="sync-fixture"]').click();
  await total(82);
  await random.click();
  assert.equal(await title(), 'Rainy portrait', 'choosing the same book returns to whole-book random');
  await backToList();

  await landscape.click();
  const search = page.locator('#codexSearch');
  await search.fill('rain');
  await total(80);
  await fit('.codex-tools');
  await page.evaluate(() => { Math.random = () => 0.8; });
  await random.click();
  await detail.waitFor();
  const favoriteTitle = await title();
  assert.match(favoriteTitle, /^Landscape entry (6[1-9]|70)$/, 'random draws from the filtered set past the first page');
  await detail.getByRole('button', { name: '收藏', exact: true }).click();
  assert.equal(await detail.getByRole('button', { name: '已收藏' }).getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => fixtureApp.emit('backButton'));
  await detail.waitFor({ state: 'hidden' });
  await random.click();
  await detail.waitFor();
  assert.notEqual(await title(), favoriteTitle, 'consecutive draws differ when there is more than one match');
  await detail.getByRole('button', { name: '返回列表' }).click();
  await page.locator('#codexSourceButton').click();
  await page.locator('[data-codex-book="other-fixture"]').click();
  await search.fill('');
  await page.getByText('Other book entry', { exact: true }).waitFor();
  await page.locator('[data-tab="editor"]').click();
  await openReference();
  assert.equal(await codexTab.getAttribute('aria-selected'), 'true');

  await page.reload();
  await ready();
  await openReference();
  assert.equal(await codexTab.getAttribute('aria-selected'), 'true');
  const favorites = page.locator('dialog[data-codex-favorites]');
  const openFavorites = () => page.locator('#codexFavorites').click();
  await page.getByText('Other book entry', { exact: true }).waitFor();
  await openFavorites();
  const favorite = favorites.locator('.codex-favorite-item').filter({ hasText: favoriteTitle });
  await favorite.getByRole('button', { name: '打开', exact: true }).click();
  await detail.waitFor();
  assert.equal(await title(), favoriteTitle);
  assert.equal(await detail.getByRole('button', { name: '已收藏' }).getAttribute('aria-pressed'), 'true');
  await detail.locator('[data-cx-apply="main"]').click();
  assert.match(await page.locator('#promptPreview').inputValue(), /landmark_\d+/, 'a favorite can still apply tags after the book is switched');
  await detail.getByRole('button', { name: '返回列表' }).click();
  await favorite.getByRole('button', { name: '取消收藏' }).click();
  await favorites.getByText(/还没有收藏/).waitFor();
  await favorites.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByText('Other book entry', { exact: true }).waitFor();
  console.log('PASS Codex random draws across pages, subtab restore, cross-book favorites, tag application and removal');
}
