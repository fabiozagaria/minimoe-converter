import test from 'node:test';
import assert from 'node:assert/strict';
import { zipTooBig } from '../src/zip.js';

test('zipTooBig flags batches over 1.5 GB and accepts smaller ones', () => {
  assert.equal(zipTooBig([{ blob: { size: 1e9 } }, { blob: { size: 6e8 } }]), true);
  assert.equal(zipTooBig([{ blob: { size: 1e9 } }, { blob: { size: 4e8 } }]), false);
  assert.equal(zipTooBig([]), false);
});
