// Modelli di ritaglio. Scelta, prove e licenze in docs/cutout-model.md.
// Entrambi sono fissati a un commit preciso: i pesi sono di terzi e non devono cambiare di nascosto.

// Principale: WebGPU con supporto fp16 (Chrome su Windows con scheda dedicata).
// L'export ufficiale di BiRefNet lite (onnx-community) su WebGPU fallisce con "Too many storage buffers
// in shader" (visto sul computer di Martina, RTX 3050): questa è la stessa rete con i nodi Split/Concat
// troppo larghi riscritti, pesi invariati (MIT, pesi fp16 già dentro il file model_fp16.onnx).
export const MODEL = {
  id: 'jiabins0303/birefnet-lite-1024-webgpu',
  revision: '1ad01cef0f4101a285c5a3e0bd7f15597d93403f',
  source: 'https://huggingface.co/jiabins0303/birefnet-lite-1024-webgpu',
  license: 'MIT',
  inputSize: 1024, // ingresso fisso a 1024x1024
  dtype: 'fp32', // gli ingressi/uscite restano float32; i pesi sono fp16 nel file indicato qui sotto
  fileName: 'model_fp16',
  sizeMB: 114.8,
};

// Ripiego senza WebGPU, o se il modello principale non regge: un modello leggero pensato per le persone.
// BiRefNet su WASM esaurisce la memoria (std::bad_alloc).
export const FALLBACK_MODEL = {
  id: 'Xenova/modnet',
  revision: 'fa2fa546052fba4c08921230a26cc69a333fca12',
  source: 'https://huggingface.co/Xenova/modnet',
  license: 'Apache-2.0',
  dtype: 'fp32',
  sizeMB: 25.9,
};
