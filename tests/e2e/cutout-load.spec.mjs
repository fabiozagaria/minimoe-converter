import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, openApp } from './helpers.mjs';
import { startServer } from './serve.mjs';

const sample = async () => ({ name: 'sample.webp', mimeType: 'image/webp', buffer: await readFile('tests/fixtures/sample.webp') });
const settled = (page) => page.waitForFunction(() => document.querySelectorAll('.row').length > 0
  && ![...document.querySelectorAll('.row')].some((r) => ['pending', 'working'].includes(r.dataset.status)), null, { timeout: 60000 });

// Pagina servita via HTTP; ogni richiesta verso un host diverso da 127.0.0.1 viene bloccata e contata.
async function openHttp(baseUrl) {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const outside = [];
  const local = [];
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => { outside.push(route.request().url()); route.abort(); });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('request', (r) => { if (r.url().startsWith(baseUrl)) local.push(r.url()); });
  await page.goto(baseUrl);
  return { browser, page, outside, local };
}

test('from file:// the cutout option explains it needs the site; plain conversion still works', async () => {
  const { browser, page } = await openApp();
  try {
    await page.setInputFiles('#file-input', [await sample()]);
    await page.check('#cutout');
    await page.click('#convert');
    await page.locator('#notice:not([hidden])').waitFor();
    assert.match(await page.locator('#notice').innerText(), /Per il ritaglio apri Minimoe dal sito/);
    assert.equal(await page.locator('#convert').isEnabled(), true);
    await page.uncheck('#cutout');
    await page.click('#convert');
    await settled(page);
    assert.equal(await page.locator('.row[data-status="done"]').count(), 1);
  } finally { await browser.close(); }
});

test('over HTTP with the model download blocked: clear error, retry possible, plain conversion intact', async () => {
  const server = await startServer();
  const app = await openHttp(server.url);
  try {
    const { page } = app;
    await page.setInputFiles('#file-input', [await sample()]);
    await page.check('#cutout');
    await page.click('#convert');
    await page.locator('#notice:not([hidden])').waitFor({ timeout: 60000 });
    assert.match(await page.locator('#notice').innerText(), /Non riesco a scaricare il modello/);
    // La nota dichiara backend, modello e dimensione prima del download (qui non c'è GPU: WASM, modello leggero da 26 MB).
    const note = await page.locator('#cutout-note').innerText();
    assert.match(note, /WASM/);
    assert.match(note, /più leggero/);
    assert.match(note, /26 MB/);
    const firstTry = app.outside.length;
    assert.ok(firstTry > 0, 'the model download should have been attempted');
    assert.equal(await page.locator('#convert').isEnabled(), true);
    await page.click('#convert');
    await page.locator('#notice:not([hidden])').waitFor({ timeout: 60000 });
    await page.waitForTimeout(500);
    assert.ok(app.outside.length > firstTry, 'a second attempt should hit the network again');
    await page.uncheck('#cutout');
    await page.click('#convert');
    await settled(page);
    assert.equal(await page.locator('.row[data-status="done"]').count(), 1);
  } finally { await app.browser.close(); await server.close(); }
});

test('cutout off over HTTP: no outside requests and the model worker is never started', async () => {
  const server = await startServer();
  const app = await openHttp(server.url);
  try {
    await app.page.setInputFiles('#file-input', [await sample()]);
    await app.page.click('#convert');
    await settled(app.page);
    assert.deepEqual(app.outside, []);
    assert.equal(app.local.some((u) => u.includes('/cutout/')), false);
  } finally { await app.browser.close(); await server.close(); }
});
