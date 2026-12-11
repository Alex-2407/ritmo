import { h, s, clear, uid, sheet, scale, chips, field, toggle, toast, confirmSheet, dayKey, parseDay, fmtDay, fmtDayLong, round1, fmtNum, APP_VERSION } from './util.js';
import { TROPHIES, healthDue, correlations, MIN_CORR_N, morningTrend, challengeState } from './algo.js';
import { seg } from './v-log.js';
import { icon } from './icons.js';
import { diverging, bars } from './charts.js';
import { renderToys, renderLibrary, renderFantasies } from './v-collections.js';
import { CUE_MODES, EVENTS, createPlayer, unlockAudio, importVoiceFiles, listVoice, removeVoiceFile } from './cues.js';
import { personalThresholds, erectionTrend } from './algo.js';
import { METRO_PATTERNS, METRO_SOUNDS, METRO_BASE, AMBIENTS } from './metronome.js';
import { openIntro } from './v-recap.js';
import { setHaptics } from './haptics.js';
import * as Bio from './bio.js';
import { importIllus, listIllus, removeIllus, illusUrl } from './illus.js';
import { TECHNIQUES } from './techniques.js';

const SUBS = [
  { id: 'benessere', label: 'Benessere', about: 'Check-in quotidiani e cosa muove la tua voglia' },
  { id: 'salute', label: 'Salute', about: 'Test IST, visite, note per il medico, scadenze' },
  { id: 'toy', label: 'Toy', about: 'Inventario, pulizia dopo l\'uso, lista dei desideri' },
  { id: 'libreria', label: 'Libreria', about: 'I tuoi link e contenuti, con tag e voti' },
  { id: 'fantasie', label: 'Fantasie', about: 'Il tuo diario, con tag, voti e ricerca' },
  { id: 'idee', label: 'Idee', about: 'Cose da provare, obiettivi, preferiti' },
  { id: 'trofei', label: 'Trofei', about: 'Quelli sbloccati e quelli a un passo' },
  { id: 'sicurezza', label: 'Impostazioni', about: 'Profilo, Face ID, segnali, voce, metronomo, illustrazioni, sync, backup' },
];

export function renderMore(main, App, setTitle) {
  const { sub } = App.route();
  const view = SUBS.find(x => x.id === sub);
  if (!view) {
    main.append(h('div', { class: 'rows' }, SUBS.map(x => h('button', { onclick: () => App.go(`altro/${x.id}`) },
      h('strong', null, x.label), h('span', { class: 'sub' }, x.about), h('span', { class: 'side', 'aria-hidden': 'true' }, icon('next'))))));
    return;
  }
  setTitle(view.label);
  main.append(h('a', { class: 'back', href: '#/altro' }, icon('back'), 'Altro'));
  ({ benessere, salute, toy: renderToys, libreria: renderLibrary, fantasie: renderFantasies, idee, trofei, sicurezza })[view.id](main, App);
}

// ---------- Benessere ----------
export function openCheckin(App, day = dayKey()) {
  const V = App.V;
  const ex = V.getRec('checkins', day);
  const c = ex || { id: day, day, desire: 5, energy: 6, mood: 6, stress: 4, sleep: 7, training: 'riposo', diet: 'mantenimento', alcohol: false, notes: '' };
  const date = h('input', { type: 'date', value: c.day, max: dayKey() });
  const desire = scale('Voglia', c.desire), energy = scale('Energia', c.energy), mood = scale('Umore', c.mood), stress = scale('Stress', c.stress);
  const sleep = h('input', { type: 'number', step: 0.5, min: 0, max: 16, inputmode: 'decimal', value: c.sleep });
  const training = seg([['riposo', 'Riposo'], ['pesi', 'Pesi'], ['cardio', 'Cardio'], ['entrambi', 'Entrambi']], c.training);
  const diet = seg([['deficit', 'Deficit'], ['mantenimento', 'Mantenimento'], ['surplus', 'Surplus']], c.diet);
  const alcohol = seg([[false, 'No'], [true, 'Sì']], !!c.alcohol);
  const morning = seg([[null, 'Non so'], ['si', 'Sì'], ['parziale', 'Parziale'], ['no', 'No']], c.morningErection ?? null);
  const notes = h('input', { type: 'text', value: c.notes || '', placeholder: 'Facoltativo' });
  const close = sheet('Check-in', h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      const d = date.value || dayKey();
      if (d !== c.day && ex) await V.remove('checkins', c.day);
      await V.put('checkins', { id: d, day: d, desire: desire.get(), energy: energy.get(), mood: mood.get(), stress: stress.get(), sleep: Number(sleep.value) || null, training: training.get(), diet: diet.get(), alcohol: alcohol.get(), morningErection: morning.get(), notes: notes.value.trim() });
      close(); toast('Check-in salvato'); App.refresh();
    },
  },
  field('Giorno', date), field('Erezione al mattino', morning, 'Al risveglio, senza stimolarti. È un buon indicatore della salute di vasi e ormoni.'), field('Voglia di sesso', desire), field('Energia', energy), field('Umore', mood), field('Stress', stress),
  h('div', { class: 'grid2' }, field('Ore di sonno', sleep), field('Alcol', alcohol)),
  field('Allenamento', training), field('Alimentazione', diet), field('Note', notes),
  h('button', { class: 'btn primary block' }, 'Salva check-in')));
}

