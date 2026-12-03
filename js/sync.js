// Sync every figure, folder and image with a secret GitHub Gist (same idea as the Planner app):
// the token and the Gist id stay in this browser; the Gist holds one index file with all the
// figures, and a second secret Gist with one text file per image (named by its hash). Works in local mode (diagrams/ + assets/ on disk) and
// in the browser (localStorage + IndexedDB). Newest version of each figure wins; deletions
// and moves travel as tombstones.
import { S, on, emit, toast } from './state.js';
import * as io from './io.js';
import { isFileSrc, putStored, hasStored, srcFor } from './assets.js';

const K = { token: 'ds.gist.token', id: 'ds.gist.id', at: 'ds.gist.at', known: 'ds.gist.known', knownDirs: 'ds.gist.knownDirs' };
const INDEX = 'diagram-studio.json';
const API = 'https://api.github.com/gists';
const ls = k => localStorage.getItem(k);
const lj = (k, d) => { try { return JSON.parse(ls(k)) ?? d; } catch { return d; } };

export const cfg = () => ({ token: ls(K.token) || '', id: ls(K.id) || '' });
export const configured = () => !!(cfg().token && cfg().id);
export const plannerToken = () => ls('p_token') || '';
export const gistUrl = () => cfg().id ? 'https://gist.github.com/' + cfg().id : '';
export const lastSync = () => Number(ls(K.at) || 0);
export function parseGistId(v) { const m = String(v || '').match(/([0-9a-f]{20,})\/?\s*$/i); return m ? m[1] : String(v || '').trim(); }

export const status = { state: configured() ? 'idle' : 'off', msg: '', figures: 0, images: 0 };
function setStatus(state, msg = '') { Object.assign(status, { state, msg }); emit('sync-status', status); }

const hdr = token => ({ Authorization: 'token ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' });
async function gh(method, url, body) {
  const r = await fetch(url, { method, headers: hdr(cfg().token), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (r.status === 401) throw new Error('Token no válido o caducado');
  if (r.status === 404) throw new Error('No encuentro el Gist (revisa el ID y que el token tenga permiso «gist»)');
  if (!r.ok) throw new Error('GitHub ' + r.status + ': ' + (await r.text()).slice(0, 160));
  return r.status === 204 ? null : r.json();
}
async function fileText(f) { return f.truncated ? (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content; }

// ---------- connect / create / disconnect ----------
export async function connect(token, id) {
  localStorage.setItem(K.token, token.trim());
  id = parseGistId(id);
  if (!id) {
    const g = await gh('POST', API, { description: 'Diagram Studio · figures', public: false, files: { [INDEX]: { content: JSON.stringify(emptyIndex(), null, 1) } } });
    id = g.id;
  } else await gh('GET', `${API}/${id}`);
  localStorage.setItem(K.id, id);
  localStorage.removeItem(K.at); localStorage.removeItem(K.known); localStorage.removeItem(K.knownDirs);
  setStatus('idle');
  return id;
}
export function disconnect() { for (const k of Object.values(K)) localStorage.removeItem(k); setStatus('off'); }

const emptyIndex = () => ({ app: 'Diagram Studio', format: 1, assetsGist: '', savedAt: 0, folders: [], figures: {}, deleted: {}, deletedFolders: {}, assets: {} });

// ---------- this device ----------
const cache = new Map(); // local mode: name -> { mtime, doc }
async function readHere() {
  await io.saveNow();
  const figures = {};
  const tree = await io.listTree();
  if (S.mode === 'local') {
    for (const f of tree.files) {
      const c = cache.get(f.name);
      if (c && c.mtime === f.mtime) { figures[f.name] = { doc: c.doc, updated: Math.round(f.mtime) }; continue; }
      const r = await fetch('api/diagrams/' + encodeURIComponent(f.name), { cache: 'no-store' });
      if (!r.ok) continue;
      const doc = await r.json();
      cache.set(f.name, { mtime: f.mtime, doc });
      figures[f.name] = { doc, updated: Math.round(f.mtime) };
    }
  } else {
    for (const [k, v] of Object.entries(lj('ds.docs', {}))) figures[k] = { doc: v.doc, updated: v.updated || 0 };
  }
  return { figures, folders: tree.folders };
}
async function writeFigure(name, doc, updated) {
  if (S.mode === 'local') {
    const txt = JSON.stringify(doc, null, 2);
    const r = await fetch('api/diagrams/' + encodeURIComponent(name), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: txt });
    if (!r.ok) throw new Error('No se pudo escribir ' + name);
    cache.delete(name);
  } else {
    const docs = lj('ds.docs', {});
    docs[name] = { doc, updated };
    localStorage.setItem('ds.docs', JSON.stringify(docs));
  }
}
async function makeDir(name) {
  if (S.mode === 'local') await fetch('api/folders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
  else { const f = new Set(lj('ds.folders', [])); f.add(name); localStorage.setItem('ds.folders', JSON.stringify([...f])); }
}

// images available on this device
const present = new Set();
async function haveAsset(p) {
  if (S.mode !== 'local') return hasStored(p);
  if (present.has(p)) return true;
  try { const r = await fetch(p, { method: 'HEAD', cache: 'no-store' }); if (r.ok) { present.add(p); return true; } } catch { /* */ }
  return false;
}
async function readAsset(p) {
  const b = await (await fetch(S.mode === 'local' ? p : srcFor(p))).blob();
  return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
}
async function writeAsset(p, dataUrl) {
  if (S.mode === 'local') {
    const r = await fetch('api/assets/' + encodeURIComponent(p), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: dataUrl }) });
    if (!r.ok) throw new Error('No se pudo guardar la imagen ' + p);
    present.add(p);
  } else await putStored(p, dataUrl);
}
async function sha(s) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const srcsOf = doc => (doc?.nodes || []).map(n => n.src).filter(isFileSrc);

