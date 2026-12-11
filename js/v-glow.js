// Fine sessione: "Com'è stato?". Due cursori verticali da trascinare col pollice (orgasmo e piacere),
// l'interruttore per chi è venuto prima, poi Salva. Il modulo completo resta a un tocco ("Più dettagli").
// La sessione viene salvata subito come "da completare": se il telefono si blocca intanto, non si perde.
import { h, uid, toast, confirmSheet, modal } from './util.js';
import { quickDefaults } from './algo.js';
import { openSessionForm } from './v-log.js';

function fader(label, value, cls = '') {
  const num = h('b', null, value);
  const fill = h('i', { class: 'fill' });
  const el = h('div', {
    class: `fader ${cls}`, role: 'slider', tabindex: '0', 'aria-label': label, 'aria-orientation': 'vertical',
    'aria-valuemin': '1', 'aria-valuemax': '10',
  }, h('span', null, label), num, fill);
  let disabled = false;
  const set = v => {
    if (disabled) return;
    value = Math.max(1, Math.min(10, Math.round(v)));
    num.textContent = value; el.style.setProperty('--v', value);
    el.setAttribute('aria-valuenow', String(value)); el.setAttribute('aria-valuetext', `${value} su 10`);
  };
  set(value);
  // Trascinando: la posizione del dito decide il valore (in basso 1, in alto 10).
  const fromY = e => { const r = el.getBoundingClientRect(); set(1 + 9 * (1 - (e.clientY - r.top) / r.height)); };
  el.addEventListener('pointerdown', e => { if (disabled) return; el.setPointerCapture(e.pointerId); fromY(e); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) fromY(e); });
  el.addEventListener('keydown', e => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 2, PageDown: -2 }[e.key];
    if (step) { e.preventDefault(); set(value + step); }
    else if (e.key === 'Home') { e.preventDefault(); set(1); }
    else if (e.key === 'End') { e.preventDefault(); set(10); }
  });
  el.get = () => value;
  el.disable = off => {
    disabled = off; el.classList.toggle('off', off);
    el.setAttribute('aria-disabled', String(off)); el.tabIndex = off ? -1 : 0;
  };
  return el;
}

// prefill: i dati della sessione guidata (protocollo, durata, stop, soglia, ecc.).
export function afterglow(App, prefill) {
  const d = quickDefaults(App.ctx().sessions);
  const orgasm = fader('Orgasmo', d.intensity || 7);
  const pleasure = fader('Piacere', d.satisfaction || 7, 'candle');
  let came = true, accident = !!prefill.accident;
  const cameBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => {
    came = !came; cameBtn.setAttribute('aria-pressed', String(!came)); orgasm.disable(!came);
  } }, 'Non sono venuto');
  const accBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(accident), onclick: () => {
    accident = !accident; accBtn.setAttribute('aria-pressed', String(accident));
  } }, 'Sono venuto prima di volerlo');

  const id = uid();
  const record = quick => ({
    id, kind: 'solo', date: prefill.date || new Date().toISOString(), durationMin: prefill.durationMin || 15, pace: 'normale',
    orgasm: came, intensity: came ? orgasm.get() : null, satisfaction: pleasure.get(), edgeCycles: prefill.edgeCycles || 0,
    stimuli: prefill.stimuli || [], notes: '', protocolId: prefill.protocolId || null, techniqueId: prefill.techniqueId || null,
    peakLevel: prefill.peakLevel, climbSec: prefill.climbSec ?? null, accident: came && accident,
    toyIds: prefill.toyIds || [], libraryIds: prefill.libraryIds || [], fantasyIds: [], quick,
  });
  // Bozza subito su disco con i valori tipici: resta "da completare" finché non tocchi Salva.
  const draft = App.V.put('sessions', record(true)).catch(() => null);
  let release = () => { };
  const close = () => { el.remove(); release(); };
  const save = async () => {
    const rec = record(false);
    try {
      await draft;
      await App.V.put('sessions', rec);
      for (const lid of rec.libraryIds) {
        const it = App.V.getRec('library', lid);
        if (it) await App.V.put('library', { ...it, usi: (it.usi || 0) + 1, ultimoUso: rec.date });
      }
    } catch (e) { toast(`Non sono riuscito a salvare: ${e.message || 'riprova'}`, 'error'); return; }
    close(); App.refresh();
    toast(rec.accident ? 'Salvata. Capita: se succede spesso ti fermo un livello prima.' : 'Salvata. L\'algoritmo ha imparato qualcosa su di te.', '', { label: 'Dettagli', fn: () => openSessionForm(App, App.V.getRec('sessions', rec.id)) });
  };
  const more = async () => {
    await draft;
    const rec = await App.V.put('sessions', record(true));
    close(); App.refresh();
    openSessionForm(App, rec);
  };
  const skip = async () => {
    if (!(await confirmSheet('Non salvare la sessione?', 'L\'algoritmo non saprà com\'è andata. Puoi sempre registrarla dopo dal Diario.', 'Non salvare', { danger: true }))) return;
    await draft;
    await App.V.remove('sessions', id).catch(() => { });
    close(); App.refresh();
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
  // Se l'archivio si blocca qui, la bozza è già salvata: chiudo e basta.
  release = modal(el, { onEscape: skip, onLock: () => release(), focus: orgasm });
}
