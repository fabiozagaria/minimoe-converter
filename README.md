# Minimoe

Convertitore di immagini in **PNG ad alta definizione**, con **rimozione dello sfondo**, pensato per chi lavora di grafica.
Funziona nel browser e le immagini restano sul tuo computer: non vengono mai caricate da nessuna parte.

![Minimoe, tema chiaro](screenshots/minimoe-light.png)

## Cosa fa

- Accetta **JPG, PNG, WebP, HEIC/HEIF, BMP e GIF** (le GIF animate diventano un PNG del primo fotogramma), anche tante insieme.
- Ingrandisce con filtro **Lanczos3** (libreria `pica`) di **2x, 3x, 4x** oppure fino a una **larghezza precisa** in pixel, mantenendo le proporzioni. Si può anche rimpicciolire.
- Salva **PNG senza perdita di qualità**, con la **trasparenza** conservata e **300 DPI** nei metadati (utile per la stampa).
- **Rimuove lo sfondo** con un modello AI che gira sul tuo computer: il soggetto resta su fondo trasparente, con bordi nitidi e senza i residui di colore del vecchio sfondo, per metterlo su sfondi e scenari diversi.
- **Ritocca a mano** dove il ritaglio non è perfetto (pelo, capelli, bordi complicati): pennello per cancellare e ripristinare, zoom, annulla e ripeti, e anteprima su sfondi diversi (scacchiera, colori, sfumature o una tua immagine). L'anteprima serve solo a controllare: il file resta trasparente.
- Regola la nitidezza con un cursore (predefinita 20, 0 la disattiva).
- Rispetta l'orientamento EXIF: le foto da telefono escono dritte.
- Scarica i file uno per uno o tutti insieme in uno **ZIP**. I nomi sono del tipo `foto-hd.png`; se due file hanno lo stesso nome diventano `foto-hd-2.png` e così via.
- Un file rotto o non valido dà errore solo sulla sua riga, gli altri vanno avanti.
- Tema chiaro e scuro, a seconda delle impostazioni del sistema.

## Come si usa

Browser di riferimento: **Chrome** su Windows.

1. Apri Minimoe dal sito (per il ritaglio serve il sito: vedi sotto).
2. Trascina le immagini nella pagina oppure usa **Scegli le immagini**.
3. Scegli l'ingrandimento, la nitidezza e, se vuoi il ritaglio, spunta **Rimuovi lo sfondo**.
4. Premi **Converti in PNG HD**.
5. Le righe ritagliate mostrano "Ritagliata, da rivedere": premi **Ritocca** per controllarle e correggerle, poi **Applica**.
6. Scarica i singoli file con **Scarica** oppure tutti con **Scarica tutto (ZIP)**.

### Dal sito o da file

- **Dal sito** (pubblicato su Vercel): tutto, ritaglio compreso.
- **Da file** (`dist/index.html` aperto con doppio clic): conversione e ingrandimento funzionano e non servono né rete né installazioni; il ritaglio no, perché il modello ha bisogno di file e di un worker che da `file://` il browser non carica. L'opzione risponde "Per il ritaglio apri Minimoe dal sito".

## Il modello di ritaglio

Il ritaglio usa `transformers.js` con onnxruntime nel browser. Il modello dipende da cosa offre il browser; l'interfaccia lo dice **prima** di scaricare:

