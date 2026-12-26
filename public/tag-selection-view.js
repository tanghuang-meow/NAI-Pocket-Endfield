// DOM adapter for the editor. The controller owns prompt edits and selection actions.
export function chipRef(node) {
  const { tagId: id, ucChip, characterId, characterKind: kind, group: groupKey } = node.dataset;
  if (ucChip) return { scope: 'uc', id };
  return characterId ? { scope: 'character', characterId, kind, id } : { scope: 'global', groupKey, id };
}

export function paintChipSelection(node, selected) {
  node.classList.toggle('selected', selected);
  node.querySelector('.tag-copy')?.setAttribute('aria-pressed', String(selected));
}

export function visibleTagRefs() {
  return [...document.querySelectorAll('#editorTab .tag-chip[data-tag-id]')]
    .filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')
    .map(chipRef);
}

export function chipNode(ref) {
  if (!ref) return null;
  const id = CSS.escape(ref.id);
  if (ref.scope === 'uc') return document.querySelector(`.tag-chip[data-uc-chip][data-tag-id="${id}"]`);
  return ref.scope === 'character'
    ? document.querySelector(`.tag-chip[data-tag-id="${id}"][data-character-id="${CSS.escape(ref.characterId)}"][data-character-kind="${CSS.escape(ref.kind)}"]`)
    : document.querySelector(`.tag-chip[data-tag-id="${id}"][data-group="${CSS.escape(ref.groupKey)}"]`);
}

export function paintSelection(entries) {
  document.querySelectorAll('#editorTab .tag-chip.selected').forEach(node => paintChipSelection(node, false));
  for (const { ref } of entries) {
    const node = chipNode(ref);
    if (node) paintChipSelection(node, true);
  }
}

function renderTagBatchActions({ entries, multi, moveOptions, canCollect }) {
  const host = document.getElementById('tagBatchActions');
  const button = document.getElementById('tagMultiSelectButton');
  document.body.classList.toggle('tag-multi-select', multi);
  if (button) {
    button.setAttribute('aria-pressed', String(multi));
    button.textContent = multi ? '完成' : '多选';
  }
  if (!host) return;
  host.hidden = !multi;
  if (!multi) { host.replaceChildren(); return; }
  host.innerHTML = `
    <div class="tag-batch-summary">
      <strong aria-live="polite">已选 ${entries.length} 个 Tag</strong>
      <button type="button" data-tag-batch="all" title="选择当前展开区域内可见的 Tag">全选可见</button>
      <button type="button" data-tag-batch="clear" ${entries.length ? '' : 'disabled'}>清空选择</button>
    </div>
    <div class="tag-batch-tools">
      <label class="tag-batch-move"><span>移动到</span><select data-tag-batch="move" aria-label="批量移动到" ${entries.length ? '' : 'disabled'}><option value="">选择目标区域…</option>${moveOptions}</select></label>
      <button type="button" data-tag-batch="delete" ${entries.length ? '' : 'disabled'}>删除所选</button>
      ${canCollect ? `<button type="button" data-tag-batch="inspiration" ${entries.length?'':'disabled'}>收藏所选</button>` : ''}
    </div>
    ${entries.length ? '' : '<p>左右滑过多个标签可连续选取。从已选标签起滑可连续取消。</p>'}`;
}

function tagMoveOptions(groups, characters, escapeHtml) {
  const options = groups.map(([key, label]) => `<option value="g|${escapeHtml(key)}">全局 · ${escapeHtml(label)}</option>`);
  options.push('<option value="u">全局 · 负面（UC）</option>');
  characters.forEach((character, index) => {
    const name = `角色 ${index + 1}${character.name ? ` · ${escapeHtml(character.name)}` : ''}`;
    options.push(`<option value="c|${escapeHtml(character.id)}|prompt">${name} · Prompt</option>`, `<option value="c|${escapeHtml(character.id)}|uc">${name} · UC</option>`);
  });
  return options.join('');
}

