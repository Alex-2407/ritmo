import { h, clear, addDays, startOfWeek, fmtDay, fmtMonth, round1, fmtNum } from './util.js';
import { openRecap } from './v-recap.js';
import { runGuided } from './v-guide.js';
import { kcal, timeAnalysis, restAnalysis, armStats, longestStreak, bestFactors, MIN_CASES, controlRows } from './algo.js';
import { TECHNIQUES } from './techniques.js';
import { heatmap, bars, line, ranking } from './charts.js';
import { seg, STIMULI, LEGACY_STIMULI } from './v-log.js';
import { toyStats, libraryStats } from './v-collections.js';
import { dayKey } from './util.js';

const RANGES = [['30', '30 giorni'], ['90', '90 giorni'], ['365', '12 mesi'], ['all', 'Tutto']];

function periods(range, sessions) {
  const now = new Date();
  if (range === '30' || range === '90') {
    const weeks = range === '30' ? 5 : 13;
    const w0 = startOfWeek(now);
    return Array.from({ length: weeks }, (_, i) => {
      const a = addDays(w0, -7 * (weeks - 1 - i)), b = addDays(a, 7);
      return { a, b, label: fmtDay(a).split(' ').slice(1).join(' '), long: `settimana dal ${fmtDay(a)}` };
    });
  }
  const first = range === 'all' && sessions.length ? new Date(Math.min(...sessions.map(s => new Date(s.date)))) : addDays(now, -364);
  const out = [];
  let a = new Date(first.getFullYear(), first.getMonth(), 1);
  while (a <= now) { const b = new Date(a.getFullYear(), a.getMonth() + 1, 1); out.push({ a, b, label: fmtMonth(a), long: fmtMonth(a) }); a = b; }
  return out.slice(-24);
}

function table(head, rows) {
  return h('table', { class: 'data' }, h('thead', null, h('tr', null, head.map((x, i) => h('th', { class: i ? 'num' : '' }, x)))),
    h('tbody', null, rows.map(r => h('tr', null, r.map((x, i) => h('td', { class: i ? 'num' : '' }, fmtNum(x) ?? '–'))))));
}

