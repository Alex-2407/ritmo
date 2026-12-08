// Sincronizzazione con un repository GitHub PRIVATO tramite la Contents API.
// Su GitHub finisce solo la busta cifrata: senza passphrase è illeggibile.
import * as vault from './vault.js';
import { utf8ToB64, b64ToUtf8, unb64 } from './crypto.js';

const API = 'https://api.github.com';

function url(cfg) {
  const path = (cfg.path || 'data/vault.json').split('/').map(encodeURIComponent).join('/');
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
export async function syncNow(askPass) {
  const local = await vault.getLocal();
  const cfg = local.sync;
  if (!cfg?.token) throw new Error('Sincronizzazione non configurata.');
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

// Primo avvio su un nuovo dispositivo: scarica e apre l'archivio da GitHub.
export async function restoreFromGitHub(cfg, passphrase) {
  const remote = await pull(cfg);
  if (!remote) throw new Error('Su GitHub non c\'è ancora nessun archivio da ripristinare.');
  await vault.adoptEnvelope(remote.env, passphrase).catch(e => { throw new Error(e.name === 'OperationError' ? 'Passphrase errata.' : e.message); });
  await vault.setLocal({ sync: cfg, lastSync: Date.now() });
}

export async function configured() { return !!(await vault.getLocal()).sync?.token; }
