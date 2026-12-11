// Grafici SVG senza librerie: calendario a colori, barre, linea, barre divergenti.
// Ogni segno ha un tooltip al passaggio o al tocco.
import { h, s, dayKey, addDays, startOfWeek, fmtDay, fmtDayLong } from './util.js';

function withTip(svg) {
  const wrap = h('div', { class: 'chart-wrap' }, svg);
  const tip = h('div', { class: 'tip', hidden: true });
  wrap.append(tip);
  const show = (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    const r = wrap.getBoundingClientRect(), b = t.getBoundingClientRect();
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    tip.style.left = `${Math.min(r.width - 60, Math.max(60, b.left - r.left + b.width / 2))}px`;
    tip.style.top = `${b.top - r.top}px`;
  };
  wrap.addEventListener('pointermove', show);
  wrap.addEventListener('pointerdown', show);
  wrap.addEventListener('pointerleave', () => { tip.hidden = true; });
  return wrap;
}

// Calendario a colori (ultime N settimane), una cella per giorno, intensità = numero di voci.
export function heatmap(sessions, weeks = 18) {
  const counts = {};
  for (const x of sessions) { const k = dayKey(x.date); counts[k] = (counts[k] || 0) + 1; }
  const start = addDays(startOfWeek(new Date()), -7 * (weeks - 1));
  const cell = 14, gap = 3, left = 22, top = 16;
  const W = left + weeks * (cell + gap), H = top + 7 * (cell + gap);
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Calendario delle ultime ${weeks} settimane` });
  ['L', '', 'M', '', 'V', '', 'D'].forEach((l, i) => l && svg.append(s('text', { x: 0, y: top + i * (cell + gap) + 11 }, l)));
  const max = Math.max(1, ...Object.values(counts));
  const today = dayKey(new Date());
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const d0 = addDays(start, w * 7);
    if (d0.getMonth() !== lastMonth) {
      lastMonth = d0.getMonth();
      svg.append(s('text', { x: left + w * (cell + gap), y: 10 }, d0.toLocaleString('it', { month: 'short' })));
    }
    for (let i = 0; i < 7; i++) {
      const d = addDays(d0, i), k = dayKey(d);
      if (k > today) continue;
      const n = counts[k] || 0;
      const step = n === 0 ? 0 : Math.min(4, 1 + Math.floor((n - 1) * 3 / Math.max(1, max - 1 || 1)));
      svg.append(s('rect', {
        x: left + w * (cell + gap), y: top + i * (cell + gap), width: cell, height: cell, rx: 1,
        fill: `var(--seq-${step})`, 'data-tip': `${fmtDay(d)}: ${n} ${n === 1 ? 'sessione' : 'sessioni'}`,
      }));
    }
  }
  const wrap = withTip(svg);
  wrap.style.maxWidth = '560px';
  wrap.append(h('div', { class: 'legend' }, 'meno',
    ...[0, 1, 2, 3, 4].map(i => h('i', { style: `background:var(--seq-${i});margin:0` })), 'più'));
  return wrap;
}

// Barre verticali per periodo (una serie). values: [{label, value, tip}]
export function bars(values, { height = 150, unit = '' } = {}) {
  const W = 340, top = 14, bottom = 22, left = 26, H = height;
  const max = Math.max(1, ...values.map(v => v.value));
  const ticks = niceTicks(max);
  const n = values.length, slot = (W - left) / Math.max(1, n), bw = Math.max(3, Math.min(26, slot - 2));
  const y = v => top + (H - top - bottom) * (1 - v / ticks.at(-1));
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  for (const t of ticks) {
    svg.append(s('line', { class: 'grid', x1: left, x2: W, y1: y(t), y2: y(t) }));
    svg.append(s('text', { x: left - 6, y: y(t) + 4, 'text-anchor': 'end' }, t));
  }
  values.forEach((v, i) => {
    const x = left + i * slot + (slot - bw) / 2;
    const yy = y(v.value), hh = Math.max(0, H - bottom - yy);
    if (hh > 0) svg.append(s('path', { class: 'grow', style: `animation-delay:${Math.min(600, i * 35)}ms`, d: roundedTop(x, yy, bw, hh, Math.min(4, bw / 2)), fill: 'var(--red)' }));
    svg.append(s('rect', { class: 'hit', x: left + i * slot, y: top, width: slot, height: H - top - bottom, 'data-tip': v.tip ?? `${v.label}: ${v.value}${unit}` }));
    if (v.showLabel) svg.append(s('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, v.label));
  });
  return withTip(svg);
}
function roundedTop(x, y, w, hgt, r) {
  r = Math.min(r, hgt);
  return `M${x},${y + hgt}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hgt}Z`;
}
function niceTicks(max) {
  const step = max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : Math.ceil(max / 5 / 10) * 10;
  const out = []; for (let t = 0; t <= max + step - 1e-9; t += step) out.push(Math.round(t * 10) / 10);
  if (out.at(-1) < max) out.push(out.at(-1) + step);
  return out;
}

// Linea (una serie) con punti e crosshair. points: [{label, value|null}]
export function line(points, { min = 0, max = 10, height = 150 } = {}) {
  const W = 340, top = 14, bottom = 22, left = 26, H = height;
  const n = points.length, x = i => left + (W - left - 8) * (n === 1 ? .5 : i / (n - 1));
  const y = v => top + (H - top - bottom) * (1 - (v - min) / (max - min));
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  for (const t of [min, (min + max) / 2, max]) {
    svg.append(s('line', { class: 'grid', x1: left, x2: W, y1: y(t), y2: y(t) }));
    svg.append(s('text', { x: left - 6, y: y(t) + 4, 'text-anchor': 'end' }, t));
  }
  let d = '', pen = false;
  points.forEach((p, i) => { if (p.value == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i)},${y(p.value)}`; pen = true; });
  svg.append(s('path', { class: 'draw', pathLength: 1, d, fill: 'none', stroke: 'var(--red)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  points.forEach((p, i) => {
    if (p.value != null) svg.append(s('circle', { class: 'pop', style: `animation-delay:${300 + Math.round(900 * (n === 1 ? 0 : i / (n - 1)))}ms`, cx: x(i), cy: y(p.value), r: 4, fill: 'var(--red)', stroke: 'var(--bg)', 'stroke-width': 2 }));
    const w = (W - left) / Math.max(1, n);
    svg.append(s('rect', { class: 'hit', x: x(i) - w / 2, y: top, width: w, height: H - top - bottom, 'data-tip': p.tip ?? `${p.label}: ${p.value ?? 'nessun dato'}` }));
    if (p.showLabel) svg.append(s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, p.label));
  });
  return withTip(svg);
}

