// Sincronizzazione con un repository GitHub PRIVATO tramite la Contents API.
// Su GitHub finisce solo la busta cifrata: senza passphrase è illeggibile.
import * as vault from './vault.js';
import { utf8ToB64, b64ToUtf8, unb64 } from './crypto.js';

const API = 'https://api.github.com';

function url(cfg, file = cfg.path || 'data/vault.json') {
  const path = file.split('/').map(encodeURIComponent).join('/');
  return `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}`;
}
function headers(cfg, extra = {}) {
  return { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...extra };
}
async function explain(r) {
  if (r.status === 401) return 'Token non valido o scaduto.';
  if (r.status === 403) return 'Il token non ha il permesso "Contents: read and write" su questo repository.';
  if (r.status === 404) return 'Repository non trovato: controlla nome utente, nome del repo e che il token lo includa.';
  let msg = ''; try { msg = (await r.json()).message; } catch { }
  return `GitHub ha risposto ${r.status}${msg ? ': ' + msg : ''}`;
}

export async function pull(cfg) {
  const r = await fetch(url(cfg), { headers: headers(cfg), cache: 'no-store' });
  if (r.status === 404) {
    // 404 può voler dire "file non ancora creato" oppure "repo inesistente": verifico il repo.
    const repo = await fetch(`${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`, { headers: headers(cfg), cache: 'no-store' });
    if (!repo.ok) throw new Error(await explain(repo));
    const info = await repo.json();
    if (!info.private) throw new Error('Il repository è pubblico. Rendilo privato prima di sincronizzare.');
    return null;
  }
  if (!r.ok) throw new Error(await explain(r));
  const j = await r.json();
  let text;
  if (j.content) text = b64ToUtf8(j.content.replace(/\s/g, ''));
  else {
    const raw = await fetch(url(cfg), { headers: headers(cfg, { Accept: 'application/vnd.github.raw' }), cache: 'no-store' });
    if (!raw.ok) throw new Error(await explain(raw));
    text = await raw.text();
  }
  const env = JSON.parse(text);
  if (env.app !== 'ritmo') throw new Error('Il file su GitHub non è un archivio di questa app.');
  return { sha: j.sha, env };
}

async function push(cfg, env, sha) {
  const body = { message: 'update', content: utf8ToB64(JSON.stringify(env)), ...(sha ? { sha } : {}) };
  const r = await fetch(url(cfg), { method: 'PUT', headers: headers(cfg, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) { const e = new Error('conflict'); e.conflict = true; throw e; }
  if (!r.ok) throw new Error(await explain(r));
  return (await r.json()).content.sha;
}

// askPass: funzione async che chiede la passphrase quando il file remoto usa una chiave diversa.
// Restituisce gli errori dei file (voce e illustrazioni): i dati sono comunque sincronizzati.
// Una sola sync alla volta: se ne chiedono un'altra mentre gira (il caricamento dei file può durare minuti),
// la rifaccio subito dopo invece di farne due in parallelo che si pestano i piedi su GitHub.
let running = null, again = false;
export function syncNow(askPass) {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      let errs;
      do { again = false; errs = await syncOnce(askPass); } while (again);
      return errs;
    } finally { running = null; }
  })();
  return running;
}
async function syncOnce(askPass) {
  const local = await vault.getLocal();
  const cfg = local.sync;
  if (!cfg?.token) throw new Error('Sincronizzazione non configurata.');
  await registerMedia(local);
  await syncData(cfg, askPass);
  try { return await syncMedia(cfg); } catch (e) { return [e.message]; }
}

async function syncData(cfg, askPass) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const remote = await pull(cfg);
    if (remote) {
      const known = vault.keyFor(remote.env.kdf.salt, remote.env.kdf.iter);
      let remoteData;
      if (known) remoteData = await vault.openEnvelope(remote.env, known);
      else {
        const pass = await askPass();
        if (!pass) throw new Error('Sincronizzazione annullata.');
        const k = await vault.keyForEnvelope(remote.env, pass).catch(() => { throw new Error('Passphrase errata per i dati su GitHub.'); });
        remoteData = await vault.openEnvelope(remote.env, k);
        // Vince la passphrase impostata più di recente: se è quella remota la adotto, altrimenti tengo la mia.
        if ((remote.env.keyDate || 0) > vault.currentKeyDate()) await vault.rekey(k, unb64(remote.env.kdf.salt), remote.env.kdf.iter, remote.env.keyDate);
      }
      await vault.mergeIn(remoteData);
    }
    try {
      await push(cfg, await vault.envelope(), remote?.sha);
      await vault.setLocal({ ...(await vault.getLocal()), lastSync: Date.now() });
      return;
    } catch (e) {
      if (!e.conflict || attempt === 1) throw e;
    }
  }
}

// ---------- File: voce personale e illustrazioni ----------
// Ogni file va in media/<id>.json nel repository privato, cifrato come sul dispositivo (AES-GCM con la chiave
// della passphrase). L'elenco dei file è la collezione "media" dell'archivio, unita record per record:
// un file importato su un dispositivo arriva sugli altri, uno eliminato sparisce da tutti.
const MEDIA_DIR = 'media';
const mediaPath = id => `${MEDIA_DIR}/${id}.json`;
const KINDS = { audio: 'voice', img: 'illus' };