const dockIcon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const DOCK_ICONS = Object.freeze({
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  delete: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5',
  disable: 'M3 3l18 18M10.6 6.1A9.5 9.5 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-3 3.5M6.5 7.5C4.3 9 3 12 3 12s4 6 9 6a8 8 0 0 0 3.5-.8',
  enable: 'M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
  move: 'M4 7h6l2 2h8v9H4zM11 13.5h6M14.5 11l2.5 2.5-2.5 2.5',
  copy: 'M8 8h11v11H8zM5 15V5h10',
  multi: 'M7 4h13v13M4 7h13v13H4zM8 13.5l2 2 4-4',
  reset: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4',
  retranslate: 'M4 5h8M8 3v2M5.5 9c1 2.5 3 4.5 6 5.5M10.5 5c-.8 4-3 7-6.5 9M13 21l4-9 4 9M14.3 18h5.4'
});

function tagChipWeightClass(value) {
  if (value < 0) return 'negative-weight';
  if (value > 1) return 'weight-up';
  if (value < 1) return 'weight-down';
  return '';
}

export function createTagSelectionView({
  dock, escapeHtml, artistJumpLinkHtml, hasLegacyBrackets, bindHoldRepeat,
  stepSelectedTagWeights, finiteTagWeight, formatTagWeight
}) {
  function chip({ ref, tag, selected, artist, unverified, translation, showTranslation }) {
    const card = document.createElement('div');
    const weight = finiteTagWeight(tag.weight);
    card.className = ['tag-card', 'tag-chip', ref.scope === 'character' ? 'character-tag-card' : '', tag.enabled === false ? 'disabled' : '',
      tagChipWeightClass(weight), selected ? 'selected' : '', artist ? 'is-artist' : '', unverified ? 'is-unverified-artist' : ''].filter(Boolean).join(' ');
    card.dataset.tagId = tag.id;
    if (ref.scope === 'character') { card.dataset.characterId = ref.characterId; card.dataset.characterKind = ref.kind; }
    else if (ref.scope === 'uc') card.dataset.ucChip = '1';
    else card.dataset.group = ref.groupKey;
    const artistTarget = ref.scope === 'character' ? { scope: 'character', characterId: ref.characterId, kind: ref.kind, tagId: tag.id }
      : ref.scope === 'global' ? { scope: 'global', groupKey: ref.groupKey, tagId: tag.id } : null;
    card.innerHTML = `
      ${artist ? artistJumpLinkHtml(tag.text, 'chip-artist-jump', artistTarget) : ''}
      <button type="button" class="tag-copy" data-action="select" aria-pressed="${selected}" title="横滑选取多个标签。单选后横滑调权重，长按拖动">
        <span class="chip-line"><strong>${escapeHtml(tag.text)}</strong>${weight !== 1 ? `<em class="chip-weight">×${escapeHtml(formatTagWeight(weight))}</em>` : ''}${hasLegacyBrackets(tag) ? `<em class="bracket-mark" title="保留原始括号写法 ${escapeHtml(tag.raw)}；改权重后转为数字格式">${tag.raw.startsWith('[') ? '[ ]' : '{ }'}</em>` : ''}${tag.bundle ? '<em class="bundle-mark">整块</em>' : ''}</span>
        <small class="tag-translation ${translation ? '' : 'missing'}">${escapeHtml(translation || '暂无释义')}</small>
      </button>
      <span class="drag-handle" title="拖动到其他分组或角色" aria-hidden="true">⋮⋮</span>`;
    card.classList.toggle('translations-hidden', !showTranslation);
    // Weight bar: length ∝ |weight| — ×0 none, ×1 half, ×2 and above full;
    // negative weights grow in red. Set through the CSSOM (CSP-safe).
    card.style.setProperty('--wspan', String(Math.min(1, Math.abs(weight) / 2)));
    card.dataset.searchText = `${tag.text} ${translation}`;
    return card;
  }

  function paintChipWeight(card, weight) {
    card.classList.remove('weight-up', 'weight-down', 'negative-weight');
    const cls = tagChipWeightClass(weight);
    if (cls) card.classList.add(cls);
    card.style.setProperty('--wspan', String(Math.min(1, Math.abs(weight) / 2)));
    card.querySelector('.bracket-mark')?.remove();
    let badge = card.querySelector('.chip-weight');
    if (weight === 1) { badge?.remove(); return; }
    if (!badge) {
      badge = document.createElement('em');
      badge.className = 'chip-weight';
      card.querySelector('.chip-line strong')?.after(badge);
    }
    badge.textContent = `×${formatTagWeight(weight)}`;
  }

  let tagDockMoreOpen = false;
  let tagDockHome = null;

  function render({ entries, multi, groups, characters, canCollect }) {
    const moveOptions = multi || entries.length ? tagMoveOptions(groups, characters, escapeHtml) : '';
    renderTagBatchActions({ entries, multi, moveOptions, canCollect });
    if (!dock) return;
    document.body.classList.toggle('tag-selection-active', entries.length > 0);
    dock.classList.toggle('hidden', !entries.length || multi);
    paintChipQuickActions(entries, multi);
    // With nothing selected the strip goes back to its home, so a list re-render
    // never leaves it detached from the page.
    tagDockHome ??= { parent: dock.parentElement, next: dock.nextSibling };
    if (!entries.length || multi) {
      dock.replaceChildren();
      tagDockMoreOpen = false;
      if (tagDockHome.parent && dock.parentElement !== tagDockHome.parent) {
        tagDockHome.parent.insertBefore(dock, tagDockHome.next?.parentElement === tagDockHome.parent ? tagDockHome.next : null);
      }
      return;
    }
    const single = entries.length === 1 ? entries[0] : null;
    const allDisabled = entries.every(entry => entry.tag.enabled === false);
    const hasUc = entries.some(entry => entry.ref.scope === 'uc');
    const artistTarget = single ? (single.ref.scope === 'character'
      ? { scope: 'character', characterId: single.ref.characterId, kind: single.ref.kind, tagId: single.tag.id }
      : { scope: 'global', groupKey: single.ref.groupKey, tagId: single.tag.id }) : null;
    const iconButton = (action, icon, label, extra = '') => `<button type="button" class="tag-dock-icon-button" data-dock="${action}" aria-label="${label}" title="${label}" ${extra}>${dockIcon(DOCK_ICONS[icon])}</button>`;
    const tool = (action, icon, label, extra = '') => `<button type="button" class="tag-dock-tool" data-dock="${action}" ${extra}>${dockIcon(DOCK_ICONS[icon])}<small>${label}</small></button>`;
    dock.innerHTML = `
      <div class="tag-dock-bar">
        <span class="tag-dock-count" aria-live="polite">${single ? '' : `已选 ${entries.length}`}</span>
        <div class="tag-dock-stepper">
          <button type="button" data-dock="minus" aria-label="降低权重，长按连续">−</button>
          <button type="button" class="tag-dock-weight" data-dock-weight data-dock="weight-reset" title="点按恢复 ×1"></button>
          <button type="button" data-dock="plus" aria-label="提高权重，长按连续">＋</button>
        </div>
        <span class="tag-dock-spacer"></span>
        <button type="button" class="tag-dock-toggle" data-dock="toggle" aria-pressed="${allDisabled}" ${hasUc ? 'disabled title="全局 UC 以纯文本保存，无法保留停用状态"' : ''}>${dockIcon(DOCK_ICONS[allDisabled ? 'enable' : 'disable'])}<span>${allDisabled ? '启用' : '停用'}</span></button>
        ${single && !hasUc ? iconButton('edit', 'edit', '编辑文本、释义与权重') : ''}
        ${iconButton('delete', 'delete', '删除', 'data-tone="danger"')}
        ${iconButton('more', 'more', '更多', `aria-expanded="${tagDockMoreOpen}"`)}
        ${iconButton('close', 'close', '取消选择')}
      </div>
      <div class="tag-dock-toolbar" ${tagDockMoreOpen ? '' : 'hidden'}>
        <label class="tag-dock-tool tag-dock-move">${dockIcon(DOCK_ICONS.move)}<small>移动</small><select data-dock="move" aria-label="移动到"><option value="">移动到…</option>${moveOptions}</select></label>
        ${tool('copy', 'copy', '复制')}
        ${canCollect ? tool('inspiration','copy','收藏灵感') : ''}
        ${tool('multi', 'multi', '多选', `aria-pressed="${multi}"`)}
        ${single ? artistJumpLinkHtml(single.tag.text, 'tag-dock-tool tag-artist-jump', artistTarget) : ''}
        ${tool('retranslate', 'retranslate', '重新翻译')}
        ${tool('reset-weight', 'reset', '重置权重')}
        ${entries.some(entry => hasLegacyBrackets(entry.tag)) ? tool('brackets', 'reset', '括号转数字') : ''}
      </div>`;
    updateTagDockValues(entries);
    bindHoldRepeat(dock.querySelector('[data-dock="minus"]'), () => stepSelectedTagWeights(-1));
    bindHoldRepeat(dock.querySelector('[data-dock="plus"]'), () => stepSelectedTagWeights(1));
    positionTagDock(entries.at(-1)?.ref);
  }

  // Place the strip in the Tag list right after the last chip on the selected
  // chip's row, so the row stays whole and the strip opens beneath it. Drop
  // targets count only .tag-card children, so the strip never shifts indexes.
  function positionTagDock(ref) {
    if (!dock || dock.classList.contains('hidden')) return;
    const anchor = chipNode(ref);
    if (!anchor?.parentElement) return;
    let last = anchor;
    for (let next = anchor.nextElementSibling; next; next = next.nextElementSibling) {
      if (next === dock) continue;
      if (!next.classList.contains('tag-card') || next.offsetTop !== anchor.offsetTop) break;
      last = next;
    }
    if (last.nextElementSibling !== dock) last.after(dock);
  }

  // Quick ✎ / × on the single selected chip.
  function paintChipQuickActions(entries, multi) {
    document.querySelectorAll('.chip-quick').forEach(node => node.remove());
    // The inline strip under the chip carries ✎ and delete now.
    if (dock || entries.length !== 1 || multi) return;
    const [{ ref }] = entries;
    const chip = chipNode(ref);
    if (!chip) return;
    const quick = document.createElement('span');
    quick.className = 'chip-quick';
    quick.innerHTML = `${ref.scope === 'uc' ? '' : `<button type="button" data-chip-quick="edit" aria-label="编辑">${dockIcon(DOCK_ICONS.edit)}</button>`}<button type="button" data-chip-quick="delete" aria-label="删除" data-tone="danger">${dockIcon(DOCK_ICONS.close)}</button>`;
    chip.append(quick);
  }

  function updateTagDockValues(entries) {
    const output = dock?.querySelector('[data-dock-weight]');
    if (output) {
      const weights = [...new Set(entries.map(entry => finiteTagWeight(entry.tag.weight)))];
      output.textContent = weights.length === 1 ? `×${formatTagWeight(weights[0])}` : '混合';
    }
    const atOne = entries.every(entry => finiteTagWeight(entry.tag.weight) === 1);
    dock?.querySelectorAll('[data-dock="reset-weight"], [data-dock="weight-reset"]').forEach(button => { button.disabled = atOne; });
  }

  return {
    chip, paintChipWeight, render, position: positionTagDock, updateWeights: updateTagDockValues,
    paintQuickActions: paintChipQuickActions,
    toggleMore() { tagDockMoreOpen = !tagDockMoreOpen; }
  };
}
