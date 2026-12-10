// Fine sessione: "Com'è stato?". Due cursori verticali da trascinare col pollice (orgasmo e piacere),
// l'interruttore per chi è venuto prima, poi Salva. Il modulo completo resta a un tocco ("Più dettagli").
import { h, uid, toast, confirmSheet } from './util.js';
import { quickDefaults } from './algo.js';
import { openSessionForm } from './v-log.js';

function fader(label, value, cls = '') {
  const num = h('b', null, value);
  const fill = h('i', { class: 'fill' });
  const el = h('div', { class: `fader ${cls}`, role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '1', 'aria-valuemax': '10', 'aria-valuenow': String(value) },
    h('span', null, label), num, fill);
  const set = v => {
    v = Math.max(1, Math.min(10, Math.round(v)));
    if (v === value && el.style.getPropertyValue('--v')) return;
    value = v; num.textContent = v; el.style.setProperty('--v', v); el.setAttribute('aria-valuenow', String(v));
  };
  set(value); el.style.setProperty('--v', value);
  // Trascinando: la posizione del dito decide il valore (in basso 1, in alto 10).
  const fromY = e => { const r = el.getBoundingClientRect(); set(1 + 9 * (1 - (e.clientY - r.top) / r.height)); };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); fromY(e); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) fromY(e); });
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); set(value + 1); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); set(value - 1); }
  });
  el.get = () => value;
  el.set = set;
  return el;
}

// prefill: i dati della sessione guidata (protocollo, durata, stop, soglia, ecc.).
export function afterglow(App, prefill) {
  const d = quickDefaults(App.ctx().sessions);
  App.busy = true;
  const orgasm = fader('Orgasmo', d.intensity || 7);
  const pleasure = fader('Piacere', d.satisfaction || 7, 'candle');
  let came = true, accident = !!prefill.accident;
  const cameBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => {
    came = !came; cameBtn.setAttribute('aria-pressed', String(!came)); orgasm.classList.toggle('off', !came);
  } }, 'Non sono venuto');
  const accBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(accident), onclick: () => {
    accident = !accident; accBtn.setAttribute('aria-pressed', String(accident));
  } }, 'Sono venuto prima di volerlo');

  const record = () => ({
    id: uid(), kind: 'solo', date: prefill.date || new Date().toISOString(), durationMin: prefill.durationMin || 15, pace: 'normale',
    orgasm: came, intensity: came ? orgasm.get() : null, satisfaction: pleasure.get(), edgeCycles: prefill.edgeCycles || 0,
    stimuli: prefill.stimuli || [], notes: '', protocolId: prefill.protocolId || null, techniqueId: prefill.techniqueId || null,
    peakLevel: prefill.peakLevel, climbSec: prefill.climbSec ?? null, accident: came && accident,
    toyIds: prefill.toyIds || [], libraryIds: prefill.libraryIds || [], fantasyIds: [], quick: false,
  });
  const close = () => { App.busy = false; el.remove(); };
  const save = async () => {
    const rec = record();
    await App.V.put('sessions', rec);
    for (const id of rec.libraryIds) {
      const it = App.V.getRec('library', id);
      if (it) await App.V.put('library', { ...it, usi: (it.usi || 0) + 1, ultimoUso: rec.date });
    }
    close(); App.refresh();
    toast(rec.accident ? 'Salvata. Capita: se succede spesso ti fermo un livello prima.' : 'Salvata. L\'algoritmo ha imparato qualcosa su di te.', '', { label: 'Dettagli', fn: () => openSessionForm(App, App.V.getRec('sessions', rec.id)) });
  };
  const more = () => {
    const r = record();
    close();
    // Il modulo completo parte dai valori scelti qui (stesso id: è un nuovo record finché non salvi).
    openSessionForm(App, null, { ...prefill, intensity: r.intensity ?? 7, satisfaction: r.satisfaction, orgasm: r.orgasm, accident: r.accident });
  };
  const skip = async () => {
    if (await confirmSheet('Non salvare la sessione?', 'L\'algoritmo non saprà com\'è andata. Puoi sempre registrarla dopo dal Diario.', 'Non salvare', { danger: true })) close();
  };

  const el = h('div', { class: 'over glow', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Com\'è stato?' },
    h('div', { class: 'aura', 'aria-hidden': 'true' }, h('i', { class: 'a1' }), h('i', { class: 'a2' }), h('i', { class: 'a3' })),
    h('div', { class: 'stack', style: 'gap:6px' },
      h('h2', null, 'Com\'è stato?'),
      h('p', { class: 'sub' }, `${prefill.durationMin || 15} min${prefill.edgeCycles ? `, ${prefill.edgeCycles} stop` : ''}. Trascina in su o in giù.`)),
    h('div', { class: 'faders' }, orgasm, pleasure),
    h('div', { class: 'actions' },
      h('div', { class: 'chips' }, cameBtn, prefill.protocolId ? accBtn : null),
      h('button', { class: 'btn primary block', onclick: save }, 'Salva'),
      h('div', { class: 'row between' },
        h('button', { class: 'link', onclick: skip }, 'Non salvare'),
        h('button', { class: 'link', onclick: more }, 'Più dettagli'))));
  document.body.append(el);
  setTimeout(() => orgasm.focus(), 60);
}
