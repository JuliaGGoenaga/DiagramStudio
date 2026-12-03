// Images that live as files (src "assets/…"). In local mode the server serves them from disk.
// In the browser they are kept in IndexedDB (no 5 MB limit like localStorage) and drawn from memory.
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

export async function putStored(path, dataUrl) { await run('readwrite', s => s.put(dataUrl, path)); mem.set(path, dataUrl); }
export async function loadStored() {
  try {
    const keys = await run('readonly', s => s.getAllKeys());
    const vals = await run('readonly', s => s.getAll());
    keys.forEach((k, i) => mem.set(k, vals[i]));
  } catch { /* IndexedDB unavailable (private mode): images just won't show */ }
  return mem.size;
}
