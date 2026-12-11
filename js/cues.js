// Segnali della sessione guidata. Su iPhone navigator.vibrate non esiste: i cambi di fase devono arrivare anche col suono.
// Modi (impostazione `cues`): suoni (toni sintetizzati, predefinito), voce (sintesi vocale del sistema),
// personale (file audio dell'utente, cifrati su questo dispositivo), off. Niente rete: la CSP resta chiusa.
import * as V from './vault.js';

export const CUE_MODES = [['suoni', 'Suoni'], ['voce', 'Voce'], ['personale', 'Voce personale'], ['off', 'Muto']];

// Eventi della sessione e cosa dice la voce del sistema. Frasi da allenatore, brevi.
export const EVENTS = [
  { id: 'prep', label: 'Preparazione', say: 'Mettiti comodo. Tre respiri lenti, poi parti.' },
  { id: 'riscaldamento', label: 'Riscaldamento', say: 'Riscaldamento. Ritmo lento, non puntare subito al pene.' },
  { id: 'crescita', label: 'Prima salita', say: 'Sali piano. Segna il livello quando cambia.' },
  { id: 'sali', label: 'Quasi alla soglia', say: 'Ci sei quasi. Rallenta.' },
  { id: 'fermati', label: 'Stop', say: 'Fermati. Togli la mano.' },
  { id: 'pausa', label: 'Pausa', say: 'Espira lungo e rilassa il pavimento pelvico.' },
  { id: 'riparti', label: 'Ripartenza', say: 'Riparti, piano.' },
  { id: 'finale', label: 'Finale', say: 'Adesso non ti fermare. Vai fino in fondo.' },
  { id: 'fine', label: 'Dopo l\'orgasmo', say: 'Fatto. Respira e goditi gli ultimi secondi.' },
];
const EVENT_IDS = new Set(EVENTS.map(e => e.id));

// ---------- Toni ----------
// Ogni segnale ha un profilo riconoscibile a occhi chiusi: lo stop scende ed è più forte, la ripartenza sale.
const TONES = {
  prep: [[523, 0.12]],
  riscaldamento: [[440, 0.15], [523, 0.15]],
  crescita: [[523, 0.12], [659, 0.18]],
  sali: [[784, 0.08], [784, 0.08]],
  fermati: [[880, 0.16, 0.32], [587, 0.16, 0.32], [880, 0.16, 0.32], [587, 0.22, 0.32]],
  pausa: [],
  riparti: [[523, 0.1], [659, 0.1], [784, 0.16]],
  finale: [[659, 0.12], [784, 0.12], [988, 0.12], [1319, 0.3]],
  fine: [[784, 0.2], [523, 0.35]],
};

let ac = null;
// Va chiamata dentro un gesto dell'utente (il tocco su "Inizia"), altrimenti iOS tiene l'audio bloccato.
export function unlockAudio() {
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  } catch { ac = null; }
  try { speechSynthesis?.getVoices(); } catch { }
}

// Il metronomo usa lo stesso contesto audio, già sbloccato dal tocco su "Inizia".
export const audioCtx = () => ac;

function playTones(seq) {
  if (!ac || !seq?.length) return;
  let t = ac.currentTime + 0.02;
  for (const [freq, dur, vol = 0.2] of seq) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
    t += dur + 0.05;
  }
}

// ---------- Voce del sistema ----------
function speak(text) {
  try {
    const s = window.speechSynthesis;
    if (!s) return false;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT'; u.rate = 1.02;
    const v = s.getVoices().find(x => x.lang?.toLowerCase().startsWith('it'));
    if (v) u.voice = v;
    s.speak(u);
    return true;
  } catch { return false; }
}

