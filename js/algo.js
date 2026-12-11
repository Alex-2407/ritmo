// Algoritmi: protocolli guidati con apprendimento (Thompson sampling), pausa ideale,
// correlazioni, calorie, livelli Kegel, trofei e riepilogo settimanale.
import { dayKey, parseDay, daysBetween, addDays, startOfWeek, round1, fmtNum } from './util.js';
import { TECHNIQUES } from './techniques.js';

// ---------- Protocolli della sessione guidata ----------
export const PROTOCOLS = [
  { id: 'breve', name: 'Breve', warmup: 3, cycles: 1, about: 'Riscaldamento corto e un solo stop prima di venire. Una sveltina fatta bene, per quando hai dieci minuti.' },
  { id: 'classico', name: 'Classico', warmup: 5, cycles: 2, about: 'Due volte al limite e giù, poi vieni: il punto di partenza per imparare a tenerlo in pugno.' },
  { id: 'lungo', name: 'Lungo', warmup: 8, cycles: 3, about: 'Tre stop: la voglia che accumuli ogni volta che ti fermi esplode tutta nel finale. Orgasmo più lungo e più forte.' },
  { id: 'maratona', name: 'Maratona', warmup: 10, cycles: 5, about: 'Cinque volte sul punto di sborrare e cinque volte ti fermi. Serve controllo vero; se ce l\'hai, il finale ti svuota.' },
  { id: 'lento', name: 'Lento', warmup: 12, cycles: 2, about: 'Presa leggera e metà velocità dall\'inizio alla fine. La cappella diventa sensibilissima e ogni colpo si sente tutto.' },
  { id: 'respiro', name: 'Respiro', warmup: 6, cycles: 3, about: 'La mano segue il respiro e in ogni stop lasci andare il pavimento pelvico. Controllo senza stringere, orgasmo profondo.' },
];
// Protocolli personalizzati (collezione `protocols`): buildContext li registra, l'algoritmo li tratta come gli altri.
let CUSTOM = [];
// Numero nell'intervallo [lo, hi]; se non è un numero, il predefinito.
export const bounded = (v, lo, hi, def) => { const x = Number(v); return Number.isFinite(x) && v !== '' && v != null ? Math.min(hi, Math.max(lo, x)) : def; };
export function setCustomProtocols(list) {
  CUSTOM = (list || []).filter(p => p && p.id && p.name).map(p => ({
    id: p.id, name: String(p.name).slice(0, 40), custom: true,
    warmup: bounded(p.warmup, 1, 30, 5), cycles: Math.round(bounded(p.cycles, 1, 10, 2)),
    about: p.about || 'Protocollo tuo.',
  }));
}
export const allProtocols = () => [...PROTOCOLS, ...CUSTOM];
export const protocolById = id => allProtocols().find(p => p.id === id);

