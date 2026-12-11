// Vibrazione. Android (e i browser che la supportano) usano navigator.vibrate con schemi diversi per evento.
// Safari su iPhone non ha navigator.vibrate: da iOS 18 un interruttore <input switch> dà un piccolo "tic"
// quando cambia stato. Lo uso nascosto, ripetuto per gli eventi importanti. Su iOS il tic è sicuro solo
// in risposta a un tocco; quelli che partono da un timer (fine pausa, cambio di fase nel Kegel) possono mancare.
let enabled = true;
export const setHaptics = on => { enabled = on !== false; };

const PATTERNS = {
  tap: [12],                  // tocco su un livello, una scelta
  save: [18, 60, 18],         // salvataggio riuscito
  phase: [40],                // cambio di fase
  near: [30, 80, 30],         // quasi alla soglia
  stop: [180, 90, 180, 90, 180], // fermati
  done: [30, 60, 30, 60, 90], // fine sessione, trofeo
  error: [90, 60, 90],
};

let sw = null;
function iosTick() {
  if (!sw) {
    const input = document.createElement('input');
    input.type = 'checkbox'; input.setAttribute('switch', '');
    sw = document.createElement('label');
    sw.setAttribute('aria-hidden', 'true');
    sw.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    sw.append(input);
    document.body.append(sw);
  }
  sw.click();
}

export function haptic(kind = 'tap') {
  if (!enabled) return;
  const p = PATTERNS[kind] || PATTERNS.tap;
  try {
    if (navigator.vibrate) { navigator.vibrate(p); return; }
    // iOS: un tic per ogni impulso dello schema, distanziati come lo schema.
    let t = 0;
    for (let k = 0; k < p.length; k += 2) { setTimeout(iosTick, t); t += (p[k] || 0) + (p[k + 1] || 0) + 40; }
  } catch { }
}