function benessere(main, App) {
  const ctx = App.ctx();
  const cors = correlations(ctx.checkins);
  const list = h('div', { class: 'list' }, ctx.checkins.slice(0, 60).map(c => h('button', { class: 'item', onclick: () => openCheckin(App, c.day) },
    h('div', null, fmtDay(parseDay(c.day)), h('div', { class: 'meta' }, `energia ${c.energy}, umore ${c.mood}, stress ${c.stress}, sonno ${c.sleep ?? '–'} h, ${c.training}, ${c.diet}${c.alcohol ? ', alcol' : ''}`)),
    h('div', { class: `big ${c.desire >= 8 ? 'hi' : ''}`, 'aria-label': `voglia ${c.desire}` }, c.desire))));
  main.append(h('div', { class: 'stack-l' },
    h('button', { class: 'btn primary block', onclick: () => openCheckin(App) }, 'Check-in di oggi'),
    morningSection(ctx),
    challengeSection(App, ctx),
    h('section', { class: 'stack' },
      h('h2', null, 'Cosa muove la tua voglia'),
      h('p', { class: 'small muted' }, ctx.checkins.length < MIN_CORR_N
        ? `Le correlazioni compaiono dopo ${MIN_CORR_N} check-in (ne hai ${ctx.checkins.length}). Più giorni registri, più sono affidabili.`
        : 'Quanto ogni fattore va insieme alla tua voglia dello stesso giorno, da -1 a +1. Sotto ±0,3 il legame è debole. È un legame, non per forza una causa.'),
      diverging(cors)),
    h('section', { class: 'stack' }, h('h2', null, 'Storico'), h('p', { class: 'small faint' }, 'Il numero a destra è la voglia.'),
      ctx.checkins.length ? list : h('div', { class: 'empty' }, 'Nessun check-in ancora.'))));
}

function morningSection(ctx) {
  const m = morningTrend(ctx.checkins);
  return h('section', { class: 'stack' },
    h('h2', null, 'Erezione al mattino'),
    m.answered ? bars(m.rows.map((r, i) => ({ label: fmtDay(r.a).split(' ').slice(1).join(' '), value: r.pct ?? 0, showLabel: i % 2 === 0,
      tip: r.n ? `settimana dal ${fmtDay(r.a)}: ${r.pct}% su ${r.n} ${r.n === 1 ? 'mattina' : 'mattine'}` : `settimana dal ${fmtDay(r.a)}: nessun dato` })), { unit: '%' })
      : h('p', { class: 'small muted' }, 'Rispondi alla domanda nel check-in: qui vedrai l\'andamento settimana per settimana.'),
    m.absent ? h('div', { class: 'safety', role: 'note' }, h('strong', null, 'Da tenere d\'occhio'),
      h('p', null, 'Nelle ultime tre settimane non hai mai segnato un\'erezione piena al mattino. Può dipendere da sonno, stress o alcol, ma se continua per settimane è meglio parlarne col medico: a volte è il primo segnale di un problema circolatorio od ormonale.')) : null,
    h('p', { class: 'small faint prose' }, 'Percentuale di mattine con erezione (parziale conta metà). Se mancano per settimane, parlane col medico.'),
    erectionBlock(ctx));
}

// Qualità dell'erezione segnata nelle sessioni (1–5): ultime 4 settimane contro le 8 prima.
function erectionBlock(ctx) {
  const e = erectionTrend(ctx.sessions);
  if (!e.answered) return h('p', { class: 'small muted' }, "Segna anche la qualità dell'erezione nel form della sessione: qui la confronto nel tempo insieme al mattino.");
  return h('div', { class: 'stack', 'data-erection': '' },
    h('h3', null, 'Durante le sessioni'),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', null, e.recent != null ? fmtNum(e.recent) : '–'), h('span', null, `ultime 4 settimane, su ${e.nRecent}`)),
      h('div', { class: 'stat' }, h('b', null, e.before != null ? fmtNum(e.before) : '–'), h('span', null, `le 8 settimane prima, su ${e.nBefore}`))),
    e.drop ? h('div', { class: 'safety', role: 'note' }, h('strong', null, 'In calo'),
      h('p', null, "Nell'ultimo mese l'erezione nelle sessioni è di almeno un punto più debole di prima. Sonno, alcol, stress e frequenza contano; se il calo resta, o se coincide con meno erezioni al mattino, parlane col medico: è un controllo semplice e spesso utile anche per cuore e circolazione.")) : null);
}

