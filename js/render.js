// JSON document -> SVG markup. The same function draws the editor view and the clean export.
import { resolveTheme, styleOf, color } from './theme.js';
import { wrap, measure, esc } from './text.js';
import { srcFor } from './assets.js';
import { nodeFont, index, contentBox } from './model.js';
import { box, route, along, midSegment, curveSegments, sampleCurve } from './router.js';
import { layoutSvg, guidesSvg } from './layout.js';

const r1 = v => Math.round(v * 100) / 100;

function textBlock(lines, f, x, topY, anchor, fill, lh) {
  if (!lines.length) return '';
  const ls = f.tracking ? ` letter-spacing="${r1(f.tracking * f.size)}"` : '';
  const style = `font-family="${esc(f.family)}" font-size="${r1(f.size)}" font-weight="${f.weight}"${f.italic ? ' font-style="italic"' : ''}${ls}`;
  const tsp = lines.map((l, i) => {
    const y = topY + i * f.size * lh + (lh * f.size - f.size) / 2 + f.size * 0.8;
    return `<tspan x="${r1(x)}" y="${r1(y)}">${esc(l) || ' '}</tspan>`;
  }).join('');
  return `<text ${style} fill="${fill}" text-anchor="${anchor}" xml:space="preserve">${tsp}</text>`;
}

// Layout of a node's text, shared by SVG and PPTX export.
export function layoutNode(theme, nd) {
  const st = styleOf(theme, 'node', nd);
  const shape = nd.shape || st.shape || 'rect';
  const pad = st.padding ?? (shape === 'pill' ? 12 : theme.padding);
  const tf = nodeFont(theme, st, 'title'), sf = nodeFont(theme, st, 'sub');
  const hasBadge = !!nd.number;
  const letter = nd.numberStyle === 'letter';
  const badgeW = hasBadge ? (letter ? 26 : 32) : 0;
  const align = nd.align || st.align || (hasBadge ? 'left' : 'center');
  const imgH = nd.variant === 'image' ? nd.h : 0;
  const avail = Math.max(10, nd.w - pad * 2 - badgeW);
  const tl = wrap(nd.title || '', tf, avail), sl = wrap(nd.subtitle || '', sf, avail);
  const lh = Number(st.lineHeight) || theme.lineHeight;
  const gap = tl.length && sl.length ? 4 : 0;
  const blockH = tl.length * tf.size * lh + gap + sl.length * sf.size * lh;
  let top = nd.y + nd.h / 2 - blockH / 2;
  if (nd.variant === 'image') top = nd.y + imgH + 6;
  const tx = align === 'left' ? nd.x + pad + badgeW : align === 'right' ? nd.x + nd.w - pad : nd.x + nd.w / 2;
  return { st, shape, pad, tf, sf, tl, sl, lh, gap, blockH, top, tx, align, badgeW, letter };
}

export function nodeColors(theme, st, nd) {
  const dark = ['dark', 'accentSolid', 'pill', 'badge'].includes(nd.variant);
  return {
    fill: color(theme, st.fill), stroke: color(theme, st.stroke),
    text: color(theme, st.text || 'ink'), sub: color(theme, st.sub || 'muted'),
    badgeFill: color(theme, st.badgeFill || (nd.variant === 'accent' ? 'accent' : dark ? 'white' : 'ink')),
    badgeText: color(theme, st.badgeText || (dark && nd.variant !== 'accent' ? 'dark' : 'white')),
    letter: color(theme, st.letterColor || (dark ? 'white' : 'accent')),
  };
}

