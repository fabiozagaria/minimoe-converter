import test from 'node:test';
import assert from 'node:assert/strict';
import { openApp, bundleModule } from './helpers.mjs';

let ctx;
test.before(async () => {
  ctx = await openApp();
  await ctx.page.addScriptTag({ content: await bundleModule('tests/e2e/entries/cutout-bundle.js', 'Cutout') });
});
test.after(async () => { await ctx?.browser.close(); });

// Nel browser: sorgente 40x40 con quadrato rosso su blu con bordo anti-aliasato (i pixel 10 e 29 sono
// una miscela rosso/blu), e maschera morbida come quella di un modello: 255 dentro, 128 sul bordo.
const SQUARE = `
  const src = document.createElement('canvas'); src.width = 40; src.height = 40;
  const c = src.getContext('2d'); c.fillStyle = 'rgb(0,0,255)'; c.fillRect(0,0,40,40);
  c.fillStyle = 'rgb(255,0,0)'; c.fillRect(10.5,10.5,19,19);
  const mask = Cutout.createMask(40, 40);
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) mask.data[y*40+x] = (x > 10 && x < 29 && y > 10 && y < 29) ? 255 : 128;
`;

test('square cutout: opaque inside, transparent outside, no blue fringe on the edge', async () => {
  const r = await ctx.page.evaluate(async (setup) => {
    eval(setup.replace(/const /g, 'var '));
    const out = await Cutout.composeCutout(await createImageBitmap(src), mask);
    const d = out.getContext('2d').getImageData(0, 0, 40, 40).data;
    const at = (x, y) => Array.from(d.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4));
    let worstBlue = 0;
    for (let i = 0; i < 40 * 40; i++) if (d[i * 4 + 3] > 0) worstBlue = Math.max(worstBlue, d[i * 4 + 2]);
    return { center: at(20, 20), corner: at(1, 1), worstBlue, soft: out.softAlpha };
  }, SQUARE);
  assert.equal(r.soft, false, 'a source with only 0/255 alpha has no soft alpha');
  assert.equal(r.center[3], 255);
  assert.equal(r.corner[3], 0);
  assert.ok(r.worstBlue <= 40, `blue fringe ${r.worstBlue}`);
});

test('a source that is already half transparent stays transparent where it was', async () => {
  const r = await ctx.page.evaluate(async () => {
    const src = document.createElement('canvas'); src.width = 20; src.height = 20;
    const c = src.getContext('2d'); c.fillStyle = 'rgb(255,0,0)'; c.fillRect(10, 0, 10, 20);
    const mask = Cutout.createMask(20, 20, 255);
    const out = await Cutout.composeCutout(await createImageBitmap(src), mask);
    const d = out.getContext('2d').getImageData(0, 0, 20, 20).data;
    return { left: d[(10 * 20 + 3) * 4 + 3], right: d[(10 * 20 + 16) * 4 + 3] };
  });
  assert.equal(r.left, 0);
  assert.equal(r.right, 255);
});

test('after a 4x upscale the edge stays sharp (at most 3 semi-transparent pixels)', async () => {
  const r = await ctx.page.evaluate(async (setup) => {
    eval(setup.replace(/const /g, 'var '));
    const cut = await Cutout.composeCutout(await createImageBitmap(src), mask);
    const big = await Cutout.resizeBitmap(await createImageBitmap(cut), { width: 160, height: 160 }, 0);
    Cutout.sharpenAlpha(big);
    const d = big.getContext('2d').getImageData(0, 80, 80, 1).data; // metà sinistra della riga centrale
    let soft = 0;
    for (let x = 0; x < 80; x++) { const a = d[x * 4 + 3]; if (a > 10 && a < 245) soft++; }
    return soft;
  }, SQUARE);
  assert.ok(r <= 3, `soft pixels: ${r}`);
});

test('drawPreview paints the chosen background under transparent pixels only', async () => {
  const r = await ctx.page.evaluate(async (setup) => {
    eval(setup.replace(/const /g, 'var '));
    const cut = await Cutout.composeCutout(await createImageBitmap(src), mask);
    const target = document.createElement('canvas'); target.width = 40; target.height = 40;
    const tctx = target.getContext('2d');
    Cutout.drawPreview(tctx, cut, { type: 'color', value: '#ff00ff' });
    const at = (x, y) => Array.from(tctx.getImageData(x, y, 1, 1).data);
    return { corner: at(1, 1), center: at(20, 20) };
  }, SQUARE);
  assert.deepEqual(r.corner, [255, 0, 255, 255]);
  assert.deepEqual(r.center.slice(0, 3), [255, 0, 0]);
});

test('large source (above the 3072 px working size): same result, no blue fringe, full size kept', async () => {
  const r = await ctx.page.evaluate(async () => {
    const N = 3400;
    const src = document.createElement('canvas'); src.width = N; src.height = N;
    const c = src.getContext('2d'); c.fillStyle = 'rgb(0,0,255)'; c.fillRect(0, 0, N, N);
    c.fillStyle = 'rgb(255,0,0)'; c.fillRect(1000.5, 1000.5, 1399, 1399);
    const mask = Cutout.createMask(N, N);
    for (let y = 1000; y < 2400; y++) for (let x = 1000; x < 2400; x++) mask.data[y * N + x] = (x > 1000 && x < 2399 && y > 1000 && y < 2399) ? 255 : 128;
    const out = await Cutout.composeCutout(await createImageBitmap(src), mask);
    const d = out.getContext('2d').getImageData(0, 0, N, N).data;
    let worstBlue = 0;
    for (let i = 0; i < N * N; i++) if (d[i * 4 + 3] > 0) worstBlue = Math.max(worstBlue, d[i * 4 + 2]);
    const a = (x, y) => d[(y * N + x) * 4 + 3];
    return { w: out.width, h: out.height, center: a(1700, 1700), corner: a(10, 10), worstBlue };
  });
  assert.deepEqual([r.w, r.h], [3400, 3400]);
  assert.equal(r.center, 255);
  assert.equal(r.corner, 0);
  assert.ok(r.worstBlue <= 40, `blue fringe ${r.worstBlue}`);
});

test('existing soft transparency keeps its colour and alpha (40% black shadow beside an opaque shape)', async () => {
  const r = await ctx.page.evaluate(async () => {
    const src = document.createElement('canvas'); src.width = 40; src.height = 40;
    const c = src.getContext('2d'); c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(0, 0, 20, 40);
    c.fillStyle = 'rgb(0,0,255)'; c.fillRect(20, 0, 20, 40);
    const out = await Cutout.composeCutout(await createImageBitmap(src), Cutout.createMask(40, 40, 255));
    const d = out.getContext('2d').getImageData(0, 0, 40, 40).data;
    const at = (x, y) => Array.from(d.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4));
    return { shadow: at(5, 20), shape: at(30, 20), soft: out.softAlpha };
  });
  assert.ok(r.shadow[3] >= 100 && r.shadow[3] <= 104, `shadow alpha ${r.shadow[3]}`);
  assert.ok(r.shadow.slice(0, 3).every((v) => v <= 6), `shadow colour ${r.shadow}`);
  assert.deepEqual(r.shape, [0, 0, 255, 255]);
  assert.equal(r.soft, true);
});
