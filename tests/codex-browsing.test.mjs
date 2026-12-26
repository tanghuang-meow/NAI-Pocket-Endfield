import assert from 'node:assert/strict';
import test from 'node:test';
import { codexEntryKey, randomCodexPosition } from '../public/codex-core.js';
import { createCodexService } from '../service/codex.js';

test('a Codex favorite resolves the exact entry, including in a pack without entry IDs', async () => {
  const book = { id: 'fixture', title: 'Example codex', version: '1' };
  const entries = [
    { title: 'Example', path: ['Outdoors'], tags: 'forest', image: 'forest-a.png' },
    { title: 'Example', path: ['Outdoors'], tags: 'forest', image: 'forest-b.png' },
    { id: 'stable-id', title: 'Example', path: ['Indoors'], tags: 'book' }
  ];
  const files = new Map();
  const codex = createCodexService({
    cache: {
      read: async name => files.get(name),
      write: async (name, data) => files.set(name, data),
      replace: async (prefix, name, data) => files.set(name, data)
    },
    http: {
      fetch: async url => Response.json({
        '/data/codexes.json': [book],
        '/data/media.json': {},
        '/data/fixture.json': { entries }
      }[new URL(url).pathname])
    }
  });
  const { entries: selected } = await codex.queryCodex(book.id, { path: 'Outdoors', q: 'forest' });
  const key = codexEntryKey(selected[1]);
  assert.notEqual(key, codexEntryKey(selected[0]), 'images can distinguish entries with otherwise identical content');
  codex.__test.reset();
  const favorite = await codex.queryCodex(book.id, { entry: key, q: 'book', path: 'Indoors' });
  assert.deepEqual(favorite.entry, selected[1], 'cached entry lookup is independent of the current filters');
  assert.equal(favorite.meta.id, book.id);
  assert.equal((await codex.queryCodex(book.id, { entry: 'id:stable-id' })).entry.prompt, 'book');
  await assert.rejects(codex.queryCodex(book.id, { entry: 'id:removed' }), { status: 404 });
  await assert.rejects(codex.queryCodex(book.id, { entry: 'invalid' }), { status: 400 });
});

test('random Codex picks can reach every match except the previous entry', () => {
  assert.equal(randomCodexPosition(0), -1);
  assert.equal(randomCodexPosition(1, 0), 0);
  const draws = [0.125, 0.375, 0.625, 0.875];
  assert.deepEqual(draws.map(value => randomCodexPosition(5, 2, () => value)), [0, 1, 3, 4]);
});
