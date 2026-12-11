// Stato dell'app: un unico documento JSON cifrato. Ogni record ha id e updatedAt,
// così due dispositivi possono unire le modifiche record per record.
import * as db from './db.js';
import { KDF_ITER, b64, unb64, deriveKey, encryptJSON, decryptJSON, encryptBytes, decryptBytes, randomBytes, vaultAAD } from './crypto.js';

// schema 2 (v2): library, fantasies e toys. schema 3 (v3): protocols. schema 4 (v5): media, l'elenco dei file
// di voce e illustrazioni condiviso tra i dispositivi. normalize() crea le collezioni mancanti,
// così un archivio vecchio si apre senza perdite.
export const SCHEMA = 4;
export const COLLS = ['sessions', 'checkins', 'kegel', 'health', 'ideas', 'trophies', 'settings', 'library', 'fantasies', 'toys', 'protocols', 'media'];
const LOCAL_AAD = 'ritmo/v1/local';

let key = null, salt = null, iter = KDF_ITER, data = null, keyDate = 0; // keyDate: quando è stata impostata la passphrase attuale
let previous = []; // chiavi precedenti di questa sessione (dopo un cambio passphrase), per aprire la copia remota
const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => listeners.forEach(fn => fn(what));

function emptyData() {
  const d = { schema: SCHEMA };
  for (const c of COLLS) d[c] = {};
  d.settings.main = { id: 'main', weightKg: null, autoLockMin: 3, updatedAt: Date.now() };
  return d;
}
function normalize(d) {
  d.schema = Math.max(d.schema || 1, SCHEMA);
  for (const c of COLLS) d[c] ??= {};
  d.settings.main ??= { id: 'main', weightKg: null, autoLockMin: 3, updatedAt: 0 };
  return d;
}

export const exists = async () => !!(await db.get('vault'));
export const isUnlocked = () => !!key;
export const currentSaltB64 = () => b64(salt);
export const currentIter = () => iter;
export const currentKeyDate = () => keyDate;

export async function create(passphrase) {
  salt = randomBytes(16); iter = KDF_ITER;
  key = await deriveKey(passphrase, salt, iter);
  keyDate = Date.now();
  data = emptyData();
  await persist();
  db.persistStorage();
}

export async function unlock(passphrase) {
  const env = await db.get('vault');
  if (!env) throw new Error('Nessun archivio su questo dispositivo');
  const s = unb64(env.kdf.salt);
  const k = await deriveKey(passphrase, s, env.kdf.iter);
  const d = await decryptJSON(k, env, vaultAAD(env.kdf)); // lancia se la passphrase è sbagliata
  key = k; salt = s; iter = env.kdf.iter; keyDate = env.keyDate || 0; data = normalize(d);
  emit('unlock');
}

export function lock() { key = null; data = null; previous = []; emit('lock'); }

// Chiave già nota per una busta con questi parametri, se c'è.
export function keyFor(saltB64, it) {
  if (key && saltB64 === b64(salt) && it === iter) return key;
  return previous.find(p => p.salt === saltB64 && p.iter === it)?.key || null;
}

async function seal(d, k = key, s = salt, it = iter) {
  const kdf = { alg: 'PBKDF2-SHA256', iter: it, salt: b64(s) };
  const { iv, ct } = await encryptJSON(k, d, vaultAAD(kdf));
  return { app: 'ritmo', v: 1, keyDate, kdf, iv, ct };
}

let saving = Promise.resolve();
export function persist() {
  saving = saving.then(async () => {
    if (!key) return;
    await db.set('vault', await seal(data));
    emit('saved');
  });
  return saving;
}

export const envelope = () => db.get('vault');

export async function openEnvelope(env, k = key) {
  return normalize(await decryptJSON(k, env, vaultAAD(env.kdf)));
}
export async function keyForEnvelope(env, passphrase) {
  const k = await deriveKey(passphrase, unb64(env.kdf.salt), env.kdf.iter);
  await decryptJSON(k, env, vaultAAD(env.kdf));
  return k;
}

// --- lettura/scrittura record ---
export function list(coll) {
  return Object.values(data?.[coll] || {}).filter(r => !r.deleted);
}
export const getRec = (coll, id) => { const r = data?.[coll]?.[id]; return r && !r.deleted ? r : null; };
// Anche i record cancellati: servono alla sync dei file per sapere cosa togliere dagli altri dispositivi.
export const listAll = coll => Object.values(data?.[coll] || {});
export async function put(coll, rec) {
  data[coll][rec.id] = { ...rec, updatedAt: Date.now() };
  await persist(); emit(coll);
  return data[coll][rec.id];
}
export async function remove(coll, id) {
  data[coll][id] = { id, deleted: true, updatedAt: Date.now() };
  await persist(); emit(coll);
}
export const settings = () => data.settings.main;
export const saveSettings = patch => put('settings', { ...settings(), ...patch });

// --- unione (sync e import) ---
// Unisce anche le collezioni che questa versione non conosce: un client vecchio non cancella i dati di uno più nuovo.
const isColl = (d, c) => d[c] && typeof d[c] === 'object' && !Array.isArray(d[c]);
export function mergeData(a, b) {
  const out = normalize(structuredClone(a));
  b = normalize(b);
  const colls = new Set([...COLLS, ...Object.keys(b).filter(c => isColl(b, c))]);
  for (const c of colls) {
    out[c] ??= {};
    for (const [id, rec] of Object.entries(b[c])) {
      const mine = out[c][id];
      if (!mine || (rec.updatedAt || 0) > (mine.updatedAt || 0)) out[c][id] = rec;
    }
  }
  return out;
}
export async function mergeIn(other) {
  data = mergeData(data, other);
  await persist(); emit('merge');
}

