import { h, clear, uid, toast, sheet, chips, field, confirmSheet, safeUrl, round1, fmtNum, modal, stayAwake } from './util.js';
import { suggestProtocol, suggestPair, pairArms, techStats, protocolById, restAnalysis, kegelLevel, kegelSteps, KEGEL_LEVELS, personalThresholds, surprise, bounded } from './algo.js';
import { TECHNIQUES, GUIDED_TECHS, CATEGORIE, LIVELLI, techById, suggestableTechIds } from './techniques.js';
import { icon } from './icons.js';
import { openSessionForm } from './v-log.js';
import { createRing } from './ring.js';
import { createPlayer, unlockAudio } from './cues.js';
import { createMetronome, createAmbient } from './metronome.js';
import { afterglow } from './v-glow.js';
import { illusUrl } from './illus.js';
import { haptic } from './haptics.js';

const TEXT = {
  prep: 'Porta chiusa, telefono muto, lubrificante a portata di mano. Spogliati, mettiti comodo e fai tre respiri lenti con la pancia.',
  riscaldamento: 'Non andare subito sul cazzo. Accarezza cosce, inguine, palle e perineo, piano. Lascia che diventi duro da solo.',
  crescita: peak => `Prendilo in mano e sali senza fretta, seguendo il battito. Ogni volta che il piacere cresce segna il livello: a ${peak} ti fermo io.`,
  pausa: resume => `Mani via. Espira lungo e lascia andare il pavimento pelvico. Senti il piacere che scende e segnalo: a ${resume} riparti.`,
  finale: 'Adesso è tuo. Non fermarti più: ritmo pieno, respiro profondo, e quando arriva lascialo esplodere fino all\'ultima contrazione.',
};
const EXTRA = {
  lento: 'Presa leggera e metà della velocità che useresti di solito, con l\'attenzione su glande e frenulo.',
  respiro: 'Muoviti al ritmo del respiro: inspira in 4 secondi, espira in 6.',
};
const fmtClock = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const LONG_PRESS_MS = 550;

const buzz = kind => haptic(kind); // vedi haptics.js: su iPhone un tic, su Android lo schema completo

