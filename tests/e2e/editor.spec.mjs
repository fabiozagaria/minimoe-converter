import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { openApp } from './helpers.mjs';
import { fakeSegmenterScript } from './fakeSegmenter.js';

const ROSA = [255, 94, 168, 255];
const GREEN = [30, 160, 90, 255];
const settled = (page) => page.waitForFunction(() => document.querySelectorAll('.row').length > 0
  && ![...document.querySelectorAll('.row')].some((r) => ['pending', 'working'].includes(r.dataset.status)), null, { timeout: 60000 });

// medium.png: 400x300 verde pieno; il segmentatore finto ritaglia il rettangolo centrale (x 100..299, y 75..224).
// Conta le codifiche PNG (canvas.toBlob): serve a vedere quante volte viene rigenerato un file.
const COUNT_BLOBS = `(() => { window.__blobCalls = 0; const o = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (...a) { window.__blobCalls++; return o.apply(this, a); }; })();`;

async function setup({ file = 'medium.png', viewport, openEditor = true } = {}) {
  const app = await openApp({ acceptDownloads: true, ...(viewport ? { viewport } : {}) }, { initScript: fakeSegmenterScript('center') + COUNT_BLOBS });
  try {
    const { page } = app;
    await page.setInputFiles('#file-input', [{ name: file, mimeType: 'image/png', buffer: await readFile(`tests/fixtures/${file}`) }]);
    await page.selectOption('#mode', '2');
    await page.check('#cutout');
    await page.click('#convert');
    await settled(page);
    if (!openEditor) return app;
    await page.click('.row__ritocca');
    await page.locator('#editor[open]').waitFor();
    await page.click('[data-color="#ff5ea8"]');
    return app;
  } catch (e) { await app.browser.close(); throw e; }
}

// Pixel dell'anteprima, in coordinate dell'immagine di lavoro (400x300).
const pixel = (page, x, y) => page.evaluate(([x, y]) => Array.from(document.getElementById('editor-canvas').getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);

async function stroke(page, fromX, fromY, toX = fromX, toY = fromY) {
  const box = await page.locator('#editor-canvas').boundingBox();
  const at = (x, y) => [box.x + (x / 400) * box.width, box.y + (y / 300) * box.height];
  await page.mouse.move(...at(fromX, fromY));
  await page.mouse.down();
  await page.mouse.move(...at(toX, toY), { steps: 4 });
  await page.mouse.up();
}

async function downloadAlpha(page, fx, fy) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').first().click()]);
  const buf = await readFile(await dl.path());
  const a = await page.evaluate(async ({ b64, fx, fy }) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
    return x.getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data[3];
  }, { b64: buf.toString('base64'), fx, fy });
  return { alpha: a, size: buf.length };
}

test('open the editor, erase, undo and redo with a visible effect', async () => {
  const { browser, page } = await setup();
  try {
    assert.deepEqual(await pixel(page, 200, 150), GREEN);
    await stroke(page, 200, 150);
    assert.deepEqual(await pixel(page, 200, 150), ROSA);
    await page.click('#editor-undo');
    assert.deepEqual(await pixel(page, 200, 150), GREEN);
    await page.click('#editor-redo');
    assert.deepEqual(await pixel(page, 200, 150), ROSA);
  } finally { await browser.close(); }
});

test('restore paints the subject back where the model cut it', async () => {
  const { browser, page } = await setup();
  try {
    assert.deepEqual(await pixel(page, 30, 30), ROSA);
    await page.click('#editor-tool-restore');
    await stroke(page, 30, 30);
    assert.deepEqual(await pixel(page, 30, 30), GREEN);
  } finally { await browser.close(); }
});

test('changing the background recolours transparent pixels only', async () => {
  const { browser, page } = await setup();
  try {
    await page.click('[data-color="#ffffff"]');
    assert.deepEqual(await pixel(page, 5, 5), [255, 255, 255, 255]);
    assert.deepEqual(await pixel(page, 200, 150), GREEN);
    await page.click('[data-color="#ff5ea8"]');
    assert.deepEqual(await pixel(page, 5, 5), ROSA);
  } finally { await browser.close(); }
});

test('zoom keeps the view centred: the brush at the centre of the view erases the image centre only', async () => {
  const { browser, page } = await setup();
  try {
    const before = (await page.locator('#editor-canvas').boundingBox()).width;
    await page.click('#editor-zoom-in');
    await page.click('#editor-zoom-in');
    assert.ok((await page.locator('#editor-canvas').boundingBox()).width > before * 1.4, 'canvas should be bigger');
    const view = await page.locator('#editor-view').boundingBox();
    await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    assert.deepEqual(await pixel(page, 200, 150), ROSA);
    assert.deepEqual(await pixel(page, 130, 100), GREEN);
  } finally { await browser.close(); }
});

