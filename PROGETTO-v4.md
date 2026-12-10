# Ritmo v4: Alcova

## Riassunto condiviso
- Nuova identità visiva **sensuale e scura**, da zero: il nero-rosso della v2 era solo una base.
- **Testi espliciti** e più caldi, meno da manuale. **Grafica allusiva**: luce, curve, respiro, nessun disegno del corpo.
- **Animazioni vive nella sessione guidata**, calme altrove: colore e luce che seguono fase e livello, respiro visivo in pausa, fioritura al finale. Fuori dalla sessione solo transizioni brevi e numeri che scorrono.
- **Funzioni nuove**: metronomo del ritmo con battito sonoro, sblocco con Face ID (passkey), riepilogo della settimana a storie, diario a gesti a fine sessione, luce bassa in sessione, notifiche dei trofei raccolte in una.

## Assunzioni
- L'app resta in JavaScript puro: nessuna build, nessuna libreria esterna, funziona offline. La CSP non cambia. Cifratura, sync e formato dei dati restano compatibili con la v3.
- Nessun carattere da scaricare: i titoli usano `ui-serif` (New York su iPhone e Mac, Palatino o Georgia su Windows). Il testo resta Archivo, già ospitato.
- Face ID usa le passkey con l'estensione PRF (Safari iOS 18 o superiore, Chrome recente). La passphrase resta sempre come riserva.
- Le animazioni rispettano "Riduci movimento" del sistema.

## Fuori dall'obiettivo
Illustrazioni esplicite, modalità coppia, notifiche push, widget.

## Direzione visiva
Una camera di notte: penombra color prugna, pelle calda, una candela e la luna dalla finestra.

| Token | Valore | Ruolo |
|---|---|---|
| notte | `#110b0f` | sfondo, prugna quasi nero |
| velluto | `#1a1116` → `#2e1f27` | superfici, tre livelli |
| pelle | `#f4e6e1` | testo |
| rossore | `#e4788c` | accento, salita, azioni |
| vino | `#6b1f3a` | accento profondo |
| candela | `#f0b27a` | riscaldamento, finale, trofei |
| luna | `#9aa8e0` | pausa: freddo, calma |

- **Tipografia**: titoli e numeri grandi in serif di sistema (peso 500, interlinea stretta), testo in Archivo. Niente maiuscolo, niente etichette sopra i titoli.
- **Forme**: angoli morbidi (10, 16, 26 px), pulsanti a pillola, barra di navigazione fluttuante.
- **Luce**: due aloni fissi e soffusi sullo sfondo (rossore in alto, candela in basso). Ombre lunghe e morbide.
- **Il momento memorabile** è la sessione: un'aura a tutto schermo che cambia colore con la fase (candela → rossore → luna → candela e rossore) e pulsa con il metronomo. Il resto dell'app resta quieto.

## Sessione guidata
- **Aura**: strati di gradiente radiale. Il calore segue il livello, il battito segue il metronomo. In pausa respira (4 secondi dentro, 6 fuori) in sincronia con la scritta "inspira/espira" dell'anello.
- **Metronomo**: in salita i battiti al minuto crescono con il livello (base + 7 per livello). Si ferma allo stop. Nel finale sale per un minuto. Tre andamenti: costante, a onde, a strappi. Suono a scelta: battito cardiaco, tic o muto. Si tocca in alto per accenderlo o spegnerlo.
- **Luce bassa**: abbassa la luminosità dello schermo dell'app al buio. Interruttore in sessione e nelle impostazioni.
- **Fine**: una fioritura di luce, poi il diario a gesti.

## Diario a gesti
Uno schermo con due cursori verticali, "Orgasmo" e "Piacere", da trascinare con il pollice. C'è anche l'interruttore "sei venuto prima". I pulsanti sono **Salva**, **Più dettagli** (apre il modulo completo già compilato) e **Non salvare**.

## Riepilogo della settimana
Da sei a sette schede a tutto schermo, a scorrimento automatico:
1. la settimana;
2. l'orgasmo medio rispetto alla settimana prima;
3. il momento migliore;
4. il controllo;
5. cosa ha funzionato;
6. la prossima sessione (con il pulsante Inizia).

Domenica e lunedì compare in Oggi, segnato "nuovo" finché non lo apri. È sempre raggiungibile anche da Numeri.

## Face ID
- **Attivazione** in Impostazioni: confermi la passphrase, poi crei una passkey legata al dispositivo. Dal segreto PRF della passkey si ricava, con HKDF, una chiave AES-GCM che cifra la passphrase. Su IndexedDB finiscono solo l'id della credenziale, il sale PRF e il testo cifrato.
- **Sblocco**: Face ID, poi la passkey restituisce il segreto, che decifra la passphrase e sblocca l'archivio.
- **Se la passphrase cambia** (qui o da un altro dispositivo), lo sblocco con Face ID fallisce: l'app lo disattiva e chiede di riattivarlo. Cambiare la passphrase qui lo disattiva subito.

## Registro delle decisioni
| Decisione | Alternative | Perché |
|---|---|---|
| Sensuale e scura | evolvere il nero-rosso, atletica | scelta dell'utente |
| Testi espliciti, grafica allusiva | tutto esplicito, discreta | scelta dell'utente; i disegni espliciti non sono producibili qui |
| Animazioni vive solo in sessione | ovunque, minime | scelta dell'utente: spettacolo dove serve, fluidità e batteria altrove |
| Serif di sistema | caratteri scaricati | zero byte, nessuna nuova dipendenza, New York su iPhone è già elegante |
| Face ID con PRF che cifra la passphrase | chiave dell'archivio estraibile | la chiave dell'archivio resta non estraibile; il blob cifrato vive solo sul dispositivo |
| Metronomo con WebAudio | file audio | niente file, niente rete, latenza bassa |
