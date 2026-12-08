# Ritmo v2: documento di progetto

## Cos'è

Ritmo è una PWA personale e cifrata per tracciare e migliorare la propria vita sessuale (per ora soprattutto in solitario), pensata per un uomo adulto. Gira su iPhone (installata dalla schermata Home) e su PC, ospitata su GitHub Pages da `Alex-2407/ritmo`. I dati si sincronizzano, cifrati, nel repository privato `Alex-2407/ritmo-dati`.

La v1 funziona ma è troppo pudica nei testi e troppo anonima nella grafica. La v2 deve sembrare un'app per adulti fatta con cura: linguaggio diretto, funzioni concrete, aspetto sensuale e deciso.

## Cosa resta com'è (invarianti)

Queste parti sono testate e non vanno riscritte, solo estese:

- `js/crypto.js`: PBKDF2-SHA256 con 600.000 iterazioni, poi AES-256-GCM, IV casuale da 12 byte, parametri KDF nell'AAD.
- `js/vault.js`: un unico documento JSON cifrato in IndexedDB; record con `id` e `updatedAt`; cancellazione con tombstone `{id, deleted:true}`; `mergeData` unisce record per record (vince l'`updatedAt` più alto); `keyDate`/`previous` per gestire i cambi di passphrase.
- `js/sync.js`: GitHub Contents API su `data/vault.json` del repo privato. Il token resta sul dispositivo, cifrato.
- Sicurezza del DOM: tutto il testo dell'utente passa da `textContent` (helper `h()` in `js/util.js`). **Mai `innerHTML` con dati utente.**
- CSP in `index.html`: `script-src 'self'`, `connect-src 'self' https://api.github.com`. Nessuna libreria da CDN.
- Nessuna dipendenza e nessuna build: ES module serviti così come sono.
- Blocco automatico, sfocatura quando l'app va in background, backup cifrato.

## Tono e linguaggio

- Italiano diretto, da adulto a adulto. Le cose si chiamano col loro nome: masturbazione, eiaculazione, orgasmo, erezione, pene, glande, frenulo, prostata, periodo refrattario, edging, sex toy.
- Niente eufemismi ("stimolazione", "intimità", "momento"), niente tono da opuscolo scolastico o da app di meditazione.
- Istruzioni concrete e operative, come un buon allenatore: cosa fare, quanto a lungo, cosa notare.
- L'app **non genera contenuti pornografici**: niente racconti erotici, scene o descrizioni pensate per eccitare. I contenuti li porta l'utente (link, note, fantasie scritte da lui) e l'app li organizza e li collega ai dati.

## Grafica

Riprogettare da zero `css/app.css` e i componenti, seguendo UNA di queste direzioni (scelta nel prompt):

- **nero-rosso**: nero pieno `#0a0708`, superfici `#16100f`/`#211715`, rosso acceso `#e5233a` come colore principale, rosso scuro `#7a0f1d` per i riempimenti, testo `#f6eeee`. Titoli enormi, condensati e pesanti; molto contrasto; angoli vivi sugli elementi principali. Sensazione aggressiva e fisica.
- **nero-oro**: nero caldo `#0d0b09`, superfici `#1a1612`, oro `#c9a24b`, bordeaux `#5b1a24` come secondo colore, testo `#f3ece0`. Serif display elegante per i titoli, molto spazio, linee sottili color oro. Sensazione da club privato di lusso.
- **neon**: nero `#07060b`, magenta `#ff2d95` e viola `#8b5cff` con bagliore (box-shadow colorati), testo `#f2eefe`. Tipografia geometrica, elementi che si "accendono" al tocco. Sensazione da locale notturno.

Regole valide per tutte e tre:

- Un solo elemento memorabile per schermata: nella sessione guidata è l'anello del livello a schermo intero, che pulsa e cambia colore avvicinandosi al punto di non ritorno.
- Font inclusi nel repository (woff2 in `fonts/`, da pacchetti `@fontsource`), niente Google Fonts.
- Mobile first, area sicura dell'iPhone, pulsanti da almeno 44 px, focus visibile, `prefers-reduced-motion` rispettato.
- Grafici: un colore per serie; scale sequenziali di un solo colore; testo mai colorato col colore della serie; tooltip al tocco.
- Nome e icona sulla schermata Home restano neutri ("Ritmo"). Aggiungere in Impostazioni un'opzione "Modalità discreta" che, se attiva, sostituisce i titoli espliciti con titoli neutri nelle schermate che si vedono all'apertura.

## Funzioni nuove

### 1. Riscrittura dei testi

Rivedere tutti i testi di `js/v-*.js` e `js/algo.js` secondo la sezione "Tono e linguaggio". Esempi: "Sessione guidata" → "Sessione di edging guidata"; "Cicli di pausa" → "Volte che ti sei fermato prima di venire"; "Intensità" → "Intensità dell'orgasmo".

### 2. Libreria tecniche

Nuovo file `js/techniques.js` con un catalogo statico. Ogni tecnica ha: `id`, `nome`, `categoria` (presa, ritmo, controllo, zone, toy, respiro), `passi` (3-6 istruzioni concrete), `durata` consigliata, `livello` (base, intermedio, avanzato), `sicurezza` (se serve). Almeno queste:

- start-stop; squeeze (pressione sotto il glande per abbassare l'eccitazione); edging prolungato; edging con respirazione 4-6
- variazioni di presa (presa piena, solo dita, presa rovesciata) e di ritmo (lento-veloce, a onde); concentrazione su frenulo e glande; uso del lubrificante e differenze tra quelli a base d'acqua, di silicone e d'olio
- stimolazione della prostata, con regole di sicurezza: unghie corte, molto lubrificante, toy con base svasata, mai forzare, igiene
- sessione senza mani, con toy; anelli fallici: massimo 20-30 minuti, mai dormirci
- orgasmo "rovinato" ed eiaculazione trattenuta, spiegati in modo neutro e con i limiti
- reverse Kegel durante la salita

Nella sessione guidata, l'utente sceglie (o si fa suggerire) protocollo + tecnica. L'algoritmo Thompson sampling in `algo.js` va esteso alla coppia protocollo×tecnica, con un prior condiviso: le statistiche del singolo braccio si combinano con quelle del protocollo e della tecnica presi da soli, così l'algoritmo impara anche con pochi dati.

### 3. Libreria contenuti personale

Nuova collezione `library`: `{id, titolo, url, tipo (video, sito, audio, immagine, altro), tag[], voto 1-10, note, preferito, usi, ultimoUso}`.

- I tag li crea l'utente (chip con autocompletamento dai tag esistenti).
- **Sicurezza obbligatoria**: accettare solo URL `http:` e `https:` (con `new URL()` e controllo di `protocol`), mai `javascript:` o `data:`. I link si aprono con `target="_blank"` e `rel="noopener noreferrer"`.
- Nessuna anteprima, miniatura o richiesta di rete verso quei siti: la CSP non va allargata.
- Nel form della sessione compare il campo "Contenuto usato", che collega uno o più elementi della libreria. Le statistiche mostrano quali tag e quali elementi portano agli orgasmi più intensi.

### 4. Diario delle fantasie

Nuova collezione `fantasies`: `{id, titolo, testo, tag[], voto, stato (idea, provata con partner, solo fantasia), creata}`. Testo libero scritto dall'utente. Ricerca per testo e per tag. Si può collegare una sessione a una fantasia.

### 5. Inventario sex toy

Nuova collezione `toys`: `{id, nome, tipo (masturbatore, vibratore, anello, plug, prostata, altro), materiale, prezzo, acquistato, voto, note, pulitoIl, attivo}`.

- Nel form della sessione, il campo "Toy usati" sostituisce il chip generico "Giocattolo".
- Promemoria di pulizia dopo ogni uso, visibile in Oggi finché non lo segni come fatto.
- Statistiche per toy: utilizzi, intensità media, costo per utilizzo.
- Lista dei desideri: i toy con `attivo:false` e stato "da comprare", che sostituiscono la categoria "Acquisto" delle idee.

### 6. Statistiche e check-in nuovi

- Check-in: aggiungere "Erezione al mattino" (sì, parziale, no). Mostrarne l'andamento come indicatore di salute, con una nota: se mancano per settimane, è meglio parlarne col medico.
- Sessione: aggiungere "Tempo di recupero percepito" e "Quantità" (poca, normale, tanta) come dati soggettivi facoltativi.
- **Cosa ti porta agli orgasmi migliori**: una classifica unica che confronta l'intensità media con e senza ciascun fattore (tecnica, protocollo, toy, tag della libreria, ore di pausa, orario, sonno della notte prima, allenamento del giorno). Mostrare la differenza, il numero di casi e nessun risultato sotto i 5 casi.
- **Sfida di astinenza** facoltativa: obiettivo in giorni, serie attuale, record, e alla fine il confronto dell'intensità prima e dopo. Disattivata di default.
- Trofei nuovi per tecniche provate, toy, libreria e sfide completate, con lo stesso meccanismo di `TROPHIES` in `algo.js`.

## Dati e migrazione

- `schema: 2`. Aggiungere `library`, `fantasies` e `toys` a `COLLS` in `vault.js`. `normalize()` crea le collezioni mancanti, così i dati v1 si aprono senza perdite e la sync tra un dispositivo v1 e uno v2 non rompe niente.
- Le voci già esistenti con il chip "Giocattolo" restano valide e non vanno convertite.

## Verifica

- Test end-to-end con Playwright (Chromium) su un server locale: creazione dell'archivio, una voce per ogni tipo, sessione guidata completa, statistiche, blocco e sblocco, sync con l'API GitHub finta (route intercettata), cambio di passphrase tra due contesti. Lo script di partenza è `tests/e2e.py` (della v1): estenderlo.
- Controllare che IndexedDB e il file sincronizzato non contengano testo in chiaro.
- Controllare che un URL `javascript:alert(1)` nella libreria venga rifiutato.
- Screenshot a 390×844 e a 1280×860 per ogni schermata, da guardare prima di dire che è finito.
- Aumentare `VERSION` in `sw.js` e aggiornare l'elenco `ASSETS` con i file nuovi.

## Ordine di lavoro

1. Grafica e testi (nuovo CSS, riscrittura dei testi, modalità discreta)
2. Libreria tecniche e sessione guidata estesa
3. Inventario toy e libreria contenuti
4. Diario delle fantasie
5. Statistiche, check-in nuovi, trofei
6. Revisione di sicurezza, test, commit e push su `main` (Pages si aggiorna da solo)