function challengeSection(App, ctx) {
  const V = App.V;
  const c = challengeState(ctx);
  const st = V.settings();
  const log = st.challengeLog || [];
  const sec = h('section', { class: 'stack' }, h('h2', null, 'Sfida di astinenza'));
  if (!c.active) {
    const goal = seg([[3, '3 giorni'], [7, '7 giorni'], [14, '14 giorni'], [30, '30 giorni']], 7);
    sec.append(
      h('p', { class: 'muted prose' }, 'Facoltativa. Scegli quanti giorni stare senza venire: alla fine confronto l\'intensità del primo orgasmo con la media delle tue ultime dieci sessioni. Puoi fare edging nel frattempo, basta non arrivare all\'orgasmo.'),
      h('p', { class: 'small faint' }, `${c.current != null ? `Sono ${c.current} ${c.current === 1 ? 'giorno' : 'giorni'} dall'ultimo orgasmo. ` : ''}Record: ${c.record} ${c.record === 1 ? 'giorno' : 'giorni'}.`),
      field('Obiettivo', goal),
      h('button', { class: 'btn primary', style: 'justify-self:start', onclick: async () => { await V.saveSettings({ challenge: { goalDays: goal.get(), startedAt: new Date().toISOString() } }); toast('Sfida iniziata'); App.refresh(); } }, 'Inizia la sfida'));
  } else if (!c.ended) {
    sec.append(
      h('div', { class: 'challenge' }, h('b', { class: 'num-xl' }, c.days), h('span', null, `${c.days === 1 ? 'giorno' : 'giorni'} su ${c.goal}`)),
      h('div', { class: 'bar', style: 'width:100%' }, h('i', { style: `width:${Math.min(100, Math.round(100 * c.days / c.goal))}%` })),
      h('p', { class: 'muted prose' }, c.done ? 'Obiettivo raggiunto. Quando vieni, registra la sessione con l\'intensità: ti mostro il confronto con prima.' : `Ancora ${c.goal - c.days} ${c.goal - c.days === 1 ? 'giorno' : 'giorni'}. Se vieni prima, la sfida si chiude da sola alla prossima sessione registrata.`),
      h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: async () => { if (await confirmSheet('Abbandonare la sfida?', 'Non finisce nello storico.', 'Abbandona', { danger: true })) { await V.saveSettings({ challenge: null }); App.refresh(); } } }, 'Abbandona'));
  } else {
    const d = c.after != null && c.avgBefore != null ? Math.round((c.after - c.avgBefore) * 10) / 10 : null;
    sec.append(
      h('p', { class: 'prose' }, c.success ? `Sfida completata: ${c.days} giorni su ${c.goal}.` : `Sfida chiusa al giorno ${c.days} su ${c.goal}.`),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', null, c.avgBefore != null ? fmtNum(c.avgBefore) : '–'), h('span', null, 'orgasmo medio prima')),
        h('div', { class: 'stat' }, h('b', null, c.after ?? '–'), h('span', null, 'primo orgasmo dopo')),
        h('div', { class: 'stat' }, h('b', null, d == null ? '–' : (d > 0 ? '+' : '') + fmtNum(d)), h('span', null, 'differenza'))),
      h('button', { class: 'btn primary', style: 'justify-self:start', onclick: async () => {
        await V.saveSettings({ challenge: null, challengeLog: [...log, { goalDays: c.goal, days: c.days, success: c.success, before: c.avgBefore, after: c.after, closedAt: new Date().toISOString() }] });
        toast('Salvata nello storico'); App.refresh();
      } }, 'Salva nello storico'));
  }
  if (log.length) sec.append(h('div', { class: 'list' }, [...log].reverse().slice(0, 10).map(x => h('div', { class: 'item', style: 'cursor:default' },
    h('div', null, `${x.days} giorni su ${x.goalDays}`, h('div', { class: 'meta' }, [fmtDayLong(x.closedAt), x.before != null && x.after != null ? `prima ${fmtNum(x.before)}, dopo ${x.after}` : null].filter(Boolean).join(', '))),
    h('span', { class: `tag ${x.success ? 'good' : 'bad'}` }, x.success ? 'completata' : 'interrotta')))));
  return sec;
}

// ---------- Salute ----------
const TEST_KINDS = ['Pannello IST completo', 'HIV', 'Clamidia e gonorrea', 'Sifilide', 'Epatiti', 'HPV', 'Visita andrologica'];
function openHealth(App, ex, type = 'test') {
  const V = App.V;
  const r = ex || { id: uid(), type, title: '', date: dayKey(), result: 'in attesa', everyMonths: type === 'test' ? 12 : null, notes: '' };
  const t = seg([['test', 'Test'], ['nota', 'Nota per il medico'], ['scadenza', 'Scadenza']], r.type, v => { r.type = v; testBox.hidden = v !== 'test'; });
  const title = h('input', { type: 'text', value: r.title, required: true, placeholder: 'Es. Pannello IST completo, preservativi, domanda sul…' });
  const quick = chips(TEST_KINDS, [], { multi: false, onChange: v => { if (v[0]) title.value = v[0]; } });
  const date = h('input', { type: 'date', value: r.date });
  const result = seg([['negativo', 'Negativo'], ['positivo', 'Positivo'], ['in attesa', 'In attesa']], r.result || 'in attesa');
  const every = h('input', { type: 'number', min: 0, max: 60, inputmode: 'numeric', value: r.everyMonths ?? '' });
  const notes = h('textarea', { placeholder: 'Dettagli, sintomi, domande da fare' }, r.notes || '');
  const testBox = h('div', { class: 'stack', hidden: r.type !== 'test' }, quick, field('Esito', result), field('Ripeti ogni (mesi)', every, 'Lascia vuoto se non serve un promemoria'));
  const close = sheet(ex ? 'Modifica' : 'Aggiungi', h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      await V.put('health', { ...r, type: t.get(), title: title.value.trim(), date: date.value, result: t.get() === 'test' ? result.get() : null, everyMonths: t.get() === 'test' && every.value ? Number(every.value) : null, notes: notes.value.trim() });
      close(); toast('Salvato'); App.refresh();
    },
  },
  ex ? null : field('Tipo', t), field('Titolo', title), testBox,
  field(r.type === 'scadenza' ? 'Data di scadenza' : 'Data', date), field('Note', notes),
  h('div', { class: 'row between' },
    ex ? h('button', { type: 'button', class: 'btn danger', onclick: async () => { if (await confirmSheet('Eliminare?', 'Non si può annullare.', 'Elimina', { danger: true })) { await V.remove('health', r.id); close(); App.refresh(); } } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, 'Salva'))));
}

