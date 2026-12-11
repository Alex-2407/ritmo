// Metronomo della sessione guidata: detta la velocità del movimento.
// In salita i battiti crescono col livello, allo stop si ferma, nel finale accelera per un minuto.
// Andamenti: 'sale' (costante per livello), 'onde' (accelera e rallenta ogni 16 s), 'strappi' (4 colpi veloci ogni 12).
// Suono: 'battito' (cuore, due colpi bassi), 'tic' (clic morbido), 'muto'. Tutto sintetizzato: niente file, niente rete.
import { audioCtx } from './cues.js';

export const METRO_PATTERNS = [['sale', 'Costante'], ['onde', 'A onde'], ['strappi', 'A strappi']];
export const METRO_SOUNDS = [['battito', 'Battito'], ['tic', 'Tic'], ['muto', 'Muto']];
export const METRO_BASE = { min: 40, max: 100, def: 60 };

// Battiti al minuto per fase e livello, prima dell'andamento. Funzione pura: la usano anche i test.
export function baseBpm(phase, level, base = METRO_BASE.def, finalSec = 0) {
  if (phase === 'crescita') return base + (Math.max(1, Math.min(10, level)) - 1) * 7;
  if (phase === 'finale') return base + 60 + Math.min(1, finalSec / 60) * 40;
  if (phase === 'riscaldamento') return Math.round(base * 0.75);
  return 0; // prep e pausa: fermo
}

export function shapeBpm(bpm, pattern, beatIndex, tSec) {
  if (!bpm) return 0;
  if (pattern === 'onde') return bpm * (1 + 0.18 * Math.sin((tSec / 16) * Math.PI * 2));
  if (pattern === 'strappi') return beatIndex % 12 >= 8 ? bpm * 1.5 : bpm;
  return bpm;
}

function heartbeat(ac, t, vol) {
  for (const [dt, f, g] of [[0, 62, 1], [0.17, 52, 0.7]]) {
    const o = ac.createOscillator(), a = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 1.6, t + dt); o.frequency.exponentialRampToValueAtTime(f, t + dt + 0.05);
    a.gain.setValueAtTime(0.0001, t + dt);
    a.gain.exponentialRampToValueAtTime(vol * g, t + dt + 0.012);
    a.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.16);
    o.connect(a).connect(ac.destination); o.start(t + dt); o.stop(t + dt + 0.18);
  }
}
function tic(ac, t, vol) {
  const o = ac.createOscillator(), a = ac.createGain();
  o.type = 'triangle'; o.frequency.value = 1180;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.004); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(a).connect(ac.destination); o.start(t); o.stop(t + 0.06);
}

// onBeat(bpm): chiamata a ogni colpo (aura, anello, indicatore). I colpi si contano anche col suono muto.
export function createMetronome({ on = true, sound = 'battito', pattern = 'sale', base = METRO_BASE.def, onBeat } = {}) {
  const st = { on, sound, pattern, base, phase: 'prep', level: 1, phaseAt: performance.now(), beats: 0, next: 0, bpm: 0, timer: 0 };
  const loop = () => {
    clearTimeout(st.timer);
    const now = performance.now();
    const raw = baseBpm(st.phase, st.level, st.base, (now - st.phaseAt) / 1000);
    st.bpm = Math.round(shapeBpm(raw, st.pattern, st.beats, now / 1000));
    if (!st.on || !st.bpm) { st.next = 0; st.timer = setTimeout(loop, 250); return; }
    if (!st.next || st.next < now - 200) st.next = now;
    if (now >= st.next - 8) {
      st.beats++;
      const ac = audioCtx();
      if (ac && ac.state === 'running' && st.sound !== 'muto') {
        const vol = st.phase === 'finale' ? 0.55 : 0.4;
        (st.sound === 'tic' ? tic : heartbeat)(ac, ac.currentTime + 0.01, vol);
      }
      onBeat?.(st.bpm);
      st.next += 60000 / st.bpm;
    }
    st.timer = setTimeout(loop, Math.max(4, Math.min(60, st.next - performance.now())));
  };
  loop();
  return {
    get bpm() { return st.bpm; },
    get on() { return st.on; },
    setPhase(phase, level = st.level) { if (phase !== st.phase) st.phaseAt = performance.now(); st.phase = phase; st.level = level; },
    setLevel(level) { st.level = level; },
    toggle(v = !st.on) { st.on = v; st.next = 0; return st.on; },
    destroy() { clearTimeout(st.timer); },
  };
}

// ---------- Sottofondo ----------
// 'respiro': fruscio morbido che si gonfia e si sgonfia (4 s dentro, 6 fuori, lo stesso orologio dell'anello).
// 'penombra': un bordone basso e caldo, appena mosso. 'off': niente. Più presente in salita e nel finale.
export const AMBIENTS = [['off', 'Nessuno'], ['respiro', 'Respiro'], ['penombra', 'Penombra']];
const LEVEL_BY_PHASE = { prep: 0.6, riscaldamento: 0.7, crescita: 1, pausa: 0.85, finale: 1.25 };

function brownNoise(ac, sec) {
  const buf = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  return buf;
}
function breathV(t) {
  const p = (t / 1000) % 10;
  return p < 4 ? Math.sin((p / 4) * Math.PI / 2) : Math.cos(((p - 4) / 6) * Math.PI / 2);
}

export function createAmbient(kind = 'off') {
  const ac = audioCtx();
  if (!ac || kind === 'off') return { setPhase() { }, destroy() { } };
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, ac.currentTime);
  master.gain.exponentialRampToValueAtTime(LEVEL_BY_PHASE.prep, ac.currentTime + 3);
  master.connect(ac.destination);
  const sources = [];
  let timer = 0;
  if (kind === 'respiro') {
    const src = ac.createBufferSource(); src.buffer = brownNoise(ac, 4); src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 0.7;
    const g = ac.createGain(); g.gain.value = 0.02;
    src.connect(bp).connect(g).connect(master); src.start(); sources.push(src);
    timer = setInterval(() => {
      const v = breathV(performance.now());
      g.gain.setTargetAtTime(0.015 + 0.09 * v, ac.currentTime, 0.12);
      bp.frequency.setTargetAtTime(420 + 520 * v, ac.currentTime, 0.2);
    }, 100);
  } else {
    for (const [f, vol] of [[55, 0.05], [82.4, 0.03], [110.3, 0.015]]) {
      const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = vol;
      lfo.frequency.value = 0.05 + f / 4000; lg.gain.value = vol * 0.5;
      lfo.connect(lg).connect(g.gain); o.connect(g).connect(master);
      o.start(); lfo.start(); sources.push(o, lfo);
    }
    const n = ac.createBufferSource(); n.buffer = brownNoise(ac, 4); n.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    const ng = ac.createGain(); ng.gain.value = 0.025;
    n.connect(lp).connect(ng).connect(master); n.start(); sources.push(n);
  }
  return {
    setPhase(phase) { master.gain.setTargetAtTime(LEVEL_BY_PHASE[phase] ?? 0.7, ac.currentTime, 1.2); },
    destroy() {
      clearInterval(timer);
      master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.5);
      setTimeout(() => { sources.forEach(s => { try { s.stop(); } catch { } }); master.disconnect(); }, 2500);
    },
  };
}
