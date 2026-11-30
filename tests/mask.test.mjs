import test from 'node:test';
import assert from 'node:assert/strict';
import { createMask, resizeMask, coverage, paintStroke, createHistory } from '../src/cutout/mask.js';

const at = (m, x, y) => m.data[y * m.width + x];
const one = (v) => createMask(1, 1, v);

test('resizeMask 2x2 to 4x4 keeps 0 and 255 at the four corners', () => {
  const m = createMask(2, 2);
  m.data.set([0, 255, 255, 0]);
  const r = resizeMask(m, 4, 4);
  assert.deepEqual([r.width, r.height], [4, 4]);
  assert.deepEqual([at(r, 0, 0), at(r, 3, 0), at(r, 0, 3), at(r, 3, 3)], [0, 255, 255, 0]);
});

test('coverage is the fraction of pixels >= 128', () => {
  assert.equal(coverage(createMask(10, 10, 255)), 1);
  assert.equal(coverage(createMask(10, 10, 0)), 0);
  const m = createMask(2, 1);
  m.data.set([200, 100]);
  assert.equal(coverage(m), 0.5);
});

test('erase stroke clears the centre and leaves far pixels alone', () => {
  const m = createMask(40, 40, 255);
  paintStroke(m, { x: 20, y: 20, radius: 3, softness: 0, mode: 'erase' });
  assert.equal(at(m, 20, 20), 0);
  assert.equal(at(m, 30, 20), 255);
});

test('restore stroke paints the subject back', () => {
  const m = createMask(40, 40, 0);
  paintStroke(m, { x: 20, y: 20, radius: 3, softness: 0, mode: 'restore' });
  assert.equal(at(m, 20, 20), 255);
  assert.equal(at(m, 30, 20), 0);
});

test('softness 1 gives intermediate values at the rim of the stroke', () => {
  const m = createMask(40, 40, 255);
  paintStroke(m, { x: 20, y: 20, radius: 10, softness: 1, mode: 'erase' });
  const rim = at(m, 28, 20);
  assert.ok(rim > 0 && rim < 255, String(rim));
  assert.equal(at(m, 20, 20), 0);
});

test('history: undo returns the previous mask and redo the newer one', () => {
  const h = createHistory(one(10));
  assert.equal(h.canUndo(), false);
  h.push(one(20));
  assert.equal(h.canUndo(), true);
  assert.equal(h.undo().data[0], 10);
  assert.equal(h.canRedo(), true);
  assert.equal(h.redo().data[0], 20);
  assert.equal(h.current().data[0], 20);
});

test('history with limit 2 forgets the oldest state', () => {
  const h = createHistory(one(0), 2);
  h.push(one(1));
  h.push(one(2));
  h.push(one(3));
  assert.equal(h.undo().data[0], 2);
  assert.equal(h.undo().data[0], 1);
  assert.equal(h.undo(), null);
});

test('history stores copies: editing a pushed mask later does not change the past', () => {
  const m = one(5);
  const h = createHistory(m);
  m.data[0] = 99;
  h.push(m);
  m.data[0] = 7;
  assert.equal(h.undo().data[0], 5);
  assert.equal(h.redo().data[0], 99);
});
