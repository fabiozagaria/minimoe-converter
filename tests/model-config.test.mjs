import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL, FALLBACK_MODEL } from '../src/cutout/model-config.js';

test('model license is permissive (MIT or Apache-2.0)', () => {
  assert.ok(['MIT', 'Apache-2.0'].includes(MODEL.license), MODEL.license);
});

test('default weights fit the 150 MB budget', () => {
  assert.ok(MODEL.sizeMB > 0 && MODEL.sizeMB <= 150, String(MODEL.sizeMB));
});

test('input size is an integer between 512 and 1024', () => {
  assert.ok(Number.isInteger(MODEL.inputSize) && MODEL.inputSize >= 512 && MODEL.inputSize <= 1024);
});

test('source points at the model card and the id matches it', () => {
  assert.match(MODEL.source, /^https:\/\/huggingface\.co\//);
  assert.ok(MODEL.source.endsWith(MODEL.id));
});

test('fallback model (no WebGPU) is permissive, small and its source matches its id', () => {
  assert.ok(['MIT', 'Apache-2.0'].includes(FALLBACK_MODEL.license), FALLBACK_MODEL.license);
  assert.ok(FALLBACK_MODEL.sizeMB > 0 && FALLBACK_MODEL.sizeMB <= 150);
  assert.ok(FALLBACK_MODEL.source.endsWith(FALLBACK_MODEL.id));
});
