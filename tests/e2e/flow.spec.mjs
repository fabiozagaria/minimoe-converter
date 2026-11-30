import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { openApp } from './helpers.mjs';

const fx = async (name, as = name, mimeType = '') => ({ name: as, mimeType, buffer: await readFile(`tests/fixtures/${name}`) });
const pngInfo = (b) => ({
  w: b.readUInt32BE(16), h: b.readUInt32BE(20),
  phys: (() => { const i = b.indexOf('pHYs'); return i < 0 ? null : b.readUInt32BE(i + 4); })(),
});
const settled = (page) => page.waitForFunction(() => document.querySelectorAll('.row').length > 0
  && ![...document.querySelectorAll('.row')].some((r) => ['pending', 'working'].includes(r.dataset.status)), null, { timeout: 60000 });

async function load(page, files) {
  await page.setInputFiles('#file-input', files);
}

test('batch: statuses, 2x size, 300 DPI, unique names in ZIP, ICC note, no network', async () => {
  const { browser, page, external } = await openApp({ acceptDownloads: true });
  try {
    await load(page, [
      await fx('rotated.jpg', 'rotated.jpg', 'image/jpeg'),
      await fx('sample.webp', 'sample.webp', 'image/webp'),
      await fx('rotto.jpg', 'rotto.jpg', 'image/jpeg'),
      await fx('alpha.png', 'foto.png', 'image/png'),
      await fx('alpha.png', 'foto.png', 'image/png'),
    ]);
    assert.equal(await page.locator('.row').count(), 5);
    assert.equal(await page.locator('.row[data-status="pending"]').count(), 5);
    assert.match(await page.locator('#icc-note').innerText(), /sRGB/);

    await page.selectOption('#mode', '2');
    await page.click('#convert');
    await settled(page);
    assert.equal(await page.locator('.row[data-status="done"]').count(), 4);
    assert.equal(await page.locator('.row[data-status="error"]').count(), 1);
    assert.match(await page.locator('.row[data-status="error"]').innerText(), /rotto\.jpg/);

    // Download singolo: rotated.jpg è 20x40 dopo l'EXIF, quindi 40x80 a 2x.
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.row', { hasText: 'rotated.jpg' }).locator('.row__download').click(),
    ]);
    assert.equal(dl.suggestedFilename(), 'rotated-hd.png');
    const info = pngInfo(await readFile(await dl.path()));
    assert.deepEqual([info.w, info.h, info.phys], [40, 80, 11811]);

    // ZIP con nomi unici.
    const [zipDl] = await Promise.all([page.waitForEvent('download'), page.click('#download-all')]);
    assert.match(zipDl.suggestedFilename(), /\.zip$/);
    const names = Object.keys(unzipSync(new Uint8Array(await readFile(await zipDl.path())))).sort();
    assert.deepEqual(names, ['foto-hd-2.png', 'foto-hd.png', 'rotated-hd.png', 'sample-hd.png']);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});

test('limits: width 20000 gives a warning with the largest allowed width, no crash', async () => {
  const { browser, page } = await openApp();
  try {
    await load(page, [await fx('sample.webp', 'sample.webp', 'image/webp'), await fx('tiny.png', 'tiny.png', 'image/png')]);
    await page.selectOption('#mode', 'width');
    await page.fill('#width', '20000');
    await page.click('#convert');
    await settled(page);
    const errors = page.locator('.row[data-status="error"]');
    assert.equal(await errors.count(), 2);
    assert.match(await errors.first().innerText(), /larghezza massima 16000 px/);
  } finally {
    await browser.close();
  }
});

test('width smaller than the original reduces the image (1x1 source and downscale)', async () => {
  const { browser, page } = await openApp({ acceptDownloads: true });
  try {
    await load(page, [await fx('sample.webp', 'sample.webp', 'image/webp')]);
    await page.selectOption('#mode', 'width');
    await page.fill('#width', '15');
    await page.click('#convert');
    await settled(page);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.row__download').first().click()]);
    const info = pngInfo(await readFile(await dl.path()));
    assert.deepEqual([info.w, info.h], [15, 5]);
  } finally {
    await browser.close();
  }
});

test('clear list asks for confirmation in a dialog', async () => {
  const { browser, page } = await openApp();
  try {
    await load(page, [await fx('sample.webp', 'sample.webp', 'image/webp')]);
    await page.click('#clear');
    assert.equal(await page.locator('#confirm-clear[open]').count(), 1);
    await page.click('#confirm-clear-yes');
    assert.equal(await page.locator('.row').count(), 0);
  } finally {
    await browser.close();
  }
});

test('dropping a file outside the drop zone is caught and adds the file (no page navigation)', async () => {
  const { browser, page } = await openApp();
  try {
    const prevented = await page.evaluate(() => {
      const over = new DragEvent('dragover', { cancelable: true, bubbles: true });
      document.body.dispatchEvent(over);
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(3)], 'x.webp'));
      const drop = new DragEvent('drop', { dataTransfer: dt, cancelable: true, bubbles: true });
      document.body.dispatchEvent(drop);
      return [over.defaultPrevented, drop.defaultPrevented];
    });
    assert.deepEqual(prevented, [true, true]);
    assert.equal(await page.locator('.row').count(), 1);
  } finally {
    await browser.close();
  }
});

test('a failing ZIP shows a visible message instead of doing nothing', async () => {
  const { browser, page } = await openApp({ acceptDownloads: true });
  try {
    await load(page, [await fx('sample.webp', 'sample.webp', 'image/webp')]);
    await page.click('#convert');
    await settled(page);
    await page.evaluate(() => { Blob.prototype.arrayBuffer = () => Promise.reject(new Error('boom')); });
    await page.click('#download-all');
    await page.locator('#notice:not([hidden])').waitFor();
    assert.match(await page.locator('#notice').innerText(), /ZIP/);
  } finally {
    await browser.close();
  }
});

test('factor-mode limit hint only suggests options the menu offers', async () => {
  const { browser, page } = await openApp();
  try {
    await load(page, [await fx('big.png', 'big.png', 'image/png')]);
    await page.selectOption('#mode', '4');
    await page.click('#convert');
    await settled(page);
    const text = await page.locator('.row[data-status="error"]').innerText();
    assert.match(text, /Prova con 2x/);
    assert.doesNotMatch(text, /\d\.\dx/);
  } finally {
    await browser.close();
  }
});
