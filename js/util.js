// Piccole utilità DOM e formattazione. Tutto il testo utente passa da text node: niente innerHTML con dati.
import { haptic } from './haptics.js';

// Versione mostrata in Impostazioni: serve a capire se un dispositivo ha già preso l'ultimo aggiornamento.
export const APP_VERSION = '5.6';

export function h(tag, attrs, ...children) {
  const el = tag === 'svg' || attrs?.svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false || k === 'svg') continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' && 'value' in el) el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

export function s(tag, attrs, ...children) {
  return h(tag, { ...(attrs || {}), svg: true }, ...children);
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(b, x => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
};

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const round1 = x => Math.round(x * 10) / 10;
// Numeri all'italiana: virgola decimale.
export const fmtNum = x => (typeof x === 'number' ? String(x).replace('.', ',') : x);

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

export function dayKey(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function parseDay(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
export function fmtDay(d) { const x = new Date(d); return `${GIORNI[x.getDay()]} ${x.getDate()} ${MESI[x.getMonth()]}`; }
export function fmtDayLong(d) { const x = new Date(d); return `${x.getDate()} ${MESI[x.getMonth()]} ${x.getFullYear()}`; }
export function fmtTime(d) { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; }
export function fmtMonth(d) { const x = new Date(d); return `${MESI[x.getMonth()]} ${String(x.getFullYear()).slice(2)}`; }
export function daysBetween(a, b) { return Math.round((parseDay(dayKey(b)) - parseDay(dayKey(a))) / 864e5); }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function startOfWeek(d) { const x = parseDay(dayKey(d)); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd); }
export function localInputValue(d = new Date()) {
  const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
}

// action: { label, fn } facoltativa: il toast diventa toccabile e resta più a lungo.
export function toast(msg, kind = '', action = null) {
  const host = document.getElementById('toasts');
  // Vibrazione: conferma breve per i salvataggi, più lunga per errori e trofei.
  if (kind === 'error') haptic('error');
  else if (kind === 'trophy') haptic('done');
  else if (/salvat|registrat|aggiornat|aggiunt|annullat/i.test(msg)) haptic('save');
  // Trofei: una sola notifica che si aggiorna, invece di una pila.
  if (kind === 'trophy') return trophyToast(host, msg);
  // action: un'azione { label, fn } o un elenco (es. Annulla e Completa).
  const actions = [action].flat().filter(Boolean);
  const t = h('div', { class: `toast ${kind} ${actions.length ? 'has-action' : ''}`, role: 'status' }, msg,
    ...actions.map(a => h('button', { class: 'toast-action', onclick: () => { t.remove(); a.fn(); } }, a.label)));
  host.append(t);
  while (host.children.length > 3) host.firstChild.remove();
  const ms = actions.length ? 7000 : 2600;
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

const trophyNames = [];
let trophyEl = null, trophyTimer = 0;
function trophyToast(host, name) {
  trophyNames.push(name);
  const n = trophyNames.length;
  const text = n === 1 ? `Trofeo sbloccato: ${name}` : n <= 3 ? `${n} trofei sbloccati: ${trophyNames.join(', ')}` : `${n} trofei sbloccati: ${trophyNames.slice(-2).join(', ')} e altri ${n - 2}`;
  if (trophyEl?.isConnected) { trophyEl.textContent = text; trophyEl.classList.remove('bump'); void trophyEl.offsetWidth; trophyEl.classList.add('bump'); }
  else { trophyEl = h('div', { class: 'toast t-trophy', role: 'status' }, text); host.append(trophyEl); }
  clearTimeout(trophyTimer);
  trophyTimer = setTimeout(() => {
    const el = trophyEl; trophyNames.length = 0; trophyEl = null;
    el?.classList.add('out'); setTimeout(() => el?.remove(), 500);
  }, 3600);
}

// Pannello modale dal basso. Restituisce una funzione per chiuderlo.
export function sheet(title, body, { onClose, wide } = {}) {
  const prev = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    document.removeEventListener('keydown', onKey);
    // Uscita animata; con movimento ridotto l'animazione dura ~0 e il pannello sparisce subito.
    wrap.classList.add('out');
    const gone = () => wrap.remove();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) gone(); else setTimeout(gone, 200);
    onClose?.(); prev?.focus?.();
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const panel = h('div', { class: `sheet ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' },
      h('h2', null, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Chiudi', onclick: close }, '×')),
    body);
  const wrap = h('div', { class: 'sheet-wrap', onclick: e => { if (e.target === wrap) close(); } }, panel);
  document.body.append(wrap);
  document.addEventListener('keydown', onKey);
  // Al blocco dell'archivio il pannello sparisce: libero comunque quello che teneva (es. immagini decifrate).
  wrap.addEventListener('ritmo:lock', () => { document.removeEventListener('keydown', onKey); onClose?.(); }, { once: true });
  // Primo campo a fuoco, ma solo se intanto non hai già scelto tu dove scrivere.
  setTimeout(() => { if (!panel.contains(document.activeElement)) panel.querySelector('input,select,textarea,button:not(.icon-btn)')?.focus(); }, 30);
  return close;
}

export function confirmSheet(title, text, actionLabel, { danger } = {}) {
  return new Promise(res => {
    let done = false;
    const close = sheet(title, h('div', { class: 'stack' },
      h('p', null, text),
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', onclick: () => { done = true; close(); res(false); } }, 'Annulla'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => { done = true; close(); res(true); } }, actionLabel))),
      { onClose: () => { if (!done) res(false); } });
  });
}

// Selettore 1–10 a pulsanti, più veloce di uno slider col pollice.
export function scale(name, value, { min = 1, max = 10, onChange } = {}) {
  const wrap = h('div', { class: 'scale', role: 'radiogroup' });
  const set = v => {
    value = v;
    wrap.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.v) === v)));
    onChange?.(v);
  };
  for (let i = min; i <= max; i++) {
    wrap.append(h('button', { type: 'button', role: 'radio', 'data-v': i, 'aria-checked': String(i === value), 'aria-label': `${name} ${i}`, onclick: () => set(i) }, i));
  }
  wrap.get = () => value;
  return wrap;
}

export function chips(options, selected = [], { multi = true, onChange } = {}) {
  const sel = new Set(selected);
  const wrap = h('div', { class: 'chips' });
  // I pulsanti restano gli stessi, cambia solo lo stato: il tocco non finisce su un elemento appena tolto.
  const btns = options.map(o => h('button', {
    type: 'button', class: 'chip', onclick: () => {
      const on = sel.has(o);
      if (multi) { on ? sel.delete(o) : sel.add(o); } else { sel.clear(); if (!on) sel.add(o); }
      render(); onChange?.([...sel]);
    }
  }, o));
  const render = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(sel.has(options[i]))));
  wrap.append(...btns);
  render();
  wrap.get = () => [...sel];
  return wrap;
}

// Accetta solo URL assoluti http: o https:. Restituisce l'URL normalizzato oppure null.
// Mai javascript:, data:, blob:, file: o URL relativi. Va richiamata anche quando si disegna il link,
// perché i dati possono arrivare da sync o backup e non solo dal form.
export function safeUrl(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 2048 || /[\u0000-\u001f\u007f]/.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (!u.hostname || u.username || u.password) return null;
  return u.href;
}

// Campo tag: chip rimovibili + input con suggerimenti dai tag già usati. .get() restituisce l'elenco.
export function tagInput(existing, selected = [], { placeholder = 'Aggiungi un tag' } = {}) {
  const tags = [...new Set(selected.map(normTag).filter(Boolean))];
  const pool = [...new Set(existing.map(normTag).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
  const chosen = h('div', { class: 'chips' });
  const sugg = h('div', { class: 'chips sugg' });
  const input = h('input', { type: 'text', placeholder, autocapitalize: 'off', autocomplete: 'off', 'aria-label': placeholder, enterkeyhint: 'done' });
  const add = t => { t = normTag(t); if (t && !tags.includes(t)) tags.push(t); input.value = ''; draw(); };
  const draw = () => {
    clear(chosen); clear(sugg);
    for (const t of tags) chosen.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', 'aria-label': `Rimuovi ${t}`, onclick: () => { tags.splice(tags.indexOf(t), 1); draw(); } }, t, ' ×'));
    const q = normTag(input.value);
    const list = pool.filter(t => !tags.includes(t) && (!q || t.includes(q))).slice(0, 8);
    for (const t of list) sugg.append(h('button', { type: 'button', class: 'chip', onclick: () => { add(t); input.focus(); } }, '+ ', t));
    if (q && !pool.includes(q) && !tags.includes(q)) sugg.append(h('button', { type: 'button', class: 'chip', onclick: () => { add(q); input.focus(); } }, `+ nuovo: ${q}`));
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (input.value.trim()) add(input.value); }
    else if (e.key === 'Backspace' && !input.value && tags.length) { tags.pop(); draw(); }
  });
  const wrap = h('div', { class: 'stack tag-input', style: 'gap:8px' }, chosen, input, sugg);
  wrap.get = () => { if (input.value.trim()) add(input.value); return [...tags]; };
  draw();
  return wrap;
}
export const normTag = t => String(t || '').trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, 40);

// Interruttore sì/no con etichetta. Restituisce la label; .get() legge lo stato.
export function toggle(label, checked, hint) {
  // switch: su iPhone l'interruttore nativo dà anche il tic aptico al tocco.
  const input = h('input', { type: 'checkbox', role: 'switch', switch: true, checked });
  const el = h('label', { class: 'switch' }, h('span', { class: 'stack', style: 'gap:2px' }, h('span', null, label), hint ? h('span', { class: 'hint' }, hint) : null), input);
  el.get = () => input.checked;
  return el;
}

// Esegue un cambio di schermata con View Transitions dove disponibili.
export function transition(fn) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return fn();
  document.startViewTransition(fn);
}

// <label> solo attorno a un campo vero (input, select, textarea). Attorno a un gruppo di pulsanti no: su iOS il tocco
// su un'opzione veniva girato dalla label al primo pulsante, e la scelta tornava indietro.
let fieldSeq = 0;
export function field(label, control, hint) {
  const native = control?.matches?.('input,select,textarea');
  const cap = h('span', { class: 'field-label', id: `fl-${++fieldSeq}` }, label);
  if (!native && control?.setAttribute) control.setAttribute('aria-labelledby', cap.id);
  return h(native ? 'label' : 'div', { class: 'field' }, cap, control, hint ? h('span', { class: 'hint' }, hint) : null);
}

// Schermo a tutto campo (sessione, Kegel, diario a gesti, storie): il resto dell'app diventa inerte,
// il fuoco entra nello schermo e torna dov'era alla chiusura, Escape chiude (se non c'è un pannello sopra).
// onLock: chiamata se l'archivio si blocca mentre lo schermo è aperto. Restituisce la funzione da chiamare alla chiusura.
export function modal(el, { onEscape, onLock, focus } = {}) {
  const prev = document.activeElement;
  const app = document.getElementById('app');
  if (app) app.inert = true;
  const onKey = e => {
    if (e.key !== 'Escape' || document.querySelector('.sheet-wrap:not(.out)')) return;
    e.preventDefault(); onEscape?.();
  };
  document.addEventListener('keydown', onKey);
  if (onLock) el.addEventListener('ritmo:lock', onLock, { once: true });
  setTimeout(() => { if (el.isConnected) (focus || el.querySelector('button,[tabindex="0"]'))?.focus?.(); }, 60);
  return () => {
    document.removeEventListener('keydown', onKey);
    if (app && !document.querySelector('.run, .over')) app.inert = false;
    if (prev?.isConnected && !document.querySelector('.run, .over')) prev.focus?.();
  };
}

// Schermo acceso durante sessione e Kegel. Se il sistema lo spegne (app in background) lo richiedo al ritorno;
// se intanto la sessione è finita, lo rilascio subito.
export function stayAwake() {
  let lock = null, on = true;
  const get = async () => {
    try { const l = await navigator.wakeLock?.request('screen'); if (on) lock = l; else l?.release?.(); } catch { }
  };
  const onVis = () => { if (on && document.visibilityState === 'visible') get(); };
  get();
  document.addEventListener('visibilitychange', onVis);
  return () => { on = false; document.removeEventListener('visibilitychange', onVis); lock?.release?.(); lock = null; };
}