function salute(main, App) {
  const ctx = App.ctx();
  const due = healthDue(ctx.health);
  const by = t => ctx.health.filter(x => x.type === t).sort((a, b) => b.date.localeCompare(a.date));
  const block = (title, t, empty) => h('section', { class: 'stack' },
    h('div', { class: 'section-title' }, h('h2', null, title), h('button', { class: 'btn small', onclick: () => openHealth(App, null, t) }, 'Aggiungi')),
    by(t).length ? h('div', { class: 'list' }, by(t).map(x => h('button', { class: 'item', onclick: () => openHealth(App, x) },
      h('div', null, x.title, h('div', { class: 'meta' }, [fmtDayLong(parseDay(x.date)), x.everyMonths ? `ogni ${x.everyMonths} mesi` : null, x.notes].filter(Boolean).join(', '))),
      x.result ? h('span', { class: `tag ${x.result === 'negativo' ? 'good' : x.result === 'positivo' ? 'bad' : 'warn'}` }, x.result) : h('span')))) : h('div', { class: 'empty' }, empty));
  main.append(h('div', { class: 'stack-l' },
    due.length ? h('section', { class: 'stack' }, h('h2', null, 'Prossimi promemoria'),
      h('ul', { class: 'insights' }, due.map(d => h('li', null, `${d.title}: ${d.days < 0 ? `scaduto da ${-d.days} giorni` : d.days === 0 ? 'oggi' : `${fmtDayLong(d.due)}, tra ${d.days} giorni`}`)))) : null,
    block('Test', 'test', 'Nessun test registrato. Con l\'intervallo di ripetizione ricevi il promemoria in Oggi.'),
    block('Note per il medico', 'nota', 'Annota qui sintomi o domande, così alla visita non dimentichi niente.'),
    block('Scadenze', 'scadenza', 'Ad esempio la scadenza dei preservativi.'),
    h('p', { class: 'small faint' }, 'Non sostituisce il parere di un medico. Per i test IST puoi rivolgerti al medico di base, ai consultori o ai centri per le malattie sessualmente trasmesse degli ospedali.')));
}

// ---------- Idee ----------
// Gli acquisti ora stanno nella lista dei desideri dei Toy; le idee v1 con categoria Acquisto restano visibili.
const CATS = ['Tecnica', 'Coppia', 'Obiettivo', 'Altro'];
const STATUS = [['da provare', 'Da provare'], ['provato', 'Provato'], ['preferito', 'Preferito'], ['scartato', 'Scartato']];
const STARTERS = [
  ['Sessione al buio, solo tatto', 'Tecnica'], ['Protocollo Lungo tre volte in una settimana', 'Obiettivo'],
  ['Respirazione 4-6 per tutta la sessione', 'Tecnica'], ['Quattro giorni di pausa, poi confronto l\'intensità', 'Obiettivo'],
  ['Una settimana di squeeze in ogni sessione', 'Obiettivo'], ['Doccia calda prima', 'Tecnica'],
  ['Kegel ogni giorno per quattro settimane', 'Obiettivo'], ['Cambiare orario: mattina invece di sera', 'Tecnica'],
];
function openIdea(App, ex) {
  const V = App.V;
  const r = ex || { id: uid(), title: '', cat: 'Tecnica', status: 'da provare', rating: null, price: '', notes: '' };
  const title = h('input', { type: 'text', value: r.title, required: true });
  const cat = chips([...CATS, ...(CATS.includes(r.cat) ? [] : [r.cat])], [r.cat], { multi: false });
  const status = seg(STATUS, r.status, v => { ratingBox.hidden = v === 'da provare'; });
  const rating = scale('Voto', r.rating ?? 7);
  const price = h('input', { type: 'text', value: r.price || '', placeholder: 'Es. 15 €' });
  const notes = h('textarea', {}, r.notes || '');
  const ratingBox = h('div', { hidden: r.status === 'da provare' }, field('Voto', rating));
  const close = sheet(ex ? 'Modifica idea' : 'Nuova idea', h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      await V.put('ideas', { ...r, title: title.value.trim(), cat: cat.get()[0] || 'Altro', status: status.get(), rating: status.get() === 'da provare' ? null : rating.get(), price: price.value.trim(), notes: notes.value.trim() });
      close(); toast('Idea salvata'); App.refresh();
    },
  },
  field('Idea', title), field('Categoria', cat), field('Stato', status), ratingBox, r.price ? field('Prezzo', price) : null, field('Note', notes),
  h('div', { class: 'row between' },
    ex ? h('button', { type: 'button', class: 'btn danger', onclick: async () => { await V.remove('ideas', r.id); close(); App.refresh(); } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, 'Salva'))));
}
function idee(main, App) {
  const ctx = App.ctx();
  const sections = STATUS.map(([st, label]) => {
    const xs = ctx.ideas.filter(i => i.status === st).sort((a, b) => (b.rating || 0) - (a.rating || 0));
    if (!xs.length) return null;
    return h('section', { class: 'stack' }, h('h2', null, label),
      h('div', { class: 'list' }, xs.map(i => h('button', { class: 'item', onclick: () => openIdea(App, i) },
        h('div', null, i.title, h('div', { class: 'meta' }, [i.cat, i.price, i.notes].filter(Boolean).join(', '))),
        i.rating ? h('div', { class: 'big' }, i.rating) : h('span')))));
  });
  main.append(h('div', { class: 'stack-l' },
    h('p', { class: 'small faint' }, 'Le cose da comprare ora stanno nella ', h('a', { class: 'link', href: '#/altro/toy' }, 'lista dei desideri'), '.'),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => openIdea(App) }, 'Nuova idea'),
      ctx.ideas.length ? null : h('button', { class: 'btn', onclick: async () => {
        for (const [title, cat] of STARTERS) await App.V.put('ideas', { id: uid(), title, cat, status: 'da provare', rating: null, price: '', notes: '' });
        App.refresh();
      } }, 'Aggiungi idee di partenza')),
    ...sections.filter(Boolean),
    ctx.ideas.length ? null : h('div', { class: 'empty' }, 'Ancora nessuna idea. Quelle provate con voto alto salgono in cima.')));
}

