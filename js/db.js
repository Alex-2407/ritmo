// Archivio chiave/valore su IndexedDB. Contiene solo buste cifrate.
let dbp;
function open() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('ritmo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction('kv', mode);
    const req = fn(t.objectStore('kv'));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const get = k => tx('readonly', st => st.get(k));
export const set = (k, v) => tx('readwrite', st => st.put(v, k));
export const del = k => tx('readwrite', st => st.delete(k));
export const clearAll = () => tx('readwrite', st => st.clear());
// Tutto o niente: o finiscono scritte tutte le coppie [chiave, valore], o nessuna.
export const setMany = entries => tx('readwrite', st => { let r; for (const [k, v] of entries) r = st.put(v, k); return r; });

// Chiede al browser di non cancellare i dati sotto pressione di spazio.
export async function persistStorage() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