// ---------- the sync itself ----------
let running = null, again = false;
export function syncNow(opts) {
  if (!configured()) return Promise.resolve(false);
  if (running) { again = true; return running; }
  running = doSync(opts).finally(() => { running = null; if (again) { again = false; syncNow(); } });
  return running;
}

async function doSync({ uploadHere } = {}) {
  setStatus('busy', 'Sincronizando…');
  try {
    const gist = await gh('GET', `${API}/${cfg().id}`);
    const f = gist.files[INDEX];
    const remote = { ...emptyIndex(), ...(f ? JSON.parse(await fileText(f) || '{}') : {}) };
    const here = await readHere();
    const first = !lastSync();
    const now = Date.now();

    // first time on a device that already has figures while the Gist has some too: ask what to do
    if (first && uploadHere === undefined && Object.keys(remote.figures).length && Object.keys(here.figures).length) {
      setStatus('ask'); emit('sync-ask', { here: Object.keys(here.figures).length, there: Object.keys(remote.figures).length });
      return false;
    }
    if (first && uploadHere === false) { here.figures = {}; here.folders = []; }

    // tombstones: what was here at the last sync and is gone now was deleted or moved here
    const tombs = { ...remote.deleted }, dirTombs = { ...remote.deletedFolders };
    for (const p of lj(K.known, [])) if (!here.figures[p]) tombs[p] = Math.max(tombs[p] || 0, now);
    for (const d of lj(K.knownDirs, [])) if (!here.folders.includes(d)) dirTombs[d] = Math.max(dirTombs[d] || 0, now);

    // newest wins, figure by figure
    const merged = {}, toWrite = [], toDrop = [];
    for (const p of new Set([...Object.keys(here.figures), ...Object.keys(remote.figures)])) {
      const L = here.figures[p], R = remote.figures[p];
      const same = L && R && JSON.stringify(L.doc) === JSON.stringify(R.doc);
      const pick = !R ? L : !L ? R : same ? { doc: L.doc, updated: Math.max(L.updated, R.updated) } : (L.updated >= R.updated ? L : R);
      if (tombs[p] && tombs[p] >= pick.updated) { if (L) toDrop.push(p); continue; }
      delete tombs[p];
      merged[p] = pick;
      if (R && pick === R && (!L || !same)) toWrite.push(p);
      if (R && !L) toWrite.push(p);
    }
    const write = [...new Set(toWrite)];
    const allDirs = new Set([...here.folders, ...remote.folders]);
    for (const p of Object.keys(merged)) { const parts = p.split('/'); for (let i = 1; i < parts.length; i++) allDirs.add(parts.slice(0, i).join('/')); }
    const folders = [...allDirs].filter(d => {
      if (!dirTombs[d]) return true;
      if (Object.keys(merged).some(p => p.startsWith(d + '/'))) { delete dirTombs[d]; return true; }
      return false;
    }).sort();

    // images live in a second Gist so that reading the index stays light; file names are hashes
    const assets = { ...remote.assets };
    let imgGist = remote.assetsGist || '';
    const owner = gist.owner?.login;
    const used = new Set(Object.values(merged).flatMap(m => srcsOf(m.doc)));
    const known = new Set(Object.values(assets).map(a => a.file));
    const upload = {};
    let pending = 0;
    const flush = async () => {
      if (!pending) return;
      if (!imgGist) imgGist = (await gh('POST', API, { description: 'Diagram Studio · images', public: false, files: { ...upload } })).id;
      else await gh('PATCH', `${API}/${imgGist}`, { files: { ...upload } });
      for (const k in upload) delete upload[k];
      pending = 0;
    };
    for (const p of used) {
      if (assets[p] || !(await haveAsset(p))) continue;
      setStatus('busy', 'Subiendo imágenes…');
      const data = await readAsset(p), hash = await sha(data), file = 'img-' + hash.slice(0, 20) + '.txt';
      assets[p] = { file, hash, size: data.length };
      if (!known.has(file)) { upload[file] = { content: data }; pending += data.length; known.add(file); }
      if (pending > 4e6) await flush();
    }
    await flush();
    for (const p of used) {
      if (!assets[p] || !imgGist || !owner || await haveAsset(p)) continue;
      setStatus('busy', 'Bajando imágenes…');
      const r = await fetch(`https://gist.githubusercontent.com/${owner}/${imgGist}/raw/${assets[p].file}`);
      if (r.ok) await writeAsset(p, (await r.text()).trim());
    }
    for (const p of Object.keys(assets)) if (!used.has(p)) delete assets[p];
    const keepFiles = new Set(Object.values(assets).map(a => a.file));
    const removeFiles = [...new Set(Object.values(remote.assets).map(a => a.file))].filter(n => !keepFiles.has(n));
    if (removeFiles.length && imgGist) { try { await gh('PATCH', `${API}/${imgGist}`, { files: Object.fromEntries(removeFiles.map(n => [n, null])) }); } catch { /* next time */ } }

    // this device
    for (const d of folders) if (!here.folders.includes(d)) await makeDir(d);
    for (const p of write) await writeFigure(p, merged[p].doc, merged[p].updated);
    for (const p of toDrop) { try { await io.removeItem(p); } catch { /* */ } }
    for (const d of here.folders) if (!folders.includes(d)) { try { await io.removeItem(d); } catch { /* not empty: keep it */ } }

    // the Gist (only when something differs)
    const figuresOut = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
    const next = { app: 'Diagram Studio', format: 1, assetsGist: imgGist, folders, figures: figuresOut, deleted: prune(tombs, now), deletedFolders: prune(dirTombs, now), assets };
    const E = emptyIndex();
    const unchanged = ['assetsGist', 'folders', 'figures', 'deleted', 'deletedFolders', 'assets'].every(k => JSON.stringify(next[k]) === JSON.stringify(remote[k] ?? E[k]));
    if (!unchanged || !f) {
      const files = { [INDEX]: { content: JSON.stringify({ ...next, savedAt: now }) } };
      await gh('PATCH', `${API}/${cfg().id}`, { files });
    }

    localStorage.setItem(K.known, JSON.stringify(Object.keys(merged)));
    localStorage.setItem(K.knownDirs, JSON.stringify(folders));
    localStorage.setItem(K.at, String(Date.now()));
    Object.assign(status, { figures: Object.keys(merged).length, images: Object.keys(assets).length });

    // refresh what is on screen
    if (write.length || toDrop.length || folders.length !== here.folders.length) emit('list');
    if (S.ref && write.includes(S.ref.name) && (S.ref.type === 'local' || S.ref.type === 'browser')) {
      io.addVersion('antes de sincronizar');
      io.loadInto(merged[S.ref.name].doc, S.ref, { keepHistory: true });
      emit('change-external');
      toast('Figura actualizada desde el Gist · ⌘Z para deshacer');
    } else if (S.ref && toDrop.includes(S.ref.name)) emit('sync-lost-current');
    else if (S.mode !== 'local' && used.size) emit('render');
    setStatus('ok');
    return true;
  } catch (e) {
    setStatus('err', e.message);
    return false;
  }
}
function prune(t, now) { return Object.fromEntries(Object.entries(t).filter(([, v]) => now - v < 180 * 864e5)); }

// ---------- automatic sync ----------
let timer = 0;
on('change', () => { if (configured()) { clearTimeout(timer); timer = setTimeout(syncNow, 4000); if (status.state !== 'busy') setStatus('pending'); } });
on('list', () => { if (configured() && !running) { clearTimeout(timer); timer = setTimeout(syncNow, 4000); } });
addEventListener('focus', () => { if (configured() && Date.now() - lastSync() > 20_000) syncNow(); });
document.addEventListener('visibilitychange', () => {
  if (!configured()) return;
  if (document.visibilityState === 'hidden') { clearTimeout(timer); syncNow(); }
  else if (Date.now() - lastSync() > 20_000) syncNow();
});
setInterval(() => { if (configured() && document.visibilityState === 'visible' && Date.now() - lastSync() > 120_000) syncNow(); }, 30_000);
