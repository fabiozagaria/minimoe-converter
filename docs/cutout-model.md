# Modello di ritaglio: scelta e licenza

Dati letti dalle API di Hugging Face il 2026-11-30 (campo licenza della scheda e dimensione dei file ONNX), non dalla memoria.

| Modello | Licenza | Peso ONNX | Esito |
| --- | --- | --- | --- |
| `onnx-community/BiRefNet_lite-ONNX` | MIT | 114,5 MB (fp16), 224 MB (fp32) | **Scelto** |
| `onnx-community/BiRefNet-ONNX` | MIT | 490 MB (fp16) | Troppo grande (budget 150 MB) |
| `onnx-community/BEN2-ONNX` | MIT | 219 MB (fp16) | Troppo grande |
| `Xenova/modnet` | Apache-2.0 | da 6,6 a 26 MB | Solo ritratti, non adatto a "qualsiasi genere"; ripiego possibile |
| `onnx-community/ISNet-ONNX` | **AGPL-3.0** | 44-176 MB | **Scartato**: la licenza imporrebbe l'AGPL a Minimoe |
| `briaai/RMBG-1.4` | "other" (non commerciale) | 44-176 MB | **Scartato**: uso commerciale non consentito |

## Scelta

Due modelli, in base a cosa offre il browser.

- **WebGPU con `shader-f16` (Chrome su Windows con RTX 3050): `onnx-community/BiRefNet_lite-ONNX`, fp16, 114,5 MB, ingresso 1024 px.** È il modello di qualità, adatto a "qualsiasi genere". **Non verificato qui**: nel container non c'è una GPU. Resta da provare su Chrome con la scheda di Martina (Task 8), in particolare la memoria video (una 3050 portatile può avere 4 GB).
- **Senza WebGPU: `Xenova/modnet`, Apache-2.0, 25,9 MB, lato corto 512 px.** Pensato per le persone: su altri soggetti è meno preciso, e l'interfaccia lo dice prima di scaricare.

## Perché non BiRefNet anche su WASM (verificato)

Prova in Chromium headless, backend WASM, con 16 GB di RAM libera: BiRefNet lite fp32 (224 MB) si scarica e si carica in circa 53 secondi, ma l'inferenza fallisce con `OrtRun() ... std::bad_alloc` (limite di memoria dell'heap WASM). L'export ONNX ha l'ingresso **fisso a 1024×1024** (con 768 e 512 il runtime risponde "Expected: 1024"), quindi non si può abbassare la risoluzione per farlo entrare. Il ripiego su WASM con BiRefNet non è utilizzabile.

## Prove con il modello vero

`npm run test:model` (non incluso in `npm test`: scarica i pesi da Hugging Face).

| Prova | Backend e modello | Esito |
| --- | --- | --- |
| Ritratto 360×450, solo segmentatore | WASM, MODNet | modello pronto in 5,8 s, segmentazione in 4,5 s; centro della maschera 254, angolo 0 |
| App intera: ritratto, 2x, PNG scaricato | WASM, MODNet | PNG 720×900, alpha angolo 0, alpha centro 255 |

Il runtime ONNX caricato su WASM è la variante `asyncify`. Il sito serve tutte le varianti (`dist/cutout/ort/`) per coprire anche il percorso WebGPU.

## Ancora da fare

- Provare BiRefNet lite fp16 su WebGPU e annotare tempi, memoria video e qualità su pelo e capelli (Task 8).
- Valutare MODNet su soggetti non umani (prodotto, logo, animale) per descrivere con numeri quanto è meno preciso.
