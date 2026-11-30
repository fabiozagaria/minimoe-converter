# Minimoe: rimozione dello sfondo (design)

## Intento

Martina, grafica, usa Minimoe per convertire e ingrandire immagini. Ora vuole anche **ritagliare il soggetto togliendo lo sfondo**, per avere un PNG trasparente da mettere su sfondi e scenari diversi.

Le sue parole: ritagli **puliti, di qualsiasi genere di soggetto**. Non serve la perfezione al 100% su texture "nervose" come pelo e capelli, ma il risultato deve essere **ben chiaro e nitido**. Dove la texture è complicata deve poter **sistemare a mano**.

Perché: lavora per clienti; un ritaglio con aloni o bordi sporchi si vede appena il soggetto finisce su un altro sfondo. Le immagini dei clienti non devono uscire dal suo computer.

## Obiettivi

1. Opzione **"Rimuovi lo sfondo"** nel flusso esistente (decodifica, ritaglio, ingrandimento Lanczos, PNG a 300 DPI). Funziona in batch, con HEIC/EXIF, limiti dimensionali e ZIP già presenti.
2. Ritaglio automatico con un **modello AI che gira nel browser**, adatto a qualsiasi tipo di soggetto (persone, prodotti, animali, oggetti, loghi).
3. **Bordi nitidi e senza aloni**: la maschera viene rifinita con l'immagine originale come guida e dai bordi si tolgono i residui di colore del vecchio sfondo.
4. **Editor per immagine** ("Ritocca"): pennello per cancellare e ripristinare, con zoom, annulla e ripeti.
5. **Anteprima su sfondi diversi** dentro l'editor: scacchiera, colori pieni, sfumature e una foto caricata da Martina. Serve solo a controllare il ritaglio; il file esportato resta un PNG trasparente.
6. Le immagini **non lasciano mai il computer**. Si scaricano soltanto i pesi del modello, una volta, poi restano in cache.
7. L'interfaccia non si blocca durante l'elaborazione (il modello gira in un Web Worker) e mostra l'avanzamento.

## Non-obiettivi

- Nessun servizio online o API a pagamento.
- Nessun video, nessuna scelta di "quale soggetto" ritagliare quando ce n'è più d'uno (si ritaglia ciò che il modello considera in primo piano; il pennello copre il resto).
- Nessuna sostituzione dello sfondo nel file esportato (l'esportazione è sempre trasparente).
- Nessuna gestione del profilo colore oltre a quella già dichiarata (sRGB).

## Anti-obiettivi (falliti anche se "funziona")

- Aloni o frange del colore del vecchio sfondo quando il soggetto viene messo su un altro sfondo.
- Bordi a gradini o sfocati dopo l'ingrandimento.
- Le immagini inviate a un server senza che Martina lo sappia.
- Interfaccia congelata per decine di secondi.
- Promettere ancora "funziona offline da file" quando per il primo uso serve scaricare il modello: il testo dell'app e il README vanno aggiornati.
- Rompere la conversione semplice: senza l'opzione attiva tutto si comporta come oggi e i test esistenti restano verdi.

## Vincoli

- Solo licenze permissive per codice **e pesi**: Apache-2.0 o MIT. Niente AGPL (`@imgly/background-removal` è AGPL-3.0, scartato) e niente modelli solo non commerciali (per esempio RMBG di Bria). La licenza del modello scelto va letta sulla sua scheda e annotata nel README.
- Libreria: `@huggingface/transformers` (Apache-2.0) con `onnxruntime-web` (MIT). Il suo task `background-removal` supporta le architetture `modnet`, `birefnet`, `isnet`, `ben`.
- WebGPU quando disponibile, altrimenti WASM. Nel secondo caso è più lento: l'interfaccia deve dirlo, non fingere velocità.
- Il progetto è pubblicato su Vercel come sito statico: niente server proprio.
- Limiti già esistenti (16000 px per lato, 200 MP) restano validi. Il modello lavora a risoluzione ridotta (circa 1024 px), quindi la maschera va riportata alla risoluzione dell'immagine.
- Il test "nessuna richiesta di rete" resta vero per la conversione semplice. Il caricamento del modello è l'unica eccezione e deve essere esplicito (stato "Scarico il modello…" con dimensione).
- Se il modello non è scaricabile (primo uso senza rete), messaggio chiaro; conversione semplice sempre disponibile.
- Stile: rosa e viola di Minimoe, Nunito, `<dialog>` per l'editor, nessun testo in maiuscolo né frecce nei link.

## Approcci considerati

- **A. Modello AI nel browser con `transformers.js` + rifinitura dei bordi + editor a pennello. SCELTO** (Martina ha detto "vai con la A"). Privato, nessun costo per immagine, qualità buona su soggetti generici. Costo: primo download di decine di MB e tempi lunghi su computer senza WebGPU.
- B. Servizio online (remove.bg o simili): qualità alta e poco lavoro, ma le immagini dei clienti escono dal computer, si paga per immagine e serve un server. Scartato.
- C. `@imgly/background-removal`: la più semplice, ma AGPL-3.0 imporrebbe la stessa licenza a tutta Minimoe. Scartato.
- D. Metodi classici (bacchetta magica, chroma key): funzionano solo su sfondi uniformi, non su "qualsiasi genere". Eventualmente un domani come strumento di ritocco, non come base.

## Come funziona (decisioni mie, da verificare in lettura)

**Flusso.** Casella "Rimuovi lo sfondo" accanto alle opzioni. Con "Converti in PNG HD" ogni riga passa da: lettura, ritaglio, rifinitura, ingrandimento, PNG. Lo stato della riga diventa "Ritagliata, da rivedere" con un pulsante **Ritocca**. Dall'editor, **Applica** rigenera il PNG con la maschera modificata.

**Ordine delle operazioni.** Il ritaglio si fa sull'immagine originale, la rifinitura a risoluzione di lavoro, l'ingrandimento dopo, sull'immagine già con alpha (il ridimensionamento già gestisce l'alpha senza aloni, ed è coperto da test). Il pennello modifica la maschera, non l'immagine.