// ---------- Trofei ----------
export function trophyCard(t, on, p, date) {
  return h('div', { class: `trophy ${on ? 'on' : ''}` }, icon('trophy'), h('b', null, t.name), h('span', null, t.desc),
    on ? h('span', null, date ? `Sbloccato il ${fmtDayLong(date)}` : 'Sbloccato')
      : h('div', { class: 'bar', style: 'width:100%' }, h('i', { style: `width:${Math.round((p || 0) * 100)}%` })));
}
function trofei(main, App) {
  const ctx = App.ctx();
  const got = Object.fromEntries(App.V.list('trophies').map(t => [t.id, t.unlockedAt]));
  const sorted = [...TROPHIES].sort((a, b) => (!!got[b.id] - !!got[a.id]) || (b.p(ctx) - a.p(ctx)));
  main.append(h('div', { class: 'stack' },
    h('p', { class: 'muted' }, `${Object.keys(got).length} su ${TROPHIES.length} sbloccati.`),
    h('div', { class: 'trophies' }, sorted.map(t => trophyCard(t, !!got[t.id], t.p(ctx), got[t.id])))));
}

// ---------- Sicurezza e sync ----------
async function shareOrDownload(name, text, type = 'application/json') {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function sicurezza(main, App) {
  const V = App.V;
  const st = V.settings();
  const local = await V.getLocal();
  const sync = local.sync || { owner: 'Alex-2407', repo: 'ritmo-dati', path: 'data/vault.json', token: '' };

  const weight = h('input', { type: 'number', min: 30, max: 250, step: 0.1, inputmode: 'decimal', value: st.weightKg ?? '' });
  const lockMin = seg([[1, '1 min'], [3, '3 min'], [5, '5 min'], [15, '15 min']], st.autoLockMin || 3);
  const vibra = toggle('Vibrazione', st.haptics !== false, 'Un tocco leggero quando salvi o scegli, uno forte allo stop, impulsi ai cambi di fase. Su iPhone serve iOS 18; i cambi che arrivano da soli (fine pausa, Kegel) possono non vibrare.');
  const discreet = toggle('Modalità discreta', !!st.discreet, 'Nelle schermate che si vedono appena apri l\'app i titoli espliciti diventano neutri. Utile se qualcuno ti guarda lo schermo.');
  const owner = h('input', { type: 'text', value: sync.owner, autocapitalize: 'off' });
  const repo = h('input', { type: 'text', value: sync.repo, autocapitalize: 'off' });
  const token = h('input', { type: 'password', value: sync.token, autocomplete: 'off', placeholder: 'github_pat_…' });
  const expires = h('input', { type: 'date', value: sync.expires || '' });
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 12 });
  const p2 = h('input', { type: 'password', autocomplete: 'new-password' });
  const fileIn = h('input', { type: 'file', accept: '.ritmo,.json,application/json', hidden: true, onchange: async () => {
    const f = fileIn.files[0]; if (!f) return;
    try {
      const env = JSON.parse(await f.text());
      if (env.app !== 'ritmo') throw new Error('Non è un backup di questa app.');
      const pass = await App.askPass('Inserisci la passphrase con cui è stato creato il backup.');
      if (!pass) return;
      const k = await V.keyForEnvelope(env, pass).catch(() => { throw new Error('Passphrase errata.'); });
      await V.mergeIn(await V.openEnvelope(env, k));
      toast('Backup unito ai dati attuali'); App.refresh();
    } catch (e) { toast(e.message, 'error'); } finally { fileIn.value = ''; }
  } });

  main.append(h('div', { class: 'stack-l' },
    h('section', { class: 'panel stack' }, h('h2', null, 'Profilo'),
      field('Peso (kg)', weight, 'Serve solo per stimare le calorie bruciate.'),
      field('Blocco automatico dopo', lockMin),
      discreet, vibra,
      h('p', { class: 'small faint', 'data-version': '' }, `Versione ${APP_VERSION}`),
      h('button', { class: 'link', style: 'justify-self:start', onclick: () => openIntro(App) }, 'Rivedi l\'introduzione'),
      h('button', { class: 'btn primary', onclick: async () => { await V.saveSettings({ weightKg: weight.value ? Number(weight.value) : null, autoLockMin: lockMin.get(), discreet: discreet.get(), haptics: vibra.get() }); setHaptics(vibra.get()); toast('Impostazioni salvate'); App.refresh(); } }, 'Salva')),

    await bioSettings(App),

    await guidedSettings(App),

    illusSettings(App),

    h('section', { class: 'panel stack' }, h('h2', null, 'Sincronizzazione con GitHub'),
      h('p', { class: 'small muted' }, 'Su GitHub va solo il file cifrato, in un repository privato separato dal codice. Il token resta su questo dispositivo, cifrato.'),
      local.lastSync ? h('p', { class: 'small faint' }, `Ultima sincronizzazione: ${new Date(local.lastSync).toLocaleString('it')}`) : null,
      h('div', { class: 'grid2' }, field('Utente', owner), field('Repository dati', repo)),
      field('Token', token, 'Fine-grained, solo quel repository, permesso Contents: read and write.'),
      field('Scadenza del token', expires, 'Facoltativa: quella che hai scelto su GitHub. Ti avviso in Oggi due settimane prima.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: async () => {
          await V.setLocal({ ...(await V.getLocal()), sync: { owner: owner.value.trim(), repo: repo.value.trim(), path: 'data/vault.json', token: token.value.trim(), expires: expires.value || null } });
          await App.syncNow();
        } }, 'Salva e sincronizza'),
        local.sync ? h('button', { class: 'btn ghost', onclick: async () => { const l = await V.getLocal(); delete l.sync; await V.setLocal(l); toast('Sincronizzazione disattivata su questo dispositivo'); App.refresh(); } }, 'Disattiva') : null)),

    h('section', { class: 'panel stack' }, h('h2', null, 'Backup'),
      h('p', { class: 'small muted' }, 'Il file di backup è cifrato con la tua passphrase attuale.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => shareOrDownload(`ritmo-backup-${dayKey()}.ritmo`, JSON.stringify(await V.envelope())) }, 'Esporta backup'),
        h('button', { class: 'btn', onclick: () => fileIn.click() }, 'Importa backup'), fileIn)),

    h('section', { class: 'panel stack' }, h('h2', null, 'Esporta in chiaro'),
      h('p', { class: 'small muted' }, 'Tutti i dati leggibili (JSON) e le sessioni in CSV, per analizzarli da te. Il file NON è cifrato: chi lo trova legge tutto.'),
      h('button', { class: 'btn', onclick: () => exportPlain(App) }, 'Esporta in chiaro')),

    h('section', { class: 'panel stack' }, h('h2', null, 'Cambia passphrase'),
      h('form', { class: 'stack', onsubmit: async e => {
        e.preventDefault();
        if (p1.value.length < 12) return toast('Almeno 12 caratteri.', 'error');
        if (p1.value !== p2.value) return toast('Le due passphrase non coincidono.', 'error');
        const btn = e.currentTarget.querySelector('button');
        if (btn.disabled) return;
        btn.disabled = true;
        try {
          await V.changePassphrase(p1.value);
          const hadBio = await Bio.enabled();
          await Bio.disable();
          toast(`Passphrase cambiata. Sugli altri dispositivi ti verrà chiesta alla prossima sincronizzazione.${hadBio ? ' Riattiva Face ID.' : ''}`);
          if (hadBio) App.refresh();
          App.syncNow({ quiet: true });
        } catch (err) { toast(`Passphrase non cambiata: è rimasta quella di prima. ${err.message || ''}`, 'error'); }
        finally { p1.value = p2.value = ''; btn.disabled = false; }
      } },
      h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'ritmo', hidden: true }),
      field('Nuova passphrase', p1), field('Ripeti', p2), h('button', { class: 'btn' }, 'Cambia passphrase'))),

    h('section', { class: 'panel stack' }, h('h2', null, 'Cancella da questo dispositivo'),
      h('p', { class: 'small muted' }, 'Rimuove archivio e token da questo dispositivo. La copia cifrata su GitHub resta e puoi ripristinarla.'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmSheet('Cancellare i dati da questo dispositivo?', 'Senza una copia su GitHub o un backup esportato, i dati andranno persi per sempre.', 'Cancella', { danger: true })) {
          await V.wipeDevice(); location.hash = ''; location.reload();
        }
      } }, 'Cancella i dati locali'))));
}

