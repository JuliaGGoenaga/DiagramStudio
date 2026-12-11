// Canvas interactions: select, move, resize, marquee, elbow drag, inline text edit, keyboard.
import { S, on, emit, change, snapshot, select, toggle, undo, redo, toast } from './state.js';
import { renderSVG, bboxOf, rotOf } from './render.js';
import { index, uid, autoSize, snap, KINDS } from './model.js';
import { resolveTheme } from './theme.js';
import { storeImage } from './assets.js';
import { snapLines } from './layout.js';

const canvas = document.getElementById('canvas');
const wrapEl = document.getElementById('canvasWrap');
let gesture = null;     // current pointer gesture
let overlay = {};       // marquee / guides for the overlay layer
let raf = 0;

export function draw() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    canvas.innerHTML = renderSVG(S.doc, { editor: true, selection: S.sel, layout: S.showLayout, ...overlay });
    const svg = canvas.firstElementChild;
    const cv = S.doc.meta.canvas;
    svg.setAttribute('width', cv.w * S.zoom);
    svg.setAttribute('height', cv.h * S.zoom);
    // the figure caption sits under the canvas, outside the figure: it is exported only when asked
    const cap = (S.doc.meta.caption || '').trim();
    if (cap) {
      const d = document.createElement('div');
      d.className = 'fig-caption'; d.textContent = cap; d.style.width = cv.w * S.zoom + 'px';
      d.title = document.documentElement.lang === 'es' ? 'Pie de figura: no forma parte de la imagen. Se edita en Documento y solo se exporta si lo marcas.' : 'Figure caption: not part of the image. Edit it under Document; it is exported only when ticked.';
      canvas.appendChild(d);
    }
    document.getElementById('zoomLabel').textContent = Math.round(S.zoom * 100) + '%';
  });
}
on('render', draw);

function toDoc(ev) {
  const r = canvas.firstElementChild.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / S.zoom, y: (ev.clientY - r.top) / S.zoom };
}
const grid = () => (S.snap ? S.doc.meta.canvas.grid || 8 : 1);

// Elements that move together with the selection (group members, manual edge points).
function movingSet() {
  const idx = index(S.doc);
  const ids = new Set();
  for (const id of S.sel) {
    const it = idx.get(id);
    if (!it || it.kind === 'edges') continue;
    ids.add(id);
    if (it.kind === 'groups') for (const k of ['nodes', 'labels']) for (const e of S.doc[k]) if (e.group === id) ids.add(e.id);
  }
  return ids;
}

function startMove(ev, p) {
  const ids = movingSet();
  if (!ids.size) return;
  const idx = index(S.doc);
  const orig = new Map([...ids].map(id => [id, { x: idx.get(id).el.x, y: idx.get(id).el.y }]));
  const edges = S.doc.edges.filter(e => ids.has(e.from) && ids.has(e.to)).map(e => ({ e, mid: e.mid, points: e.points && structuredClone(e.points), axis: e._midAxis }));
  const primary = [...S.sel].find(id => ids.has(id));
  const pb = bboxOf(idx.get(primary).el, idx.get(primary).kind);
  // other elements' snap lines
  const xs = [], ys = [];
  for (const k of ['nodes', 'groups']) for (const e of S.doc[k]) if (!ids.has(e.id) && e.variant !== 'point') {
    xs.push(e.x, e.x + e.w / 2, e.x + e.w); ys.push(e.y, e.y + e.h / 2, e.y + e.h);
  }
  if (S.showLayout) { const l = snapLines(S.doc.meta); xs.push(...l.xs); ys.push(...l.ys); }
  gesture = { type: 'move', start: p, orig, edges, primary, pb, xs, ys, moved: false };
}

