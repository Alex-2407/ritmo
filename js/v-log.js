import { haptic } from './haptics.js';
import { h, clear, uid, sheet, scale, chips, field, toast, fmtDay, fmtTime, dayKey, localInputValue, confirmSheet } from './util.js';
import { kcal, protocolById, quickDefaults } from './algo.js';
import { TECHNIQUES, techById } from './techniques.js';

// "Giocattolo" non c'è più tra le scelte (ora ci sono i Toy veri), ma le voci v1 che lo contengono restano valide.
export const STIMULI = ['Mani', 'Lubrificante', 'Fantasia', 'Audio', 'Video', 'Doccia', 'Respirazione', 'Kegel durante'];
export const LEGACY_STIMULI = ['Giocattolo'];
const PROTECTION = ['nessuna', 'preservativo', 'altro'];

// Chip a scelta multipla su record con id: options [[id, etichetta]]. Con molte voci compare un filtro.
export function pickChips(options, selected = [], { empty, filterAt = 10 } = {}) {
  const sel = new Set(selected.filter(id => options.some(o => o[0] === id)));
  const box = h('div', { class: 'chips' });
  const q = h('input', { type: 'search', placeholder: 'Filtra', 'aria-label': 'Filtra', oninput: () => draw() });
  const draw = () => {
    clear(box);
    const f = q.value.trim().toLowerCase();
    for (const [id, label] of options) {
      if (f && !sel.has(id) && !label.toLowerCase().includes(f)) continue;
      const on = sel.has(id);
      box.append(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick: () => { on ? sel.delete(id) : sel.add(id); draw(); } }, label));
    }
  };
  draw();
  const wrap = options.length ? h('div', { class: 'stack', style: 'gap:8px' }, options.length > filterAt ? q : null, box) : h('p', { class: 'hint' }, empty || 'Niente da scegliere.');
  wrap.get = () => [...sel];
  return wrap;
}

function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'group' });
  // Stessi pulsanti, cambia solo aria-pressed (vedi field() in util.js per il problema su iOS).
  const btns = options.map(([v, label]) => h('button', { type: 'button', onclick: () => { value = v; draw(); haptic('tap'); onChange?.(v); } }, label));
  const draw = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === value)));
  wrap.append(...btns);
  draw();
  wrap.get = () => value;
  return wrap;
}
export { seg };

