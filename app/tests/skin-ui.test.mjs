import assert from 'node:assert/strict';
import path from 'node:path';

export async function runSkinChecks({ page, temporary, nativeBars }) {
  const skins = ['endfield', 'atelier', 'prism', 'aurora', 'folio'];
  const palettes = ['light', 'dark', 'blue-coral', 'rose-night'];
  const optionIds = ['qualityToggle', 'preferBrownian', 'varietyBoost', 'nativeAlpha'];

  function contrast(a, b) {
    const lum = rgb => rgb.slice(0, 3).map(v => v / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  async function visual(selector) {
    return page.locator(selector).first().evaluate(el => {
      const ctx = document.createElement('canvas').getContext('2d');
      const rgba = color => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      };
      const style = getComputedStyle(el), mark = getComputedStyle(el, '::before');
      let bg = [255, 255, 255, 255];
      for (const node of [...(function* (n) { while (n) { yield n; n = n.parentElement; } })(el)].reverse()) {
        const color = rgba(getComputedStyle(node).backgroundColor), alpha = color[3] / 255;
        bg = color.slice(0, 3).map((v, i) => v * alpha + bg[i] * (1 - alpha)).concat(255);
      }
      return {
        color: rgba(style.color),
        background: bg,
        backgroundImage: style.backgroundImage,
        borderRadius: style.borderRadius,
        mark: mark.content,
        markOpacity: mark.opacity
      };
    });
  }

  async function selectAppearance(skin, palette) {
    await page.locator('#openSettingsButton').click();
    if (skin) await page.locator('#appearanceSkin').selectOption(skin);
    if (palette) await page.locator('#appearanceTheme').selectOption(palette);
    await page.locator('#closeSettingsButton').click();
  }

  async function alignTags() {
    await page.locator('#tagGroups').evaluate(el => {
      const start = document.querySelector('#editorCommandBar').getBoundingClientRect().bottom + 10;
      window.scrollBy({ top: el.getBoundingClientRect().top - start, behavior: 'instant' });
    });
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('#appView')?.getAttribute('aria-busy') === 'false');
  await page.locator('[data-tab="editor"]').click();

  // Seed representative tags across all four semantic categories so tint, contrast and swipe are verified.
  for (const [group, text] of [
    ['scene', 'rain, night, city'],
    ['camera', 'wide shot, dutch angle'],
    ['style', 'watercolor, oil painting'],
    ['misc', 'soft light']
  ]) {
    if (!await page.locator(`[data-tag-input="${group}"]`).isVisible()) {
      await page.locator(`[data-section-add="${group}"]`).click();
    }
    await page.locator(`[data-tag-input="${group}"]`).fill(text);
    await page.locator(`[data-tag-input="${group}"]`).press('Enter');
    await page.waitForFunction(g => document.querySelector(`.tag-section[data-group="${g}"] .tag-chip`), group);
  }
  await page.locator('#model').selectOption({ index: 0 });

  // Verify settings exposes all 5 skins in both select and visual quick-picker cards, and default is endfield.
  assert.equal(await page.locator('html').getAttribute('data-ef-skin'), 'endfield');
  await page.locator('#openSettingsButton').click();
  const options = await page.locator('#appearanceSkin option').evaluateAll(nodes => nodes.map(n => n.value));
  assert.deepEqual(options, skins, 'settings exposes all five skins in contract order');
  const cardIds = await page.locator('.ef-skin-picker .ef-skin-card').evaluateAll(nodes => nodes.map(n => n.dataset.skinOption));
  assert.deepEqual(cardIds, skins, 'visual skin picker exposes all five skin cards');
  await page.locator('.ef-skin-card[data-skin-option="aurora"]').click();
  assert.equal(await page.locator('html').getAttribute('data-ef-skin'), 'aurora', 'clicking skin card switches skin');
  assert.equal(await page.locator('#appearanceSkin').inputValue(), 'aurora', 'skin select stays synced with quick picker');
  assert.equal(await page.locator('.ef-skin-card[data-skin-option="aurora"]').getAttribute('aria-checked'), 'true');
  await page.locator('#appearanceTheme').selectOption('dark');
  await page.screenshot({ path: path.join(temporary, 'skin-aurora-settings-mobile.png') });
  for (const [key, expected] of [['ArrowRight', 'folio'], ['ArrowDown', 'endfield'], ['ArrowLeft', 'folio'],
    ['ArrowUp', 'aurora'], ['End', 'folio'], ['Home', 'endfield']]) {
    await page.keyboard.press(key);
    assert.equal(await page.locator('#appearanceSkin').inputValue(), expected);
    assert.equal(await page.locator('.ef-skin-card:focus[aria-checked=true]').getAttribute('data-skin-option'), expected);
    assert.equal(await page.locator('.ef-skin-card[tabindex="0"]').count(), 1);
    assert.equal(await page.locator('html').getAttribute('data-ef-palette'), 'dark');
  }
  await page.locator('#closeSettingsButton').click();

  // Check every new skin across all 4 official palettes, viewports, contrast & option indicators.
  for (const skin of ['atelier', 'prism', 'aurora', 'folio']) {
    for (const palette of palettes) {
      await page.setViewportSize({ width: 390, height: 844 });
      await selectAppearance(skin, palette);
      assert.equal(await page.locator('html').getAttribute('data-ef-skin'), skin);
      assert.equal(await page.locator('html').getAttribute('data-ef-palette'), palette);
      const paper = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ef-paper').trim());
      const expectedStyle = ['dark', 'rose-night'].includes(palette) ? 'DARK' : 'LIGHT';
      const deadline = Date.now() + 2000;
      while ((nativeBars.style !== expectedStyle || nativeBars.background !== paper) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.deepEqual(nativeBars, { style: expectedStyle, background: paper }, 'system bar icons and background follow the same palette');

      // Only the selected skin's stylesheets are active.
      const mediaState = await page.evaluate(active =>
        [...document.querySelectorAll('link[data-ef-skin-style]')].every(
          link => link.media === (link.dataset.efSkinStyle.split(' ').includes(active) ? 'all' : 'not all')
        ), skin);
      assert.equal(mediaState, true, `${skin} exclusively activates its own stylesheet group`);

      // Non-endfield skins preserve non-zero rounded corners on tag chips and avoid body background-attachment: fixed.
      const chipRadius = await page.locator('.tag-section[data-group="scene"] .tag-chip').first()
        .evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius));
      assert.ok(chipRadius >= 4, `${skin} renders rounded tag chips (${chipRadius}px)`);
      assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundAttachment), 'fixed',
        `${skin} avoids main-thread body background-attachment: fixed repaint`);
      const sectionRadius = await page.locator('#tagGroups .tag-group.tag-section').first()
        .evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius));
      assert.ok(sectionRadius >= 4, `${skin} renders cardified tag sections (${sectionRadius}px)`);

      // Primary CTA contrast & mobile tap target height.
      const cta = await visual('.floating-generate-button');
      assert.ok(contrast(cta.color, cta.background) >= 4.5, `${skin}/${palette} CTA contrast`);
      const ctaHeight = await page.locator('.floating-generate-button').evaluate(el => el.getBoundingClientRect().height);
      assert.ok(ctaHeight >= 48, `${skin}/${palette} CTA touch height >= 48px (${ctaHeight})`);

      // Option strip readability & non-color checked mark.
      for (const id of optionIds) {
        if (!await page.locator(`#${id}`).isChecked()) await page.locator(`#${id} + span`).click();
        const on = await visual(`#${id} + span`);
        assert.ok(contrast(on.color, on.background) >= 4.5, `${skin}/${palette} ${id} checked contrast`);
        assert.equal(on.backgroundImage, 'none', `${skin}/${palette} ${id} keeps clean background`);
        assert.equal(on.markOpacity, '1');
      }

      // Semantic category headings and chip tints stay distinct and legible.
      const headings = [], tints = [];
      for (const group of ['scene', 'camera', 'style', 'misc']) {
        const heading = await visual(`.tag-section[data-group="${group}"] .tag-section-head strong`);
        assert.ok(contrast(heading.color, heading.background) >= 4.5, `${skin}/${palette} ${group} heading contrast`);
        headings.push(heading.color.join(','));
        const chip = await visual(`.tag-section[data-group="${group}"] .tag-chip .chip-line strong`);
        assert.ok(contrast(chip.color, chip.background) >= 4.5, `${skin}/${palette} ${group} chip contrast`);
        tints.push(chip.background.join(','));
      }
      assert.equal(new Set(headings).size, 4, `${skin}/${palette} keeps 4 distinct category heading colors`);
      assert.equal(new Set(tints).size, 4, `${skin}/${palette} keeps 4 distinct category chip tints`);

      // No horizontal overflow across narrow mobile & desktop widths.
      for (const width of [360, 390, 430, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
          `${skin}/${palette} width ${width} has no horizontal overflow`);
      }

      if (palette === 'dark' || palette === 'light') {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({ path: path.join(temporary, `skin-${skin}-${palette}-mobile.png`) });
      }
    }

    // Desktop screenshot for visual inspection.
    await selectAppearance(skin, 'dark');
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.screenshot({ path: path.join(temporary, `skin-${skin}-dark-desktop.png`) });
    await page.setViewportSize({ width: 390, height: 844 });

    // Persistence across reload (first-paint boot.js restores skin + palette).
    await page.reload();
    await page.waitForFunction(() => !document.body.classList.contains('native-booting') && document.querySelector('#appView')?.getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('html').getAttribute('data-ef-skin'), skin, `${skin} survives reload`);
    assert.equal(await page.locator('html').getAttribute('data-ef-palette'), 'dark', `${skin} keeps palette on reload`);
    await page.locator('#openSettingsButton').click();
    assert.equal(await page.locator('#appearanceSkin').inputValue(), skin);
    await page.locator('#closeSettingsButton').click();
  }

  // Check actual touch under every skin, including preview and cancellation.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: point ? [{ ...point, id: 1, radiusX: 3, radiusY: 3 }] : []
  });
  for (const skin of ['endfield', 'atelier', 'folio', 'aurora', 'prism']) {
    await selectAppearance(skin, 'dark');
    for (const [width, height] of [[320, 640], [360, 740], [430, 880], [720, 440], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const unavailable = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const targets = ['#openSettingsButton', '#tagMultiSelectButton', '#floatingGenerateButton',
          '.workspace-nav [data-tab="queue"]', '#mobileMoreButton'];
        const failures = targets.filter(selector => {
          const el = document.querySelector(selector);
          const r = el.getBoundingClientRect();
          return r.width < 32 || r.height < 32 || r.top < 0 || r.left < 0 || r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 || !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
        const help = document.querySelector('#openFeatureMapButton').getBoundingClientRect();
        const gear = document.querySelector('#openSettingsButton').getBoundingClientRect();
        const multi = document.querySelector('#tagMultiSelectButton').getBoundingClientRect();
        if (help.top < gear.bottom || help.left < multi.right) failures.push('overlap with help button');
        return failures;
      });
      assert.deepEqual(unavailable, [], `${skin} ${width}x${height} controls stay visible and tappable`);
    }
    // Align the same editor sections for side-by-side visual review.
    await alignTags();
    await page.screenshot({ path: path.join(temporary, `style-${skin}.png`) });
    const chips = page.locator('#editorTab .tag-chip[data-group="scene"]');
    await chips.first().evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const points = await chips.locator('.tag-copy').evaluateAll(buttons => buttons.slice(0, 3).map(button => {
      const r = button.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    }));
    await touch('touchStart', points[2]);
    await touch('touchMove', points[1]);
    await touch('touchMove', points[0]);
    await touch('touchEnd');
    assert.equal(await page.locator('#tagMultiSelectButton').getAttribute('aria-pressed'), 'true', `${skin} swipe enters multi-select`);
    assert.equal(await chips.locator('.tag-copy[aria-pressed="true"]').count(), 3, `${skin} swipe selects all 3 tags`);
    await alignTags();
    await page.screenshot({ path: path.join(temporary, `skin-${skin}-swipe-multi.png`) });
    const [first, second] = await chips.locator('.tag-copy').evaluateAll(buttons => buttons.slice(0, 2).map(button => {
      const r = button.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    }));
    await touch('touchStart', second);
    await touch('touchMove', first);
    assert.equal(await page.locator('[data-sweep-preview]').count(), 2, skin + ' previews only the two crossed chips');
    assert.notEqual(await page.locator('[data-group="camera"].tag-chip').first()
      .evaluate(el => getComputedStyle(el).outlineStyle), 'dashed', skin + ' leaves untouched chips unchanged');
    await touch('touchCancel');
    assert.equal(await page.locator('[data-sweep-preview]').count(), 0);
    assert.equal(await chips.locator('.tag-copy[aria-pressed="true"]').count(), 3);
    await page.locator('#tagMultiSelectButton').click();
    assert.equal(await chips.locator('.tag-copy[aria-pressed="true"]').count(), 0, `${skin} exits multi-select cleanly`);
  }
  await cdp.detach();

  // Reduced motion disables transitions across non-Endfield skins.
  assert.equal(await page.locator('.floating-generate-button').evaluate(el => getComputedStyle(el).transitionDuration), '0s');

  // An empty result shows both the jump bar and disabled paging controls.
  await page.setViewportSize({ width: 348, height: 704 });
  await page.locator('[data-tab="codex"]').click();
  await page.locator('.booru-card').first().waitFor();
  await page.locator('#booruQuery').fill('fixture_empty');
  await page.locator('#booruSearchForm [type=submit]').click();
  await page.locator('#booruStatus').filter({ hasText: '当前 0 张' }).waitFor();
  assert.ok(await page.locator('#booruNext').isDisabled());
  for (const skin of skins) {
    for (const palette of palettes) {
      await selectAppearance(skin, palette);
      const label = `${skin}/${palette}`;
      if (palette === 'light' || palette === 'dark') {
        await page.screenshot({ path: path.join(temporary, `gallery-${skin}-${palette}.png`) });
      }
      // Compare the source colors before the disabled state's opacity is applied.
      const checkButton = async selector => {
        const { color, background } = await visual(selector);
        const ratio = contrast(color, background);
        assert.ok(ratio >= 4.5, `${label} ${selector} text contrast ${ratio.toFixed(2)}`);
        return background;
      };
      assert.notDeepEqual(await checkButton('#referenceBooru'), await checkButton('#referenceCodex'),
        `${label} distinguishes the active tab`);
      for (const id of ['booruLibrary', 'booruSettings', 'booruBackFive', 'booruJumpSubmit',
        'booruForwardFive', 'booruPrevious', 'booruMore', 'booruNext']) await checkButton('#' + id);
      await checkButton('#booruSearchForm [type=submit]');
      await page.locator('#booruSettings').click();
      await checkButton('.booru-settings .booru-primary');
      await checkButton('.booru-settings .booru-close');
      await page.locator('.booru-settings .booru-close').click();
    }
  }
  await page.locator('[data-tab="editor"]').click();
  console.log('PASS gallery tabs, search, paging and dialog contrast across 5 skins and 4 palettes');

  // Restore default skin cleanly.
  await selectAppearance('endfield', 'light');
  assert.equal(await page.locator('html').getAttribute('data-ef-skin'), 'endfield');
  console.log(`PASS skins: all 5 skins registered, 4 new skins verified across 4 palettes, 4 viewports, WCAG contrast, swipe-to-select, reload persistence and reduced motion. Screenshots: ${temporary}`);
}
