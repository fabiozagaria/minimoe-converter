import test from 'node:test';
import assert from 'node:assert/strict';
import { createMask } from '../src/cutout/mask.js';
import { guidedFilter, sharpenMask, decontaminate } from '../src/cutout/refine.js';

const rgba = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
};
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

// 64x64: quadrato rosso 32x32 (x,y da 16 a 47) su sfondo blu.
const squareImage = () => rgba(64, 64, (x, y) => (x >= 16 && x < 48 && y >= 16 && y < 48 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
const squareMask = (shiftX = 0) => {
  const m = createMask(64, 64);
  for (let y = 16; y < 48; y++) for (let x = 16 + shiftX; x < 48 + shiftX; x++) if (x < 64) m.data[y * 64 + x] = 255;
  return m;
};
const firstAbove = (m, y, level = 128) => {
  for (let x = 0; x < m.width; x++) if (m.data[y * m.width + x] >= level) return x;
  return -1;
};

test('sharpenMask: 0 below the low threshold, 255 above the high one, monotonic', () => {
  const g = createMask(256, 1);
  for (let i = 0; i < 256; i++) g.data[i] = i;
  const s = sharpenMask(g, 0.25, 0.75);
  assert.ok([0, 30, 63].every((i) => s.data[i] === 0));
  assert.ok([192, 220, 255].every((i) => s.data[i] === 255));
  for (let i = 1; i < 256; i++) assert.ok(s.data[i] >= s.data[i - 1], `not monotonic at ${i}`);
});

test('guidedFilter snaps a mask shifted by 2 px back to the true edge (within 1 px)', () => {
  const out = guidedFilter(squareImage(), squareMask(2), 4, 1e-4);
  const edge = firstAbove(out, 32);
  assert.ok(edge >= 15 && edge <= 17, `edge at ${edge}, expected 16 ± 1`);
});

test('guidedFilter keeps a correct mask where it is', () => {
  const out = guidedFilter(squareImage(), squareMask(0), 4, 1e-4);
  assert.ok(out.data[32 * 64 + 32] >= 250);
  assert.ok(out.data[32 * 64 + 5] <= 5);
});

test('decontaminate removes the blue fringe on a half-transparent edge pixel and keeps the interior', () => {
  // x < 31 rosso puro (soggetto), x = 31 bordo (rosso mescolato a blu, alpha 128), x > 31 blu (sfondo).
  const img = rgba(64, 8, (x) => (x < 31 ? [255, 0, 0, 255] : x === 31 ? [200, 0, 55, 255] : [0, 0, 255, 255]));
  const m = createMask(64, 8);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 31; x++) m.data[y * 64 + x] = 255;
    m.data[y * 64 + 31] = 128;
  }
  const out = decontaminate(img, m, 8);
  const edge = px(out, 31, 4);
  assert.ok(edge[0] >= 235 && edge[2] <= 20, `edge pixel ${edge}`);
  assert.equal(edge[3], 128);
  assert.deepEqual(px(out, 5, 4), [255, 0, 0, 255]);
});