// ---------- Face ID ----------
// Due passi, perché Safari accetta la richiesta biometrica solo subito dopo un tocco:
// prima verifico la passphrase (lento), poi un secondo tocco crea la passkey.
async function bioSettings(App) {
  if (!(await Bio.available())) return null;
  const sec = h('section', { class: 'panel stack' });
  const draw = async () => {
    clear(sec);
    sec.append(h('h2', null, 'Face ID'));
    if (await Bio.enabled()) {
      sec.append(h('p', { class: 'small muted prose' }, 'Attivo: all\'apertura basta il volto. La passphrase resta valida come riserva.'),
        h('button', { class: 'btn ghost', style: 'justify-self:start', onclick: async () => { await Bio.disable(); toast('Face ID disattivato su questo dispositivo'); draw(); } }, 'Disattiva Face ID'));
      return;
    }
    const pass = h('input', { type: 'password', autocomplete: 'current-password', name: 'password', 'aria-label': 'Passphrase attuale' });
    const go = h('button', { class: 'btn primary', hidden: true, 'data-bio-enable': '' }, 'Attiva Face ID');
    const check = h('button', { class: 'btn', 'data-bio-check': '' }, 'Continua');
    let ok = '', uid = null;
    check.onclick = async () => {
      check.disabled = true;
      try { await App.V.keyForEnvelope(await App.V.envelope(), pass.value); uid = await Bio.userIdReady(); ok = pass.value; pass.value = ''; check.hidden = true; go.hidden = false; go.focus(); }
      catch { toast('Passphrase errata.', 'error'); }
      finally { check.disabled = false; }
    };
    go.onclick = async () => {
      try { await Bio.enable(ok, uid); toast('Face ID attivo'); draw(); }
      catch (e) { toast(e.name === 'NotAllowedError' ? 'Face ID annullato.' : e.message, 'error'); go.hidden = true; check.hidden = false; }
      finally { ok = ''; }
    };
    sec.append(h('p', { class: 'small muted prose' }, 'Apri l\'archivio col volto invece di scrivere la passphrase. Resta tutto su questo dispositivo: la passphrase viene cifrata con un segreto che la passkey rilascia solo dopo Face ID.'),
      field('Passphrase attuale', pass), h('div', { class: 'row' }, check, go));
  };
  await draw();
  return sec;
}

