// Inventario toy (con pulizia e lista dei desideri) e libreria personale dei contenuti.
// I link della libreria passano sempre da safeUrl(): solo http e https, nessuna anteprima, nessuna richiesta di rete.
import { h, clear, uid, sheet, scale, chips, field, toggle, toast, confirmSheet, tagInput, safeUrl, dayKey, parseDay, fmtDay, fmtDayLong, round1, fmtNum } from './util.js';
import { seg } from './v-log.js';
import { icon } from './icons.js';

// ---------- Toy ----------
export const TOY_TIPI = [['masturbatore', 'Masturbatore'], ['vibratore', 'Vibratore'], ['anello', 'Anello'], ['plug', 'Plug'], ['prostata', 'Per la prostata'], ['altro', 'Altro']];
export const MATERIALI = ['Silicone', 'TPE / TPR', 'Vetro', 'Metallo', 'ABS', 'Altro'];
const tipoLabel = t => TOY_TIPI.find(x => x[0] === t)?.[1] || 'Altro';

const CURA = {
  'Silicone': 'Solo lubrificante a base d\'acqua: quello al silicone lo rovina. Acqua calda e sapone neutro; se è silicone pieno senza motore puoi anche bollirlo 3 minuti.',
  'TPE / TPR': 'Materiale poroso: lavalo subito dopo con acqua tiepida e sapone neutro, asciugalo bene e conservalo da solo. Solo lubrificante a base d\'acqua.',
  'Vetro': 'Non poroso: acqua calda e sapone, va bene qualsiasi lubrificante. Controlla che non abbia scheggiature prima di usarlo.',
  'Metallo': 'Non poroso: acqua calda e sapone, va bene qualsiasi lubrificante. Scaldalo o raffreddalo in acqua prima, se ti piace.',
  'ABS': 'Plastica rigida non porosa: acqua e sapone. Se ha un motore, non immergerlo a meno che non sia dichiarato impermeabile.',
};
const AVVISI = {
  anello: 'Massimo 20–30 minuti, mai dormirci. Toglilo subito se senti dolore o intorpidimento.',
  plug: 'Solo con base svasata, per non farlo scivolare dentro.',
  prostata: 'Solo con base svasata. Molto lubrificante e mai forzare.',
};

export const activeToys = ctx => ctx.toys.filter(t => t.attivo !== false);
export const wishlist = ctx => ctx.toys.filter(t => t.attivo === false && t.stato === 'da comprare');

export function toyStats(ctx) {
  return ctx.toys.map(t => {
    const used = ctx.sessions.filter(s => s.toyIds?.includes(t.id));
    const xs = used.filter(s => s.intensity).map(s => s.intensity);
    const lastUse = used.reduce((m, s) => (!m || s.date > m ? s.date : m), null);
    return {
      ...t, uses: used.length, mean: xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null, lastUse,
      perUse: t.prezzo && used.length ? Math.round(t.prezzo / used.length * 100) / 100 : null,
      dirty: t.attivo !== false && !!lastUse && (!t.pulitoIl || new Date(lastUse) > new Date(t.pulitoIl)),
    };
  });
}
export const toysToClean = ctx => toyStats(ctx).filter(t => t.dirty);
export async function markClean(App, id) {
  const t = App.V.getRec('toys', id); if (!t) return;
  await App.V.put('toys', { ...t, pulitoIl: new Date().toISOString() });
  toast(`${t.nome}: pulito`); App.refresh();
}

const euro = n => (n == null ? '' : `${fmtNum(Math.round(n * 100) / 100)} €`);