**Rifinitura dei bordi.** Filtro guidato dall'immagine originale per allineare la maschera ai contorni reali, curva di contrasto sui mezzi toni per la nitidezza, stima del colore in primo piano nei pixel di bordo per eliminare le frange. Tecniche e parametri sono lasciati a chi costruisce, a patto di rispettare gli anti-obiettivi.

**Modello.** Da scegliere con questi criteri: generico (non solo ritratti), licenza permissiva sia per il codice sia per i pesi, supportato da `transformers.js`, pesi quantizzati abbastanza piccoli da scaricare in tempi ragionevoli, buoni risultati su pelo e capelli. Candidati: BiRefNet in versione leggera, ISNet generico; MODNet solo come ripiego perché pensato per i ritratti. Va deciso provando alcune immagini (persona con capelli, prodotto su sfondo, logo, animale con pelo) e annotando dimensione, tempi e licenza.

**Anteprima.** Nell'editor, sfondo selezionabile: scacchiera, 6 colori pieni, 2 sfumature, "Scegli un'immagine". Cambiare sfondo è istantaneo e non modifica il file.

**Pennello.** Cancella, ripristina, dimensione e morbidezza regolabili, zoom e spostamento, annulla/ripeti. Funziona con mouse e touch.

## Come si verifica

- **Senza il modello vero** (test veloci e deterministici): il segmentatore è dietro un'interfaccia `segment(bitmap) -> maschera` sostituibile in test. Immagini sintetiche (quadrato rosso su blu, bordi sfumati) verificano: maschera applicata come alpha, assenza di frange blu sui bordi dopo la decontaminazione, nitidezza dei bordi dopo l'ingrandimento, operazioni del pennello e annulla/ripeti, anteprima sugli sfondi, errore leggibile se il modello non si scarica, conversione semplice invariata.
- **Con il modello vero**: prova separata, non eseguita ad ogni `npm test`, con una piccola raccolta di immagini reali valutata a occhio su sfondo chiaro, scuro e colorato.
- Tutti i test esistenti devono restare verdi.

## Lasciato a chi costruisce

Scelta del modello (con i criteri sopra), dove ospitare i pesi (scaricarli da Hugging Face al primo uso e metterli in cache, oppure ospitarli con il sito), dettagli di rifinitura e di worker, layout dell'editor, testi in italiano nello stile di Minimoe, aggiornamento di README e delle note nell'interfaccia.

## Scelte prese dopo la lettura del revisore (mie, da verificare)