function applyMove(p, ev) {
  const g = gesture;
  let dx = p.x - g.start.x, dy = p.y - g.start.y;
  if (!g.moved && Math.hypot(dx, dy) * S.zoom < 3) return;
  if (!g.moved) { snapshot(); g.moved = true; }
  // snap primary's top-left to grid, then try alignment guides (unless Alt)
  const gs = grid();
  let nx = snap(g.pb.x + dx, gs), ny = snap(g.pb.y + dy, gs);
  const guides = [];
  if (!ev.altKey) {
    const tol = 5 / S.zoom;
    const cx = [nx, nx + g.pb.w / 2, nx + g.pb.w], cy = [ny, ny + g.pb.h / 2, ny + g.pb.h];
    let best = null;
    for (let i = 0; i < 3; i++) for (const v of g.xs) { const d = v - cx[i]; if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v }; }
    if (best) { nx += best.d; guides.push({ axis: 'x', v: best.v }); }
    best = null;
    for (let i = 0; i < 3; i++) for (const v of g.ys) { const d = v - cy[i]; if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v }; }
    if (best) { ny += best.d; guides.push({ axis: 'y', v: best.v }); }
  }
  dx = nx - g.pb.x; dy = ny - g.pb.y;
  const idx = index(S.doc);
  for (const [id, o] of g.orig) { const el = idx.get(id).el; el.x = o.x + dx; el.y = o.y + dy; }
  for (const { e, mid, points, axis } of g.edges) {
    if (mid != null) e.mid = mid + (axis === 'y' ? dy : dx);
    if (points) e.points = points.map(q => [q[0] + dx, q[1] + dy]);
  }
  overlay.guides = guides;
  emit('render');
}

function startResize(ev, p, handle) {
  const id = [...S.sel][0];
  const it = index(S.doc).get(id);
  if (!it) return;
  snapshot();
  const el = it.el;
  gesture = { type: 'resize', handle, el, kind: it.kind, start: p, o: { x: el.x, y: el.y, w: el.w ?? el._w, h: el.h } };
}

function applyResize(p) {
  const { handle, el, o, start, kind } = gesture;
  const gs = grid();
  const ang = (kind === 'groups' ? 0 : rotOf(el)) * Math.PI / 180;
  const rx = p.x - start.x, ry = p.y - start.y;
  const dx = rx * Math.cos(ang) + ry * Math.sin(ang), dy = -rx * Math.sin(ang) + ry * Math.cos(ang);
  const min = 8;
  if (kind === 'labels') { el.w = Math.max(20, snap(o.w + dx, gs)); emit('render'); return; }
  let { x, y, w, h } = o;
  if (handle.includes('e')) w = snap(o.x + o.w + dx, gs) - x;
  if (handle.includes('s')) h = snap(o.y + o.h + dy, gs) - y;
  if (handle.includes('w')) { x = snap(o.x + dx, gs); w = o.x + o.w - x; }
  if (handle.includes('n')) { y = snap(o.y + dy, gs); h = o.y + o.h - y; }
  if (S.showLayout && !ang) {                                   // edges stick to the layout grid and guides
    const l = snapLines(S.doc.meta), tol = 5 / S.zoom;
    const near = (v, arr) => arr.reduce((best, a) => (Math.abs(a - v) < tol && (best == null || Math.abs(a - v) < Math.abs(best - v)) ? a : best), null);
    let t;
    if (handle.includes('e') && (t = near(x + w, l.xs)) != null) w = t - x;
    if (handle.includes('w') && (t = near(x, l.xs)) != null) { w += x - t; x = t; }
    if (handle.includes('s') && (t = near(y + h, l.ys)) != null) h = t - y;
    if (handle.includes('n') && (t = near(y, l.ys)) != null) { h += y - t; y = t; }
  }
  if (w < min) { if (handle.includes('w')) x = o.x + o.w - min; w = min; }
  if (h < min) { if (handle.includes('n')) y = o.y + o.h - min; h = min; }
  Object.assign(el, { x, y, w, h });
  emit('render');
}