// I file importati prima della v5 non hanno ancora un record: lo creo, così partono anche loro.
async function registerMedia(local) {
  const known = new Set(vault.listAll('media').map(r => r.id));
  for (const [kind, key] of Object.entries(KINDS)) {
    for (const x of local[key] || []) {
      if (!known.has(x.id)) await vault.put('media', { ...x, kind });
    }
  }
}

async function listRemote(cfg) {
  const r = await fetch(url(cfg, MEDIA_DIR), { headers: headers(cfg), cache: 'no-store' });
  if (r.status === 404) return {};
  if (!r.ok) throw new Error(await explain(r));
  const out = {};
  for (const f of await r.json()) if (f.type === 'file' && f.name.endsWith('.json')) out[f.name.slice(0, -5)] = f.sha;
  return out;
}
async function putFile(cfg, file, text, sha) {
  const content = utf8ToB64(text);
  for (let attempt = 0; ; attempt++) {
    const body = { message: 'media', content, ...(sha ? { sha } : {}) };
    const r = await fetch(url(cfg, file), { method: 'PUT', headers: headers(cfg, { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    if (r.ok) return;
    // Il file è cambiato su GitHub nel frattempo (un altro dispositivo): prendo la versione attuale e riprovo una volta.
    if ((r.status === 409 || r.status === 422) && attempt === 0) { sha = await currentSha(cfg, file); continue; }
    throw new Error(await explain(r));
  }
}
async function currentSha(cfg, file) {
  const r = await fetch(url(cfg, file), { headers: headers(cfg), cache: 'no-store' });
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(await explain(r));
  return (await r.json()).sha;
}
async function getRaw(cfg, file) {
  const r = await fetch(url(cfg, file), { headers: headers(cfg, { Accept: 'application/vnd.github.raw' }), cache: 'no-store' });
  if (!r.ok) throw new Error(await explain(r));
  return r.text();
}
async function deleteFile(cfg, file, sha) {
  const r = await fetch(url(cfg, file), { method: 'DELETE', headers: headers(cfg, { 'Content-Type': 'application/json' }), body: JSON.stringify({ message: 'media', sha }) });
  if (!r.ok && r.status !== 404) throw new Error(await explain(r));
}

async function syncMedia(cfg) {
  const local = await vault.getLocal();
  const up = { ...(local.mediaUp || {}) };
  const lists = { voice: [...(local.voice || [])], illus: [...(local.illus || [])] };
  const remote = await listRemote(cfg);
  const errors = [];
  const has = (key, id) => lists[key].some(x => x.id === id);
  const drop = async (kind, id) => {
    await (kind === 'audio' ? vault.deleteAudio(id) : vault.deleteImage(id));
    lists[KINDS[kind]] = lists[KINDS[kind]].filter(x => x.id !== id);
  };
  // Prima le cancellazioni, poi i file vivi: un'illustrazione sostituita lascia il posto alla nuova.
  const recs = vault.listAll('media').sort((a, b) => (b.deleted ? 1 : 0) - (a.deleted ? 1 : 0));
  for (const r of recs) {
    try {
      if (r.deleted) {
        for (const kind of Object.keys(KINDS)) if (has(KINDS[kind], r.id)) await drop(kind, r.id);
        if (remote[r.id]) await deleteFile(cfg, mediaPath(r.id), remote[r.id]);
        delete up[r.id];
        continue;
      }
      const key = KINDS[r.kind];
      if (!key) continue;
      if (has(key, r.id)) {
        if (!up[r.id] || !remote[r.id]) {
          const p = await vault.exportBlob(r.kind, r.id);
          if (p) { await putFile(cfg, mediaPath(r.id), JSON.stringify(p), remote[r.id]); up[r.id] = true; }
        }
      } else if (remote[r.id]) {
        if (!(await vault.importBlob(JSON.parse(await getRaw(cfg, mediaPath(r.id)))))) continue;
        const item = { id: r.id, name: r.name, type: r.type, size: r.size };
        if (r.kind === 'audio') lists.voice.push({ ...item, event: r.event });
        else {
          // Due dispositivi hanno importato la stessa tavola: tiene la più recente.
          const same = lists.illus.filter(x => x.tech === r.tech);
          if (same.some(o => (vault.getRec('media', o.id)?.updatedAt || 0) > (r.updatedAt || 0))) {
            await vault.deleteImage(r.id); await vault.remove('media', r.id); continue;
          }
          for (const o of same) { await drop('img', o.id); await vault.remove('media', o.id); }
          lists.illus.push({ ...item, tech: r.tech });
        }
        up[r.id] = true;
      }
    } catch (e) { errors.push(`${r.name || r.id}: ${e.message}`); }
  }
  await vault.setLocal({ ...(await vault.getLocal()), voice: lists.voice, illus: lists.illus, mediaUp: up });
  return errors;
}

// Primo avvio su un nuovo dispositivo: scarica e apre l'archivio da GitHub.
export async function restoreFromGitHub(cfg, passphrase) {
  const remote = await pull(cfg);
  if (!remote) throw new Error('Su GitHub non c\'è ancora nessun archivio da ripristinare.');
  await vault.adoptEnvelope(remote.env, passphrase).catch(e => { throw new Error(e.name === 'OperationError' ? 'Passphrase errata.' : e.message); });
  await vault.setLocal({ sync: cfg, lastSync: Date.now() });
}

export async function configured() { return !!(await vault.getLocal()).sync?.token; }
