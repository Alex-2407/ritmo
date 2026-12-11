import * as V from './vault.js';
import * as Sync from './sync.js';
import * as Bio from './bio.js';
import { h, clear, toast, sheet, field, transition, fmtDay } from './util.js';
import { icon, mark } from './icons.js';
import { buildContext, evaluateTrophies, TROPHIES } from './algo.js';
import { renderToday } from './v-today.js';
import { renderLog } from './v-log.js';
import { renderGuide } from './v-guide.js';
import { renderStats } from './v-stats.js';
import { renderMore } from './v-more.js';
import { openIntro } from './v-recap.js';
import { setHaptics, attachTapHaptics } from './haptics.js';

const root = document.getElementById('app');
const TABS = [
  { id: 'oggi', label: 'Oggi', icon: 'oggi', render: renderToday },
  { id: 'diario', label: 'Diario', icon: 'diario', render: renderLog },
  { id: 'guida', label: 'Guida', icon: 'guida', render: renderGuide },
  { id: 'statistiche', label: 'Numeri', icon: 'stat', render: renderStats },
  { id: 'altro', label: 'Altro', icon: 'altro', render: renderMore },
];

export const App = {
  V, Sync, busy: false,
  ctx: () => buildContext(V),
  go(path) { location.hash = '#/' + path; },
  route() { const p = (location.hash.replace(/^#\/?/, '') || 'oggi').split('/'); return { tab: p[0], sub: p[1] || null, arg: p[2] || null }; },
  refresh() { if (V.isUnlocked()) renderShell(); },
  // Modalità discreta: nelle schermate che si vedono all\'apertura i titoli espliciti diventano neutri.
  discreet: () => V.isUnlocked() && !!V.settings().discreet,
  say: (explicit, neutral) => (App.discreet() ? neutral : explicit),
  askPass(reason) {
    return new Promise(res => {
      let done = false;
      const input = h('input', { type: 'password', autocomplete: 'current-password', name: 'password' });
      const close = sheet('Passphrase richiesta', h('form', {
        class: 'stack', onsubmit: e => { e.preventDefault(); done = true; close(); res(input.value); },
      }, h('p', { class: 'muted' }, reason || 'La copia su GitHub usa un\'altra passphrase (cambiata su un altro dispositivo, o la vecchia). Inserisci quella della copia su GitHub per unire i dati: resterà valida la passphrase impostata più di recente.'),
        h('input', { type: 'text', autocomplete: 'username', value: 'ritmo', hidden: true, name: 'username' }),
        field('Passphrase', input),
        h('button', { class: 'btn primary block' }, 'Continua')), { onClose: () => { if (!done) res(null); } });
    });
  },
  async syncNow({ quiet } = {}) {
    if (!(await Sync.configured())) { if (!quiet) toast('Configura prima la sincronizzazione in Altro → Impostazioni.'); return; }
    if (!navigator.onLine) { if (!quiet) toast('Sei offline: sincronizzo appena torna la rete.'); return; }
    lastSyncAt = Date.now();
    const btn = document.querySelector('[data-sync]');
    btn?.classList.add('spin');
    // Un errore che si ripete nelle sync automatiche lo mostro una volta sola, non ogni due minuti.
    const warn = msg => { if (!quiet || msg !== lastSyncError) toast(msg, 'error'); lastSyncError = msg; };
    const before = fingerprint();
    try {
      const fileErrors = await Sync.syncNow(App.askPass);
      if (fileErrors.length) warn(`Dati sincronizzati, ma ${fileErrors.length} file no: ${fileErrors.slice(0, 2).join('; ')}`);
      else { lastSyncError = ''; if (!quiet) toast('Sincronizzato'); }
      // Ridisegno solo se è arrivato qualcosa, e non mentre stai scrivendo in un campo: non perdi quello che digiti.
      const typing = document.activeElement?.closest?.('main input, main textarea, main select');
      if (!quiet || (fingerprint() !== before && !typing)) App.refresh();
    }
    catch (e) { warn(`Sincronizzazione non riuscita. ${e.message}`); }
    finally { document.querySelector('[data-sync]')?.classList.remove('spin'); }
  },
};

// ---------- Schermate di accesso ----------
function strength(p) {
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26; if (/[A-Z]/.test(p)) pool += 26; if (/\d/.test(p)) pool += 10; if (/[^a-zA-Z0-9]/.test(p)) pool += 30;
  return Math.round(p.length * Math.log2(Math.max(pool, 1)));
}

function renderLock() {
  clear(root);
  V.exists().then(has => has ? unlockView() : createView());
}

function lockFrame(...children) {
  root.append(h('div', { class: 'lock' }, mark(), h('h1', null, 'Ritmo'), ...children));
}
const errLine = () => h('p', { class: 'err', role: 'alert' });

function unlockView() {
  const pass = h('input', { type: 'password', autocomplete: 'current-password', name: 'password', placeholder: 'Passphrase', 'aria-label': 'Passphrase', required: true });
  const btn = h('button', { class: 'btn primary block' }, 'Sblocca');
  const err = errLine();
  // Face ID: se attivo è il modo principale, la passphrase resta sotto.
  const bioBox = h('div', { class: 'bio', hidden: true });
  const bioBtn = h('button', { type: 'button', class: 'btn primary block', 'data-bio': '', onclick: async () => {
    err.textContent = ''; bioBtn.disabled = true;
    let p;
    try { p = await Bio.passphrase(bioRec); }
    catch (ex) { err.textContent = ex.name === 'NotAllowedError' ? 'Face ID annullato. Riprova o usa la passphrase.' : ex.message; bioBtn.disabled = false; return; }
    try { await V.unlock(p); afterUnlock(); }
    catch (ex) {
      if (ex.name !== 'OperationError') { err.textContent = 'Sblocco non riuscito, riprova.'; bioBtn.disabled = false; return; }
      await Bio.disable(); bioBox.hidden = true; err.textContent = 'La passphrase è cambiata: sblocca a mano e riattiva Face ID nelle impostazioni.'; pass.focus();
    }
  } }, 'Sblocca con Face ID');
  bioBox.append(bioBtn);
  lockFrame(bioBox, h('form', {
    onsubmit: async e => {
      e.preventDefault(); btn.disabled = true; btn.textContent = 'Sblocco…'; err.textContent = '';
      try { await V.unlock(pass.value); afterUnlock(); }
      catch { err.textContent = 'Passphrase errata.'; btn.disabled = false; btn.textContent = 'Sblocca'; pass.select(); }
    },
  },
  h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'ritmo', hidden: true }),
  pass, btn, err));
  let bioRec = null;
  Bio.record().then(rec => {
    bioRec = rec;
    if (!rec) return setTimeout(() => pass.focus(), 50);
    bioBox.hidden = false; btn.classList.remove('primary'); bioBtn.focus();
  });
}

function createView() {
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', name: 'password', placeholder: 'Passphrase (almeno 12 caratteri)', 'aria-label': 'Nuova passphrase', required: true, minlength: 12 });
  const p2 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Ripeti la passphrase', 'aria-label': 'Ripeti la passphrase', required: true });
  const meterBar = h('i', { style: 'width:0' });
  const meterTxt = h('p', { class: 'small muted' }, 'La scelta migliore è una frase di 4 o 5 parole a caso.');
  p1.addEventListener('input', () => {
    const b = strength(p1.value);
    meterBar.style.width = `${Math.min(100, b / 0.8)}%`;
    meterTxt.textContent = b < 50 ? 'Debole: allungala.' : b < 70 ? 'Discreta.' : 'Solida.';
  });
  const err = errLine();
  const btn = h('button', { class: 'btn primary block' }, 'Crea archivio cifrato');
  lockFrame(
    h('p', { class: 'lede' }, 'Il diario della tua vita sessuale: sessioni, edging, orgasmi, toy, fantasie. Resta cifrato su questo dispositivo e senza la passphrase non lo legge nessuno, nemmeno tu. Salvala nel Portachiavi iCloud o in un gestore di password.'),
    h('form', {
      onsubmit: async e => {
        e.preventDefault(); err.textContent = '';
        if (p1.value.length < 12) return (err.textContent = 'Usa almeno 12 caratteri.');
        if (strength(p1.value) < 50) return (err.textContent = 'Passphrase troppo prevedibile: aggiungi parole.');
        if (p1.value !== p2.value) return (err.textContent = 'Le due passphrase non coincidono.');
        btn.disabled = true; btn.textContent = 'Creo l\'archivio…';
        await V.create(p1.value); afterUnlock(true);
      },
    },
    h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'ritmo', hidden: true }),
    p1, h('div', { class: 'meter' }, meterBar), meterTxt, p2, btn, err),
    h('button', { class: 'link', onclick: restoreView }, 'Ho già un archivio su GitHub'),
  );
}

