// Anello del livello della sessione guidata, disegnato su canvas.
// Modi: idle (respiro lento), warm (avanzamento del riscaldamento), climb (livello 1–10, battito che accelera),
// cool (pausa: si raffredda e respira 4-6), final (incandescente).
import { h } from './util.js';

// Palette "Alcova": prugna, vino, rossore, candela, luna.
const C = {
  track: [46, 31, 39], deep: [107, 31, 58], red: [228, 120, 140], hot: [255, 154, 171], white: [255, 228, 210],
  steel: [154, 168, 224], steelDeep: [28, 33, 66], cold: [11, 11, 20], bg: [17, 11, 15],
};
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const rgb = (c, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const clamp01 = x => Math.max(0, Math.min(1, x));

function levelColor(lv) {
  if (lv <= 4) return mix(C.deep, C.red, clamp01((lv - 1) / 4) * 0.5);
  if (lv <= 7) return mix(C.deep, C.red, 0.5 + (lv - 4) / 6);
  return mix(C.hot, C.white, clamp01((lv - 8) / 2) * 0.55);
}

// Respiro 4 secondi dentro, 6 fuori: restituisce 0..1 e la fase.
function breath(t) {
  const p = (t / 1000) % 10;
  return p < 4 ? { v: Math.sin((p / 4) * Math.PI / 2), inhale: true } : { v: Math.cos(((p - 4) / 6) * Math.PI / 2), inhale: false };
}

// peak/resume: soglie personali della sessione (algo.personalThresholds).
// externalBeat: il battito lo dà il metronomo (pulse()), l'anello non ne genera uno suo.
export function createRing({ peak: PEAK = 8, resume: RESUME = 5, externalBeat = false } = {}) {
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const num = h('b');
  const cap = h('small');
  const el = h('div', { class: 'ring' }, canvas, num, cap);
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = { mode: 'idle', level: 1, shown: 1, vel: 0, progress: 0, ripples: [], lastBeat: 0, heat: 0 };
  let raf = 0, last = performance.now(), size = 0, dpr = 1;

  const resize = () => {
    const r = el.getBoundingClientRect();
    dpr = Math.min(3, devicePixelRatio || 1);
    size = Math.max(10, r.width);
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
  };
  const ro = new ResizeObserver(() => { resize(); if (reduce) draw(performance.now()); });
  ro.observe(el);

  function bpm() {
    if (externalBeat) return 0;
    if (st.mode === 'final') return 150;
    if (st.mode === 'climb') return 54 + st.shown * 9;
    if (st.mode === 'warm') return 48;
    return 0;
  }

  function draw(now) {
    const dt = Math.min(64, now - last) / 1000; last = now;
    if (!size) resize();
    // Molla critica verso il livello scelto: il numero sale e scende in modo fluido.
    const k = 70, d = 2 * Math.sqrt(k);
    const target = st.mode === 'final' ? 10 : st.level;
    if (reduce) { st.shown = target; st.vel = 0; }
    else { st.vel += (k * (target - st.shown) - d * st.vel) * dt; st.shown += st.vel * dt; }
    const heatTarget = st.mode === 'final' ? 1 : st.mode === 'climb' ? clamp01((st.shown - 5) / 4) : 0;
    st.heat += (heatTarget - st.heat) * Math.min(1, dt * 3);

    const W = size * dpr, cx = W / 2, cy = W / 2;
    const R = W * 0.42, thick = W * 0.055;
    ctx.clearRect(0, 0, W, W);
    const cool = st.mode === 'cool';
    const br = breath(now);
    const breathing = (st.mode === 'cool' || st.mode === 'idle') && !reduce;
    const scale = breathing ? 0.9 + 0.1 * br.v : 1;

    // Battito: ogni colpo lancia un'onda che si allarga e svanisce.
    const b = bpm();
    if (b && !reduce && now - st.lastBeat > 60000 / b) {
      st.lastBeat = now;
      st.ripples.push({ t: now, c: st.mode === 'final' ? C.hot : levelColor(st.shown) });
    }
    st.ripples = st.ripples.filter(r => now - r.t < 1400);
    for (const r of st.ripples) {
      const age = (now - r.t) / 1400;
      ctx.beginPath();
      ctx.arc(cx, cy, R + thick * 0.6 + age * W * 0.07, 0, Math.PI * 2);
      ctx.strokeStyle = rgb(r.c, (1 - age) * (0.25 + st.heat * 0.45));
      ctx.lineWidth = dpr * (1.5 + (1 - age) * 2.5);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);

    // Traccia e tacche dei 10 livelli.
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = rgb(cool ? C.steelDeep : C.track); ctx.lineWidth = thick; ctx.stroke();
    const ang = v => -Math.PI / 2 + (v / 10) * Math.PI * 2;
    for (let i = 1; i < 10; i++) {
      const a = ang(i);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - thick / 2), cy + Math.sin(a) * (R - thick / 2));
      ctx.lineTo(cx + Math.cos(a) * (R + thick / 2), cy + Math.sin(a) * (R + thick / 2));
      ctx.strokeStyle = rgb(cool ? C.cold : C.bg); ctx.lineWidth = dpr * 2; ctx.stroke();
    }
    // Segno del punto in cui ti fermo (8) o in cui riparti (5).
    const markAt = (v, c) => {
      const a = ang(v);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R + thick * 0.75), cy + Math.sin(a) * (R + thick * 0.75));
      ctx.lineTo(cx + Math.cos(a) * (R + thick * 1.45), cy + Math.sin(a) * (R + thick * 1.45));
      ctx.strokeStyle = rgb(c); ctx.lineWidth = dpr * 3; ctx.stroke();
    };
    if (st.mode === 'climb') markAt(PEAK, C.hot);
    if (cool) markAt(RESUME, C.steel);

    // Arco pieno.
    let frac = 0, color = C.red;
    if (st.mode === 'warm') { frac = st.progress; color = mix(C.deep, C.red, 0.35); }
    else if (st.mode === 'climb' || cool) { frac = st.shown / 10; color = cool ? C.steel : levelColor(st.shown); }
    else if (st.mode === 'final') { frac = 1; color = mix(C.hot, C.white, 0.25 + 0.25 * Math.sin(now / 90)); }
    else if (st.mode === 'idle') { frac = 1; color = mix(C.track, C.deep, 0.3 + 0.7 * br.v); }
    if (frac > 0.001) {
      if (!cool && st.heat > 0.02) { ctx.shadowColor = rgb(C.hot, 0.9); ctx.shadowBlur = W * 0.05 * st.heat * (0.7 + 0.3 * Math.sin(now / 120)); }
      ctx.beginPath(); ctx.arc(cx, cy, R, ang(0), ang(frac * 10));
      ctx.strokeStyle = rgb(color); ctx.lineWidth = thick; ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // Testa dell'arco: un taglio netto più chiaro.
    if ((st.mode === 'climb' || cool) && frac > 0.02) {
      const a = ang(frac * 10);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - thick * 0.8), cy + Math.sin(a) * (R - thick * 0.8));
      ctx.lineTo(cx + Math.cos(a) * (R + thick * 0.8), cy + Math.sin(a) * (R + thick * 0.8));
      ctx.strokeStyle = rgb(cool ? [220, 228, 238] : C.white, 0.9); ctx.lineWidth = dpr * 3; ctx.stroke();
    }
    ctx.restore();

    if (st.mode === 'cool') cap.textContent = reduce ? 'inspira 4, espira 6' : br.inhale ? 'inspira' : 'espira';
    if (!reduce) raf = requestAnimationFrame(draw);
  }

  function start() { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(draw); }
  start();

  return {
    el,
    set({ mode, level, progress, label, caption }) {
      if (mode) st.mode = mode;
      if (level != null) st.level = level;
      if (progress != null) st.progress = clamp01(progress);
      if (label != null) num.textContent = label;
      if (caption != null) cap.textContent = caption;
      if (st.mode === 'climb' && st.level >= PEAK) el.dataset.hot = ''; else delete el.dataset.hot;
      if (reduce) requestAnimationFrame(draw);
    },
    // Un colpo del metronomo: un'onda che si allarga dall'anello.
    pulse() { if (!reduce) st.ripples.push({ t: performance.now(), c: st.mode === 'final' ? C.hot : levelColor(st.shown) }); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); },
  };
}
