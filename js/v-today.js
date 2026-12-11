import { h, dayKey, startOfWeek, daysBetween } from './util.js';
import { suggestPair, weeklyInsights, healthDue, kcal, TROPHIES, kegelLevel, protocolById, challengeState } from './algo.js';
import { techById, suggestableTechIds } from './techniques.js';
import { openSessionForm, quickLog } from './v-log.js';
import { runGuided, runKegel } from './v-guide.js';
import { openCheckin, trophyCard } from './v-more.js';
import { icon } from './icons.js';
import { toysToClean, markClean } from './v-collections.js';
import { openRecap, recapIsNew } from './v-recap.js';

const row = (title, sub, side, onclick, cls = '') =>
  h('button', { class: cls, onclick }, h('strong', null, title), h('span', { class: 'sub' }, sub), h('span', { class: 'side' }, side));

export function renderToday(main, App) {
  const ctx = App.ctx();
  const today = dayKey();
  const checkedIn = ctx.checkins.some(c => c.day === today);
  const kegelDone = ctx.kegel.some(k => dayKey(k.date) === today);
  const pair = suggestPair(ctx.guided, suggestableTechIds(ctx.sessions, ctx.toys)).pick;
  const sug = protocolById(pair.protocolId), tech = techById(pair.techId);
  const kl = kegelLevel(ctx.kegel.length);

  const w0 = startOfWeek(new Date());
  const week = ctx.sessions.filter(s => new Date(s.date) >= w0);
  const weekKcal = week.reduce((a, s) => a + (kcal(s, ctx.weight) || 0), 0);
  const unlocked = new Set(App.V.list('trophies').map(t => t.id));

  // Il trofeo non ancora sbloccato più vicino al traguardo.
  const next = TROPHIES.filter(t => !unlocked.has(t.id)).map(t => ({ t, p: t.p(ctx) })).sort((a, b) => b.p - a.p)[0];
  const due = healthDue(ctx.health).filter(d => d.days <= 30);
  const insights = App.discreet() ? [] : weeklyInsights(ctx);
  const tick = h('span', { class: 'check', 'aria-label': 'fatto' }, icon('check'));
  // Scadenza del token GitHub: sta nei dati locali cifrati, quindi arriva dopo.
  const tokenBox = h('div', { hidden: true });
  App.V.getLocal().then(l => {
    const exp = l.sync?.token && l.sync.expires ? new Date(l.sync.expires) : null;
    if (!exp || isNaN(exp)) return;
    const days = daysBetween(new Date(), exp);
    if (days > 14) return;
    tokenBox.hidden = false;
    tokenBox.append(h('section', { class: 'stack' }, h('h2', null, 'Sincronizzazione'),
      h('button', { class: 'item', onclick: () => App.go('altro/sicurezza') },
        h('div', null, 'Token GitHub', h('div', { class: 'meta' }, days < 0 ? `scaduto da ${-days} giorni: la sync è ferma` : days === 0 ? 'scade oggi' : `scade tra ${days} giorni: creane uno nuovo`)),
        h('span', { class: `tag ${days < 0 ? 'bad' : 'warn'}` }, 'token'))));
  });

  main.append(h('div', { class: 'today' },
    h('div', { class: 'today-main' },
      h('div', { class: 'quick' },
        h('button', { class: 'lead', onclick: () => runGuided(App, sug, tech) },
          h('span', { class: 'k' }, App.say('Edging guidato, consigliato ora', 'Consigliato ora')),
          h('strong', null, sug.name),
          h('span', { class: 'meta-row' },
            h('span', null, tech && !App.discreet() ? `con ${tech.nome.toLowerCase()}` : null, tech && !App.discreet() ? h('br') : null, `${sug.warmup} min di riscaldamento, ${sug.cycles} stop`),
            h('span', { class: 'go' }, 'Inizia'))),
        h('div', { class: 'rows' },
          ...(recapIsNew(App.V.settings()) ? [row(h('span', null, 'La tua settimana', h('span', { class: 'badge' }, 'nuovo')), 'Il riepilogo a schede, un minuto',
            icon('next'), () => openRecap(App, { runGuided }), 'recap-row')] : []),
          row('Registra una sessione', App.say('Compili tu: durata, orgasmo, cosa hai usato', 'Compili tu i dettagli'), icon('plus'), () => openSessionForm(App)),
          row('Registra al volo', 'Salva subito con i tuoi valori tipici. Puoi annullare', icon('check'), () => quickLog(App), 'quick-log'),
          row('Check-in', checkedIn ? 'Fatto oggi, tocca per modificare' : App.say('Voglia, energia, sonno, erezione', 'Energia, umore, sonno'),
            checkedIn ? tick.cloneNode(true) : '', () => openCheckin(App), checkedIn ? 'done' : ''),
          row('Kegel', kegelDone ? 'Fatto oggi' : `Livello ${kl.lvl}, circa 5 minuti`, kegelDone ? tick.cloneNode(true) : `liv. ${kl.lvl}`,
            () => runKegel(App, kl), kegelDone ? 'done' : ''),
          ...(() => { const c = challengeState(ctx); if (!c.active) return [];
            return [row(App.say('Astinenza', 'Sfida'), c.ended ? 'Finita: guarda il confronto' : c.done ? 'Obiettivo raggiunto' : `Giorno ${c.days} di ${c.goal}`,
              `${Math.min(c.days, c.goal)}/${c.goal}`, () => App.go('altro/benessere'), 'challenge-row')]; })(),
          ...toysToClean(ctx).map(t => row(`Pulisci: ${t.nome}`, 'Tocca quando l\'hai lavato', h('span', { class: 'check' }, icon('drop')), () => markClean(App, t.id), 'clean')),
          row('Idee', `${ctx.ideas.filter(i => i.status === 'da provare').length} da provare`, '', () => App.go('altro/idee'))))),

    h('div', { class: 'today-side' },
    tokenBox,
    h('section', { class: 'stats', 'aria-label': 'Questa settimana' },
      h('div', { class: 'stat' }, h('b', null, week.length), h('span', null, App.say('sessioni questa settimana', 'voci questa settimana'))),
      h('div', { class: 'stat' }, h('b', null, ctx.checkinStreak), h('span', null, 'giorni di check-in di fila')),
      h('div', { class: 'stat' }, h('b', null, ctx.weight ? weekKcal : '–'), h('span', null, ctx.weight ? 'kcal bruciate questa settimana' : 'kcal: imposta il peso')),
      h('div', { class: 'stat' }, h('b', null, `${unlocked.size}/${TROPHIES.length}`), h('span', null, 'trofei'))),

    due.length ? h('section', { class: 'stack' }, h('h2', null, 'In scadenza'),
      h('div', { class: 'list' }, due.map(d => h('button', { class: 'item', onclick: () => App.go('altro/salute') },
        h('div', null, d.title, h('div', { class: 'meta' }, d.days < 0 ? `scaduto da ${-d.days} giorni` : d.days === 0 ? 'oggi' : `tra ${d.days} giorni`)),
        h('span', { class: `tag ${d.days < 0 ? 'bad' : 'warn'}` }, d.kind === 'test' ? 'test' : 'scadenza'))))) : null,

    insights.length ? h('section', { class: 'stack' }, h('h2', null, 'La tua settimana'),
      h('ul', { class: 'insights' }, insights.map(t => h('li', null, t)))) : null,

    next ? h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Prossimo trofeo'), h('button', { class: 'link', onclick: () => App.go('altro/trofei') }, 'Tutti i trofei')),
      h('div', { style: 'max-width:340px' }, trophyCard(next.t, false, next.p))) : null,
  )));
}
