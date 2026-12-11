// Single app state + tiny event bus.
import { emptyDoc, History, clean } from './model.js';

export const S = {
  doc: emptyDoc(),
  sel: new Set(),
  zoom: 1,
  snap: true,
  showLayout: true,        // design grid and guides visible in the editor
  multi: false,      // 'selección múltiple' toggle: clicks add/remove like Shift
  hist: new History(),
  ref: null,         // { type: 'local'|'browser'|'example'|'linked', name }
  mode: 'pages',     // 'pages' | 'local'
};

const subs = {};
export function on(evt, fn) { (subs[evt] ||= []).push(fn); }
export function emit(evt, data) { for (const fn of subs[evt] || []) fn(data); }

// Apply a mutation with an undo point. record=false for continuous gestures (call snapshot() once first).
export function change(fn, { record = true, silent = false } = {}) {
  if (record) S.hist.push(clean(S.doc));
  fn(S.doc);
  emit('render');
  if (!silent) emit('change');
}
export function snapshot() { S.hist.push(clean(S.doc)); }

export function setDoc(doc, { keepHistory = false, ref } = {}) {
  if (keepHistory) S.hist.push(clean(S.doc)); else S.hist = new History();
  S.doc = doc;
  if (ref !== undefined) S.ref = ref;
  const ids = new Set(['groups', 'nodes', 'edges', 'labels'].flatMap(k => doc[k].map(e => e.id)));
  for (const id of [...S.sel]) if (!ids.has(id)) S.sel.delete(id);
  emit('doc');
  emit('render');
  emit('select');
}

export function select(ids, additive = false) {
  if (!additive) S.sel.clear();
  for (const id of ids) S.sel.add(id);
  emit('render'); emit('select');
}
export function toggle(id) {
  if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id);
  emit('render'); emit('select');
}

export function undo() { const d = S.hist.back(clean(S.doc)); if (d) { S.doc = d; emit('render'); emit('select'); emit('change'); } }
export function redo() { const d = S.hist.fwd(clean(S.doc)); if (d) { S.doc = d; emit('render'); emit('select'); emit('change'); } }

let toastT;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
