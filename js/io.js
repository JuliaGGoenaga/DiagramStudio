// Persistence: local agent server (diagrams/*.json + live reload), browser storage, linked file, versions.
import { S, on, emit, setDoc, toast } from './state.js';
import { clean, normalize } from './model.js';
import { externalize, hasEmbedded } from './assets.js';

const LS_DOCS = 'ds.docs', LS_CUR = 'ds.current';
const stateEl = () => document.getElementById('saveState');
const setState = t => { stateEl().textContent = t; };

export async function detectMode() {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return S.mode; // e.g. GitHub Pages
  try {
    const r = await fetch('api/ping', { cache: 'no-store' });
    if (r.ok && (await r.json()).ok) S.mode = 'local';
  } catch { /* static hosting */ }
  return S.mode;
}

// ---------- listing ----------
export async function listExamples() {
  try { return await (await fetch('examples/index.json', { cache: 'no-store' })).json(); } catch { return []; }
}
export async function listLocal() {
  const r = await fetch('api/diagrams', { cache: 'no-store' });
  return r.ok ? r.json() : [];
}
function browserDocs() { try { return JSON.parse(localStorage.getItem(LS_DOCS) || '{}'); } catch { return {}; } }
export function listBrowser() {
  return Object.entries(browserDocs()).map(([name, v]) => ({ name, updated: v.updated })).sort((a, b) => b.updated - a.updated);
}

