# Image to PNG HD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un unico `dist/index.html` offline che converte JPG/PNG/WebP/HEIC/HEIF/BMP/GIF in PNG lossless ingranditi con Lanczos, 300 DPI nei metadati.

**Architecture:** Sorgenti ES module in `src/`, bundle con esbuild in un solo HTML (JS, CSS, font Nunito e wasm libheif incorporati). Nessuna rete a runtime. Logica pura (target, limiti, PNG/DPI, nomi) separata dal DOM per poterla testare con `node:test`; il flusso completo si verifica con Playwright su `file://`.

**Tech Stack:** esbuild, pica, libheif-js (wasm-bundle), fflate, @fontsource-variable/nunito, node:test, Playwright (già installato nell'ambiente: `require('playwright')`, non reinstallare).

**Spec:** `docs/superpowers/specs/2026-11-30-image-to-png-hd-design.md`

## Global Constraints

- Offline e nessun upload: zero `fetch`/richieste esterne a runtime; l'HTML deve funzionare da `file://`.
- Output PNG lossless, trasparenza preservata, 300 DPI (chunk `pHYs` = 11811 pixel/metro).
- Ingrandimento 2x / 3x / 4x oppure larghezza in px, proporzioni mantenute.
- Ridimensionamento Lanczos3 con `pica` (mai interpolazione bilineare del canvas).
- Limite: oltre 16000 px per lato o 200 MP si avvisa e si propone un fattore minore.
- Nome file di output `nome-hd.png`; avviso visibile che il profilo ICC non è conservato (sRGB); GIF animate: primo frame.
- Calm theme: Nunito locale (`@fontsource-variable/nunito`), variabili `--calm-*`, chiaro/scuro dal sistema, `<dialog>` per i modali, niente testo maiuscolo né frecce nei link. Il sorgente è `docs/calm-theme/calm-theme.css` del repo `fabiozagaria/turni-elisa` (da collegare con `add_repo`); se non accessibile, ricreare il tema dalle specifiche e dirlo.
- Verificare le API di pica, libheif-js e fflate con Context7 prima di usarle.
- Nessun commit/push senza autorizzazione esplicita di Fabio: i punti di controllo sono "tutti i test passano", non commit.

## Review Focus

- JPG con orientamento EXIF 6/8 (foto da telefono): l'output deve essere dritto.
- File corrotto o non immagine nel batch: errore sulla sua riga, gli altri file proseguono.
- HEIC con estensione maiuscola, `.heif`, o MIME vuoto: deve essere riconosciuto.
- Due file con lo stesso nome nel batch: nomi unici nello ZIP (`foto-hd.png`, `foto-hd-2.png`).
- Sorgente enorme o target oltre i limiti: avviso con fattore massimo consigliato, nessun crash.
- PNG con trasparenza: i pixel trasparenti restano tali dopo l'ingrandimento (niente alone nero).
- Sorgente minuscola (1x1) e larghezza target minore dell'originale (riduzione): funzionano e danno dimensioni corrette.
- Apertura da `file://`: wasm e font incorporati, nessuna richiesta di rete.

---

### Task 1: Scaffold, build a file unico, guscio con Calm theme

**Files:**
- Create: `package.json`, `build.mjs`, `src/template.html`, `src/main.js`, `src/calm-theme.css` (copiato dal repo Calm), `src/app.css`, `.gitignore`
- Test: `tests/e2e/shell.spec.mjs`

**Interfaces:**
- Produces: `npm run build` genera `dist/index.html` autosufficiente; `npm test` esegue unit e e2e. `src/main.js` esporta nulla, avvia l'app al `DOMContentLoaded`.

- [ ] **Step 1: Collegare il repo del tema** con `add_repo` (`fabiozagaria/turni-elisa`, read), copiare `docs/calm-theme/calm-theme.css` in `src/calm-theme.css`. Se negato, scrivere il tema dalle specifiche e annotarlo nel report.
- [ ] **Step 2: Test fallito** `shell.spec.mjs`: apre `file://…/dist/index.html` con Playwright, asserisce titolo `Image to PNG HD`, presenza di `#dropzone`, font `Nunito` applicato a `body` (`getComputedStyle`), nessuna richiesta di rete (`page.on('request')` filtrando `file:`/`data:`).
- [ ] **Step 3: Run** `node --test tests/e2e/shell.spec.mjs` → FAIL (nessun dist).
- [ ] **Step 4: Implementare** `build.mjs`: esbuild bundle di `src/main.js` (loader `.woff2` e `.wasm` come `dataurl`/`binary` base64, CSS incluso), scrive `dist/index.html` da `src/template.html` con JS e CSS inline. Installare le dipendenze.
- [ ] **Step 5: Run** `npm run build && node --test tests/e2e/shell.spec.mjs` → PASS.

### Task 2: PNG con DPI

**Files:**
- Create: `src/png.js`
- Test: `tests/png.test.mjs`

**Interfaces:**
- Produces: `setPngDpi(bytes: Uint8Array, dpi: number): Uint8Array` inserisce (o sostituisce) il chunk `pHYs` subito dopo `IHDR` con CRC32 corretto; `canvasToPng(canvas: HTMLCanvasElement | OffscreenCanvas, dpi = 300): Promise<Blob>`.

- [ ] **Step 1: Test** `setPngDpi inserts pHYs after IHDR`: PNG minimo 1x1 valido costruito nel test, dopo la chiamata il chunk `pHYs` esiste, vale 11811 su entrambi gli assi, unità 1, CRC valido; `replaces an existing pHYs` (un solo chunk); `throws on non-PNG input`.
- [ ] **Step 2: Run** `node --test tests/png.test.mjs` → FAIL.
- [ ] **Step 3: Implementare** `setPngDpi` con tabella CRC32 propria (pochi byte, nessuna dipendenza) e `canvasToPng` (`toBlob('image/png')` + `setPngDpi`).
- [ ] **Step 4: Run** → PASS.

### Task 3: Calcolo target, limiti, nomi

**Files:**
- Create: `src/plan.js`
- Test: `tests/plan.test.mjs`

**Interfaces:**
- Produces:
  - `computeTarget(w: number, h: number, mode: {type:'factor', value:number} | {type:'width', value:number}): {width:number, height:number}` (arrotondamento al px, minimo 1).
  - `checkLimits(width: number, height: number): {ok:true} | {ok:false, reason:string, maxFactor:number}` (16000 px per lato, 200 MP).
  - `uniqueOutputName(name: string, used: Set<string>): string` (`foto.jpg` → `foto-hd.png`, poi `foto-hd-2.png`; rimuove l'estensione originale, aggiunge al set).

- [ ] **Step 1: Test** con valori esatti: `computeTarget(1000,500,{type:'factor',value:2})` = 2000x1000; `{type:'width',value:300}` su 1000x500 = 300x150 (riduzione ammessa); `computeTarget(1,1,{type:'factor',value:4})` = 4x4; `checkLimits(16001,10)` non ok con `maxFactor`; `checkLimits(15000,15000)` non ok per i 200 MP; `uniqueOutputName('foto.JPG', set)` due volte → `foto-hd.png`, `foto-hd-2.png`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implementare** `src/plan.js`. **Step 4: Run** → PASS.

### Task 4: Decodifica (nativa + HEIC)

**Files:**
- Create: `src/decode.js`, `tests/fixtures/` (generata da `tests/make-fixtures.mjs`)
- Test: `tests/e2e/decode.spec.mjs`

**Interfaces:**
- Produces: `decodeToBitmap(file: File): Promise<ImageBitmap>`: rileva HEIC/HEIF da estensione (case-insensitive) o dai magic bytes `ftyp` + brand `heic|heix|mif1|msf1`, decodifica con libheif-js e crea l'`ImageBitmap` da `ImageData`; gli altri formati con `createImageBitmap(file, {imageOrientation:'from-image'})`. Lancia `Error` con messaggio leggibile se il file non è decodificabile.

- [ ] **Step 1: Fixture**: JPG con EXIF orientation 6, PNG con alpha, WebP, GIF a 2 frame, HEIC (generata con `heif-enc`/`magick` se presenti; altrimenti scaricare un esempio ufficiale dagli esempi libheif), file `rotto.jpg` (byte casuali).
- [ ] **Step 2: Test** (pagina di test che espone `window.__decode`): dimensioni attese per ogni fixture, JPG EXIF 6 esce con larghezza/altezza scambiate, PNG mantiene alpha=0 nei pixel trasparenti, HEIC `.HEIC` maiuscolo e senza MIME decodificano, `rotto.jpg` rigetta con messaggio.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implementare** `src/decode.js`. **Step 5: Run** → PASS.

### Task 5: Ridimensionamento Lanczos

**Files:**
- Create: `src/resize.js`
- Test: `tests/e2e/resize.spec.mjs`

**Interfaces:**
- Consumes: `computeTarget` (Task 3).
- Produces: `resizeBitmap(bitmap: ImageBitmap, target: {width:number, height:number}, sharpen: number): Promise<HTMLCanvasElement>`; `pica` con `filter:'lanczos3'`, tasselli attivi, `unsharpAmount = sharpen * 100` (sharpen 0..1, default UI 0.2), alpha preservato (`premultiply` come richiede pica, verificato con Context7).

- [ ] **Step 1: Test**: bitmap 2x2 a quadranti rossi/blu → 8x8: dimensioni esatte, centro dei quadranti dello stesso colore; PNG con metà trasparente → dopo 4x i pixel trasparenti hanno alpha 0 e nessun alone scuro ai bordi (canale RGB dei pixel a alpha>0 vicino al bordo resta nel colore sorgente ±10); sorgente 1x1 → 4x4 senza errore.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implementare**. **Step 4: Run** → PASS.

### Task 6: Interfaccia e flusso completo

**Files:**
- Modify: `src/main.js`, `src/app.css`, `src/template.html`
- Create: `src/ui.js`, `src/zip.js`
- Test: `tests/e2e/flow.spec.mjs`

**Interfaces:**
- Consumes: `decodeToBitmap`, `resizeBitmap`, `canvasToPng`, `computeTarget`, `checkLimits`, `uniqueOutputName`.
- Produces: `zipFiles(files: {name:string, blob:Blob}[]): Promise<Blob>` (fflate `zipSync`, store senza ricompressione dei PNG).

UI: dropzone (drag & drop e selezione file), selettore 2x/3x/4x/larghezza px, slider nitidezza, lista righe con stato (in attesa, in corso, pronto con dimensioni e peso, errore), pulsante scarica per riga e "Scarica tutto (ZIP)", nota ICC/sRGB sempre visibile, `<dialog>` di conferma per "Svuota lista". Elaborazione sequenziale per limitare la memoria. Avviso con `maxFactor` se `checkLimits` fallisce, e la riga resta in errore senza fermare le altre.

- [ ] **Step 1: Test e2e** (da `file://`): carica JPG EXIF6 + WebP + HEIC + `rotto.jpg` + due file con lo stesso nome; scegli 2x; attendi fine; asserisci: 5 righe pronte e 1 in errore, nomi `x-hd.png`/`x-hd-2.png`, il PNG scaricato ha dimensioni 2x, `pHYs` = 11811, il ZIP contiene i 5 file con nomi unici; con larghezza 20000 su un file → avviso con fattore massimo e nessun crash; una richiesta di rete qualsiasi fa fallire il test; nota ICC visibile.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implementare** UI e `zipFiles`, curando il Calm theme (forme morbide, movimento solo come risposta ad azione, nessun maiuscolo). **Step 4: Run** `npm test` → tutto PASS.
- [ ] **Step 5: Screenshot** con Playwright (`deviceScaleFactor: 2`) in tema chiaro e scuro, da mostrare a Fabio.

---

## Self-review

- Copertura spec: formati e decodifica (T4), fattori e larghezza (T3), Lanczos e alpha (T5), PNG/DPI (T2), batch/ZIP/nomi/limiti/ICC/errori (T3, T6), file unico offline e Calm (T1, T6), test Playwright (T1, T4–T6).
- Firme coerenti tra task (`computeTarget`, `checkLimits`, `uniqueOutputName`, `decodeToBitmap`, `resizeBitmap`, `canvasToPng`, `setPngDpi`, `zipFiles`).