function restoreView() {
  clear(root);
  const owner = h('input', { type: 'text', value: 'Alex-2407', autocapitalize: 'off', autocomplete: 'off' });
  const repo = h('input', { type: 'text', value: 'ritmo-dati', autocapitalize: 'off', autocomplete: 'off' });
  const token = h('input', { type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', name: 'password' });
  const err = errLine();
  const btn = h('button', { class: 'btn primary block' }, 'Ripristina');
  lockFrame(h('form', {
    onsubmit: async e => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Scarico…';
      try {
        await Sync.restoreFromGitHub({ owner: owner.value.trim(), repo: repo.value.trim(), path: 'data/vault.json', token: token.value.trim() }, pass.value);
        afterUnlock();
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Ripristina'; }
    },
  },
  field('Utente GitHub', owner), field('Repository privato dei dati', repo),
  field('Token', token, 'Token "fine-grained" con accesso solo a quel repository.'),
  h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'ritmo', hidden: true }),
  field('Passphrase', pass), btn, err,
  h('button', { type: 'button', class: 'link', onclick: renderLock }, 'Indietro')));
}

// ---------- Guscio dell\'app ----------
let unsub = null;
function afterUnlock(isNew) {
  unsub?.();
  unsub = V.onChange(onDataChange);
  setHaptics(V.settings().haptics);
  if (!location.hash) location.hash = '#/oggi';
  renderShell();
  if (isNew) setTimeout(() => openIntro(App), 300);
  App.syncNow({ quiet: true });
}