export function renderStats(main, App) {
  const ctx = App.ctx();
  let range = '90';
  const body = h('div', { class: 'stack-l' });
  const draw = () => {
    clear(body);
    const from = range === 'all' ? new Date(0) : addDays(new Date(), -Number(range));
    const xs = ctx.sessions.filter(s => new Date(s.date) >= from);
    if (!ctx.sessions.length) {
      body.append(h('div', { class: 'empty' }, 'I numeri compaiono dopo le prime sessioni nel diario.'));
      return;
    }
    const days = range === 'all' ? Math.max(7, (Date.now() - Math.min(...ctx.sessions.map(s => +new Date(s.date)))) / 864e5) : Number(range);
    const avg = f => { const v = xs.map(f).filter(x => x != null); return v.length ? fmtNum(round1(v.reduce((a, b) => a + b, 0) / v.length)) : '–'; };
    const totKcal = xs.reduce((a, s) => a + (kcal(s, ctx.weight) || 0), 0);
    const per = periods(range, ctx.sessions);
    const buckets = per.map(p => xs.filter(s => { const d = new Date(s.date); return d >= p.a && d < p.b; }));
    const labelEvery = Math.ceil(per.length / 6);

    body.append(
      portrait(ctx, xs, App),
      h('section', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', null, xs.length), h('span', null, 'sessioni')),
        h('div', { class: 'stat' }, h('b', null, fmtNum(round1(xs.length / (days / 7)))), h('span', null, 'a settimana')),
        h('div', { class: 'stat' }, h('b', null, avg(s => s.intensity)), h('span', null, 'orgasmo medio')),
        h('div', { class: 'stat' }, h('b', null, avg(s => s.satisfaction)), h('span', null, 'piacere medio')),
        h('div', { class: 'stat' }, h('b', null, avg(s => s.durationMin)), h('span', null, 'minuti in media')),
        h('div', { class: 'stat' }, h('b', null, ctx.weight ? totKcal : '–'), h('span', null, ctx.weight ? 'kcal bruciate' : 'kcal: manca il peso')),
        h('div', { class: 'stat' }, h('b', null, longestStreak(ctx.sessions.map(s => dayKey(s.date)))), h('span', null, 'giorni di fila, record'))),

      (() => {
        const rows = bestFactors({ ...ctx, sessions: xs }, { techs: TECHNIQUES });
        return h('section', { class: 'stack' }, h('h2', null, 'Cosa ti porta agli orgasmi migliori'),
          h('p', { class: 'small muted prose' }, `Intensità media con ogni fattore meno quella senza, nel periodo scelto. Compare solo con almeno ${MIN_CASES} sessioni con e ${MIN_CASES} senza. Le barre chiare stanno dentro il margine d'errore: con questi dati potrebbero essere caso. È un confronto, non una prova di causa.`),
          rows.length ? ranking(rows.slice(0, 8).concat(rows.length > 8 ? rows.slice(-Math.min(4, rows.length - 8)) : []))
            : h('div', { class: 'empty' }, 'Servono più sessioni con l\'intensità segnata per confrontare i fattori.'));
      })(),

      h('section', { class: 'stack' }, h('h2', null, 'Calendario'), heatmap(ctx.sessions)),

      h('section', { class: 'stack' }, h('h2', null, 'Frequenza'),
        bars(buckets.map((b, i) => ({ label: per[i].label, value: b.length, showLabel: i % labelEvery === 0, tip: `${per[i].long}: ${b.length} ${b.length === 1 ? 'sessione' : 'sessioni'}` })))),

      h('section', { class: 'stack' }, h('h2', null, 'Intensità dell\'orgasmo'),
        line(buckets.map((b, i) => {
          const v = b.filter(s => s.intensity).map(s => s.intensity);
          const value = v.length ? round1(v.reduce((a, c) => a + c, 0) / v.length) : null;
          return { label: per[i].label, value, showLabel: i % labelEvery === 0, tip: `${per[i].long}: ${value != null ? fmtNum(value) : 'nessun dato'}` };
        }))),

      controlSection(ctx, per, labelEvery),

      h('section', { class: 'stack' }, h('h2', null, 'Edging guidato'),
        table(['Protocollo', 'Volte', 'Orgasmo medio'], armStats(ctx.guided).sort((a, b) => (b.mean || 0) - (a.mean || 0)).map(a => [a.name, a.n, a.mean ? round1(a.mean) : null]))),

      h('section', { class: 'stack' }, h('h2', null, 'Pausa tra una volta e l\'altra'),
        table(['Pausa', 'Sessioni', 'Orgasmo medio'], restAnalysis(ctx.sessions).rows.map(r => [r.label, r.n, r.avg]))),

      h('section', { class: 'stack' }, h('h2', null, 'Orario'),
        table(['Momento', 'Sessioni', 'Orgasmo medio'], timeAnalysis(xs).map(r => [r.label, r.n, r.avg]))),

      h('section', { class: 'stack' }, h('h2', null, 'Cosa hai usato'),
        table(['Elemento', 'Volte', 'Piacere medio'], [...STIMULI, ...LEGACY_STIMULI].map(st => {
          const w = xs.filter(s => s.stimuli?.includes(st));
          return [st, w.length, w.length ? round1(w.reduce((a, s) => a + (s.satisfaction || 0), 0) / w.length) : null];
        }).filter(r => r[1] > 0).sort((a, b) => (b[2] || 0) - (a[2] || 0)))),

      ctx.toys.length ? h('section', { class: 'stack' }, h('h2', null, 'Toy'),
        h('div', { class: 'scroll-x' }, table(['Toy', 'Usi', 'Orgasmo medio', '€ a uso'], toyStats(ctx).filter(t => t.attivo !== false || t.uses)
          .sort((a, b) => (b.mean || 0) - (a.mean || 0)).map(t => [t.nome, t.uses, t.mean, t.perUse != null ? t.perUse.toFixed(2).replace('.', ',') : null])))) : null,

      ctx.library.length ? (() => {
        const L = libraryStats(ctx);
        return h('section', { class: 'stack' }, h('h2', null, 'Contenuti'),
          h('p', { class: 'small muted' }, 'Intensità media dell\'orgasmo nelle sessioni in cui li hai usati.'),
          table(['Tag', 'Sessioni', 'Orgasmo medio'], L.tags.filter(t => t.n).sort((a, b) => (b.mean || 0) - (a.mean || 0)).map(t => [`#${t.tag}`, t.n, t.mean])),
          table(['Contenuto', 'Sessioni', 'Orgasmo medio'], L.items.filter(t => t.n).sort((a, b) => (b.mean || 0) - (a.mean || 0)).slice(0, 15).map(t => [t.titolo, t.n, t.mean])));
      })() : null,
    );
  };
  main.append(h('div', { class: 'stack' },
    h('div', { class: 'row between' }, seg(RANGES, range, v => { range = v; draw(); }),
      h('button', { class: 'btn small', 'data-recap': '', onclick: () => openRecap(App, { runGuided }) }, 'Rivedi la settimana')),
    body));
  draw();
}

