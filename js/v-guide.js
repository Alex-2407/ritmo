import { h, clear, uid, toast, sheet, chips, confirmSheet, round1, fmtNum } from './util.js';
import { PROTOCOLS, suggestProtocol, suggestPair, pairArms, techStats, protocolById, restAnalysis, kegelLevel, kegelSteps, KEGEL_LEVELS } from './algo.js';
import { TECHNIQUES, GUIDED_TECHS, CATEGORIE, LIVELLI, techById, suggestableTechIds } from './techniques.js';
import { icon } from './icons.js';
import { openSessionForm } from './v-log.js';
import { createRing } from './ring.js';

const PEAK = 8, RESUME = 5;

const TEXT = {
  prep: 'Telefono in silenzioso, porta chiusa, lubrificante a portata di mano. Tre respiri lenti con la pancia, poi parti.',
  riscaldamento: 'Non puntare subito al pene: cosce, inguine, testicoli, perineo. Lascia che l\'erezione arrivi da sola e tieni il ritmo lento.',
  crescita: 'Masturbati e aumenta il ritmo poco alla volta. Tocca il livello ogni volta che l\'eccitazione sale: a 8 ti fermo io.',
  pausa: 'Togli la mano. Espira a lungo e rilassa il pavimento pelvico, come per far uscire l\'ultima goccia di pipì. Segna il livello mentre scende: a 5 riparti.',
  finale: 'Adesso non ti fermare. Ritmo pieno, respiro profondo: lascia arrivare l\'orgasmo e senti le contrazioni fino all\'ultima.',
};
const EXTRA = {
  lento: 'Presa leggera e metà della velocità che useresti di solito, con l\'attenzione su glande e frenulo.',
  respiro: 'Muoviti al ritmo del respiro: inspira in 4 secondi, espira in 6.',
};
const fmtClock = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

async function keepAwake() {
  try { return await navigator.wakeLock?.request('screen'); } catch { return null; }
}
const buzz = p => { try { navigator.vibrate?.(p); } catch { } };

