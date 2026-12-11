// Diagram document: normalisation, validation, lookup and undo history.
import { resolveTheme, styleOf } from './theme.js';
import { wrap, measure } from './text.js';

export const KINDS = ['groups', 'nodes', 'edges', 'labels'];
export const KIND_OF = { groups: 'group', nodes: 'node', edges: 'edge', labels: 'label' };

export function emptyDoc(title = 'Nuevo diagrama') {
  return {
    version: 1,
    meta: { title, caption: '', canvas: { w: 1440, h: 810, grid: 8 } },
    theme: {},
    groups: [], nodes: [], edges: [], labels: [],
  };
}

// Pull a JSON object out of an LLM answer (```json fences, prose around it...).
export function extractJson(text) {
  const t = String(text || '').trim();
  // one ```json block, or several (a long answer split in parts): join them in order
  const fences = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1]);
  let body = fences.length ? fences.join('\n') : t;
  const a = body.indexOf('{'), b = body.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('No encuentro ningún objeto JSON en el texto pegado.');
  body = body.slice(a, b + 1);
  try { return JSON.parse(body); } catch (e) {
    // tolerate trailing commas and // comments, common in LLM output
    const relaxed = body.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1');
    try { return JSON.parse(relaxed); } catch { throw new Error('JSON no válido: ' + e.message); }
  }
}

// Fill defaults, coerce numbers, auto-size nodes without w/h. Returns {doc, warnings}.
export function normalize(input) {
  const warnings = [];
  if (!input || typeof input !== 'object') throw new Error('El diagrama debe ser un objeto JSON.');
  const doc = emptyDoc();
  doc.version = 1;
  doc.meta = { ...doc.meta, ...(input.meta || {}) };
  doc.meta.canvas = { ...emptyDoc().meta.canvas, ...((input.meta || {}).canvas || {}) };
  doc.theme = input.theme && typeof input.theme === 'object' ? input.theme : {};
  for (const k of KINDS) doc[k] = Array.isArray(input[k]) ? structuredClone(input[k]) : [];

  const theme = resolveTheme(doc);
  const ids = new Set();
  let n = 0;
  for (const k of KINDS) {
    for (const el of doc[k]) {
      if (!el.id || ids.has(el.id)) {
        const old = el.id;
        el.id = `${KIND_OF[k][0]}${++n}_${Math.random().toString(36).slice(2, 6)}`;
        if (old) warnings.push(`id repetido "${old}" renombrado a "${el.id}"`);
      }
      ids.add(el.id);
      for (const f of ['x', 'y', 'w', 'h', 'mid', 'fromOffset', 'toOffset']) {
        if (el[f] != null && typeof el[f] !== 'number') {
          const v = parseFloat(el[f]);
          if (Number.isFinite(v)) el[f] = v; else delete el[f];
        }
      }
    }
  }
  for (const g of doc.groups) {
    g.variant ||= 'dashed'; g.labelStyle ||= 'inside';
    g.x ??= 0; g.y ??= 0; g.w ??= 300; g.h ??= 200;
  }
  for (const nd of doc.nodes) {
    nd.variant ||= 'light';
    nd.x ??= 0; nd.y ??= 0;
    if (nd.variant === 'point') { nd.w ??= 2; nd.h ??= 2; continue; }
    if (nd.w == null || nd.h == null) {
      const sz = autoSize(theme, nd);
      nd.w ??= sz.w; nd.h ??= sz.h;
    }
  }
  for (const lb of doc.labels) { lb.variant ||= 'section'; lb.x ??= 0; lb.y ??= 0; lb.text ??= ''; }
  doc.edges = doc.edges.filter(e => {
    if (!ids.has(e.from) || !ids.has(e.to)) {
      warnings.push(`flecha "${e.id}" eliminada: ${!ids.has(e.from) ? e.from : e.to} no existe`);
      return false;
    }
    e.variant ||= 'default'; e.arrow ||= 'end';
    return true;
  });
  for (const g of doc.nodes.concat(doc.labels)) {
    if (g.group && !doc.groups.some(x => x.id === g.group)) { warnings.push(`grupo "${g.group}" no existe (en ${g.id})`); delete g.group; }
  }
  return { doc, warnings };
}

