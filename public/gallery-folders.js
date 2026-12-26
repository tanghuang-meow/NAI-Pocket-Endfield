import { confirmAction, promptText } from './confirm-sheet.js';

const KEY = 'nai-pocket-gallery-folder';
const element = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const button = (label, action, className = 'ghost') => {
  const node = element('button', label, className); node.type = 'button'; node.onclick = action; return node;
};

function modal(title) {
  const dialog = element('dialog', '', 'workspace-choice-dialog gallery-folder-dialog');
  const header = element('div', '', 'gallery-folder-dialog-header');
  header.append(element('h2', title), button('关闭', () => dialog.close()));
  const body = element('div', '', 'gallery-folder-dialog-body');
  dialog.append(header, body);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog); dialog.showModal();
  return { dialog, body };
}

export function createGalleryFoldersUI({ api, toast, onChanged }) {
  const select = document.querySelector('#galleryFolderSelect');
  const manage = document.querySelector('#galleryFolderManage');
  let folders = [], selected = 'all', ready = false;
  try { selected = localStorage.getItem(KEY) || 'all'; } catch {}
  const valid = id => id === 'all' || id === 'unclassified' || folders.some(folder => folder.id === id);
  const paint = () => {
    select.replaceChildren(...[['all', '全部'], ...folders.map(item => [item.id, item.name]), ['unclassified', '未分类']].map(([id, name]) => Object.assign(element('option', name), { value: id })));
    if (!valid(selected)) selected = 'all';
    select.value = selected;
    try { localStorage.setItem(KEY, selected); } catch {}
  };
  async function load() { folders = (await api('/api/gallery/folders')).folders; ready = true; paint(); }
  const change = async () => { await onChanged(); };
  const report = error => toast(error.message, 'error');
  select.onchange = () => { selected = select.value; paint(); change().catch(report); };
  manage.onclick = async () => {
    try { await load(); } catch (error) { report(error); return; }
    const { body } = modal('管理文件夹');
    const render = () => {
      body.replaceChildren(element('p', '删除文件夹只解除分类，图片仍在图库。', 'hint'));
      for (const folder of folders) {
        const row = element('div', '', 'gallery-folder-row');
        const rename = button('改名', async () => {
          const name = await promptText('文件夹名称', folder.name, { maxLength: 32, confirmLabel: '保存' });
          if (name === null) return;
          try { await api(`/api/gallery/folders/${folder.id}`, { method: 'PATCH', body: { name } }); await load(); render(); await change(); } catch (error) { report(error); }
        });
        const remove = button('删除', async () => {
          if (!await confirmAction(`删除「${folder.name}」？图片仍会保留在其余分类，没有分类的图片进入未分类。`, { confirmLabel: '删除文件夹', danger: true })) return;
          try { await api(`/api/gallery/folders/${folder.id}`, { method: 'DELETE' }); await load(); render(); await change(); } catch (error) { report(error); }
        }, 'ghost danger');
        row.append(element('strong', folder.name), rename, remove); body.append(row);
      }
      body.append(button('＋ 新建文件夹', async () => {
        const name = await promptText('新建文件夹', '', { maxLength: 32, confirmLabel: '创建' });
        if (name === null) return;
        try { await api('/api/gallery/folders', { method: 'POST', body: { name } }); await load(); render(); } catch (error) { report(error); }
      }, 'primary'));
    };
    render();
  };
  async function assign(ids, existing = []) {
    if (!ids.length) return;
    await load();
    const { dialog, body } = modal(`整理 ${ids.length} 张图片`);
    body.append(element('p', '可以勾选多个文件夹。添加保留原分类；移动替换原分类。', 'hint'));
    const boxes = new Map();
    for (const folder of folders) {
      const row = element('label', '', 'gallery-folder-check');
      const box = Object.assign(element('input'), { type: 'checkbox', checked: ids.length === 1 && existing.includes(folder.id), value: folder.id });
      boxes.set(folder.id, box); row.append(box, element('span', folder.name)); body.append(row);
    }
    if (!folders.length) body.append(element('p', '尚未创建子文件夹。可返回图库管理文件夹。', 'hint'));
    const actions = element('div', '', 'gallery-folder-actions');
    let busy = false;
    const apply = async (mode, clear = false) => {
      if (busy) return;
      const folderIds = clear ? [] : [...boxes].filter(([, box]) => box.checked).map(([id]) => id);
      if (!folderIds.length && !clear) return toast('请先选择目标文件夹。', 'error');
      busy = true; actions.querySelectorAll('button').forEach(x => x.disabled = true);
      let count = 0;
      try {
        for (let i = 0; i < ids.length; i += 200) {
          count += (await api('/api/gallery/folders/assign', { method: 'POST', body: { ids: ids.slice(i, i + 200), folderIds, mode } })).count;
        }
        dialog.close(); await change(); toast(`已整理 ${count} 张图片。`, 'success');
      } catch (error) { if (count) { dialog.close(); await change(); } report(error); }
      finally { busy = false; actions.querySelectorAll('button').forEach(x => x.disabled = false); }
    };
    actions.append(button('添加到所选', () => apply('add')), button('移动到所选', () => apply('move'), 'primary'), button('移至未分类', () => apply('move', true)));
    body.append(actions);
  }
  return {
    load, assign,
    isReady: () => ready,
    current: () => ready && valid(selected) ? selected : 'all',
    destination: () => ready && folders.some(f => f.id === selected) ? selected : null,
    names: ids => (ids || []).map(id => folders.find(f => f.id === id)?.name).filter(Boolean),
    setDisabled: value => { select.disabled = manage.disabled = value; }
  };
}
