// Sync every figure, folder and image with a secret GitHub Gist (same idea as the Planner app):
// the token and the Gist id stay in this browser. The Gist holds one JSON file per figure
// (folders joined with "__"), an index (diagram-studio.json), the current selection (_selection.json)
// and instructions for AI agents (_instructions.md), so an agent with GitHub's MCP (gists tools) can
// edit figures directly; a second secret Gist keeps one text file per image (named by its hash). Works in local mode (diagrams/ + assets/ on disk) and
// in the browser (localStorage + IndexedDB). Newest version of each figure wins; deletions
// and moves travel as tombstones.
import { S, on, emit, toast } from './state.js';
import * as io from './io.js';
import { isFileSrc, putStored, hasStored, srcFor, remember } from './assets.js';
import { extractJson } from './model.js';
import { compactJson } from './prompt.js';

const K = { token: 'ds.gist.token', id: 'ds.gist.id', at: 'ds.gist.at', known: 'ds.gist.known', knownDirs: 'ds.gist.knownDirs' };
const INDEX = 'diagram-studio.json', SEL = '_selection.json', INSTR = '_instructions.md';
const RESERVED = new Set([INDEX, SEL]);
const figFile = p => p.split('/').join('__');                 // "Chapter 2/fig.json" -> "Chapter 2__fig.json"
const pathOf = f => f.split('__').join('/');
const API = 'https://api.github.com/gists';
const ls = k => localStorage.getItem(k);
const lj = (k, d) => { try { return JSON.parse(ls(k)) ?? d; } catch { return d; } };

export const cfg = () => ({ token: ls(K.token) || '', id: ls(K.id) || '' });
export const configured = () => !!(cfg().token && cfg().id);
export const gistUrl = () => cfg().id ? 'https://gist.github.com/' + cfg().id : '';
export const lastSync = () => Number(ls(K.at) || 0);
export function parseGistId(v) { const m = String(v || '').match(/([0-9a-f]{20,})\/?\s*$/i); return m ? m[1] : String(v || '').trim(); }

export const status = { state: configured() ? 'idle' : 'off', msg: '', figures: 0, images: 0 };
function setStatus(state, msg = '') { Object.assign(status, { state, msg }); emit('sync-status', status); }

