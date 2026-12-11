// Export: clean SVG, PNG (transparent, any scale), PPTX with native editable shapes, JSON.
import { S } from './state.js';
import { renderSVG, layoutNode, nodeColors, layoutLabel, groupLabelLayout, edgeGeometry } from './render.js';
import { resolveTheme, styleOf, color } from './theme.js';
import { clean, index, contentBox } from './model.js';
import { along } from './router.js';
import { wrap, measure } from './text.js';
import { srcFor } from './assets.js';

export function fileBase() {
  return (S.doc.meta.title || S.ref?.name || 'diagram').replace(/\.json$/i, '').replace(/[^\w\-. ]+/g, '_').trim() || 'diagram';
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// The figure caption (meta.caption) is not part of the figure: it is added under it only when asked (o.caption).
function withCaption(doc, o) {
  const text = String(doc.meta.caption || '').trim();
  if (!o.caption || !text) return doc;
  renderSVG(doc, {});   // sizes labels and edge paths so the content box is right
  const cv = doc.meta.canvas, canvas = o.crop === 'canvas';
  const b = canvas ? { x: 24, y: 0, w: cv.w - 48, h: cv.h } : contentBox(doc);
  const lb = { id: '_figcaption', variant: 'caption', text, x: Math.round(b.x), y: Math.round(b.y + b.h + 20), w: Math.max(120, Math.round(b.w)), style: { fontSize: 14 } };
  doc.labels.push(lb);
  if (canvas) cv.h = Math.ceil(lb.y + layoutLabel(resolveTheme(doc), lb).h + 20);
  return doc;
}

export function svgString(o = {}) {
  const doc = withCaption(structuredClone(clean(o.doc || S.doc)), o);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + renderSVG(doc, { crop: o.crop || 'content', margin: o.margin ?? 16, background: o.background || 'none' });
}

// Same SVG with every linked picture embedded, so it is self-contained (needed for PNG and for sharing the .svg).
export async function svgStringInline(o = {}) {
  let svg = svgString(o);
  const hrefs = [...new Set([...svg.matchAll(/<image href="([^"]+)"/g)].map(m => m[1]).filter(h => !h.startsWith('data:')))];
  for (const h of hrefs) {
    try { svg = svg.split(`href="${h}"`).join(`href="${await toDataUrl(h.replace(/&amp;/g, '&'))}"`); } catch { /* keep link */ }
  }
  return svg;
}

export async function pngBlob(o = {}) {
  const svg = await svgStringInline(o);
  const m = svg.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/);
  const w = Number(m[3]), hh = Number(m[4]);
  const scale = o.scale || 4;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('No se pudo rasterizar el SVG')); img.src = url; });
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(hh * scale);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  const d = o.doc || S.doc;
  return setPngDpi(blob, Math.round(96 * scale), { title: d.meta.title, caption: d.meta.caption });
}

