import test from 'node:test';
import assert from 'node:assert/strict';
import { openApp, bundleModule } from './helpers.mjs';

let ctx;
test.before(async () => {
  ctx = await openApp();
  await ctx.page.addScriptTag({ content: await bundleModule('src/resize.js', 'Resize') });
});
test.after(async () => { await ctx?.browser.close(); });

// Esegue resizeBitmap su un bitmap disegnato da `draw` e restituisce dimensioni e funzione pixel.
async function run(w, h, drawSrc, target, sharpen = 0) {
  return ctx.page.evaluate(async ({ w, h, drawSrc, target, sharpen }) => {
    const src = document.createElement('canvas');
    src.width = w; src.height = h;
    new Function('ctx', drawSrc)(src.getContext('2d'));
    const bmp = await createImageBitmap(src);
    const out = await Resize.resizeBitmap(bmp, target, sharpen);
    const data = out.getContext('2d').getImageData(0, 0, out.width, out.height).data;
    const px = (x, y) => Array.from(data.slice((y * out.width + x) * 4, (y * out.width + x) * 4 + 4));
    const row = (y) => Array.from({ length: out.width }, (_, x) => px(x, y));
    return { w: out.width, h: out.height, probe: { tl: px(1, 1), br: px(out.width - 2, out.height - 2), row: row(Math.floor(out.height / 2)) } };
  }, { w, h, drawSrc, target, sharpen });
}

test('2x2 quadrants become 8x8 with the right colours at the centres', async () => {
  const r = await run(2, 2,
    "ctx.fillStyle='rgb(255,0,0)';ctx.fillRect(0,0,1,1);ctx.fillStyle='rgb(0,0,255)';ctx.fillRect(1,1,1,1);ctx.fillStyle='rgb(0,255,0)';ctx.fillRect(1,0,1,1);ctx.fillRect(0,1,1,1);",
    { width: 8, height: 8 });
  assert.deepEqual([r.w, r.h], [8, 8]);
  assert.deepEqual(r.probe.tl.slice(0, 3), [255, 0, 0]);
  assert.deepEqual(r.probe.br.slice(0, 3), [0, 0, 255]);
});

test('transparent half stays transparent and edge colour has no dark halo', async () => {
  const r = await run(8, 8, "ctx.fillStyle='rgb(255,0,0)';ctx.fillRect(0,0,4,8);", { width: 32, height: 32 });
  const row = r.probe.row;
  assert.equal(row[28][3], 0, 'far right must be fully transparent');
  const visible = row.filter((p) => p[3] > 0);
  assert.ok(visible.length >= 14);
  for (const p of visible) {
    assert.ok(p[0] >= 245 && p[1] <= 10 && p[2] <= 10, `halo pixel ${p}`);
  }
});

test('1x1 source scales to 4x4 without error', async () => {
  const r = await run(1, 1, "ctx.fillStyle='rgb(10,20,30)';ctx.fillRect(0,0,1,1);", { width: 4, height: 4 });
  assert.deepEqual([r.w, r.h], [4, 4]);
  assert.deepEqual(r.probe.tl.slice(0, 3), [10, 20, 30]);
});