export function openToy(App, ex, preset = {}) {
  const V = App.V;
  const r = ex || { id: uid(), nome: '', tipo: 'masturbatore', materiale: 'Silicone', prezzo: null, acquistato: dayKey(), voto: null, note: '', pulitoIl: null, attivo: true, stato: 'attivo', ...preset };
  const stato = seg([['attivo', 'Ce l\'ho'], ['da comprare', 'Da comprare'], ['dismesso', 'Dismesso']], r.stato || (r.attivo === false ? 'dismesso' : 'attivo'), v => { ownBox.hidden = v === 'da comprare'; });
  const nome = h('input', { type: 'text', value: r.nome, required: true, maxlength: 80, placeholder: 'Es. Fleshlight, anello in silicone…' });
  const warnTxt = h('p', null, AVVISI[r.tipo] || '');
  const warn = h('div', { class: 'safety', hidden: !AVVISI[r.tipo] }, h('strong', null, 'Sicurezza'), warnTxt);
  const tipo = seg(TOY_TIPI, r.tipo, v => { warnTxt.textContent = AVVISI[v] || ''; warn.hidden = !AVVISI[v]; });
  const mat = chips(MATERIALI, [r.materiale || 'Altro'], { multi: false, onChange: v => { care.textContent = CURA[v[0]] || ''; } });
  const care = h('p', { class: 'hint' }, CURA[r.materiale] || '');
  const prezzo = h('input', { type: 'number', min: 0, step: 0.01, inputmode: 'decimal', value: r.prezzo ?? '' });
  const acq = h('input', { type: 'date', value: r.acquistato || '' });
  const voto = scale('Voto', r.voto ?? 7);
  const note = h('textarea', { placeholder: 'Sensazioni, impostazioni preferite, dove l\'hai comprato' }, r.note || '');
  const ownBox = h('div', { class: 'stack', hidden: (r.stato || 'attivo') === 'da comprare' },
    field('Acquistato il', acq), field('Voto', voto));
  const close = sheet(ex ? 'Modifica toy' : (preset.stato === 'da comprare' ? 'Lista dei desideri' : 'Nuovo toy'), h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      const st = stato.get();
      await V.put('toys', {
        ...r, nome: nome.value.trim(), tipo: tipo.get(), materiale: mat.get()[0] || 'Altro',
        prezzo: prezzo.value ? Number(prezzo.value) : null, acquistato: st === 'da comprare' ? null : (acq.value || null),
        voto: st === 'da comprare' ? null : voto.get(), note: note.value.trim(), stato: st, attivo: st === 'attivo',
      });
      close(); toast(st === 'da comprare' ? 'Aggiunto alla lista dei desideri' : 'Toy salvato'); App.refresh();
    },
  },
  field('Stato', stato), field('Nome', nome), field('Tipo', tipo),
  field('Materiale', mat), care,
  warn,
  field('Prezzo (€)', prezzo), ownBox, field('Note', note),
  h('div', { class: 'row between' },
    ex ? h('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (await confirmSheet('Eliminare il toy?', 'Le sessioni in cui l\'hai usato restano, senza il collegamento.', 'Elimina', { danger: true })) { await V.remove('toys', r.id); close(); App.refresh(); }
    } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, 'Salva'))));
}

export function renderToys(main, App) {
  const ctx = App.ctx();
  const st = toyStats(ctx);
  const mine = st.filter(t => t.attivo !== false).sort((a, b) => b.uses - a.uses || a.nome.localeCompare(b.nome));
  const wish = st.filter(t => t.attivo === false && t.stato === 'da comprare');
  const gone = st.filter(t => t.attivo === false && t.stato !== 'da comprare');
  const dirty = st.filter(t => t.dirty);
  const toyItem = t => h('button', { class: 'item', onclick: () => openToy(App, t) },
    h('div', null, h('span', { style: 'font-weight:640' }, t.nome),
      h('div', { class: 'meta' }, [tipoLabel(t.tipo), t.materiale, t.uses ? `${t.uses} ${t.uses === 1 ? 'uso' : 'usi'}` : 'mai usato', t.perUse != null ? `${euro(t.perUse)} a uso` : null].filter(Boolean).join(', '))),
    h('div', { class: `big ${t.mean >= 8 ? 'hi' : ''}`, 'aria-label': t.mean != null ? `orgasmo medio ${fmtNum(t.mean)}` : 'nessun dato' }, t.mean != null ? fmtNum(t.mean) : '–'));
  main.append(h('div', { class: 'stack-l' },
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => openToy(App) }, 'Aggiungi toy'),
      h('button', { class: 'btn', onclick: () => openToy(App, null, { stato: 'da comprare', attivo: false }) }, 'Lista dei desideri')),
    dirty.length ? h('section', { class: 'stack' }, h('h2', null, 'Da pulire'),
      h('div', { class: 'rows' }, dirty.map(t => h('button', { onclick: () => markClean(App, t.id) },
        h('strong', null, t.nome), h('span', { class: 'sub' }, `Usato ${fmtDay(t.lastUse)}. Tocca quando l\'hai lavato.`),
        h('span', { class: 'side' }, h('span', { class: 'check' }, icon('drop'))))))) : null,
    h('section', { class: 'stack' }, h('div', { class: 'section-title' }, h('h2', null, 'I tuoi toy'), h('span', { class: 'small faint' }, 'orgasmo medio')),
      mine.length ? h('div', { class: 'list' }, mine.map(toyItem))
        : h('div', { class: 'empty' }, 'Nessun toy ancora. Aggiungili per collegarli alle sessioni: vedrai quali ti fanno venire più forte e quanto ti costa ogni utilizzo.')),
    h('section', { class: 'stack' }, h('h2', null, 'Lista dei desideri'),
      wish.length ? h('div', { class: 'list' }, wish.map(t => h('button', { class: 'item', onclick: () => openToy(App, t) },
        h('div', null, t.nome, h('div', { class: 'meta' }, [tipoLabel(t.tipo), t.materiale, t.note].filter(Boolean).join(', '))),
        h('span', { class: 'tag' }, t.prezzo ? euro(t.prezzo) : 'prezzo?'))))
        : h('p', { class: 'small faint' }, 'Quello che vuoi comprare. Quando lo prendi, cambia lo stato in "Ce l\'ho".')),
    gone.length ? h('section', { class: 'stack' }, h('h2', null, 'Dismessi'), h('div', { class: 'list' }, gone.map(toyItem))) : null));
}