1. **Dove gira.** Il ritaglio funziona dal sito pubblicato su Vercel (HTTP), perché `transformers.js` e `onnxruntime-web` caricano file `.wasm` e `.mjs`, usano un worker e la cache del browser, cose fragili o inutilizzabili da `file://`. Il file `dist/index.html` aperto con doppio clic continua a fare conversione e ingrandimento; l'opzione "Rimuovi lo sfondo" lì mostra "Per il ritaglio apri Minimoe dal sito". README e note nell'interfaccia vanno aggiornati di conseguenza.
2. **Pesi del modello.** Scaricati da Hugging Face al primo uso e tenuti nella cache del browser. Hugging Face vede solo la richiesta dei pesi (indirizzo IP incluso), mai le immagini. Il testo dell'app lo dice chiaramente prima del download. Se Martina non lo accetta, si passa ai pesi ospitati insieme al sito.
3. **Revisione e download.** Il PNG ritagliato è scaricabile subito, anche nello ZIP, con l'etichetta "Ritagliata, da rivedere". Dopo **Applica** il file della riga viene sostituito sul posto con lo stesso nome. La maschera modificata vive solo in memoria: se la riga viene tolta o la pagina ricaricata si perde. Per risparmiare memoria si tengono il file originale e la maschera a risoluzione di lavoro, e a **Applica** si rifà il calcolo.
4. **Risoluzione della maschera e bordi.** Il pennello lavora sulla maschera a risoluzione di lavoro (lato lungo massimo 2048 px, per tenere fluido l'editor). Ad **Applica** la maschera viene riportata alla risoluzione dell'originale e ri-agganciata ai contorni veri con il filtro guidato. Dopo l'ingrandimento si riapplica la stessa curva di contrasto all'alpha, così i bordi restano netti e non sfocati.
5. **Elaborazione.** Un'immagine alla volta (niente parallelismo) per non esaurire la memoria.

## Risposta di Martina sul suo computer

Ryzen 5, scheda RTX 3050, Windows 11. Non ha detto quanto sono grandi le sue immagini più pesanti né quale browser usa.

Decisioni che ne derivano (mie, da verificare):

6. **Target di qualità.** Si punta a un modello di classe BiRefNet (versione leggera o quantizzata), eseguito con **WebGPU** su Chrome o Edge. Budget per i pesi: fino a circa 150 MB una tantum. Obiettivo: pochi secondi per immagine su questa macchina. Il candidato più grande si prova solo se entra nella memoria video della scheda (una 3050 portatile può avere 4 GB); in caso contrario si ripiega sulla versione leggera.
7. **Se WebGPU manca** (altro browser o altro computer), si ricade su WASM: più lento, e l'interfaccia lo dice prima di partire invece di sembrare bloccata.
8. **Immagini grandi.** Il modello lavora comunque a circa 1024 px, quindi la dimensione dell'immagine incide sulla rifinitura e sul ridimensionamento, non sull'AI. Si assume di default fino a circa 6000 px per lato; i limiti già esistenti (16000 px, 200 MP) restano.
9. **Browser di riferimento: Chrome** (risposta di Martina, "usa chrome"), su Windows. Lo dicono README e interfaccia. WebGPU è il percorso principale; Edge funziona allo stesso modo, gli altri browser ricadono su WASM.
10. **Verifica.** Nel container dei test non c'è una GPU: i test automatici usano il segmentatore finto (e, per la parte con il modello vero, WASM). La velocità e la qualità su WebGPU vanno provate a mano su Chrome con la RTX 3050 di Martina, e il risultato annotato nel README.

## Aggiornamento durante la realizzazione (Task 6)

Il ripiego WASM con BiRefNet non funziona: l'inferenza finisce in `std::bad_alloc` e l'ingresso del modello è fisso a 1024 px (prova in `docs/cutout-model.md`). Quindi la decisione 7 cambia: **senza WebGPU (o senza fp16) si usa un modello leggero, MODNet (Apache-2.0, 26 MB), pensato per le persone e meno preciso sugli altri soggetti**, e l'interfaccia lo dice prima del download. Con WebGPU resta BiRefNet lite fp16. Questo ripiego è stato verificato con il modello vero; il percorso WebGPU no, perché qui non c'è una GPU.

## Aggiornamento dopo la prova sul computer di Martina

Sul suo computer (Chrome, Windows, RTX 3050) il modello ufficiale BiRefNet lite su WebGPU fallisce con `Too many storage buffers in shader. Current: 17, Max is 16`. Quindi: il modello principale diventa una versione riscritta per WebGPU (`jiabins0303/birefnet-lite-1024-webgpu`, MIT, fissata a un commit), e se anche questa non regge, o se la segmentazione fallisce per un motivo diverso dalla rete, l'app **passa da sola** al modello leggero su WASM e se lo ricorda. Dettagli e prove in `docs/cutout-model.md`.
