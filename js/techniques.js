// Catalogo statico delle tecniche. Istruzioni operative, nessun contenuto erotico.
// guidata: si può abbinare a un protocollo della sessione guidata.
// cue: frase mostrata sotto l'anello nelle fasi di salita e di pausa.

export const CATEGORIE = [
  { id: 'controllo', label: 'Controllo' },
  { id: 'presa', label: 'Presa' },
  { id: 'ritmo', label: 'Ritmo' },
  { id: 'zone', label: 'Zone' },
  { id: 'respiro', label: 'Respiro' },
  { id: 'toy', label: 'Toy e accessori' },
];
export const LIVELLI = { base: 'Base', intermedio: 'Intermedio', avanzato: 'Avanzato' };

export const TECHNIQUES = [
  {
    id: 'start-stop', nome: 'Start-stop', categoria: 'controllo', livello: 'base', durata: '15–25 min', guidata: true,
    about: 'La base dell\'edging: ti fermi del tutto prima del punto di non ritorno e aspetti che l\'eccitazione scenda.',
    passi: [
      'Masturbati come fai di solito finché arrivi a 7–8 su 10.',
      'Togli completamente la mano. Non toccarti, non stringere.',
      'Aspetta che l\'eccitazione scenda a 4–5: di solito 30–90 secondi. L\'erezione può calare un po\', è normale.',
      'Riparti e ripeti il ciclo 3–5 volte prima di venire.',
      'Nota a che livello ti fermi: col tempo impari a farlo più vicino al limite.',
    ],
    cue: { crescita: 'Start-stop: quando ti fermo, mano via del tutto.', pausa: 'Mano lontana. Aspetta, non stringere niente.' },
  },
  {
    id: 'squeeze', nome: 'Squeeze', categoria: 'controllo', livello: 'base', durata: '15–25 min', guidata: true,
    about: 'Una pressione decisa sotto il glande abbassa l\'eccitazione e lo stimolo a eiaculare in pochi secondi.',
    sicurezza: 'Premi con decisione ma senza dolore. Non schiacciare i testicoli e non premere sull\'uretra alla base.',
    passi: [
      'Arriva a 7–8 su 10 e fermati.',
      'Metti il pollice sul frenulo, sotto il glande, e indice e medio dalla parte opposta, sul bordo del glande.',
      'Stringi con fermezza per 10–20 secondi: lo stimolo a venire deve calare.',
      'Rilascia, respira, aspetta altri 20–30 secondi e riparti.',
    ],
    cue: { crescita: 'Squeeze: a 8 stringi sotto il glande.', pausa: 'Pollice sul frenulo, stringi 10–20 secondi, poi lascia.' },
  },
  {
    id: 'edging-lungo', nome: 'Edging prolungato', categoria: 'controllo', livello: 'intermedio', durata: '30–60 min', guidata: true,
    about: 'Resti a lungo tra 6 e 8 senza fermarti del tutto: rallenti invece di staccare. Orgasmi più lunghi e più forti.',
    passi: [
      'Sali fino a 7 con calma, senza fretta.',
      'Invece di fermarti, rallenta fino a metà velocità o alleggerisci la presa: devi restare tra 6 e 8.',
      'Se sali troppo vicino al limite, stacca per qualche secondo e riprendi lento.',
      'Tieni questa zona per 20–40 minuti, poi lasciati venire.',
    ],
    sicurezza: 'Dopo sessioni molto lunghe senza venire puoi sentire pesantezza ai testicoli: passa da sola. Se è dolore vero, fermati.',
    cue: { crescita: 'Prolungato: rallenta invece di staccare, resta tra 6 e 8.', pausa: 'Alleggerisci, non serve fermarti del tutto: torna a 6.' },
  },
  {
    id: 'respiro-46', nome: 'Edging con respiro 4-6', categoria: 'respiro', livello: 'base', durata: '20–30 min', guidata: true,
    about: 'Il respiro lento abbassa la tensione e rende il punto di non ritorno più prevedibile.',
    passi: [
      'Respira col diaframma: la pancia si gonfia, il petto quasi fermo.',
      'Inspira contando fino a 4, espira contando fino a 6, per tutta la sessione.',
      'Sincronizza il movimento della mano col respiro: su all\'inspiro, giù all\'espiro.',
      'Quando sali, allunga l\'espiro invece di trattenere il fiato.',
    ],
    cue: { crescita: 'Inspira 4, espira 6. Non trattenere il fiato.', pausa: 'Espiro lunghissimo e pancia morbida.' },
  },
  {
    id: 'presa-piena', nome: 'Presa piena', categoria: 'presa', livello: 'base', durata: 'qualsiasi', guidata: true,
    about: 'Tutta la mano avvolge l\'asta: stimolo ampio e uniforme, utile per salire in modo prevedibile.',
    passi: [
      'Avvolgi l\'asta con tutta la mano, pollice in alto.',
      'Usa abbastanza lubrificante da scorrere senza attrito.',
      'Movimento lungo, dalla base fin sopra il glande.',
      'Prova a variare la pressione invece della velocità.',
    ],
    cue: { crescita: 'Presa piena, movimento lungo: varia la pressione, non solo la velocità.' },
  },
  {
    id: 'dita', nome: 'Solo dita', categoria: 'presa', livello: 'base', durata: '10–20 min', guidata: true,
    about: 'Pollice e due dita al posto della mano intera: meno stimolo, più sensibilità. Ottima per allungare la salita.',
    passi: [
      'Forma un anello con pollice, indice e medio.',
      'Lavora solo sulla parte alta dell\'asta e sul bordo del glande.',
      'Movimenti corti e leggeri: devi sentire la pelle, non stringere.',
      'Se sali troppo in fretta, scendi verso il centro dell\'asta.',
    ],
    cue: { crescita: 'Solo tre dita, movimenti corti sulla parte alta.' },
  },
  {
    id: 'rovesciata', nome: 'Presa rovesciata', categoria: 'presa', livello: 'intermedio', durata: '10–20 min', guidata: true,
    about: 'Mano girata, pollice verso il basso: cambiano i punti di pressione e il frenulo riceve uno stimolo diverso.',
    passi: [
      'Gira il polso: pollice verso i testicoli, mignolo verso il glande.',
      'Parti lento, il gesto è meno naturale e serve qualche minuto per abituarti.',
      'Concentra la pressione col palmo sul lato del frenulo.',
      'Alterna 1–2 minuti di presa rovesciata e 1–2 di presa normale.',
    ],
    cue: { crescita: 'Pollice in basso: lento, pressione col palmo sul frenulo.' },
  },
  {
    id: 'lento-veloce', nome: 'Lento-veloce', categoria: 'ritmo', livello: 'base', durata: '15–25 min', guidata: true,
    about: 'Blocchi alternati di velocità: allena il corpo a non correre verso l\'orgasmo appena accelera.',
    passi: [
      '30 secondi lentissimo: un movimento ogni due secondi.',
      '15 secondi veloce, come quando stai per venire.',
      'Torna lento. Ripeti il blocco per tutta la salita.',
      'Se nei 15 secondi veloci superi l\'8, accorciali a 10.',
    ],
    cue: { crescita: 'Trenta secondi lento, quindici veloce. Ripeti.' },
  },
  {
    id: 'onde', nome: 'A onde', categoria: 'ritmo', livello: 'intermedio', durata: '20–30 min', guidata: true,
    about: 'La velocità sale e scende con continuità, senza scalini: l\'eccitazione cresce a onde sempre più alte.',
    passi: [
      'Accelera piano per circa un minuto, fino a una velocità piena.',
      'Rallenta con la stessa gradualità per un altro minuto.',
      'A ogni onda prova a salire un poco più in alto, senza superare l\'8.',
      'Respira seguendo l\'onda: inspira mentre accelera, espira mentre rallenta.',
    ],
    cue: { crescita: 'Accelera piano per un minuto, poi rallenta per un minuto.' },
  },
  {
    id: 'frenulo-glande', nome: 'Frenulo e glande', categoria: 'zone', livello: 'intermedio', durata: '10–20 min', guidata: true,
    about: 'Le zone con più terminazioni nervose. Stimolo intenso: serve lubrificante e tocco leggero.',
    passi: [
      'Lubrifica bene: sul glande secco il tocco diventa fastidioso.',
      'Con il polpastrello del pollice fai piccoli cerchi sul frenulo, sotto il glande.',
      'Passa al bordo del glande (corona) con l\'anello di pollice e indice, movimenti corti.',
      'Palmo aperto sul glande, movimento circolare lento: solo per brevi tratti, è molto intenso.',
    ],
    cue: { crescita: 'Piccoli cerchi sul frenulo, poi il bordo del glande. Tocco leggero.' },
  },
  {
    id: 'lubrificanti', nome: 'Lubrificanti', categoria: 'toy', livello: 'base', durata: '—', guidata: false,
    about: 'Quale usare e quando. Più lubrificante di quanto pensi è quasi sempre la scelta giusta.',
    passi: [
      'A base d\'acqua: va bene con tutti i toy e i preservativi, si lava via facilmente. Si asciuga in fretta: ne aggiungi, o una goccia d\'acqua lo riattiva.',
      'Al silicone: dura a lungo, perfetto per sessioni lunghe e sotto la doccia. Non usarlo con toy in silicone: li rovina. Va bene con i preservativi in lattice.',
      'All\'olio (cocco, mandorla): scorre bene e costa poco, ma rompe i preservativi in lattice e macchia. Solo per uso da solo, senza toy in lattice.',
      'Evita saliva per sessioni lunghe (si asciuga subito) e prodotti profumati o riscaldanti se hai pelle sensibile.',
    ],
  },
  {
    id: 'prostata', nome: 'Stimolazione della prostata', categoria: 'zone', livello: 'avanzato', durata: '20–40 min', guidata: true,
    about: 'La prostata si raggiunge dall\'interno del retto, 5–7 cm verso l\'ombelico. Dà orgasmi diversi, più diffusi.',
    sicurezza: 'Unghie corte e lisce. Molto lubrificante, mai forzare: se fa male ti fermi. Solo toy con base svasata, mai oggetti che possono scivolare dentro. Igiene: vai in bagno prima, lava le mani o usa un guanto, lava il toy dopo. Se senti dolore forte o vedi sangue, smetti e senti un medico.',
    passi: [
      'Rilassati prima: doccia calda, qualche minuto di respiro lento. Un ano contratto non si apre.',
      'Massaggia l\'esterno con un dito lubrificato e aspetta che il muscolo si rilassi da solo.',
      'Entra piano con un dito (o un toy per prostata), palmo verso l\'alto.',
      'A 5–7 cm senti una zona rotonda e più compatta: premi con il polpastrello come per fare "vieni qui".',
      'Pressione costante e lenta, non movimenti rapidi. Puoi masturbarti insieme oppure no.',
    ],
    cue: { crescita: 'Pressione lenta e costante, movimento "vieni qui".', pausa: 'Fermati dentro senza muoverti, respira e rilassa l\'ano.' },
  },
  {
    id: 'senza-mani', nome: 'Senza mani, con un toy', categoria: 'toy', livello: 'intermedio', durata: '15–30 min', guidata: true, richiede: ['masturbatore', 'vibratore'],
    about: 'Un masturbatore o un vibratore fa il lavoro: tu ti concentri su respiro e sensazioni.',
    passi: [
      'Scegli il toy e lubrificalo con un lubrificante compatibile col materiale.',
      'Fissa il toy (cuscino, ventosa, tra le cosce) o tienilo fermo e muovi il bacino.',
      'Con i vibratori parti dall\'intensità più bassa sul frenulo o sul perineo.',
      'Negli stop spegni o togli il toy: senza stimolo l\'eccitazione scende più in fretta.',
    ],
    cue: { crescita: 'Lascia lavorare il toy, muovi il bacino.', pausa: 'Toy spento o fuori. Respira.' },
  },
  {
    id: 'anello', nome: 'Anello fallico', categoria: 'toy', livello: 'intermedio', durata: 'massimo 20–30 min', guidata: true, richiede: ['anello'],
    about: 'Trattiene il sangue nel pene: erezione più dura e più duratura, sensibilità che cambia.',
    sicurezza: 'Massimo 20–30 minuti, poi toglilo. Mai dormirci. Toglilo subito se senti dolore, intorpidimento o vedi il pene freddo o bluastro. Meglio anelli regolabili o in silicone morbido, che si tolgono anche in erezione.',
    passi: [
      'Mettilo a pene morbido o mezzo eretto, con lubrificante.',
      'Alla base dell\'asta, oppure dietro i testicoli se il modello lo prevede.',
      'Deve essere aderente, non stretto: devi poter infilare un dito.',
      'Imposta un timer di 20 minuti prima di iniziare.',
    ],
    cue: { crescita: 'Anello: controlla il tempo, massimo 20–30 minuti.' },
  },
  {
    id: 'rovinato', nome: 'Orgasmo rovinato', categoria: 'controllo', livello: 'avanzato', durata: '—', guidata: true,
    about: 'Smetti ogni stimolo nell\'istante in cui l\'eiaculazione parte: lo sperma esce, ma le contrazioni sono deboli. Allena il riconoscimento del punto di non ritorno.',
    passi: [
      'Fai edging come al solito, con 2–3 stop.',
      'Nel finale, appena senti che è partito il riflesso e non puoi più fermarlo, togli la mano del tutto.',
      'Non toccarti finché non è finito.',
      'Annota com\'è andata: serve a capire con precisione dov\'è il tuo limite.',
    ],
    sicurezza: 'Non è dannoso, ma il piacere è volutamente basso e la voglia resta. Non sostituisce un orgasmo pieno: usalo ogni tanto, non sempre.',
    cue: { crescita: 'Nel finale togli la mano appena parte.' },
  },
  {
    id: 'trattenuta', nome: 'Eiaculazione trattenuta', categoria: 'controllo', livello: 'avanzato', durata: '—', guidata: false,
    about: 'Provare l\'orgasmo con meno eiaculazione, rilassando il pavimento pelvico e respirando nel momento del riflesso. Richiede mesi di pratica.',
    passi: [
      'Prerequisito: Kegel e reverse Kegel regolari e un edging controllato.',
      'Vicino al limite, rallenta e rilassa completamente il pavimento pelvico invece di stringere.',
      'Respira lungo: espira mentre il riflesso sale.',
      'Molti ottengono un orgasmo con poca o nessuna eiaculazione solo dopo molte prove: non forzare.',
    ],
    sicurezza: 'Non premere sul perineo e non stringere il pene per bloccare lo sperma: può spingerlo nella vescica (eiaculazione retrograda). Se fa male, o se l\'urina dopo è torbida spesso, smetti e parlane col medico.',
  },
  {
    id: 'reverse-kegel', nome: 'Reverse Kegel in salita', categoria: 'respiro', livello: 'intermedio', durata: '15–25 min', guidata: true,
    about: 'Mentre sali rilassi attivamente il pavimento pelvico: la tensione accumulata è ciò che fa partire l\'eiaculazione prima del previsto.',
    passi: [
      'Prima prova a vuoto: una spinta leggera verso il basso, come per far uscire l\'ultima goccia di pipì.',
      'Durante la salita, ogni volta che passi un livello fai un reverse Kegel di 3–5 secondi.',
      'Controlla glutei, cosce e addome: tutto morbido.',
      'Vicino all\'8, un reverse Kegel con espiro lungo ti fa guadagnare tempo.',
    ],
    cue: { crescita: 'A ogni livello un reverse Kegel: spingi piano verso il basso.', pausa: 'Reverse Kegel e espiro lungo, tutto morbido.' },
  },
];

export const techById = id => TECHNIQUES.find(t => t.id === id) || null;
export const GUIDED_TECHS = TECHNIQUES.filter(t => t.guidata);

// Tecniche che l'algoritmo può proporre da solo: niente livello avanzato e niente toy che non hai,
// a meno che tu non le abbia già usate. Scegliendo a mano restano tutte disponibili.
export function suggestableTechIds(sessions, toys = []) {
  const used = new Set(sessions.map(s => s.techniqueId).filter(Boolean));
  const owned = new Set(toys.filter(t => t.attivo !== false).map(t => t.tipo));
  return GUIDED_TECHS.filter(t => used.has(t.id) || (t.livello !== 'avanzato' && (!t.richiede || t.richiede.some(x => owned.has(x))))).map(t => t.id);
}
