import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PALETTES, PALETTE_KEY, SKINS, SKIN_KEY, applyPalette, applySkin } from '../public/endfield/appearance.js';
import { backupPreferences } from '../service/portable-backup.js';
import { endfieldHead, skins as registeredSkins, writeEndfieldAssets } from '../app/scripts/endfield-assets.mjs';

test('all existing palette ids survive backup and only system follows the OS', () => {
  const root = { dataset: { efSkin: 'endfield' } };
  assert.equal(PALETTE_KEY, 'nai-pocket-theme');
  assert.equal(SKIN_KEY, 'nai-pocket-skin');
  assert.deepEqual(PALETTES.map(p => p.id), ['system', 'light', 'dark', 'blue-coral', 'rose-night']);
  assert.deepEqual(SKINS.map(s => s.id), ['endfield', 'atelier', 'prism', 'aurora', 'folio']);
  assert.deepEqual(registeredSkins.map(s => s.id), SKINS.map(s => s.id));
  for (const { id } of PALETTES) {
    assert.deepEqual(backupPreferences({ [PALETTE_KEY]: id }), { [PALETTE_KEY]: id });
    for (const systemDark of [true, false]) {
      const dark = id === 'system' ? systemDark : ['dark', 'rose-night'].includes(id);
      assert.deepEqual(applyPalette(root, id, systemDark), { id, dark });
      assert.deepEqual(root.dataset, { efSkin: 'endfield', efPalette: id, theme: dark ? 'dark' : 'light' });
    }
  }
  for (const { id } of SKINS) {
    assert.deepEqual(backupPreferences({ [SKIN_KEY]: id }), { [SKIN_KEY]: id });
  }
  assert.deepEqual(backupPreferences({ [SKIN_KEY]: 'https://evil.invalid' }), {});
  assert.deepEqual(applyPalette(root, 'invalid', true), { id: 'system', dark: true });
});

test('skin switch disables the previous group, leaves the palette intact and ignores arbitrary URLs', () => {
  const sheets = ['endfield', 'endfield', 'atelier', 'atelier', 'aurora'].map(efSkinStyle => ({ dataset: { efSkinStyle } }));
  const root = { dataset: { efPalette: 'rose-night', theme: 'dark' } };
  const doc = { documentElement: root, querySelectorAll: () => sheets };
  assert.equal(applySkin(doc, 'atelier'), 'atelier');
  assert.deepEqual(sheets.map(s => s.media), ['not all', 'not all', 'all', 'all', 'not all']);
  assert.deepEqual(root.dataset, { efSkin: 'atelier', efPalette: 'rose-night', theme: 'dark' });
  assert.equal(applySkin(doc, 'aurora'), 'aurora');
  assert.deepEqual(sheets.map(s => s.media), ['not all', 'not all', 'not all', 'not all', 'all']);
  assert.equal(applySkin(doc, 'https://example.invalid/bad.css'), 'endfield');
  assert.deepEqual(sheets.map(s => s.media), ['all', 'all', 'not all', 'not all', 'not all']);
});

test('built head sets valid palette and skin before paint, and compat-colors keeps rounded shapes', async t => {
  const project = path.resolve(import.meta.dirname, '..');
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'nai-theme-'));
  t.after(() => fs.rm(out, { recursive: true, force: true }));
  for (const sheet of ['styles.css', 'workspace.css', 'tag-chips.css', 'artist-browser.css', 'artist-library.css', 'native.css']) {
    await fs.writeFile(path.join(out, sheet), '.fixture { color: #eee; border-radius: 12px; box-shadow: 0 2px 6px #000; }');
  }
  await fs.copyFile(path.join(project, 'public/booru.css'), path.join(out, 'booru.css'));
  await writeEndfieldAssets(project, out);
  const compatFlat = await fs.readFile(path.join(out, 'endfield/compat.css'), 'utf8');
  const compatColors = await fs.readFile(path.join(out, 'endfield/compat-colors.css'), 'utf8');
  assert.match(compatFlat, /border-radius:\s*0/);
  assert.doesNotMatch(compatColors, /border-radius:\s*0/);
  assert.doesNotMatch(compatColors, /box-shadow:\s*none/);
  assert.match(compatColors, /var\(--ef-ink\)/);
  assert.doesNotMatch(compatColors, /--booru-[\w-]+\s*:/, 'gallery colors already follow the selected palette');
  const html = endfieldHead();
  assert.ok(html.endsWith('<script src="/endfield/boot.js"></script>'));
  assert.ok(html.includes('<link rel="stylesheet" href="/endfield/tokens.css">'));
  const files = [...html.matchAll(/href="\/endfield\/([^"]+)"/g)].map(([, file]) => file);
  assert.equal(new Set(files).size, files.length, 'each stylesheet is linked once');
  assert.deepEqual(files.slice(-2), ['motion.css', 'shared.css']);
  for (const file of files) await fs.access(path.join(out, 'endfield', file));
  const styles = [...html.matchAll(/href="\/endfield\/([^"]+)" data-ef-skin-style="([^"]+)"/g)]
    .map(([, file, efSkinStyle]) => ({ file, dataset: { efSkinStyle } }));
  const boot = new vm.Script(await fs.readFile(path.join(out, 'endfield/boot.js'), 'utf8'));
  for (const [storedPalette, storedSkin, expectedSkin] of [
    ['rose-night', 'prism', 'prism'],
    ['blue-coral', 'aurora', 'aurora'],
    ['light', 'atelier', 'atelier'],
    ['dark', 'folio', 'folio'],
    ['light', 'atelier prism aurora folio', 'endfield'],
    ['bad', 'invalid-skin', 'endfield'],
    [null, null, 'endfield']
  ]) {
    const documentElement = { dataset: {} };
    boot.runInNewContext({
      document: { documentElement, querySelectorAll: () => styles },
      localStorage: { getItem(key) {
        if (storedPalette === null) throw new Error('denied');
        if (key === PALETTE_KEY) return storedPalette;
        if (key === SKIN_KEY) return storedSkin;
        return null;
      } },
      matchMedia: () => ({ matches: true })
    });
    assert.equal(documentElement.dataset.efSkin, expectedSkin);
    assert.deepEqual(styles.filter(s => s.media === 'all').map(s => s.file),
      registeredSkins.find(s => s.id === expectedSkin).sheets, 'skin CSS order matches the declared cascade');
    assert.equal(documentElement.dataset.efPalette, !storedPalette || storedPalette === 'bad' ? 'system' : storedPalette);
    assert.equal(documentElement.dataset.theme, ['blue-coral', 'light'].includes(storedPalette) ? 'light' : 'dark');
  }
});
