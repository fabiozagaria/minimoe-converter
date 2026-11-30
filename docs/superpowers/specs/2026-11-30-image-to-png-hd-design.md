# Image to PNG HD: design (versione breve)

## Intento
Martina (grafica) deve convertire immagini di vario formato in PNG ad alta risoluzione senza perdere qualità, per lavoro e stampa.

## Obiettivi
- Input: JPG, PNG, WebP, HEIC/HEIF, BMP, GIF (primo frame).
- Ingrandimento 2x / 3x / 4x oppure larghezza precisa in px (proporzioni mantenute).
- Output PNG lossless, trasparenza preservata, 300 DPI scritti nei metadati (chunk pHYs).
- Più file insieme; download singolo o ZIP.
- Si apre con doppio clic, funziona offline, nessun upload.

## Non-obiettivi
- Nessun upscaling AI (eventuale fase 2, separata).
- Niente PSD/RAW/TIFF.
- Nessun editing (ritaglio, filtri).

## Anti-obiettivi
- Mai inviare le immagini a un server.
- Mai un ingrandimento che sembri più "morbido" del necessario: Lanczos, non interpolazione bilineare del canvas.

## Approcci considerati
- A. Pagina locale con Lanczos (`pica`). SCELTO.
- B. Script Python/Pillow: escluso, richiede terminale.
- C. A + Real-ESRGAN nel browser: rimandato, più pesante e può inventare dettagli.

## Design
- Un unico `index.html` autosufficiente, generato da un piccolo build (esbuild) che incorpora librerie e font.
- Decodifica: formati nativi via `createImageBitmap` con orientamento EXIF; HEIC/HEIF via libheif (wasm) incorporato.
- Ridimensionamento: `pica` (Lanczos3, a tasselli per risparmiare memoria), nitidezza opzionale (slider, default basso).
- Codifica: canvas -> PNG, poi inserimento del chunk pHYs a 300 DPI.
- ZIP con `fflate`. Nome file: `nome-hd.png`.
- Limite dimensione: sopra circa 16000 px per lato o 200 MP si avvisa e si propone un fattore minore.
- Interfaccia: Calm theme (Nunito locale, palette acqua e salvia, tema chiaro e scuro dal sistema). I file Calm vengono dal repo `fabiozagaria/turni-elisa`, cartella `docs/calm-theme/`.
- Test: Playwright con immagini di esempio (JPG, WebP, HEIC, PNG con trasparenza), che controlla dimensioni, alpha e DPI dell'output.

## Scelte mie (da confermare)
- Profilo colore: il canvas converte in sRGB e non conserva ICC (es. Adobe RGB / Display P3). Lo segnalo nell'interfaccia.
- Le GIF animate escono come PNG del primo frame.
- Nome file di output e 300 DPI come default fisso.

## Lasciato al builder
Layout preciso, microcopy, gestione errori per file corrotti.

## Aggiornamento (richiesta di Fabio durante la realizzazione)
- Il sito si chiama **Minimoe**.
- Aspetto: palette rosa e viola e tono "carino" al posto di acqua e salvia del Calm theme (indicazione esplicita di Fabio, che prevale sul predefinito). Restano Nunito, forme morbide, movimento solo in risposta ad azioni, `<dialog>` con conferma.
- Conversione avviata dal pulsante "Converti in PNG HD".
