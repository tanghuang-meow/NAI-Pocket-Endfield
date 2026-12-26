import fs from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import { build } from 'esbuild';

// The first skin is the default. Keep full resets and generated compatibility
// overrides in their own group so a different skin can opt out of both.
export const skins = [
  { id: 'endfield', sheets: ['compat.css', 'theme.css'] },
  ...['atelier', 'prism', 'aurora', 'folio'].map(id => ({
    id, sheets: ['compat-colors.css', 'skin-base.css', `skin-${id}.css`]
  }))
];

export function endfieldHead() {
  // Share the same CSSStyleSheet across skins. Switching between modern
  // styles keeps the color mapping and layout active throughout the swap.
  const owners = new Map();
  for (const { id, sheets } of skins) {
    for (const file of sheets) {
      if (!owners.has(file)) owners.set(file, []);
      owners.get(file).push(id);
    }
  }
  return [
    '<link rel="stylesheet" href="/endfield/tokens.css">',
    ...Array.from(owners, ([file, ids]) =>
      `<link rel="stylesheet" href="/endfield/${file}" data-ef-skin-style="${ids.join(' ')}" media="${ids.includes(skins[0].id) ? 'all' : 'not all'}">`),
    '<link rel="stylesheet" href="/endfield/motion.css">',
    '<link rel="stylesheet" href="/endfield/shared.css">',
    '<script src="/endfield/boot.js"></script>'
  ].join('\n');
}

// Category colors carry meaning. Preserve those relationships while choosing
// readable shades for each theme; neutralize decorative legacy colors below.
const semanticHues = {
  '#8fbf9f': '--ef-scene', '#86aee0': '--ef-camera',
  '#d6b38a': '--ef-style', '#b0a4d6': '--ef-misc',
  '#e2a6bb': '--ef-character', '#d98a8a': '--ef-negative',
  '#e98a8a': '--ef-negative', '#7fc4b8': '--ef-params'
};

async function buildCompatCss(out, sheets, { stripShape, optionalSheets = [] }) {
  const result = postcss.root();
  const list = [...sheets.map(name => ({ name, optional: false })), ...optionalSheets.map(name => ({ name, optional: true }))];
  for (const { name, optional } of list) {
    let css;
    try {
      css = await fs.readFile(path.join(out, name), 'utf8');
    } catch (error) {
      if (optional && error?.code === 'ENOENT') continue;
      throw error;
    }
    const root = postcss.parse(css);
    root.walkRules(rule => {
      if (!rule.parent || rule.parent.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
      if (/:root|canvas|mask-canvas|brush-cursor|inpaint-mask|color-swatch/.test(rule.selector)) { rule.remove(); return; }
      rule.walkDecls(decl => {
        const p = decl.prop;
        if (p.startsWith('--') && /#[0-9a-f]{3,8}\b|rgba?\(/i.test(decl.value)) {
          // The base sheet already binds this color to the palette. Its literal fallback
          // is for the standard build and must not override that binding in a skin.
          if (/^var\(\s*--ef-[\w-]+\s*,/.test(decl.value)) { decl.remove(); return; }
          if (p === '--chip-hue') { decl.value = 'var(--hue, var(--ef-muted))'; return; }
          const semantic = /^--hue2?$/.test(p) && semanticHues[decl.value.trim().toLowerCase()];
          if (semantic) { decl.value = `var(${semantic})`; return; }
          decl.value = /surface|field|panel/.test(p) ? 'var(--ef-surface)'
            : /line/.test(p) ? 'var(--ef-line)' : /muted|faint/.test(p) ? 'var(--ef-muted)'
              : /danger/.test(p) ? 'var(--ef-delete)' : 'var(--ef-ink)';
          return;
        }
        if (stripShape && /^(border.*radius|box-shadow|text-shadow|backdrop-filter)$/.test(p)) {
          decl.value = p.includes('radius') ? '0' : 'none'; return;
        }
        if (!/^(color|background(-color)?|border(-[\w-]+)?|outline(-color)?|fill|stroke|scrollbar-color)$/.test(p) || !/#(?:[0-9a-f]{3,8})\b|rgba?\(/i.test(decl.value)) { decl.remove(); return; }
        if (/gradient\(/.test(decl.value)) { decl.value = 'var(--ef-surface)'; return; }
        decl.value = decl.value.replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, token => {
          let rgb, alpha = 1;
          if (token[0] === '#') {
            let h = token.slice(1); if (h.length < 5) h = [...h].map(c => c + c).join('');
            rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
            if (h.length === 8) alpha = parseInt(h.slice(6), 16) / 255;
          } else {
            const nums = token.match(/[\d.]+/g)?.map(Number) || [0, 0, 0];
            rgb = nums.slice(0, 3); alpha = nums[3] ?? 1;
          }
          if (alpha === 0) return 'transparent';
          if (p.startsWith('border') || p.startsWith('outline')) return 'var(--ef-line)';
          if (rule.selector.includes('::backdrop')) return 'rgb(0 0 0 / .55)';
          if (p === 'color' || p === 'fill' || p === 'stroke') {
            const l = Math.max(...rgb);
            return l < 60 ? 'var(--ef-ink)' : l < 190 ? 'var(--ef-muted)' : 'var(--ef-ink)';
          }
          return alpha < .25 ? 'var(--ef-soft)' : Math.max(...rgb) < 30 ? 'var(--ef-paper)' : 'var(--ef-surface)';
        });
      });
      if (!rule.nodes.length) rule.remove();
    });
    root.walkAtRules(rule => { if (/keyframes|font-face/.test(rule.name) || !rule.nodes?.length) rule.remove(); });
    result.append(root.nodes);
  }
  return result.toString();
}

// An optional visual adapter for the inherited component styles. Layout, image
// pixels, masks and editing canvases are not transformed. Theme tokens live in
// public/endfield/tokens.css. Each skin chooses whether to load compat.css
// (color + flat shape reset) or compat-colors.css (palette adaptation only).
export async function writeEndfieldAssets(project, out) {
  const source = path.join(project, 'public/endfield');
  const target = path.join(out, 'endfield');
  await fs.cp(source, target, { recursive: true, filter: file => !file.endsWith('.js') });
  await build({ entryPoints: [path.join(source, 'boot.js')], outfile: path.join(target, 'boot.js'),
    bundle: true, format: 'iife', target: 'chrome110', legalComments: 'none' });
  const coreSheets = ['styles.css', 'workspace.css', 'tag-chips.css', 'artist-browser.css', 'artist-library.css', 'native.css'];
  const extraSheets = ['gallery-enhancements.css', 'booru.css', 'material-library.css', 'image-compare.css'];
  await fs.writeFile(path.join(out, 'endfield/compat.css'), await buildCompatCss(out, coreSheets, { stripShape: true }));
  await fs.writeFile(path.join(out, 'endfield/compat-colors.css'), await buildCompatCss(out, coreSheets, { stripShape: false, optionalSheets: extraSheets }));
}
