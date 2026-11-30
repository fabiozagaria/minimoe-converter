// Web Worker: carica il modello di ritaglio con transformers.js ed esegue la segmentazione.
import { pipeline, env, RawImage } from '@huggingface/transformers';

let segmenter;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      // I file WASM di onnxruntime vengono serviti dal sito, non da una CDN.
      env.backends.onnx.wasm.wasmPaths = data.wasmPaths;
      segmenter = await pipeline('background-removal', data.modelId, {
        device: data.device,
        dtype: data.dtype,
        revision: data.revision,
        ...(data.fileName ? { model_file_name: data.fileName } : {}),
        progress_callback: (info) => {
          if (info.status === 'progress_total') {
            self.postMessage({ type: 'progress', loaded: info.loaded, total: info.total, progress: info.progress });
          }
        },
      });
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'segment') {
      const image = new RawImage(new Uint8ClampedArray(data.buffer), data.width, data.height, 4);
      const out = await segmenter(image);
      const mask = new Uint8ClampedArray(data.width * data.height);
      const channels = out.channels;
      for (let i = 0; i < mask.length; i++) mask[i] = out.data[i * channels + channels - 1];
      self.postMessage({ type: 'mask', id: data.id, width: out.width, height: out.height, buffer: mask.buffer }, [mask.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: data.id, message: String(err?.message ?? err) });
  }
};