// Form di una voce del diario. prefill arriva dalla sessione guidata.
export function openSessionForm(App, existing, prefill = {}) {
  const V = App.V;
  const r = existing || { id: uid(), kind: 'solo', date: new Date().toISOString(), durationMin: 15, pace: 'normale', orgasm: true, intensity: 7, satisfaction: 7, edgeCycles: 0, stimuli: [], notes: '', ...prefill };
  const weight = V.settings().weightKg;

  const kcalOut = h('span', { class: 'hint' });
  const updKcal = () => {
    const k = kcal({ kind: kind.get(), pace: pace.get(), durationMin: Number(dur.value) }, weight);
    kcalOut.textContent = k != null ? `Circa ${k} kcal bruciate` : 'Imposta il peso in Altro → Impostazioni per stimare le calorie.';
  };
  const kind = seg([['solo', 'Da solo'], ['partner', 'Con partner']], r.kind, () => { partnerBox.hidden = kind.get() !== 'partner'; updKcal(); });
  const date = h('input', { type: 'datetime-local', value: localInputValue(r.date) });
  const dur = h('input', { type: 'number', min: 1, max: 600, inputmode: 'numeric', value: r.durationMin, oninput: updKcal });
  const pace = seg([['calma', 'Calma'], ['normale', 'Normale'], ['intensa', 'Intensa']], r.pace || 'normale', updKcal);
  const orgasm = seg([[true, 'Sì'], [false, 'No, mi sono fermato']], r.orgasm !== false, v => { intBox.hidden = !v; });
  const intensity = scale('Intensità', r.intensity);
  const satisfaction = scale('Soddisfazione', r.satisfaction);
  const cycles = h('input', { type: 'number', min: 0, max: 30, inputmode: 'numeric', value: r.edgeCycles || 0 });
  const stim = chips([...STIMULI, ...LEGACY_STIMULI.filter(x => r.stimuli?.includes(x))], r.stimuli || []);
  const toyOpts = V.list('toys').filter(t => t.attivo !== false || r.toyIds?.includes(t.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map(t => [t.id, t.nome]);
  const toys = pickChips(toyOpts, r.toyIds || [], { empty: 'Nessun toy nell\'inventario. Aggiungili in Altro → Toy.' });
  const libOpts = V.list('library').sort((a, b) => (b.preferito - a.preferito) || ((b.usi || 0) - (a.usi || 0))).map(x => [x.id, x.titolo]);
  const content = pickChips(libOpts, r.libraryIds || [], { empty: 'La libreria è vuota. Aggiungi i tuoi link in Altro → Libreria.' });
  const fantOpts = V.list('fantasies').sort((a, b) => (b.voto || 0) - (a.voto || 0)).map(f => [f.id, f.titolo]);
  const fantasy = pickChips(fantOpts, r.fantasyIds || [], { empty: 'Nessuna fantasia nel diario. Scrivile in Altro → Fantasie.' });
  const technique = h('select', null, h('option', { value: '' }, 'Nessuna in particolare'),
    TECHNIQUES.map(t => h('option', { value: t.id, selected: t.id === r.techniqueId }, t.nome)));
  const partner = h('input', { type: 'text', value: r.partner || '', placeholder: 'Nome o iniziale (facoltativo)' });
  const protection = seg(PROTECTION.map(p => [p, p[0].toUpperCase() + p.slice(1)]), r.protection || 'preservativo');
  const notes = h('textarea', { placeholder: 'Cosa ti ha fatto venire forte, cosa cambiare la prossima volta' }, r.notes || '');
  const partnerBox = h('div', { class: 'stack', hidden: r.kind !== 'partner' }, field('Con chi', partner), field('Protezione', protection));
  const recovery = seg([[null, '–'], ['breve', 'Meno di 1 ora'], ['medio', 'Qualche ora'], ['lungo', 'Un giorno o più']], r.recovery ?? null);
  const quantity = seg([[null, '–'], ['poca', 'Poca'], ['normale', 'Normale'], ['tanta', 'Tanta']], r.quantity ?? null);
  const intBox = h('div', { class: 'stack', hidden: r.orgasm === false }, field('Intensità dell\'orgasmo', intensity),
    field('Quantità di sperma', quantity, 'Facoltativo, a occhio.'),
    field('Tempo di recupero percepito', recovery, 'Facoltativo: dopo quanto torneresti ad avere voglia ed erezione piena.'));
  const erection = seg([[null, '–'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], r.erection ?? null);
  const accident = seg([[false, 'No'], [true, 'Sì']], !!r.accident);
  updKcal();

  const proto = r.protocolId ? protocolById(r.protocolId) : null;
  const body = h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      const d = new Date(date.value);
      const rec = {
        ...r, kind: kind.get(), date: isNaN(d) ? new Date().toISOString() : d.toISOString(), durationMin: Math.max(1, Number(dur.value) || 1),
        pace: pace.get(), orgasm: orgasm.get(), intensity: orgasm.get() ? intensity.get() : null, satisfaction: satisfaction.get(),
        edgeCycles: Number(cycles.value) || 0, stimuli: stim.get(), notes: notes.value.trim(), techniqueId: technique.value || null,
        partner: kind.get() === 'partner' ? partner.value.trim() : '', protection: kind.get() === 'partner' ? protection.get() : null,
        toyIds: toys.get(), libraryIds: content.get(), fantasyIds: fantasy.get(),
        quantity: orgasm.get() ? quantity.get() : null, recovery: orgasm.get() ? recovery.get() : null,
        erection: erection.get(), accident: proto ? accident.get() : false, quick: false,
      };
      await V.put('sessions', rec);
      // I contenuti collegati ora contano come usati (solo quelli aggiunti adesso, per non contare due volte).
      for (const id of rec.libraryIds.filter(id => !r.libraryIds?.includes(id))) {
        const it = V.getRec('library', id);
        if (it) await V.put('library', { ...it, usi: (it.usi || 0) + 1, ultimoUso: (it.ultimoUso || '') > rec.date ? it.ultimoUso : rec.date });
      }
      close(); toast(existing ? 'Sessione aggiornata' : 'Sessione salvata'); App.refresh();
    },
  },
  proto ? h('p', null, h('span', { class: 'tag red' }, `Edging guidato: ${proto.name}`)) : null,
  field('Come', kind), field('Quando', date),
  h('div', { class: 'grid2' }, field('Durata (minuti)', dur), field('Stop prima di venire', cycles)),
  h('p', { class: 'hint', style: 'margin-top:-6px' }, 'Le volte che ti sei fermato prima del punto di non ritorno (edging).'),
  field('Tecnica', technique),
  field('Ritmo', pace), kcalOut,
  field('Sei venuto?', orgasm), intBox,
  proto ? field('Sei venuto prima di volerlo?', accident, 'Se succede spesso, la sessione guidata ti ferma un livello prima.') : null,
  field('Erezione', erection, 'Facoltativo. 1 = fatica a restare duro, 5 = durissimo per tutta la sessione.'),
  field('Quanto ti è piaciuta nel complesso', satisfaction),
  field('Toy usati', toys),
  field('Contenuto usato', content),
  field('Fantasia', fantasy),
  field('Cosa hai usato', stim),
  partnerBox,
  field('Note', notes),
  h('div', { class: 'row between' },
    existing ? h('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (await confirmSheet('Eliminare questa sessione?', 'Sparisce anche dagli altri dispositivi alla prossima sincronizzazione.', 'Elimina', { danger: true })) {
        await V.remove('sessions', r.id); close(); toast('Sessione eliminata'); App.refresh();
      }
    } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, existing ? 'Salva modifiche' : 'Salva sessione')));
  const close = sheet(existing ? 'Modifica sessione' : 'Nuova sessione', body);
}