let lastTab = null;
function renderShell() {
  const { tab } = App.route();
  const t = TABS.find(x => x.id === tab) || TABS[0];
  const keepScroll = lastTab === location.hash ? scrollY : 0;
  lastTab = location.hash;
  clear(root);
  const main = h('main', { id: 'main', tabindex: '-1' });
  const title = h('h1', null, t.label);
  const kicker = h('p', { class: 'kicker' }, t.id === 'oggi' ? fmtDay(new Date()) : '');
  const nav = h('nav', { class: 'tabbar', 'aria-label': 'Sezioni' }, h('div', { class: 'brand' }, 'Ritmo'),
    TABS.map(x => h('button', { class: 'tab', 'aria-current': x.id === t.id ? 'page' : null, onclick: () => App.go(x.id) }, icon(x.icon), x.label)));
  root.append(h('div', { class: 'shell' },
    h('header', { class: 'topbar' }, kicker, title,
      h('div', { class: 'tools' },
        h('button', { class: 'icon-btn', 'data-sync': '', 'aria-label': 'Sincronizza', title: 'Sincronizza', onclick: () => App.syncNow() }, icon('sync')),
        h('button', { class: 'icon-btn', 'aria-label': 'Blocca', title: 'Blocca', onclick: () => doLock() }, icon('lock')))),
    main, nav));
  const setTitle = (s, k) => { title.textContent = s; title.classList.toggle('long', s.length > 9); if (k != null) kicker.textContent = k; };
  t.render(main, App, setTitle);
  scrollTo(0, keepScroll);
}

// Cambio di schermata con transizione; un semplice refresh dei dati no.
window.addEventListener('hashchange', () => { if (V.isUnlocked()) transition(renderShell); });

// ---------- Trofei e sync automatica dopo ogni modifica ----------
let syncTimer = null, evaluating = false, lastSyncAt = 0, lastSyncError = '';
// Impronta dei dati: cambia se una sync porta record nuovi o modificati.
const fingerprint = () => V.isUnlocked() ? V.COLLS.map(c => V.listAll(c).reduce((n, r) => n + (r.updatedAt || 0) % 1e9 + 1, 0)).join() : '';
// Le modifiche fatte su un altro dispositivo arrivano da sole: quando l'app torna in primo piano e ogni due minuti
// mentre è aperta. Mai durante una sessione guidata o un Kegel, per non disturbare.
function pullIfStale(ms) {
  if (V.isUnlocked() && !App.busy && !document.hidden && navigator.onLine && Date.now() - lastSyncAt > ms) App.syncNow({ quiet: true });
}
setInterval(() => pullIfStale(2 * 60000), 30000);
async function onDataChange(what) {
  if (what === 'merge' || what === 'settings') setHaptics(V.settings().haptics); // anche se cambiata su un altro dispositivo
  if (['saved', 'lock', 'unlock', 'trophies'].includes(what) || evaluating) return;
  evaluating = true;
  try {
    const ctx = App.ctx();
    const fresh = evaluateTrophies(ctx, V.list('trophies'));
    for (const t of fresh) await V.put('trophies', { id: t.id, unlockedAt: new Date().toISOString() });
    for (const t of fresh) toast(t.name, 'trophy');
  } finally { evaluating = false; }
  if (what === 'merge') return; // arriva dalla sync stessa: non rilanciarla
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncTimer = null; App.syncNow({ quiet: true }); }, 5000);
}

// ---------- Blocco automatico ----------
let hiddenAt = 0, lastActive = Date.now();
function doLock() {
  V.lock(); unsub?.();
  // Ogni schermo aperto sa chiudersi da solo (timer, audio, immagini decifrate): glielo chiedo prima di toglierlo.
  document.querySelectorAll('.sheet-wrap,.run,.over').forEach(e => { try { e.dispatchEvent(new CustomEvent('ritmo:lock')); } catch { } e.remove(); });
  document.getElementById('app').inert = false;
  App.busy = false; renderLock();
}
const lockMs = () => (V.isUnlocked() ? (V.settings().autoLockMin || 3) : 3) * 60000;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now(); document.body.classList.add('veiled');
    // Modifiche in attesa di sync: parto subito, prima che il sistema sospenda l'app.
    if (syncTimer && V.isUnlocked()) { clearTimeout(syncTimer); syncTimer = null; App.syncNow({ quiet: true }); }
  }
  else {
    document.body.classList.remove('veiled');
    if (V.isUnlocked() && !App.busy && Date.now() - hiddenAt > lockMs()) doLock();
    else pullIfStale(30000);
  }
});
['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
setInterval(() => {
  if (V.isUnlocked() && !App.busy && Date.now() - lastActive > Math.max(lockMs(), 5 * 60000)) doLock();
}, 20000);
window.addEventListener('online', () => { if (V.isUnlocked()) App.syncNow({ quiet: true }); });
attachTapHaptics(); // iPhone: tic a ogni tocco (vedi haptics.js)

// ---------- Avvio ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js');
renderLock();
export { TROPHIES };