// ---------- Sessione guidata: segnali, soglia, voce personale ----------
async function guidedSettings(App) {
  const V = App.V;
  const st = V.settings();
  const cues = seg(CUE_MODES, st.cues || 'suoni');
  const auto = personalThresholds(App.ctx().guided, 'auto');
  const thr = seg([['auto', `Auto (${auto.peak})`], [6, '6'], [7, '7'], [8, '8'], [9, '9']], st.threshold || 'auto');
  const metroOn = toggle('Metronomo', st.metroOn !== false, 'Un battito che detta la velocità: sale col livello, si ferma allo stop, accelera nel finale. In sessione lo accendi e spegni toccando "ritmo".');
  const metroSound = seg(METRO_SOUNDS, st.metroSound || 'battito');
  const metroPattern = seg(METRO_PATTERNS, st.metroPattern || 'sale');
  const metroBase = h('input', { type: 'number', min: METRO_BASE.min, max: METRO_BASE.max, inputmode: 'numeric', value: st.metroBase || METRO_BASE.def });
  const ambient = seg(AMBIENTS, st.ambient || 'off');
  const dimRun = toggle('Luce bassa', !!st.dimRun, 'La sessione parte con lo schermo attenuato, per il buio.');
  const files = h('div', { class: 'list' });
  const fileIn = h('input', { type: 'file', accept: 'audio/*,.m4a,.mp3,.wav,.aac,.ogg', multiple: true, hidden: true, 'data-voice-input': '', onchange: async () => {
    const r = await importVoiceFiles([...fileIn.files]);
    fileIn.value = '';
    toast(`${r.done.length} file importati${r.skipped.length ? `, ${r.skipped.length} scartati: ${r.skipped.join('; ')}` : ''}`, r.skipped.length ? 'error' : '');
    drawFiles();
  } });
  const drawFiles = async () => {
    clear(files);
    const list = await listVoice();
    if (!list.length) { files.append(h('p', { class: 'hint' }, 'Nessun file. Nomi accettati: ' + EVENTS.map(e => e.id).join(', ') + ', con un numero se ne hai più di uno (fermati-2.m4a).')); return; }
    for (const ev of EVENTS) {
      const xs = list.filter(v => v.event === ev.id);
      if (!xs.length) continue;
      for (const v of xs) files.append(h('div', { class: 'item', style: 'cursor:default' },
        h('div', null, v.name, h('div', { class: 'meta' }, `${ev.label}, ${Math.round(v.size / 1024)} kB`)),
        h('button', { class: 'btn ghost small', 'aria-label': `Elimina ${v.name}`, onclick: async () => { await removeVoiceFile(v.id); drawFiles(); } }, 'Elimina')));
    }
  };
  drawFiles();
  return h('section', { class: 'panel stack' }, h('h2', null, 'Sessione guidata'),
    field('Segnali', cues, 'Su iPhone il telefono non vibra: suoni o voce ti dicono quando fermarti senza guardare lo schermo.'),
    h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: async () => { unlockAudio(); const p = await createPlayer(cues.get()); p.play('fermati'); setTimeout(() => p.destroy(), 4000); } }, 'Prova il segnale di stop'),
    field('Soglia di stop', thr, auto.reason),
    metroOn, field('Suono del battito', metroSound), field('Andamento', metroPattern, 'Costante: sale solo col livello. A onde: accelera e rallenta. A strappi: ogni tanto quattro colpi veloci.'),
    field('Battiti al minuto di partenza', metroBase, `Da ${METRO_BASE.min} a ${METRO_BASE.max}. A ogni livello di eccitazione si aggiungono 7 battiti.`),
    field('Sottofondo', ambient, 'Respiro: un fruscio che si gonfia e si sgonfia col ritmo del respiro. Penombra: un bordone basso e caldo. Meglio in cuffia.'),
    dimRun,
    h('button', { class: 'btn primary', style: 'justify-self:start', onclick: async () => {
      const base = Math.round(Math.min(METRO_BASE.max, Math.max(METRO_BASE.min, Number(metroBase.value) || METRO_BASE.def)));
      await V.saveSettings({ cues: cues.get(), threshold: thr.get(), metroOn: metroOn.get(), metroSound: metroSound.get(), metroPattern: metroPattern.get(), metroBase: base, dimRun: dimRun.get(), ambient: ambient.get() });
      metroBase.value = base; toast('Impostazioni salvate');
    } }, 'Salva'),
    h('h3', null, 'Voce personale'),
    h('p', { class: 'small muted prose' }, 'I tuoi file audio per ogni momento della sessione, cifrati con la tua passphrase. Con la sincronizzazione attiva li importi una volta e arrivano su tutti i tuoi dispositivi, sempre cifrati, nel repository privato. Per usarli scegli "Voce personale" nei segnali; dove manca un file suona il tono.'),
    files,
    h('button', { class: 'btn', style: 'justify-self:start', onclick: () => fileIn.click() }, 'Importa file audio'), fileIn);
}

