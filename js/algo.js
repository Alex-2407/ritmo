// Algoritmi: protocolli guidati con apprendimento (Thompson sampling), pausa ideale,
// correlazioni, calorie, livelli Kegel, trofei e riepilogo settimanale.
import { dayKey, parseDay, daysBetween, addDays, startOfWeek, round1, fmtNum } from './util.js';

// ---------- Protocolli della sessione guidata ----------
export const PROTOCOLS = [
  { id: 'breve', name: 'Breve', warmup: 3, cycles: 1, about: 'Riscaldamento corto e un solo stop prima di venire. Per quando hai dieci minuti.' },
  { id: 'classico', name: 'Classico', warmup: 5, cycles: 2, about: 'Due stop prima di venire: il punto di partenza per imparare l\'edging.' },
  { id: 'lungo', name: 'Lungo', warmup: 8, cycles: 3, about: 'Tre stop: la tensione accumulata rende l\'orgasmo più lungo e più forte.' },
  { id: 'maratona', name: 'Maratona', warmup: 10, cycles: 5, about: 'Cinque stop. Serve controllo vero sull\'eiaculazione; se ce l\'hai, ripaga.' },
  { id: 'lento', name: 'Lento', warmup: 12, cycles: 2, about: 'Presa leggera e metà velocità dall\'inizio alla fine. Il glande diventa sensibilissimo.' },
  { id: 'respiro', name: 'Respiro', warmup: 6, cycles: 3, about: 'Ritmo legato al respiro e pavimento pelvico rilassato in ogni stop. Allena il controllo senza stringere.' },
];
export const protocolById = id => PROTOCOLS.find(p => p.id === id);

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
  return PROTOCOLS.map(p => {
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
  const P = Object.fromEntries(PROTOCOLS.map(p => [p.id, sums(sessions, s => s.protocolId === p.id)]));
  const T = new Map([FREE, ...techIds].map(t => [t, sums(sessions, tech(t))]));
  const arms = [];
  for (const p of PROTOCOLS) for (const t of [FREE, ...techIds]) {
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
  const st = V.settings();
  const weight = st.weightKg;
  const totalKcal = sessions.reduce((a, s) => a + (kcal(s, weight) || 0), 0);
  const kegelDays = kegel.map(k => dayKey(k.date));
  return {
    sessions, checkins, kegel, health, ideas, library, fantasies, toys, settings: st, weight, totalKcal,
    guided: sessions.filter(s => s.protocolId),
    checkinStreak: dayStreak(checkins.map(c => c.day)),
    kegelStreak: dayStreak(kegelDays),
    kegelLongest: longestStreak(kegelDays),
    checkinLongest: longestStreak(checkins.map(c => c.day)),
  };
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
  { id: 'esploratore', name: 'Esploratore', desc: 'Prova tutti e sei i protocolli di edging', p: c => cnt(PROTOCOLS.length)(new Set(c.guided.map(s => s.protocolId)).size) },
  { id: 'controllo3', name: 'Mani salde', desc: 'Fermati tre volte prima di venire nella stessa sessione', p: c => cnt(3)(Math.max(0, ...c.sessions.map(s => s.edgeCycles || 0))) },
  { id: 'controllo5', name: 'Pieno controllo', desc: 'Fermati cinque volte prima di venire nella stessa sessione', p: c => cnt(5)(Math.max(0, ...c.sessions.map(s => s.edgeCycles || 0))) },
  { id: 'maratona', name: 'Senza fretta', desc: 'Una sessione di almeno 45 minuti prima di venire', p: c => cnt(45)(Math.max(0, ...c.sessions.map(s => s.durationMin || 0))) },
  { id: 'dieci-pieno', name: 'Dieci pieno', desc: 'Un orgasmo da 10 su 10', p: c => cnt(10)(Math.max(0, ...c.sessions.map(s => s.intensity || 0))) === 1 ? 1 : 0 },
  { id: 'pausa', name: 'La pausa paga', desc: 'Orgasmo da 8 in su dopo almeno 3 giorni senza venire', p: c => withGaps(c.sessions).some(s => s.gap >= 3 && s.intensity >= 8) ? 1 : 0 },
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
];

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