// ---- scale several selected elements at once ----
function startScale(handle) {
  const ids = movingSet();
  if (ids.size < 2) return;
  const idx = index(S.doc);
  const sel = [...S.sel].map(id => idx.get(id)).filter(it => it && it.kind !== 'edges');
  const bs = sel.map(it => bboxOf(it.el, it.kind));
  const b = { x0: Math.min(...bs.map(q => q.x)), y0: Math.min(...bs.map(q => q.y)), x1: Math.max(...bs.map(q => q.x + q.w)), y1: Math.max(...bs.map(q => q.y + q.h)) };
  const els = [...ids].map(id => idx.get(id)).map(({ el, kind }) => ({ el, kind, o: { x: el.x, y: el.y, w: el.w, h: el.h } }));
  const edges = S.doc.edges.filter(e => ids.has(e.from) && ids.has(e.to)).map(e => ({ e, mid: e.mid, points: e.points && structuredClone(e.points), axis: e._midAxis }));
  snapshot();
  gesture = { type: 'scale', handle, b, els, edges };
}

function applyScale(p, ev) {
  const { handle: h, b, els, edges } = gesture;
  const W = b.x1 - b.x0 || 1, H = b.y1 - b.y0 || 1;
  const ax = h.includes('w') ? b.x1 : h.includes('e') ? b.x0 : (b.x0 + b.x1) / 2;   // the fixed side
  const ay = h.includes('n') ? b.y1 : h.includes('s') ? b.y0 : (b.y0 + b.y1) / 2;
  let sx = h.includes('e') ? (p.x - b.x0) / W : h.includes('w') ? (b.x1 - p.x) / W : 1;
  let sy = h.includes('s') ? (p.y - b.y0) / H : h.includes('n') ? (b.y1 - p.y) / H : 1;
  if (h.length === 2 && !ev.shiftKey) sx = sy = Math.max(sx, sy);                  // corners keep the proportions
  else if (h.length === 1 && !ev.shiftKey) { if ('ew'.includes(h)) sy = sx; else sx = sy; }
  sx = Math.max(0.1, sx); sy = Math.max(0.1, sy);
  const X = v => Math.round(ax + (v - ax) * sx), Y = v => Math.round(ay + (v - ay) * sy);
  for (const { el, kind, o } of els) {
    el.x = X(o.x); el.y = Y(o.y);
    if (kind === 'labels') { if (o.w) el.w = Math.max(20, Math.round(o.w * sx)); continue; }
    if (el.variant === 'point') continue;
    if (o.w != null) el.w = Math.max(8, Math.round(o.w * sx));
    if (o.h != null) el.h = Math.max(8, Math.round(o.h * sy));
  }
  for (const { e, mid, points, axis } of edges) {
    if (mid != null) e.mid = axis === 'y' ? Y(mid) : X(mid);
    if (points) e.points = points.map(q => [X(q[0]), Y(q[1])]);
  }
  emit('render');
}

canvas.addEventListener('pointerdown', ev => {
  if (ev.button !== 0) return;
  const svg = canvas.firstElementChild;
  if (!svg || !svg.contains(ev.target)) return;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const p = toDoc(ev);
  const handle = ev.target.closest('[data-handle]');
  if (handle) {
    const h = handle.dataset.handle;
    if (h.startsWith('guide:')) {
      snapshot();
      gesture = { type: 'guide', i: Number(h.slice(6)) };
      ev.preventDefault();
      return;
    }
    if (h === 'rot') {
      const it = index(S.doc).get([...S.sel][0]);
      const b = bboxOf(it.el, it.kind);
      snapshot();
      gesture = { type: 'rotate', el: it.el, c: { x: b.x + b.w / 2, y: b.y + b.h / 2 } };
    } else if (h.startsWith('m-')) startScale(h.slice(2));
    else if (h === 'mid') {
      const e = index(S.doc).get([...S.sel][0]).el;
      snapshot();
      gesture = { type: 'mid', e, axis: e._midAxis };
    } else startResize(ev, p, h);
    ev.preventDefault();
    return;
  }
  let hit = ev.target.closest('[data-id]');
  // Inside a group (away from its border and label) a drag draws the selection rectangle;
  // grab a group by its border or label, or click it once it is selected.
  if (hit && hit.dataset.kind === 'groups' && !S.sel.has(hit.dataset.id) && !ev.target.closest('text')) {
    const g = index(S.doc).get(hit.dataset.id)?.el, m = 10 / S.zoom;
    if (g && p.x > g.x + m && p.x < g.x + g.w - m && p.y > g.y + m && p.y < g.y + g.h - m) hit = null;
  }
  if (hit) {
    const id = hit.dataset.id;
    if (ev.shiftKey || ev.metaKey || S.multi) {
      // additive selection: click adds; click on a selected one removes it (unless you drag)
      ev.preventDefault();
      const was = S.sel.has(id);
      if (!was) toggle(id);
      if (hit.dataset.kind !== 'edges') startMove(ev, p);
      if (was) { if (gesture) gesture.toggleOff = id; else toggle(id); }
      return;
    }
    if (!S.sel.has(id)) select([id]);
    if (hit.dataset.kind !== 'edges') startMove(ev, p);
  } else {
    if (!ev.shiftKey && !S.multi) select([]);
    gesture = { type: 'marquee', start: p, base: new Set(S.sel) };
  }
  ev.preventDefault();
});

