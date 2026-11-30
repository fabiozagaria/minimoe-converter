import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const DIST = pathToFileURL(path.resolve('dist/index.html')).href;
export async function openApp(opts = {}, { initScript } = {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext(opts);
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const external = [];
  page.on('request', (r) => {
    if (!/^(file|data|blob):/.test(r.url())) external.push(r.url());
  });
  try {
    await page.goto(DIST);
  } catch (e) {
    await browser.close();
    throw e;
  }
  return { browser, context, page, external };
}

import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';

// Impacchetta un modulo di src/ come IIFE con nome globale, da iniettare nella pagina.
export async function bundleModule(entry, globalName) {
  const r = await build({
    entryPoints: [entry], bundle: true, format: 'iife', globalName,
    write: false, target: 'es2022', loader: { '.wasm': 'dataurl' },
  });
  return r.outputFiles[0].text;
}
export async function fixtureB64(name) {
  return (await readFile(path.resolve('tests/fixtures', name))).toString('base64');
}