export function nodeFont(theme, st, which) {
  const base = which === 'sub' ? theme.size.subtitle : theme.size.title;
  const size = (which === 'sub' ? (st.subSize ?? base * (st.fontSize ? st.fontSize / theme.size.title : 1)) : (st.fontSize ?? base)) * theme.font.scale;
  return {
    family: st.fontFamily || theme.font.family,
    size,
    weight: which === 'sub' ? (st.subWeight ?? 400) : (st.weight ?? 650),
    italic: which === 'sub' ? !!st.subItalic : !!st.italic,
    uppercase: which === 'sub' ? false : !!st.uppercase,
    tracking: which === 'sub' ? 0 : (st.tracking || 0),
  };
}

export function autoSize(theme, nd) {
  const st = styleOf(theme, 'node', nd);
  const pad = theme.padding;
  const tf = nodeFont(theme, st, 'title'), sf = nodeFont(theme, st, 'sub');
  const lines = wrap(nd.title || '', tf, 0), sub = wrap(nd.subtitle || '', sf, 0);
  const badge = nd.number ? 34 : 0;
  const tw = Math.max(0, ...lines.map(l => measure(l, tf)), ...sub.map(l => measure(l, sf)));
  const w = Math.min(320, Math.max(st.shape === 'pill' ? 40 : 120, Math.ceil(tw + pad * 2 + badge)));
  const lh = Number(st.lineHeight) || theme.lineHeight;
  const wl = wrap(nd.title || '', tf, w - pad * 2 - badge).length;
  const ws = wrap(nd.subtitle || '', sf, w - pad * 2 - badge).length;
  const h = Math.max(st.shape === 'pill' ? 24 : 44, Math.ceil(wl * tf.size * lh + ws * sf.size * lh + (ws ? 4 : 0) + (st.shape === 'pill' ? 10 : pad * 1.6)));
  return { w: snap(w, 4), h: snap(h, 4) };
}

export function snap(v, g) { return g > 1 ? Math.round(v / g) * g : v; }

export function index(doc) {
  const m = new Map();
  for (const k of KINDS) for (const el of doc[k]) m.set(el.id, { el, kind: k });
  return m;
}

export function uid(doc, prefix) {
  const ids = new Set(KINDS.flatMap(k => doc[k].map(e => e.id)));
  let i = 1;
  while (ids.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

// Bounding box of everything drawn (used for export cropping).
export function contentBox(doc) {
  const xs = [], ys = [];
  const add = (x, y) => { xs.push(x); ys.push(y); };
  for (const k of ['groups', 'nodes']) for (const e of doc[k]) { add(e.x, e.y); add(e.x + e.w, e.y + e.h); if (k === 'groups' && e.labelStyle === 'above') add(e.x, e.y - 24); if (k === 'groups' && (e.labelStyle === 'pill' || e.labelStyle === 'tab')) add(e.x, e.y - 12); }
  for (const l of doc.labels) { add(l.x, l.y); add(l.x + (l._w || l.w || 100), l.y + (l._h || 16)); }
  for (const e of doc.edges) for (const p of e._path || []) add(p[0], p[1]);
  if (!xs.length) return { x: 0, y: 0, w: doc.meta.canvas.w, h: doc.meta.canvas.h };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export class History {
  constructor(limit = 200) { this.undo = []; this.redo = []; this.limit = limit; }
  push(snapshot) {
    const s = JSON.stringify(snapshot);
    if (this.undo[this.undo.length - 1] === s) return;
    this.undo.push(s); if (this.undo.length > this.limit) this.undo.shift();
    this.redo = [];
  }
  back(current) {
    if (!this.undo.length) return null;
    this.redo.push(JSON.stringify(current));
    return JSON.parse(this.undo.pop());
  }
  fwd(current) {
    if (!this.redo.length) return null;
    this.undo.push(JSON.stringify(current));
    return JSON.parse(this.redo.pop());
  }
}

// Strip render-time caches (keys starting with "_") before saving.
export function clean(doc) {
  return JSON.parse(JSON.stringify(doc, (k, v) => (k.startsWith('_') ? undefined : v)));
}
