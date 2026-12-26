import { BOORU_CATEGORIES, BOORU_LABELS, booruSelection, matchesBooruRule } from './booru-core.js';
import { confirmAction } from './confirm-sheet.js';
import { booruTranslations } from './booru-translations.js';

const root = '/api/booru/library';
const node = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
function button(text, action, className) {
  const control = node('button', text, className);
  control.type = 'button';
  control.onclick = action;
  return control;
}

export function openBooruLibraryDialog({ view = 'posts', api, toast, openInspiration, importTarget, importTags, useSearch, dialogShell, openPost }) {
  const dialog = dialogShell('灵感库', 'booru-library');
  dialog.dataset.booruLibrary = '';
  dialog.setAttribute('aria-label', '灵感库');
  const controller = new AbortController();
  const { signal } = controller;
  const request = (url, options) => api(url, { ...options, signal });
  const previews = new Set();
  let thumbnailQueue = Promise.resolve();
  function clearPreviews() {
    observer.disconnect();
    for (const url of previews) URL.revokeObjectURL(url);
    previews.clear();
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const image = entry.target;
      observer.unobserve(image);
      thumbnailQueue = thumbnailQueue.then(async () => {
        if (!dialog.open || !image.isConnected) return;
        const blob = await request(image.dataset.thumbnail);
        if (!dialog.open || !image.isConnected) return;
        const url = URL.createObjectURL(blob);
        previews.add(url);
        image.src = url;
      }).catch(() => { image.alt = '预览暂不可用'; });
    }
  }, { rootMargin: '200px' });
  dialog.addEventListener('close', () => { controller.abort(); clearPreviews(); }, { once: true });
  const header = node('div', '', 'booru-inline-actions');
  const body = node('div', '', 'booru-library-body');
  const picker = node('select', '');
  picker.setAttribute('aria-label', '标签分类');
  for (const [key, name] of [['', '全部标签'], ...BOORU_CATEGORIES.map(key => [key, BOORU_LABELS[key]])]) {
    picker.add(new Option(name, key));
  }
  const status = node('p', '', 'booru-hint');
  status.setAttribute('role', 'status');
  const list = node('div', '', 'booru-library-items');
  const actions = node('footer', '', 'booru-inline-actions booru-library-actions');
  const paging = node('div', '', 'booru-inline-actions');
  const selected = new Map();
  const target = importTarget();
  const selection = node('p', '', 'booru-hint');
  let page = 0, revision = 0, settings, translating = false;

  const checked = () => [...selected.values()];
  const terms = () => checked().filter(item => !matchesBooruRule(item.tag, settings.blacklist)).map(item => item.tag);
  function output() {
    const tags = Object.fromEntries(BOORU_CATEGORIES.map(key => [key, []]));
    const gloss = new Map();
    for (const item of selected.values()) {
      tags[item.category].push(item.tag);
      gloss.set(`${item.category}:${item.tag}`, item.translation);
    }
    return booruSelection({ tags }, gloss, settings).map(item => ({ ...item,
      translation: translations.read(item.raw) || gloss.get(`${item.category}:${item.raw}`) }));
  }
  const append = button('追加到编辑器', () => importTags(output(), target, false, dialog), 'booru-primary');
  const replace = button('替换此分区', () => importTags(output(), target, true, dialog));
  const search = button('加入当前搜索', () => useSearch(terms(), false, dialog));
  const onlySearch = button('仅用所选搜索', () => useSearch(terms(), true, dialog));
  const translate = button('补译所选', async () => {
    const names = checked().map(item => item.tag);
    translating = true;
    refreshSelection();
    try {
      const result = await translations.lookup(names, { remote: true });
      status.textContent = `已有释义 ${result.translated} 个，尚缺 ${result.missing} 个${result.failed ? `（失败 ${result.failed} 个）` : ''}。`;
    } catch (error) { if (dialog.open) status.textContent = error.message; }
    finally { translating = false; refreshSelection(); }
  });
  const edit = button('编辑所选译文', async () => {
    try { await translations.edit(checked()[0].tag); }
    catch (error) { if (dialog.open) status.textContent = error.message; }
  });
  const translations = booruTranslations({ api, signal, active: () => dialog.open, onUpdate() {
    for (const label of list.querySelectorAll('[data-saved-translation]')) {
      label.textContent = translations.read(label.dataset.savedTranslation) || label.dataset.savedGloss;
    }
  } });
  function refreshSelection() {
    const count = selected.size;
    selection.textContent = count ? `已选 ${count} 个标签` : '勾选标签后可导入或搜索。';
    search.disabled = onlySearch.disabled = !count || !settings || !terms().length;
    append.disabled = replace.disabled = !count || !settings || !output().length;
    translate.disabled = translating || !count;
    edit.disabled = translating || count !== 1;
  }
  actions.append(selection, target, append, replace, search, onlySearch, translate, edit);
  function imageCard(post) {
    const image = node('img', '');
    image.loading = 'lazy';
    image.alt = '';
    image.dataset.thumbnail = `${root}/posts/${post.id}/thumbnail`;
    const card = button('', () => {
      dialog.close();
      openPost(post.id);
    }, 'booru-card');
    card.dataset.savedPost = post.id;
    card.append(image, node('span', `No.${post.id} · ${post.width} × ${post.height}`, 'booru-card-caption'));
    observer.observe(image);
    return card;
  }
  function tagRow(item) {
    const checkbox = node('input', '');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(item.id);
    checkbox.onchange = () => {
      if (checkbox.checked) selected.set(item.id, item); else selected.delete(item.id);
      refreshSelection();
    };
    const label = node('label', '', 'booru-check');
    const title = node('span', '');
    const gloss = node('small', translations.read(item.tag) || item.translation);
    gloss.dataset.savedTranslation = item.tag;
    gloss.dataset.savedGloss = item.translation;
    title.append(node('strong', item.tag), node('small', BOORU_LABELS[item.category]), gloss);
    label.append(checkbox, title);
    const remove = button('移除', async () => {
      if (!await confirmAction(`移除收藏标签「${item.tag}」？`, { confirmLabel: '移除收藏' }) || !dialog.open) return;
      try {
        await request(`${root}/tags/${item.id}`, { method: 'DELETE' });
        selected.delete(item.id);
        await load();
      } catch (error) { if (dialog.open) toast(error.message, 'error'); }
    });
    const row = node('div', '', 'booru-saved-tag');
    row.append(label, remove);
    return row;
  }
  const posts = button('图片收藏', () => change('posts'));
  const tags = button('标签收藏', () => change('tags'));
  header.append(posts, tags);
  if (openInspiration) header.append(button('提示词灵感', () => { dialog.close(); openInspiration(); }));
  function change(next) {
    view = next; page = 0; selected.clear();
    void load();
  }
  async function load() {
    const current = ++revision;
    const imageView = view === 'posts';
    posts.setAttribute('aria-pressed', String(imageView));
    tags.setAttribute('aria-pressed', String(!imageView));
    picker.hidden = actions.hidden = imageView;
    list.classList.toggle('booru-grid', imageView);
    clearPreviews();
    list.replaceChildren();
    paging.replaceChildren();
    status.textContent = '正在读取本机收藏…';
    refreshSelection();
    try {
      const params = new URLSearchParams({ offset: page * 40 });
      if (!imageView) params.set('category', picker.value);
      const items = await request(`${root}/${view}?${params}`);
      if (!imageView) settings ||= await request('/api/booru/settings');
      if (current !== revision || !dialog.open) return;
      if (!items.length && page) { page--; return load(); }
      status.textContent = items.length ? '' : (imageView ? '还没有收藏图片。' : '此分类还没有收藏标签。');
      const visible = items.slice(0, 40);
      list.append(...visible.map(imageView ? imageCard : tagRow));
      if (!imageView) translations.lookup(visible.map(item => item.tag)).catch(() => {});
      if (page) paging.append(button('上一页', () => { page--; void load(); }));
      if (items.length > 40) paging.append(button('下一页', () => { page++; void load(); }));
      refreshSelection();
    } catch (error) {
      if (current === revision && dialog.open) status.textContent = error.message;
    }
  }
  picker.onchange = () => change('tags');
  body.append(header, picker, status, list, paging);
  dialog.append(body, actions);
  dialog.showModal();
  void load();
}
