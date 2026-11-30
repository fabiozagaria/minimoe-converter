import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openApp } from './helpers.mjs';
import { fakeSegmenterScript } from './fakeSegmenter.js';

const fx = async (name, as = name, mimeType = '') => ({ name: as, mimeType, buffer: await readFile(`tests/fixtures/${name}`) });
const settled = (page) => page.waitForFunction(() => document.querySelectorAll('.row').length > 0
  && ![...document.querySelectorAll('.row')].some((r) => ['pending', 'working'].includes(r.dataset.status)), null, { timeout: 150000 });

async function convert(kind, files, { mode = '2', cutout = true } = {}) {
  const app = await openApp({ acceptDownloads: true }, { initScript: fakeSegmenterScript(kind) });
  try {
    await app.page.setInputFiles('#file-input', files);
    await app.page.selectOption('#mode', mode);
    if (cutout) await app.page.check('#cutout');
    await app.page.click('#convert');
    await settled(app.page);
    return app;
  } catch (e) {
    await app.browser.close();
    throw e;
  }
}

// Scarica il PNG della prima riga e ne legge dimensioni, DPI e alpha in alcuni punti.
async function inspectFirst(page, points) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').first().click()]);
  const buf = await readFile(await dl.path());
  const phys = buf.indexOf('pHYs') < 0 ? null : buf.readUInt32BE(buf.indexOf('pHYs') + 4);
  const alphas = await page.evaluate(async ({ b64, points }) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
    return points.map(([fx, fy]) => ctx.getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data[3]);
  }, { b64: buf.toString('base64'), points });
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), phys, alphas };
}

test('cutout on: transparent corners, opaque centre, 300 DPI, row marked for review', async () => {
  const { browser, page } = await convert('center', [await fx('sample.webp', 'sample.webp', 'image/webp')]);
  try {
    assert.equal(await page.locator('.row[data-status="done"][data-review="true"]').count(), 1);
    assert.match(await page.locator('.row').innerText(), /da rivedere/);
    const r = await inspectFirst(page, [[0.02, 0.05], [0.5, 0.5]]);
    assert.deepEqual([r.w, r.h, r.phys], [60, 20, 11811]);
    assert.equal(r.alphas[0], 0);
    assert.equal(r.alphas[1], 255);
  } finally { await browser.close(); }
});

test('EXIF orientation 6: the segmenter sees the upright image and the mask lines up', async () => {
  const { browser, page } = await convert('center', [await fx('rotated.jpg', 'rotated.jpg', 'image/jpeg')]);
  try {
    assert.deepEqual(await page.evaluate(() => window.__segCalls[0]), { w: 20, h: 40 });
    const r = await inspectFirst(page, [[0.02, 0.02], [0.5, 0.5]]);
    assert.deepEqual([r.w, r.h], [40, 80]);
    assert.deepEqual(r.alphas, [0, 255]);
  } finally { await browser.close(); }
});

test('a mask with no subject (all 0) or all subject (all 255) warns but still exports', async () => {
  for (const kind of ['empty', 'full']) {
    const { browser, page } = await convert(kind, [await fx('sample.webp', 'sample.webp', 'image/webp')]);
    try {
      assert.equal(await page.locator('.row[data-status="done"]').count(), 1, kind);
      assert.match(await page.locator('.row').innerText(), /Il ritaglio potrebbe non essere riuscito/, kind);
      assert.equal(await page.locator('#download-all').isEnabled(), true, kind);
    } finally { await browser.close(); }
  }
});

test('large image (6000x4000) at 2x: full size output, working mask capped at 2048 px', async () => {
  const { browser, page } = await convert('center', [await fx('big.png', 'big.png', 'image/png')]);
  try {
    assert.equal(await page.locator('.row[data-status="done"]').count(), 1);
    const maskSide = await page.evaluate(() => Math.max(window.__minimoeRows[0].mask.width, window.__minimoeRows[0].mask.height));
    assert.ok(maskSide <= 2048, `mask side ${maskSide}`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').first().click()]);
    const buf = await readFile(await dl.path());
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [12000, 8000]);
  } finally { await browser.close(); }
});

test('cutout off: behaves as before (no review mark, segmenter never called)', async () => {
  const { browser, page } = await convert('center', [await fx('sample.webp', 'sample.webp', 'image/webp')], { cutout: false });
  try {
    assert.equal(await page.locator('.row[data-status="done"]').count(), 1);
    assert.equal(await page.locator('.row[data-review="true"]').count(), 0);
    assert.equal(await page.evaluate(() => window.__segCalls.length), 0);
  } finally { await browser.close(); }
});

test('a source with a soft shadow keeps it through the whole export (alpha about 102, colour black)', async () => {
  const { browser, page } = await convert('full', [await fx('shadow.png', 'shadow.png', 'image/png')]);
  try {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').first().click()]);
    const buf = await readFile(await dl.path());
    const px = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
      return Array.from(x.getImageData(Math.floor(bmp.width * 0.1), Math.floor(bmp.height * 0.5), 1, 1).data);
    }, buf.toString('base64'));
    assert.ok(px[3] >= 98 && px[3] <= 106, `shadow alpha ${px[3]}`);
    assert.ok(px.slice(0, 3).every((v) => v <= 10), `shadow colour ${px}`);
  } finally { await browser.close(); }
});