// Write a pHYs chunk so Word/PowerPoint place the PNG at its intended physical size, and the figure's
// title and caption as the file's metadata (PNG text fields + XMP, read by Finder, Explorer, Lightroom…).
function pngChunk(type, data) {
  const c = new Uint8Array(12 + data.length), dv = new DataView(c.buffer);
  dv.setUint32(0, data.length); c.set(new TextEncoder().encode(type), 4); c.set(data, 8);
  dv.setUint32(8 + data.length, crc32(c.subarray(4, 8 + data.length)));
  return c;
}
const itxt = (key, text) => { const e = new TextEncoder(); return pngChunk('iTXt', new Uint8Array([...e.encode(key), 0, 0, 0, 0, 0, ...e.encode(text)])); };
const xmlEsc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function xmp({ title, caption }) {
  const alt = t => `<rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(t)}</rdf:li></rdf:Alt>`;
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">`
    + (title ? `<dc:title>${alt(title)}</dc:title>` : '') + (caption ? `<dc:description>${alt(caption)}</dc:description>` : '')
    + `<xmp:CreatorTool>Diagram Studio</xmp:CreatorTool></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`;
}
async function setPngDpi(blob, dpi, meta = {}) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const phys = new Uint8Array(9), dv = new DataView(phys.buffer);
  dv.setUint32(0, ppm); dv.setUint32(4, ppm); phys[8] = 1;
  const title = String(meta.title || '').trim(), caption = String(meta.caption || '').trim();
  const chunks = [pngChunk('pHYs', phys)];
  if (title) chunks.push(itxt('Title', title));
  if (caption) chunks.push(itxt('Description', caption));
  chunks.push(itxt('Software', 'Diagram Studio'));
  if (title || caption) chunks.push(itxt('XML:com.adobe.xmp', xmp({ title, caption })));
  return new Blob([buf.subarray(0, 33), ...chunks, buf.subarray(33)], { type: 'image/png' });
}
/** A plain .zip (no compression) from [{ name, data: Blob | string }]. */
export async function zipBlob(entries) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const e of entries) {
    const data = typeof e.data === 'string' ? enc.encode(e.data) : new Uint8Array(await e.data.arrayBuffer());
    const name = enc.encode(e.name), crc = crc32(data);
    const common = [...u16(0x0800), ...u16(0), ...u16(time), ...u16(date), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
    const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...common]);
    parts.push(head, name, data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += head.length + name.length + data.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(size), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

let crcT;
function crc32(b) {
  if (!crcT) { crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (const x of b) c = crcT[(c ^ x) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export async function copyPng(o) {
  const blob = await pngBlob(o);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

// ---------------- PPTX ----------------
const hex = c => (c && c !== 'none' ? c.replace('#', '').toUpperCase().slice(0, 6) : null);
const dashType = d => (!d || d === 'none' ? 'solid' : /^[12]\s/.test(d) ? 'sysDot' : /^8\s/.test(d) ? 'lgDash' : 'dash');

async function toDataUrl(src) {
  if (!src || src.startsWith('data:')) return src;
  src = srcFor(src);
  if (src.startsWith('data:')) return src;
  const r = await fetch(src);
  const b = await r.blob();
  return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
}

export async function pptxBlob(o = {}) {
  if (!window.PptxGenJS) throw new Error('No se cargó la librería PptxGenJS');
  const doc = withCaption(structuredClone(clean(o.doc || S.doc)), o);
  const theme = resolveTheme(doc);
  renderSVG(doc, {}); // computes edge paths and label sizes
  const idx = index(doc);
  for (const e of doc.edges) edgeGeometry(theme, doc, e, idx);
  const b = contentBox(doc), m = o.margin ?? 16;
  const vb = { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m };
  const s = Math.min(1, 13.333 / (vb.w / 96));          // fit wide figures to a 16:9 slide width
  const IN = v => (v / 96) * s;                           // px -> inches
  const X = v => IN(v - vb.x), Y = v => IN(v - vb.y);
  const PT = v => Math.round(v * 0.75 * s * 10) / 10;     // px -> points
  const face = theme.font.pptx || 'Arial';

  const pptx = new window.PptxGenJS();
  pptx.defineLayout({ name: 'FIG', width: Math.max(1, IN(vb.w)), height: Math.max(1, IN(vb.h)) });
  pptx.layout = 'FIG';
  pptx.title = doc.meta.title || 'Diagram';
  if (doc.meta.caption) pptx.subject = String(doc.meta.caption).trim();
  const slide = pptx.addSlide();
  if (o.background && o.background !== 'none') slide.background = { color: hex(o.background) };

  const line = (c, w, dash) => (c === 'none' ? { type: 'none' } : { color: hex(c), width: PT(w), dashType: dashType(dash) });
  const fill = c => (c === 'none' ? { type: 'none' } : { color: hex(c) });

  // groups
  for (const g of doc.groups) {
    const { st, f, text, tw } = groupLabelLayout(theme, g);
    const rad = Math.min(IN(st.radius ?? 12), IN(Math.min(g.w, g.h)) / 2);
    slide.addShape(rad > 0 ? 'roundRect' : 'rect', { x: X(g.x), y: Y(g.y), w: IN(g.w), h: IN(g.h), rectRadius: rad, fill: fill(color(theme, st.fill)), line: line(color(theme, st.stroke), st.strokeWidth ?? theme.stroke, st.dash) });
    if (!text || g.labelStyle === 'none') continue;
    const lc = color(theme, st.label || 'muted');
    const opts = { fontFace: face, fontSize: PT(f.size), bold: true, charSpacing: PT(f.tracking * f.size), margin: 0, valign: 'middle' };
    const align = g.labelAlign || 'left';
    if (g.labelStyle === 'pill' || g.labelStyle === 'tab') {
      const pw = tw + (g.labelStyle === 'pill' ? 26 : 20), ph = g.labelStyle === 'pill' ? 22 : 18;
      const px = align === 'center' ? g.x + g.w / 2 - pw / 2 : align === 'right' ? g.x + g.w - 16 - pw : g.x + 16;
      const pill = g.labelStyle === 'pill';
      slide.addText(text, { ...opts, x: X(px), y: Y(g.y - ph / 2), w: IN(pw), h: IN(ph), align: 'center', color: hex(pill ? color(theme, 'white') : lc), shape: pill ? 'roundRect' : 'rect', rectRadius: IN(ph / 2), fill: fill(pill ? color(theme, st.pillFill || 'dark') : color(theme, 'paper')) });
    } else {
      const y = g.labelStyle === 'above' ? g.y - 10 - f.size : g.y + 14;
      const w = tw + 20;
      const x = align === 'center' ? g.x + g.w / 2 - w / 2 : align === 'right' ? g.x + g.w - 16 - w : g.x + 16;
      slide.addText(text, { ...opts, x: X(x), y: Y(y), w: IN(w), h: IN(f.size * 1.4), align, color: hex(lc) });
    }
  }

  // edges as single editable polylines (custom geometry with arrowheads)
  for (const e of doc.edges) {
    const pts = e._path;
    if (!pts || pts.length < 2) continue;
    const st = styleOf(theme, 'edge', e);
    const c = color(theme, st.color || 'line');
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const w = Math.max(IN(Math.max(...xs) - x0), 0.001), hh = Math.max(IN(Math.max(...ys) - y0), 0.001);
    const ln = { color: hex(c), width: PT(st.width ?? theme.edgeWidth), dashType: dashType(st.dash) };
    if (e.arrow === 'end' || e.arrow === 'both') ln.endArrowType = 'triangle';
    if (e.arrow === 'start' || e.arrow === 'both') ln.beginArrowType = 'triangle';
    if (e._curve) {
      // smooth arrow: native cubic Bézier path, still editable in PowerPoint
      const all = e._curve.flatMap(g => [g.a, g.c1, g.c2, g.b]);
      const cx0 = Math.min(...all.map(q => q[0])), cy0 = Math.min(...all.map(q => q[1]));
      const cw = Math.max(IN(Math.max(...all.map(q => q[0])) - cx0), 0.001), ch = Math.max(IN(Math.max(...all.map(q => q[1])) - cy0), 0.001);
      const R = q => ({ x: IN(q[0] - cx0), y: IN(q[1] - cy0) });
      const points = [{ ...R(e._curve[0].a), moveTo: true }, ...e._curve.map(g => { const c1 = R(g.c1), c2 = R(g.c2); return { ...R(g.b), curve: { type: 'cubic', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y } }; })];
      slide.addShape('custGeom', { x: X(cx0), y: Y(cy0), w: cw, h: ch, line: ln, points });
    } else if (pts.length === 2) {
      // straight connector: a native line shape (direction via flips) renders the same in every viewer
      const [a, z] = pts;
      slide.addShape('line', { x: X(Math.min(a[0], z[0])), y: Y(Math.min(a[1], z[1])), w: IN(Math.abs(z[0] - a[0])), h: IN(Math.abs(z[1] - a[1])), flipH: z[0] < a[0], flipV: z[1] < a[1], line: ln });
    } else {
      slide.addShape('custGeom', { x: X(x0), y: Y(y0), w, h: hh, line: ln, points: pts.map((p, i) => ({ x: IN(p[0] - x0), y: IN(p[1] - y0), ...(i === 0 ? { moveTo: true } : {}) })) });
    }
    if (e.label) {
      const p = along(pts, e.labelPos ?? 0.5);
      const fsz = (st.labelSize || 10.5) * theme.font.scale;
      const f = { family: theme.font.family, size: fsz, weight: st.labelWeight || 400, italic: st.labelItalic ?? true, uppercase: !!st.labelUppercase, tracking: st.labelUppercase ? 0.12 : 0 };
      const tw = Math.max(...wrap(e.label, f, 0).map(l => measure(l, f))) + 12;
      const lines = String(e.label).split('\n').length;
      const th = lines * fsz * theme.lineHeight + 4;
      let x = p.x - tw / 2, y = e.labelOnLine ? p.y - th / 2 : p.horizontal ? p.y - th - 2 : p.y - th / 2;
      if (!e.labelOnLine && !p.horizontal) x = p.x + 6;
      const lc = color(theme, st.labelColor || (st.color === 'accent' ? 'accentInk' : 'muted'));
      slide.addText(f.uppercase ? String(e.label).toUpperCase() : e.label, { x: X(x), y: Y(y), w: IN(tw), h: IN(th), fontFace: face, fontSize: PT(fsz), italic: f.italic, bold: f.weight >= 600, color: hex(lc), align: e.labelOnLine || p.horizontal ? 'center' : 'left', valign: 'middle', margin: 0, fill: e.labelOnLine ? fill(color(theme, 'paper')) : undefined });
    }
  }

  // nodes
  for (const nd of doc.nodes) {
    if (nd.variant === 'point') continue;
    const L = layoutNode(theme, nd);
    const c = nodeColors(theme, L.st, nd);
    if (nd.variant === 'image') {
      if (nd.src) {
        try { slide.addImage({ data: await toDataUrl(nd.src), x: X(nd.x), y: Y(nd.y), w: IN(nd.w), h: IN(nd.h), sizing: { type: 'contain', w: IN(nd.w), h: IN(nd.h) }, rotate: L.st.rotate ? (360 + Number(L.st.rotate)) % 360 : undefined }); } catch { /* skip */ }
      }
      if (nd.title || nd.subtitle) slide.addText(textRuns(L, c, PT, face), { x: X(nd.x), y: Y(nd.y + nd.h + 4), w: IN(nd.w), h: IN(L.blockH + 6), align: L.align, valign: 'top', margin: 0 });
      continue;
    }
    const shape = L.shape === 'circle' ? 'ellipse' : 'roundRect';
    const rad = L.shape === 'pill' ? IN(Math.min(nd.w, nd.h) / 2) : IN(L.st.radius ?? theme.radius);
    const padPt = PT(L.pad);
    const opts = {
      x: X(nd.x), y: Y(nd.y), w: IN(nd.w), h: IN(nd.h),
      shape: L.shape === 'rect' && rad === 0 ? 'rect' : shape, rectRadius: Math.min(rad, IN(Math.min(nd.w, nd.h)) / 2),
      fill: fill(c.fill), line: line(c.stroke, L.st.strokeWidth ?? theme.stroke, L.st.dash),
      align: L.align, valign: 'middle', margin: [padPt + PT(L.badgeW), padPt, 2, 2], // [left, right, bottom, top] in pt
      lineSpacingMultiple: 1.05 * (Number(L.st.lineHeight) || theme.lineHeight) / theme.lineHeight, fit: 'none', wrap: true, rotate: L.st.rotate ? (360 + Number(L.st.rotate)) % 360 : undefined,
    };
    slide.addText(textRuns(L, c, PT, face), opts);
    if (nd.number) {
      const bx = nd.x + L.pad + (L.letter ? 9 : 12), by = nd.y + nd.h / 2;
      if (L.letter) {
        slide.addText(String(nd.number), { x: X(bx - 12), y: Y(by - 14), w: IN(24), h: IN(28), fontFace: face, fontSize: PT(theme.size.letter * theme.font.scale), bold: true, color: hex(c.letter), align: 'center', valign: 'middle', margin: 0 });
      } else {
        slide.addText(String(nd.number), { shape: 'ellipse', x: X(bx - 12), y: Y(by - 12), w: IN(24), h: IN(24), fill: fill(c.badgeFill), fontFace: face, fontSize: PT(theme.size.number), bold: true, color: hex(c.badgeText), align: 'center', valign: 'middle', margin: 0 });
      }
    }
  }

  // free labels
  for (const lb of doc.labels) {
    const L = layoutLabel(theme, lb);
    const lc = color(theme, L.st.color || 'ink');
    slide.addText((lb.text && L.f.uppercase ? lb.text.toUpperCase() : lb.text) || '', {
      x: X(lb.x), y: Y(lb.y), w: IN(L.w * 1.08 + 4), h: IN(L.h + 2),
      fontFace: face, fontSize: PT(L.f.size), bold: L.f.weight >= 600, italic: L.f.italic, color: hex(lc),
      charSpacing: L.f.tracking ? PT(L.f.tracking * L.f.size) : undefined,
      align: L.align, valign: 'top', margin: 0, lineSpacingMultiple: theme.lineHeight * 0.85, wrap: !!lb.w,
      rotate: L.st.rotate ? (360 + Number(L.st.rotate)) % 360 : undefined,
    });
  }

  return pptx.write({ outputType: 'blob' });
}

function textRuns(L, c, PT, face) {
  const runs = [];
  const t = L.tl.join('\n');
  if (t) runs.push({ text: L.tf.uppercase ? t.toUpperCase() : t, options: { fontFace: face, fontSize: PT(L.tf.size), bold: L.tf.weight >= 600, italic: L.tf.italic, color: hex(c.text), charSpacing: L.tf.tracking ? PT(L.tf.tracking * L.tf.size) : undefined, breakLine: L.sl.length > 0 } });
  if (L.sl.length) runs.push({ text: L.sl.join('\n'), options: { fontFace: face, fontSize: PT(L.sf.size), bold: false, italic: L.sf.italic, color: hex(c.sub) } });
  if (!runs.length) runs.push({ text: '', options: { fontFace: face } });
  return runs;
}