// Passa a una chiave diversa (cambio passphrase, o chiave di un altro dispositivo).
// Atomico: prima ricifro tutto in memoria (archivio, dati locali, voce, illustrazioni), poi scrivo in una sola
// transazione. Se l'app si chiude a metà o lo spazio finisce, resta tutto com'era con la chiave vecchia.
export async function rekey(newKey, newSalt, newIter = KDF_ITER, newKeyDate = Date.now()) {
  await saving;
  const rawLocal = await db.get('local');
  const local = rawLocal && key ? await decryptJSON(key, rawLocal, LOCAL_AAD) : {}; // se non si decifra, mi fermo
  local.mediaUp = {}; // le copie su GitHub sono cifrate con la chiave vecchia: alla prossima sync le ricarico
  const entries = [];
  // Voce e illustrazioni: lette con la chiave vecchia, cifrate con la nuova. Un file mancante si salta, uno illeggibile ferma tutto.
  for (const [list, prefix, aadOf] of [[local.voice, 'audio:', audioAAD], [local.illus, 'img:', imgAAD]]) {
    for (const x of list || []) {
      const e = await db.get(prefix + x.id);
      if (!e) continue;
      const bytes = await decryptBytes(key, e, aadOf(x.id));
      entries.push([prefix + x.id, await encryptBytes(newKey, bytes, aadOf(x.id))]);
    }
  }
  const oldKeyDate = keyDate;
  keyDate = newKeyDate;
  let env;
  try { env = await seal(data, newKey, newSalt, newIter); } finally { keyDate = oldKeyDate; }
  entries.push(['vault', env], ['local', await encryptJSON(newKey, local, LOCAL_AAD)]);
  await db.setMany(entries);
  if (key) previous.push({ key, salt: b64(salt), iter });
  key = newKey; salt = newSalt; iter = newIter; keyDate = newKeyDate;
  emit('saved');
}
export async function changePassphrase(newPass) {
  const s = randomBytes(16);
  await rekey(await deriveKey(newPass, s, KDF_ITER), s, KDF_ITER);
}

// Crea l'archivio locale partendo da una busta esistente (ripristino o sync su nuovo dispositivo).
export async function adoptEnvelope(env, passphrase) {
  const s = unb64(env.kdf.salt);
  const k = await deriveKey(passphrase, s, env.kdf.iter);
  const d = await decryptJSON(k, env, vaultAAD(env.kdf));
  key = k; salt = s; iter = env.kdf.iter; keyDate = env.keyDate || 0; data = normalize(d);
  await persist();
  db.persistStorage();
  emit('unlock');
}

// --- segreti solo di questo dispositivo (token di sync), cifrati con la stessa chiave ---
export async function getLocal() {
  const e = await db.get('local');
  if (!e || !key) return {};
  try { return await decryptJSON(key, e, LOCAL_AAD); } catch { return {}; }
}
export async function setLocal(obj) {
  await db.set('local', await encryptJSON(key, obj, LOCAL_AAD));
}

export async function wipeDevice() {
  await db.clearAll();
  lock();
}

// --- file audio della voce personale: cifrati; la sync li copia così come sono (vedi syncMedia) ---
const audioAAD = id => `ritmo/audio/${id}`;
export async function writeAudio(id, bytes) {
  await db.set(`audio:${id}`, await encryptBytes(key, bytes, audioAAD(id)));
}
async function readAudioWith(k, id) {
  const e = await db.get(`audio:${id}`);
  if (!e) throw new Error('File audio mancante');
  return decryptBytes(k, e, audioAAD(id));
}
export const readAudio = id => readAudioWith(key, id);
export const deleteAudio = id => db.del(`audio:${id}`);

// --- illustrazioni delle tecniche: cifrate come la voce ---
const imgAAD = id => `ritmo/img/${id}`;
export async function writeImage(id, bytes) {
  await db.set(`img:${id}`, await encryptBytes(key, bytes, imgAAD(id)));
}
export async function readImage(id) {
  const e = await db.get(`img:${id}`);
  if (!e) throw new Error('Immagine mancante');
  return decryptBytes(key, e, imgAAD(id));
}
export const deleteImage = id => db.del(`img:${id}`);

// --- copie dei file per la sync: restano cifrate, con i parametri della chiave che le apre ---
const BLOB = { audio: ['audio:', audioAAD], img: ['img:', imgAAD] };
const SAFE_ID = /^[a-z0-9-]{1,80}$/;
export async function exportBlob(kind, id) {
  const [prefix] = BLOB[kind];
  const e = await db.get(prefix + id);
  if (!e) return null;
  return { app: 'ritmo-media', v: 1, kind, id, kdf: { iter, salt: b64(salt) }, iv: e.iv, ct: b64(e.ct) };
}
// Salva la copia scaricata. false se la chiave che la apre non è disponibile (passphrase cambiata altrove):
// l'altro dispositivo la ricarica con la chiave nuova alla sua prossima sync.
export async function importBlob(p) {
  if (!p || p.app !== 'ritmo-media' || !BLOB[p.kind] || !SAFE_ID.test(p.id)) throw new Error('File non valido');
  const [prefix, aadOf] = BLOB[p.kind];
  const k = keyFor(p.kdf?.salt, p.kdf?.iter);
  if (!k) return false;
  const bytes = await decryptBytes(k, { iv: p.iv, ct: unb64(p.ct) }, aadOf(p.id)); // lancia se alterato
  await db.set(prefix + p.id, await encryptBytes(key, bytes, aadOf(p.id)));
  return true;
}