// extras: { toyIds, libraryIds } da "Sorprendimi", passati al form alla fine.
function runGuided(App, proto, tech = null, extras = {}) {
  unlockAudio(); // dentro il tocco che ha avviato la sessione: su iOS è l'unico momento in cui l'audio si sblocca
  const ctx = App.ctx();
  const settings = App.V.settings();
  const { peak: PEAK, resume: RESUME } = personalThresholds(ctx.guided, settings.threshold || 'auto');
  const st = { phase: 'prep', level: 1, cycles: 0, start: Date.now(), phaseStart: Date.now(), peaks: [], climbStart: null, climbSec: null, accident: false, warned: false };
  const releaseWake = stayAwake();
  let player = null, closed = false, releaseModal = () => { };
  let pending = null;
  createPlayer(settings.cues || 'suoni').then(p => {
    if (closed) return p.destroy();
    player = p;
    if (pending) { cue(pending); pending = null; }
  });
  // App.lastCue: l'ultimo segnale e come è stato dato (lo leggono i test).
  const cue = ev => { if (!player) { pending = ev; return; } App.lastCue = { event: ev, how: player.play(ev) }; };
  App.busy = true;
  const ring = createRing({ peak: PEAK, resume: RESUME, externalBeat: true });
  // Aura a tutto schermo: colore dalla fase (CSS), calore dal livello (--heat), un lampo a ogni battito.
  const beatEl = h('i', { class: 'beat' });
  const aura = h('div', { class: 'aura', 'aria-hidden': 'true' }, h('i', { class: 'a1' }), h('i', { class: 'a2' }), h('i', { class: 'a3' }), beatEl);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const metroBtn = h('button', { class: 'metro', 'aria-pressed': String(settings.metroOn !== false), title: 'Metronomo', onclick: () => {
    const on = metro.toggle(); metroBtn.setAttribute('aria-pressed', String(on)); drawMetro();
  } }, h('i'), h('span', { class: 'metro-label' }));
  const drawMetro = () => { metroBtn.querySelector('.metro-label').textContent = metro.on && metro.bpm ? `${metro.bpm} bpm` : metro.on ? 'ritmo' : 'ritmo spento'; };
  const metro = createMetronome({
    on: settings.metroOn !== false, sound: settings.metroSound || 'battito', pattern: settings.metroPattern || 'sale', base: settings.metroBase || 60,
    onBeat: bpm => {
      ring.pulse(); drawMetro();
      metroBtn.classList.remove('tick'); void metroBtn.offsetWidth; metroBtn.classList.add('tick');
      if (!reduce) beatEl.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: .9, transform: 'scale(1)', offset: .25 }, { opacity: 0, transform: 'scale(1.15)' }],
        { duration: Math.min(700, 60000 / bpm * .9), easing: 'ease-out' });
    },
  });
  const amb = createAmbient(settings.ambient || 'off');
  const dimBtn = h('button', { class: 'metro', 'aria-pressed': String(!!settings.dimRun), 'aria-label': 'Luce bassa', onclick: () => {
    const on = el.classList.toggle('dim'); dimBtn.setAttribute('aria-pressed', String(on));
  } }, h('i'), h('span', null, 'luce'));
  const heat = v => el.style.setProperty('--heat', String(Math.max(0, Math.min(1, v))));
  const name = h('div', { class: 'phase-name' });
  const text = h('p', { class: 'phase-text' });
  const extra = h('p', { class: 'small faint prose' });
  const clock = h('span', { class: 'clock' });
  const cyclesEl = h('div', { class: 'cycles', 'aria-label': 'Cicli completati' });
  const hint = h('p', { class: 'tap-hint small faint', hidden: true }, 'Tocca in alto per salire, in basso per scendere. Tieni premuto se stai per venire.');
  const controls = h('div', { class: 'controls' });
  const title = App.say(`Edging ${proto.name.toLowerCase()}`, proto.name) + (tech ? ` con ${tech.nome.toLowerCase()}` : '');
  const thumb = h('span', { class: 'thumb', hidden: true });
  let thumbUrl = null;
  if (tech) illusUrl(tech.id).then(u => { if (!u) return; if (closed) return URL.revokeObjectURL(u); thumbUrl = u; thumb.append(h('img', { src: u, alt: '' })); thumb.hidden = false; });
  const center = h('div', { class: 'run-center', 'aria-live': 'polite' }, name, ring.el, text, extra, tech ? h('button', { class: 'link small passi', style: 'min-height:32px;padding:0', onclick: () => techSheet(App, tech, { onUse: false }) }, thumb, `Passi: ${tech.nome.toLowerCase()}`) : null, cyclesEl, hint);
  const el = h('div', { class: `run ${settings.dimRun ? 'dim' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': `Sessione guidata ${proto.name}` },
    aura,
    h('div', { class: 'run-top' },
      h('span', { class: 'who' }, title),
      clock, metroBtn, dimBtn,
      h('button', { class: 'btn ghost small', onclick: stop }, 'Interrompi')),
    center,
    controls);
  document.body.append(el);

  const tick = setInterval(() => {
    const now = Date.now();
    if (st.phase === 'riscaldamento') {
      const total = proto.warmup * 60000, left = total - (now - st.phaseStart);
      clock.textContent = fmtClock(now - st.start);
      ring.set({ progress: 1 - left / total, label: fmtClock(Math.max(0, left)) });
      heat(0.15 + 0.35 * (1 - left / total));
      if (left <= 0) go('crescita');
    } else clock.textContent = fmtClock(now - st.start);
  }, 250);

  const active = () => st.phase === 'crescita' || st.phase === 'pausa';
  function setLevel(v) {
    v = Math.max(1, Math.min(10, v));
    const up = v > st.level;
    st.level = v;
    buzz(v >= PEAK ? 'near' : 'tap');
    controls.querySelectorAll('.lv-pad button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === v)));
    ring.set({ level: v, label: v });
    metro.setLevel(v);
    if (st.phase === 'crescita') heat((v - 1) / Math.max(1, PEAK - 1));
    if (st.phase === 'crescita' && v >= PEAK) {
      st.peaks.push(Date.now() - st.start);
      if (st.climbSec == null && st.climbStart) st.climbSec = Math.round((Date.now() - st.climbStart) / 1000);
      go('pausa');
    } else if (st.phase === 'pausa' && v <= RESUME) {
      st.cycles++;
      go(st.cycles >= proto.cycles ? 'finale' : 'crescita');
    } else if (st.phase === 'crescita' && up && v >= PEAK - 2 && !st.warned) { st.warned = true; cue('sali'); }
  }

  // Tutto il centro dello schermo è un comando: metà alta +1, metà bassa −1, pressione lunga = sto per venire.
  let pressTimer = null, longDone = false;
  center.addEventListener('pointerdown', e => {
    if (!active() || e.target.closest('button,a')) return;
    longDone = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { longDone = true; nearEdge(); }, LONG_PRESS_MS);
  });
  center.addEventListener('pointerup', e => {
    if (!active() || e.target.closest('button,a')) return;
    clearTimeout(pressTimer);
    if (longDone) return;
    const r = center.getBoundingClientRect();
    setLevel(st.level + (e.clientY < r.top + r.height / 2 ? 1 : -1));
  });
  ['pointercancel', 'pointerleave'].forEach(ev => center.addEventListener(ev, () => clearTimeout(pressTimer)));
  center.addEventListener('contextmenu', e => { if (active()) e.preventDefault(); });
  function nearEdge() {
    buzz('near');
    if (st.phase === 'crescita') setLevel(PEAK);
  }
  // Frecce e spazio comandano il livello solo se non c'è un pannello sopra; lo spazio su un pulsante lo preme e basta.
  function onKey(e) {
    if (!active() || e.target.closest?.('input,textarea,select') || document.querySelector('.sheet-wrap:not(.out)')) return;
    if (e.key === ' ' && e.target.closest?.('button,a')) return;
    if (e.key === 'ArrowUp') { e.preventDefault(); setLevel(st.level + 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setLevel(st.level - 1); }
    else if (e.key === ' ') { e.preventDefault(); nearEdge(); }
  }
  document.addEventListener('keydown', onKey);
  releaseModal = modal(el, { onEscape: () => stop(), onLock: () => cleanup() });

  function pad() {
    return h('div', { class: 'lv-pad', role: 'group', 'aria-label': 'Livello di eccitazione da 1 a 10' },
      Array.from({ length: 10 }, (_, i) => h('button', { 'data-v': i + 1, 'aria-pressed': String(i + 1 === st.level), 'aria-label': `livello ${i + 1}`, onclick: () => setLevel(i + 1) }, i + 1)));
  }
  const accidentBtn = () => h('button', { class: 'link', onclick: () => { st.accident = true; cue('fine'); finish(); } }, App.say('Sono venuto', 'Finito prima'));
  function drawCycles() {
    clear(cyclesEl);
    for (let i = 0; i < proto.cycles; i++) cyclesEl.append(h('i', { class: i < st.cycles ? 'on' : '' }));
    cyclesEl.append(h('span', { style: 'margin-left:6px' }, `${Math.min(st.cycles + (st.phase === 'finale' ? 0 : 1), proto.cycles)} di ${proto.cycles}`));
  }
  function go(phase) {
    const prev = st.phase;
    st.phase = phase; st.phaseStart = Date.now();
    el.dataset.phase = phase;
    metro.setPhase(phase, st.level); drawMetro(); amb.setPhase(phase);
    // La pausa respira in fase con la scritta "inspira/espira" dell'anello (stesso orologio, ciclo di 10 s).
    if (phase === 'pausa') el.style.setProperty('--breath-delay', `${-(performance.now() % 10000) / 1000}s`);
    heat(phase === 'crescita' ? (st.level - 1) / Math.max(1, PEAK - 1) : phase === 'finale' ? 1 : phase === 'pausa' ? 0.4 : 0.2);
    clear(controls);
    text.textContent = phase === 'crescita' ? TEXT.crescita(PEAK) : phase === 'pausa' ? TEXT.pausa(RESUME) : TEXT[phase];
    const techStep = tech && (phase === 'crescita' || phase === 'pausa') ? tech.cue?.[phase] : null;
    extra.textContent = techStep || ((phase === 'riscaldamento' || phase === 'crescita') ? (EXTRA[proto.id] || '') : '');
    drawCycles();
    cyclesEl.hidden = phase === 'prep' || phase === 'riscaldamento';
    hint.hidden = !active();
    if (phase === 'prep') {
      name.textContent = 'Pronto?';
      ring.set({ mode: 'idle', label: '', caption: `${proto.warmup} min, poi ${proto.cycles} ${proto.cycles === 1 ? 'ciclo' : 'cicli'}` });
      controls.append(h('button', { class: 'btn primary block', onclick: () => go('riscaldamento') }, 'Inizia il riscaldamento'));
      cue('prep');
    } else if (phase === 'riscaldamento') {
      name.textContent = 'Riscaldamento';
      ring.set({ mode: 'warm', progress: 0, label: fmtClock(proto.warmup * 60000), caption: 'mancano' });
      controls.append(h('button', { class: 'btn block', onclick: () => go('crescita') }, 'Sono già duro, salta il resto'));
      cue('riscaldamento');
    } else if (phase === 'crescita') {
      name.textContent = 'Sali';
      st.warned = false;
      st.climbStart ??= Date.now();
      ring.set({ mode: 'climb', level: st.level, label: st.level, caption: 'livello' });
      controls.append(pad(), h('div', { class: 'row between' },
        accidentBtn(),
        h('button', { class: 'link', onclick: () => go('finale') }, 'Vai al finale')));
      cue(prev === 'pausa' ? 'riparti' : 'crescita'); buzz('phase');
    } else if (phase === 'pausa') {
      name.textContent = 'Fermati';
      buzz('stop');
      ring.set({ mode: 'cool', level: st.level, label: st.level, caption: 'inspira' });
      controls.append(pad(), h('div', { class: 'row between' }, accidentBtn(), h('span')));
      cue('fermati');
      // La guida lunga della pausa arriva dopo lo stop, se nel frattempo non è già cambiato tutto.
      const at = st.phaseStart;
      setTimeout(() => { if (st.phase === 'pausa' && st.phaseStart === at && player?.mode === 'personale') cue('pausa'); }, 2500);
    } else if (phase === 'finale') {
      name.textContent = App.say('Vieni', 'Finale');
      buzz('done');
      ring.set({ mode: 'final', label: '', caption: '' });
      controls.append(h('button', { class: 'btn primary block', onclick: () => {
        cue('fine'); metro.toggle(false);
        if (reduce) return finish();
        el.append(h('div', { class: 'bloom' })); setTimeout(finish, 1100);
      } }, 'Fatto'));
      cue('finale');
    }
  }
  function cleanup() {
    if (closed) return;
    clearInterval(tick); clearTimeout(pressTimer); ring.destroy(); metro.destroy(); amb.destroy(); releaseWake();
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    document.removeEventListener('keydown', onKey);
    closed = true;
    // Lascia finire la clip di chiusura prima di liberare l'audio.
    player?.release();
    App.busy = false; el.remove(); releaseModal();
  }
  function finish() {
    const mins = Math.max(1, Math.round((Date.now() - st.start) / 60000));
    if (closed) return;
    cleanup();
    afterglow(App, {
      protocolId: proto.id, techniqueId: tech?.id, durationMin: mins, edgeCycles: st.cycles, date: new Date(st.start).toISOString(),
      stimuli: proto.id === 'respiro' ? ['Respirazione'] : [],
      peakLevel: PEAK, climbSec: st.climbSec, accident: st.accident,
      ...(extras.toyIds?.length ? { toyIds: extras.toyIds } : {}), ...(extras.libraryIds?.length ? { libraryIds: extras.libraryIds } : {}),
    });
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
  const releaseWake = stayAwake();
  let releaseModal = () => { }, done = false;
  const dot = h('div', { class: 'kegel-dot' }, h('b'));
  const label = h('div', { class: 'phase-name', style: 'font-size:clamp(2.6rem,12vw,4.4rem)' });
  const info = h('p', { class: 'phase-text' });
  const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0' }));
  const pauseBtn = h('button', { class: 'btn block', onclick: () => { paused = !paused; pauseBtn.textContent = paused ? 'Riprendi' : 'Pausa'; } }, 'Pausa');
  const el = h('div', { class: 'run kegel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Allenamento Kegel' },
    h('div', { class: 'aura', 'aria-hidden': 'true' }, h('i', { class: 'a1' }), h('i', { class: 'a2' }), h('i', { class: 'a3' })),
    h('div', { class: 'run-top' }, h('span', { class: 'who' }, `Kegel, livello ${level.lvl}`), h('button', { class: 'btn ghost small', onclick: () => { cleanup(); } }, 'Esci')),
    h('div', { class: 'run-center', 'aria-live': 'polite' }, label, dot, info, bar),
    h('div', { class: 'controls' }, pauseBtn));
  document.body.append(el);
  const draw = () => {
    const s = steps[i];
    label.textContent = s.label;
    dot.dataset.k = s.kind; el.dataset.k = s.kind;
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
        toast('Allenamento Kegel registrato'); App.refresh(); // il toast vibra già
        return;
      }
      left = steps[i].sec;
      buzz(steps[i].kind === 'rest' ? 'phase' : 'tap'); // cambio: stringi, rilascia, recupera
    }
    draw();
  }, 1000);
  function cleanup() { if (done) return; done = true; clearInterval(timer); releaseWake(); App.busy = false; el.remove(); releaseModal(); }
  releaseModal = modal(el, { onEscape: cleanup, onLock: cleanup });
  draw();
}

// ---------- Tecniche: scheda, scelta, catalogo ----------
export function techSheet(App, t, { onUse } = {}) {
  const ctx = App.ctx();
  const st = techStats(ctx.sessions, [t])[0];
  const fig = h('figure', { class: 'illus', hidden: true });
  let url = null;
  const close = sheet(t.nome, h('div', { class: 'stack' }, fig,
    h('div', { class: 'row' },
      h('span', { class: 'tag red' }, LIVELLI[t.livello]),
      h('span', { class: 'tag' }, CATEGORIE.find(c => c.id === t.categoria)?.label),
      t.durata !== '—' ? h('span', { class: 'tag' }, t.durata) : null),
    h('p', { class: 'prose' }, t.about),
    h('ol', { class: 'steps' }, t.passi.map(p => h('li', null, p))),
    t.sicurezza ? h('div', { class: 'safety', role: 'note' }, h('strong', null, 'Sicurezza'), h('p', null, t.sicurezza)) : null,
    h('p', { class: 'small faint' }, st.n ? `Usata ${st.n} ${st.n === 1 ? 'volta' : 'volte'}, orgasmo medio ${fmtNum(round1(st.mean))}.` : 'Non l\'hai ancora usata in una sessione.'),
    t.guidata && onUse !== false ? h('button', { class: 'btn primary block', onclick: () => { close(); (onUse || (() => pickProtocol(App, t)))(); } }, 'Usala in un edging guidato') : null,
  ), { wide: true, onClose: () => { if (url) URL.revokeObjectURL(url); url = 'closed'; } });
  illusUrl(t.id).then(u => {
    if (!u) return;
    if (url === 'closed') return URL.revokeObjectURL(u);
    url = u; fig.append(h('img', { src: u, alt: `Illustrazione: ${t.nome}` })); fig.hidden = false;
  });
  return close;
}

// ---------- Protocolli personalizzati ----------
function protocolForm(App, ex) {
  const V = App.V;
  const r = ex || { id: `p-${uid()}`, name: '', warmup: 5, cycles: 2, about: '' };
  const name = h('input', { type: 'text', value: r.name, required: true, maxlength: 40, placeholder: 'Es. Domenica lunga' });
  const warmup = h('input', { type: 'number', min: 1, max: 30, inputmode: 'numeric', value: r.warmup, required: true });
  const cycles = h('input', { type: 'number', min: 1, max: 10, inputmode: 'numeric', value: r.cycles, required: true });
  const about = h('textarea', { placeholder: 'Come lo fai: presa, ritmo, cosa usi (facoltativo)' }, r.about || '');
  const close = sheet(ex ? 'Modifica protocollo' : 'Nuovo protocollo', h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      await V.put('protocols', { ...r, name: name.value.trim().slice(0, 40), warmup: bounded(warmup.value, 1, 30, 5), cycles: Math.round(bounded(cycles.value, 1, 10, 2)), about: about.value.trim() });
      close(); toast(ex ? 'Protocollo aggiornato' : 'Protocollo creato: l\'algoritmo lo prova insieme agli altri'); App.refresh();
    },
  },
  field('Nome', name), h('div', { class: 'grid2' }, field('Riscaldamento (min)', warmup), field('Stop prima di venire', cycles)), field('Note', about),
  h('button', { class: 'btn primary block' }, 'Salva'),
  ex ? h('button', { type: 'button', class: 'btn danger block', onclick: async () => {
    if (await confirmSheet('Eliminare il protocollo?', 'Le sessioni fatte con questo protocollo restano nel diario.', 'Elimina', { danger: true })) { await V.remove('protocols', r.id); close(); App.refresh(); }
  } }, 'Elimina') : null));
}

// ---------- Sorprendimi ----------
function surpriseSheet(App) {
  const ctx = App.ctx();
  const s = surprise(ctx, suggestableTechIds(ctx.sessions, ctx.toys));
  const p = protocolById(s.protocolId), t = techById(s.techId);
  const url = s.content ? safeUrl(s.content.url) : null;
  const row = (kind, title, meta, side) => h('div', { class: 'item', style: 'cursor:default' }, h('div', null, title, meta ? h('div', { class: 'meta' }, meta) : null), side || h('span', { class: 'tag' }, kind));
  const close = sheet('Sorprendimi', h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Una combinazione pescata tra quelle che per te funzionano di più, con spazio per quelle poco provate.'),
    h('div', { class: 'list surprise' },
      row('Protocollo', p.name, `${p.warmup} min di riscaldamento, ${p.cycles} stop`),
      row('Tecnica', t ? t.nome : 'Libera', t ? t.about : 'Come vuoi tu.'),
      s.toy ? row('Toy', s.toy.nome, s.toy.tipo) : null,
      s.content ? row('Contenuto', s.content.titolo, (s.content.tag || []).map(x => `#${x}`).join(' '),
        url ? h('a', { class: 'btn small', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Apri') : h('span', { class: 'tag' }, 'Contenuto')) : null),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { close(); setTimeout(() => surpriseSheet(App), 320); } }, 'Un\'altra'),
      h('button', { class: 'btn primary', onclick: () => { close(); runGuided(App, p, t, { toyIds: s.toy ? [s.toy.id] : [], libraryIds: s.content ? [s.content.id] : [] }); } }, 'Inizia'))), { wide: true });
}

