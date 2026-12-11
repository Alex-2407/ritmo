// Riepilogo della settimana a "storie": schede a tutto schermo che scorrono da sole.
// Tocco a destra = avanti, a sinistra = indietro, tieni premuto = pausa.
import { h, clear, dayKey, startOfWeek, addDays, fmtDay, fmtTime, fmtNum, round1, modal } from './util.js';
import { bestFactors, restAnalysis, suggestPair, protocolById } from './algo.js';
import { techById, suggestableTechIds, TECHNIQUES } from './techniques.js';

const SLIDE_MS = 6500;
const GIORNI = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

// La settimana da raccontare: la domenica quella in corso, gli altri giorni quella appena finita.
export function recapWeekStart(now = new Date()) {
  const w0 = startOfWeek(now);
  return now.getDay() === 0 ? w0 : addDays(w0, -7);
}
export const recapKey = (now = new Date()) => dayKey(recapWeekStart(now));
// "Nuovo" la domenica e il lunedì, finché non lo apri.
export function recapIsNew(settings, now = new Date()) {
  return [0, 1].includes(now.getDay()) && settings.recapSeen !== recapKey(now);
}

// Numeri della settimana che inizia in w0. Funzione pura: la usano anche i test.
export function weekRecap(ctx, w0) {
  const end = addDays(w0, 7), prev = addDays(w0, -7);
  const inRange = (s, a, b) => { const d = new Date(s.date); return d >= a && d < b; };
  const week = ctx.sessions.filter(s => inRange(s, w0, end));
  const last = ctx.sessions.filter(s => inRange(s, prev, w0));
  const avg = xs => xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  const ints = week.filter(s => s.orgasm !== false && s.intensity).map(s => s.intensity);
  const perDay = Array.from({ length: 7 }, (_, i) => {
    const day = dayKey(addDays(w0, i));
    const xs = week.filter(s => dayKey(s.date) === day && s.intensity).map(s => s.intensity);
    return xs.length ? Math.max(...xs) : 0;
  });
  const best = [...week].filter(s => s.intensity).sort((a, b) => (b.intensity - a.intensity) || ((b.satisfaction || 0) - (a.satisfaction || 0)))[0] || null;
  const guided = week.filter(s => s.protocolId);
  return {
    w0, n: week.length, minutes: week.reduce((a, s) => a + (s.durationMin || 0), 0), orgasms: ints.length,
    avg: avg(ints), avgPrev: avg(last.filter(s => s.orgasm !== false && s.intensity).map(s => s.intensity)),
    perDay, best, guided: guided.length, stops: guided.reduce((a, s) => a + (s.edgeCycles || 0), 0),
    accidents: guided.filter(s => s.accident).length,
  };
}