| Browser | Modello | Peso | Licenza |
| --- | --- | --- | --- |
| Con WebGPU e fp16 (Chrome su Windows con scheda dedicata) | BiRefNet lite riscritto per WebGPU ([jiabins0303](https://huggingface.co/jiabins0303/birefnet-lite-1024-webgpu)), qualità alta, adatto a qualsiasi soggetto | circa 115 MB | MIT |
| Senza WebGPU | MODNet, più leggero e **pensato per le persone**: sugli altri soggetti è meno preciso | circa 26 MB | Apache-2.0 |

I pesi si scaricano da Hugging Face **solo la prima volta** (viene richiesto soltanto il file del modello, mai le tue immagini) e restano nella cache del browser. Scelta, licenze e prove sono in `docs/cutout-model.md`.

Perché due modelli: BiRefNet su WASM esaurisce la memoria (`std::bad_alloc`) e il suo ingresso è fisso a 1024 px, quindi senza GPU non gira. E la versione **ufficiale** di BiRefNet, su WebGPU, ha fallito sul computer di Martina (`Too many storage buffers in shader`): per questo si usa una versione riscritta per WebGPU, fissata a un commit preciso (sono pesi di terzi, con licenza MIT).

Se il modello di qualità non regge su un computer, Minimoe passa **da solo** a quello leggero, lo dice e se lo ricorda per la volta dopo. Per riprovare quello di qualità basta cancellare i dati del sito dal browser.

## Limiti da conoscere

- **Il modello di qualità su WebGPU non è stato provato da me su una GPU.** La versione ufficiale ha fallito sul computer di Martina; quella riscritta per WebGPU, che la sostituisce, va riprovata lì (memoria video, tempi, qualità su pelo e capelli). Le prove con il modello vero fatte in sviluppo sono sul modello leggero (MODNet, WASM).
- **Il ritocco non sopravvive alla pagina:** se la ricarichi o togli la riga dalla lista, le modifiche si perdono. Premendo di nuovo **Converti** dopo un ritocco, Minimoe chiede conferma prima di rifare tutto.
- **Immagini con ombre o vetri semitrasparenti:** il ritaglio le conserva, ma in quel caso i bordi dopo l'ingrandimento non vengono riaffilati.
- **Profilo colore:** il browser converte i colori in sRGB, quindi il profilo ICC originale (per esempio Adobe RGB o Display P3) non viene conservato. Per una stampa con colori calibrati può contare. Lo dice anche una nota nell'interfaccia.
- **Dimensioni massime:** al massimo 16000 px per lato e 200 megapixel in uscita. Se la richiesta li supera, la riga mostra un errore con un suggerimento (per esempio `Prova con 2x` o `larghezza massima 16000 px`).
- **ZIP grandi:** sopra circa 1,5 GB l'app non crea lo ZIP e invita a scaricare i file singolarmente o a gruppi più piccoli, perché in memoria non è affidabile.
- **Lanczos non inventa dettagli:** ingrandire una foto molto piccola la rende più grande ma non più nitida. Non c'è upscaling con intelligenza artificiale.
- **HEIC:** il percorso di decodifica HEIC (libheif, incorporato nel file) non è ancora provato su una foto reale, perché mancava un file di esempio. Il caso di errore è coperto da test, la conversione di una vera foto HEIC no.

## Sviluppo

Serve Node 22 o più recente.

```bash
npm install
```

```bash
npm run build
```

Il build (`build.mjs`, esbuild) produce:
- `dist/index.html`: app, stile, font Nunito e libheif in un solo file di circa 2 MB (conversione e ingrandimento, senza richieste di rete);
- `dist/cutout/worker.js` e `dist/cutout/ort/`: worker del ritaglio e file WASM di onnxruntime, serviti dal sito (nessuna CDN). Pesano circa 84 MB, ma ogni variante si scarica solo se serve.

### Pubblicazione su Vercel

Sito statico, nessun server. Nelle impostazioni del progetto: **Framework Preset** Other, **Build Command** `npm run build`, **Output Directory** `dist`, **Install Command** quello predefinito.

### Test

```bash
npm test
```

- **Unitari** (`tests/*.test.mjs`, `node --test`): DPI nel PNG, dimensioni e limiti, nomi dei file, guardia sullo ZIP, maschera e pennello, rifinitura dei bordi, configurazione dei modelli.
- **End-to-end** (`tests/e2e/*.spec.mjs`): aprono l'app in Chromium con Playwright, da `file://` e da un server locale. Provano decodifica, ridimensionamento, batch, ZIP, limiti, assenza di richieste di rete, composizione del ritaglio (aloni, trasparenza, nitidezza dopo l'ingrandimento), flusso del ritaglio, caricamento del modello (rete bloccata, nuovo tentativo) ed editor. Nei test il modello è sostituito da un segmentatore finto: nessun download. Playwright deve essere risolvibile da Node (per esempio `npm i -D playwright` e Chromium installato): non è ancora tra le `devDependencies`.
- Le immagini di prova sono in `tests/fixtures`. Si rigenerano con `python3 tests/make-fixtures.py` (richiede Pillow). Se aggiungi `tests/fixtures/sample.heic` viene eseguito anche il test sulla vera decodifica HEIC.

```bash
npm run test:model
```

Prova con il **modello vero** (scarica i pesi da Hugging Face, serve rete): ritratto di prova, dal segmentatore fino al PNG scaricato dall'app. Non fa parte di `npm test`. Senza WebGPU parte il modello leggero.

### Struttura

| File | Cosa contiene |
| --- | --- |
| `src/decode.js` | Decodifica: formati nativi del browser con orientamento EXIF, HEIC/HEIF con libheif-js |
| `src/resize.js` | Ridimensionamento Lanczos3 con `pica` (senza la scorciatoia del browser, che non è Lanczos vero) |
| `src/png.js` | Codifica PNG e scrittura dei 300 DPI (chunk `pHYs`) |
| `src/plan.js` | Dimensioni di destinazione, limiti, nomi dei file |
| `src/zip.js` | ZIP con `fflate` e guardia sulla dimensione |
| `src/cutout/mask.js` | Maschera, pennello, cronologia (annulla e ripeti) |
| `src/cutout/refine.js` | Filtro guidato, curva di nitidezza, pulizia dei colori sul bordo |
| `src/cutout/compose.js` | Ritaglio alla risoluzione dell'originale, nitidezza dopo l'ingrandimento, anteprima su sfondi |
| `src/cutout/segmenter.js`, `workerSegmenter.js`, `worker.js`, `model-config.js` | Segmentatore: scelta del modello, worker, download e cache dei pesi |
| `src/cutout/editor.js` | Editor a pennello con zoom e anteprima |
| `src/ui.js`, `src/main.js` | Interfaccia e flusso |
| `src/template.html`, `src/app.css`, `src/calm-theme.css` | Pagina e stile |

Le decisioni di progetto sono in `docs/superpowers/specs/` e i piani di implementazione in `docs/superpowers/plans/`.

## Crediti e licenza

- Aspetto: base del **Calm theme** di Fabio Zagaria con palette rosa e viola, font [Nunito](https://fonts.google.com/specimen/Nunito) (licenza OFL).
- Librerie: [pica](https://github.com/nodeca/pica), [libheif-js](https://github.com/catdad-experiments/libheif-js), [fflate](https://github.com/101arrowz/fflate), [esbuild](https://esbuild.github.io/), [transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0) con [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT).
- Modelli: [BiRefNet lite](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) (MIT) e [MODNet](https://huggingface.co/Xenova/modnet) (Apache-2.0).
- Licenza di questo progetto: MIT, vedi `LICENSE`.
