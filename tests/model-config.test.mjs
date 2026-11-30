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

test('both models are pinned to an exact commit (no silent changes to third-party weights)', () => {
  assert.match(MODEL.revision, /^[0-9a-f]{40}$/);
  assert.match(FALLBACK_MODEL.revision, /^[0-9a-f]{40}$/);
});

test('the WebGPU model is the WebGPU-ready BiRefNet export (the stock one fails on 17 storage buffers)', () => {
  assert.equal(MODEL.id, 'jiabins0303/birefnet-lite-1024-webgpu');
  assert.equal(MODEL.fileName, 'model_fp16');
  assert.equal(MODEL.dtype, 'fp32'); // il file è già fp16: dtype fp32 evita che la libreria aggiunga un suffisso
});