// ---------- Voce personale ----------
// File chiamati <evento>-<n>.<ext>, es. fermati-2.m4a. Indice nei dati locali cifrati: { id, event, name, type, size }.
export const AUDIO_MAX_BYTES = 8 * 1024 * 1024;
export const AUDIO_TYPES = /^audio\/(mpeg|mp4|x-m4a|aac|wav|x-wav|ogg|webm)$/;
export function eventFromName(name) {
  const m = /^([a-z]+)(?:[-_ ]\d+)?\.[a-z0-9]+$/i.exec(String(name).trim());
  const ev = m?.[1].toLowerCase();
  return EVENT_IDS.has(ev) ? ev : null;
}
export const listVoice = async () => (await V.getLocal()).voice || [];

export async function importVoiceFiles(files) {
  const local = await V.getLocal();
  const voice = local.voice || [];
  const done = [], skipped = [];
  for (const f of files) {
    const event = eventFromName(f.name);
    if (!event) { skipped.push(`${f.name}: nome non valido`); continue; }
    if (f.size > AUDIO_MAX_BYTES) { skipped.push(`${f.name}: più di 8 MB`); continue; }
    // Alcuni sistemi dichiarano i WAV come audio/vnd.wave o non dichiarano nulla: in quel caso decide l'estensione.
    const type = AUDIO_TYPES.test(f.type) ? f.type : guessType(f.name);
    if (!AUDIO_TYPES.test(type)) { skipped.push(`${f.name}: formato non supportato`); continue; }
    const id = `${event}-${crypto.randomUUID()}`;
    await V.writeAudio(id, await f.arrayBuffer());
    const item = { id, event, name: f.name.slice(0, 80), type, size: f.size };
    voice.push(item);
    await V.put('media', { ...item, kind: 'audio' }); // così arriva anche sugli altri dispositivi
    done.push(f.name);
  }
  await V.setLocal({ ...(await V.getLocal()), voice });
  return { done, skipped };
}
function guessType(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  return { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm' }[ext] || '';
}
export async function removeVoiceFile(id) {
  const local = await V.getLocal();
  await V.deleteAudio(id);
  await V.setLocal({ ...local, voice: (local.voice || []).filter(v => v.id !== id) });
  await V.remove('media', id);
}

// Un player per sessione: decifra i file all'inizio, li tiene come blob in memoria e li libera alla fine.
export async function createPlayer(mode) {
  const urls = {};
  let current = null;
  if (mode === 'personale') {
    for (const v of await listVoice()) {
      try {
        const buf = await V.readAudio(v.id);
        (urls[v.event] ??= []).push(URL.createObjectURL(new Blob([buf], { type: v.type })));
      } catch { }
    }
  }
  const stopCurrent = () => { try { current?.pause(); } catch { } current = null; };
  return {
    mode,
    hasPersonal: Object.keys(urls).length > 0,
    // Riproduce l'evento. Restituisce come l'ha fatto, così i test possono controllarlo.
    play(event) {
      if (mode === 'off') return 'off';
      if (mode === 'personale' && urls[event]?.length) {
        stopCurrent();
        const list = urls[event];
        current = new Audio(list[Math.floor(Math.random() * list.length)]);
        current.play().catch(() => playTones(TONES[event]));
        return 'personale';
      }
      if (mode === 'voce') {
        const e = EVENTS.find(x => x.id === event);
        if (e && speak(e.say)) return 'voce';
      }
      // Voce personale senza un file per questo evento, o voce non disponibile: tono.
      playTones(TONES[event]);
      return 'suoni';
    },
    // Fine sessione: lascia finire la clip in corso (le clip di chiusura durano 15–20 s), poi libera tutto.
    release() {
      let done = false;
      const end = () => { if (!done) { done = true; this.destroy(); } };
      if (current && !current.paused && !current.ended) { current.addEventListener('ended', end, { once: true }); setTimeout(end, 90000); }
      else setTimeout(end, 10000);
    },
    destroy() {
      stopCurrent();
      try { window.speechSynthesis?.cancel(); } catch { }
      Object.values(urls).flat().forEach(u => URL.revokeObjectURL(u));
    },
  };
}