const hdr = token => ({ Authorization: 'token ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' });
// GitHub allows 5000 API calls an hour per account. Reading a Gist that has not changed costs nothing
// (conditional request answered with 304), and when the limit is reached we stop until it resets.
const PAUSE = 'ds.gist.pauseUntil';
const etags = {}, cached = {};
export const quota = { remaining: null, reset: 0 };
function noteQuota(r) {
  const rem = r.headers.get('x-ratelimit-remaining'), reset = r.headers.get('x-ratelimit-reset');
  if (rem != null) Object.assign(quota, { remaining: Number(rem), reset: Number(reset) * 1000 || 0 });
}
async function gh(method, url, body) {
  const pause = Number(localStorage.getItem(PAUSE) || 0);
  if (Date.now() < pause) throw new Error(L(`Límite de GitHub alcanzado: se reintenta a las ${hhmm(pause)}`, `GitHub limit reached: retrying at ${hhmm(pause)}`));
  const headers = hdr(cfg().token);
  if (method === 'GET' && etags[url] && cached[url]) headers['If-None-Match'] = etags[url];
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  noteQuota(r);
  if (r.status === 304 && cached[url]) return structuredClone(cached[url]);
  const limitBody = (r.status === 403 || r.status === 429) ? await r.clone().text().catch(() => '') : '';
  if ((r.status === 403 || r.status === 429) && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after') || /rate limit/i.test(limitBody))) {
    const until = r.headers.get('retry-after') ? Date.now() + Number(r.headers.get('retry-after')) * 1000 : (Number(r.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + 15 * 60e3);
    localStorage.setItem(PAUSE, String(until));
    throw new Error(L(`Límite de GitHub alcanzado: se reintenta a las ${hhmm(until)}. Tus cambios están guardados aquí.`, `GitHub limit reached: retrying at ${hhmm(until)}. Your changes are saved here.`));
  }
  if (method !== 'GET') { for (const k in etags) delete etags[k]; }
  if (r.status === 401) throw new Error('Token no válido o caducado');
  if (r.status === 404) throw new Error('No encuentro el Gist (revisa el ID y que el token tenga permiso «gist»)');
  if (!r.ok) throw new Error('GitHub ' + r.status + ': ' + (await r.text()).slice(0, 160));
  if (r.status === 204) return null;
  const json = await r.json();
  if (method === 'GET' && r.headers.get('etag')) { etags[url] = r.headers.get('etag'); cached[url] = structuredClone(json); }
  return json;
}
const hhmm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

const emptyIndex = () => ({ app: 'Diagram Studio', format: 2, assetsGist: '', savedAt: 0, folders: [], figures: {}, deleted: {}, deletedFolders: {}, assets: {} });

// ---------- this device ----------
const cache = new Map(); // local mode: name -> { mtime, doc }
async function readHere() {
  await io.saveNow();
  const figures = {}, broken = new Set();   // broken: empty or unreadable here, so the Gist's copy is brought back
  const tree = await io.listTree();
  const ok = d => d && typeof d === 'object' && Array.isArray(d.nodes);
  if (S.mode === 'local') {
    for (const f of tree.files) {
      const c = cache.get(f.name);
      if (c && c.mtime === f.mtime) { figures[f.name] = { doc: c.doc, updated: Math.round(f.mtime) }; continue; }
      const r = await fetch('api/diagrams/' + encodeURIComponent(f.name), { cache: 'no-store' });
      if (!r.ok) continue;
      let doc = null;
      try { doc = JSON.parse(await r.text()); } catch { /* */ }
      if (!ok(doc)) { broken.add(f.name); continue; }
      cache.set(f.name, { mtime: f.mtime, doc });
      figures[f.name] = { doc, updated: Math.round(f.mtime) };
    }
  } else {
    for (const [k, v] of Object.entries(lj('ds.docs', {}))) { if (ok(v?.doc)) figures[k] = { doc: v.doc, updated: v.updated || 0 }; else broken.add(k); }
  }
  return { figures, folders: tree.folders, broken };
}
async function writeFigure(name, doc, updated) {
  if (!doc || typeof doc !== 'object') return;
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
    present.add(p); remember(p, dataUrl);
  } else await putStored(p, dataUrl);
}
async function sha(s) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const srcsOf = doc => (doc?.nodes || []).flatMap(n => [n.src, n.srcOriginal]).filter(isFileSrc);

// ---------- the sync itself ----------
let running = null, again = false;
let forceSel = false;   // the selection is uploaded only for "Ask the AI", or along with other changes
export function syncNow(opts) {
  if (!configured()) return Promise.resolve(false);
  if (opts?.sendSelection) forceSel = true;
  if (running) { again = true; return running; }
  running = doSync(opts).finally(() => { running = null; if (again) { again = false; syncNow(); } });
  return running;
}

