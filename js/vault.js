// Stato dell'app: un unico documento JSON cifrato. Ogni record ha id e updatedAt,
// così due dispositivi possono unire le modifiche record per record.
import * as db from './db.js';
import { KDF_ITER, b64, unb64, deriveKey, encryptJSON, decryptJSON, encryptBytes, decryptBytes, randomBytes, vaultAAD } from './crypto.js';

// schema 2 (v2): library, fantasies e toys. schema 3 (v3): protocols. normalize() crea le collezioni mancanti,
// così un archivio vecchio si apre senza perdite.
export const SCHEMA = 3;
export const COLLS = ['sessions', 'checkins', 'kegel', 'health', 'ideas', 'trophies', 'settings', 'library', 'fantasies', 'toys', 'protocols'];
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
export async function rekey(newKey, newSalt, newIter = KDF_ITER, newKeyDate = Date.now()) {
  const local = await getLocal();
  // I file della voce personale sono cifrati con la chiave: li leggo con quella vecchia e li ricifro con la nuova.
  const audio = [];
  for (const v of local.voice || []) { try { audio.push([v.id, await readAudio(v.id)]); } catch { } }
  if (key) previous.push({ key, salt: b64(salt), iter });
  key = newKey; salt = newSalt; iter = newIter; keyDate = newKeyDate;
  await persist();
  await setLocal(local);
  for (const [id, bytes] of audio) await writeAudio(id, bytes);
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

// --- file audio della voce personale: solo su questo dispositivo, cifrati, mai nella sync ---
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
