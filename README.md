# Minimoe

Convertitore di immagini in **PNG ad alta definizione**, pensato per chi lavora di grafica.
È una pagina unica che si apre con un doppio clic: funziona offline e le immagini restano sul tuo computer, non vengono caricate da nessuna parte.

![Minimoe, tema chiaro](screenshots/minimoe-light.png)

## Cosa fa

- Accetta **JPG, PNG, WebP, HEIC/HEIF, BMP e GIF** (le GIF animate diventano un PNG del primo fotogramma), anche tante insieme.
- Ingrandisce con filtro **Lanczos3** (libreria `pica`) di **2x, 3x, 4x** oppure fino a una **larghezza precisa** in pixel, mantenendo le proporzioni. Si può anche rimpicciolire.
- Salva **PNG senza perdita di qualità**, con la **trasparenza** conservata e **300 DPI** nei metadati (utile per la stampa).
- Regola la nitidezza con un cursore (predefinita 20, 0 la disattiva).
- Rispetta l'orientamento EXIF: le foto da telefono escono dritte.
- Scarica i file uno per uno o tutti insieme in uno **ZIP**. I nomi sono del tipo `foto-hd.png`; se due file hanno lo stesso nome diventano `foto-hd-2.png` e così via.
- Un file rotto o non valido dà errore solo sulla sua riga, gli altri vanno avanti.
- Tema chiaro e scuro, a seconda delle impostazioni del sistema.

## Come si usa

1. Apri `dist/index.html` nel browser (Chrome, Edge o simili).
2. Trascina le immagini nella pagina oppure usa **Scegli le immagini**.
3. Scegli l'ingrandimento e, se serve, la nitidezza.
4. Premi **Converti in PNG HD**.
5. Scarica i singoli file con **Scarica** oppure tutti con **Scarica tutto (ZIP)**.

Il file `dist/index.html` non è nel repository: si genera con `npm run build` (vedi sotto).

## Limiti da conoscere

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

Il build (`build.mjs`, esbuild) impacchetta codice, stile, font Nunito e libheif in un solo `dist/index.html` di circa 2 MB, senza richieste di rete.

### Test

```bash
npm test
```

- **Unitari** (`tests/*.test.mjs`, `node --test`): scrittura dei DPI nel PNG, calcolo di dimensioni e limiti, nomi dei file, guardia sullo ZIP.
- **End-to-end** (`tests/e2e/*.spec.mjs`): aprono `dist/index.html` da `file://` in Chromium con Playwright e provano decodifica, ridimensionamento (anche trasparenza e orientamento EXIF), batch, ZIP, limiti e assenza di richieste di rete. Playwright deve essere risolvibile da Node (per esempio `npm i -D playwright` e Chromium installato): non è ancora tra le `devDependencies`.
- Le immagini di prova sono in `tests/fixtures`. Si rigenerano con `python3 tests/make-fixtures.py` (richiede Pillow). Se aggiungi `tests/fixtures/sample.heic` viene eseguito anche il test sulla vera decodifica HEIC.

### Struttura

| File | Cosa contiene |
| --- | --- |
| `src/decode.js` | Decodifica: formati nativi del browser con orientamento EXIF, HEIC/HEIF con libheif-js |
| `src/resize.js` | Ridimensionamento Lanczos3 con `pica` (senza la scorciatoia del browser, che non è Lanczos vero) |
| `src/png.js` | Codifica PNG e scrittura dei 300 DPI (chunk `pHYs`) |
| `src/plan.js` | Dimensioni di destinazione, limiti, nomi dei file |
| `src/zip.js` | ZIP con `fflate` e guardia sulla dimensione |
| `src/ui.js`, `src/main.js` | Interfaccia e flusso |
| `src/template.html`, `src/app.css`, `src/calm-theme.css` | Pagina e stile |

Le decisioni di progetto sono in `docs/superpowers/specs/` e il piano di implementazione in `docs/superpowers/plans/`.

## Crediti e licenza

- Aspetto: base del **Calm theme** di Fabio Zagaria con palette rosa e viola, font [Nunito](https://fonts.google.com/specimen/Nunito) (licenza OFL).
- Librerie: [pica](https://github.com/nodeca/pica), [libheif-js](https://github.com/catdad-experiments/libheif-js), [fflate](https://github.com/101arrowz/fflate), [esbuild](https://esbuild.github.io/).
- Licenza: MIT, vedi `LICENSE`.
