// Prova con il modello VERO (scarica i pesi da Hugging Face). Non fa parte di `npm test`: `npm run test:model`.
// Senza WebGPU (come in questo container) parte il modello leggero; con WebGPU parte BiRefNet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, bundleModule } from '../e2e/helpers.mjs';
import { startServer } from '../e2e/serve.mjs';

const PORTRAIT = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/portrait-of-woman_small.jpg';
const portrait = await fetch(PORTRAIT, { signal: AbortSignal.timeout(20000) })
  .then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null)).catch(() => null);

test('real model: a portrait photo gives a subject mask end to end', { skip: portrait ? false : 'huggingface.co non raggiungibile', timeout: 900000 }, async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const ortFiles = [];
  page.on('request', (r) => { if (r.url().includes('/cutout/ort/')) ortFiles.push(r.url().split('/').pop()); });
  try {
    await page.goto(server.url);
    await page.addScriptTag({ content: await bundleModule('tests/e2e/entries/segmenter-bundle.js', 'Seg') });
    const t0 = Date.now();
    const r = await page.evaluate(async (b64) => {
      const seg = Seg.createWorkerSegmenter();
      const plan = await seg.plan();
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const t1 = performance.now();
      await seg.ready();
      const tReady = (performance.now() - t1) / 1000;
      const t2 = performance.now();
      const mask = await seg.segment(bmp);
      const tSeg = (performance.now() - t2) / 1000;
      const at = (fx, fy) => mask.data[Math.floor(mask.height * fy) * mask.width + Math.floor(mask.width * fx)];
      return { plan, src: [bmp.width, bmp.height], w: mask.width, h: mask.height, tReady, tSeg, centre: at(0.5, 0.55), corner: at(0.03, 0.03) };
    }, portrait.toString('base64'));
    console.log('REAL MODEL', JSON.stringify({ ...r, ortFiles: [...new Set(ortFiles)], totalSec: (Date.now() - t0) / 1000 }));
    assert.equal(r.w * r.h > 0, true);
    assert.ok(r.centre >= 200, `centre of the portrait should be subject: ${r.centre}`);
    assert.ok(r.corner <= 60, `corner should be background: ${r.corner}`);
  } finally { await browser.close(); await server.close(); }
});

test('real model through the whole app: portrait in, transparent PNG out at 2x', { skip: portrait ? false : 'huggingface.co non raggiungibile', timeout: 900000 }, async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  try {
    await page.goto(server.url);
    await page.setInputFiles('#file-input', [{ name: 'ritratto.jpg', mimeType: 'image/jpeg', buffer: portrait }]);
    await page.selectOption('#mode', '2');
    await page.check('#cutout');
    await page.click('#convert');
    await page.waitForFunction(() => document.querySelector('.row')?.dataset.status === 'done', null, { timeout: 300000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').click()]);
    const { readFile } = await import('node:fs/promises');
    const buf = await readFile(await dl.path());
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [720, 900]);
    const alphas = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
      const a = (fx, fy) => x.getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data[3];
      return { corner: a(0.03, 0.03), centre: a(0.5, 0.55) };
    }, buf.toString('base64'));
    console.log('REAL APP', JSON.stringify(alphas));
    assert.ok(alphas.corner <= 10, `corner alpha ${alphas.corner}`);
    assert.ok(alphas.centre >= 245, `centre alpha ${alphas.centre}`);
  } finally { await browser.close(); await server.close(); }
});