// Barre divergenti per correlazioni (-1..1), positivo e negativo con colori opposti e testo esplicito.
export function diverging(rows) {
  const W = 340, rowH = 30, labelW = 150, H = rows.length * rowH + 6;
  const cx = labelW + (W - labelW) / 2, half = (W - labelW) / 2 - 30;
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Correlazioni con la voglia' });
  svg.append(s('line', { x1: cx, x2: cx, y1: 0, y2: H, stroke: 'var(--faint)', 'stroke-width': 1 }));
  rows.forEach((r, i) => {
    const yy = i * rowH + 6;
    svg.append(s('text', { x: 0, y: yy + 15 }, r.label));
    if (r.r == null) { svg.append(s('text', { x: cx + 6, y: yy + 15 }, r.flat ? 'sempre uguale' : `pochi dati (${r.n})`)); return; }
    const w = Math.abs(r.r) * half;
    const x0 = r.r >= 0 ? cx : cx - w;
    svg.append(s('rect', { x: x0, y: yy + 4, width: Math.max(2, w), height: 16, fill: r.r >= 0 ? 'var(--div-pos)' : 'var(--div-neg)' }));
    svg.append(s('text', { x: r.r >= 0 ? cx + w + 5 : cx - w - 5, y: yy + 16, 'text-anchor': r.r >= 0 ? 'start' : 'end' }, Math.abs(r.r) < 0.05 ? '0' : (r.r > 0 ? '+' : '') + r.r.toFixed(1).replace('.', ',')));
    svg.append(s('rect', { class: 'hit', x: labelW, y: yy, width: W - labelW, height: rowH, 'data-tip': `${r.label}: r = ${r.r.toFixed(2).replace('.', ',')} su ${r.n} giorni` }));
  });
  const wrap = withTip(svg);
  wrap.append(h('div', { class: 'legend' },
    h('span', null, h('i', { style: 'background:var(--div-neg)' }), 'quando sale, la voglia scende'),
    h('span', null, h('i', { style: 'background:var(--div-pos)' }), 'quando sale, la voglia sale')));
  return wrap;
}