function renderNode(theme, nd) {
  if (nd.variant === 'point') return '';
  const L = layoutNode(theme, nd);
  const c = nodeColors(theme, L.st, nd);
  const sw = L.st.strokeWidth ?? theme.stroke;
  const strokeAttr = c.stroke === 'none' ? 'stroke="none"' : `stroke="${c.stroke}" stroke-width="${sw}"${L.st.dash && L.st.dash !== 'none' ? ` stroke-dasharray="${L.st.dash}"` : ''}`;
  let s = '';
  if (nd.variant === 'image') {
    if (nd.src) s += `<image href="${esc(srcFor(nd.src))}" x="${nd.x}" y="${nd.y}" width="${nd.w}" height="${nd.h}" preserveAspectRatio="xMidYMid meet"/>`;
    else s += `<rect x="${nd.x}" y="${nd.y}" width="${nd.w}" height="${nd.h}" fill="${color(theme, 'soft')}" stroke="${color(theme, 'border')}" stroke-dasharray="3 3"/>`;
  } else if (c.fill !== 'none' || c.stroke !== 'none') {
    if (L.shape === 'circle') s += `<ellipse cx="${r1(nd.x + nd.w / 2)}" cy="${r1(nd.y + nd.h / 2)}" rx="${r1(nd.w / 2)}" ry="${r1(nd.h / 2)}" fill="${c.fill}" ${strokeAttr}/>`;
    else {
      const r = L.shape === 'pill' ? Math.min(nd.w, nd.h) / 2 : (L.st.radius ?? theme.radius);
      s += `<rect x="${nd.x}" y="${nd.y}" width="${nd.w}" height="${nd.h}" rx="${r1(r)}" fill="${c.fill}" ${strokeAttr}/>`;
    }
  }
  if (nd.number) {
    const bx = nd.x + L.pad + (L.letter ? 9 : 12), by = nd.y + nd.h / 2;
    if (L.letter) {
      s += `<text x="${r1(bx)}" y="${r1(by + theme.size.letter * 0.36)}" text-anchor="middle" font-family="${esc(theme.font.family)}" font-size="${theme.size.letter * theme.font.scale}" font-weight="700" fill="${c.letter}">${esc(nd.number)}</text>`;
    } else {
      s += `<circle cx="${r1(bx)}" cy="${r1(by)}" r="12" fill="${c.badgeFill}"/>`;
      s += `<text x="${r1(bx)}" y="${r1(by + theme.size.number * 0.36)}" text-anchor="middle" font-family="${esc(theme.font.family)}" font-size="${theme.size.number}" font-weight="700" fill="${c.badgeText}">${esc(nd.number)}</text>`;
    }
  }
  const anchor = L.align === 'left' ? 'start' : L.align === 'right' ? 'end' : 'middle';
  s += textBlock(L.tl, L.tf, L.tx, L.top, anchor, c.text, L.lh);
  s += textBlock(L.sl, L.sf, L.tx, L.top + L.tl.length * L.tf.size * L.lh + L.gap, anchor, c.sub, L.lh);
  // style.rotate (degrees, e.g. -90 for vertical text reading upwards) turns the node about its centre
  if (L.st.rotate) s = `<g transform="rotate(${Number(L.st.rotate)} ${r1(nd.x + nd.w / 2)} ${r1(nd.y + nd.h / 2)})">${s}</g>`;
  return s;
}

export function labelFont(theme, st) {
  return { family: st.fontFamily || theme.font.family, size: (st.fontSize || 12) * theme.font.scale, weight: st.weight || 400, italic: !!st.italic, uppercase: !!st.uppercase, tracking: st.tracking || 0 };
}

export function layoutLabel(theme, lb) {
  const st = styleOf(theme, 'label', lb);
  const f = labelFont(theme, st);
  const lines = wrap(lb.text, f, lb.w || 0);
  const w = lb.w || Math.max(8, ...lines.map(l => measure(l, f)));
  const h = Math.max(f.size, lines.length * f.size * theme.lineHeight);
  const align = lb.align || st.align || 'left';
  const x = align === 'center' ? lb.x + w / 2 : align === 'right' ? lb.x + w : lb.x;
  return { st, f, lines, w, h, align, x };
}

