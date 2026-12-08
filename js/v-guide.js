import { h, clear, uid, toast, confirmSheet, round1 } from './util.js';
import { PROTOCOLS, suggestProtocol, protocolById, restAnalysis, kegelLevel, kegelSteps, KEGEL_LEVELS } from './algo.js';
import { openSessionForm } from './v-log.js';

const PEAK = 8, RESUME = 5;

const TEXT = {
  prep: 'Telefono in silenzioso, luce bassa, lubrificante a portata di mano. Poi tre respiri lenti con la pancia.',
  riscaldamento: 'Vai piano ed esplora tutto il corpo, non solo l\'obiettivo. Lo scopo è salire lentamente.',
  crescita: 'Aumenta il ritmo poco alla volta. Tocca il tuo livello ogni volta che cambia: a 8 ti fermo io.',
  pausa: 'Fermati o rallenta molto. Espira a lungo e rilassa il pavimento pelvico, come per lasciar andare. Segna il livello mentre scende.',
  finale: 'Questa volta non ti fermare. Respira a fondo e lascia salire tutto.',
};
const EXTRA = {
  lento: 'Tocco leggero, metà della velocità che useresti di solito.',
  respiro: 'Muoviti al ritmo del respiro: inspira in 4, espira in 6.',
};
const fmtClock = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

async function keepAwake() {
  try { return await navigator.wakeLock?.request('screen'); } catch { return null; }
}

