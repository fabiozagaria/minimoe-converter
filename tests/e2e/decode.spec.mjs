import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { openApp, bundleModule, fixtureB64 } from './helpers.mjs';

let ctx, bundle;
test.before(async () => {
  bundle = await bundleModule('src/decode.js', 'Decode');
  ctx = await openApp();
  await ctx.page.addScriptTag({ content: bundle });
});
test.after(async () => { await ctx?.browser.close(); });

async function decode(name, b64, type = '') {
  return ctx.page.evaluate(async ({ name, b64, type }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const file = new File([bytes], name, { type });
    try {
      const bmp = await Decode.decodeToBitmap(file);
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const px = (x, y) => Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data);
      return { w: bmp.width, h: bmp.height, px: { a: px(1, 4), b: px(bmp.width - 2, 4) } };
    } catch (e) {
      return { error: e.message };
    }
  }, { name, b64, type });
}

test('WebP decodes natively with its size', async () => {
  const r = await decode('sample.webp', await fixtureB64('sample.webp'), 'image/webp');
  assert.deepEqual([r.w, r.h], [30, 10]);
});

test('JPG with EXIF orientation 6 comes out upright (20x40)', async () => {
  const r = await decode('rotated.jpg', await fixtureB64('rotated.jpg'), 'image/jpeg');
  assert.deepEqual([r.w, r.h], [20, 40]);
});

test('PNG keeps transparent pixels transparent', async () => {
  const r = await decode('alpha.png', await fixtureB64('alpha.png'), 'image/png');
  assert.deepEqual([r.w, r.h], [8, 8]);
  assert.deepEqual(r.px.a, [255, 0, 0, 255]);
  assert.equal(r.px.b[3], 0);
});

test('animated GIF decodes as a single frame; BMP decodes', async () => {
  const g = await decode('anim.gif', await fixtureB64('anim.gif'), 'image/gif');
  assert.deepEqual([g.w, g.h], [16, 16]);
  const b = await decode('sample.bmp', await fixtureB64('sample.bmp'), 'image/bmp');
  assert.deepEqual([b.w, b.h], [24, 12]);
});

test('corrupt file rejects with a readable message', async () => {
  const r = await decode('rotto.jpg', await fixtureB64('rotto.jpg'), 'image/jpeg');
  assert.match(r.error, /Impossibile leggere/);
});

test('garbage named .HEIC goes through the HEIC path and rejects readably', async () => {
  const r = await decode('FOTO.HEIC', await fixtureB64('rotto.jpg'), '');
  assert.match(r.error, /Impossibile leggere/);
});

const heic = 'tests/fixtures/sample.heic';
test('real HEIC (.HEIC, empty MIME) decodes', { skip: existsSync(heic) ? false : 'manca tests/fixtures/sample.heic (nessun encoder HEIC disponibile)' }, async () => {
  const r = await decode('IMG_0001.HEIC', await fixtureB64('sample.heic'), '');
  assert.ok(r.w > 0 && r.h > 0, JSON.stringify(r));
});

test('the HEIC decoder instance is reused so libheif can free the previous context', async () => {
  const same = await ctx.page.evaluate(async () => (await Decode.heifDecoder()) === (await Decode.heifDecoder()));
  assert.equal(same, true);
});