window.addEventListener('pointermove', ev => {
  if (!gesture) return;
  const p = toDoc(ev);
  if (gesture.type === 'move') applyMove(p, ev);
  else if (gesture.type === 'resize') applyResize(p);
  else if (gesture.type === 'scale') applyScale(p, ev);
  else if (gesture.type === 'guide') {
    const gd = S.doc.meta.guides?.[gesture.i];
    if (gd) { if (gd.x != null) gd.x = snap(p.x, grid()); else gd.y = snap(p.y, grid()); emit('render'); }
  }
  else if (gesture.type === 'rotate') {
    const { el, c } = gesture;
    let a = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI + 90;          // handle sits above the centre
    a = ev.shiftKey ? Math.round(a) : Math.round(a / 15) * 15;               // 15° steps; Shift: free
    a = ((a + 180) % 360 + 360) % 360 - 180;
    el.style ||= {};
    if (a) el.style.rotate = a; else { delete el.style.rotate; if (!Object.keys(el.style).length) delete el.style; }
    emit('render');
  }
  else if (gesture.type === 'mid') {
    gesture.e.mid = snap(gesture.axis === 'y' ? p.y : p.x, grid());
    emit('render');
  } else if (gesture.type === 'marquee') {
    const m = { x0: gesture.start.x, y0: gesture.start.y, x1: p.x, y1: p.y };
    overlay.marquee = m;
    const x0 = Math.min(m.x0, m.x1), x1 = Math.max(m.x0, m.x1), y0 = Math.min(m.y0, m.y1), y1 = Math.max(m.y0, m.y1);
    S.sel = new Set(gesture.base);
    for (const k of ['nodes', 'groups', 'labels']) for (const e of S.doc[k]) {
      const b = bboxOf(e, k);
      if (b.x >= x0 && b.y >= y0 && b.x + b.w <= x1 && b.y + b.h <= y1) S.sel.add(e.id);
    }
    emit('render');
  }
});

window.addEventListener('pointerup', () => {
  if (!gesture) return;
  const g = gesture;
  gesture = null;
  overlay = {};
  emit('render');
  emit('select');
  if (g.type === 'marquee') return;
  if (g.type === 'guide') {
    const gs = S.doc.meta.guides || [], gd = gs[g.i], cv = S.doc.meta.canvas;
    if (gd && (gd.x != null ? gd.x <= 0 || gd.x >= cv.w : gd.y <= 0 || gd.y >= cv.h)) { gs.splice(g.i, 1); toast('Guía quitada'); }
  }
  if (g.type === 'move' && !g.moved) { if (g.toggleOff) toggle(g.toggleOff); return; }
  emit('change');
});