// Dopo aver scelto un protocollo: con quale tecnica? Ordine per stima dell'algoritmo per questa coppia.
function pickTechnique(App, proto) {
  const ctx = App.ctx();
  const arms = pairArms(ctx.guided, GUIDED_TECHS.map(t => t.id)).filter(a => a.protocolId === proto.id)
    .map(a => ({ ...a, exp: 1 + 9 * a.a / (a.a + a.b) })).sort((x, y) => y.exp - x.exp);
  const close = sheet(`${proto.name}: con quale tecnica?`, h('div', { class: 'stack' },
    proto.custom ? h('button', { class: 'link', style: 'justify-self:start', onclick: () => { close(); setTimeout(() => protocolForm(App, App.V.getRec('protocols', proto.id)), 320); } }, 'Modifica questo protocollo') : null,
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
  const thr = personalThresholds(ctx.guided, ctx.settings.threshold || 'auto');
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
      h('div', { class: 'row' },
        pTech ? h('button', { class: 'link', onclick: () => techSheet(App, pTech, { onUse: () => runGuided(App, pProto, pTech) }) }, `Come si fa: ${pTech.nome.toLowerCase()}`) : null,
        h('button', { class: 'btn small', 'data-surprise': '', onclick: () => surpriseSheet(App) }, 'Sorprendimi')),
      h('p', { class: 'muted prose' }, 'Edging: ti porti vicino al punto di non ritorno, ti fermi, scendi e riparti. Più stop fai, più forte arriva l\'orgasmo alla fine. Dopo ogni sessione dai un voto all\'orgasmo: l\'algoritmo impara quale coppia di protocollo e tecnica funziona meglio per te e ti propone la prossima.'),
      rest.best ? h('p', { class: 'small', style: 'border-left:2px solid var(--red);padding-left:12px' }, `Dal tuo diario: vieni più forte ${rest.best.phrase}.`) : null,
      h('p', { class: 'small faint', 'data-threshold': '' }, `Ti fermo a ${thr.peak}, riparti a ${thr.resume}. ${thr.reason}`)),
    h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', null, 'Scegli tu'), h('span', { class: 'small faint' }, 'probabilità che sia il migliore')),
      protoList,
      h('button', { class: 'btn block', onclick: () => protocolForm(App) }, 'Crea un protocollo tuo')),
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