function runGuided(App, proto, tech = null) {
  const st = { phase: 'prep', level: 1, cycles: 0, start: Date.now(), phaseStart: Date.now(), peaks: [] };
  let wake = null; keepAwake().then(w => { wake = w; });
  App.busy = true;
  const ring = createRing();
  const name = h('div', { class: 'phase-name' });
  const text = h('p', { class: 'phase-text' });
  const extra = h('p', { class: 'small faint prose' });
  const clock = h('span', { class: 'clock' });
  const cyclesEl = h('div', { class: 'cycles', 'aria-label': 'Cicli completati' });
  const controls = h('div', { class: 'controls' });
  const title = App.say(`Edging ${proto.name.toLowerCase()}`, proto.name) + (tech ? ` con ${tech.nome.toLowerCase()}` : '');
  const el = h('div', { class: 'run', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Sessione guidata ${proto.name}` },
    h('div', { class: 'run-top' },
      h('span', { class: 'who' }, title),
      clock,
      h('button', { class: 'btn ghost small', onclick: stop }, 'Interrompi')),
    h('div', { class: 'run-center', 'aria-live': 'polite' }, name, ring.el, text, extra, tech ? h('button', { class: 'link small', style: 'min-height:32px;padding:0', onclick: () => techSheet(App, tech, { onUse: false }) }, `Passi: ${tech.nome.toLowerCase()}`) : null, cyclesEl),
    controls);
  document.body.append(el);

  const tick = setInterval(() => {
    const now = Date.now();
    if (st.phase === 'riscaldamento') {
      const total = proto.warmup * 60000, left = total - (now - st.phaseStart);
      clock.textContent = fmtClock(now - st.start);
      ring.set({ progress: 1 - left / total, label: fmtClock(Math.max(0, left)) });
      if (left <= 0) go('crescita');
    } else clock.textContent = fmtClock(now - st.start);
  }, 250);

  function setLevel(v) {
    st.level = v;
    buzz(v >= PEAK ? 30 : 8);
    controls.querySelectorAll('.lv-pad button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === v)));
    ring.set({ level: v, label: v });
    if (st.phase === 'crescita' && v >= PEAK) { st.peaks.push(Date.now() - st.start); go('pausa'); }
    else if (st.phase === 'pausa' && v <= RESUME) {
      st.cycles++;
      go(st.cycles >= proto.cycles ? 'finale' : 'crescita');
    }
  }
  function pad() {
    return h('div', { class: 'lv-pad', role: 'group', 'aria-label': 'Livello di eccitazione da 1 a 10' },
      Array.from({ length: 10 }, (_, i) => h('button', { 'data-v': i + 1, 'aria-pressed': String(i + 1 === st.level), 'aria-label': `livello ${i + 1}`, onclick: () => setLevel(i + 1) }, i + 1)));
  }
  function drawCycles() {
    clear(cyclesEl);
    for (let i = 0; i < proto.cycles; i++) cyclesEl.append(h('i', { class: i < st.cycles ? 'on' : '' }));
    cyclesEl.append(h('span', { style: 'margin-left:6px' }, `${Math.min(st.cycles + (st.phase === 'finale' ? 0 : 1), proto.cycles)} di ${proto.cycles}`));
  }
  function go(phase) {
    st.phase = phase; st.phaseStart = Date.now();
    el.dataset.phase = phase;
    clear(controls);
    text.textContent = TEXT[phase];
    const techStep = tech && (phase === 'crescita' || phase === 'pausa') ? tech.cue?.[phase] : null;
    extra.textContent = techStep || ((phase === 'riscaldamento' || phase === 'crescita') ? (EXTRA[proto.id] || '') : '');
    drawCycles();
    cyclesEl.hidden = phase === 'prep' || phase === 'riscaldamento';
    if (phase === 'prep') {
      name.textContent = 'Pronto?';
      ring.set({ mode: 'idle', label: '', caption: `${proto.warmup} min, poi ${proto.cycles} ${proto.cycles === 1 ? 'ciclo' : 'cicli'}` });
      controls.append(h('button', { class: 'btn primary block', onclick: () => go('riscaldamento') }, 'Inizia il riscaldamento'));
    } else if (phase === 'riscaldamento') {
      name.textContent = 'Riscaldamento';
      ring.set({ mode: 'warm', progress: 0, label: fmtClock(proto.warmup * 60000), caption: 'mancano' });
      controls.append(h('button', { class: 'btn block', onclick: () => go('crescita') }, 'Sono già duro, salta il resto'));
    } else if (phase === 'crescita') {
      name.textContent = 'Sali';
      ring.set({ mode: 'climb', level: st.level, label: st.level, caption: 'livello' });
      controls.append(pad(), h('div', { class: 'row between' },
        h('span', { class: 'small faint' }, 'Tocca il livello che senti adesso'),
        h('button', { class: 'link', onclick: () => go('finale') }, 'Vai al finale')));
    } else if (phase === 'pausa') {
      name.textContent = 'Fermati';
      buzz([120, 80, 120]);
      ring.set({ mode: 'cool', level: st.level, label: st.level, caption: 'inspira' });
      controls.append(pad());
    } else if (phase === 'finale') {
      name.textContent = App.say('Vieni', 'Finale');
      buzz([60, 40, 60, 40, 200]);
      ring.set({ mode: 'final', label: '', caption: '' });
      controls.append(h('button', { class: 'btn primary block', onclick: finish }, 'Fatto'));
    }
  }
  function cleanup() { clearInterval(tick); ring.destroy(); wake?.release?.(); App.busy = false; el.remove(); }
  function finish() {
    const mins = Math.max(1, Math.round((Date.now() - st.start) / 60000));
    cleanup();
    openSessionForm(App, null, {
      protocolId: proto.id, techniqueId: tech?.id, durationMin: mins, edgeCycles: st.cycles, date: new Date(st.start).toISOString(),
      stimuli: proto.id === 'respiro' ? ['Respirazione'] : [],
    });
    toast('Dai un voto all\'orgasmo: è così che l\'algoritmo impara.');
  }
  async function stop() {
    if (await confirmSheet('Interrompere la sessione?', 'Puoi salvarla lo stesso: anche una sessione interrotta dice qualcosa all\'algoritmo.', 'Interrompi e salva')) finish();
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
  const label = h('div', { class: 'phase-name', style: 'font-size:clamp(2.6rem,12vw,4.4rem)' });
  const info = h('p', { class: 'phase-text' });
  const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0' }));
  const pauseBtn = h('button', { class: 'btn block', onclick: () => { paused = !paused; pauseBtn.textContent = paused ? 'Riprendi' : 'Pausa'; } }, 'Pausa');
  const el = h('div', { class: 'run', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Allenamento Kegel' },
    h('div', { class: 'run-top' }, h('span', { class: 'who' }, `Kegel, livello ${level.lvl}`), h('span'), h('button', { class: 'btn ghost small', onclick: () => { cleanup(); } }, 'Esci')),
    h('div', { class: 'run-center', 'aria-live': 'polite' }, label, dot, info, bar),
    h('div', { class: 'controls' }, pauseBtn));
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

// ---------- Tecniche: scheda, scelta, catalogo ----------
export function techSheet(App, t, { onUse } = {}) {
  const ctx = App.ctx();
  const st = techStats(ctx.sessions, [t])[0];
  const close = sheet(t.nome, h('div', { class: 'stack' },
    h('div', { class: 'row' },
      h('span', { class: 'tag red' }, LIVELLI[t.livello]),
      h('span', { class: 'tag' }, CATEGORIE.find(c => c.id === t.categoria)?.label),
      t.durata !== '—' ? h('span', { class: 'tag' }, t.durata) : null),
    h('p', { class: 'prose' }, t.about),
    h('ol', { class: 'steps' }, t.passi.map(p => h('li', null, p))),
    t.sicurezza ? h('div', { class: 'safety', role: 'note' }, h('strong', null, 'Sicurezza'), h('p', null, t.sicurezza)) : null,
    h('p', { class: 'small faint' }, st.n ? `Usata ${st.n} ${st.n === 1 ? 'volta' : 'volte'}, orgasmo medio ${fmtNum(round1(st.mean))}.` : 'Non l\'hai ancora usata in una sessione.'),
    t.guidata && onUse !== false ? h('button', { class: 'btn primary block', onclick: () => { close(); (onUse || (() => pickProtocol(App, t)))(); } }, 'Usala in un edging guidato') : null,
  ), { wide: true });
  return close;
}

// Dopo aver scelto un protocollo: con quale tecnica? Ordine per stima dell'algoritmo per questa coppia.
function pickTechnique(App, proto) {
  const ctx = App.ctx();
  const arms = pairArms(ctx.guided, GUIDED_TECHS.map(t => t.id)).filter(a => a.protocolId === proto.id)
    .map(a => ({ ...a, exp: 1 + 9 * a.a / (a.a + a.b) })).sort((x, y) => y.exp - x.exp);
  const close = sheet(`${proto.name}: con quale tecnica?`, h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Ordinate per l\'orgasmo che l\'algoritmo si aspetta con questo protocollo. Le coppie mai provate partono da quello che sa del protocollo e della tecnica presi da soli.'),
    h('div', { class: 'list' }, arms.map(a => {
      const t = techById(a.techId);
      return h('button', { class: 'item', onclick: () => { close(); runGuided(App, proto, t); } },
        h('div', null, t ? t.nome : 'Senza tecnica', h('div', { class: 'meta' }, t ? t.about : 'Solo il protocollo, come vuoi tu.')),
        h('div', { class: 'big', title: 'orgasmo atteso', 'aria-label': `orgasmo atteso ${fmtNum(round1(a.exp))}` }, fmtNum(round1(a.exp))));
    }))), { wide: true });
}

function pickProtocol(App, tech) {
  const ctx = App.ctx();
  const arms = pairArms(ctx.guided, [tech.id]).filter(a => a.techId === tech.id)
    .map(a => ({ ...a, exp: 1 + 9 * a.a / (a.a + a.b) })).sort((x, y) => y.exp - x.exp);
  const close = sheet(`${tech.nome}: quale protocollo?`, h('div', { class: 'list' }, arms.map(a => {
    const p = protocolById(a.protocolId);
    return h('button', { class: 'item', onclick: () => { close(); runGuided(App, p, tech); } },
      h('div', null, p.name, h('div', { class: 'meta' }, `${p.warmup} min di riscaldamento, ${p.cycles} stop`)),
      h('div', { class: 'big' }, fmtNum(round1(a.exp))));
  })), { wide: true });
}

function renderTechniques(main, App, setTitle) {
  setTitle('Tecniche');
  const ctx = App.ctx();
  const stats = Object.fromEntries(techStats(ctx.sessions, TECHNIQUES).map(t => [t.id, t]));
  let cat = null;
  const list = h('div', { class: 'list' });
  const draw = () => {
    clear(list);
    for (const t of TECHNIQUES.filter(x => !cat || x.categoria === cat)) {
      const st = stats[t.id];
      list.append(h('button', { class: 'item', onclick: () => techSheet(App, t) },
        h('div', null, h('span', { style: 'font-weight:640' }, t.nome), h('div', { class: 'meta' }, t.about)),
        h('div', { class: 'stack', style: 'gap:4px;justify-items:end' },
          h('span', { class: `tag ${t.livello === 'avanzato' ? 'red' : ''}` }, LIVELLI[t.livello]),
          st.n ? h('span', { class: 'small faint' }, `${st.n}×, ${fmtNum(round1(st.mean))}`) : null)));
    }
  };
  const filters = chips(CATEGORIE.map(c => c.label), [], { multi: false, onChange: v => { cat = CATEGORIE.find(c => c.label === v[0])?.id || null; draw(); } });
  main.append(h('a', { class: 'back', href: '#/guida' }, icon('back'), 'Guida'),
    h('div', { class: 'stack' },
      h('p', { class: 'muted prose' }, 'Istruzioni concrete, passo per passo. Quelle abbinabili a un protocollo le trovi anche nella scelta della sessione guidata: dopo ogni sessione l\'algoritmo impara quale coppia ti fa venire più forte.'),
      filters, list));
  draw();
}

export function renderGuide(main, App, setTitle) {
  if (App.route().sub === 'tecniche') return renderTechniques(main, App, setTitle);
  const ctx = App.ctx();
  const sug = suggestProtocol(ctx.guided);
  const pair = suggestPair(ctx.guided, suggestableTechIds(ctx.sessions, ctx.toys)).pick;
  const pProto = protocolById(pair.protocolId), pTech = techById(pair.techId);
  const rest = restAnalysis(ctx.sessions);
  const L = kegelLevel(ctx.kegel.length);
  const doneToday = ctx.kegel.some(k => new Date(k.date).toDateString() === new Date().toDateString());

  const protoList = h('div', { class: 'list' }, sug.ranked.map(p => h('button', {
    class: 'proto', onclick: () => pickTechnique(App, protocolById(p.id)),
  },
  h('div', { class: 'stack', style: 'gap:6px' },
    h('h3', null, p.name),
    h('p', { class: 'small muted prose' }, p.about),
    h('p', { class: 'small faint' }, `${p.warmup} min di riscaldamento, ${p.cycles} stop prima di venire. ${p.n ? `Fatto ${p.n} ${p.n === 1 ? 'volta' : 'volte'}, orgasmo medio ${fmtNum(round1(p.mean))}.` : 'Mai provato.'}`)),
  h('div', { class: 'pct', title: 'Probabilità che sia il migliore per te' }, `${Math.round(p.pBest * 100)}%`),
  h('div', { class: 'pbar' }, h('i', { style: `width:${Math.round(p.pBest * 100)}%` })))));

  const usedTechs = new Set(ctx.sessions.map(s => s.techniqueId).filter(Boolean));
  main.append(h('div', { class: 'stack-l' },
    h('section', { class: 'stack' },
      h('button', { class: 'lead', onclick: () => runGuided(App, pProto, pTech) },
        h('span', { class: 'k' }, App.say('Edging guidato, consigliato ora', 'Consigliato ora')),
        h('strong', null, pProto.name),
        h('span', { class: 'meta-row' },
          h('span', null, pTech ? `con ${pTech.nome.toLowerCase()}` : 'senza tecnica specifica', h('br'), `${pProto.warmup} min di riscaldamento, ${pProto.cycles} stop`),
          h('span', { class: 'go' }, 'Inizia'))),
      pTech ? h('button', { class: 'link', style: 'justify-self:start', onclick: () => techSheet(App, pTech, { onUse: () => runGuided(App, pProto, pTech) }) }, `Come si fa: ${pTech.nome.toLowerCase()}`) : null,
      h('p', { class: 'muted prose' }, 'Edging: ti porti vicino al punto di non ritorno, ti fermi, scendi e riparti. Più stop fai, più forte arriva l\'orgasmo alla fine. Dopo ogni sessione dai un voto all\'orgasmo: l\'algoritmo impara quale coppia di protocollo e tecnica funziona meglio per te e ti propone la prossima.'),
      rest.best ? h('p', { class: 'small', style: 'border-left:2px solid var(--red);padding-left:12px' }, `Dal tuo diario: vieni più forte ${rest.best.phrase}.`) : null),
    h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Scegli tu'), h('span', { class: 'small faint' }, 'probabilità che sia il migliore')),
      protoList),
    h('section', { class: 'stack' },
      h('div', { class: 'rows' },
        h('a', { href: '#/guida/tecniche' },
          h('strong', null, 'Tecniche'),
          h('span', { class: 'sub' }, `${TECHNIQUES.length} schede passo per passo, ${usedTechs.size} già provate`),
          h('span', { class: 'side', 'aria-hidden': 'true' }, icon('next'))))),
    h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Kegel'), h('span', { class: 'small faint' }, `livello ${L.lvl} di ${KEGEL_LEVELS.length}`)),
      h('p', { class: 'muted prose' }, 'Contrai il muscolo che usi per fermare la pipì, senza stringere glutei o addome, poi rilascialo del tutto. Alla fine il reverse Kegel: una spinta leggera verso il basso. Un pavimento pelvico forte e che sa rilassarsi dà erezioni più piene, più controllo sull\'eiaculazione e contrazioni più forti. Il livello sale ogni 7 allenamenti.'),
      h('p', { class: 'small faint' }, `Oggi: ${L.sets} serie da ${L.reps} contrazioni di ${L.hold} secondi${L.quick ? `, più ${L.quick} rapide` : ''}, poi 5 reverse. Serie attuale: ${ctx.kegelStreak} ${ctx.kegelStreak === 1 ? 'giorno' : 'giorni'}.`),
      h('button', { class: `btn ${doneToday ? '' : 'primary'} block`, onclick: () => runKegel(App, L) }, doneToday ? 'Fatto oggi: ripeti' : 'Inizia il Kegel')),
  ));
}

export { runGuided, runKegel };
