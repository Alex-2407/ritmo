// Cifratura lato client: PBKDF2-SHA256 (600.000 iterazioni) -> AES-256-GCM.
// La chiave derivata non è estraibile e vive solo in memoria finché l'app è sbloccata.

const enc = new TextEncoder();
const dec = new TextDecoder();
export const KDF_ITER = 600000;

export function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const utf8ToB64 = str => b64(enc.encode(str));
export const b64ToUtf8 = str => dec.decode(unb64(str));

export const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));

export async function deriveKey(passphrase, salt, iterations = KDF_ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJSON(key, obj, aad) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptJSON(key, { iv, ct }, aad) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(aad) }, key, unb64(ct));
  return JSON.parse(dec.decode(pt));
}

// I parametri KDF entrano nell'AAD: se qualcuno li altera nel file, la decifratura fallisce.
export const vaultAAD = kdf => `ritmo/v1/${kdf.alg}/${kdf.iter}/${kdf.salt}`;

// Byte grezzi (file audio della voce personale): stesso AES-GCM, IV casuale, AAD a scelta di chi chiama.
export async function encryptBytes(key, bytes, aad) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, bytes);
  return { iv: b64(iv), ct };
}
export async function decryptBytes(key, { iv, ct }, aad) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(aad) }, key, ct);
}
