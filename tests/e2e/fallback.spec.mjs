import test from 'node:test';
import assert from 'node:assert/strict';
import { openApp, bundleModule } from './helpers.mjs';

let ctx;
test.before(async () => {
  ctx = await openApp();
  await ctx.page.addScriptTag({ content: await bundleModule('tests/e2e/entries/segmenter-bundle.js', 'Seg') });
});
test.after(async () => { await ctx?.browser.close(); });

// Nel browser: una GPU finta con shader-f16 e un worker finto che fallisce come gli viene detto.
// `script` decide come risponde il worker alle richieste (per tentativo).
async function run(script, { keepStorage = false } = {}) {
  return ctx.page.evaluate(async ({ script, keepStorage }) => {
    if (!keepStorage) localStorage.clear();
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ features: { has: () => true } }) } });
    const inits = [];
    class FakeWorker {
      postMessage(msg) {
        const reply = (data) => setTimeout(() => this.onmessage({ data }), 0);
        if (msg.type === 'init') {
          inits.push({ model: msg.modelId, device: msg.device });
          const outcome = script.init[inits.length - 1] ?? 'ok';
          reply(outcome === 'ok' ? { type: 'ready' } : { type: 'error', message: outcome });
        } else if (msg.type === 'segment') {
          const outcome = script.segment[inits.length - 1] ?? 'ok';
          reply(outcome === 'ok'
            ? { type: 'mask', id: msg.id, width: 2, height: 2, buffer: new Uint8ClampedArray([0, 255, 255, 0]).buffer }
            : { type: 'error', id: msg.id, message: outcome });
        }
      }
      terminate() {}
    }
    const seg = Seg.createWorkerSegmenter({ makeWorker: () => new FakeWorker() });
    let fell = 0;
    seg.onFallback(() => { fell++; });
    const bmp = await createImageBitmap(Object.assign(document.createElement('canvas'), { width: 4, height: 4 }));
    const out = { inits };
    try {
      await seg.ready();
      out.mask = (await seg.segment(bmp)).data.length;
    } catch (e) {
      out.error = e.message;
    }
    out.plan = await seg.plan();
    return { inits: out.inits, mask: out.mask, error: out.error, lighter: out.plan.lighter, backend: out.plan.backend, fell };
  }, { script, keepStorage });
}

const BIREFNET = 'jiabins0303/birefnet-lite-1024-webgpu';

test('WebGPU fails to start (out of memory): falls back to the light model on WASM and works', async () => {
  const r = await run({ init: ['WebGPU out of memory'], segment: [] });
  assert.deepEqual(r.inits, [{ model: BIREFNET, device: 'webgpu' }, { model: 'Xenova/modnet', device: 'wasm' }]);
  assert.equal(r.error, undefined);
  assert.equal(r.lighter, true);
  assert.equal(r.backend, 'wasm');
  assert.equal(r.fell, 1, 'the UI is told about the fallback exactly once');
});

test('WebGPU starts but a segmentation runs out of memory: falls back and still returns the mask', async () => {
  const r = await run({ init: [], segment: ['out of memory'] });
  assert.deepEqual(r.inits.map((i) => i.model), [BIREFNET, 'Xenova/modnet']);
  assert.equal(r.mask, 4);
  assert.equal(r.lighter, true);
});

test('a download error does NOT trigger the fallback: a clear message and a single attempt', async () => {
  const r = await run({ init: ['Failed to fetch'], segment: [] });
  assert.equal(r.inits.length, 1);
  assert.match(r.error, /Non riesco a scaricare il modello/);
});

test('a failure of the light model itself is reported, not retried forever', async () => {
  const r = await run({ init: ['WebGPU out of memory', 'wasm exploded'], segment: [] });
  assert.equal(r.inits.length, 2);
  assert.match(r.error, /Non riesco ad avviare il modello/);
});

test('the failure is remembered: the next session goes straight to the light model', async () => {
  await run({ init: ['WebGPU out of memory'], segment: [] });
  const again = await run({ init: [], segment: [] }, { keepStorage: true });
  assert.deepEqual(again.inits, [{ model: 'Xenova/modnet', device: 'wasm' }]);
  assert.equal(again.fell, 0);
  assert.equal(again.mask, 4);
});

test('the pinned revision and the model file name reach the worker', async () => {
  const r = await ctx.page.evaluate(async () => {
    localStorage.clear();
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ features: { has: () => true } }) } });
    let init;
    class W { postMessage(m) { if (m.type === 'init') { init = m; setTimeout(() => this.onmessage({ data: { type: 'ready' } }), 0); } } terminate() {} }
    const seg = Seg.createWorkerSegmenter({ makeWorker: () => new W() });
    await seg.ready();
    return init;
  });
  assert.equal(r.modelId, 'jiabins0303/birefnet-lite-1024-webgpu');
  assert.match(r.revision, /^[0-9a-f]{40}$/);
  assert.equal(r.fileName, 'model_fp16');
  assert.equal(r.dtype, 'fp32');
  assert.equal(r.device, 'webgpu');
});