// Campionamento Beta tramite due Gamma (Marsaglia–Tsang).
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function gamma(k) {
  if (k < 1) return gamma(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v; do { x = gauss(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v; const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const beta = (a, b) => { const x = gamma(a); return x / (x + gamma(b)); };

const reward = s => (s.intensity - 1) / 9; // intensità 1–10 -> 0–1

export function armStats(sessions) {
  return allProtocols().map(p => {
    const rs = sessions.filter(s => s.protocolId === p.id && s.intensity).map(reward);
    const sum = rs.reduce((a, b) => a + b, 0);
    return { ...p, n: rs.length, a: 1 + sum, b: 1 + rs.length - sum, mean: rs.length ? 1 + 9 * sum / rs.length : null };
  });
}

// Suggerisce il prossimo protocollo: esplora quelli poco provati, poi converge sul migliore per te.
export function suggestProtocol(sessions) {
  const arms = armStats(sessions);
  const wins = new Array(arms.length).fill(0);
  const N = 2000;
  for (let i = 0; i < N; i++) {
    let best = 0, bv = -1;
    arms.forEach((a, j) => { const v = beta(a.a, a.b); if (v > bv) { bv = v; best = j; } });
    wins[best]++;
  }
  const pick = (() => { let best = 0, bv = -1; arms.forEach((a, j) => { const v = beta(a.a, a.b); if (v > bv) { bv = v; best = j; } }); return best; })();
  const ranked = arms.map((a, j) => ({ ...a, pBest: wins[j] / N })).sort((x, y) => y.pBest - x.pBest);
  const untried = arms.filter(a => a.n === 0).length;
  return { pick: arms[pick], ranked, untried };
}

// ---------- Coppie protocollo × tecnica, con prior condiviso ----------
// Ogni coppia ha i propri dati, ma parte da un prior costruito con le statistiche del protocollo e della
// tecnica presi da soli: così una coppia mai provata eredita quello che sappiamo delle sue due metà.
// techId null = nessuna tecnica specifica ("libera").
const FREE = null;
export const PRIOR_MAX = 4; // peso massimo del prior, in osservazioni equivalenti

function sums(sessions, pred) {
  const rs = sessions.filter(s => s.intensity && pred(s)).map(reward);
  return { n: rs.length, sum: rs.reduce((a, b) => a + b, 0) };
}
const postMean = ({ n, sum }) => (1 + sum) / (2 + n); // media della Beta(1+sum, 1+n-sum)

export function pairArms(sessions, techIds) {
  const tech = id => s => (s.techniqueId || null) === id;
  const P = Object.fromEntries(allProtocols().map(p => [p.id, sums(sessions, s => s.protocolId === p.id)]));
  const T = new Map([FREE, ...techIds].map(t => [t, sums(sessions, tech(t))]));
  const arms = [];
  for (const p of allProtocols()) for (const t of [FREE, ...techIds]) {
    const own = sums(sessions, s => s.protocolId === p.id && tech(t)(s));
    const pp = P[p.id], tt = T.get(t);
    // Media del prior: media pesata delle due medie marginali, ciascuna pesata coi propri dati.
    const wp = pp.n + 1, wt = tt.n + 1;
    const m = (postMean(pp) * wp + postMean(tt) * wt) / (wp + wt);
    const k = Math.min(PRIOR_MAX, (pp.n + tt.n) / 2);
    arms.push({
      protocolId: p.id, techId: t, n: own.n,
      a: 1 + k * m + own.sum, b: 1 + k * (1 - m) + own.n - own.sum,
      mean: own.n ? 1 + 9 * own.sum / own.n : null, prior: 1 + 9 * m,
    });
  }
  return arms;
}

export function suggestPair(sessions, techIds, { N = 600 } = {}) {
  const arms = pairArms(sessions, techIds);
  const wins = new Array(arms.length).fill(0);
  for (let i = 0; i < N; i++) {
    let best = 0, bv = -1;
    arms.forEach((a, j) => { const v = beta(a.a, a.b); if (v > bv) { bv = v; best = j; } });
    wins[best]++;
  }
  let pick = 0, pv = -1;
  arms.forEach((a, j) => { const v = beta(a.a, a.b); if (v > pv) { pv = v; pick = j; } });
  const ranked = arms.map((a, j) => ({ ...a, pBest: wins[j] / N, exp: 1 + 9 * a.a / (a.a + a.b) })).sort((x, y) => y.pBest - x.pBest || y.exp - x.exp);
  return { pick: { ...arms[pick], pBest: wins[pick] / N }, ranked };
}

// Statistiche per tecnica, da sola.
export function techStats(sessions, techs) {
  return techs.map(t => {
    const xs = sessions.filter(s => s.techniqueId === t.id && s.intensity).map(s => s.intensity);
    return { ...t, n: xs.length, mean: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null };
  });
}

// ---------- Pausa ideale e orario ----------
function withGaps(sessions) {
  const sorted = [...sessions].sort((a, b) => new Date(a.date) - new Date(b.date));
  return sorted.map((s, i) => ({ ...s, gap: i ? daysBetween(sorted[i - 1].date, s.date) : null }));
}
export const GAP_BUCKETS = [
  { id: '0', label: 'stesso giorno', phrase: 'quando lo rifai lo stesso giorno', test: g => g === 0 },
  { id: '1', label: '1 giorno', phrase: 'con 1 giorno di pausa', test: g => g === 1 },
  { id: '2-3', label: '2–3 giorni', phrase: 'con 2–3 giorni di pausa', test: g => g >= 2 && g <= 3 },
  { id: '4+', label: '4 o più', phrase: 'con 4 o più giorni di pausa', test: g => g >= 4 },
];
export function restAnalysis(sessions) {
  const g = withGaps(sessions).filter(s => s.gap != null && s.intensity);
  const rows = GAP_BUCKETS.map(b => {
    const xs = g.filter(s => b.test(s.gap)).map(s => s.intensity);
    return { ...b, n: xs.length, avg: xs.length ? round1(xs.reduce((a, c) => a + c, 0) / xs.length) : null };
  });
  const valid = rows.filter(r => r.n >= 3);
  const best = valid.length >= 2 ? valid.reduce((a, b) => (b.avg > a.avg ? b : a)) : null;
  return { rows, best };
}
export const TIME_BUCKETS = [
  { id: 'mattina', label: 'Mattina', test: h => h >= 5 && h < 12 },
  { id: 'pomeriggio', label: 'Pomeriggio', test: h => h >= 12 && h < 18 },
  { id: 'sera', label: 'Sera', test: h => h >= 18 && h < 23 },
  { id: 'notte', label: 'Notte', test: h => h >= 23 || h < 5 },
];
export function timeAnalysis(sessions) {
  return TIME_BUCKETS.map(b => {
    const xs = sessions.filter(s => s.intensity && b.test(new Date(s.date).getHours())).map(s => s.intensity);
    return { ...b, n: xs.length, avg: xs.length ? round1(xs.reduce((a, c) => a + c, 0) / xs.length) : null };
  });
}

// ---------- Correlazioni benessere ----------
export function pearson(xs, ys) {
  const n = xs.length; if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  if (!sxx || !syy) return null;
  return sxy / Math.sqrt(sxx * syy);
}
const DIET = { deficit: -1, mantenimento: 0, surplus: 1 };
export const FACTORS = [
  { id: 'sleep', label: 'Il sonno', get: c => c.sleep },
  { id: 'stress', label: 'Lo stress', get: c => c.stress },
  { id: 'energy', label: 'L\'energia', get: c => c.energy },
  { id: 'mood', label: 'L\'umore', get: c => c.mood },
  { id: 'training', label: 'L\'allenamento', get: c => (c.training && c.training !== 'riposo' ? 1 : 0) },
  { id: 'diet', label: 'Le calorie', get: c => DIET[c.diet] },
  { id: 'alcohol', label: 'L\'alcol', get: c => (c.alcohol ? 1 : 0) },
];
export const MIN_CORR_N = 10;
export function correlations(checkins) {
  return FACTORS.map(f => {
    const pts = checkins.filter(c => c.desire != null && f.get(c) != null);
    const r = pearson(pts.map(f.get), pts.map(c => c.desire));
    return { ...f, n: pts.length, flat: pts.length >= MIN_CORR_N && r == null, r: pts.length >= MIN_CORR_N && r != null ? Math.round(r * 100) / 100 : null };
  });
}

// ---------- Calorie (Compendium of Physical Activities, codici 14010–14030) ----------
const METS = { solo: { calma: 1.3, normale: 1.5, intensa: 1.8 }, partner: { calma: 1.3, normale: 1.8, intensa: 2.8 } };
export function kcal(session, weightKg) {
  if (!weightKg || !session.durationMin) return null;
  const met = METS[session.kind === 'partner' ? 'partner' : 'solo'][session.pace || 'normale'];
  return Math.round(met * weightKg * session.durationMin / 60);
}

// ---------- Kegel ----------
export const KEGEL_LEVELS = [
  { lvl: 1, hold: 3, relax: 3, reps: 10, sets: 2, quick: 0 },
  { lvl: 2, hold: 5, relax: 5, reps: 10, sets: 3, quick: 10 },
  { lvl: 3, hold: 6, relax: 6, reps: 12, sets: 3, quick: 10 },
  { lvl: 4, hold: 8, relax: 8, reps: 12, sets: 3, quick: 15 },
  { lvl: 5, hold: 10, relax: 10, reps: 10, sets: 3, quick: 20 },
  { lvl: 6, hold: 10, relax: 8, reps: 15, sets: 3, quick: 20 },
];
export const kegelLevel = done => KEGEL_LEVELS[Math.min(KEGEL_LEVELS.length - 1, Math.floor(done / 7))];
export function kegelSteps(L) {
  const steps = [];
  for (let s = 0; s < L.sets; s++) {
    for (let r = 0; r < L.reps; r++) {
      steps.push({ kind: 'hold', label: 'Contrai', sec: L.hold, set: s + 1, rep: r + 1 });
      steps.push({ kind: 'relax', label: 'Rilascia del tutto', sec: L.relax, set: s + 1, rep: r + 1 });
    }
    for (let q = 0; q < L.quick; q++) {
      steps.push({ kind: 'hold', label: 'Contrazione rapida', sec: 1, set: s + 1, quick: true });
      steps.push({ kind: 'relax', label: 'Molla', sec: 1, set: s + 1, quick: true });
    }
    if (s < L.sets - 1) steps.push({ kind: 'rest', label: 'Pausa', sec: 30, set: s + 1 });
  }
  for (let r = 0; r < 5; r++) {
    steps.push({ kind: 'reverse', label: 'Reverse: spingi piano verso il basso', sec: 5, rev: r + 1 });
    steps.push({ kind: 'relax', label: 'Rilascia', sec: 5, rev: r + 1 });
  }
  return steps;
}

// ---------- Serie ----------
export function dayStreak(dayKeys, today = new Date()) {
  const set = new Set(dayKeys);
  let d = parseDay(dayKey(today));
  if (!set.has(dayKey(d))) d = addDays(d, -1); // la serie non si rompe finché oggi non è finito
  let n = 0;
  while (set.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return n;
}
export function longestStreak(dayKeys) {
  const days = [...new Set(dayKeys)].sort();
  let best = 0, cur = 0, prev = null;
  for (const k of days) { cur = prev && daysBetween(parseDay(prev), parseDay(k)) === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = k; }
  return best;
}

// ---------- Contesto comune ----------
export function buildContext(V) {
  const sessions = V.list('sessions').sort((a, b) => new Date(b.date) - new Date(a.date));
  const checkins = V.list('checkins').sort((a, b) => b.day.localeCompare(a.day));
  const kegel = V.list('kegel');
  const health = V.list('health');
  const ideas = V.list('ideas');
  const library = V.list('library');
  const fantasies = V.list('fantasies');
  const toys = V.list('toys');
  const protocols = V.list('protocols');
  setCustomProtocols(protocols);
  const st = V.settings();
  const weight = st.weightKg;
  const totalKcal = sessions.reduce((a, s) => a + (kcal(s, weight) || 0), 0);
  const kegelDays = kegel.map(k => dayKey(k.date));
  return {
    sessions, checkins, kegel, health, ideas, library, fantasies, toys, protocols, settings: st, weight, totalKcal,
    guided: sessions.filter(s => s.protocolId),
    checkinStreak: dayStreak(checkins.map(c => c.day)),
    kegelStreak: dayStreak(kegelDays),
    kegelLongest: longestStreak(kegelDays),
    checkinLongest: longestStreak(checkins.map(c => c.day)),
  };
}

// ---------- Cosa ti porta agli orgasmi migliori ----------
// Per ogni fattore sì/no confronta l'intensità media delle sessioni con il fattore e senza, nella stessa
// popolazione (es. il sonno solo dove c'è il check-in di quel giorno). Sotto MIN_CASES casi per lato: niente.
export const MIN_CASES = 5;
export function bestFactors(ctx, { techs = [], toys = ctx.toys || [], library = ctx.library || [] } = {}) {
  const base = withGaps(ctx.sessions).filter(s => s.intensity);
  const byDay = Object.fromEntries(ctx.checkins.map(c => [c.day, c]));
  const libTags = Object.fromEntries(library.map(x => [x.id, x.tag || []]));
  const F = [];
  const add = (group, label, test, pop = () => true) => F.push({ group, label, test, pop });
  for (const p of allProtocols()) add('Protocollo', `Edging ${p.name.toLowerCase()}`, s => s.protocolId === p.id);
  for (const t of techs) add('Tecnica', t.nome, s => s.techniqueId === t.id);
  for (const t of toys) add('Toy', t.nome, s => !!s.toyIds?.includes(t.id));
  for (const tag of [...new Set(library.flatMap(x => x.tag || []))]) add('Contenuto', `#${tag}`, s => !!s.libraryIds?.some(id => libTags[id]?.includes(tag)));
  for (const b of GAP_BUCKETS) add('Pausa', `Pausa: ${b.label}`, s => b.test(s.gap), s => s.gap != null);
  for (const b of TIME_BUCKETS) add('Orario', b.label, s => b.test(new Date(s.date).getHours()));
  add('Sonno', 'Almeno 7 ore di sonno la notte prima', s => byDay[dayKey(s.date)].sleep >= 7, s => byDay[dayKey(s.date)]?.sleep != null);
  add('Allenamento', 'Allenamento quel giorno', s => byDay[dayKey(s.date)].training !== 'riposo', s => !!byDay[dayKey(s.date)]?.training);
  add('Allenamento', 'Pesi quel giorno', s => ['pesi', 'entrambi'].includes(byDay[dayKey(s.date)].training), s => !!byDay[dayKey(s.date)]?.training);
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const vari = (xs, m) => xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1);
  return F.map(f => {
    const pop = base.filter(f.pop);
    const yes = pop.filter(f.test).map(s => s.intensity), no = pop.filter(s => !f.test(s)).map(s => s.intensity);
    if (yes.length < MIN_CASES || no.length < MIN_CASES) return null;
    const a = mean(yes), b = mean(no);
    // Intervallo al 95% della differenza (Welch). Con pochi casi è largo: la differenza conta solo se lo supera.
    const margin = 1.96 * Math.sqrt(vari(yes, a) / yes.length + vari(no, b) / no.length);
    const diff = Math.round((a - b) * 10) / 10;
    return { group: f.group, label: f.label, with: round1(a), without: round1(b), diff, n: yes.length, nWithout: no.length, margin: round1(margin), solid: Math.abs(a - b) > margin };
  }).filter(Boolean).sort((x, y) => y.diff - x.diff);
}

// ---------- Erezione al mattino ----------
const MORNING = { si: 1, parziale: 0.5, no: 0 };
export function morningTrend(checkins, weeks = 8) {
  const w0 = startOfWeek(new Date());
  const rows = Array.from({ length: weeks }, (_, i) => {
    const a = addDays(w0, -7 * (weeks - 1 - i)), b = addDays(a, 7);
    const xs = checkins.filter(c => c.morningErection && parseDay(c.day) >= a && parseDay(c.day) < b).map(c => MORNING[c.morningErection]);
    return { a, n: xs.length, pct: xs.length ? Math.round(100 * xs.reduce((s, x) => s + x, 0) / xs.length) : null };
  });
  // Allarme: almeno 10 risposte nelle ultime 3 settimane e nessuna erezione piena.
  const since = addDays(new Date(), -21);
  const recent = checkins.filter(c => c.morningErection && parseDay(c.day) >= since);
  const absent = recent.length >= 10 && !recent.some(c => c.morningErection === 'si');
  return { rows, absent, answered: checkins.filter(c => c.morningErection).length };
}

// ---------- Sfida di astinenza ----------
// settings.challenge = { goalDays, startedAt } quando è attiva; settings.challengeLog = sfide chiuse.
const orgasms = sessions => sessions.filter(s => s.orgasm !== false).sort((a, b) => new Date(a.date) - new Date(b.date));
export function challengeState(ctx, now = new Date()) {
  const ch = ctx.settings.challenge;
  const ors = orgasms(ctx.sessions);
  let record = 0;
  for (let i = 1; i < ors.length; i++) record = Math.max(record, daysBetween(ors[i - 1].date, ors[i].date));
  const last = ors.at(-1);
  const current = last ? daysBetween(last.date, now) : null;
  if (!ch) return { active: false, record: Math.max(record, current || 0), current };
  // Il form salva l'orario al minuto: una sessione dello stesso minuto dell'inizio chiude la sfida solo se è
  // stata salvata dopo l'inizio. Una data futura non la chiude.
  const exact = new Date(ch.startedAt), start = new Date(exact); start.setSeconds(0, 0);
  const isAfter = s => { const d = new Date(s.date); return d <= now && (d > exact || (d >= start && (s.updatedAt || 0) > +exact)); };
  const after = ors.find(isAfter);
  const before = ors.filter(s => !isAfter(s) && new Date(s.date) <= now && s.intensity).slice(-10).map(s => s.intensity);
  const avgBefore = before.length ? round1(before.reduce((a, b) => a + b, 0) / before.length) : null;
  const sinceLast = last && new Date(last.date) < start ? daysBetween(last.date, now) : daysBetween(start, now);
  if (!after) {
    const days = daysBetween(start, now);
    return { active: true, ended: false, goal: ch.goalDays, days, streak: Math.max(days, sinceLast), done: days >= ch.goalDays, record: Math.max(record, current || 0), avgBefore };
  }
  const days = daysBetween(start, after.date);
  return { active: true, ended: true, goal: ch.goalDays, days, success: days >= ch.goalDays, after: after.intensity, avgBefore, record: Math.max(record, current || 0) };
}

// ---------- Salute: test e scadenze ----------
export function healthDue(health, today = new Date()) {
  const out = [];
  const tests = health.filter(h => h.type === 'test' && h.everyMonths);
  const latestByKind = {};
  for (const t of tests) if (!latestByKind[t.title] || t.date > latestByKind[t.title].date) latestByKind[t.title] = t;
  for (const t of Object.values(latestByKind)) {
    const due = new Date(t.date); due.setMonth(due.getMonth() + Number(t.everyMonths));
    out.push({ title: t.title, due, days: daysBetween(today, due), kind: 'test' });
  }
  for (const e of health.filter(h => h.type === 'scadenza' && h.date)) {
    out.push({ title: e.title, due: new Date(e.date), days: daysBetween(today, new Date(e.date)), kind: 'scadenza' });
  }
  return out.sort((a, b) => a.due - b.due);
}

// ---------- Trofei ----------
const cnt = n => x => Math.min(1, x / n);
export const TROPHIES = [
  { id: 'primo', name: 'Primo passo', desc: 'Registra la prima sessione', p: c => cnt(1)(c.sessions.length) },
  { id: 'dieci', name: 'Dieci sessioni', desc: 'Dieci sessioni nel diario', p: c => cnt(10)(c.sessions.length) },
  { id: 'cinquanta', name: 'Archivio serio', desc: 'Cinquanta sessioni nel diario', p: c => cnt(50)(c.sessions.length) },
  { id: 'guidato', name: 'Primo edging', desc: 'Completa una sessione di edging guidata', p: c => cnt(1)(c.guided.length) },
  { id: 'esploratore', name: 'Esploratore', desc: 'Prova tutti e sei i protocolli di edging', p: c => cnt(PROTOCOLS.length)(new Set(c.guided.map(s => s.protocolId).filter(id => PROTOCOLS.some(p => p.id === id))).size) },
  { id: 'controllo3', name: 'Mani salde', desc: 'Fermati tre volte sul punto di venire nella stessa sessione', p: c => cnt(3)(Math.max(0, ...c.sessions.map(s => s.edgeCycles || 0))) },
  { id: 'controllo5', name: 'Pieno controllo', desc: 'Fermati cinque volte sul punto di venire nella stessa sessione', p: c => cnt(5)(Math.max(0, ...c.sessions.map(s => s.edgeCycles || 0))) },
  { id: 'maratona', name: 'Senza fretta', desc: 'Almeno 45 minuti di piacere prima di venire', p: c => cnt(45)(Math.max(0, ...c.sessions.map(s => s.durationMin || 0))) },
  { id: 'dieci-pieno', name: 'Dieci pieno', desc: 'Un orgasmo da 10 su 10, di quelli che ti svuotano', p: c => cnt(10)(Math.max(0, ...c.sessions.map(s => s.intensity || 0))) === 1 ? 1 : 0 },
  { id: 'pausa', name: 'La pausa paga', desc: 'Vieni da 8 in su dopo almeno 3 giorni a secco', p: c => withGaps(c.sessions).some(s => s.gap >= 3 && s.intensity >= 8) ? 1 : 0 },
  { id: 'checkin7', name: 'Una settimana di ascolto', desc: 'Check-in 7 giorni di fila', p: c => cnt(7)(c.checkinLongest) },
  { id: 'checkin30', name: 'Ti conosci', desc: 'Trenta check-in in totale', p: c => cnt(30)(c.checkins.length) },
  { id: 'kegel7', name: 'Base solida', desc: 'Kegel 7 giorni di fila', p: c => cnt(7)(c.kegelLongest) },
  { id: 'kegel30', name: 'Pavimento d\'acciaio', desc: 'Trenta allenamenti Kegel', p: c => cnt(30)(c.kegel.length) },
  { id: 'kegel-l4', name: 'Livello 4', desc: 'Sblocca il livello 4 del programma Kegel', p: c => cnt(21)(c.kegel.length) },
  { id: 'test', name: 'Prevenzione', desc: 'Registra il primo test', p: c => cnt(1)(c.health.filter(h => h.type === 'test').length) },
  { id: 'in-regola', name: 'In regola', desc: 'Ultimo test fatto negli ultimi 6 mesi', p: c => c.health.some(h => h.type === 'test' && daysBetween(h.date, new Date()) <= 183) ? 1 : 0 },
  { id: 'idee5', name: 'Curioso', desc: 'Aggiungi cinque idee', p: c => cnt(5)(c.ideas.length) },
  { id: 'provate5', name: 'Sperimentatore', desc: 'Prova cinque idee', p: c => cnt(5)(c.ideas.filter(i => i.status === 'provato' || i.status === 'preferito').length) },
  { id: 'preferito', name: 'Nuovo preferito', desc: 'Un\'idea provata diventa preferita', p: c => cnt(1)(c.ideas.filter(i => i.status === 'preferito').length) },
  { id: 'kcal1000', name: 'Mille calorie', desc: '1000 kcal stimate in totale', p: c => cnt(1000)(c.totalKcal) },
  { id: 'analista', name: 'Analista', desc: 'Dieci check-in: scopri cosa muove la tua voglia', p: c => cnt(MIN_CORR_N)(c.checkins.length) },
  // v2: tecniche, toy, libreria, fantasie, sfide, salute
  { id: 'tecnica1', name: 'Prima tecnica', desc: 'Usa una tecnica in una sessione', p: c => cnt(1)(techsUsed(c).size) },
  { id: 'tecniche5', name: 'Repertorio', desc: 'Prova cinque tecniche diverse', p: c => cnt(5)(techsUsed(c).size) },
  { id: 'tecniche-base', name: 'Le basi', desc: 'Prova tutte le tecniche di livello base', p: c => { const u = techsUsed(c); const b = BASE_TECHS(); return cnt(b.length)(b.filter(id => u.has(id)).length); } },
  { id: 'toy1', name: 'Primo toy', desc: 'Aggiungi un toy all\'inventario', p: c => cnt(1)((c.toys || []).filter(t => t.attivo !== false).length) },
  { id: 'toy10', name: 'Compagno fidato', desc: 'Usa lo stesso toy in dieci sessioni', p: c => cnt(10)(Math.max(0, ...(c.toys || []).map(t => c.sessions.filter(s => s.toyIds?.includes(t.id)).length))) },
  { id: 'lib5', name: 'Archivio personale', desc: 'Cinque contenuti nella libreria', p: c => cnt(5)((c.library || []).length) },
  { id: 'lib10', name: 'Collegato', desc: 'Collega un contenuto a dieci sessioni', p: c => cnt(10)(c.sessions.filter(s => s.libraryIds?.length).length) },
  { id: 'fant1', name: 'Nero su bianco', desc: 'Scrivi la prima fantasia', p: c => cnt(1)((c.fantasies || []).length) },
  { id: 'fant-provata', name: 'Dalla testa alla realtà', desc: 'Una fantasia provata con partner', p: c => cnt(1)((c.fantasies || []).filter(f => f.stato === 'provata con partner').length) },
  { id: 'sfida1', name: 'Tenuta', desc: 'Completa una sfida di astinenza', p: c => cnt(1)(challengesWon(c).length) },
  { id: 'sfida14', name: 'Due settimane', desc: 'Completa una sfida di almeno 14 giorni', p: c => cnt(1)(challengesWon(c).filter(x => x.goalDays >= 14).length) },
  { id: 'mattino14', name: 'Segnale di salute', desc: 'Registra l\'erezione al mattino in 14 check-in', p: c => cnt(14)(c.checkins.filter(x => x.morningErection).length) },
];
function techsUsed(c) { return new Set(c.sessions.map(s => s.techniqueId).filter(Boolean)); }
const BASE_TECHS = () => TECHNIQUES.filter(t => t.livello === 'base' && t.guidata).map(t => t.id);
function challengesWon(c) {
  const log = (c.settings.challengeLog || []).filter(x => x.success);
  const now = c.settings.challenge ? challengeState(c) : null;
  return now && ((now.ended && now.success) || now.done) ? [...log, { goalDays: now.goal }] : log;
}

// Restituisce i trofei appena sbloccati (da salvare con la data).
export function evaluateTrophies(ctx, unlocked) {
  const have = new Set(unlocked.map(t => t.id));
  return TROPHIES.filter(t => !have.has(t.id) && t.p(ctx) >= 1);
}

// ---------- Riepilogo settimanale ----------
export function weeklyInsights(ctx) {
  const out = [];
  const w0 = startOfWeek(new Date()), w1 = addDays(w0, -7);
  const inWeek = (s, a) => { const d = new Date(s.date); return d >= a && d < addDays(a, 7); };
  const thisW = ctx.sessions.filter(s => inWeek(s, w0)), lastW = ctx.sessions.filter(s => inWeek(s, w1));
  const avg = xs => xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  const ai0 = avg(thisW.filter(s => s.intensity).map(s => s.intensity)), ai1 = avg(lastW.filter(s => s.intensity).map(s => s.intensity));
  if (thisW.length || lastW.length) {
    let t = `Questa settimana ${thisW.length} ${thisW.length === 1 ? 'sessione' : 'sessioni'}, la scorsa ${lastW.length}.`;
    if (ai0 != null && ai1 != null) t += ` Orgasmo medio ${fmtNum(ai0)} contro ${fmtNum(ai1)}.`;
    out.push(t);
  }
  const rest = restAnalysis(ctx.sessions);
  if (rest.best) out.push(`Vieni più forte ${rest.best.phrase}: orgasmo medio ${fmtNum(rest.best.avg)} su ${rest.best.n} sessioni.`);
  const sug = suggestProtocol(ctx.guided);
  const top = sug.ranked[0];
  if (ctx.guided.length >= 6 && top.n >= 2) out.push(`Il protocollo di edging che ti fa venire più forte è ${top.name}: orgasmo medio ${fmtNum(round1(top.mean))} su ${top.n} sessioni.`);
  else if (sug.untried) out.push(`Hai ancora ${sug.untried} ${sug.untried === 1 ? 'protocollo' : 'protocolli'} di edging da provare: l\'algoritmo ha bisogno anche di quelli per capire cosa funziona per te.`);
  const cors = correlations(ctx.checkins).filter(c => c.r != null && Math.abs(c.r) >= 0.3).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  if (cors[0]) out.push(`La tua voglia ${cors[0].r > 0 ? 'sale' : 'scende'} quando sale ${cors[0].label.toLowerCase()} (r = ${String(cors[0].r).replace('.', ',')}).`);
  else if (ctx.checkins.length < MIN_CORR_N) out.push(`Mancano ${MIN_CORR_N - ctx.checkins.length} check-in per vedere cosa muove la tua voglia.`);
  const due = healthDue(ctx.health).find(d => d.days <= 30);
  if (due) out.push(due.days < 0 ? `${due.title}: scaduto da ${-due.days} giorni.` : `${due.title}: tra ${due.days} giorni.`);
  return out;
}

// ---------- Soglie personali della sessione guidata ----------
// La soglia di stop parte da 8. Se nelle ultime 6 sessioni guidate sei venuto senza volerlo almeno 2 volte
// scende di 1; se per 6 sessioni di fila hai retto tutti gli stop senza incidenti sale di 1. Ripartenza = soglia − 3.
export const THRESHOLD_MIN = 6, THRESHOLD_MAX = 9, BASE_PEAK = 8;
export function personalThresholds(guided, manual = 'auto') {
  if (manual !== 'auto' && Number(manual) >= THRESHOLD_MIN && Number(manual) <= THRESHOLD_MAX) {
    const peak = Number(manual);
    return { peak, resume: peak - 3, auto: false, reason: 'Soglia fissata da te in Impostazioni.' };
  }
  const xs = [...guided].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);
  const current = xs.find(s => s.peakLevel)?.peakLevel || BASE_PEAK;
  if (xs.length < 4) return { peak: current, resume: current - 3, auto: true, reason: 'Soglia standard: dopo 4 sessioni guidate si adatta a te.' };
  const accidents = xs.filter(s => s.accident).length;
  let peak = current, reason = 'Soglia stabile: va bene così.';
  if (accidents >= 2) { peak = Math.max(THRESHOLD_MIN, current - 1); reason = `Nelle ultime ${xs.length} sessioni sei venuto prima del previsto ${accidents} volte: ti fermo un livello prima.`; }
  else if (xs.length >= 6 && accidents === 0 && xs.every(s => s.peakLevel === current && (s.edgeCycles || 0) >= (protocolById(s.protocolId)?.cycles || 1))) {
    peak = Math.min(THRESHOLD_MAX, current + 1);
    if (peak > current) reason = 'Sei sessioni di fila con tutti gli stop retti: ti lascio salire un livello in più.';
  }
  return { peak, resume: peak - 3, auto: true, reason };
}

// ---------- Controllo nel tempo ----------
// Per ogni periodo: minuti della prima salita fino alla soglia, stop retti, quota di sessioni finite prima del previsto.
export function controlRows(guided, periods) {
  return periods.map(p => {
    const xs = guided.filter(s => { const d = new Date(s.date); return d >= p.a && d < p.b; });
    const climbs = xs.filter(s => s.climbSec > 0).map(s => s.climbSec / 60);
    const avg = v => (v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null);
    return { ...p, n: xs.length, climbMin: avg(climbs), cycles: avg(xs.map(s => s.edgeCycles || 0)), accidentPct: xs.length ? Math.round(100 * xs.filter(s => s.accident).length / xs.length) : null };
  });
}

// ---------- Qualità dell'erezione nelle sessioni (1–5) ----------
// Avviso se la media delle ultime 4 settimane è almeno 1 punto sotto quella delle 8 precedenti (almeno 5 casi per parte).
export function erectionTrend(sessions, now = new Date()) {
  const xs = sessions.filter(s => s.erection >= 1 && s.erection <= 5);
  const t4 = addDays(now, -28), t12 = addDays(now, -84);
  const recent = xs.filter(s => new Date(s.date) >= t4).map(s => s.erection);
  const before = xs.filter(s => new Date(s.date) >= t12 && new Date(s.date) < t4).map(s => s.erection);
  const avg = v => (v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null);
  const r = avg(recent), b = avg(before);
  const drop = recent.length >= 5 && before.length >= 5 && b - r >= 1;
  return { recent: r, before: b, nRecent: recent.length, nBefore: before.length, drop, answered: xs.length };
}

// ---------- Voce rapida ----------
// Valori tipici delle ultime dieci sessioni da solo: mediana dei numeri, ritmo più frequente.
export function quickDefaults(sessions) {
  const xs = [...sessions].filter(s => s.kind !== 'partner').sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 10);
  const med = (f, d) => { const v = xs.map(f).filter(x => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : d; };
  const paces = xs.map(s => s.pace).filter(Boolean);
  const pace = ['normale', 'calma', 'intensa'].sort((a, b) => paces.filter(x => x === b).length - paces.filter(x => x === a).length)[0];
  return { durationMin: med(s => s.durationMin, 15), intensity: med(s => s.intensity, 7), satisfaction: med(s => s.satisfaction, 7), pace, n: xs.length };
}

// ---------- Sorprendimi ----------
// Ogni toy o contenuto riceve un valore campionato: media delle intensità con un prior di 2 sessioni a 6,
// più rumore che si stringe con i dati. Vince il più alto: chi è poco provato ha ancora le sue occasioni.
function sampleScore(intensities) {
  const n = intensities.length, m = (intensities.reduce((a, b) => a + b, 0) + 12) / (n + 2);
  return m + gauss() * 2 / Math.sqrt(n + 2);
}
export function surprise(ctx, techIds, { pToy = 0.7, pContent = 0.8 } = {}) {
  const pair = suggestPair(ctx.guided, techIds).pick;
  const tech = TECHNIQUES.find(t => t.id === pair.techId) || null;
  const byIds = (key, id) => ctx.sessions.filter(s => s.intensity && s[key]?.includes(id)).map(s => s.intensity);
  const best = (items, key) => items.map(x => ({ x, v: sampleScore(byIds(key, x.id)) })).sort((a, b) => b.v - a.v)[0]?.x || null;
  const active = ctx.toys.filter(t => t.attivo !== false);
  const needed = tech?.richiede ? active.filter(t => tech.richiede.includes(t.tipo)) : null;
  const toy = needed?.length ? best(needed, 'toyIds') : active.length && Math.random() < pToy ? best(active, 'toyIds') : null;
  const content = ctx.library.length && Math.random() < pContent ? best(ctx.library, 'libraryIds') : null;
  return { protocolId: pair.protocolId, techId: pair.techId, toy, content };
}
