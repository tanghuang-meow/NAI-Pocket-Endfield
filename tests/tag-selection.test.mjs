import test from 'node:test';
import assert from 'node:assert/strict';
import { createTagSelection, tagRefKey } from '../public/tag-selection.js';

const a = { scope: 'global', groupKey: 'style', id: 'a' };
const b = { scope: 'uc', id: 'b' };
const c = { scope: 'character', characterId: 'one', kind: 'prompt', id: 'c' };
const d = { ...c, kind: 'uc', id: 'd' };

test('single, modified and batch selection keep separate scopes without touching prompts', () => {
  const state = createTagSelection();
  state.toggle(a);
  state.toggle(b);
  assert.equal(state.has(a), false);
  state.toggle(c, true);
  state.setMulti(true);
  state.toggle(d);
  state.setSelected([a, a], true);
  assert.deepEqual(state.keys(), [b, c, d, a].map(tagRefKey));
  state.setSelected([c, d, d], false);
  assert.deepEqual(state.keys(), [b, a].map(tagRefKey));
  state.clear();
  assert.equal(state.multi, true);
  state.toggle(c);
  state.setMulti(false);
  assert.equal(state.size, 0);
  assert.equal(state.multi, false);
});

test('selection follows moved tags and drops removed ones during reconciliation', () => {
  const state = createTagSelection();
  const moved = { ...c, id: 'a' };
  state.setSelected([a, b], true);
  const entries = state.entries(ref => ref === moved ? { tag: { id: ref.id } } : null,
    id => id === 'a' ? moved : null);
  assert.deepEqual(entries, [{ ref: moved, tag: { id: 'a' } }]);
  assert.deepEqual(state.keys(), [tagRefKey(moved)]);
});
