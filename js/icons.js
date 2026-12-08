import { s } from './util.js';
const P = {
  oggi: 'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  diario: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6',
  guida: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2',
  stat: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  altro: 'M5 12h.01M12 12h.01M19 12h.01',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4',
  sync: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v3h3M4 13a8 8 0 0 0 14.6 4.5M20 20v-3h-3',
  plus: 'M12 5v14M5 12h14',
};
export function icon(name) {
  return s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    s('path', { d: P[name] }));
}
export function mark() {
  // Marchio neutro: due cerchi che si sovrappongono.
  return s('svg', { viewBox: '0 0 84 84', class: 'mark', 'aria-hidden': 'true' },
    s('circle', { cx: 32, cy: 42, r: 22, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 5 }),
    s('circle', { cx: 52, cy: 42, r: 22, fill: 'var(--accent)', 'fill-opacity': .35 }));
}
