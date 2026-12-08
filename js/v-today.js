import { h, dayKey, addDays, startOfWeek } from './util.js';
import { suggestProtocol, weeklyInsights, healthDue, kcal, TROPHIES } from './algo.js';
import { openSessionForm } from './v-log.js';
import { runGuided, runKegel } from './v-guide.js';
import { kegelLevel } from './algo.js';
import { openCheckin, trophyCard } from './v-more.js';

export function renderToday(main, App) {
  const ctx = App.ctx();
  const today = dayKey();
  const checkedIn = ctx.checkins.some(c => c.day === today);
  const kegelDone = ctx.kegel.some(k => dayKey(k.date) === today);
  const sug = suggestProtocol(ctx.guided).pick;

  const w0 = startOfWeek(new Date());
  const week = ctx.sessions.filter(s => new Date(s.date) >= w0);
  const weekKcal = week.reduce((a, s) => a + (kcal(s, ctx.weight) || 0), 0);
  const unlocked = new Set(App.V.list('trophies').map(t => t.id));

  // Il trofeo non ancora sbloccato più vicino al traguardo.
  const next = TROPHIES.filter(t => !unlocked.has(t.id)).map(t => ({ t, p: t.p(ctx) })).sort((a, b) => b.p - a.p)[0];
  const due = healthDue(ctx.health).filter(d => d.days <= 30);
  const insights = weeklyInsights(ctx);

  main.append(h('div', { class: 'stack-l' },
    h('div', { class: 'quick' },
      h('button', { class: 'lead', onclick: () => runGuided(App, sug) },
        h('span', null, 'Sessione guidata consigliata'), h('strong', null, sug.name)),
      h('button', { onclick: () => openSessionForm(App) }, h('strong', null, 'Registra'), h('span', null, 'Una voce in pochi secondi')),
      h('button', { class: checkedIn ? 'done' : '', onclick: () => openCheckin(App) },
        h('strong', null, 'Check-in'), h('span', null, checkedIn ? 'Fatto oggi, tocca per modificare' : 'Desiderio, energia, sonno')),
      h('button', { class: kegelDone ? 'done' : '', onclick: () => runKegel(App, kegelLevel(ctx.kegel.length)) },
        h('strong', null, 'Kegel'), h('span', null, kegelDone ? 'Fatto oggi' : `Livello ${kegelLevel(ctx.kegel.length).lvl}, circa 5 minuti`)),
      h('button', { onclick: () => App.go('altro/idee') }, h('strong', null, 'Idee'), h('span', null, `${ctx.ideas.filter(i => i.status === 'da provare').length} da provare`))),

    h('section', { class: 'stats', 'aria-label': 'Questa settimana' },
      h('div', { class: 'stat' }, h('b', null, week.length), h('span', null, 'voci questa settimana')),
      h('div', { class: 'stat' }, h('b', null, ctx.checkinStreak), h('span', null, 'giorni di check-in di fila')),
      h('div', { class: 'stat' }, h('b', null, ctx.weight ? weekKcal : '–'), h('span', null, ctx.weight ? 'kcal stimate questa settimana' : 'kcal: imposta il peso')),
      h('div', { class: 'stat' }, h('b', null, `${unlocked.size}/${TROPHIES.length}`), h('span', null, 'trofei'))),

    due.length ? h('section', { class: 'stack' }, h('h2', null, 'In scadenza'),
      h('div', { class: 'list' }, due.map(d => h('button', { class: 'item', onclick: () => App.go('altro/salute') },
        h('div', null, d.title, h('div', { class: 'meta' }, d.days < 0 ? `scaduto da ${-d.days} giorni` : d.days === 0 ? 'oggi' : `tra ${d.days} giorni`)),
        h('span', { class: `tag ${d.days < 0 ? 'bad' : 'warn'}` }, d.kind === 'test' ? 'test' : 'scadenza'))))) : null,

    insights.length ? h('section', { class: 'stack' }, h('h2', null, 'La tua settimana'),
      h('ul', { class: 'insights' }, insights.map(t => h('li', null, t)))) : null,

    next ? h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Prossimo trofeo'), h('button', { class: 'link', onclick: () => App.go('altro/trofei') }, 'Tutti i trofei')),
      trophyCard(next.t, false, next.p)) : null,
  ));
}