async function doSync({ uploadHere } = {}) {
  setStatus('busy', 'Sincronizando…');
  try {
    const gist = await gh('GET', `${API}/${cfg().id}`);
    const listCut = !!gist.truncated || Object.keys(gist.files).length >= 300;
    if (listCut) {
      // past 300 files GitHub leaves some out of the list: fetch the app's own files by name
      for (const name of [INDEX, SEL, INSTR]) if (!gist.files[name]) {
        try { const r = await fetch(`https://gist.githubusercontent.com/${gist.owner?.login}/${cfg().id}/raw/${name}`, { cache: 'no-store' }); if (r.ok) gist.files[name] = { filename: name, truncated: false, content: await r.text() }; } catch { /* */ }
      }
      if (!gist.files[INDEX]) throw new Error(L('No se pudo leer el índice del Gist (más de 300 archivos). No se ha cambiado nada.', 'Could not read the Gist index (more than 300 files). Nothing was changed.'));
    }
    const f = gist.files[INDEX];
    const remote = { ...emptyIndex(), ...(f ? JSON.parse(await fileText(f) || '{}') : {}) };
    const here = await readHere();
    const first = !lastSync();
    const now = Date.now();
    const gistAt = Date.parse(gist.updated_at) || now;

    // figures in the Gist: one file each (format 2), or inside the index (format 1, older versions)
    const rFigs = {}, rFile = {}, external = [], badFiles = [];
    const tombs = { ...remote.deleted }, dirTombs = { ...remote.deletedFolders };
    const indexed = new Set(), unread = new Set();
    for (const [p, v] of Object.entries(remote.figures)) {
      if (v.doc) { rFigs[p] = { doc: v.doc, updated: v.updated }; continue; }
      indexed.add(v.file);
      let gf = gist.files[v.file];
      if (!gf && listCut) {
        // GitHub lists only the first 300 files of a Gist: read the others one by one, never take them as deleted
        try { const r = await fetch(`https://gist.githubusercontent.com/${gist.owner?.login}/${cfg().id}/raw/${encodeURIComponent(v.file)}`, { cache: 'no-store' }); if (r.ok) gf = gist.files[v.file] = { filename: v.file, truncated: false, content: await r.text() }; } catch { /* */ }
        if (!gf) { unread.add(p); continue; }
      }
      if (!gf) { tombs[p] = Math.max(tombs[p] || 0, gistAt); continue; }   // file removed in the Gist
      const text = await fileText(gf);
      rFile[p] = { file: v.file, text };
      let doc;
      try { doc = extractJson(text); } catch { badFiles.push(v.file); continue; }
      if (await canon(doc) === v.hash) rFigs[p] = { doc, updated: v.updated };
      else { rFigs[p] = { doc, updated: Math.max(v.updated + 1, gistAt) }; external.push(p); }   // edited outside the app
    }
    for (const [name, gf] of Object.entries(gist.files)) {   // new figure files written by an agent
      if (!name.endsWith('.json') || RESERVED.has(name) || indexed.has(name)) continue;
      const p = pathOf(name);
      if (rFigs[p]) continue;
      const text = await fileText(gf);
      rFile[p] = { file: name, text };
      try { rFigs[p] = { doc: extractJson(text), updated: gistAt }; external.push(p); delete tombs[p]; } catch { badFiles.push(name); }
    }
    const rawFigures = remote.format === 2 ? remote.figures : {};
    remote.figures = rFigs;

    // first time on a device that already has figures while the Gist has some too: ask what to do
    if (first && uploadHere === undefined && Object.keys(remote.figures).length && Object.keys(here.figures).length) {
      setStatus('ask'); emit('sync-ask', { here: Object.keys(here.figures).length, there: Object.keys(remote.figures).length });
      return false;
    }
    if (first && uploadHere === false) { here.figures = {}; here.folders = []; }

    // tombstones: what was here at the last sync and is gone now was deleted or moved here
    for (const p of lj(K.known, [])) if (!here.figures[p] && !here.broken.has(p)) tombs[p] = Math.max(tombs[p] || 0, now);
    for (const d of lj(K.knownDirs, [])) if (!here.folders.includes(d)) dirTombs[d] = Math.max(dirTombs[d] || 0, now);

    // newest wins, figure by figure
    const merged = {}, toWrite = [], toDrop = [];
    for (const p of new Set([...Object.keys(here.figures), ...Object.keys(remote.figures)])) {
      const L = here.figures[p], R = remote.figures[p];
      if (unread.has(p)) { if (L) merged[p] = L; continue; }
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
    let fetched = 0;
    for (const p of used) {
      // a pasted image (assets/img/<hash>.<ext>) missing from the index: its Gist file is img-<hash>.txt
      const h = !assets[p] && p.match(/^assets\/img\/([0-9a-f]{20})\.\w+$/)?.[1];
      if (h && imgGist && !(await haveAsset(p))) assets[p] = { file: `img-${h}.txt`, hash: '', size: 0, guessed: true };
      if (!assets[p] || !imgGist || !owner || await haveAsset(p)) continue;
      setStatus('busy', 'Bajando imágenes…');
      // no-store: a "not found" kept in the browser cache must not hide an image that is there now
      const r = await fetch(`https://gist.githubusercontent.com/${owner}/${imgGist}/raw/${assets[p].file}`, { cache: 'no-store' });
      if (r.ok) { const data = (await r.text()).trim(); await writeAsset(p, data); fetched++; if (assets[p].guessed) assets[p] = { file: assets[p].file, hash: await sha(data), size: data.length }; }
      else if (assets[p].guessed) delete assets[p];
    }
    // Sync never deletes image files from the Gist: a figure that looks empty or missing on one device
    // must not take its pictures away from the others. Unused ones go only through deleteImages() below.

    // this device
    for (const d of folders) if (!here.folders.includes(d)) await makeDir(d);
    for (const p of write) await writeFigure(p, merged[p].doc, merged[p].updated);
    for (const p of toDrop) { try { await io.removeItem(p); } catch { /* */ } }
    for (const d of here.folders) if (!folders.includes(d)) { try { await io.removeItem(d); } catch { /* not empty: keep it */ } }

    // the Gist: only the files that differ
    const files = {}, figuresOut = {};
    for (const p of unread) if (rawFigures[p]) figuresOut[p] = rawFigures[p];   // not read this time: left exactly as it is
    for (const p of Object.keys(merged).sort((a, b) => a.localeCompare(b))) {
      if (!merged[p].doc || unread.has(p)) continue;
      const text = compactJson(merged[p].doc) + '\n', file = figFile(p);
      figuresOut[p] = { file, updated: merged[p].updated, hash: await canon(JSON.parse(text)) };
      if (rFile[p]?.text !== text || rFile[p].file !== file) files[file] = { content: text };
      if (rFile[p] && rFile[p].file !== file) files[rFile[p].file] = null;
    }
    for (const [p, r] of Object.entries(rFile)) if (!merged[p] && gist.files[r.file]) files[r.file] = null;
    const sel = selectionText();
    const selChanged = sel && sel !== (gist.files[SEL] ? stripAt(await fileText(gist.files[SEL])) : '');
    if (!gist.files[INSTR] || await fileText(gist.files[INSTR]) !== INSTRUCTIONS) files[INSTR] = { content: INSTRUCTIONS };
    const next = { app: 'Diagram Studio', format: 2, assetsGist: imgGist, folders, figures: figuresOut, deleted: prune(tombs, now), deletedFolders: prune(dirTombs, now), assets };
    const E = emptyIndex();
    const sameIndex = remote.format === 2 && ['assetsGist', 'folders', 'deleted', 'deletedFolders', 'assets'].every(k => JSON.stringify(next[k]) === JSON.stringify(remote[k] ?? E[k]))
      && JSON.stringify(figuresOut) === JSON.stringify(Object.fromEntries(Object.entries(rawFigures).sort(([a], [b]) => a.localeCompare(b))));
    if (!sameIndex || !f) files[INDEX] = { content: JSON.stringify({ ...next, savedAt: now }, null, 1) };
    if (selChanged && (forceSel || Object.keys(files).length)) files[SEL] = { content: withAt(sel) };
    forceSel = false;
    if (Object.keys(files).length) await gh('PATCH', `${API}/${cfg().id}`, { files });
    lastSel = sel;
    if (external.length) toast(L(`${external.length} figura(s) cambiada(s) fuera de la app (Gist)`, `${external.length} figure(s) changed outside the app (Gist)`), 3500);
    const nFiles = Object.keys(gist.files).length;
    if (listCut || nFiles >= 280) toast(L(`Tu Gist tiene ${listCut ? '300 o más' : nFiles} archivos (GitHub solo lista 300): borra o junta figuras antiguas. No se pierde nada.`, `Your Gist has ${listCut ? '300 or more' : nFiles} files (GitHub only lists 300): delete or merge old figures. Nothing is lost.`), 8000);
    if (badFiles.length) toast(L(`JSON no válido en el Gist: ${badFiles.join(', ')} (se mantiene la versión de aquí)`, `Invalid JSON in the Gist: ${badFiles.join(', ')} (keeping the version here)`), 6000);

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
    if (fetched) emit('render');
    setStatus('ok');
    return true;
  } catch (e) {
    setStatus('err', e.message);
    return false;
  }
}
// ---------- unused images (opt-in clean-up, never automatic) ----------
// Only images that no figure anywhere uses are offered: the figures Gist must be read whole
// (fewer than 300 files, every figure readable) together with this device's figures, or nothing is offered.
// Copies on this device are kept, so an old version restored here uploads its image again.
const IMG_FILE = /^img-[0-9a-f]{8,40}\.txt$/;
async function scanImages() {
  if (!configured()) throw new Error(L('No hay Gist conectado.', 'No Gist connected.'));
  if (!(await syncNow())) throw new Error(status.msg || L('Sincroniza primero sin errores.', 'Sync first without errors.'));
  const gist = await gh('GET', `${API}/${cfg().id}`);
  if (gist.truncated || Object.keys(gist.files).length >= 300) throw new Error(L('El Gist tiene 300 archivos o más: GitHub no los lista todos y no se puede saber qué imágenes se usan. Borra o junta figuras antiguas primero.', 'The Gist has 300 files or more: GitHub does not list them all, so it is not possible to tell which images are used. Delete or merge old figures first.'));
  const f = gist.files[INDEX];
  if (!f) throw new Error(L('No se encuentra el índice del Gist.', 'The Gist index is missing.'));
  const index = { ...emptyIndex(), ...JSON.parse(await fileText(f) || '{}') };
  const imgGist = index.assetsGist;
  if (!imgGist) return { imgGist: '', orphans: [], total: 0, index, gist };
  const used = new Set();
  const readDoc = async name => {
    const gf = gist.files[name];
    if (!gf) throw new Error(L(`No se puede leer la figura ${name} del Gist: no se borra nada.`, `Cannot read the figure ${name} from the Gist: nothing is deleted.`));
    let doc;
    try { doc = extractJson(await fileText(gf)); } catch { throw new Error(L(`La figura ${name} del Gist no es JSON válido: no se borra nada.`, `The figure ${name} in the Gist is not valid JSON: nothing is deleted.`)); }
    for (const s of srcsOf(doc)) used.add(s);
  };
  const seen = new Set();
  for (const v of Object.values(index.figures)) {
    if (v.doc) { for (const s of srcsOf(v.doc)) used.add(s); continue; }
    seen.add(v.file); await readDoc(v.file);
  }
  for (const name of Object.keys(gist.files)) if (name.endsWith('.json') && !RESERVED.has(name) && !seen.has(name)) await readDoc(name);
  const here = await readHere();
  for (const m of Object.values(here.figures)) for (const s of srcsOf(m.doc)) used.add(s);
  for (const s of srcsOf(S.doc)) used.add(s);
  // the Gist files those images are kept in: from the index, and by hash for pasted images
  const keep = new Set();
  for (const p of used) {
    if (index.assets[p]?.file) keep.add(index.assets[p].file);
    const h = p.match(/^assets\/img\/([0-9a-f]{20})\.\w+$/)?.[1];
    if (h) keep.add(`img-${h}.txt`);
  }
  const img = await gh('GET', `${API}/${imgGist}`);
  const orphans = Object.values(img.files).filter(x => IMG_FILE.test(x.filename) && !keep.has(x.filename))
    .map(x => ({ file: x.filename, size: x.size || (x.content || '').length, data: x.truncated ? '' : (x.content || '').trim(), url: x.raw_url }));
  return { imgGist, orphans, total: Object.keys(img.files).length, index, gist };
}
/** Images in the images Gist that no figure uses: [{ file, size, data, url }]. Throws when it cannot be sure. */
export async function findUnusedImages() { const r = await scanImages(); return { orphans: r.orphans, total: r.total }; }
/** Delete these image files from the images Gist, if they are still unused right now. Returns { count, bytes }. */
export async function deleteImages(files) {
  const r = await scanImages();
  const still = new Map(r.orphans.map(o => [o.file, o]));
  const del = [...new Set(files)].filter(x => still.has(x));
  if (!del.length) return { count: 0, bytes: 0 };
  await gh('PATCH', `${API}/${r.imgGist}`, { files: Object.fromEntries(del.map(x => [x, null])) });
  const gone = new Set(del), assets = Object.fromEntries(Object.entries(r.index.assets).filter(([, a]) => !gone.has(a.file)));
  if (Object.keys(assets).length !== Object.keys(r.index.assets).length)
    await gh('PATCH', `${API}/${cfg().id}`, { files: { [INDEX]: { content: JSON.stringify({ ...r.index, assets, savedAt: Date.now() }, null, 1) } } });
  status.images = Object.keys(assets).length;
  return { count: del.length, bytes: del.reduce((s, x) => s + still.get(x).size, 0) };
}

async function canon(doc) { return (await sha(JSON.stringify(doc))).slice(0, 16); }
const L = (es, en) => (document.documentElement.lang === 'es' ? es : en);

// ---------- what the user has selected, for an agent working on the Gist ----------
let lastSel = '';
export const request = { text: '' };
function selectionText() {
  if (!S.ref || (S.ref.type !== 'local' && S.ref.type !== 'browser')) return '';
  return JSON.stringify({ figure: S.ref.name, file: figFile(S.ref.name), selected: [...S.sel], request: request.text || '' }, null, 1);
}
const withAt = t => t.replace(/\n}$/, `,\n "at": "${new Date().toISOString()}"\n}`);
const stripAt = t => t.replace(/,\n "at": "[^"]*"\n}$/, '\n}');