function countUp(el, to, decimals = 0) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || typeof to !== 'number') { el.textContent = fmtNum(to); return; }
  const t0 = performance.now(), dur = 900;
  const step = now => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - (1 - p) ** 3;
    el.textContent = fmtNum(decimals ? round1(to * e) : Math.round(to * e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function openRecap(App, { runGuided } = {}) {
  const ctx = App.ctx();
  const w0 = recapWeekStart();
  const r = weekRecap(ctx, w0);
  App.V.saveSettings({ recapSeen: recapKey() });
  const range = `${fmtDay(w0)} – ${fmtDay(addDays(w0, 6))}`;

  const slides = [];
  const big = (v, dec) => { const b = h('div', { class: 'huge' }, '0'); b.count = () => countUp(b, v, dec); return b; };
  if (r.n) {
    const b = big(r.n);
    slides.push({ tone: 'wine', els: [h('p', { class: 'k' }, range), b, h('h2', null, r.n === 1 ? 'sessione' : 'sessioni'),
      h('p', null, `${r.minutes} minuti tutti per te${r.orgasms ? `, ${r.orgasms} ${r.orgasms === 1 ? 'orgasmo' : 'orgasmi'}` : ''}.`)], count: [b] });
  } else {
    slides.push({ tone: 'moon', els: [h('p', { class: 'k' }, range), h('h2', null, 'Settimana di pausa'),
      h('p', null, 'Nessuna sessione registrata. Anche il riposo conta: la prossima volta arriverai più carico.')] });
  }
  if (r.avg != null) {
    const b = big(r.avg, 1);
    const delta = r.avgPrev != null ? round1(r.avg - r.avgPrev) : null;
    const max = Math.max(10, ...r.perDay);
    slides.push({ tone: 'rose', els: [h('p', { class: 'k' }, 'Orgasmo medio'), b,
      h('p', { class: delta > 0 ? 'up' : delta < 0 ? 'down' : '' }, delta == null ? 'Prima settimana da confrontare.' : delta === 0 ? 'Uguale alla settimana prima.' : `${delta > 0 ? '+' : ''}${fmtNum(delta)} rispetto alla settimana prima.`),
      h('div', null, h('div', { class: 'minibars' }, r.perDay.map((v, i) => h('i', { class: v ? '' : 'zero', style: `height:${Math.max(3, v / max * 100)}%;animation-delay:${i * 60}ms` }))),
        h('div', { class: 'days' }, GIORNI.map(g => h('span', null, g))))], count: [b] });
  }
  if (r.best) {
    const p = r.best.protocolId ? protocolById(r.best.protocolId)?.name : null;
    const t = r.best.techniqueId ? techById(r.best.techniqueId)?.nome : null;
    const b = big(r.best.intensity);
    slides.push({ tone: 'candle', els: [h('p', { class: 'k' }, `Il momento migliore, ${fmtDay(r.best.date)} alle ${fmtTime(r.best.date)}`), b,
      h('h2', null, p ? App.say(`Edging ${p.toLowerCase()}`, p) : r.best.kind === 'partner' ? 'In due' : 'Da solo'),
      h('p', null, [t ? `Con ${t.toLowerCase()}. ` : '', `Piacere ${r.best.satisfaction ?? '–'} su 10, ${r.best.durationMin} minuti.`].join(''))], count: [b] });
  }
  if (r.guided) {
    const b = big(r.stops);
    slides.push({ tone: 'moon', els: [h('p', { class: 'k' }, 'Controllo'), b, h('h2', null, r.stops === 1 ? 'stop retto' : 'stop retti'),
      h('p', null, `In ${r.guided} ${r.guided === 1 ? 'sessione guidata' : 'sessioni guidate'}. ${r.accidents ? `Sei venuto prima ${r.accidents} ${r.accidents === 1 ? 'volta' : 'volte'}: niente di grave, la soglia si adatta.` : 'Mai venuto prima del previsto.'}`)], count: [b] });
  }
  const top = bestFactors(ctx, { techs: TECHNIQUES }).find(f => f.solid && f.diff > 0);
  const rest = restAnalysis(ctx.sessions).best;
  if (top || rest) {
    slides.push({ tone: 'rose', els: [h('p', { class: 'k' }, 'Cosa funziona per te'),
      h('h2', null, top ? top.label : `Pausa: ${rest.phrase}`),
      h('p', null, top ? `Orgasmo medio ${fmtNum(top.with)} contro ${fmtNum(top.without)} senza: una differenza che non è caso.` : `Orgasmo medio ${fmtNum(rest.avg)} su ${rest.n} sessioni.`)] });
  }
  const pair = suggestPair(ctx.guided, suggestableTechIds(ctx.sessions, ctx.toys)).pick;
  const sug = protocolById(pair.protocolId), tech = techById(pair.techId);
  slides.push({ tone: 'candle', last: true, els: [h('p', { class: 'k' }, 'La prossima volta'), h('h2', null, sug.name),
    h('p', null, `${tech && !App.discreet() ? `Con ${tech.nome.toLowerCase()}. ` : ''}${sug.warmup} minuti di riscaldamento, ${sug.cycles} stop.`)] });

  return playStories(App, slides, { label: 'Riepilogo della settimana', start: sl => sl.last && runGuided ? { label: 'Inizia', fn: () => runGuided(App, sug, tech) } : null });
}

// Storie a tutto schermo. slides: [{ tone, els, count?, last?, cta? }]. start(slide) può dare il pulsante finale.
export function playStories(App, slides, { label = 'Storie', start } = {}) {
  let i = 0, t0 = 0, paused = false, elapsed = 0, raf = 0, holdAt = 0;
  const bars = h('div', { class: 'bars' }, slides.map(() => h('i', null, h('b'))));
  // Ogni scheda nuova viene letta dagli screen reader.
  const stage = h('div', { 'aria-live': 'polite' });
  const cta = h('div', { class: 'cta' });
  let release = () => { }, closed = false;
  const close = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); el.remove(); release(); };
  const pauseBtn = h('button', { class: 'icon-btn pause', 'aria-pressed': 'false', 'aria-label': 'Pausa', onclick: () => togglePause() }, '❚❚');
  const togglePause = (v = !paused) => { paused = v; pauseBtn.setAttribute('aria-pressed', String(paused)); pauseBtn.textContent = paused ? '▶' : '❚❚'; pauseBtn.setAttribute('aria-label', paused ? 'Riprendi' : 'Pausa'); };
  const show = n => {
    i = Math.max(0, Math.min(slides.length - 1, n)); elapsed = 0; t0 = performance.now();
    const sl = slides[i];
    el.dataset.tone = sl.tone;
    clear(stage); stage.append(h('div', { class: 'slide in' }, sl.els));
    sl.count?.forEach(b => b.count());
    [...bars.children].forEach((b, k) => { b.classList.toggle('done', k < i); b.firstChild.style.width = k < i ? '100%' : '0'; });
    clear(cta);
    const action = sl.cta || start?.(sl);
    if (action) cta.append(h('button', { class: 'btn primary block', onclick: () => { close(); action.fn(); } }, action.label));
    else if (sl.last) cta.append(h('button', { class: 'btn primary block', onclick: close }, 'Chiudi'));
  };
  const frame = now => {
    if (!paused) elapsed += now - t0;
    t0 = now;
    const bar = bars.children[i]?.firstChild;
    if (bar) bar.style.width = `${Math.min(100, elapsed / SLIDE_MS * 100)}%`;
    if (elapsed >= SLIDE_MS && !slides[i].last) show(i + 1);
    raf = requestAnimationFrame(frame);
  };
  const zone = dir => h('button', { 'aria-label': dir < 0 ? 'Scheda precedente' : 'Scheda successiva',
    onpointerdown: () => { holdAt = performance.now(); paused = true; },
    onpointerup: () => { paused = false; if (performance.now() - holdAt < 250) show(i + dir); },
    onpointerleave: () => { paused = false; },
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(i + dir); } } });
  // Frecce: scheda avanti e indietro. Spazio o K: pausa (lo scorrimento automatico si ferma anche dalla tastiera).
  const onKey = e => {
    if (e.key === 'ArrowRight') show(i + 1);
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if ((e.key === ' ' && !e.target.closest?.('button')) || e.key === 'k' || e.key === 'K') { e.preventDefault(); togglePause(); }
  };
  const el = h('div', { class: 'over story', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('div', { class: 'aura', 'aria-hidden': 'true' }, h('i', { class: 'a1' }), h('i', { class: 'a2' }), h('i', { class: 'a3' })),
    bars, stage, h('div', { class: 'tapzones' }, zone(-1), zone(1)), cta,
    h('div', { class: 'story-tools' }, pauseBtn, h('button', { class: 'icon-btn', 'aria-label': 'Chiudi', onclick: close }, '×')));
  document.body.append(el);
  document.addEventListener('keydown', onKey);
  release = modal(el, { onEscape: close, onLock: close, focus: pauseBtn });
  show(0);
  raf = requestAnimationFrame(frame);
  return { close, count: slides.length };
}