// ---------- inline text editing ----------
canvas.addEventListener('dblclick', ev => {
  const gh = ev.target.closest?.('[data-handle^="guide:"]');
  if (gh) { change(() => { S.doc.meta.guides.splice(Number(gh.dataset.handle.slice(6)), 1); }); return; }
  const hit = ev.target.closest && ev.target.closest('[data-id]');
  const id = hit ? hit.dataset.id : (S.sel.size === 1 ? [...S.sel][0] : null);
  if (!id) return;
  const it = index(S.doc).get(id);
  if (!it) return;
  const field = { nodes: 'title', labels: 'text', groups: 'label', edges: 'label' }[it.kind];
  const b = bboxOf(it.el, it.kind);
  const r = canvas.firstElementChild.getBoundingClientRect();
  const stage = document.getElementById('stage').getBoundingClientRect();
  const ta = document.createElement('textarea');
  ta.className = 'inline-edit';
  ta.value = it.el[field] || '';
  const w = Math.max(160, b.w * S.zoom), h = Math.max(48, Math.min(160, b.h * S.zoom));
  Object.assign(ta.style, { left: `${r.left - stage.left + b.x * S.zoom}px`, top: `${r.top - stage.top + b.y * S.zoom}px`, width: `${w}px`, height: `${h}px` });
  document.getElementById('stage').appendChild(ta);
  ta.focus(); ta.select();
  let done = false;
  const finish = commit => {
    if (done) return; done = true;
    if (commit && ta.value !== (it.el[field] || '')) change(() => { it.el[field] = ta.value; });
    ta.remove();
  };
  ta.addEventListener('keydown', e => {
    if (e.key === 'Escape') finish(false);
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
    e.stopPropagation();
  });
  ta.addEventListener('blur', () => finish(true));
});

// ---------- zoom ----------
export function setZoom(z, keepCenter = true) {
  const cx = wrapEl.scrollLeft + wrapEl.clientWidth / 2, cy = wrapEl.scrollTop + wrapEl.clientHeight / 2;
  const old = S.zoom;
  S.zoom = Math.min(4, Math.max(0.2, z));
  draw();
  if (keepCenter) requestAnimationFrame(() => { wrapEl.scrollLeft = cx * S.zoom / old - wrapEl.clientWidth / 2; wrapEl.scrollTop = cy * S.zoom / old - wrapEl.clientHeight / 2; });
}
export function zoomFit() {
  const cv = S.doc.meta.canvas;
  setZoom(Math.min((wrapEl.clientWidth - 80) / cv.w, (wrapEl.clientHeight - 80) / cv.h, 2), false);
}
wrapEl.addEventListener('wheel', ev => {
  if (!(ev.ctrlKey || ev.metaKey)) return;
  ev.preventDefault();
  setZoom(S.zoom * Math.exp(-ev.deltaY * 0.01));
}, { passive: false });

// ---------- commands ----------
function selected(kinds = ['nodes', 'groups', 'labels']) {
  const idx = index(S.doc);
  return [...S.sel].map(id => idx.get(id)).filter(it => it && kinds.includes(it.kind));
}

export function viewCenter() {
  return { x: (wrapEl.scrollLeft + wrapEl.clientWidth / 2 - 40) / S.zoom, y: (wrapEl.scrollTop + wrapEl.clientHeight / 2 - 40) / S.zoom };
}

export function addElement(spec, extra = {}, at = null) {
  const [kind, variant] = spec.split(':');
  const c = at || viewCenter();
  const theme = resolveTheme(S.doc);
  let el;
  change(doc => {
    if (kind === 'node') {
      const titles = { pill: 'SECTION', badge: 'Accelerator', text: 'Text', point: '', image: '' };
      el = { id: uid(doc, 'n'), variant, title: titles[variant] ?? 'New box', x: 0, y: 0 };
      if (variant === 'image') Object.assign(el, { w: 160, h: 120 });
      else if (variant === 'point') Object.assign(el, { w: 2, h: 2 });
      else Object.assign(el, autoSize(theme, el));
      Object.assign(el, extra);
      el.x = snap(c.x - el.w / 2, 8); el.y = snap(c.y - el.h / 2, 8);
      doc.nodes.push(el);
    } else if (kind === 'group') {
      const members = selected(['nodes', 'labels']);
      el = { id: uid(doc, 'g'), variant, label: 'Group', labelStyle: 'inside' };
      if (members.length) {
        const bs = members.map(m => bboxOf(m.el, m.kind));
        const x0 = Math.min(...bs.map(b => b.x)) - 24, y0 = Math.min(...bs.map(b => b.y)) - 40;
        const x1 = Math.max(...bs.map(b => b.x + b.w)) + 24, y1 = Math.max(...bs.map(b => b.y + b.h)) + 24;
        Object.assign(el, { x: snap(x0, 8), y: snap(y0, 8), w: snap(x1 - x0, 8), h: snap(y1 - y0, 8) });
        for (const m of members) m.el.group = el.id;
      } else Object.assign(el, { x: snap(c.x - 160, 8), y: snap(c.y - 100, 8), w: 320, h: 200 });
      doc.groups.push(el);
    } else {
      const texts = { section: '1 · Section', title: 'Figure title', caption: 'Free text', accent: 'Highlight' };
      el = { id: uid(doc, 't'), variant, text: texts[variant] || 'Text', x: snap(c.x - 60, 8), y: snap(c.y, 8) };
      doc.labels.push(el);
    }
  });
  select([el.id]);
  return el;
}