function renderLabel(theme, lb) {
  const L = layoutLabel(theme, lb);
  lb._w = L.w; lb._h = L.h;
  const anchor = L.align === 'center' ? 'middle' : L.align === 'right' ? 'end' : 'start';
  const t = textBlock(L.lines, L.f, L.x, lb.y, anchor, color(theme, L.st.color || 'ink'), theme.lineHeight);
  return L.st.rotate ? `<g transform="rotate(${Number(L.st.rotate)} ${r1(lb.x + L.w / 2)} ${r1(lb.y + L.h / 2)})">${t}</g>` : t;
}

export function groupLabelLayout(theme, g) {
  const st = styleOf(theme, 'group', g);
  const f = { family: theme.font.family, size: (st.labelSize || 10.5) * theme.font.scale, weight: 700, uppercase: true, tracking: 0.14 };
  const text = g.label ? String(g.label).toUpperCase() : '';
  const tw = text ? measure(text, f) : 0;
  return { st, f, text, tw };
}

function renderGroup(theme, g) {
  const { st, f, text, tw } = groupLabelLayout(theme, g);
  const fill = color(theme, st.fill), stroke = color(theme, st.stroke);
  const sw = st.strokeWidth ?? theme.stroke;
  let s = `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="${st.radius ?? 12}" fill="${fill}" ${stroke === 'none' ? 'stroke="none"' : `stroke="${stroke}" stroke-width="${sw}"${st.dash && st.dash !== 'none' ? ` stroke-dasharray="${st.dash}"` : ''}`}/>`;
  if (!text || g.labelStyle === 'none') return s;
  const lc = color(theme, st.label || 'muted');
  const align = g.labelAlign || 'left';
  const ls = r1(f.tracking * f.size);
  const tAttr = (x, y, fillc, anchor = 'start') => `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" font-family="${esc(f.family)}" font-size="${r1(f.size)}" font-weight="700" letter-spacing="${ls}" fill="${fillc}">${esc(text)}</text>`;
  const ax = align === 'center' ? g.x + g.w / 2 : align === 'right' ? g.x + g.w - 16 : g.x + 16;
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
  switch (g.labelStyle) {
    case 'pill': {
      const pw = tw + 26, ph = 22;
      const px = align === 'center' ? g.x + g.w / 2 - pw / 2 : align === 'right' ? g.x + g.w - 16 - pw : g.x + 16;
      s += `<rect x="${r1(px)}" y="${r1(g.y - ph / 2)}" width="${r1(pw)}" height="${ph}" rx="${ph / 2}" fill="${color(theme, st.pillFill || 'dark')}"/>`;
      s += tAttr(px + 13, g.y + f.size * 0.36, color(theme, 'white'));
      break;
    }
    case 'tab': {
      const pw = tw + 20;
      const px = align === 'center' ? g.x + g.w / 2 - pw / 2 : align === 'right' ? g.x + g.w - 16 - pw : g.x + 16;
      s += `<rect x="${r1(px)}" y="${r1(g.y - 9)}" width="${r1(pw)}" height="18" fill="${color(theme, 'paper')}"/>`;
      s += tAttr(px + 10, g.y + f.size * 0.36, lc);
      break;
    }
    case 'above':
      s += tAttr(ax, g.y - 10, lc, anchor);
      break;
    default: // inside
      s += tAttr(ax, g.y + 14 + f.size * 0.8, lc, anchor);
  }
  return s;
}

function markerId(c, start) { return `ah${start ? 's' : ''}-${c.replace(/[^a-z0-9]/gi, '')}`; }

export function edgeGeometry(theme, doc, e, idx) {
  const A = idx.get(e.from), B = idx.get(e.to);
  if (!A || !B) return null;
  const r = route(e, box(A.el), box(B.el));
  e._path = r.pts; e._midAxis = r.midAxis; e._curve = null;
  if (e.shape === 'straight') { e._path = [r.pts[0], r.pts[r.pts.length - 1]]; e._midAxis = null; }
  else if (e.shape === 'curved') { e._curve = curveSegments(e, r); e._path = sampleCurve(e._curve); e._midAxis = null; }
  return r;
}

