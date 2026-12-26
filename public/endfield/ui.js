import { installEndfieldMotion } from './motion.js';
import { PALETTES, PALETTE_KEY, SKINS, SKIN_KEY, applyPalette, applySkin, readPalette, readSkin, skinSheets } from './appearance.js';

export function installEndfieldUi({ systemBars, appearance } = {}) {
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: dark)');
  const section = document.createElement('section');
  section.className = 'settings-dialog-section';
  section.innerHTML = '<div class="settings-section-heading"><span class="workspace-eyebrow">// APPEARANCE</span><h2>显示</h2></div><label>颜色主题<select id="appearanceTheme"></select></label><div class="ef-palette-preview" aria-hidden="true"><i></i><i></i><i></i></div><label>界面风格<select id="appearanceSkin"></select></label><div class="ef-skin-picker" role="radiogroup" aria-label="快速切换界面风格"></div><p class="hint">Endfield 独立版 / 原项目：MayRain-Meow 的 NAI Pocket。与作者原版分别保存数据。</p>';
  document.querySelector('.settings-dialog-body')?.prepend(section);
  // Keep batch saving discoverable without requiring the overflow menu.
  const batchSelect = document.getElementById('gallerySelectToggle');
  if (batchSelect) document.querySelector('.gallery-title-actions')?.prepend(batchSelect);
  const select = section.querySelector('#appearanceTheme');
  for (const { id, label } of PALETTES) select.add(new Option(label, id));
  select.value = root.dataset.efPalette ?? readPalette();
  let paletteRevision = 0;
  async function applyTheme() {
    const revision = ++paletteRevision;
    const { id, dark } = applyPalette(root, select.value, media.matches);
    select.value = id;
    const background = getComputedStyle(root).getPropertyValue('--ef-paper').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    // Capacitor resets the decor background when changing icon contrast.
    // Paint the selected surface last, ignoring an older switch still in flight.
    try { await systemBars?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }); } catch {}
    if (revision !== paletteRevision) return;
    try { await appearance?.({ dark, background }); } catch {}
  }
  select.addEventListener('change', () => {
    applyTheme();
    try { localStorage.setItem(PALETTE_KEY, select.value); } catch {}
  });
  media.addEventListener('change', applyTheme); applyTheme();
  const skinSelect = section.querySelector('#appearanceSkin');
  const skinPicker = section.querySelector('.ef-skin-picker');
  const registeredSkins = new Set(skinSheets(document).flatMap(sheet => sheet.ids));
  const availableSkins = SKINS.filter(item => !registeredSkins.size || registeredSkins.has(item.id));
  const skinCards = new Map();
  for (const { id, label } of availableSkins) {
    skinSelect.add(new Option(label, id));
    const [shortName, subtitle = ''] = label.split(/\s*·\s*/);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'ef-skin-card';
    card.setAttribute('role', 'radio');
    card.dataset.skinOption = id;
    card.innerHTML = `<span class="ef-skin-thumb" data-skin-thumb="${id}" aria-hidden="true"><i></i><i></i></span><strong>${shortName}</strong>${subtitle ? `<small>${subtitle}</small>` : ''}`;
    skinCards.set(id, card);
    skinPicker.append(card);
  }
  function syncSkinBrand(id) {
    const meta = SKINS.find(item => item.id === id) ?? SKINS[0];
    const brand = document.querySelector('.workspace-brand-copy small'); if (brand) brand.textContent = meta.brand;
    const crumb = document.querySelector('.workspace-crumb > span'); if (crumb) crumb.textContent = meta.crumb;
    for (const [cardId, card] of skinCards) {
      const active = cardId === id;
      card.setAttribute('aria-checked', String(active));
      card.tabIndex = active ? 0 : -1;
      card.classList.toggle('active', active);
    }
  }
  const initialSkin = applySkin(document, root.dataset.efSkin ?? readSkin()) ?? availableSkins[0]?.id;
  if (initialSkin) skinSelect.value = initialSkin;
  syncSkinBrand(initialSkin);
  const labels = { editor: 'EDIT', artists: 'ARTISTS', gallery: 'GALLERY', queue: 'QUEUE', reverse: 'REVERSE', codex: 'CODEX', storm: 'STORM', scheme: 'SCHEMES' };
  const nav = document.querySelector('.workspace-nav-list');
  // Keep DOM/keyboard order consistent with the more frequently used Codex.
  nav.insertBefore(nav.querySelector('[data-tab="codex"]'), nav.querySelector('[data-tab="artists"]'));
  const originals = [...nav.querySelectorAll('[data-tab]')];
  const primary = new Set(['editor', 'codex', 'gallery', 'queue']);
  for (const button of originals) {
    button.dataset.efNav = primary.has(button.dataset.tab) ? 'primary' : 'secondary';
    const label = document.createElement('small'); label.className = 'ef-nav-label'; label.textContent = labels[button.dataset.tab];
    button.prepend(label);
  }
  const more = document.createElement('button');
  more.id = 'mobileMoreButton'; more.type = 'button'; more.className = 'tab ef-more-button';
  more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle></svg><small class="ef-nav-label">MORE</small><span>更多</span>';
  more.setAttribute('aria-haspopup', 'dialog'); more.setAttribute('aria-expanded', 'false');
  nav.append(more);
  const dialog = document.createElement('dialog'); dialog.id = 'mobileMoreDialog'; dialog.className = 'ef-more-dialog';
  dialog.setAttribute('aria-labelledby', 'mobileMoreTitle');
  dialog.innerHTML = '<div class="dialog-header"><div><small class="workspace-eyebrow">// MORE</small><h2 id="mobileMoreTitle">更多功能</h2></div><button type="button" aria-label="关闭更多功能">×</button></div><div class="ef-more-grid"></div>';
  dialog.querySelector('button').onclick = () => dialog.close();
  const grid = dialog.querySelector('.ef-more-grid');
  const proxies = new Map();
  for (const original of originals.filter(b => !primary.has(b.dataset.tab))) {
    const button = document.createElement('button'); button.type = 'button';
    button.innerHTML = `<small>${labels[original.dataset.tab]}</small><strong>${original.querySelector('span')?.textContent || original.dataset.tab}</strong>`;
    button.onclick = () => { dialog.close(); original.click(); };
    proxies.set(original, button); grid.append(button);
  }
  const settings = document.createElement('button'); settings.type = 'button';
  settings.innerHTML = '<small>SETTINGS</small><strong>设置</strong>';
  settings.onclick = () => { dialog.close(); document.getElementById('openSettingsButton')?.click(); }; grid.append(settings);
  document.body.append(dialog);
  more.onclick = () => { dialog.showModal(); more.setAttribute('aria-expanded', 'true'); };
  dialog.addEventListener('close', () => more.setAttribute('aria-expanded', 'false'));
  function syncNavigation() {
    let secondaryActive = false;
    for (const button of originals) {
      const active = button.classList.contains('active');
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
      const proxy = proxies.get(button);
      if (proxy) {
        // Preserve feature eligibility from the existing app, even while the
        // bottom navigation itself deliberately hides secondary entries.
        proxy.hidden = button.hidden || button.classList.contains('hidden') || button.style.display === 'none';
        proxy.classList.toggle('active', active);
        if (active) secondaryActive = true;
      }
    }
    more.classList.toggle('active', secondaryActive);
    if (secondaryActive) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current');
  }
  const observer = new MutationObserver(syncNavigation);
  originals.forEach(b => observer.observe(b, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] }));
  syncNavigation();
  const dock = document.querySelector('.floating-generate-bar');
  const stormDock = document.querySelector('.storm-actions');
  let measureFrame = 0;
  let lastNavHeight = -1;
  let lastDockHeight = -1;
  function measure() {
    measureFrame = 0;
    const mobile = matchMedia('(max-width: 720px)').matches;
    const navHeight = mobile ? Math.ceil(nav.parentElement.getBoundingClientRect().height) : 0;
    const dockHeight = Math.max(...[dock, stormDock].map(el => el && getComputedStyle(el).display !== 'none' ? Math.ceil(el.getBoundingClientRect().height) : 0));
    if (navHeight !== lastNavHeight) {
      lastNavHeight = navHeight;
      root.style.setProperty('--ef-nav-height', `${navHeight}px`);
    }
    if (dockHeight !== lastDockHeight) {
      lastDockHeight = dockHeight;
      root.style.setProperty('--ef-dock-height', `${dockHeight}px`);
    }
  }
  function scheduleMeasure() {
    if (!measureFrame) measureFrame = requestAnimationFrame(measure);
  }
  const resize = new ResizeObserver(scheduleMeasure); resize.observe(nav.parentElement); if (dock) resize.observe(dock); if (stormDock) resize.observe(stormDock);
  window.addEventListener('resize', scheduleMeasure, { passive: true });
  window.visualViewport?.addEventListener('resize', scheduleMeasure, { passive: true });
  measure();
  function selectSkin(requested) {
    const applied = applySkin(document, requested);
    if (!applied) return;
    skinSelect.value = applied;
    syncSkinBrand(applied);
    try { localStorage.setItem(SKIN_KEY, applied); } catch {}
    scheduleMeasure();
  }
  skinSelect.addEventListener('change', () => selectSkin(skinSelect.value));
  for (const [id, card] of skinCards) card.addEventListener('click', () => selectSkin(id));
  skinPicker.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = availableSkins.findIndex(skin => skin.id === event.target.dataset.skinOption);
    if (index < 0) return;
    const count = availableSkins.length;
    let next;
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': next = (index + 1) % count; break;
      case 'ArrowLeft': case 'ArrowUp': next = (index + count - 1) % count; break;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    const { id } = availableSkins[next];
    selectSkin(id);
    skinCards.get(id).focus();
  });
  document.querySelector('#nativeAlpha')?.closest('label')?.setAttribute('title', '原生透明仅支持 V5；选择 V5 后可开启。');
  document.title = 'NAI Pocket Endfield';
  installEndfieldMotion();
}
