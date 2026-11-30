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

Due modelli, in base a cosa offre il browser; se il primo non regge si passa da soli al secondo.

- **WebGPU con `shader-f16` (Chrome su Windows con RTX 3050): `jiabins0303/birefnet-lite-1024-webgpu`**, MIT, 114,8 MB, ingresso 1024 px, fissato al commit `1ad01cef0f4101a285c5a3e0bd7f15597d93403f`. È la stessa rete BiRefNet lite con i pesi invariati e la topologia riscritta perché giri su WebGPU (i nodi `Split`/`Concat` troppo larghi sono spezzati; `GatherND` e `Sum` riscritti). Il README dell'autore dichiara le patch, fornisce gli script per riprodurle e le dà identiche all'originale su CPU. **Pesi di terzi**: la licenza è MIT, ma la provenienza è quella di un autore della community; per questo è fissato a un commit.
- **Senza WebGPU, o se il principale non regge: `Xenova/modnet`**, Apache-2.0, 25,9 MB, fissato a `fa2fa546052fba4c08921230a26cc69a333fca12`. Pensato per le persone: su altri soggetti è meno preciso, e l'interfaccia lo dice. Il fallimento viene ricordato (localStorage) e la volta dopo si parte direttamente da qui.

## Cosa è successo sul computer di Martina (verificato)

Con il modello ufficiale `onnx-community/BiRefNet_lite-ONNX` (fp16), su Chrome per Windows con RTX 3050, il modello si caricava ("Modello pronto") ma l'inferenza falliva:

`failed to call OrtRun(). ERROR_CODE: 1 ... shader_helper.cc:308 ... Too many storage buffers in shader. Current: 17, Max is 16`

Causa nota (microsoft/onnxruntime#21968): l'export ufficiale contiene nodi `Split` con 32 uscite e `Concat` con 1024 ingressi, che superano `maxStorageBuffersPerShaderStage`. Da qui la scelta della versione riscritta per WebGPU qui sopra. **Non ancora provata su una GPU da me**: dopo la correzione serve una nuova prova sul computer di Martina. Se anche questa non regge, l'app passa al modello leggero da sola e non perde il ritaglio.

## Perché non BiRefNet ufficiale su WASM (verificato)

Prova in Chromium headless, backend WASM, con 16 GB di RAM libera: BiRefNet lite fp32 (224 MB) si scarica e si carica in circa 53 secondi, ma l'inferenza fallisce con `OrtRun() ... std::bad_alloc` (limite di memoria dell'heap WASM). L'export ha l'ingresso **fisso a 1024×1024** (con 768 e 512 il runtime risponde "Expected: 1024"), quindi non si può abbassare la risoluzione. Anche questo è spiegato dall'autore della versione riscritta: l'export ufficiale non gira sulla GPU e ripiega sulla CPU in modo molto pesante.

## Prove con il modello vero

`npm run test:model` (non incluso in `npm test`: scarica i pesi da Hugging Face).

| Prova | Backend e modello | Esito |
| --- | --- | --- |
| Ritratto 360×450, solo segmentatore | WASM, MODNet (ripiego) | modello pronto in 5,8 s, segmentazione in 4,5 s; centro della maschera 254, angolo 0 |
| App intera: ritratto, 2x, PNG scaricato | WASM, MODNet | PNG 720×900, alpha angolo 0, alpha centro 255 |

Il runtime ONNX caricato su WASM è la variante `asyncify`. Il sito serve tutte le varianti (`dist/cutout/ort/`) per coprire anche il percorso WebGPU.

Il modello riscritto per WebGPU si carica e crea la sessione anche su WASM (15,8 s, file `onnx/model_fp16.onnx` al commit fissato): le opzioni di caricamento sono corrette. L'inferenza su WebGPU non è stata provata qui.

## Ancora da fare

- Riprovare sul computer di Martina (Chrome, RTX 3050) con il modello riscritto e annotare tempi, memoria video e qualità su pelo e capelli.
- Valutare MODNet su soggetti non umani (prodotto, logo, animale) per descrivere con numeri quanto è meno preciso.
