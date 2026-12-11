// Vibrazione. Android (e i browser che la supportano) usano navigator.vibrate con schemi diversi per evento.
// Safari su iPhone non ha navigator.vibrate: da iOS 18 un interruttore <input switch> dà un "tic" aptico quando
// cambia stato. iOS lo concede solo DENTRO il gesto dell'utente (lo stesso tocco, senza attese né setTimeout):
// per questo il primo tic parte subito, e attachTapHaptics() fa un tic a ogni tocco su pulsanti e scelte.
// Gli eventi che arrivano da un timer (fine pausa, fasi del Kegel) su iPhone non possono vibrare.
let enabled = true;
export const setHaptics = on => { enabled = on !== false; };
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
// Come la libreria ios-haptics: un interruttore nuovo, nascosto, cliccato e tolto subito.
function iosTick() {
  const now = performance.now();
  if (now - lastTick < 50) return; // un solo tic per tocco, anche se più parti dell'app lo chiedono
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
  const p = PATTERNS[kind] || PATTERNS.tap;
  try {
    if (canVibrate()) { navigator.vibrate(p); return; }
    iosTick(); // subito, dentro il gesto
  } catch { }
}

// iPhone: un tic a ogni tocco su pulsanti, interruttori e cursori. Ascolto in cattura, così parte nello stesso gesto.
export function attachTapHaptics() {
  if (canVibrate()) return; // su Android ci pensano gli schemi dei singoli eventi
  document.addEventListener('click', e => {
    const t = e.target;
    if (!enabled || !(t instanceof Element) || t.closest('head')) return;
    if (t.closest('button:not([disabled]), [role="slider"], input[type="checkbox"], a[href]')) iosTick();
  }, true);
}
