# Ritmo v3: documento di progetto

Estende la v2 (`PROGETTO.md`): invarianti, tono e grafica restano quelli. Qui solo le novità.

## Fase 1: sessione guidata a mani occupate

- **Segnali** (`js/cues.js`): su iPhone `navigator.vibrate` non esiste, quindi i cambi di fase devono arrivare anche con il suono.
  Impostazione `cues`: `suoni` (predefinita, toni sintetizzati con Web Audio), `voce` (sintesi vocale del sistema, frasi brevi da allenatore), `personale` (file audio dell'utente), `off`.
  Eventi: `prep`, `riscaldamento`, `crescita`, `sali` (a due livelli dalla soglia), `fermati`, `pausa`, `riparti`, `finale`, `fine`.
- **Voce personale**: l'utente importa file audio chiamati `<evento>-<n>.<ext>` (es. `fermati-2.m4a`). Restano solo su questo dispositivo, cifrati con la chiave dell'archivio (AES-GCM, AAD per file), non vanno nella sync. L'indice sta nei dati locali cifrati. Al cambio di passphrase i file vengono ricifrati. CSP: `media-src 'self' blob:`, nient'altro.
- **Controllo a tutto schermo**: in salita e in pausa, tocco nella metà alta del centro = +1, metà bassa = −1, pressione lunga = "sto per venire" (stop immediato). Da tastiera: frecce e barra spaziatrice. Il tastierino 1–10 resta.
- **"Sono venuto"**: pulsante in salita e in pausa; la sessione si salva con `accident: true`.
- **Soglie personali**: `personalThresholds(guided)` in `algo.js`. Sotto 4 sessioni 8/5. Con almeno 2 incidenti nelle ultime 6 la soglia scende di 1 (minimo 6); con 6 sessioni di fila senza incidenti e tutti gli stop completati sale di 1 (massimo 9). Ripartenza = soglia − 3. In Impostazioni si può fissare a mano.
- La sessione salva `peakLevel`, `climbSec` (secondi della prima salita fino alla soglia), `accident`.

## Fase 2: statistiche più oneste e controllo

- `bestFactors` aggiunge `margin` (intervallo al 95%, Welch) e `solid` (|diff| > margin). Le righe non affidabili sono attenuate e segnate.
- Sezione **Controllo** in Numeri: minuti della prima salita, stop retti, percentuale di incidenti, per periodo.
- **Qualità dell'erezione** (1–5, facoltativa) nella sessione. In Benessere la sezione "Salute dell'erezione" unisce mattino e sessioni; avviso se la media delle ultime 4 settimane cala di almeno 1 punto rispetto alle 8 precedenti (almeno 5 casi per parte).

## Fase 3: funzioni nuove

- **Protocolli personalizzati**: collezione `protocols` (`{id, name, warmup, cycles, about}`), `schema: 3`. L'algoritmo li tratta come gli altri. `mergeData` conserva anche le collezioni che non conosce, così un client più vecchio non perde dati futuri.
- **Voce rapida** in Oggi: salva una sessione con i valori tipici delle ultime dieci (mediana) e propone di completarla.
- **Sorprendimi** in Guida: coppia protocollo × tecnica dall'algoritmo, più un toy e un contenuto della libreria scelti con campionamento sulle intensità passate.
- **Sync**: parte subito anche quando l'app va in background con modifiche in sospeso. Scadenza del token inseribile in Impostazioni, con promemoria in Oggi 14 giorni prima.
- **Esportazione in chiaro** (JSON + CSV delle sessioni), solo dopo una conferma esplicita.

## Fuori dal lavoro di Claude

I contenuti pensati per eccitare (script e registrazioni per la voce personale, illustrazioni esplicite) li produce l'utente con altri strumenti: vedi `PROMPT-VOCE.md`. L'app li accoglie tramite la voce personale e la libreria.

## Verifica

Estendere `tests/e2e.py`: segnali (stub di AudioContext e speechSynthesis), tocco alto/basso e pressione lunga, "Sono venuto", soglie personali, import di un file audio e assenza dei suoi byte in chiaro in IndexedDB, ricifratura dopo il cambio passphrase, protocollo personalizzato sopravvissuto alla sync, voce rapida, sorprendimi, margini della classifica, esportazione. Screenshot a 390×844 e 1280×860. `VERSION` in `sw.js` → `ritmo-v3`.