function runGuided(App, proto) {
  const st = { phase: 'prep', level: 1, cycles: 0, start: Date.now(), phaseStart: Date.now(), peaks: [] };
  let wake = null; keepAwake().then(w => { wake = w; });
  App.busy = true;
  const ring = h('div', { class: 'ring' });
  const name = h('div', { class: 'phase-name' });
  const text = h('p', { class: 'phase-text' });
  const extra = h('p', { class: 'small faint' });
  const visual = h('div');
  const clock = h('span', { class: 'clock' });
  const cyclesEl = h('div', { class: 'cycles', 'aria-label': 'Cicli completati' });
  const controls = h('div', { class: 'stack' });
  const el = h('div', { class: 'run', role: 'dialog', 'aria-label': `Sessione guidata ${proto.name}` },
    h('div', { class: 'run-top' },
      h('span', null, proto.name),
      clock,
      h('button', { class: 'btn ghost small', onclick: stop }, 'Interrompi')),
    h('div', { class: 'run-center', 'aria-live': 'polite' }, name, visual, text, extra, cyclesEl),
    controls);
  document.body.append(el);

  const tick = setInterval(() => {
    const now = Date.now();
    if (st.phase === 'riscaldamento') {
      const left = proto.warmup * 60000 - (now - st.phaseStart);
      clock.textContent = `riscaldamento ${fmtClock(Math.max(0, left))}`;
      if (left <= 0) go('crescita');
    } else clock.textContent = fmtClock(now - st.start);
  }, 500);

  function setLevel(v) {
    st.level = v;
    ring.style.setProperty('--lv', v);
    controls.querySelectorAll('.lv-pad button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === v)));
    ring.querySelector('b').textContent = v;
    if (st.phase === 'crescita' && v >= PEAK) { st.peaks.push(Date.now() - st.start); go('pausa'); }
    else if (st.phase === 'pausa' && v <= RESUME) {
      st.cycles++;
      go(st.cycles >= proto.cycles ? 'finale' : 'crescita');
    }
  }
  function pad() {
    return h('div', { class: 'lv-pad', role: 'group', 'aria-label': 'Livello di eccitazione da 1 a 10' },
      Array.from({ length: 10 }, (_, i) => h('button', { 'data-v': i + 1, 'aria-pressed': String(i + 1 === st.level), onclick: () => setLevel(i + 1) }, i + 1)));
  }
  function go(phase) {
    st.phase = phase; st.phaseStart = Date.now();
    el.dataset.phase = phase;
    clear(visual); clear(controls);
    text.textContent = TEXT[phase];
    extra.textContent = (phase === 'riscaldamento' || phase === 'crescita') ? (EXTRA[proto.id] || '') : '';
    clear(cyclesEl);
    for (let i = 0; i < proto.cycles; i++) cyclesEl.append(h('i', { class: i < st.cycles ? 'on' : '' }));
    if (phase === 'prep') {
      name.textContent = 'Pronto?';
      controls.append(h('button', { class: 'btn primary block', onclick: () => go('riscaldamento') }, 'Inizia il riscaldamento'));
    } else if (phase === 'riscaldamento') {
      name.textContent = 'Riscaldamento';
      controls.append(h('button', { class: 'btn block', onclick: () => go('crescita') }, 'Sono pronto, salta il resto'));
    } else if (phase === 'crescita') {
      name.textContent = 'Sali';
      ring.style.setProperty('--ring', 'var(--accent)');
      ring.replaceChildren(h('b', null, st.level), h('small', null, 'livello'));
      ring.style.setProperty('--lv', st.level);
      visual.append(ring);
      controls.append(pad(), h('div', { class: 'row between' },
        h('span', { class: 'small muted' }, `Ciclo ${st.cycles + 1} di ${proto.cycles}`),
        h('button', { class: 'link', onclick: () => go('finale') }, 'Vai al finale')));
    } else if (phase === 'pausa') {
      name.textContent = 'Fermati';
      if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
      visual.append(h('div', { class: 'breath', 'aria-hidden': 'true' }, h('span', null, 'respira')));
      controls.append(pad());
    } else if (phase === 'finale') {
      name.textContent = 'Lasciati andare';
      controls.append(h('button', { class: 'btn primary block', onclick: finish }, 'Fatto'));
    }
  }
  function cleanup() { clearInterval(tick); wake?.release?.(); App.busy = false; el.remove(); }
  function finish() {
    const mins = Math.max(1, Math.round((Date.now() - st.start) / 60000));
    cleanup();
    openSessionForm(App, null, {
      protocolId: proto.id, durationMin: mins, edgeCycles: st.cycles, date: new Date(st.start).toISOString(),
      stimuli: proto.id === 'respiro' ? ['Respirazione'] : [],
    });
    toast('Dai un voto all\'intensità: è così che l\'algoritmo impara.');
  }
  async function stop() {
    if (await confirmSheet('Interrompere la sessione?', 'Puoi salvarla lo stesso: anche una sessione interrotta insegna qualcosa all\'algoritmo.', 'Interrompi e salva')) finish();
  }
  go('prep');
}

function runKegel(App, level) {
  const steps = kegelSteps(level);
  const total = steps.reduce((a, s) => a + s.sec, 0);
  let i = 0, left = steps[0].sec, paused = false, elapsed = 0;
  App.busy = true;
  let wake = null; keepAwake().then(w => { wake = w; });
  const dot = h('div', { class: 'kegel-dot' }, h('b'));
  const label = h('div', { class: 'phase-name', style: 'font-size:clamp(2rem,10vw,3.6rem)' });
  const info = h('p', { class: 'phase-text' });
  const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0' }));
  const pauseBtn = h('button', { class: 'btn block', onclick: () => { paused = !paused; pauseBtn.textContent = paused ? 'Riprendi' : 'Pausa'; } }, 'Pausa');
  const el = h('div', { class: 'run', role: 'dialog', 'aria-label': 'Allenamento Kegel' },
    h('div', { class: 'run-top' }, h('span', null, `Kegel, livello ${level.lvl}`), h('span'), h('button', { class: 'btn ghost small', onclick: () => { cleanup(); } }, 'Esci')),
    h('div', { class: 'run-center', 'aria-live': 'polite' }, label, dot, info, bar),
    h('div', null, pauseBtn));
  document.body.append(el);
  const draw = () => {
    const s = steps[i];
    label.textContent = s.label;
    dot.dataset.k = s.kind;
    dot.querySelector('b').textContent = left;
    info.textContent = s.rev ? `Reverse ${s.rev} di 5` : s.quick ? `Serie ${s.set}, contrazioni rapide` : s.kind === 'rest' ? 'Recupera' : `Serie ${s.set} di ${level.sets}, ripetizione ${s.rep} di ${level.reps}`;
    bar.firstChild.style.width = `${(elapsed / total) * 100}%`;
  };
  const timer = setInterval(async () => {
    if (paused) return;
    left--; elapsed++;
    if (left <= 0) {
      i++;
      if (i >= steps.length) {
        cleanup();
        await App.V.put('kegel', { id: uid(), date: new Date().toISOString(), level: level.lvl, durationSec: total });
        toast('Allenamento Kegel registrato'); App.refresh();
        return;
      }
      left = steps[i].sec;
    }
    draw();
  }, 1000);
  function cleanup() { clearInterval(timer); wake?.release?.(); App.busy = false; el.remove(); }
  draw();
}

export function renderGuide(main, App) {
  const ctx = App.ctx();
  const sug = suggestProtocol(ctx.guided);
  const rest = restAnalysis(ctx.sessions);
  const L = kegelLevel(ctx.kegel.length);
  const doneToday = ctx.kegel.some(k => new Date(k.date).toDateString() === new Date().toDateString());

  const protoList = h('div', { class: 'list' }, sug.ranked.map(p => h('button', {
    class: `proto ${p.id === sug.pick.id ? 'suggested' : ''}`, onclick: () => runGuided(App, protocolById(p.id)),
  },
  h('div', null, h('h3', null, p.name, p.id === sug.pick.id ? h('span', { class: 'tag', style: 'margin-left:8px' }, 'consigliato ora') : null),
    h('p', { class: 'small muted' }, p.about),
    h('p', { class: 'small faint' }, `${p.warmup} min di riscaldamento, ${p.cycles} ${p.cycles === 1 ? 'ciclo' : 'cicli'}. ${p.n ? `Provato ${p.n} ${p.n === 1 ? 'volta' : 'volte'}, media ${round1(p.mean)}.` : 'Mai provato.'}`)),
  h('div', { class: 'pct', title: 'Probabilità che sia il migliore per te' }, `${Math.round(p.pBest * 100)}%`),
  h('div', { class: 'pbar' }, h('i', { style: `width:${Math.round(p.pBest * 100)}%` })))));

  main.append(h('div', { class: 'stack-l' },
    h('section', { class: 'stack' },
      h('p', { class: 'muted' }, 'Ogni protocollo alterna salita e pause prima del finale. Dopo ogni sessione dai un voto all\'intensità: l\'algoritmo stima per ciascuno la probabilità di essere il migliore per te e, ogni volta, ti propone quello da provare. All\'inizio esplora, poi si concentra su ciò che funziona.'),
      rest.best ? h('p', { class: 'panel small' }, `In base al tuo diario rendi di più con ${rest.best.label} di pausa tra una sessione e l'altra.`) : null,
      h('div', { class: 'section-title' }, h('h2', null, 'Sessione guidata'), h('span', { class: 'small faint' }, 'probabilità di essere il migliore')),
      protoList),
    h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Pavimento pelvico'), h('span', { class: 'small faint' }, `livello ${L.lvl} di ${KEGEL_LEVELS.length}`)),
      h('p', { class: 'muted' }, 'Contrazioni come per trattenere la pipì, senza stringere glutei o addome, alternate al rilascio completo; in chiusura il reverse Kegel, una spinta delicata verso il basso. Migliora controllo e intensità. Il livello sale ogni 7 allenamenti.'),
      h('p', { class: 'small faint' }, `Oggi: ${L.sets} serie da ${L.reps} contrazioni di ${L.hold} secondi${L.quick ? `, più ${L.quick} rapide` : ''}, poi 5 reverse. Serie attuale: ${ctx.kegelStreak} ${ctx.kegelStreak === 1 ? 'giorno' : 'giorni'}.`),
      h('button', { class: `btn ${doneToday ? '' : 'primary'} block`, onclick: () => runKegel(App, L) }, doneToday ? 'Fatto oggi: ripeti' : 'Inizia l\'allenamento Kegel')),
  ));
}

export { runGuided, runKegel };