// Ritratto: le scoperte più solide del periodo, come frasi. Solo ciò che ha abbastanza casi.
function portrait(ctx, xs, App) {
  const cards = [];
  const avgI = ss => { const v = ss.filter(s => s.intensity).map(s => s.intensity); return v.length ? round1(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const top = armStats(ctx.guided).filter(a => a.n >= 2 && a.mean).sort((a, b) => b.mean - a.mean)[0];
  if (top) cards.push({ tone: 'rose', k: App.say('Ti fa venire più forte', 'Il protocollo migliore'), t: top.name, d: `Orgasmo medio ${fmtNum(round1(top.mean))} su ${top.n} sessioni.` });
  const when = timeAnalysis(xs).filter(r => r.n >= 3 && r.avg != null).sort((a, b) => b.avg - a.avg)[0];
  if (when) cards.push({ tone: 'candle', k: 'Il tuo momento', t: when.label, d: `${fmtNum(when.avg)} di media su ${when.n} sessioni.` });
  const rest = restAnalysis(ctx.sessions).best;
  if (rest) cards.push({ tone: 'moon', k: 'La pausa giusta', t: rest.label || rest.phrase, d: `Vieni più forte ${rest.phrase}: ${fmtNum(rest.avg)} su ${rest.n}.` });
  const f = bestFactors({ ...ctx, sessions: xs }, { techs: TECHNIQUES }).find(r => r.solid && r.diff > 0);
  if (f) cards.push({ tone: 'wine', k: 'Funziona davvero', t: f.label, d: `${fmtNum(f.with)} con, ${fmtNum(f.without)} senza: oltre il margine d'errore.` });
  const now = new Date(), d30 = addDays(now, -30), d60 = addDays(now, -60);
  const a = avgI(ctx.sessions.filter(s => new Date(s.date) >= d30)), b = avgI(ctx.sessions.filter(s => { const d = new Date(s.date); return d >= d60 && d < d30; }));
  if (a != null && b != null && a !== b) cards.push({ tone: a > b ? 'rose' : 'moon', k: 'Ultimo mese', t: a > b ? 'In salita' : 'In calo', d: `Orgasmo medio ${fmtNum(a)} contro ${fmtNum(b)} del mese prima.` });
  if (!cards.length) return null;
  return h('section', { class: 'stack' }, h('h2', null, 'Il tuo ritratto'),
    h('div', { class: 'portrait', role: 'list' }, cards.map((c, i) => h('div', { class: `pcard ${c.tone}`, role: 'listitem', style: `animation-delay:${i * 70}ms` },
      h('span', { class: 'k' }, c.k), h('b', null, c.t), h('span', { class: 'pd' }, c.d)))));
}

// Controllo: quanto ci metti ad arrivare alla soglia, quanti stop reggi, quante volte vieni prima del previsto.
function controlSection(ctx, per, labelEvery) {
  const rows = controlRows(ctx.guided, per);
  const withClimb = ctx.guided.filter(s => s.climbSec > 0);
  if (withClimb.length < 3) return h('section', { class: 'stack' }, h('h2', null, 'Controllo'),
    h('p', { class: 'small muted' }, 'Dopo tre sessioni guidate qui vedi quanto ci metti ad arrivare alla soglia, quanti stop reggi e quante volte vieni prima del previsto.'));
  const last = ctx.guided.slice(0, 10);
  const pct = last.length ? Math.round(100 * last.filter(s => s.accident).length / last.length) : 0;
  const avgClimb = round1(withClimb.slice(0, 10).reduce((a, s) => a + s.climbSec / 60, 0) / Math.min(10, withClimb.length));
  return h('section', { class: 'stack' }, h('h2', null, 'Controllo'),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', null, fmtNum(avgClimb)), h('span', null, 'minuti per arrivare alla soglia')),
      h('div', { class: 'stat' }, h('b', null, fmtNum(round1(last.reduce((a, s) => a + (s.edgeCycles || 0), 0) / Math.max(1, last.length)))), h('span', null, 'stop retti in media')),
      h('div', { class: 'stat' }, h('b', null, `${pct}%`), h('span', null, 'venuto prima del previsto'))),
    h('p', { class: 'small faint' }, 'Ultime dieci sessioni guidate. Una salita più lunga a parità di stimolo vuol dire più controllo.'),
    line(rows.map((r, i) => ({ label: r.label, value: r.climbMin, showLabel: i % labelEvery === 0, tip: `${r.long}: ${r.climbMin != null ? `${fmtNum(r.climbMin)} min alla soglia, ${r.accidentPct}% prima del previsto, su ${r.n}` : 'nessun dato'}` })),
      { min: 0, max: Math.max(5, Math.ceil(Math.max(...rows.map(r => r.climbMin || 0)))) }));
}