// ---------- Diario delle fantasie ----------
// Testo libero scritto dall'utente: l'app lo conserva, lo cerca e lo collega alle sessioni, non ne genera.
export const FANT_STATI = [['idea', 'Idea'], ['solo fantasia', 'Solo fantasia'], ['provata con partner', 'Provata']];

export function openFantasy(App, ex) {
  const V = App.V;
  const ctx = App.ctx();
  const r = ex || { id: uid(), titolo: '', testo: '', tag: [], voto: null, stato: 'idea', creata: new Date().toISOString() };
  const titolo = h('input', { type: 'text', value: r.titolo, required: true, maxlength: 120 });
  const testo = h('textarea', { rows: 8, placeholder: 'Scrivila come vuoi: è cifrata e la leggi solo tu.' }, r.testo || '');
  const stato = seg(FANT_STATI, r.stato || 'idea');
  const tags = tagInput(allTags(ctx), r.tag || []);
  const voto = scale('Voto', r.voto ?? 7);
  const used = ctx.sessions.filter(s => s.fantasyIds?.includes(r.id));
  const close = sheet(ex ? 'Fantasia' : 'Nuova fantasia', h('form', {
    class: 'stack', onsubmit: async e => {
      e.preventDefault();
      await V.put('fantasies', { ...r, titolo: titolo.value.trim(), testo: testo.value, tag: tags.get(), voto: voto.get(), stato: stato.get() });
      close(); toast('Fantasia salvata'); App.refresh();
    },
  },
  field('Titolo', titolo), field('Testo', testo), field('Stato', stato), field('Tag', tags), field('Voto', voto),
  ex ? h('p', { class: 'small faint' }, `Scritta il ${fmtDayLong(r.creata)}. ${used.length ? `Collegata a ${used.length} ${used.length === 1 ? 'sessione' : 'sessioni'}.` : 'Non ancora collegata a una sessione.'}`) : null,
  h('div', { class: 'row between' },
    ex ? h('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (await confirmSheet('Eliminare la fantasia?', 'Le sessioni collegate restano, senza il collegamento.', 'Elimina', { danger: true })) { await V.remove('fantasies', r.id); close(); App.refresh(); }
    } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, 'Salva'))), { wide: true });
}

