// Shared by the synchronous first-paint script and the settings UI.
export const PALETTE_KEY = 'nai-pocket-theme';
export const PALETTES = [
  { id: 'system', label: '跟随系统', mode: 'system' },
  { id: 'light', label: '浅色 · 明黄', mode: 'light' },
  { id: 'dark', label: '深色 · 蓝紫', mode: 'dark' },
  { id: 'blue-coral', label: '浅色 · 蓝紫与珊瑚', mode: 'light' },
  { id: 'rose-night', label: '深色 · 玫红', mode: 'dark' }
];

export const SKIN_KEY = 'nai-pocket-skin';
export const SKINS = [
  { id: 'endfield', label: 'Endfield · 工业切角', brand: 'ENDFIELD', crumb: '// NAI POCKET' },
  { id: 'atelier', label: 'Atelier · 柔润工作室', brand: 'ATELIER', crumb: 'NAI Pocket Studio' },
  { id: 'prism', label: 'Prism · 磨砂玻璃', brand: 'PRISM GLASS', crumb: 'PRISM WORKSPACE' },
  { id: 'aurora', label: 'Aurora · 霓彩柔光', brand: 'AURORA SOFT', crumb: '✦ AURORA PALETTE' },
  { id: 'folio', label: 'Folio · 画册纸感', brand: 'FOLIO EDITION', crumb: 'ARCHIVE · NAI POCKET' }
];

export function readPalette() {
  try { return localStorage.getItem(PALETTE_KEY); } catch { return null; }
}

export function readSkin() {
  try { return localStorage.getItem(SKIN_KEY); } catch { return null; }
}

export function applyPalette(root, requested, systemDark) {
  const palette = PALETTES.find(item => item.id === requested) ?? PALETTES[0];
  const dark = palette.mode === 'system' ? systemDark : palette.mode === 'dark';
  root.dataset.efPalette = palette.id;
  root.dataset.theme = dark ? 'dark' : 'light';
  return { id: palette.id, dark };
}

// A stylesheet can be shared by several skins, using space-separated IDs.
export function skinSheets(doc) {
  return Array.from(doc.querySelectorAll('link[data-ef-skin-style]'), link =>
    ({ link, ids: link.dataset.efSkinStyle.split(' ') }));
}

// Only switch sheets registered by the build. The shared palette and base
// editor CSS stay active, and a preference cannot load an arbitrary URL.
export function applySkin(doc, requested) {
  const sheets = skinSheets(doc);
  const id = sheets.some(({ ids }) => ids.includes(requested)) ? requested : sheets[0]?.ids[0];
  if (!id) return;
  for (const { link, ids } of sheets) {
    const media = ids.includes(id) ? 'all' : 'not all';
    if (link.media !== media) link.media = media;
  }
  doc.documentElement.dataset.efSkin = id;
  return id;
}
