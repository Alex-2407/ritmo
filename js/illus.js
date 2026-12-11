// Illustrazioni delle tecniche, importate dall'utente. Cifrate con la passphrase; con la sync attiva viaggiano
// cifrate nel repository privato, mai nel codice pubblico dell'app. Nome del file: <id-tecnica>.<ext>, es. squeeze.webp.
// Una sola immagine per tecnica: importarne un'altra con lo stesso nome la sostituisce.
import * as V from './vault.js';
import { TECHNIQUES } from './techniques.js';

export const IMG_MAX_BYTES = 4 * 1024 * 1024;
const TYPES = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', avif: 'image/avif' };
const TECH_IDS = new Set(TECHNIQUES.map(t => t.id));

export function techFromName(name) {
  const m = /^([a-z0-9-]+)\.(webp|png|jpe?g|avif)$/i.exec(String(name).trim());
  const id = m?.[1].toLowerCase();
  return TECH_IDS.has(id) ? { id, type: TYPES[m[2].toLowerCase()] } : null;
}
export const listIllus = async () => (await V.getLocal()).illus || [];

export async function importIllus(files) {
  const local = await V.getLocal();
  let list = local.illus || [];
  const done = [], skipped = [];
  for (const f of files) {
    const t = techFromName(f.name);
    if (!t) { skipped.push(`${f.name}: nome non valido`); continue; }
    if (f.size > IMG_MAX_BYTES) { skipped.push(`${f.name}: più di 4 MB`); continue; }
    const bytes = await f.arrayBuffer();
    if (!looksLikeImage(new Uint8Array(bytes.slice(0, 64)))) { skipped.push(`${f.name}: non è un'immagine`); continue; }
    const old = list.find(x => x.tech === t.id);
    const id = `${t.id}-${crypto.randomUUID()}`;
    await V.writeImage(id, bytes);
    const item = { id, tech: t.id, name: f.name.slice(0, 80), type: t.type, size: f.size };
    list = [...list.filter(x => x.tech !== t.id), item];
    await V.setLocal({ ...(await V.getLocal()), illus: list });
    await V.put('media', { ...item, kind: 'img' });
    if (old) { await V.deleteImage(old.id); await V.remove('media', old.id); } // la vecchia sparisce solo quando la nuova è al sicuro
    done.push(f.name);
  }
  return { done, skipped };
}
// Firme dei formati accettati: un file rinominato che non è un'immagine viene scartato.
function looksLikeImage(b) {
  const ascii = (o, s) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  // AVIF: scatola ftyp con avif o avis tra i brand (principale o compatibili).
  const avif = ascii(4, 'ftyp') && Array.from({ length: 12 }, (_, k) => 8 + k * 4).some(o => ascii(o, 'avif') || ascii(o, 'avis'));
  return (b[0] === 0x89 && ascii(1, 'PNG')) || (b[0] === 0xff && b[1] === 0xd8) || (ascii(0, 'RIFF') && ascii(8, 'WEBP')) || avif;
}
export async function removeIllus(id) {
  const local = await V.getLocal();
  await V.deleteImage(id);
  await V.setLocal({ ...local, illus: (local.illus || []).filter(x => x.id !== id) });
  await V.remove('media', id);
}
// URL temporaneo dell'immagine di una tecnica (o null). Chi lo usa deve chiamare URL.revokeObjectURL.
export async function illusUrl(techId) {
  const x = (await listIllus()).find(i => i.tech === techId);
  if (!x) return null;
  try { return URL.createObjectURL(new Blob([await V.readImage(x.id)], { type: x.type })); } catch { return null; }
}