const INSTRUCTIONS = `# Diagram Studio · instructions for AI agents

This Gist is synced with the Diagram Studio app (https://juliaggoenaga.github.io/DiagramStudio/).
Each figure is one JSON file. Folders are joined with "__" in the file name
("Chapter 2__fig_workflow.json" is the figure fig_workflow.json in the folder "Chapter 2").

Before creating or editing a figure, read the schema and design rules:
https://raw.githubusercontent.com/JuliaGGoenaga/DiagramStudio/main/PROMPT.md

Typical jobs here (often over several figures at once):
- Give figures a common style: copy the same "theme" object (fonts, colours, sizes) into each one,
  and harmonise variants, tones and sizes; keep the layout, ids and texts.
- Redraw a figure from an image or description the user gives you, as a new .json file.
- Merge several figures into one new file: re-id elements to avoid clashes, place each part in
  its own area or group, and do not delete the originals unless asked.

How to work here:
1. Edit a figure by rewriting its whole file (update_gist with the same filename). Keep ids, positions
   and texts you were not asked to change. Valid JSON only, no comments. Several files can go in one update.
2. To create a figure, add a new .json file (use "__" for a folder).
3. Nodes with variant "image" are pictures: never change their "src". You may move or resize them,
   and copy them (same "src") into merged figures.
4. Do not edit ${INDEX} (the app's index) nor this file.
5. ${SEL} (optional) tells which figure the user had open and what was selected, if they refer to "this".
6. The app picks changes up when the user comes back to its tab; the user can undo with Cmd/Ctrl+Z.
`;

function prune(t, now) { return Object.fromEntries(Object.entries(t).filter(([, v]) => now - v < 180 * 864e5)); }

// ---------- automatic sync ----------
// Only at moments that matter (not while editing): when the app opens, when you switch figure,
// when you leave the tab or close it, and with "Sincronizar ahora" / "Pedir a la IA".
// Each figure is saved here (disk or browser) at once, so nothing is lost in between.
let timer = 0, lastRef = null;
on('change', () => { if (configured() && status.state !== 'busy' && status.state !== 'err') setStatus('pending'); });
on('doc', () => {
  const r = S.ref?.name || null;
  if (r === lastRef) return;
  const first = lastRef === null; lastRef = r;
  if (!configured() || first) return;
  clearTimeout(timer); timer = setTimeout(syncNow, 1500);
});
// leaving the tab (e.g. to ask your AI): upload changes (the selection rides along when something is uploaded);
// coming back: fetch what the AI changed (an unchanged Gist costs no GitHub calls)
document.addEventListener('visibilitychange', () => {
  if (!configured()) return;
  if (document.visibilityState === 'hidden') { if (status.state === 'pending') { clearTimeout(timer); syncNow(); } }
  else if (Date.now() - lastSync() > 15_000) syncNow();
});

