import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';

const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2022',
  write: false,
  outdir: 'out',
  loader: { '.woff2': 'dataurl', '.wasm': 'dataurl' },
  legalComments: 'none',
});

const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
const template = await readFile('src/template.html', 'utf8');

// Evita che un "</script" dentro il bundle chiuda il tag inline.
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const html = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => safeJs);

await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);

// Worker del ritaglio e file WASM di onnxruntime: file separati, serviti dal sito (non da una CDN).
await build({
  entryPoints: ['src/cutout/worker.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'dist/cutout/worker.js',
  legalComments: 'none',
});
const ort = 'node_modules/onnxruntime-web/dist';
await mkdir('dist/cutout/ort', { recursive: true });
for (const variant of ['', '.jsep', '.asyncify', '.jspi']) {
  for (const ext of ['.mjs', '.wasm']) {
    const name = `ort-wasm-simd-threaded${variant}${ext}`;
    await copyFile(`${ort}/${name}`, `dist/cutout/ort/${name}`);
  }
}
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