export function deleteSelection() {
  if (!S.sel.size) return;
  change(doc => {
    const del = new Set(S.sel);
    for (const id of del) for (const k of ['nodes', 'labels']) for (const e of doc[k]) if (e.group === id) delete e.group;
    for (const k of ['groups', 'nodes', 'labels', 'edges']) doc[k] = doc[k].filter(e => !del.has(e.id));
    doc.edges = doc.edges.filter(e => !del.has(e.from) && !del.has(e.to));
  });
  select([]);
}

let clipboard = null;
function copySel() {
  const idx = index(S.doc);
  const items = [...S.sel].map(id => idx.get(id)).filter(Boolean);
  const ids = new Set(items.map(i => i.el.id));
  for (const e of S.doc.edges) if (ids.has(e.from) && ids.has(e.to) && !ids.has(e.id)) items.push({ el: e, kind: 'edges' });
  clipboard = items.map(i => ({ kind: i.kind, el: structuredClone(i.el) }));
}
function pasteClip(offset = 16) {
  if (!clipboard?.length) return;
  const map = new Map();
  const added = [];
  change(doc => {
    for (const { kind, el } of clipboard) if (kind !== 'edges') {
      const n = structuredClone(el);
      n.id = uid(doc, kind[0] === 'l' ? 't' : kind[0]);
      map.set(el.id, n.id);
      n.x += offset; n.y += offset;
      doc[kind].push(n); added.push(n.id);
    }
    for (const { kind, el } of clipboard) if (kind !== 'edges' && el.group && map.has(el.group)) {
      doc[kind].find(e => e.id === map.get(el.id)).group = map.get(el.group);
    }
    for (const { kind, el } of clipboard) if (kind === 'edges') {
      if (!map.has(el.from) || !map.has(el.to)) continue;
      const e = structuredClone(el);
      e.id = uid(doc, 'e'); e.from = map.get(el.from); e.to = map.get(el.to);
      if (e.mid != null) e.mid += offset;
      if (e.points) e.points = e.points.map(q => [q[0] + offset, q[1] + offset]);
      doc.edges.push(e);
    }
  });
  select(added);
}
export function duplicate() { copySel(); pasteClip(); }

// ---------- images from the clipboard or dropped files ----------
const CLIP_MARK = 'diagram-studio:copy';
let copiedAt = 0, pasteSeen = false;
const typingIn = t => t?.closest?.('input, textarea, select, [contenteditable], dialog');

function readDataUrl(blob) {
  return new Promise((ok, ko) => { const rd = new FileReader(); rd.onload = () => ok(rd.result); rd.onerror = ko; rd.readAsDataURL(blob); });
}
function imageSize(src) {
  return new Promise(ok => { const im = new Image(); im.onload = () => ok([im.naturalWidth, im.naturalHeight]); im.onerror = () => ok([160, 120]); im.src = src; });
}

/** Put an image file on the canvas: fills the selected empty image box, or adds a new one (at `at`, or the view centre). */
export async function addImageFile(blob, at) {
  const data = await readDataUrl(blob);
  const [iw, ih] = await imageSize(data);
  const src = await storeImage(data);
  const idx = index(S.doc);
  const one = S.sel.size === 1 ? idx.get([...S.sel][0]) : null;
  if (one?.kind === 'nodes' && one.el.variant === 'image' && !one.el.src) {
    const n = one.el;
    change(() => { n.src = src; n.h = Math.max(8, Math.round(n.w * ih / iw)); });
    return n;
  }
  const k = Math.min(1, 360 / iw, 360 / ih);                       // keep big screenshots at a sensible size
  const w = Math.max(16, snap(iw * k, 8)), h = Math.max(16, Math.round(ih * k));
  return addElement('node:image', { src, w, h }, at);
}

