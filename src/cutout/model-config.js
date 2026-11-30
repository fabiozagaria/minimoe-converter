// Modelli di ritaglio. Scelta, prove e licenze in docs/cutout-model.md.

// Principale: WebGPU con supporto fp16 (Chrome su Windows con scheda dedicata).
export const MODEL = {
  id: 'onnx-community/BiRefNet_lite-ONNX',
  source: 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX',
  license: 'MIT',
  inputSize: 1024, // l'export ONNX ha ingresso fisso a 1024x1024
  dtype: 'fp16',
  sizeMB: 114.5,
};

// Ripiego senza WebGPU: BiRefNet su WASM esaurisce la memoria (std::bad_alloc), quindi si usa
// un modello leggero pensato per le persone, meno preciso sugli altri soggetti.
export const FALLBACK_MODEL = {
  id: 'Xenova/modnet',
  source: 'https://huggingface.co/Xenova/modnet',
  license: 'Apache-2.0',
  dtype: 'fp32',
  sizeMB: 25.9,
};