// ---------- folders (sub-folders of diagrams/, or name prefixes in browser storage) ----------
const LS_FOLDERS = 'ds.folders';
const post = async (url, data) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).error || m; } catch { /* */ } throw new Error(m); }
};
const parentsOf = n => { const parts = n.split('/'); return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/')); };
export async function listTree() {
  if (S.mode === 'local') {
    const r = await fetch('api/tree', { cache: 'no-store' });
    return r.ok ? r.json() : { files: [], folders: [] };
  }
  const files = listBrowser().map(d => ({ name: d.name, mtime: d.updated }));
  let folders = []; try { folders = JSON.parse(localStorage.getItem(LS_FOLDERS) || '[]'); } catch { /* */ }
  const all = new Set(folders);
  for (const f of files) for (const p of parentsOf(f.name)) all.add(p);
  for (const f of [...all]) for (const p of parentsOf(f + '/x')) all.add(p);
  return { files, folders: [...all].sort() };
}
export async function makeFolder(name) {
  name = name.split('/').map(s => s.trim()).filter(Boolean).join('/');
  if (!name) return;
  if (S.mode === 'local') await post('api/folders', { name });
  else {
    const f = new Set(JSON.parse(localStorage.getItem(LS_FOLDERS) || '[]')); f.add(name);
    localStorage.setItem(LS_FOLDERS, JSON.stringify([...f]));
  }
  emit('list');
}
// Move/rename a figure ("a/b.json") or a folder ("a").
export async function moveItem(from, to) {
  if (from === to) return;
  await saveNow();
  if (S.mode === 'local') await post('api/move', { from, to });
  else {
    const docs = browserDocs(), isFile = from.endsWith('.json'), out = {};
    for (const [k, v] of Object.entries(docs)) {
      const nk = isFile ? (k === from ? to : k) : (k.startsWith(from + '/') ? to + k.slice(from.length) : k);
      if (nk !== k && docs[nk]) throw new Error('Ya existe ' + nk);
      out[nk] = v;
    }
    localStorage.setItem(LS_DOCS, JSON.stringify(out));
    if (!isFile) {
      const f = JSON.parse(localStorage.getItem(LS_FOLDERS) || '[]').map(x => x === from || x.startsWith(from + '/') ? to + x.slice(from.length) : x);
      localStorage.setItem(LS_FOLDERS, JSON.stringify(f));
    }
  }
  // keep the open figure pointing at its new place
  if (S.ref && (S.ref.type === 'local' || S.ref.type === 'browser')) {
    const n = S.ref.name;
    const nn = from.endsWith('.json') ? (n === from ? to : n) : (n.startsWith(from + '/') ? to + n.slice(from.length) : n);
    if (nn !== n) { S.ref = { ...S.ref, name: nn }; localStorage.setItem(LS_CUR, JSON.stringify(S.ref)); }
  }
  emit('list');
}
export async function removeItem(name) {
  if (S.ref && S.ref.name === name) forgetCurrent();
  if (S.mode === 'local') await post('api/delete', { name });
  else if (name.endsWith('.json')) { const docs = browserDocs(); delete docs[name]; localStorage.setItem(LS_DOCS, JSON.stringify(docs)); }
  else {
    if (Object.keys(browserDocs()).some(k => k.startsWith(name + '/'))) throw new Error('la carpeta no está vacía');
    const f = JSON.parse(localStorage.getItem(LS_FOLDERS) || '[]').filter(x => x !== name && !x.startsWith(name + '/'));
    localStorage.setItem(LS_FOLDERS, JSON.stringify(f));
  }
  emit('list');
}

// ---------- open ----------
export function loadInto(raw, ref, opts = {}) {
  const { doc, warnings } = normalize(raw);
  setDoc(doc, { ref, keepHistory: !!opts.keepHistory });
  if (warnings.length) toast('Avisos: ' + warnings.slice(0, 3).join(' · ') + (warnings.length > 3 ? ' …' : ''), 5000);
  if (ref) localStorage.setItem(LS_CUR, JSON.stringify(ref));
  lastSaved = JSON.stringify(clean(S.doc));
  setState('');
  return warnings;
}

/** The open figure differs from what is stored (e.g. a pasted AI answer): the next save must write it. */
export function markDirty() { lastSaved = ''; }

const refKey = r => r ? `${r.type}:${r.name}` : '';
const gone = new Set();                                        // figures deleted while open: never write them back
/** The open figure no longer exists (deleted here or by the sync): drop its pending save. */
export function forgetCurrent() { clearTimeout(timer); if (S.ref) gone.add(refKey(S.ref)); }
const inflight = new Map();                                    // figure -> save still being written
export async function openRef(ref, { skipSave = false } = {}) {
  // Save the figure being left in the background (no waiting), unless asked not to.
  if (skipSave) clearTimeout(timer);
  else if (S.ref) {
    const k = refKey(S.ref), p = saveNow().finally(() => { if (inflight.get(k) === p) inflight.delete(k); });
    inflight.set(k, p);
  }
  await inflight.get(refKey(ref));                             // reopening a figure whose save is still on its way
  gone.delete(refKey(ref));
  if (ref.type === 'local') {
    const r = await fetch('api/diagrams/' + encodeURIComponent(ref.name), { cache: 'no-store' });
    if (!r.ok) throw new Error('No se pudo abrir ' + ref.name);
    return loadInto(await r.json(), ref);
  }
  if (ref.type === 'example') {
    // built-in examples: always there, edits kept only in this browser (never in diagrams/ nor the Gist)
    const own = exampleEdit(ref.name);
    const raw = own ? own.doc : await (await fetch('examples/' + ref.name, { cache: 'no-store' })).json();
    return loadInto(raw, { type: 'example', name: ref.name });
  }
  if (ref.type === 'browser') {
    const d = browserDocs()[ref.name];
    if (!d) throw new Error('No encontrado en este navegador: ' + ref.name);
    return loadInto(d.doc, ref);
  }
}

export async function restoreLast() {
  let ref = null;
  try { ref = JSON.parse(localStorage.getItem(LS_CUR) || 'null'); } catch { /* ignore */ }
  if (ref && ref.type !== 'linked' && (S.mode === 'local' || ref.type !== 'local')) {
    try { await openRef(ref); return true; } catch { /* fall through */ }
  }
  return false;
}

export function uniqueName(base) {
  const slug = (base || 'diagrama').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'diagrama';
  return slug + '.json';
}

export async function createNew(raw, title, folder) {
  if (folder === undefined) folder = S.ref && (S.ref.type === 'local' || S.ref.type === 'browser') && S.ref.name.includes('/') ? S.ref.name.replace(/\/[^/]*$/, '') : '';
  let name = (folder ? folder + '/' : '') + uniqueName(title);
  if (S.mode === 'local') {
    const names = new Set((await listLocal()).map(d => d.name));
    let i = 2; const b = name.replace(/\.json$/, '');
    while (names.has(name)) name = `${b}_${i++}.json`;
    await putLocal(name, raw);
    await openRef({ type: 'local', name });
  } else {
    const docs = browserDocs();
    let i = 2; const b = name.replace(/\.json$/, '');
    while (docs[name]) name = `${b}_${i++}.json`;
    docs[name] = { doc: raw, updated: Date.now() };
    localStorage.setItem(LS_DOCS, JSON.stringify(docs));
    await openRef({ type: 'browser', name });
  }
  emit('list');
}

export function deleteBrowserDoc(name) {
  const docs = browserDocs(); delete docs[name];
  localStorage.setItem(LS_DOCS, JSON.stringify(docs));
  emit('list');
}

// ---------- built-in examples ----------
const exKey = n => 'ds.ex.' + n;
export function exampleEdit(name) { try { return JSON.parse(localStorage.getItem(exKey(name)) || 'null'); } catch { return null; } }
export async function resetExample(name) {
  localStorage.removeItem(exKey(name));
  if (S.ref?.type === 'example' && S.ref.name === name) { addVersion('antes de restaurar'); await openRef(S.ref, { skipSave: true }); emit('change-external'); }
  emit('list');
}
/** Earlier versions copied the example into the user's figures: take those copies out again
 *  (an edited copy becomes this browser's edit of the example), so they never reach the Gist. */
export async function untangleExamples() {
  const ex = await listExamples();
  for (const e of ex) {
    if (S.mode === 'local') continue; // in local mode diagrams/ is the user's own folder: leave it alone
    const docs = browserDocs(), d = docs[e.file];
    if (!d) continue;
    try {
      const orig = await (await fetch('examples/' + e.file, { cache: 'no-store' })).json();
      if (JSON.stringify(d.doc) !== JSON.stringify(orig) && !exampleEdit(e.file)) localStorage.setItem(exKey(e.file), JSON.stringify(d));
    } catch { continue; }
    delete docs[e.file];
    localStorage.setItem(LS_DOCS, JSON.stringify(docs));
    try { const cur = JSON.parse(localStorage.getItem(LS_CUR) || 'null'); if (cur?.type === 'browser' && cur.name === e.file) localStorage.setItem(LS_CUR, JSON.stringify({ type: 'example', name: e.file })); } catch { /* */ }
  }
}

// ---------- save ----------
async function putLocal(name, doc) {
  const r = await fetch('api/diagrams/' + encodeURIComponent(name), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(doc, null, 2) });
  if (!r.ok) throw new Error('Error al guardar: ' + (await r.text()));
}

