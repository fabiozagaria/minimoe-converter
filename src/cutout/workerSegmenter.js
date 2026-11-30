import { MODEL, FALLBACK_MODEL } from './model-config.js';

const DOWNLOAD_ERROR = /fetch|network|could not locate|unable to|ERR_|failed to load/i;
// Se il modello per WebGPU non regge su questo computer, la prossima volta si parte direttamente dal leggero.
const FLAG = `minimoe-no-webgpu-model:${MODEL.revision}`;

const defaultWorker = () => new Worker(new URL('cutout/worker.js', document.baseURI), { type: 'module' });

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

const short = (text) => String(text).replace(/\s+/g, ' ').slice(0, 120);

// Segmentatore reale: il modello gira in un Web Worker.
// WebGPU + modello di qualità se il browser lo permette; se qualcosa va storto (non il download) si passa
// da soli al modello leggero su WASM e lo si ricorda.
export function createWorkerSegmenter({ makeWorker = defaultWorker } = {}) {
  let worker;
  let readyPromise;
  let decided;
  let progressCb = () => {};
  let fallbackCb = () => {};
  let nextId = 1;
  const pending = new Map();

  const choose = (gpu) => {
    const model = gpu ? MODEL : FALLBACK_MODEL;
    return { backend: gpu ? 'webgpu' : 'wasm', device: gpu ? 'webgpu' : 'wasm', model, sizeMB: model.sizeMB, lighter: !gpu };
  };

  // Decide backend e modello prima di scaricare, così l'interfaccia può dirlo.
  async function plan() {
    if (decided) return decided;
    const adapter = typeof navigator !== 'undefined' && navigator.gpu
      ? await navigator.gpu.requestAdapter().catch(() => null)
      : null;
    let blocked = false;
    try { blocked = Boolean(storage()?.getItem(FLAG)); } catch { /* memoria non disponibile: si prova comunque */ }
    decided = choose(Boolean(adapter?.features.has('shader-f16')) && !blocked);
    segmenter.backend = decided.backend;
    return decided;
  }

  // Ferma il worker. NON tocca readyPromise: durante l'avvio il ciclo di start() è ancora in corso e
  // azzerarlo farebbe ricaricare il modello alla chiamata successiva.
  function stopWorker() {
    worker?.terminate();
    worker = undefined;
    for (const { reject } of pending.values()) reject(new Error('Ritaglio interrotto'));
    pending.clear();
  }

  function settle(id, kind, value) {
    pending.get(id)?.[kind](value);
    pending.delete(id);
  }

  function boot(choice) {
    return new Promise((resolve, reject) => {
      worker = makeWorker();
      let booted = false;
      const fail = (raw) => {
        stopWorker();
        reject(Object.assign(new Error(raw), { raw }));
      };
      worker.onerror = (e) => {
        if (!booted) return fail(e.message || 'worker error');
        stopWorker(); // il worker è morto a modello già pronto: la prossima richiesta lo riavvia
        readyPromise = undefined;
        return undefined;
      };
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') progressCb({ loaded: data.loaded, total: data.total });
        else if (data.type === 'ready') { booted = true; resolve(); }
        else if (data.type === 'error' && data.id === undefined) fail(data.message);
        else if (data.type === 'error') settle(data.id, 'reject', new Error(data.message));
        else if (data.type === 'mask') settle(data.id, 'resolve', { width: data.width, height: data.height, data: new Uint8ClampedArray(data.buffer) });
      };
      worker.postMessage({
        type: 'init',
        modelId: choice.model.id,
        revision: choice.model.revision,
        fileName: choice.model.fileName,
        device: choice.device,
        dtype: choice.model.dtype,
        wasmPaths: new URL('cutout/ort/', document.baseURI).href,
      });
    });
  }

  // Passa al modello leggero (una volta sola). Restituisce false se è già quello in uso.
  function fallBack(raw) {
    if (decided.model === FALLBACK_MODEL) return false;
    try { storage()?.setItem(FLAG, '1'); } catch { /* pazienza: si riprova la prossima volta */ }
    stopWorker();
    decided = choose(false);
    segmenter.backend = 'wasm';
    fallbackCb({ raw });
    return true;
  }

  function start() {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
      for (;;) {
        const choice = await plan();
        try {
          await boot(choice);
          return;
        } catch (err) {
          const download = DOWNLOAD_ERROR.test(err.raw ?? err.message);
          if (!download && fallBack(err.raw)) continue; // non è la rete: si riprova col modello leggero
          throw new Error(download
            ? 'Non riesco a scaricare il modello di ritaglio. Controlla la connessione e riprova.'
            : 'Non riesco ad avviare il modello di ritaglio. Riprova, oppure ricarica la pagina.');
        }
      }
    })();
    // Se fallisce, un nuovo tentativo deve poter ricominciare da capo.
    readyPromise.catch(() => { readyPromise = undefined; });
    return readyPromise;
  }

  function request(bitmap) {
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
  }

  const segmenter = {
    id: 'worker',
    backend: 'wasm',
    plan,
    ready: start,
    onProgress(cb) { progressCb = cb; },
    onFallback(cb) { fallbackCb = cb; },
    async segment(bitmap) {
      for (;;) {
        await start();
        try {
          return await request(bitmap);
        } catch (err) {
          if (!fallBack(err.message)) {
            throw new Error(`Il ritaglio non è riuscito per questa immagine (${short(err.message)}).`);
          }
          readyPromise = undefined; // si riparte dal modello leggero
        }
      }
    },
  };
  return segmenter;
}