function renderEdge(theme, e, markers) {
  const st = styleOf(theme, 'edge', e);
  const c = color(theme, st.color || 'line');
  const w = st.width ?? theme.edgeWidth;
  const pts = e._path;
  if (!pts || pts.length < 2) return '';
  const P = q => `${r1(q[0])} ${r1(q[1])}`;
  const d = e._curve ? `M${P(e._curve[0].a)}` + e._curve.map(g => ` C${P(g.c1)} ${P(g.c2)} ${P(g.b)}`).join('')
    : 'M' + pts.map(P).join(' L');
  const arrowEnd = e.arrow === 'end' || e.arrow === 'both', arrowStart = e.arrow === 'start' || e.arrow === 'both';
  if (arrowEnd) markers.add(c + '|e'); if (arrowStart) markers.add(c + '|s');
  let s = `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"${st.dash && st.dash !== 'none' ? ` stroke-dasharray="${st.dash}"` : ''}${arrowEnd ? ` marker-end="url(#${markerId(c)})"` : ''}${arrowStart ? ` marker-start="url(#${markerId(c, true)})"` : ''}/>`;
  if (e.label) {
    const p = along(pts, e.labelPos ?? 0.5);
    const f = { family: theme.font.family, size: (st.labelSize || 10.5) * theme.font.scale, weight: st.labelWeight || 400, italic: st.labelItalic ?? true, uppercase: !!st.labelUppercase, tracking: st.labelUppercase ? 0.12 : 0 };
    const lines = wrap(e.label, f, 0);
    const lw = Math.max(...lines.map(l => measure(l, f)));
    const lh = lines.length * f.size * theme.lineHeight;
    const lc = color(theme, st.labelColor || (st.color === 'accent' || st.color === 'accentDashed' ? 'accentInk' : 'muted'));
    let x = p.x, y, anchor = 'middle';
    if (e.labelOnLine) {
      y = p.y - lh / 2;
      s += `<rect x="${r1(x - lw / 2 - 8)}" y="${r1(y - 2)}" width="${r1(lw + 16)}" height="${r1(lh + 4)}" fill="${color(theme, 'paper')}"/>`;
    } else if (p.horizontal || e._curve) y = p.y - lh - 4;
    else { x = p.x + 8; y = p.y - lh / 2; anchor = 'start'; }
    s += textBlock(lines, f, x, y, anchor, lc, theme.lineHeight);
  }
  return s;
}

function defs(theme, markers) {
  const a = theme.arrowSize;
  let s = '';
  for (const m of markers) {
    const [c, kind] = m.split('|');
    const start = kind === 's';
    s += `<marker id="${markerId(c, start)}" viewBox="0 0 10 10" refX="${start ? 1 : 9}" refY="5" markerWidth="${a}" markerHeight="${a}" markerUnits="userSpaceOnUse" orient="${start ? 'auto-start-reverse' : 'auto'}"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>`;
  }
  return s;
}

const safeId = id => String(id).replace(/[^\w-]/g, '_');

