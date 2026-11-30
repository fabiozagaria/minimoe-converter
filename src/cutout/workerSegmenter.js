import { MODEL, FALLBACK_MODEL } from './model-config.js';

const DOWNLOAD_ERROR = /fetch|network|could not locate|unable to|ERR_|failed to load/i;

// Segmentatore reale: il modello gira in un Web Worker (WebGPU se c'è, altrimenti WASM).
export function createWorkerSegmenter() {
  let worker;
  let readyPromise;
  let decided;
  let progressCb = () => {};
  let nextId = 1;
  const pending = new Map();

  // Decide backend e modello prima di scaricare, così l'interfaccia può dirlo.
  // BiRefNet solo con WebGPU e fp16; altrimenti il modello leggero su WASM.
  async function plan() {
    if (decided) return decided;
    const adapter = typeof navigator !== 'undefined' && navigator.gpu
      ? await navigator.gpu.requestAdapter().catch(() => null)
      : null;
    const gpu = Boolean(adapter?.features.has('shader-f16'));
    const model = gpu ? MODEL : FALLBACK_MODEL;
    decided = { backend: gpu ? 'webgpu' : 'wasm', device: gpu ? 'webgpu' : 'wasm', model, sizeMB: model.sizeMB, lighter: !gpu };
    segmenter.backend = decided.backend;
    return decided;
  }

  function stop() {
    worker?.terminate();
    worker = readyPromise = undefined;
    for (const { reject } of pending.values()) reject(new Error('Ritaglio interrotto'));
    pending.clear();
  }

  function start() {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
      const choice = await plan();
      worker = new Worker(new URL('cutout/worker.js', document.baseURI), { type: 'module' });
      return new Promise((resolve, reject) => {
        const fail = (message) => {
          stop();
          reject(new Error(DOWNLOAD_ERROR.test(message)
            ? 'Non riesco a scaricare il modello di ritaglio. Controlla la connessione e riprova.'
            : 'Non riesco ad avviare il modello di ritaglio. Riprova, oppure ricarica la pagina.'));
        };
        worker.onerror = (e) => fail(e.message || 'worker error');
        worker.onmessage = ({ data }) => {
          if (data.type === 'progress') progressCb({ loaded: data.loaded, total: data.total });
          else if (data.type === 'ready') resolve();
          else if (data.type === 'error' && data.id === undefined) fail(data.message);
          else if (data.type === 'error') pending.get(data.id)?.reject(new Error(data.message));
          else if (data.type === 'mask') {
            pending.get(data.id)?.resolve({ width: data.width, height: data.height, data: new Uint8ClampedArray(data.buffer) });
            pending.delete(data.id);
          }
        };
        worker.postMessage({
          type: 'init',
          modelId: choice.model.id,
          device: choice.device,
          dtype: choice.model.dtype,
          wasmPaths: new URL('cutout/ort/', document.baseURI).href,
        });
      });
    })();
    // Se fallisce, un nuovo tentativo deve poter ricominciare da capo.
    readyPromise.catch(() => { readyPromise = undefined; });
    return readyPromise;
  }

  const segmenter = {
    id: 'worker',
    backend: 'wasm',
    plan,
    ready: start,
    onProgress(cb) { progressCb = cb; },
    async segment(bitmap) {
      await start();
      // Il modello ridimensiona comunque a circa 1024 px: inutile inviargli di più.
      const k = Math.min(1, MODEL.inputSize / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * k));
      const height = Math.max(1, Math.round(bitmap.height * k));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, width, height);
      const buffer = ctx.getImageData(0, 0, width, height).data.buffer;
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'segment', id, width, height, buffer }, [buffer]);
      });
    },
  };
  return segmenter;
}
