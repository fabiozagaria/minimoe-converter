import test from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './helpers.mjs';

test('shell: title, dropzone, Nunito applied, no network', async () => {
  const { browser, page, external } = await openApp();
  try {
    assert.equal(await page.title(), 'Minimoe');
    assert.equal(await page.locator('#dropzone').count(), 1);
    const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    assert.match(family, /Nunito/);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.check('16px "Nunito Variable"');
    });
    assert.equal(loaded, true);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});
