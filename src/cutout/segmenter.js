import { createWorkerSegmenter } from './workerSegmenter.js';

// Interfaccia del segmentatore: dato un ImageBitmap restituisce una maschera (255 = soggetto).
//   { id, backend: 'webgpu' | 'wasm' | 'fake', ready(): Promise<void>,
//     plan?(): Promise<{ backend, sizeMB }>,               // facoltativo: dichiara backend e peso prima del download
//     onProgress(cb: ({ loaded, total }) => void): void, segment(bitmap): Promise<Mask> }
// I test iniettano un segmentatore finto con globalThis.__MINIMOE_SEGMENTER__.
let shared;

export function getSegmenter() {
  if (globalThis.__MINIMOE_SEGMENTER__) return globalThis.__MINIMOE_SEGMENTER__;
  if (location.protocol === 'file:') {
    throw new Error('Per il ritaglio apri Minimoe dal sito: da un file sul computer il modello non può partire.');
  }
  shared ??= createWorkerSegmenter();
  return shared;
}