export function renderFantasies(main, App) {
  const ctx = App.ctx();
  const state = { q: '', tag: null, stato: 'tutte' };
  const list = h('div', { class: 'list' });
  const counts = {};
  for (const f of ctx.fantasies) for (const t of f.tag || []) counts[t] = (counts[t] || 0) + 1;
  const topTags = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);
  const search = h('input', { type: 'search', placeholder: 'Cerca nel testo, nei titoli e nei tag', 'aria-label': 'Cerca nelle fantasie', oninput: () => { state.q = search.value.trim().toLowerCase(); draw(); } });
  const tagFilter = chips(topTags, [], { multi: false, onChange: v => { state.tag = v[0] || null; draw(); } });
  const statoF = seg([['tutte', 'Tutte'], ...FANT_STATI], 'tutte', v => { state.stato = v; draw(); });
  const sessCount = id => ctx.sessions.filter(s => s.fantasyIds?.includes(id)).length;
  const draw = () => {
    clear(list);
    const xs = ctx.fantasies.filter(f => (state.stato === 'tutte' || f.stato === state.stato) && (!state.tag || f.tag?.includes(state.tag)) &&
      (!state.q || [f.titolo, f.testo, ...(f.tag || [])].join(' ').toLowerCase().includes(state.q)))
      .sort((a, b) => (b.voto || 0) - (a.voto || 0) || String(b.creata).localeCompare(String(a.creata)));
    if (!xs.length) {
      list.append(h('div', { class: 'empty' }, ctx.fantasies.length ? 'Niente corrisponde alla ricerca.' : 'Qui scrivi le tue fantasie: quelle da tenere in testa e quelle da provare. Puoi collegarle alle sessioni per vedere quali funzionano davvero.'));
      return;
    }
    for (const f of xs) {
      const n = sessCount(f.id);
      list.append(h('button', { class: 'item fant', onclick: () => openFantasy(App, f) },
        h('div', { class: 'stack', style: 'gap:4px;min-width:0' },
          h('span', { style: 'font-weight:640' }, f.titolo),
          f.testo ? h('span', { class: 'excerpt' }, f.testo) : null,
          h('span', { class: 'meta' }, [FANT_STATI.find(s => s[0] === f.stato)?.[1], n ? `${n} ${n === 1 ? 'sessione' : 'sessioni'}` : null, ...(f.tag || []).map(t => `#${t}`)].filter(Boolean).join(', '))),
        h('div', { class: `big ${f.voto >= 8 ? 'hi' : ''}` }, f.voto ?? '–')));
    }
  };
  main.append(h('div', { class: 'stack-l' },
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', style: 'justify-self:start', onclick: () => openFantasy(App) }, 'Scrivi una fantasia'),
      h('p', { class: 'small faint prose' }, 'Testo cifrato come tutto il resto. Ritmo non scrive fantasie al posto tuo: le organizza e le collega ai tuoi dati.')),
    h('section', { class: 'stack' }, search, topTags.length ? tagFilter : null, statoF, list)));
  draw();
}

// ---------- Libreria contenuti ----------
export const LIB_TIPI = [['video', 'Video'], ['sito', 'Sito'], ['audio', 'Audio'], ['immagine', 'Immagine'], ['altro', 'Altro']];
export const allTags = ctx => [...new Set([...ctx.library.flatMap(x => x.tag || []), ...ctx.fantasies.flatMap(x => x.tag || [])])];

// Link sicuro: solo se l'URL supera safeUrl(); altrimenti testo semplice.
export function safeLink(App, item, label = 'Apri') {
  const href = safeUrl(item.url);
  if (!href) return null;
  return h('a', {
    class: 'btn small', href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer',
    onclick: () => { const r = App.V.getRec('library', item.id); if (r) App.V.put('library', { ...r, usi: (r.usi || 0) + 1, ultimoUso: new Date().toISOString() }); },
  }, icon('link'), label);
}

export function openLibrary(App, ex) {
  const V = App.V;
  const ctx = App.ctx();
  const r = ex || { id: uid(), titolo: '', url: '', tipo: 'video', tag: [], voto: null, note: '', preferito: false, usi: 0, ultimoUso: null };
  const titolo = h('input', { type: 'text', value: r.titolo, required: true, maxlength: 120 });
  const urlErr = h('p', { class: 'err', role: 'alert' });
  const url = h('input', { type: 'url', value: r.url || '', inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://…' });
  url.addEventListener('input', () => { urlErr.textContent = url.value.trim() && !safeUrl(url.value) ? 'Solo link completi che iniziano con http:// o https://' : ''; });
  const tipo = seg(LIB_TIPI, r.tipo || 'altro');
  const tags = tagInput(allTags(ctx), r.tag || []);
  const voto = scale('Voto', r.voto ?? 7);
  const pref = toggle('Preferito', !!r.preferito);
  const note = h('textarea', { placeholder: 'Perché ti piace, il momento giusto, a cosa abbinarlo' }, r.note || '');
  const close = sheet(ex ? 'Modifica contenuto' : 'Nuovo contenuto', h('form', {
    class: 'stack', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const raw = url.value.trim();
      const clean = raw ? safeUrl(raw) : '';
      if (raw && !clean) { urlErr.textContent = 'Link rifiutato: sono ammessi solo indirizzi http:// o https://.'; url.focus(); return; }
      if (!titolo.value.trim()) { titolo.focus(); return; }
      await V.put('library', { ...r, titolo: titolo.value.trim(), url: clean, tipo: tipo.get(), tag: tags.get(), voto: voto.get(), preferito: pref.get(), note: note.value.trim() });
      close(); toast('Salvato nella libreria'); App.refresh();
    },
  },
  field('Titolo', titolo), field('Link', url, 'Nessuna anteprima: il link si apre solo quando lo tocchi, in una nuova scheda.'), urlErr,
  field('Tipo', tipo), field('Tag', tags), field('Voto', voto), pref, field('Note', note),
  h('div', { class: 'row between' },
    ex ? h('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (await confirmSheet('Eliminare dalla libreria?', 'Le sessioni collegate restano, senza il collegamento.', 'Elimina', { danger: true })) { await V.remove('library', r.id); close(); App.refresh(); }
    } }, 'Elimina') : h('span'),
    h('button', { class: 'btn primary' }, 'Salva'))));
}

