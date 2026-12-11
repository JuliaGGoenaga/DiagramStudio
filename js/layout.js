// Design aids for the editor (never exported): a layout grid of columns/rows inside margins,
// and the user's own guides. Both are stored in the figure (meta.layout, meta.guides) and
// elements snap to their lines while moving or resizing.

/** Ready-made layouts, in the order shown in the menu. */
export const LAYOUTS = [
  ['', 'Ninguna', null],
  ['c2', '2 columnas', { cols: 2 }],
  ['c3', '3 columnas', { cols: 3 }],
  ['c4', '4 columnas', { cols: 4 }],
  ['c6', '6 columnas', { cols: 6 }],
  ['c12', '12 columnas', { cols: 12 }],
  ['r2', '2 filas', { rows: 2 }],
  ['r3', '3 filas', { rows: 3 }],
  ['g22', 'Rejilla 2 × 2', { cols: 2, rows: 2 }],
  ['g32', 'Rejilla 3 × 2', { cols: 3, rows: 2 }],
  ['g33', 'Rejilla 3 × 3', { cols: 3, rows: 3 }],
  ['g43', 'Rejilla 4 × 3', { cols: 4, rows: 3 }],
];
export const presetOf = L => {
  if (!L || (!L.cols && !L.rows)) return '';
  const hit = LAYOUTS.find(([, , v]) => v && (v.cols || 0) === (L.cols || 0) && (v.rows || 0) === (L.rows || 0));
  return hit ? hit[0] : 'custom';
};

/** Column and row bands of the layout grid, in canvas units, or null when there is none. */
export function layoutBands(meta) {
  const L = meta.layout;
  if (!L || (!L.cols && !L.rows)) return null;
  const { w, h } = meta.canvas;
  const m = L.margin ?? 32, g = L.gutter ?? 24;
  const span = (total, n) => {
    if (!n) return [];
    const size = (total - 2 * m - (n - 1) * g) / n;
    return Array.from({ length: n }, (_, i) => [m + i * (size + g), m + i * (size + g) + size]);
  };
  return { cols: span(w, L.cols || 0), rows: span(h, L.rows || 0), margin: m, gutter: g, w, h };
}

/** Lines to snap to: layout edges and centres, margins, and the user's guides. */
export function snapLines(meta) {
  const xs = [], ys = [];
  const b = layoutBands(meta);
  if (b) {
    xs.push(b.margin, b.w - b.margin); ys.push(b.margin, b.h - b.margin);
    for (const [a, z] of b.cols) xs.push(a, z, (a + z) / 2);
    for (const [a, z] of b.rows) ys.push(a, z, (a + z) / 2);
  }
  for (const gd of meta.guides || []) { if (gd.x != null) xs.push(gd.x); if (gd.y != null) ys.push(gd.y); }
  return { xs, ys };
}

/** SVG for the layout grid (behind everything) — editor only. */
export function layoutSvg(meta) {
  const b = layoutBands(meta);
  if (!b) return '';
  const fill = '#E5782A', y0 = b.margin, y1 = b.h - b.margin, x0 = b.margin, x1 = b.w - b.margin;
  let s = `<g id="layout" pointer-events="none">`;
  s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${fill}" stroke-opacity=".35" stroke-dasharray="4 4"/>`;
  for (const [a, z] of b.cols) s += `<rect x="${a}" y="${y0}" width="${z - a}" height="${y1 - y0}" fill="${fill}" fill-opacity=".06"/>`;
  for (const [a, z] of b.rows) s += `<rect x="${x0}" y="${a}" width="${x1 - x0}" height="${z - a}" fill="${fill}" fill-opacity=".05"/>`;
  return s + '</g>';
}

/** SVG for the user's guides, draggable (data-handle="guide:i") — editor only. */
export function guidesSvg(meta) {
  const gs = meta.guides || [];
  if (!gs.length) return '';
  const { w, h } = meta.canvas, c = '#1FA2D8';
  return gs.map((gd, i) => gd.x != null
    ? `<line x1="${gd.x}" x2="${gd.x}" y1="0" y2="${h}" stroke="${c}" stroke-width="1"/><line class="handle" data-handle="guide:${i}" x1="${gd.x}" x2="${gd.x}" y1="0" y2="${h}" stroke="transparent" stroke-width="9" pointer-events="stroke" style="cursor:ew-resize"/>`
    : `<line y1="${gd.y}" y2="${gd.y}" x1="0" x2="${w}" stroke="${c}" stroke-width="1"/><line class="handle" data-handle="guide:${i}" y1="${gd.y}" y2="${gd.y}" x1="0" x2="${w}" stroke="transparent" stroke-width="9" pointer-events="stroke" style="cursor:ns-resize"/>`).join('');
}