// Introduzione al primo avvio (e da Impostazioni → Profilo).
export function openIntro(App) {
  const p = (k, t, d) => [h('p', { class: 'k' }, k), h('h2', null, t), h('p', null, d)];
  return playStories(App, [
    { tone: 'wine', els: p('Benvenuto in Ritmo', 'Il diario del tuo piacere', 'Registri le sessioni, l\'app impara cosa ti fa venire più forte e te lo ripropone. Più la usi, più ti conosce.') },
    { tone: 'rose', els: p('Edging guidato', 'Ti porto al limite, poi ti fermo', 'Scegli un protocollo e una tecnica. Battito, voce e luce ti dicono quando salire, quando mollare tutto e quando ripartire. Alla fine vieni come non ti succede da solo.') },
    { tone: 'candle', els: p('Senza guardare', 'Tocca in alto, tocca in basso', 'In sessione la metà alta dello schermo sale di un livello, la metà bassa scende. Tieni premuto se stai per venire: ti fermo subito.') },
    { tone: 'moon', els: p('Solo tuo', 'Cifrato, sempre', 'Tutto resta cifrato con la tua passphrase, anche voce e illustrazioni. Su GitHub, se vuoi, va solo un file illeggibile.') },
    { tone: 'candle', last: true, els: p('Per iniziare', 'Tre ritocchi', 'Il peso per le calorie, Face ID per aprire col volto, la voce personale se ce l\'hai. Li trovi in Altro → Impostazioni.'),
      cta: { label: 'Vai alle impostazioni', fn: () => App.go('altro/sicurezza') } },
  ], { label: 'Introduzione' });
}
