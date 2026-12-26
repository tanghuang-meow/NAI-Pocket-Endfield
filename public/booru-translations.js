import { booruKey } from './booru-core.js';
import { promptText } from './confirm-sheet.js';

export function booruTranslations({ api, signal, active, onUpdate }) {
  const meanings = new Map();
  const read = tag => meanings.get(booruKey(tag)) || '';
  const source = tag => tag.replace(/_/g, ' ');
  async function lookup(tags, { remote = false } = {}) {
    const names = [...new Set(tags.map(source))];
    const pending = remote ? names.filter(tag => !read(tag)) : names;
    let failed = 0;
    const size = remote ? 30 : 100;
    for (let i = 0; i < pending.length && active(); i += size) {
      const batch = await api('/api/translations/batch', { method: 'POST', signal,
        body: { items: pending.slice(i, i + size), source: 'en', target: 'zh-CN', remote } });
      if (!active()) break;
      for (const item of batch) {
        const key = booruKey(item.sourceText);
        if (item.text && booruKey(item.text) !== key) meanings.set(key, item.text);
        else if (item.status === 'error') failed++;
      }
      onUpdate();
    }
    return { translated: names.filter(tag => read(tag)).length, missing: names.filter(tag => !read(tag)).length, failed };
  }
  async function edit(tag) {
    const translatedText = await promptText(`「${tag}」的中文释义`, read(tag), { maxLength: 500, confirmLabel: '保存译文' });
    if (!active() || !translatedText?.trim()) return;
    const result = await api('/api/translations/manual', { method: 'POST', signal,
      body: { sourceText: source(tag), translatedText, source: 'en', target: 'zh-CN' } });
    if (!active()) return;
    meanings.set(booruKey(tag), result.text);
    onUpdate();
  }
  return { read, lookup, edit };
}
