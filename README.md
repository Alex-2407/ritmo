# Ritmo

Diario personale cifrato: sessioni, sessione guidata adattiva, Kegel, benessere, salute, idee, statistiche, calorie e trofei.
Web app installabile (PWA) per iPhone e PC, senza build e senza dipendenze.

## Sicurezza in breve

- I dati sono cifrati nel browser con AES-256-GCM e una chiave ricavata dalla passphrase (PBKDF2-SHA256, 600.000 iterazioni).
- Restano in IndexedDB solo cifrati. La sincronizzazione carica la stessa busta cifrata in un repository GitHub **privato e separato** (`ritmo-dati`).
- Il token GitHub resta sul dispositivo, cifrato con la stessa chiave.
- Il sito che ospita il codice non contiene dati. Non mettere mai `data/vault.json` in questo repository.
- Se perdi la passphrase, i dati non si recuperano.

## Pubblicazione

1. Repository `ritmo` (questo codice) → Settings → Pages → Deploy from branch → `main` / root.
   Con un repository privato GitHub Pages richiede GitHub Pro, gratuito con il GitHub Student Developer Pack.
   In alternativa Cloudflare Pages collegato al repository privato (il file `_headers` vale lì).
2. Repository **privato** `ritmo-dati`, vuoto.
3. Token: Settings → Developer settings → Fine-grained tokens → Only select repositories: `ritmo-dati` → Repository permissions → Contents: Read and write.
4. iPhone: apri l'indirizzo in Safari → Condividi → Aggiungi alla schermata Home.

## Struttura

- `js/crypto.js`, `js/vault.js`, `js/db.js`: cifratura e archivio
- `js/sync.js`: GitHub Contents API, unione per record (vince l'`updatedAt` più recente)
- `js/algo.js`: Thompson sampling sui protocolli, pausa ideale, correlazioni, calorie (MET del Compendium), Kegel, trofei
- `js/v-*.js`: schermate
- `sw.js`: cache offline

Quando modifichi i file, aumenta `VERSION` in `sw.js`.
