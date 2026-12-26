import test from 'node:test';
import assert from 'node:assert/strict';
import { tagMotion, crossedPoint } from '../public/tag-gesture.js';

test('direction lock ignores jitter and yields vertical or ambiguous motion to scrolling', () => {
  assert.equal(tagMotion(6, 6, {}), 'pending');
  assert.equal(tagMotion(12, -12, { multi: true }), 'scroll');
  assert.equal(tagMotion(-3, 13, { selected: true }), 'scroll');
  assert.equal(tagMotion(0, -30, {}), 'scroll');
  assert.equal(tagMotion(19, 1, { handle: true }), 'scroll');
  assert.equal(tagMotion(19, 1, { quickDelete: true }), 'scroll');
});

test('horizontal intent only adjusts an already selected tag outside batch mode', () => {
  for (const dx of [-36, 36]) {
    assert.equal(tagMotion(dx, -5, {}), 'sweep');
    assert.equal(tagMotion(dx, 2, { selected: true }), 'weight');
    assert.equal(tagMotion(dx, 0, { selected: true, multi: true }), 'sweep');
    assert.equal(tagMotion(dx, 0, { multi: true }), 'sweep');
  }
});

test('both directions cover skipped tags, ignoring gaps and adjacent rows', () => {
  const rect = { left: 55, right: 85, top: 20, bottom: 68 };
  const a = { x: 10, y: 48 }, b = { x: 160, y: 48 };
  for (const [start, end] of [[a, b], [b, a]]) {
    const hit = crossedPoint(start, end, rect);
    assert.ok(hit.x > 55 && hit.x < 85 && hit.y === 48);
    assert.equal(crossedPoint(start, end, { ...rect, top: 72, bottom: 95 }), null);
  }
  assert.equal(crossedPoint(a, { x: 49, y: 57 }, rect), null);
  assert.ok(crossedPoint(a, { x: 110, y: 12 }, rect));
  assert.equal(crossedPoint(a, { x: 90, y: -40 }, rect), null);
});