// ---------- Illustrazioni delle tecniche ----------
function illusSettings(App) {
  const list = h('div', { class: 'list' });
  const fileIn = h('input', { type: 'file', accept: 'image/webp,image/png,image/jpeg,image/avif', multiple: true, hidden: true, 'data-illus-input': '', onchange: async () => {
    const r = await importIllus([...fileIn.files]);
    fileIn.value = '';
    toast(`${r.done.length} immagini importate${r.skipped.length ? `, ${r.skipped.length} scartate: ${r.skipped.join('; ')}` : ''}`, r.skipped.length ? 'error' : '');
    draw();
  } });
  const urls = [];
  // Le immagini decifrate vivono solo finché la sezione è a schermo: al blocco o al cambio pagina le libero.
  const off = App.V.onChange(w => { if (w === 'lock') { urls.splice(0).forEach(u => URL.revokeObjectURL(u)); off(); } });
  const draw = async () => {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    clear(list);
    const xs = await listIllus();
    if (!xs.length) { list.append(h('p', { class: 'hint' }, `Nessuna immagine. Il nome del file è l'id della tecnica: ${TECHNIQUES.map(t => t.id).join(', ')}. Formati: webp, png, jpg, avif, al massimo 4 MB.`)); return; }
    for (const x of xs) {
      const t = TECHNIQUES.find(y => y.id === x.tech);
      const th = h('span', { class: 'thumb' });
      illusUrl(x.tech).then(u => { if (!u) return; if (!list.isConnected) return URL.revokeObjectURL(u); urls.push(u); th.append(h('img', { src: u, alt: '' })); });
      list.append(h('div', { class: 'item', style: 'cursor:default' },
        h('div', { class: 'row', style: 'flex-wrap:nowrap' }, th, h('div', null, t?.nome || x.tech, h('div', { class: 'meta' }, `${x.name}, ${Math.round(x.size / 1024)} kB`))),
        h('button', { class: 'btn ghost small', 'aria-label': `Elimina ${x.name}`, onclick: async () => { await removeIllus(x.id); draw(); } }, 'Elimina')));
    }
  };
  draw();
  return h('section', { class: 'panel stack' }, h('h2', null, 'Illustrazioni'),
    h('p', { class: 'small muted prose' }, 'Un\'immagine per tecnica, mostrata nella scheda e durante la sessione. Cifrate come la voce personale: con la sincronizzazione attiva le importi una volta e le ritrovi su tutti i tuoi dispositivi.'),
    list, h('button', { class: 'btn', style: 'justify-self:start', onclick: () => fileIn.click() }, 'Importa immagini'), fileIn);
}

// ---------- Esportazione in chiaro ----------
const csvCell = v => { const s = v == null ? '' : Array.isArray(v) ? v.join('|') : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
async function exportPlain(App) {
  if (!(await confirmSheet('Esportare in chiaro?', 'Il file non è cifrato. Salvalo solo dove nessun altro può aprirlo e cancellalo quando hai finito.', 'Esporta', { danger: true }))) return;
  const V = App.V;
  const out = {};
  for (const c of V.COLLS) out[c] = V.list(c);
  await shareOrDownload(`ritmo-dati-in-chiaro-${dayKey()}.json`, JSON.stringify(out, null, 2));
  const cols = ['date', 'kind', 'durationMin', 'pace', 'orgasm', 'intensity', 'satisfaction', 'edgeCycles', 'protocolId', 'techniqueId', 'peakLevel', 'climbSec', 'accident', 'erection', 'quantity', 'recovery', 'stimuli', 'toyIds', 'libraryIds', 'fantasyIds', 'notes'];
  const rows = V.list('sessions').sort((a, b) => a.date.localeCompare(b.date)).map(s => cols.map(c => csvCell(s[c])).join(','));
  setTimeout(() => shareOrDownload(`ritmo-sessioni-${dayKey()}.csv`, [cols.join(','), ...rows].join('\n'), 'text/csv'), 600);
}