let timer = 0, lastSaved = '', lastVersionAt = 0;
export async function saveNow() {
  clearTimeout(timer);
  const ref = S.ref, doc = S.doc;                              // hold on to them: another figure may open meanwhile
  if (!ref || gone.has(refKey(ref))) return;
  if (hasEmbedded(doc)) { try { await externalize(doc); if (S.doc === doc) emit('render'); } catch { /* keep them embedded */ } }
  const data = clean(doc);
  const str = JSON.stringify(data);
  if (str === lastSaved) return;
  try {
    await writeRef(ref, data);
  } catch (e) {
    if (!/quota/i.test(e.message + e.name) || ref.type === 'local' || ref.type === 'linked') return failSave(e);
    trimVersions();                                            // make room: old versions go first
    try { await writeRef(ref, data); } catch (e2) { return failSave(e2); }
  }
  if (S.doc !== doc) return;                                   // another figure is open now
  lastSaved = str;
  setState('Guardado ' + new Date().toLocaleTimeString().slice(0, 5));
  if (Date.now() - lastVersionAt > 90_000) { addVersion('auto'); lastVersionAt = Date.now(); }
}
function failSave(e) {
  setState('⚠ No guardado');
  toast(/quota/i.test(e.message + e.name) ? 'El navegador no tiene más espacio: descarga el JSON o usa imágenes más ligeras' : e.message, 5000);
}
async function writeRef(ref, data) {
  {
    if (ref.type === 'local') await putLocal(ref.name, data);
    else if (ref.type === 'linked') await writeLinked(data);
    else if (ref.type === 'example') localStorage.setItem(exKey(ref.name), JSON.stringify({ doc: data, updated: Date.now() }));
    else {
      const docs = browserDocs();
      docs[ref.name] = { doc: data, updated: Date.now() };
      localStorage.setItem(LS_DOCS, JSON.stringify(docs));
    }
  }
}

/** Drop saved versions of other figures (oldest copies first) to make room in localStorage. */
function trimVersions(keep = 3) {
  const cur = vKey();
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('ds.versions.') || k === cur) continue;
    try { const l = JSON.parse(localStorage.getItem(k) || '[]'); if (l.length > keep) localStorage.setItem(k, JSON.stringify(l.slice(0, keep))); } catch { localStorage.removeItem(k); }
  }
}