export function sessionItem(App, x, onPick = null, picked = false) {
  const k = kcal(x, App.V.settings().weightKg);
  const proto = x.protocolId ? protocolById(x.protocolId)?.name : null;
  const bits = [x.quick ? 'voce rapida, da completare' : null, fmtTime(x.date), `${x.durationMin} min`, x.kind === 'partner' ? (x.partner || 'con partner') : null, proto ? `edging ${proto}` : null, x.techniqueId ? techById(x.techniqueId)?.nome.toLowerCase() : null,
    ...(x.toyIds || []).map(id => App.V.getRec('toys', id)?.nome).filter(Boolean), x.edgeCycles ? `${x.edgeCycles} stop` : null, k ? `${k} kcal` : null].filter(Boolean);
  return h('button', { class: `item ${onPick ? 'pickable' : ''}`, ...(onPick ? { 'aria-pressed': String(picked) } : {}), onclick: () => onPick ? onPick(x) : openSessionForm(App, x) },
    h('div', null, h('div', null, x.orgasm === false ? 'Senza orgasmo' : `Orgasmo da ${x.intensity}`), h('div', { class: 'meta' }, bits.join(', '))),
    h('div', { class: `big ${x.satisfaction >= 8 ? 'hi' : ''}`, 'aria-label': `piacere complessivo ${x.satisfaction}` }, x.satisfaction ?? '–'));
}

