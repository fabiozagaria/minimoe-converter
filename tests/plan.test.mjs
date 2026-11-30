import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTarget, checkLimits, uniqueOutputName } from '../src/plan.js';

test('computeTarget scales by factor', () => {
  assert.deepEqual(computeTarget(1000, 500, { type: 'factor', value: 2 }), { width: 2000, height: 1000 });
});

test('computeTarget by width keeps proportions and allows reduction', () => {
  assert.deepEqual(computeTarget(1000, 500, { type: 'width', value: 300 }), { width: 300, height: 150 });
});

test('computeTarget never returns less than 1 px', () => {
  assert.deepEqual(computeTarget(1, 1, { type: 'factor', value: 4 }), { width: 4, height: 4 });
  assert.deepEqual(computeTarget(1000, 1, { type: 'width', value: 10 }), { width: 10, height: 1 });
});

test('checkLimits accepts sizes within 16000 px per side and 200 MP', () => {
  assert.deepEqual(checkLimits(16000, 12000), { ok: true });
});

test('checkLimits rejects a side over 16000 px and suggests a factor that fits', () => {
  const r = checkLimits(32000, 10);
  assert.equal(r.ok, false);
  assert.equal(r.maxFactor, 0.5);
  assert.match(r.reason, /16000/);
});

test('checkLimits rejects more than 200 megapixels', () => {
  const r = checkLimits(15000, 15000);
  assert.equal(r.ok, false);
  assert.equal(r.maxFactor, 0.94);
  assert.match(r.reason, /200/);
});

test('uniqueOutputName builds nome-hd.png and numbers duplicates', () => {
  const used = new Set();
  assert.equal(uniqueOutputName('foto.JPG', used), 'foto-hd.png');
  assert.equal(uniqueOutputName('foto.jpg', used), 'foto-hd-2.png');
  assert.equal(uniqueOutputName('foto.webp', used), 'foto-hd-3.png');
});

test('uniqueOutputName treats names case-insensitively and handles no extension', () => {
  const used = new Set();
  assert.equal(uniqueOutputName('Foto.jpg', used), 'Foto-hd.png');
  assert.equal(uniqueOutputName('foto', used), 'foto-hd-2.png');
});

test('checkLimits gives the largest allowed width, never 0, even for absurd sizes', () => {
  assert.equal(checkLimits(20000, 10).maxWidth, 16000);
  assert.equal(checkLimits(2_000_000, 1).maxWidth, 16000);
});
