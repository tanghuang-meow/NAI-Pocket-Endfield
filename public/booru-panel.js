import { BOORU_CATEGORIES, BOORU_LABELS, BOORU_MAX_PAGE, booruKey, matchesBooruRule, booruSelection, mergeBooruSearch } from './booru-core.js';
import { installImageViewer } from './image-viewer.js';
import { confirmAction } from './confirm-sheet.js';
import { readDownloadPreferences } from './download-preferences.js';
import { booruTranslations } from './booru-translations.js';
import { openBooruLibraryDialog } from './booru-library.js';

const node = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const button = (text, action, className = '') => {
  const value = node('button', className, text); value.type = 'button'; value.addEventListener('click', action); return value;
};
const ratingNames = { g: '全年龄', s: '敏感', q: '存疑', e: '成人' };
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
const rank = channel => ['day', 'week', 'month'].includes(channel);
const validPage = page => Number.isSafeInteger(page) && page >= 1 && page <= BOORU_MAX_PAGE;

export function createReferenceHub({ api, toast, codex, editor, materials, openInspiration }) {
  const root = document.querySelector('#codexTab'), library = document.querySelector('#codexLibrary');
  const mount = document.querySelector('#booruMount'), nav = document.querySelector('#referenceSwitch');
  const enabled = Boolean(globalThis.NAI_RUNTIME?.booru);
  const tabKey = 'nai-pocket-reference-tab-v1', viewKey = 'nai-pocket-booru-view-v1';
  let active = enabled && read(tabKey) !== 'codex' ? 'booru' : 'codex';
  let scroll = { codex: 0, booru: 0 }, initialized = false, config = null, shown = false;
  let request = null, revision = 0, page = 1, hasMore = true, loaded = false, busy = false, detailRequest = null;
  let detail = null, lastSearch = {}, posts = [], pageFailed = false, retryPage = 1, retryAppend = false, retryCriteria = {};
  const imageUrls = new Map(), imageRequests = new Set(), imageQueue = [];
  let imageBytes = 0;
  let activeImages = 0, imageEpoch = 0;
  const $ = selector => mount.querySelector(selector);
  const panel = node('div', 'booru-panel');
  panel.innerHTML = `
    <header class="booru-heading"><div><span class="workspace-eyebrow">// DANBOORU</span><h1>画廊</h1></div><div class="booru-inline-actions"><button type="button" id="booruLibrary">灵感库</button><button type="button" id="booruSettings">画廊设置</button></div></header>
    <form id="booruSearchForm" class="booru-search">
      <label class="booru-query"><span>搜索标签</span><input id="booruQuery" type="search" placeholder="如 sky blue_hair；逗号分隔短语" autocomplete="off" maxlength="1000"></label>
      <button class="booru-primary" type="submit">搜索</button>
      <div class="booru-filters">
        <label>浏览方式<select id="booruChannel"><option value="latest">最新</option><option value="score">高分</option><option value="favcount">收藏数</option><option value="day">日榜</option><option value="week">周榜</option><option value="month">月榜</option></select></label>
        <label>内容分级<select id="booruRating"><option value="g">全年龄</option><option value="g,s">全年龄＋敏感</option><option value="s">敏感</option><option value="q">存疑</option><option value="e">成人</option><option value="g,s,q,e">全部分级</option></select></label>
      </div>
    </form>
    <p class="booru-hint">使用英文标签搜索；普通账号通常最多两个标签。点图片后可勾选标签，导入到编辑器。</p>
    <div class="booru-status-row"><p id="booruStatus" role="status" aria-live="polite">打开画廊后加载图片。</p><button id="booruCancel" type="button" hidden>取消加载</button></div>
    <form id="booruJumpForm" class="booru-jump" aria-label="页码跳转">
      <button id="booruBackFive" type="button">−5 页</button>
      <div class="booru-jump-field"><input id="booruJumpPage" type="number" min="1" max="${BOORU_MAX_PAGE}" step="1" required inputmode="numeric" aria-label="目标页码" value="1">
      <button id="booruJumpSubmit" type="submit">跳转</button></div>
      <button id="booruForwardFive" type="button">＋5 页</button>
    </form>
    <div id="booruGrid" class="booru-grid"></div>
    <div class="booru-pagination"><button id="booruPrevious" type="button">上一页</button><button id="booruMore" type="button">加载更多</button><button id="booruNext" type="button">下一页</button></div>
    <p class="booru-hint">图片和标签来自 Danbooru。画廊缓存与本机“图库”分开；图片版权归各自作者所有。</p>`;
  mount.append(panel);
  const searchKey = 'nai-pocket-booru-query-v1';
  const filtersKey = 'nai-pocket-booru-filters-v1';
  let savedView;
  try { savedView = JSON.parse(read(viewKey) || 'null'); } catch {}
  let savedFilters;
  try { savedFilters = JSON.parse(read(filtersKey) || 'null'); } catch {}
  $('#booruQuery').value = (read(searchKey) || '').slice(0, 1000);
  const filters = savedFilters || savedView;
  for (const [selector, value] of [['#booruChannel', filters?.channel], ['#booruRating', filters?.ratings]]) {
    const control = $(selector);
    if ([...control.options].some(option => option.value === value)) control.value = value;
  }
  function rememberSearch() { write(searchKey, $('#booruQuery').value.slice(0, 1000)); }
  function rememberFilters() {
    write(filtersKey, JSON.stringify({ channel: $('#booruChannel').value, ratings: $('#booruRating').value }));
  }
  function rememberView(criteria) {
    savedView = { channel: criteria.period || criteria.sort, ratings: criteria.ratings, q: criteria.q, page };
    write(viewKey, JSON.stringify(savedView));
  }

  function releaseImages() {
    imageEpoch++; imageQueue.length = 0;
    for (const controller of imageRequests) controller.abort();
    for (const url of imageUrls.keys()) URL.revokeObjectURL(url);
    imageUrls.clear(); imageBytes = 0;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      imageQueue.push({ image: entry.target, epoch: imageEpoch }); pumpImages();
    }
  }, { rootMargin: '200px' });
  function pumpImages() {
    while (activeImages < 3 && imageQueue.length) {
      const { image, epoch } = imageQueue.shift();
      if (!image.isConnected || epoch !== imageEpoch) continue;
      activeImages++;
      const controller = new AbortController(); imageRequests.add(controller);
      api(image.dataset.url, { signal: controller.signal }).then(blob => {
        if (epoch !== imageEpoch || !image.isConnected) return;
        const url = URL.createObjectURL(blob); imageUrls.set(url, { image, size: blob.size }); imageBytes += blob.size; image.src = url;
        // Decoded thumbnails must also be bounded, independently of the service cache.
        while (imageBytes > 32 * 1024 ** 2 && imageUrls.size > 1) {
          const [oldUrl, old] = imageUrls.entries().next().value;
          old.image.removeAttribute('src'); old.image.alt = '点击图片查看'; URL.revokeObjectURL(oldUrl);
          imageBytes -= old.size; imageUrls.delete(oldUrl);
        }
        image.classList.add('is-loaded');
      }).catch(() => {
        if (epoch === imageEpoch && image.isConnected) { image.alt = '图片未载入，点击可重试'; image.classList.add('is-failed'); }
      }).finally(() => { imageRequests.delete(controller); activeImages--; pumpImages(); });
    }
  }
  function setStatus(text) { $('#booruStatus').textContent = text; }
  function controls() {
    $('#booruCancel').hidden = !busy;
    $('#booruPrevious').disabled = busy || page <= 1;
    $('#booruNext').disabled = busy || !hasMore;
    $('#booruMore').disabled = busy || (!hasMore && !pageFailed);
    $('#booruMore').textContent = pageFailed ? '重试' : posts.length >= 160 ? '继续浏览下一页' : '加载更多';
    $('#booruBackFive').disabled = busy || page <= 1;
    $('#booruForwardFive').disabled = busy || !hasMore;
    $('#booruJumpPage').disabled = $('#booruJumpSubmit').disabled = busy;
    $('#booruGrid').setAttribute('aria-busy', String(busy));
  }
  function query() {
    const channel = $('#booruChannel').value;
    return { q: $('#booruQuery').value.trim(), ratings: $('#booruRating').value,
      ...(rank(channel) ? { period: channel } : { sort: channel }) };
  }
  function card(post) {
    const value = button('', () => openDetail(post.id), 'booru-card');
    value.dataset.post = post.id; value.setAttribute('aria-label', `查看图片 ${post.id}，${ratingNames[post.rating]}`);
    const image = node('img'); image.alt = `Danbooru 图片 ${post.id}`; image.decoding = 'async';
    image.dataset.url = `/api/booru/posts/${post.id}/preview`;
    const caption = node('span', 'booru-card-caption');
    caption.append(node('strong', '', `No.${post.id}`), node('small', '', `${ratingNames[post.rating]} / ★ ${post.score}`));
    value.append(image, caption); observer.observe(image); return value;
  }
  async function search(nextPage = 1, append = false, criteria = null) {
    if (!validPage(nextPage)) return;
    request?.abort(); request = new AbortController();
    const signal = request.signal, token = ++revision;
    busy = true; pageFailed = false; retryPage = nextPage; retryAppend = append;
    const searchCriteria = criteria || lastSearch;
    retryCriteria = searchCriteria;
    setStatus('正在连接 Danbooru…'); controls();
    try {
      config ||= await api('/api/booru/settings', { signal });
      const result = await api(`/api/booru/posts?${new URLSearchParams({ ...searchCriteria, page: nextPage })}`, { signal });
      if (token !== revision) return;
      if (result.emptyPage && nextPage > 1 && loaded) {
        if (nextPage === page + 1) hasMore = false;
        setStatus(`第 ${nextPage} 页没有结果，保留第 ${page} 页。`);
        return;
      }
      if (result.emptyPage && nextPage > 1 && !loaded && savedView?.page === nextPage) {
        return search(1, false, searchCriteria);
      }
      if (!append) { observer.disconnect(); releaseImages(); $('#booruGrid').replaceChildren(); posts = []; }
      const existing = new Set(posts.map(x => x.id));
      const incoming = result.posts.filter(x => !existing.has(x.id));
      posts.push(...incoming); $('#booruGrid').append(...incoming.map(card));
      page = result.page; hasMore = result.hasMore; loaded = true; lastSearch = searchCriteria;
      $('#booruJumpPage').value = String(page);
      rememberView(searchCriteria);
      if (!append && shown && active === 'booru') window.scrollTo({ top: 0, behavior: 'instant' });
      setStatus(`第 ${page} 页 / 当前 ${posts.length} 张${result.date ? ` / ${result.date}` : ''}${result.filtered ? ` / 本页过滤 ${result.filtered} 张` : ''}${result.unavailable ? ` / ${result.unavailable} 张无图片权限` : ''}${posts.length ? '' : ' / 没有符合条件的图片，可换标签或继续翻页。'}`);
    } catch (error) {
      if (token !== revision) return;
      pageFailed = true; setStatus(signal.aborted ? '加载已取消，已显示的图片仍然保留。' : error.message);
    } finally { if (token === revision) { busy = false; controls(); } }
  }
  function updateChannel() {
    const ranking = rank($('#booruChannel').value);
    $('#booruQuery').disabled = ranking;
    $('#booruQuery').placeholder = ranking ? '排行榜不使用搜索标签' : '如 sky blue_hair；逗号分隔短语';
  }
  function currentQuery() { const value = query(); if (value.period) value.q = ''; return value; }
  function useSearch(terms, replace, dialog) {
    const next = mergeBooruSearch($('#booruQuery').value, terms, replace);
    if (!next || next.length > 1000) return toast('搜索标签过多，请减少选择。', 'error');
    if (rank($('#booruChannel').value)) {
      $('#booruChannel').value = 'latest';
      rememberFilters();
      updateChannel();
    }
    $('#booruQuery').value = next;
    rememberSearch();
    dialog.close('search');
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast('标签已放入搜索栏，点击搜索继续。', 'success');
  }
  function importTarget() {
    const target = node('select');
    for (const [value, text] of editor.targets()) {
      const option = node('option', '', text);
      option.value = value;
      target.append(option);
    }
    target.value = editor.defaultTarget();
    target.setAttribute('aria-label', '导入位置');
    return target;
  }
  async function importTags(output, target, replace, dialog) {
    if (!output.length) return;
    const targetValue = target.value;
    if (replace && !await confirmAction(`替换“${target.selectedOptions[0].textContent}”中的标签？其他分区和生成参数会保留。之后可在编辑器撤销。`, { confirmLabel: '替换标签' })) return;
    if (!dialog.open) return;
    try {
      const count = editor.import(output, { target: targetValue, replace });
      dialog.close('import');
      editor.open();
      toast(count ? `已${replace ? '替换并导入' : '追加'} ${count} 个标签，可在编辑器撤销。` : '所选标签已存在，没有重复添加。', 'success');
    } catch (error) { toast(error.message, 'error'); }
  }
  function dialogShell(title, className) {
    const dialog = node('dialog', `booru-dialog ${className}`);
    const header = node('header', 'booru-dialog-head');
    header.append(node('strong', '', title), button('关闭', () => dialog.close(), 'booru-close'));
    dialog.append(header);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog); return dialog;
  }
  async function openDetail(id, fromLibrary = false, onReturn = null) {
    detail?.close(); detailRequest?.abort();
    detailRequest = new AbortController();
    const signal = detailRequest.signal, dialog = dialogShell(`No.${id} / 图片详情`, 'booru-detail');
    detail = dialog; dialog.dataset.post = id;
    const body = node('div', 'booru-detail-body'), media = node('section', 'booru-media'), tags = node('section', 'booru-tags');
    const message = node('p', 'booru-hint', '正在读取图片和标签…');
    body.append(media, tags); dialog.append(message, body); dialog.showModal();
    const urls = new Set(); let selected = new Set(), post, viewer, originalController = null;
    dialog.addEventListener('close', () => {
      if (detail === dialog) detail = null;
      detailRequest?.signal === signal && detailRequest.abort();
      originalController?.abort(); for (const url of urls) URL.revokeObjectURL(url);
      if (!dialog.returnValue && shown && active === 'booru') onReturn?.();
    });
    try {
      config ||= await api('/api/booru/settings', { signal });
      const favoriteUrl = `/api/booru/library/posts/${id}`;
      post = await api(fromLibrary ? favoriteUrl : `/api/booru/posts/${id}`, { signal });
      if (signal.aborted || !dialog.open) return;
      message.textContent = `${post.width} × ${post.height} / ${ratingNames[post.rating]} / 评分 ${post.score} / 收藏 ${post.favorites}${post.date ? ` / ${post.date.slice(0, 10)}` : ''}`;
      const stage = node('div', 'booru-image-stage dialog-image-stage'), surface = node('div'), image = node('img');
      image.alt = `Danbooru 图片 ${id}`; surface.append(image); stage.append(surface); media.append(stage);
      viewer = installImageViewer({ stage, image, dialog, navigate: direction => {
        if (fromLibrary) return;
        const index = posts.findIndex(x => x.id === id), next = posts[index + direction];
        if (next) openDetail(next.id);
      } });
      viewer.setImage(id);
      const mediaStatus = node('p', 'booru-hint');
      const localOriginal = fromLibrary ? `/api/assets/${post.assetId}/original` : '';
      const loadImage = async tier => {
        originalController?.abort(); originalController = new AbortController();
        const controller = originalController; mediaStatus.textContent = '正在加载图片…';
        try {
          const blob = await api(localOriginal || `/api/booru/posts/${id}/${tier}`, { signal: controller.signal });
          if (controller.signal.aborted || !dialog.open) return;
          const previous = image.src, url = URL.createObjectURL(blob); urls.add(url); image.src = url; mediaStatus.textContent = '';
          if (urls.delete(previous)) URL.revokeObjectURL(previous);
        } catch (error) { if (!controller.signal.aborted && dialog.open) mediaStatus.textContent = error.message; }
      };
      const mediaActions = node('div', 'booru-inline-actions');
      if (!fromLibrary) mediaActions.append(button('加载原图', () => loadImage('original')));
      if (materials)for(const [kind,label] of [['vibe','收藏为 Vibe'],['precise','收藏为参考图']])mediaActions.append(button(label,async event=>{
        const control=event.currentTarget;control.disabled=true;
        try{
          if (fromLibrary) await materials.saveImage(kind, { source: 'asset', id: post.assetId }, {}, `Danbooru ${id}`);
          else await materials.saveBooru(post,kind);
        }catch(error){toast(error.message,'error');}finally{control.disabled=false;}
      }));
      const source = node('a', 'booru-link', '打开来源'); source.href = post.source; source.target = '_blank'; source.rel = 'noopener noreferrer';
      mediaActions.append(source, button(fromLibrary && !post.original ? '保存收藏图片' : '保存原图', async event => {
        const control = event.currentTarget; control.disabled = true;
        try {
          const saved = await globalThis.NAI_RUNTIME.download(localOriginal || `/api/booru/posts/${id}/original`, { destination: readDownloadPreferences().destination });
          const label = fromLibrary && !post.original ? '收藏图片' : '原图';
          toast(saved ? `${label}已保存到设置中的下载位置。` : '已取消保存。', saved ? 'success' : 'info');
        } catch (error) { toast(error.message, 'error'); } finally { control.disabled = false; }
      }));
      let starred = fromLibrary;
      const star = button(starred ? '取消收藏图片' : '收藏图片', async () => {
        star.disabled = true;
        try {
          if (starred && !await confirmAction('从灵感库移除这张收藏图片？', { confirmLabel: '移除收藏' })) return;
          if (!dialog.open) return;
          const saved = await api(favoriteUrl, { method: starred ? 'DELETE' : 'PUT', signal });
          starred = !starred;
          paintStar();
          toast(starred ? (saved.original ? '已收藏原图和标签。' : '原图不可用，已收藏预览和标签。') : '已移除图片收藏。', 'success');
          if (!starred && fromLibrary) dialog.close();
        } catch (error) { if (dialog.open) toast(error.message, 'error'); }
        finally { star.disabled = false; }
      });
      const paintStar = () => {
        star.textContent = starred ? '取消收藏图片' : '收藏图片';
        star.setAttribute('aria-pressed', String(starred));
      };
      paintStar();
      mediaActions.prepend(star);
      if (!fromLibrary) {
        star.disabled = true;
        api(`${favoriteUrl}/status`, { signal }).then(result => { starred = result.saved; paintStar(); })
          .catch(() => {}).finally(() => { star.disabled = false; });
      } else {
        const data = node('pre', 'booru-metadata');
        data.hidden = true;
        if (!post.original) media.append(node('p', 'booru-hint', '已保存预览图和 Danbooru 标签。'));
        mediaActions.append(button('查看图内参数', async event => {
          const control = event.currentTarget;
          if (!data.hidden) { data.hidden = true; return; }
          control.disabled = true;
          try {
            const info = await api(`${favoriteUrl}/metadata`, { signal });
            data.textContent = info.available ? JSON.stringify(info.data, null, 2) : '图内生成参数未知。';
            data.hidden = false;
          } catch (error) { if (dialog.open) toast(error.message, 'error'); }
          finally { control.disabled = false; }
        }));
        media.append(data);
      }
      media.append(mediaStatus, mediaActions);
      loadImage('sample');
      const rules = [...config.blacklist, ...config.outputFilter];
      const eligible = name => !matchesBooruRule(name, rules);
      const categories = new Set(config.categories), chipNodes = new Map();
      for (const category of categories) for (const name of post.tags[category]) if (eligible(name)) selected.add(`${category}:${name}`);
      const selectionStatus = node('p', 'booru-hint');
      const selectionActions = node('div', 'booru-inline-actions');
      const translationStatus = node('p', 'booru-hint');
      translationStatus.setAttribute('role', 'status');
      const translations = booruTranslations({ api, signal, active: () => dialog.open, onUpdate() {
        for (const chip of chipNodes.values()) {
          const label = chip.querySelector('small');
          label.textContent = translations.read(chip.dataset.tag);
          label.hidden = !label.textContent;
        }
      } });
      const selectedOutput = () => booruSelection(post, selected, config)
        .map(item => ({ ...item, translation: translations.read(item.raw) }));
      const searchSelected = new Set();
      let searchMode = false;
      let appendButton, replaceButton, copyButton, searchAppend, searchReplace, destination, actions, searchActions, selectAll;
      const modeButton = button('选标签搜索', () => { searchMode = !searchMode; refresh(); });
      const searchTerms = () => [...searchSelected].map(key => key.slice(key.indexOf(':') + 1));
      const chosenTags = () => [...(searchMode ? searchSelected : selected)].map(key => {
        const index = key.indexOf(':');
        return { category: key.slice(0, index), tag: key.slice(index + 1) };
      });
      const saveTags = async (event, entries) => {
        const control = event.currentTarget;
        control.disabled = true;
        try {
          const { added } = await api('/api/booru/library/tags', { method: 'POST',
            body: { tags: entries.map(item => ({ ...item, translation: translations.read(item.tag) })) }, signal });
          toast(added ? `已收藏 ${added} 个标签。` : '这些标签已收藏。', 'success');
        } catch (error) { if (dialog.open) toast(error.message, 'error'); }
        finally { control.disabled = false; refresh(); }
      };
      const savePrompt = button('收藏所选标签', event => saveTags(event, chosenTags()));
      const allNames = [...new Set(Object.values(post.tags).flat())];
      const translationControls = node('div', 'booru-inline-actions');
      const remoteTranslate = async event => {
        const terms = event.currentTarget === translateSelected ? chosenTags().map(entry => entry.tag) : allNames;
        translationControls.setAttribute('aria-busy', 'true');
        refresh();
        translationStatus.textContent = '正在补充中文释义…';
        try {
          const result = await translations.lookup(terms, { remote: true });
          translationStatus.textContent = `已有释义 ${result.translated} 个，尚缺 ${result.missing} 个${result.failed ? `（${result.failed} 个失败，可重试）` : ''}。`;
        } catch (error) { if (dialog.open) translationStatus.textContent = error.message; }
        finally { translationControls.removeAttribute('aria-busy'); refresh(); }
      };
      const translateSelected = button('补译所选', remoteTranslate);
      const translateMissing = button('翻译缺失', remoteTranslate);
      const editTranslation = button('编辑所选译文', async () => {
        try { await translations.edit(chosenTags()[0].tag); }
        catch (error) { if (dialog.open) toast(error.message, 'error'); }
      });
      translationControls.append(translateSelected, translateMissing, editTranslation);
      function refresh() {
        for (const [key, chip] of chipNodes) {
          chip.setAttribute('aria-pressed', String((searchMode ? searchSelected : selected).has(key)));
          chip.disabled = searchMode ? matchesBooruRule(chip.dataset.tag, config.blacklist) : !eligible(chip.dataset.tag);
        }
        const total = selectedOutput().length;
        const chosen = chosenTags().length;
        selectionStatus.textContent = searchMode ? `已选 ${searchSelected.size} 个搜索标签。` : `已选择 ${total} 个导入标签。`;
        modeButton.textContent = searchMode ? '返回导入选择' : '选标签搜索';
        modeButton.setAttribute('aria-pressed', String(searchMode));
        if (selectAll) selectAll.hidden = searchMode;
        savePrompt.disabled = !chosen;
        const translating = translationControls.hasAttribute('aria-busy');
        translateSelected.disabled = translating || !chosen;
        translateMissing.disabled = translating;
        editTranslation.disabled = translating || chosen !== 1;
        for (const checkbox of tags.querySelectorAll('.booru-category-label input')) {
          const names = post.tags[checkbox.dataset.category].filter(eligible);
          const count = names.filter(name => selected.has(`${checkbox.dataset.category}:${name}`)).length;
          checkbox.hidden = searchMode;
          checkbox.disabled = !names.length;
          checkbox.checked = count > 0 && count === names.length;
          checkbox.indeterminate = count > 0 && count < names.length;
        }
        if (destination) destination.hidden = searchMode;
        if (actions) actions.hidden = searchMode;
        if (searchActions) searchActions.hidden = !searchMode;
        for (const control of [appendButton, replaceButton, copyButton]) if (control) control.disabled = total === 0;
        for (const control of [searchAppend, searchReplace]) if (control) control.disabled = searchSelected.size === 0;
      }
      selectAll = button('全选启用类别', () => {
        for (const category of categories) for (const name of post.tags[category]) if (eligible(name)) selected.add(`${category}:${name}`);
        refresh();
      });
      selectionActions.append(modeButton, selectAll, button('取消选择', () => { (searchMode ? searchSelected : selected).clear(); refresh(); }), savePrompt);
      tags.append(selectionStatus, selectionActions, translationControls, translationStatus);
      for (const category of BOORU_CATEGORIES) {
        const section = node('section', 'booru-tag-category'), heading = node('label', 'booru-category-label');
        const checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.checked = categories.has(category); checkbox.dataset.category = category;
        heading.append(checkbox, node('strong', '', `${BOORU_LABELS[category]} / ${post.tags[category].length}`));
        checkbox.addEventListener('change', () => {
          checkbox.checked ? categories.add(category) : categories.delete(category);
          for (const name of post.tags[category]) {
            const key = `${category}:${name}`;
            if (checkbox.checked && eligible(name)) selected.add(key); else selected.delete(key);
          }
          refresh();
        });
        const chips = node('div', 'booru-tag-chips');
        for (const name of post.tags[category]) {
          const key = `${category}:${name}`;
          const chip = button('', () => { const set = searchMode ? searchSelected : selected; set.has(key) ? set.delete(key) : set.add(key); refresh(); }, 'booru-tag');
          chip.dataset.category = category; chip.dataset.tag = name;
          const label = node('small');
          label.hidden = true;
          chip.append(node('span', '', name), label);
          chipNodes.set(key, chip); chips.append(chip);
        }
        const header = node('div', 'booru-category-header');
        header.append(heading);
        const entries = post.tags[category].filter(name => !matchesBooruRule(name, config.blacklist)).map(tag => ({ category, tag }));
        if (entries.length) {
          const save = button('收藏本栏', event => saveTags(event, entries));
          save.setAttribute('aria-label', `收藏${BOORU_LABELS[category]}栏`);
          header.append(save);
        }
        section.append(header, chips); tags.append(section);
      }
      const dock = node('footer', 'booru-import-dock');
      destination = node('label'); destination.append(node('span', '', '导入位置'));
      const target = importTarget(); target.id = 'booruImportTarget';
      destination.append(target);
      actions = node('div', 'booru-import-actions');
      appendButton = button('追加到编辑器', () => importTags(selectedOutput(), target, false, dialog), 'booru-primary');
      replaceButton = button('替换此分区', () => importTags(selectedOutput(), target, true, dialog));
      copyButton = button('复制', async () => {
        try { await navigator.clipboard.writeText(selectedOutput().map(x => x.text).join(', ')); toast('已复制所选标签。', 'success'); }
        catch { toast('复制失败，请检查剪贴板权限。', 'error'); }
      });
      actions.append(copyButton, replaceButton, appendButton);
      searchActions = node('div', 'booru-search-actions');
      searchAppend = button('加入当前搜索', () => useSearch(searchTerms(), false, dialog));
      searchReplace = button('仅用所选搜索', () => useSearch(searchTerms(), true, dialog), 'booru-primary');
      searchActions.append(searchAppend, searchReplace);
      dock.append(destination, actions, searchActions); dialog.append(dock); refresh();
      translations.lookup(allNames).catch(() => {});
    } catch (error) {
      if (!signal.aborted && dialog.open) {
        message.textContent = error.message;
        tags.append(button('重试', () => { dialog.close('retry'); openDetail(id, fromLibrary, onReturn); }));
      }
    }
  }
  async function settings() {
    const dialog = dialogShell('画廊设置', 'booru-settings');
    const body = node('form', 'booru-settings-body'); dialog.append(body);
    const status = node('p', 'booru-hint', '正在读取设置…'); body.append(status); dialog.showModal();
    try {
      const saved = await api('/api/booru/settings');
      if (!dialog.open) return;
      body.innerHTML = `
        <section><h2>账号</h2><p class="booru-hint" id="booruAuthState"></p>
          <label>用户名<input name="username" autocomplete="off" maxlength="120" placeholder="仅更换账号时填写"></label>
          <label>API Key<input name="apiKey" type="password" autocomplete="new-password" maxlength="256" placeholder="留空保留已保存的账号"></label>
          <label class="booru-check"><input name="clearCredentials" type="checkbox">清除已保存的账号</label>
          <a class="booru-link" href="https://danbooru.donmai.us/profile" target="_blank" rel="noopener noreferrer">前往 Danbooru 账号页面</a>
          <button id="booruTestConnection" type="button">测试已保存的连接</button>
        </section>
        <section><h2>内容与提示词</h2>
          <label>内容黑名单<textarea name="blacklist" rows="3" placeholder="每行一个标签；支持 * 通配符"></textarea></label><p class="booru-hint">隐藏匹配图片，并从标签输出中排除。</p>
          <label>仅过滤输出标签<textarea name="outputFilter" rows="3" placeholder="每行一个标签；不隐藏图片"></textarea></label>
          <fieldset id="booruDefaultCategories"><legend>默认选中的标签类别</legend></fieldset>
          <label class="booru-check"><input name="spaces" type="checkbox">导入时把下划线转为空格</label>
          <label class="booru-check"><input name="escapeParentheses" type="checkbox">复制／导入时转义圆括号</label>
        </section>
        <section><h2>网络与缓存</h2>
          <label>请求超时（秒）<input name="timeout" type="number" min="5" max="120" required></label>
          <label>图片缓存上限（MB）<input name="cacheMiB" type="number" min="0" max="128" required></label>
          <p class="booru-hint" id="booruCacheState"></p><button type="button" id="booruClearCache">清空画廊缓存</button>
          <p class="booru-hint">缓存只在本次运行期间保留，关闭应用后释放。不会删除本机生成图片。保存原图沿用应用下载位置。</p>
        </section>
        <p class="booru-hint" id="booruSettingsStatus" role="status"></p>
        <button class="booru-primary" type="submit">保存设置</button>`;
      const field = name => body.elements.namedItem(name);
      const setStatus = text => body.querySelector('#booruSettingsStatus').textContent = text;
      const cacheStatus = value => body.querySelector('#booruCacheState').textContent = `已缓存 ${(value.cacheBytes / 1024 ** 2).toFixed(1)} MB / ${value.cacheCount} 个文件`;
      body.querySelector('#booruAuthState').textContent = saved.configured ? '已配置账号；凭据加密保存在本机，不包含在方案备份中。' : '当前为匿名访问；可以先浏览，需要时再填写账号。';
      for (const key of ['timeout', 'cacheMiB']) field(key).value = saved[key];
      for (const key of ['blacklist', 'outputFilter']) field(key).value = saved[key].join('\n');
      for (const key of ['spaces', 'escapeParentheses']) field(key).checked = saved[key];
      for (const category of BOORU_CATEGORIES) {
        const label = node('label', 'booru-check'), input = node('input'); input.type = 'checkbox'; input.name = `category-${category}`; input.checked = saved.categories.includes(category);
        label.append(input, document.createTextNode(BOORU_LABELS[category])); body.querySelector('fieldset').append(label);
      }
      cacheStatus(saved);
      body.querySelector('#booruTestConnection').onclick = async event => {
        const control = event.currentTarget; control.disabled = true; setStatus('正在测试已保存的连接…');
        try { const result = await api('/api/booru/test', { method: 'POST' }); setStatus(result.authenticated ? '账号连接成功。' : '匿名连接成功。'); }
        catch (error) { setStatus(error.message); } finally { control.disabled = false; }
      };
      body.querySelector('#booruClearCache').onclick = async event => {
        const control = event.currentTarget; control.disabled = true;
        try {
          request?.abort(); revision++; busy = false; controls();
          observer.disconnect(); releaseImages();
          const result = await api('/api/booru/cache', { method: 'DELETE' });
          cacheStatus(result); loaded = false;
          $('#booruGrid').replaceChildren(); posts = [];
          setStatus('画廊缓存已清空。关闭设置后重新搜索即可加载。');
          setStatusOutside('画廊缓存已清空，请搜索或刷新。');
        } catch (error) { setStatus(error.message); } finally { control.disabled = false; }
      };
      body.addEventListener('submit', async event => {
        event.preventDefault(); const control = body.querySelector('[type="submit"]'); control.disabled = true;
        try {
          const value = Object.fromEntries(['timeout', 'cacheMiB', 'blacklist', 'outputFilter'].map(key => [key, field(key).value]));
          value.categories = BOORU_CATEGORIES.filter(category => field(`category-${category}`).checked);
          for (const key of ['spaces', 'escapeParentheses', 'clearCredentials']) value[key] = field(key).checked;
          if (field('username').value || field('apiKey').value) { value.username = field('username').value; value.apiKey = field('apiKey').value; }
          config = await api('/api/booru/settings', { method: 'PUT', body: value });
          field('apiKey').value = ''; field('username').value = '';
          dialog.close(); detail?.close();
          // Old cards must not survive a newly tightened blacklist.
          observer.disconnect(); releaseImages(); $('#booruGrid').replaceChildren(); posts = [];
          search(1, false, currentQuery()); toast('画廊设置已保存。', 'success');
        } catch (error) { setStatus(error.message); } finally { control.disabled = false; }
      });
      dialog.addEventListener('close', () => { field('apiKey').value = ''; field('username').value = ''; });
    } catch (error) { status.textContent = error.message; }
  }
  const setStatusOutside = setStatus;
  function show() {
    shown = true;
    if (active === 'codex') codex.ensureLoaded();
    else if (!loaded && (!busy || request?.signal.aborted)) {
      const criteria = currentQuery();
      const restore = savedView?.channel === (criteria.period || criteria.sort) &&
        savedView.ratings === criteria.ratings && savedView.q === criteria.q && validPage(savedView.page);
      search(restore ? savedView.page : 1, false, criteria);
    }
  }
  function paintSelection() {
    root.dataset.reference = active;
    library.hidden = active !== 'codex'; mount.hidden = active !== 'booru';
    for (const control of nav.querySelectorAll('button')) {
      const selected = control.dataset.reference === active;
      control.setAttribute('aria-selected', String(selected)); control.tabIndex = selected ? 0 : -1;
    }
  }
  function select(next) {
    if (next === active) return;
    scroll[active] = window.scrollY; active = next;
    write(tabKey, next);
    paintSelection();
    codex.closeDetail(); detail?.close();
    if (active !== 'booru') request?.abort();
    show();
    requestAnimationFrame(() => window.scrollTo({ top: scroll[active], behavior: 'instant' }));
  }
  return {
    isCodex: () => active === 'codex',
    show() {
      if (enabled) paintSelection();
      show();
    },
    scrollPosition: () => scroll[active],
    hide(y = window.scrollY) { if (shown) scroll[active] = y; shown = false; detail?.close(); request?.abort(); },
    bind() {
      if (initialized) return; initialized = true; nav.hidden = !enabled;
      if (!enabled) return;
      paintSelection();
      updateChannel();
      nav.addEventListener('click', event => { const control = event.target.closest('button'); if (control) select(control.dataset.reference); });
      nav.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault(); select(event.key === 'Home' ? 'booru' : event.key === 'End' ? 'codex' : active === 'codex' ? 'booru' : 'codex');
        nav.querySelector('[aria-selected="true"]').focus();
      });
      window.addEventListener('nai-navigation-back', event => {
        if (event.defaultPrevented || !shown || active !== 'codex') return;
        if (codex.back()) event.preventDefault();
      });
      $('#booruQuery').addEventListener('input', rememberSearch);
      $('#booruSearchForm').addEventListener('submit', event => { event.preventDefault(); rememberSearch(); search(1, false, currentQuery()); });
      $('#booruChannel').addEventListener('change', () => { rememberFilters(); updateChannel(); search(1, false, currentQuery()); });
      $('#booruRating').addEventListener('change', () => { rememberFilters(); search(1, false, currentQuery()); });
      $('#booruSettings').addEventListener('click', settings);
      $('#booruLibrary').addEventListener('click', () => {
        const open = view => openBooruLibraryDialog({ view, api, toast, openInspiration, importTarget, importTags, useSearch, dialogShell,
          openPost: id => openDetail(id, true, () => open('posts')) });
        open();
      });
      $('#booruCancel').addEventListener('click', () => request?.abort());
      const jump = next => search(next, false, loaded ? lastSearch : currentQuery());
      $('#booruJumpForm').addEventListener('submit', event => {
        event.preventDefault();
        const next = $('#booruJumpPage').valueAsNumber;
        if (validPage(next)) void jump(next);
      });
      $('#booruBackFive').addEventListener('click', () => jump(Math.max(1, page - 5)));
      $('#booruForwardFive').addEventListener('click', () => jump(Math.min(BOORU_MAX_PAGE, page + 5)));
      $('#booruPrevious').addEventListener('click', () => jump(page - 1));
      $('#booruNext').addEventListener('click', () => jump(page + 1));
      $('#booruMore').addEventListener('click', () => pageFailed ? search(retryPage, retryAppend, retryCriteria) : search(page + 1, posts.length < 160));
      controls();
    }
  };
}