/** Move images embedded in stored figures, example edits and saved versions out to image files. */
export async function freeSpace() {
  for (const k of Object.keys(localStorage)) {
    let v;
    try { v = JSON.parse(localStorage.getItem(k)); } catch { continue; }
    let moved = false;
    if (k === LS_DOCS) { for (const d of Object.values(v || {})) if (hasEmbedded(d?.doc) && await externalize(d.doc)) { d.updated = Date.now(); moved = true; } }
    else if (k.startsWith('ds.ex.')) { if (hasEmbedded(v?.doc)) moved = await externalize(v.doc); }
    else if (k.startsWith('ds.versions.') && Array.isArray(v)) { for (const it of v) if (hasEmbedded(it?.doc)) moved = (await externalize(it.doc)) || moved; }
    if (moved) try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ }
  }
}
on('change', () => { setState('Cambios sin guardar…'); clearTimeout(timer); timer = setTimeout(saveNow, 600); });

// ---------- versions (kept per document in this browser) ----------
const vKey = () => 'ds.versions.' + (S.ref ? `${S.ref.type}:${S.ref.name}` : 'none');
export function addVersion(reason) {
  try {
    const list = JSON.parse(localStorage.getItem(vKey()) || '[]');
    const doc = clean(S.doc);
    const s = JSON.stringify(doc);
    if (list.length && JSON.stringify(list[0].doc) === s) return;
    list.unshift({ t: Date.now(), reason, doc });
    while (list.length > 30) list.pop();
    for (;;) {
      try { localStorage.setItem(vKey(), JSON.stringify(list)); break; } catch { if (list.length <= 1) break; list.pop(); }
    }
  } catch { /* storage full: ignore */ }
}
export function listVersions() { try { return JSON.parse(localStorage.getItem(vKey()) || '[]'); } catch { return []; } }

// ---------- live reload from the agent (local mode) ----------
export function connectEvents() {
  if (S.mode !== 'local') return;
  const es = new EventSource('api/events');
  es.addEventListener('changed', async ev => {
    const { name } = JSON.parse(ev.data);
    emit('list');
    if (S.ref?.type !== 'local' || S.ref.name !== name) return;
    try {
      const r = await fetch('api/diagrams/' + encodeURIComponent(name), { cache: 'no-store' });
      const raw = await r.json();
      const incoming = JSON.stringify(clean(normalize(raw).doc));
      if (incoming === JSON.stringify(clean(S.doc))) return;
      addVersion('antes del agente');
      loadInto(raw, S.ref, { keepHistory: true });
      emit('change-external');
      toast('Diagrama actualizado por el agente · ⌘Z para deshacer');
    } catch (e) { toast('El agente dejó un JSON no válido: ' + e.message, 5000); }
  });
  es.addEventListener('list', () => emit('list'));
  es.onerror = () => setState('⚠ Servidor desconectado');
  es.onopen = () => { if (stateEl().textContent.startsWith('⚠ Servidor')) setState(''); };
}

export async function sendSelection(request) {
  if (S.mode !== 'local') return false;
  const ids = [...S.sel];
  const r = await fetch('api/selection', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ file: S.ref?.type === 'local' ? `diagrams/${S.ref.name}` : null, selected: ids, request: request || '', at: new Date().toISOString() }),
  });
  return r.ok;
}

// ---------- linked file (File System Access API, Chrome/Edge) ----------
let handle = null, linkedMod = 0, poll = 0;
export const canLink = () => 'showOpenFilePicker' in window;
export async function linkFile() {
  [handle] = await window.showOpenFilePicker({ types: [{ description: 'Diagram JSON', accept: { 'application/json': ['.json'] } }] });
  const f = await handle.getFile();
  linkedMod = f.lastModified;
  loadInto(JSON.parse(await f.text()), { type: 'linked', name: f.name });
  clearInterval(poll);
  poll = setInterval(async () => {
    if (S.ref?.type !== 'linked') { clearInterval(poll); return; }
    const g = await handle.getFile();
    if (g.lastModified !== linkedMod) {
      linkedMod = g.lastModified;
      try {
        const raw = JSON.parse(await g.text());
        if (JSON.stringify(clean(normalize(raw).doc)) !== JSON.stringify(clean(S.doc))) {
          loadInto(raw, S.ref, { keepHistory: true });
          toast('Archivo actualizado desde fuera · ⌘Z para deshacer');
        }
      } catch { /* half-written file; next poll */ }
    }
  }, 1200);
  emit('list');
}
async function writeLinked(data) {
  if (!handle) throw new Error('No hay archivo enlazado');
  if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') await handle.requestPermission({ mode: 'readwrite' });
  const w = await handle.createWritable();
  await w.write(JSON.stringify(data, null, 2)); await w.close();
  linkedMod = (await handle.getFile()).lastModified;
}