test('Apply replaces the row PNG in place: same name, new content, one entry in the ZIP', async () => {
  const { browser, page } = await setup();
  try {
    await page.click('#editor-close'); // setup() lascia l'editor aperto; senza modifiche si chiude subito
    await page.waitForFunction(() => !document.querySelector('#editor[open]'));
    const before = await downloadAlpha(page, 0.5, 0.5);
    assert.equal(before.alpha, 255);
    await page.click('.row__ritocca');
    await page.locator('#editor[open]').waitFor();
    await stroke(page, 200, 150);
    await page.click('#editor-apply');
    await page.waitForFunction(() => !document.querySelector('#editor[open]') && document.querySelector('.row')?.dataset.status === 'done');
    const after = await downloadAlpha(page, 0.5, 0.5);
    assert.equal(after.alpha, 0);
    assert.notEqual(after.size, before.size);
    const [zip] = await Promise.all([page.waitForEvent('download'), page.click('#download-all')]);
    assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await readFile(await zip.path())))), ['medium-hd.png']);
  } finally { await browser.close(); }
});

test('Esc after painting asks for confirmation; Discard keeps the previous PNG', async () => {
  const { browser, page } = await setup();
  try {
    await stroke(page, 200, 150);
    await page.keyboard.press('Escape');
    await page.locator('#confirm-discard[open]').waitFor();
    assert.equal(await page.locator('#editor[open]').count(), 1, 'editor stays open behind the confirmation');
    await page.click('#discard-yes');
    await page.waitForFunction(() => !document.querySelector('#editor[open]'));
    const kept = await downloadAlpha(page, 0.5, 0.5);
    assert.equal(kept.alpha, 255);
  } finally { await browser.close(); }
});

test('Esc without changes closes the editor straight away', async () => {
  const { browser, page } = await setup();
  try {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#editor[open]'));
    assert.equal(await page.locator('#confirm-discard[open]').count(), 0);
  } finally { await browser.close(); }
});

for (const [file, ratio] of [['portrait.png', 300 / 600], ['medium.png', 400 / 300]]) {
  test(`the preview keeps the image proportions on a 1366x768 screen (${file})`, async () => {
    const { browser, page } = await setup({ file, viewport: { width: 1366, height: 768 } });
    try {
      const box = await page.locator('#editor-canvas').boundingBox();
      assert.ok(Math.abs(box.width / box.height - ratio) / ratio < 0.03, `ratio ${box.width / box.height}, expected ${ratio}`);
      assert.ok(box.height <= 768, `canvas ${box.height}px high on a 768 px screen`);
    } finally { await browser.close(); }
  });
}

test('double-clicking Ritocca opens one editor session and one export; Converti is off while editing', async () => {
  const { browser, page } = await setup({ openEditor: false });
  try {
    const baseline = await page.evaluate(() => window.__blobCalls);
    await page.dblclick('.row__ritocca');
    await page.locator('#editor[open]').waitFor();
    assert.equal(await page.locator('#editor[open]').count(), 1);
    assert.equal(await page.locator('#convert').isDisabled(), true, 'Converti must be disabled while the editor is open');
    await stroke(page, 200, 150);
    await page.click('#editor-apply');
    await page.waitForFunction(() => !document.querySelector('#editor[open]') && document.querySelector('.row')?.dataset.status === 'done');
    await page.waitForTimeout(300);
    assert.equal((await page.evaluate(() => window.__blobCalls)) - baseline, 1, 'exactly one PNG encode for one Applica');
  } finally { await browser.close(); }
});

test('Converti after hand retouching asks first; keeping preserves the edit, redoing discards it', async () => {
  const { browser, page } = await setup();
  try {
    await stroke(page, 200, 150);
    await page.click('#editor-apply');
    await page.waitForFunction(() => !document.querySelector('#editor[open]') && document.querySelector('.row')?.dataset.status === 'done');
    await page.click('#convert');
    await page.locator('#confirm-redo[open]').waitFor();
    await page.click('#redo-no');
    await page.waitForFunction(() => !document.querySelector('#confirm-redo[open]'));
    assert.equal((await downloadAlpha(page, 0.5, 0.5)).alpha, 0, 'the retouched centre must still be transparent');
    await page.click('#convert');
    await page.locator('#confirm-redo[open]').waitFor();
    await page.click('#redo-yes');
    await settled(page);
    assert.equal((await downloadAlpha(page, 0.5, 0.5)).alpha, 255, 'redoing everything restores the model cutout');
  } finally { await browser.close(); }
});