export function renderLog(main, App) {
  const ctx = App.ctx();
  let filter = 'tutto', selecting = false;
  const picked = new Set();
  const listBox = h('div', { class: 'list' });
  const head = h('div');
  const visible = () => ctx.sessions.filter(x => filter === 'tutto' || x.kind === filter);
  const pick = x => { picked.has(x.id) ? picked.delete(x.id) : picked.add(x.id); draw(); };
  // Eliminazione di più sessioni: chiede conferma, poi per qualche secondo si può ancora annullare.
  const removePicked = async () => {
    const recs = [...picked].map(id => App.V.getRec('sessions', id)).filter(Boolean);
    if (!recs.length) return;
    const n = recs.length;
    if (!(await confirmSheet(n === 1 ? 'Eliminare 1 sessione?' : `Eliminare ${n} sessioni?`, 'Spariscono anche dagli altri dispositivi alla prossima sincronizzazione.', 'Elimina', { danger: true }))) return;
    for (const r of recs) await App.V.remove('sessions', r.id);
    picked.clear(); selecting = false; App.refresh();
    toast(n === 1 ? 'Sessione eliminata' : `${n} sessioni eliminate`, '', { label: 'Annulla', fn: async () => {
      for (const r of recs) await App.V.put('sessions', r);
      App.refresh(); toast(n === 1 ? 'Ripristinata' : `${n} sessioni ripristinate`);
    } });
  };
  const drawHead = () => {
    clear(head);
    if (!selecting) {
      head.append(h('div', { class: 'row between' },
        seg([['tutto', 'Tutto'], ['solo', 'Da solo'], ['partner', 'Partner']], filter, v => { filter = v; draw(); }),
        h('div', { class: 'row', style: 'gap:8px' },
          ctx.sessions.length ? h('button', { class: 'btn ghost small', 'data-select': '', onclick: () => { selecting = true; draw(); } }, 'Seleziona') : null,
          h('button', { class: 'btn primary small', onclick: () => openSessionForm(App) }, 'Registra'))),
        h('p', { class: 'small faint' }, 'Il numero a destra è quanto ti è piaciuta nel complesso. Per eliminare: Seleziona, oppure apri una sessione.'));
      return;
    }
    const all = visible();
    head.append(h('div', { class: 'select-bar', role: 'toolbar', 'aria-label': 'Selezione' },
      h('span', { 'aria-live': 'polite' }, picked.size ? `${picked.size} selezionate` : 'Tocca le sessioni da eliminare'),
      h('div', { class: 'row', style: 'gap:8px' },
        h('button', { class: 'btn ghost small', onclick: () => { const every = all.every(x => picked.has(x.id)); all.forEach(x => every ? picked.delete(x.id) : picked.add(x.id)); draw(); } }, all.every(x => picked.has(x.id)) ? 'Nessuna' : 'Tutte'),
        h('button', { class: 'btn danger small', 'data-delete': '', disabled: !picked.size, onclick: removePicked }, 'Elimina'),
        h('button', { class: 'btn ghost small', onclick: () => { selecting = false; picked.clear(); draw(); } }, 'Fine'))));
  };
  const draw = () => {
    drawHead();
    clear(listBox);
    const xs = visible();
    if (!xs.length) {
      listBox.append(h('div', { class: 'empty' }, h('p', null, 'Ancora nessuna sessione. Registra l\'ultima adesso, oppure fai un edging guidato dalla Guida.'),
        h('button', { class: 'btn primary', onclick: () => openSessionForm(App) }, 'Registra una sessione')));
      return;
    }
    let last = '';
    for (const x of xs) {
      const k = dayKey(x.date);
      if (k !== last) { listBox.append(h('div', { class: 'day-head' }, fmtDay(x.date))); last = k; }
      listBox.append(selecting ? sessionItem(App, x, pick, picked.has(x.id)) : sessionItem(App, x));
    }
  };
  main.append(h('div', { class: 'stack' }, head, listBox));
  draw();
}

// Voce rapida: un tocco da Oggi, valori tipici delle ultime sessioni. Resta segnata "da completare" finché non la apri e salvi.
export async function quickLog(App) {
  const d = quickDefaults(App.ctx().sessions);
  const rec = await App.V.put('sessions', {
    id: uid(), kind: 'solo', date: new Date().toISOString(), durationMin: d.durationMin, pace: d.pace, orgasm: true,
    intensity: d.intensity, satisfaction: d.satisfaction, edgeCycles: 0, stimuli: [], notes: '', quick: true,
  });
  App.refresh();
  // Tocco per sbaglio: "Annulla" la toglie subito. "Completa" apre il modulo per aggiungere i dettagli.
  toast(d.n ? `Salvata: ${d.durationMin} min, orgasmo da ${d.intensity}` : 'Salvata con valori standard', '', [
    { label: 'Annulla', fn: async () => { await App.V.remove('sessions', rec.id); App.refresh(); toast('Annullata: non è stata registrata'); } },
    { label: 'Completa', fn: () => openSessionForm(App, App.V.getRec('sessions', rec.id) || rec) }]);
}
