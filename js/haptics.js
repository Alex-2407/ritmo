// Vibrazione.
// - Android (e i browser con navigator.vibrate): schemi diversi per evento.
// - iPhone: Safari non ha navigator.vibrate. L'unico modo è l'interruttore nativo <input type="checkbox" switch>,
//   che dà un "tic" quando cambia stato. Fino a iOS 26.4 bastava cliccarlo da codice (iosTick); da iOS 26.5 Apple
//   lo concede solo a un tocco vero del dito sull'interruttore. Per questo dentro ogni pulsante metto un
//   interruttore invisibile che lo copre tutto: il dito tocca quello (tic), e il clic risale al pulsante come sempre.
// Su iPhone quindi vibra ogni tocco; non può vibrare ciò che arriva da un timer (fine pausa, fasi del Kegel).
let enabled = true;
export const setHaptics = on => { enabled = on !== false; document.documentElement.classList.toggle('no-haptics', !enabled); };
export const canVibrate = () => typeof navigator.vibrate === 'function';

const PATTERNS = {
  tap: [12],                      // tocco su un livello, una scelta
  save: [18, 60, 18],             // salvataggio riuscito
  phase: [40],                    // cambio di fase
  near: [30, 80, 30],             // quasi alla soglia
  stop: [180, 90, 180, 90, 180],  // fermati
  done: [30, 60, 30, 60, 90],     // fine sessione, trofeo
  error: [90, 60, 90],
};

let lastTick = 0;
// iOS fino a 26.4: interruttore nuovo, nascosto, cliccato da codice e tolto subito (come la libreria ios-haptics).
function iosTick() {
  const now = performance.now();
  if (now - lastTick < 50) return; // un solo tic per tocco
  lastTick = now;
  try {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
    label.append(input);
    document.head.append(label);
    label.click();
    label.remove();
  } catch { }
}

export function haptic(kind = 'tap') {
  if (!enabled) return;
  try {
    if (canVibrate()) { navigator.vibrate(PATTERNS[kind] || PATTERNS.tap); return; }
    iosTick();
  } catch { }
}

// iOS 26.5+: l'interruttore invisibile dentro il pulsante. aria-hidden e fuori dal Tab: tastiera e lettori di
// schermo vedono solo il pulsante.
function arm(btn) {
  if (btn.querySelector(':scope > .hx')) return;
  const sw = document.createElement('input');
  sw.type = 'checkbox'; sw.setAttribute('switch', ''); sw.className = 'hx';
  sw.tabIndex = -1; sw.setAttribute('aria-hidden', 'true');
  sw.addEventListener('mousedown', e => e.preventDefault()); // il fuoco resta sul pulsante
  // Il clic "attiva" l'interruttore, non il pulsante: se il pulsante invia un modulo, lo invio io.
  sw.addEventListener('click', () => {
    if (btn.type === 'submit' && btn.form && !btn.disabled) btn.form.requestSubmit(btn);
  });
  if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
  btn.append(sw);
}
const TARGETS = 'button'; // i cursori a trascinamento no: lì il dito scorre, non tocca
function armAll(root) {
  if (!(root instanceof Element)) return;
  if (root.matches(TARGETS)) arm(root);
  root.querySelectorAll(TARGETS).forEach(arm);
}

export function attachTapHaptics() {
  if (canVibrate()) return; // Android: ci pensano gli schemi dei singoli eventi
  // iPhone con iOS fino a 26.4: tic da codice a ogni tocco (sui pulsanti senza interruttore, es. appena creati).
  document.addEventListener('click', e => {
    const t = e.target;
    if (!enabled || !(t instanceof Element) || t.closest('head') || t.classList.contains('hx')) return;
    if (t.closest('button:not([disabled]), [role="slider"], input[type="checkbox"], a[href]')) iosTick();
  }, true);
  // iPhone con iOS 26.5 e successivi: interruttori invisibili dentro i pulsanti, anche quelli disegnati dopo.
  if (!matchMedia('(pointer: coarse)').matches && !window.__forceHx) return;
  const start = () => {
    armAll(document.body);
    // Anche quando un pulsante cambia testo (textContent toglie i figli): lo riarmo.
    new MutationObserver(ms => ms.forEach(m => {
      m.addedNodes.forEach(armAll);
      const host = m.target instanceof Element ? m.target.closest(TARGETS) : null;
      if (host) arm(host);
    })).observe(document.body, { childList: true, subtree: true });
  };
  document.body ? start() : addEventListener('DOMContentLoaded', start, { once: true });
}