// Classifica dei fattori: barra divergente sulla differenza di intensità (con – senza), numero di casi a destra.
export function ranking(rows) {
  const W = 340, rowH = 34, labelW = 150, nW = 34, H = rows.length * rowH + 6;
  const max = Math.max(1, ...rows.map(r => Math.abs(r.diff)));
  const cx = labelW + (W - labelW - nW) / 2, half = (W - labelW - nW) / 2 - 26;
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Differenza di intensità con e senza ogni fattore' });
  svg.append(s('line', { x1: cx, x2: cx, y1: 0, y2: H, stroke: 'var(--faint)', 'stroke-width': 1 }));
  const cut = t => (t.length > 24 ? t.slice(0, 23) + '…' : t);
  const f = x => (x > 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
  rows.forEach((r, i) => {
    const yy = i * rowH + 6, w = Math.abs(r.diff) / max * half;
    svg.append(s('text', { x: 0, y: yy + 16 }, cut(r.label)));
    // Differenza dentro il margine d'errore: barra attenuata, potrebbe essere caso.
    svg.append(s('rect', { x: r.diff >= 0 ? cx : cx - w, y: yy + 5, width: Math.max(2, w), height: 16, fill: r.diff >= 0 ? 'var(--div-pos)' : 'var(--div-neg)', 'fill-opacity': r.solid === false ? 0.3 : 1, class: r.solid === false ? 'weak' : 'solid' }));
    svg.append(s('text', { x: r.diff >= 0 ? cx + w + 5 : cx - w - 5, y: yy + 17, 'text-anchor': r.diff >= 0 ? 'start' : 'end' }, Math.abs(r.diff) < 0.05 ? '0' : f(r.diff)));
    svg.append(s('text', { x: W, y: yy + 17, 'text-anchor': 'end', class: 'n' }, r.n));
    svg.append(s('rect', { class: 'hit', x: 0, y: yy, width: W, height: rowH,
      'data-tip': `${r.label}: con ${String(r.with).replace('.', ',')} su ${r.n}, senza ${String(r.without).replace('.', ',')} su ${r.nWithout}${r.margin != null ? `, margine ±${String(r.margin).replace('.', ',')}${r.solid ? '' : ': potrebbe essere caso'}` : ''}` }));
  });
  const wrap = withTip(svg);
  wrap.append(h('div', { class: 'legend' },
    h('span', null, h('i', { style: 'background:var(--div-pos)' }), 'orgasmi più intensi'),
    h('span', null, h('i', { style: 'background:var(--div-neg)' }), 'meno intensi'),
    rows.some(r => r.solid === false) ? h('span', null, h('i', { style: 'background:var(--div-pos);opacity:.3' }), 'chiara: potrebbe essere caso') : null,
    h('span', null, 'a destra: sessioni con quel fattore')));
  return wrap;
}

export { fmtDayLong };
