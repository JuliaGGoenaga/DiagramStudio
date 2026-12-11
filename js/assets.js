// Images that live as files (src "assets/…"). In local mode the server serves them from disk.
// In the browser they are kept in IndexedDB (no 5 MB limit like localStorage) and drawn from memory.
import { S } from './state.js';

const DB = 'ds-assets', ST = 'files';
let dbp = null;
const mem = new Map(); // path -> data URL

function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function run(mode, fn) {
  return db().then(d => new Promise((res, rej) => {
    const t = d.transaction(ST, mode), q = fn(t.objectStore(ST));
    t.oncomplete = () => res(q?.result);
    t.onerror = () => rej(t.error);
  }));
}

export const isFileSrc = s => typeof s === 'string' && !!s && !/^(data:|blob:|https?:)/.test(s);
/** What to draw for an image src: the stored copy when there is one, else the src itself. */
export const srcFor = s => mem.get(s) || s;
export const hasStored = p => mem.has(p);

/** Draw this image from memory right away (local mode: the file was just written to disk). */
export const remember = (path, dataUrl) => { mem.set(path, dataUrl); };
export async function putStored(path, dataUrl) { await run('readwrite', s => s.put(dataUrl, path)); mem.set(path, dataUrl); }
export async function loadStored() {
  try {
    const keys = await run('readonly', s => s.getAllKeys());
    const vals = await run('readonly', s => s.getAll());
    keys.forEach((k, i) => mem.set(k, vals[i]));
  } catch { /* IndexedDB unavailable (private mode): images just won't show */ }
  return mem.size;
}

// ---------- images kept as files instead of inside the figure ----------
// A figure that holds its images as data URLs fills the browser's 5 MB localStorage quickly
// (and every saved version copies them again). Images are stored once, by content, under assets/img/.
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
async function sha(s) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const written = new Set();
/** Save a data URL as an image file (disk in local mode, IndexedDB in the browser) and return its path. */
export async function storeImage(dataUrl) {
  const ext = EXT[(dataUrl.match(/^data:([^;,]+)/) || [])[1]] || 'png';
  const path = `assets/img/${(await sha(dataUrl)).slice(0, 20)}.${ext}`;
  if (written.has(path) || mem.has(path)) return path;
  if (S.mode === 'local') {
    const r = await fetch('api/assets/' + encodeURIComponent(path), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: dataUrl }) });
    if (!r.ok) throw new Error('No se pudo guardar la imagen');
    mem.set(path, dataUrl);
  } else await putStored(path, dataUrl);
  written.add(path);
  return path;
}
const isData = s => typeof s === 'string' && s.startsWith('data:image/');
export const hasEmbedded = doc => (doc?.nodes || []).some(n => isData(n.src) || isData(n.srcOriginal));
/** Move the embedded images of a figure out to files. Changes doc in place; returns true when something moved. */
export async function externalize(doc) {
  let moved = false;
  for (const n of doc?.nodes || []) for (const k of ['src', 'srcOriginal']) if (isData(n[k])) { n[k] = await storeImage(n[k]); moved = true; }
  return moved;
}
