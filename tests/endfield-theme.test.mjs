import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PALETTES, PALETTE_KEY, applyPalette, applySkin } from '../public/endfield/appearance.js';
import { backupPreferences } from '../service/portable-backup.js';
import { endfieldHead, writeEndfieldAssets } from '../app/scripts/endfield-assets.mjs';

test('all existing palette ids survive backup and only system follows the OS', () => {
  const root = { dataset: { efSkin: 'endfield' } };
  assert.equal(PALETTE_KEY, 'nai-pocket-theme');
  assert.deepEqual(PALETTES.map(p => p.id), ['system', 'light', 'dark', 'blue-coral', 'rose-night']);
  for (const { id } of PALETTES) {
    assert.deepEqual(backupPreferences({ [PALETTE_KEY]: id }), { [PALETTE_KEY]: id });
    for (const systemDark of [true, false]) {
      const dark = id === 'system' ? systemDark : ['dark', 'rose-night'].includes(id);
      assert.deepEqual(applyPalette(root, id, systemDark), { id, dark });
      assert.deepEqual(root.dataset, { efSkin: 'endfield', efPalette: id, theme: dark ? 'dark' : 'light' });
    }
  }
  assert.deepEqual(applyPalette(root, 'invalid', true), { id: 'system', dark: true });
});

test('skin switch disables the previous group, leaves the palette intact and ignores arbitrary URLs', () => {
  const sheets = ['endfield', 'endfield', 'mock'].map(efSkinStyle => ({ dataset: { efSkinStyle } }));
  const root = { dataset: { efPalette: 'rose-night', theme: 'dark' } };
  const doc = { documentElement: root, querySelectorAll: () => sheets };
  assert.equal(applySkin(doc, 'mock'), 'mock');
  assert.deepEqual(sheets.map(s => s.media), ['not all', 'not all', 'all']);
  assert.deepEqual(root.dataset, { efSkin: 'mock', efPalette: 'rose-night', theme: 'dark' });
  assert.equal(applySkin(doc, 'https://example.invalid/bad.css'), 'endfield');
  assert.deepEqual(sheets.map(s => s.media), ['all', 'all', 'not all']);
});

test('built head sets a valid palette and skin before the body even if storage is blocked', async t => {
  const project = path.resolve(import.meta.dirname, '..');
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'nai-theme-'));
  t.after(() => fs.rm(out, { recursive: true, force: true }));
  for (const sheet of ['styles.css', 'workspace.css', 'tag-chips.css', 'artist-browser.css', 'artist-library.css', 'native.css']) {
    await fs.writeFile(path.join(out, sheet), '.fixture { color: #eee }');
  }
  await writeEndfieldAssets(project, out);
  const html = endfieldHead();
  assert.ok(html.endsWith('<script src="/endfield/boot.js"></script>'));
  assert.ok(html.includes('<link rel="stylesheet" href="/endfield/tokens.css">'));
  for (const [, file] of html.matchAll(/href="\/endfield\/([^"]+)"/g)) await fs.access(path.join(out, 'endfield', file));
  const styles = [...html.matchAll(/data-ef-skin-style="([^"]+)"/g)].map(([, efSkinStyle]) => ({ dataset: { efSkinStyle } }));
  const boot = new vm.Script(await fs.readFile(path.join(out, 'endfield/boot.js'), 'utf8'));
  for (const stored of ['rose-night', 'blue-coral', 'light', 'bad', null]) {
    const documentElement = { dataset: {} };
    boot.runInNewContext({
      document: { documentElement, querySelectorAll: () => styles },
      localStorage: { getItem(key) {
        if (stored === null) throw new Error('denied');
        return key === PALETTE_KEY ? stored : null;
      } },
      matchMedia: () => ({ matches: true })
    });
    assert.equal(documentElement.dataset.efSkin, 'endfield');
    assert.equal(documentElement.dataset.efPalette, !stored || stored === 'bad' ? 'system' : stored);
    assert.equal(documentElement.dataset.theme, ['blue-coral', 'light'].includes(stored) ? 'light' : 'dark');
  }
});
