# Rimozione dello sfondo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aggiungere a Minimoe l'opzione "Rimuovi lo sfondo": ritaglio automatico con un modello AI nel browser, bordi nitidi senza aloni, editor a pennello con anteprima su sfondi diversi, export PNG trasparente ingrandito a 300 DPI.

**Architecture:** Il modello gira in un Web Worker (`transformers.js`, WebGPU o WASM) dietro un'interfaccia `Segmenter` sostituibile nei test. La pipeline pura (maschera, filtro guidato, curva di nitidezza, decontaminazione del colore, composizione) vive in moduli senza DOM, testati con immagini sintetiche. L'app resta un `dist/index.html` per conversione e ingrandimento; worker e file WASM sono file separati in `dist/cutout/`, caricati solo dal sito via HTTP.

**Tech Stack:** `@huggingface/transformers` (Apache-2.0), `onnxruntime-web` (MIT), esbuild, pica (già presente), node:test + Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-11-30-background-removal-design.md` (e quello esistente `2026-11-30-image-to-png-hd-design.md`)

## Global Constraints

- Solo licenze permissive per codice e pesi: Apache-2.0 o MIT. Niente AGPL (`@imgly/background-removal`) e niente modelli solo non commerciali (per esempio RMBG di Bria).
- Libreria `@huggingface/transformers` con `onnxruntime-web`; il task `background-removal` supporta `modnet`, `birefnet`, `isnet`, `ben`.
- WebGPU quando disponibile, altrimenti WASM; con WASM l'interfaccia dice prima di partire che è più lento.
- Sito statico su Vercel, nessun server proprio. Browser di riferimento: Chrome su Windows.
- Le immagini non lasciano mai il computer. I pesi si scaricano da Hugging Face al primo uso (fino a circa 150 MB) e restano nella cache del browser; il testo dell'app lo dice prima del download ("Scarico il modello…" con la dimensione).
- Il test "nessuna richiesta di rete" resta vero per la conversione semplice (opzione spenta). Il download dei pesi è l'unica eccezione.
- Se il modello non si scarica: messaggio chiaro, conversione semplice sempre disponibile.
- Su `file://` l'opzione mostra "Per il ritaglio apri Minimoe dal sito".
- Limiti esistenti validi: 16000 px per lato, 200 MP. Il modello lavora a circa 1024 px; la maschera di lavoro e del pennello ha lato lungo massimo 2048 px.
- Un'immagine alla volta, mai in parallelo. Si tengono il file originale e la maschera a risoluzione di lavoro; a Applica si rifà il calcolo.
- Export sempre PNG trasparente a 300 DPI. L'anteprima su sfondi non modifica il file.
- Stile Minimoe (rosa e viola, Nunito, `<dialog>` per l'editor), testi in italiano, nessun testo in maiuscolo, nessuna freccia nei link.
- I test esistenti (13 unitari, 19 e2e) restano verdi in ogni task.
- Nessun commit/push senza richiesta esplicita di Fabio nel messaggio in corso: il punto di controllo di ogni task è "tutti i test passano".

## Review Focus

- Immagine senza soggetto chiaro (maschera tutta 0 o tutta 255): niente crash, avviso "Il ritaglio potrebbe non essere riuscito" e export comunque disponibile. → Task 5.
- PNG che ha già trasparenza + ritaglio: l'alpha finale è il minimo tra quella esistente e la maschera. → Task 4.
- Immagine grande (6000x4000 `tests/fixtures/big.png`) a 2x: dimensioni corrette, nessun errore di memoria, maschera di lavoro entro 2048 px. → Task 5.
- Primo uso senza rete o download interrotto: messaggio chiaro, nuovo tentativo possibile, conversione semplice intatta. → Task 6.
- Chiudere l'editor con Esc dopo aver dipinto senza Applicare: conferma prima di scartare. → Task 7.
- Foto con orientamento EXIF 6 con ritaglio: maschera allineata all'immagine dritta. → Task 5.

---

### Task 1: Scelta del modello e licenza (spike con esito testato)

**Files:**
- Create: `scripts/try-model.mjs` (usa e getta), `docs/cutout-model.md`, `src/cutout/model-config.js`
- Test: `tests/model-config.test.mjs`

**Interfaces:**
- Produces: `export const MODEL: { id: string, dtype: 'fp16'|'q8'|'q4'|'fp32', inputSize: number, license: 'MIT'|'Apache-2.0', sizeMB: number, source: string }`.

- [ ] **Step 1: Verifica la rete.** Controlla che `huggingface.co` sia raggiungibile da questo ambiente (`curl -sI https://huggingface.co`). Se è bloccato: **fermati e chiedi a Fabio** di consentire l'host nelle impostazioni dell'ambiente; non aggirare il blocco. Senza rete il task si limita alla scelta documentale e la prova reale va fatta sul computer di Martina.
- [ ] **Step 2: Scrivi il test che fallisce** `tests/model-config.test.mjs`: `MODEL.license` è `MIT` o `Apache-2.0`; `MODEL.sizeMB <= 150`; `MODEL.inputSize` è un intero tra 512 e 1024; `MODEL.source` è un URL della scheda del modello.
- [ ] **Step 3: Run** `node --test tests/model-config.test.mjs` → FAIL (modulo mancante).
- [ ] **Step 4: Scegli il modello** con i criteri del design (generico, licenza permissiva su codice e pesi, supportato dal task `background-removal`, pesi quantizzati entro 150 MB, buono su pelo e capelli; candidati BiRefNet leggero e ISNet, MODNet solo come ripiego). Leggi la licenza sulla scheda del modello (non dalla memoria) e provala su 4 immagini (persona con capelli, prodotto, logo, animale con pelo) misurando dimensione dei pesi e tempo su WASM. Scrivi esito e prove in `docs/cutout-model.md` e implementa `src/cutout/model-config.js` con `MODEL`.
- [ ] **Step 5: Run** il test → PASS. Checkpoint.

### Task 2: Maschera, pennello, cronologia (puro)

**Files:**
- Create: `src/cutout/mask.js`
- Test: `tests/mask.test.mjs`

**Interfaces:**
- Produces: `type Mask = { width: number, height: number, data: Uint8ClampedArray }` (255 = soggetto);
  `createMask(width: number, height: number, fill?: number): Mask`;
  `resizeMask(mask: Mask, width: number, height: number): Mask` (bilineare);
  `coverage(mask: Mask): number` (quota di pixel con valore >= 128);
  `paintStroke(mask: Mask, stroke: { x: number, y: number, radius: number, softness: number, mode: 'erase' | 'restore' }): void` (in place; `softness` 0..1);
  `createHistory(initial: Mask, limit?: number): { push(m: Mask): void, undo(): Mask | null, redo(): Mask | null, canUndo(): boolean, canRedo(): boolean, current(): Mask }` (limite predefinito 20, copie dei dati).

- [ ] **Step 1: Test che falliscono** (`tests/mask.test.mjs`): `resizeMask` di 2x2 [0,255;255,0] a 4x4 mantiene 0 e 255 ai quattro angoli; `coverage(createMask(10,10,255)) === 1`, `coverage(createMask(10,10,0)) === 0`; `paintStroke` erase con `radius 3, softness 0` su una maschera piena azzera il pixel al centro e lascia 255 a distanza 10; restore su maschera vuota fa il contrario; con `softness 1` il bordo del tratto ha valori intermedi (0 < v < 255); `createHistory`: dopo `push` e modifica, `undo()` restituisce la maschera precedente e `redo()` quella nuova; con `limit 2` e 3 push, `undo()` due volte arriva alla seconda e la terza restituisce `null`.
- [ ] **Step 2: Run** `node --test tests/mask.test.mjs` → FAIL.
- [ ] **Step 3: Implementa** le funzioni in `src/cutout/mask.js` (nessun DOM). **Step 4: Run** → PASS. Checkpoint.

### Task 3: Rifinitura dei bordi (puro)

**Files:**
- Create: `src/cutout/refine.js`
- Test: `tests/refine.test.mjs`

**Interfaces:**
- Consumes: `Mask` da `src/cutout/mask.js`.
- Produces: `guidedFilter(guide: { width: number, height: number, data: Uint8ClampedArray /*RGBA*/ }, mask: Mask, radius: number, eps: number): Mask` (guida e maschera di pari dimensione);
  `sharpenMask(mask: Mask, low?: number, high?: number): Mask` (curva smoothstep sui mezzi toni, predefiniti 0.25 e 0.75);
  `decontaminate(image: RGBAImage, mask: Mask, radius?: number): RGBAImage` (restituisce RGBA con alpha = maschera e RGB dei pixel di bordo sostituito dal colore stimato del soggetto vicino; predefinito `radius` 8).

- [ ] **Step 1: Test che falliscono** (`tests/refine.test.mjs`, immagini sintetiche 64x64: quadrato rosso 32x32 su sfondo blu): `sharpenMask` su un gradiente 0..255 restituisce 0 sotto `low*255`, 255 sopra `high*255` ed è monotona; `guidedFilter` con una maschera del quadrato **spostata di 2 px** e la guida originale riporta il bordo entro 1 px da quello vero (misura la posizione del passaggio a 128 sulla riga centrale); `decontaminate` su un'immagine con bordo sfumato rosso/blu (alpha 128) produce pixel di bordo con canale blu <= 20 e rosso >= 235 (nessuna frangia blu) e lascia invariato l'interno.
- [ ] **Step 2: Run** `node --test tests/refine.test.mjs` → FAIL.
- [ ] **Step 3: Implementa.** Filtro guidato di He et al. con filtri a finestra (box) in tempo lineare sulla guida a grigi o a colori; stima del colore in primo piano con fusione sfocata dei pixel opachi vicini (Germer et al.) a scelta di chi costruisce.
- [ ] **Step 4: Run** → PASS. Checkpoint.

### Task 4: Composizione e nitidezza dopo l'ingrandimento

**Files:**
- Create: `src/cutout/compose.js`
- Modify: `src/resize.js` (nessun cambio di firma)
- Test: `tests/e2e/compose.spec.mjs`

**Interfaces:**
- Consumes: `resizeMask`, `Mask` (Task 2); `guidedFilter`, `sharpenMask`, `decontaminate` (Task 3); `resizeBitmap(bitmap: ImageBitmap, target: {width,height}, sharpen: number): Promise<HTMLCanvasElement>` (esistente).
- Produces: `composeCutout(source: ImageBitmap, mask: Mask): Promise<HTMLCanvasElement>` (alla risoluzione di `source`: maschera riportata alla sua risoluzione, ri-agganciata con il filtro guidato, resa nitida, colore decontaminato; alpha finale = minimo tra alpha esistente e maschera);
  `sharpenAlpha(canvas: HTMLCanvasElement, low?: number, high?: number): void` (riapplica la curva all'alpha dopo l'ingrandimento);
  `type Background = { type: 'checker' } | { type: 'color', value: string } | { type: 'gradient', from: string, to: string } | { type: 'image', bitmap: ImageBitmap }`;
  `drawPreview(ctx: CanvasRenderingContext2D, cutout: HTMLCanvasElement, bg: Background): void`.

- [ ] **Step 1: Test che falliscono** (Chromium, modulo impacchettato con `bundleModule`): `composeCutout` di un'immagine 40x40 rossa su blu con maschera del quadrato centrale dà alpha 255 dentro, 0 fuori, e nessun pixel con alpha > 0 e blu > 40 sul bordo; **PNG con trasparenza**: sorgente con metà sinistra già trasparente e maschera tutta 255 → la metà sinistra resta alpha 0; dopo `resizeBitmap` 4x + `sharpenAlpha` la transizione sul bordo ha al massimo 3 pixel con alpha tra 10 e 245 sulla riga centrale; `drawPreview` con `{type:'color', value:'#ff00ff'}` colora di magenta un pixel trasparente e lascia invariato uno opaco.
- [ ] **Step 2: Run** `node --test tests/e2e/compose.spec.mjs` → FAIL.
- [ ] **Step 3: Implementa** `composeCutout`, `sharpenAlpha`, `drawPreview` in `src/cutout/compose.js` (scacchiera da 16 px con due grigi dell'interfaccia).
- [ ] **Step 4: Run** → PASS. Checkpoint.

### Task 5: Segmentatore (interfaccia) e flusso nell'app

**Files:**
- Create: `src/cutout/segmenter.js`, `tests/e2e/fakeSegmenter.js`
- Modify: `src/main.js` (`convertOne`, stato delle righe), `src/ui.js` (stato "Ritagliata, da rivedere" e pulsante Ritocca), `src/template.html` (casella "Rimuovi lo sfondo")
- Test: `tests/e2e/cutout-flow.spec.mjs`

**Interfaces:**
- Consumes: `composeCutout`, `sharpenAlpha` (Task 4); `resizeMask`, `coverage` (Task 2); `decodeToBitmap`, `resizeBitmap`, `canvasToPng`, `computeTarget`, `checkLimits`, `uniqueOutputName` (esistenti).
- Produces:
  `type Segmenter = { id: string, backend: 'webgpu' | 'wasm' | 'fake', ready(): Promise<void>, onProgress(cb: (p: { loaded: number, total: number }) => void): void, segment(bitmap: ImageBitmap): Promise<Mask> }`;
  `getSegmenter(): Segmenter` (usa `globalThis.__MINIMOE_SEGMENTER__` se definito, punto d'ingresso per i test; altrimenti il segmentatore reale del Task 6);
  campi riga aggiunti: `row.mask?: Mask`, `row.cutout?: boolean`, `row.review?: boolean`, `row.warn?: string`.

Flusso: decodifica → `segment` → maschera ridotta a lato lungo <= 2048 e conservata in `row.mask` → `composeCutout` all'originale → `resizeBitmap` → `sharpenAlpha` → `canvasToPng` → stato `done` con `review: true`. Se `coverage(mask)` < 0.01 o > 0.99: `warn = "Il ritaglio potrebbe non essere riuscito"` ma l'export resta disponibile.

- [ ] **Step 1: Test che falliscono** (`cutout-flow.spec.mjs`; `fakeSegmenter.js` definisce `window.__MINIMOE_SEGMENTER__` via `addInitScript` con una maschera del rettangolo centrale): caricare `sample.webp`, spuntare `#cutout`, Converti → riga `done` con `data-review`, PNG scaricato con alpha 0 agli angoli e 255 al centro, 300 DPI; **EXIF 6**: `rotated.jpg` con il segmentatore finto dà un PNG di 40x80 con maschera allineata (centro opaco); **tutta 0** e **tutta 255**: riga `done` con avviso; **`big.png` a 2x**: completa, dimensioni 12000x8000 e maschera `row.mask` con lato lungo <= 2048 (verifica con un gancio di lettura nello script di test); con `#cutout` spento il comportamento è identico a prima.
- [ ] **Step 2: Run** `node --test tests/e2e/cutout-flow.spec.mjs` → FAIL.
- [ ] **Step 3: Implementa** `getSegmenter` (per ora solo il punto d'ingresso dei test, il resto nel Task 6), il ramo `cutout` in `convertOne`, lo stato di riga e la casella.
- [ ] **Step 4: Run** → PASS; poi `npm test` intero verde. Checkpoint.

### Task 6: Segmentatore reale in worker, build e HTTP

**Files:**
- Create: `src/cutout/worker.js`, `src/cutout/workerSegmenter.js`
- Modify: `build.mjs` (emette `dist/cutout/worker.js` e i file WASM di `onnxruntime-web` in `dist/cutout/ort/`), `src/cutout/segmenter.js`, `package.json` (dipendenze e script `test:model`)
- Test: `tests/e2e/cutout-load.spec.mjs`

**Interfaces:**
- Consumes: `MODEL` (Task 1), `Segmenter` e `getSegmenter` (Task 5), `createMask` (Task 2).
- Produces: `createWorkerSegmenter(): Segmenter` (worker con `pipeline('background-removal', MODEL.id, { dtype: MODEL.dtype, device })`, WebGPU se `navigator.gpu` altrimenti WASM, `env.backends.onnx.wasm.wasmPaths = './cutout/ort/'` per non usare una CDN, cache del browser attiva, avanzamento del download inoltrato a `onProgress`, errori come `Error` con messaggio italiano).

- [ ] **Step 1: Test che falliscono** (`cutout-load.spec.mjs`, `dist/` servito da un piccolo server statico locale, rete verso Hugging Face bloccata con `page.route`): da `file://` spuntare `#cutout` mostra "Per il ritaglio apri Minimoe dal sito" e la conversione semplice funziona; da HTTP con il download bloccato, Converti dà sulla riga un errore leggibile ("Non riesco a scaricare il modello") e un secondo tentativo è possibile; con l'opzione spenta nessuna richiesta esterna; il backend è dichiarato nella nota ("WebGPU" o "più lento: WASM").
- [ ] **Step 2: Run** `node --test tests/e2e/cutout-load.spec.mjs` → FAIL.
- [ ] **Step 3: Implementa** worker, segmentatore e modifiche al build (worker come file separato, WASM copiati, nessuna CDN). Verifica con Context7 le API di `@huggingface/transformers` e `onnxruntime-web` prima di usarle.
- [ ] **Step 4: Run** → PASS; `npm test` verde. Aggiungi `npm run test:model` (non incluso in `npm test`): prova con il modello vero e una persona con capelli se la rete lo consente, altrimenti si salta con un messaggio. Checkpoint.

### Task 7: Editor a pennello con anteprima su sfondi

**Files:**
- Create: `src/cutout/editor.js`
- Modify: `src/main.js`, `src/ui.js`, `src/template.html`, `src/app.css`
- Test: `tests/e2e/editor.spec.mjs`

**Interfaces:**
- Consumes: `paintStroke`, `createHistory`, `resizeMask` (Task 2); `composeCutout`, `drawPreview`, `Background` (Task 4); `row.mask` (Task 5).
- Produces: `openEditor(row: Row, source: ImageBitmap): Promise<{ applied: boolean, mask?: Mask }>` (`<dialog id="editor" class="calm-dialog">`: canvas con zoom e spostamento; strumenti Cancella e Ripristina; dimensione e morbidezza; Annulla e Ripeti; selettore sfondo con scacchiera, 6 colori, 2 sfumature e "Scegli un'immagine"; pulsanti Applica e Chiudi; supporto mouse e touch). **Applica** rigenera il PNG della riga con la maschera modificata, stesso `outName`, e toglie `review`.

- [ ] **Step 1: Test che falliscono** (`editor.spec.mjs`, con il segmentatore finto): dopo Converti, clic su **Ritocca** apre `#editor`; un tratto Cancella sul centro rende trasparente il pixel sotto (letto dal canvas di anteprima); Annulla lo ripristina e Ripeti lo riapplica; cambiare sfondo in "Magenta" colora l'area trasparente senza cambiare l'area opaca; **Applica** sostituisce il PNG della riga (contenuto diverso) con lo stesso nome file e la riga compare una sola volta nello ZIP; **Esc dopo aver dipinto senza Applicare** mostra la conferma e "Scarta" lascia il PNG invariato.
- [ ] **Step 2: Run** `node --test tests/e2e/editor.spec.mjs` → FAIL.
- [ ] **Step 3: Implementa** l'editor (maschera di lavoro a lato lungo <= 2048 px, cronologia di 20 passi, anteprima con `drawPreview`) e il collegamento a **Ritocca** in `ui.js`/`main.js`.
- [ ] **Step 4: Run** → PASS; `npm test` verde. Checkpoint.

### Task 8: Documentazione e verifica finale

**Files:**
- Modify: `README.md`, `docs/cutout-model.md`
- Test: `npm test`, prova manuale

- [ ] **Step 1: Aggiorna il README:** Chrome come browser di riferimento, il ritaglio funziona dal sito (non da `file://`), primo download dei pesi e dove finiscono, licenza e dimensione del modello scelto, impostazioni Vercel (Build Command `npm run build`, Output Directory `dist`).
- [ ] **Step 2: Run** `npm test` (tutto verde, nessun test saltato oltre al solo HEIC reale e al test con modello vero).
- [ ] **Step 3: Prova manuale su Chrome con WebGPU** (a cura di Martina o di Fabio): 4 immagini reali su sfondo chiaro, scuro e colorato; annota tempi e qualità in `docs/cutout-model.md`. Se non è possibile qui, dichiaralo nel rapporto finale.

---

## Self-review

- Copertura del design: obiettivi 1-2 (Task 5-6), 3 (Task 3-4), 4-5 (Task 7), 6-7 (Task 6), vincoli licenze (Task 1), `file://` e HTTP (Task 6), Chrome e documenti (Task 8).
- Firme coerenti tra task: `Mask`, `resizeMask`, `coverage`, `paintStroke`, `createHistory` (Task 2) usate nei Task 4, 5, 7; `composeCutout`, `sharpenAlpha`, `drawPreview`, `Background` (Task 4) usate nei Task 5 e 7; `Segmenter`/`getSegmenter` (Task 5) implementati nel Task 6; `MODEL` (Task 1) nel Task 6.
- Rischi segnalati: Task 1 dipende dalla rete verso Hugging Face; la prova con GPU reale non è possibile in questo container.