// opts: { editor, selection:Set, crop:'content'|'canvas', margin, background:'none'|hex }
export function renderSVG(doc, opts = {}) {
  const theme = resolveTheme(doc);
  const idx = index(doc);
  for (const e of doc.edges) edgeGeometry(theme, doc, e, idx);
  const markers = new Set();
  const wrapEl = (el, kind, inner) => opts.editor
    ? `<g data-id="${esc(el.id)}" data-kind="${kind}">${inner}</g>`
    : `<g id="${safeId(el.id)}">${inner}</g>`;

  const groups = doc.groups.map(g => wrapEl(g, 'groups', renderGroup(theme, g))).join('');
  const edges = doc.edges.map(e => {
    let inner = renderEdge(theme, e, markers);
    if (opts.editor && e._path) inner += `<path class="hit" d="M${e._path.map(p => p.join(' ')).join(' L')}" fill="none" stroke="transparent" stroke-width="12"/>`;
    return wrapEl(e, 'edges', inner);
  }).join('');
  const nodes = doc.nodes.map(n => {
    let inner = renderNode(theme, n);
    if (opts.editor && n.variant === 'point') inner = `<circle cx="${n.x + n.w / 2}" cy="${n.y + n.h / 2}" r="4" fill="${color(theme, 'faint')}"/>`;
    if (opts.editor && (n.variant === 'text' || n.variant === 'image')) inner = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="transparent"${rotAttr(n)}/>` + inner;
    return wrapEl(n, 'nodes', inner);
  }).join('');
  const labels = doc.labels.map(l => {
    let inner = renderLabel(theme, l);
    if (opts.editor) inner = `<rect x="${l.x}" y="${l.y}" width="${l._w}" height="${l._h}" fill="transparent"${rotAttr(l, l._w, l._h)}/>` + inner;
    return wrapEl(l, 'labels', inner);
  }).join('');

  const cv = doc.meta.canvas;
  let vb;
  if (opts.editor || opts.crop === 'canvas') vb = { x: 0, y: 0, w: cv.w, h: cv.h };
  else {
    const b = contentBox(doc), m = opts.margin ?? 16;
    vb = { x: Math.floor(b.x - m), y: Math.floor(b.y - m), w: Math.ceil(b.w + 2 * m), h: Math.ceil(b.h + 2 * m) };
  }
  const bg = opts.background && opts.background !== 'none'
    ? `<rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="${opts.background}"/>` : '';
  const scale = opts.scale || 1;
  const title = doc.meta.title ? `<title>${esc(doc.meta.title)}</title>` : '';
  const desc = !opts.editor && doc.meta.caption ? `<desc>${esc(String(doc.meta.caption).trim())}</desc>` : '';
  const overlay = opts.editor ? overlayLayer(doc, idx, opts) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${vb.w * scale}" height="${vb.h * scale}">${title}${desc}<defs>${defs(theme, markers)}</defs>${bg}${opts.editor && opts.layout ? layoutSvg(doc.meta) : ''}<g id="groups">${groups}</g><g id="edges">${edges}</g><g id="nodes">${nodes}</g><g id="labels">${labels}</g>${overlay}</svg>`;
}

/** Rotation (degrees) of a node or label, from its own style. */
export const rotOf = el => Number(el.style?.rotate) || 0;
function rotAttr(el, w = el.w, h = el.h) {
  const a = rotOf(el);
  return a ? ` transform="rotate(${a} ${r1(el.x + w / 2)} ${r1(el.y + h / 2)})"` : '';
}

export function bboxOf(el, kind) {
  if (kind === 'labels') return { x: el.x, y: el.y, w: el._w || el.w || 40, h: el._h || 16 };
  if (kind === 'edges') {
    const p = el._path || [[0, 0]];
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

function overlayLayer(doc, idx, opts) {
  const sel = opts.selection || new Set();
  let s = '<g id="overlay" pointer-events="none">';
  for (const id of sel) {
    const it = idx.get(id);
    if (!it) continue;
    if (it.kind === 'edges') {
      const p = it.el._path;
      if (!p) continue;
      s += `<path d="M${p.map(q => q.join(' ')).join(' L')}" fill="none" stroke="#2F7CF6" stroke-width="3" stroke-opacity=".35"/>`;
      if (sel.size === 1) {
        const m = midSegment(p, it.el._midAxis);
        if (m) s += `<circle class="handle" data-handle="mid" cx="${m.x}" cy="${m.y}" r="5.5" fill="#fff" stroke="#2F7CF6" stroke-width="1.5" pointer-events="all" style="cursor:${it.el._midAxis === 'x' ? 'ew-resize' : 'ns-resize'}"/>`;
      }
      continue;
    }
    const b = bboxOf(it.el, it.kind);
    const rot = it.kind === 'groups' ? 0 : rotOf(it.el);
    if (rot) s += `<g transform="rotate(${rot} ${r1(b.x + b.w / 2)} ${r1(b.y + b.h / 2)})">`;
    s += `<rect x="${b.x - 3}" y="${b.y - 3}" width="${b.w + 6}" height="${b.h + 6}" fill="none" stroke="#2F7CF6" stroke-width="1.2" stroke-dasharray="4 3" rx="3"/>`;
    if (sel.size === 1 && it.kind !== 'labels' && it.el.variant !== 'point') {
      const hs = [['nw', b.x, b.y], ['ne', b.x + b.w, b.y], ['sw', b.x, b.y + b.h], ['se', b.x + b.w, b.y + b.h], ['e', b.x + b.w, b.y + b.h / 2], ['s', b.x + b.w / 2, b.y + b.h], ['w', b.x, b.y + b.h / 2], ['n', b.x + b.w / 2, b.y]];
      for (const [h, x, y] of hs) s += `<rect class="handle" data-handle="${h}" x="${x - 4}" y="${y - 4}" width="8" height="8" fill="#fff" stroke="#2F7CF6" stroke-width="1.2" pointer-events="all" style="cursor:${h}-resize"/>`;
    }
    if (sel.size === 1 && it.kind === 'labels') {
      s += `<rect class="handle" data-handle="e" x="${b.x + b.w - 1}" y="${b.y + b.h / 2 - 4}" width="8" height="8" fill="#fff" stroke="#2F7CF6" stroke-width="1.2" pointer-events="all" style="cursor:e-resize"/>`;
    }
    if (sel.size === 1 && it.kind !== 'groups' && it.el.variant !== 'point') {
      const cx = b.x + b.w / 2, ty = b.y - 3;
      s += `<line x1="${cx}" y1="${ty}" x2="${cx}" y2="${ty - 22}" stroke="#2F7CF6" stroke-width="1"/>`;
      s += `<circle class="handle" data-handle="rot" cx="${cx}" cy="${ty - 26}" r="5" fill="#fff" stroke="#2F7CF6" stroke-width="1.5" pointer-events="all" style="cursor:grab"/>`;
    }
    if (rot) s += '</g>';
  }
  // several elements: one frame around all of them, with handles to scale the whole set
  const multi = [...sel].map(id => idx.get(id)).filter(it => it && it.kind !== 'edges');
  if (multi.length > 1) {
    const bs = multi.map(it => bboxOf(it.el, it.kind));
    const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y));
    const x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
    const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    s += `<rect x="${x0 - 8}" y="${y0 - 8}" width="${x1 - x0 + 16}" height="${y1 - y0 + 16}" fill="none" stroke="#2F7CF6" stroke-width="1" stroke-opacity=".7"/>`;
    const hs = [['nw', x0 - 8, y0 - 8], ['ne', x1 + 8, y0 - 8], ['sw', x0 - 8, y1 + 8], ['se', x1 + 8, y1 + 8], ['e', x1 + 8, ym], ['s', xm, y1 + 8], ['w', x0 - 8, ym], ['n', xm, y0 - 8]];
    for (const [h, x, y] of hs) s += `<rect class="handle" data-handle="m-${h}" x="${x - 4}" y="${y - 4}" width="8" height="8" fill="#2F7CF6" stroke="#fff" stroke-width="1.2" pointer-events="all" style="cursor:${h}-resize"/>`;
  }
  if (opts.layout) s += guidesSvg(doc.meta);
  if (opts.marquee) {
    const m = opts.marquee;
    s += `<rect x="${Math.min(m.x0, m.x1)}" y="${Math.min(m.y0, m.y1)}" width="${Math.abs(m.x1 - m.x0)}" height="${Math.abs(m.y1 - m.y0)}" fill="#2F7CF6" fill-opacity=".06" stroke="#2F7CF6" stroke-dasharray="3 3"/>`;
  }
  for (const g of opts.guides || []) {
    s += g.axis === 'x' ? `<line x1="${g.v}" x2="${g.v}" y1="-5000" y2="5000" stroke="#E8487F" stroke-width=".8"/>` : `<line y1="${g.v}" y2="${g.v}" x1="-5000" x2="5000" stroke="#E8487F" stroke-width=".8"/>`;
  }
  return s + '</g>';
}