export function libraryStats(ctx) {
  const avg = xs => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const items = ctx.library.map(it => {
    const xs = ctx.sessions.filter(s => s.libraryIds?.includes(it.id) && s.intensity).map(s => s.intensity);
    return { ...it, n: xs.length, mean: avg(xs) };
  });
  const tags = allTags({ library: ctx.library, fantasies: [] }).map(t => {
    const ids = new Set(ctx.library.filter(x => x.tag?.includes(t)).map(x => x.id));
    const xs = ctx.sessions.filter(s => s.libraryIds?.some(i => ids.has(i)) && s.intensity).map(s => s.intensity);
    return { tag: t, n: xs.length, mean: avg(xs) };
  });
  return { items, tags };
}

export function renderLibrary(main, App) {
  const ctx = App.ctx();
  const stats = Object.fromEntries(libraryStats(ctx).items.map(x => [x.id, x]));
  const state = { q: '', tag: null, pref: false, sort: 'voto' };
  const list = h('div', { class: 'list' });
  const search = h('input', { type: 'search', placeholder: 'Cerca per titolo, tag o note', 'aria-label': 'Cerca nella libreria', oninput: () => { state.q = search.value.trim().toLowerCase(); draw(); } });
  const tagCounts = {};
  for (const x of ctx.library) for (const t of x.tag || []) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);
  const tagFilter = chips(topTags, [], { multi: false, onChange: v => { state.tag = v[0] || null; draw(); } });
  const sort = seg([['voto', 'Voto'], ['usi', 'Più usati'], ['recenti', 'Recenti']], state.sort, v => { state.sort = v; draw(); });
  const prefT = toggle('Solo preferiti', false);
  prefT.querySelector('input').addEventListener('change', () => { state.pref = prefT.get(); draw(); });
  const draw = () => {
    clear(list);
    let xs = ctx.library.filter(x => (!state.pref || x.preferito) && (!state.tag || x.tag?.includes(state.tag)) &&
      (!state.q || [x.titolo, x.note, ...(x.tag || [])].join(' ').toLowerCase().includes(state.q)));
    const key = { voto: x => x.voto || 0, usi: x => x.usi || 0, recenti: x => x.ultimoUso || x.updatedAt || 0 }[state.sort];
    xs = xs.sort((a, b) => (key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0));
    if (!xs.length) {
      list.append(h('div', { class: 'empty' }, ctx.library.length ? 'Niente corrisponde alla ricerca.' : 'La libreria è vuota. Salva qui i link ai video, ai siti e agli audio che usi: poi li colleghi alle sessioni e vedi quali ti fanno venire più forte.'));
      return;
    }
    for (const x of xs) {
      const s = stats[x.id];
      list.append(h('div', { class: 'lib-item' },
        h('button', { class: 'lib-main', onclick: () => openLibrary(App, x) },
          h('span', { class: 'lib-title' }, x.preferito ? h('span', { class: 'star', 'aria-label': 'preferito' }, icon('star')) : null, x.titolo),
          h('span', { class: 'meta' }, [LIB_TIPI.find(t => t[0] === x.tipo)?.[1], x.voto ? `voto ${x.voto}` : null, x.usi ? `aperto ${x.usi} ${x.usi === 1 ? 'volta' : 'volte'}` : null, s?.n ? `${s.n} sessioni, orgasmo medio ${fmtNum(s.mean)}` : null].filter(Boolean).join(', ')),
          x.tag?.length ? h('span', { class: 'tags' }, x.tag.map(t => h('span', { class: 'tag' }, `#${t}`))) : null),
        safeLink(App, x)));
    }
  };
  main.append(h('div', { class: 'stack-l' },
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', style: 'justify-self:start', onclick: () => openLibrary(App) }, 'Aggiungi contenuto'),
      h('p', { class: 'small faint prose' }, 'I link restano cifrati come tutto il resto. Ritmo non scarica anteprime e non contatta quei siti: si aprono solo quando li tocchi.')),
    h('section', { class: 'stack' }, search, topTags.length ? tagFilter : null, h('div', { class: 'row between' }, sort, prefT), list)));
  draw();
}