window.addEventListener('copy', ev => {
  if (typingIn(ev.target) || Date.now() - copiedAt > 500 || !clipboard?.length) return;
  ev.clipboardData.setData('text/plain', CLIP_MARK);              // so a later paste knows our boxes are the newest copy
  ev.preventDefault();
});

window.addEventListener('paste', ev => {
  if (typingIn(ev.target)) return;
  pasteSeen = true;
  const dt = ev.clipboardData;
  if (dt?.getData('text/plain') === CLIP_MARK && clipboard) { ev.preventDefault(); pasteClip(24); return; }
  const file = [...(dt?.items || [])].find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
  if (file) { ev.preventDefault(); addImageFile(file).catch(e => toast(e.message)); return; }
  if (clipboard) { ev.preventDefault(); pasteClip(24); }
});

wrapEl.addEventListener('drop', ev => {
  const files = [...(ev.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  ev.preventDefault(); ev.stopPropagation();
  const p = toDoc(ev);
  (async () => { for (const [i, f] of files.entries()) await addImageFile(f, { x: p.x + i * 24, y: p.y + i * 24 }); })().catch(e => toast(e.message));
});

export function connect() {
  const its = selected(['nodes', 'groups']);
  if (its.length < 2) { toast('Selecciona 2 o más cajas (en orden) para conectarlas'); return; }
  const ids = [];
  change(doc => {
    for (let i = 0; i < its.length - 1; i++) {
      const e = { id: uid(doc, 'e'), from: its[i].el.id, to: its[i + 1].el.id, variant: 'default', arrow: 'end' };
      doc.edges.push(e); ids.push(e.id);
    }
  });
  select(ids);
}

export function arrange(cmd) {
  const its = selected();
  if (cmd === 'front' || cmd === 'back') {
    change(doc => {
      for (const k of KINDS) {
        const sel = doc[k].filter(e => S.sel.has(e.id)), rest = doc[k].filter(e => !S.sel.has(e.id));
        doc[k] = cmd === 'front' ? rest.concat(sel) : sel.concat(rest);
      }
    });
    return;
  }
  if (cmd === 'forward' || cmd === 'backward') {
    // one step: jump over the next (or previous) element of the same kind that overlaps the selection
    change(doc => {
      for (const k of KINDS) {
        const arr = doc[k];
        const idxs = arr.map((e, i) => (S.sel.has(e.id) ? i : -1)).filter(i => i >= 0);
        if (!idxs.length) continue;
        const boxes = idxs.map(i => bboxOf(arr[i], k));
        const hits = j => { const o = bboxOf(arr[j], k); return boxes.some(b => o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h); };
        const sel = idxs.map(i => arr[i]);
        if (cmd === 'forward') {
          let j = idxs[idxs.length - 1] + 1;
          while (j < arr.length && (S.sel.has(arr[j].id) || !hits(j))) j++;
          if (j >= arr.length) continue;
          const rest = arr.filter(e => !S.sel.has(e.id));
          const at = rest.indexOf(arr[j]) + 1;
          doc[k] = rest.slice(0, at).concat(sel, rest.slice(at));
        } else {
          let j = idxs[0] - 1;
          while (j >= 0 && (S.sel.has(arr[j].id) || !hits(j))) j--;
          if (j < 0) continue;
          const rest = arr.filter(e => !S.sel.has(e.id));
          const at = rest.indexOf(arr[j]);
          doc[k] = rest.slice(0, at).concat(sel, rest.slice(at));
        }
      }
    });
    return;
  }
  if (cmd === 'fitText') {
    const theme = resolveTheme(S.doc);
    change(() => { for (const it of its) if (it.kind === 'nodes') Object.assign(it.el, autoSize(theme, { ...it.el })); });
    return;
  }
  if (its.length < 2) { toast('Selecciona al menos 2 elementos'); return; }
  const bs = its.map(it => ({ it, b: bboxOf(it.el, it.kind) }));
  const set = (it, x, y) => { if (x != null) it.el.x = Math.round(x); if (y != null) it.el.y = Math.round(y); };
  change(() => {
    const minX = Math.min(...bs.map(o => o.b.x)), maxX = Math.max(...bs.map(o => o.b.x + o.b.w));
    const minY = Math.min(...bs.map(o => o.b.y)), maxY = Math.max(...bs.map(o => o.b.y + o.b.h));
    const ref = bs[0].b;
    switch (cmd) {
      case 'alignL': bs.forEach(o => set(o.it, minX)); break;
      case 'alignR': bs.forEach(o => set(o.it, maxX - o.b.w)); break;
      case 'alignCx': bs.forEach(o => set(o.it, ref.x + ref.w / 2 - o.b.w / 2)); break;
      case 'alignT': bs.forEach(o => set(o.it, null, minY)); break;
      case 'alignB': bs.forEach(o => set(o.it, null, maxY - o.b.h)); break;
      case 'alignCy': bs.forEach(o => set(o.it, null, ref.y + ref.h / 2 - o.b.h / 2)); break;
      case 'sameSize': bs.forEach(o => { if (o.it.kind !== 'labels') { o.it.el.w = ref.w; o.it.el.h = ref.h; } }); break;
      case 'distH': {
        const s = [...bs].sort((a, b) => a.b.x - b.b.x);
        const gap = (maxX - minX - s.reduce((t, o) => t + o.b.w, 0)) / (s.length - 1);
        let x = minX; s.forEach(o => { set(o.it, x); x += o.b.w + gap; });
        break;
      }
      case 'distV': {
        const s = [...bs].sort((a, b) => a.b.y - b.b.y);
        const gap = (maxY - minY - s.reduce((t, o) => t + o.b.h, 0)) / (s.length - 1);
        let y = minY; s.forEach(o => { set(o.it, null, y); y += o.b.h + gap; });
        break;
      }
    }
  });
}

// ---------- keyboard ----------
window.addEventListener('keydown', ev => {
  const t = ev.target;
  if (t.closest && t.closest('input, textarea, select, [contenteditable], dialog')) return;
  const mod = ev.metaKey || ev.ctrlKey;
  const k = ev.key;
  if (mod && k.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if (mod && k.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (mod && k.toLowerCase() === 'd') { ev.preventDefault(); duplicate(); return; }
  if (mod && (k === ']' || k === '}' || ev.code === 'BracketRight')) { ev.preventDefault(); arrange(ev.shiftKey ? 'front' : 'forward'); return; }
  if (mod && (k === '[' || k === '{' || ev.code === 'BracketLeft')) { ev.preventDefault(); arrange(ev.shiftKey ? 'back' : 'backward'); return; }
  if (mod && k.toLowerCase() === 'c') { copySel(); copiedAt = Date.now(); return; }
  if (mod && k.toLowerCase() === 'v') {
    // The browser fires a 'paste' event next (it may hold an image). If none comes, paste our own copy.
    pasteSeen = false;
    setTimeout(() => { if (!pasteSeen && clipboard) pasteClip(24); }, 80);
    return;
  }
  if (mod && k.toLowerCase() === 'a') { ev.preventDefault(); select(['groups', 'nodes', 'labels'].flatMap(k2 => S.doc[k2].map(e => e.id))); return; }
  if (k === 'Backspace' || k === 'Delete') { ev.preventDefault(); deleteSelection(); return; }
  if (k === 'Escape') { select([]); return; }
  if (k.startsWith('Arrow') && S.sel.size) {
    ev.preventDefault();
    const step = ev.shiftKey ? 8 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    const ids = movingSet();
    change(doc => {
      for (const kk of ['nodes', 'groups', 'labels']) for (const e of doc[kk]) if (ids.has(e.id)) { e.x += d[0]; e.y += d[1]; }
    });
  }
});
