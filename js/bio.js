// Sblocco con Face ID / Touch ID tramite passkey ed estensione PRF di WebAuthn.
// La passkey, dopo la verifica biometrica, restituisce un segreto stabile (PRF). Da quel segreto, con HKDF,
// ricavo una chiave AES-GCM che cifra la passphrase. Su questo dispositivo resta solo:
//   { credId, prfSalt, iv, ct }  — senza la passkey e il volto il testo cifrato è inutile.
// La chiave dell'archivio resta non estraibile: lo sblocco passa sempre dalla passphrase, come a mano.
import * as db from './db.js';
import { b64, unb64, randomBytes } from './crypto.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const KEY = 'bio';
const aad = credB64 => enc.encode(`ritmo/bio/v1/${credB64}`);
export const UNSUPPORTED = 'Questo browser non supporta lo sblocco con Face ID per le app web (serve iOS 18 o un Chrome recente).';

export async function available() {
  try { return !!window.PublicKeyCredential && !!navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch { return false; }
}
export const enabled = async () => !!(await db.get(KEY));
// Letto in anticipo: al tocco la richiesta biometrica deve partire subito, senza attese prima (Safari).
export const record = async () => (await db.get(KEY)) || null;
// Un identificativo fisso per dispositivo: riattivando, il Portachiavi sostituisce la passkey invece di accumularne.
async function userId() {
  let id = await db.get('bio-user');
  if (!id) { id = b64(randomBytes(16)); await db.set('bio-user', id); }
  return unb64(id);
}
export const disable = () => db.del(KEY);

async function wrapKey(secret, credB64) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('ritmo/bio/v1'), info: enc.encode(credB64) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function prfSecret(credId, prfSalt) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: randomBytes(32), rpId: location.hostname, timeout: 60000, userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: credId }],
    extensions: { prf: { eval: { first: prfSalt } } },
  } });
  const r = a?.getClientExtensionResults?.().prf?.results?.first;
  if (!r) throw new Error(UNSUPPORTED);
  return r;
}

// Chiamare subito dentro un tocco dell'utente (prima di ogni attesa), altrimenti Safari rifiuta la richiesta.
// uid: da userIdReady(), preparato prima del tocco.
export const userIdReady = userId;
export async function enable(passphrase, uid) {
  const prfSalt = randomBytes(32);
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Ritmo', id: location.hostname },
    user: { id: uid || randomBytes(16), name: 'ritmo', displayName: 'Ritmo' },
    challenge: randomBytes(32), timeout: 60000,
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    // Dove il sistema lo permette il segreto arriva già alla creazione: una sola richiesta biometrica.
    extensions: { prf: { eval: { first: prfSalt } } },
  } });
  if (!cred) throw new Error('Creazione annullata.');
  const ext = cred.getClientExtensionResults?.().prf;
  if (ext?.enabled === false) throw new Error(UNSUPPORTED);
  const credId = new Uint8Array(cred.rawId), credB64 = b64(credId);
  const k = await wrapKey(ext?.results?.first || await prfSecret(credId, prfSalt), credB64);
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(credB64) }, k, enc.encode(passphrase));
  await db.set(KEY, { v: 1, credId: credB64, prfSalt: b64(prfSalt), iv: b64(iv), ct: b64(ct) });
}

// Restituisce la passphrase dopo Face ID. Lancia se annullato o se la passkey non è più valida.
export async function passphrase(rec) {
  if (!rec) throw new Error('Face ID non è attivo.');
  const k = await wrapKey(await prfSecret(unb64(rec.credId), unb64(rec.prfSalt)), rec.credId);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv), additionalData: aad(rec.credId) }, k, unb64(rec.ct));
  return dec.decode(pt);
}
