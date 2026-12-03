// Orthogonal connector routing between element sides.
// An edge may carry: fromSide/toSide (left|right|top|bottom|auto), fromOffset/toOffset (px from
// the side's centre), mid (position of the middle elbow: x for side-to-side, y for top-to-bottom),
// or points ([[x,y],...]) for fully manual waypoints.

const DIR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const H = s => s === 'left' || s === 'right';
const STUB = 18;

export function box(el) {
  return { x: el.x, y: el.y, w: el.w || 0, h: el.h || 0, cx: el.x + (el.w || 0) / 2, cy: el.y + (el.h || 0) / 2 };
}

export function autoSides(a, b) {
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  if (gapX >= gapY) return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
  return dy >= 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}

export function port(b, side, off = 0) {
  switch (side) {
    case 'left': return [b.x, b.cy + off];
    case 'right': return [b.x + b.w, b.cy + off];
    case 'top': return [b.cx + off, b.y];
    default: return [b.cx + off, b.y + b.h];
  }
}

function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const q = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
    const last = out[out.length - 1];
    if (last && last[0] === q[0] && last[1] === q[1]) continue;
    out.push(q);
  }
  // drop collinear middle points
  for (let i = out.length - 2; i > 0; i--) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]];
    if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) out.splice(i, 1);
  }
  return out;
}

function ortho(pts, firstHorizontal = true) {
  const out = [pts[0]];
  let horiz = firstHorizontal;
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1], b = pts[i];
    if (a[0] !== b[0] && a[1] !== b[1]) out.push(horiz ? [b[0], a[1]] : [a[0], b[1]]);
    out.push(b);
    horiz = !horiz;
  }
  return out;
}

// Returns { pts, midAxis } where midAxis tells the editor which coordinate `mid` controls.
export function route(edge, A, B) {
  let [s1, s2] = autoSides(A, B);
  if (edge.fromSide && edge.fromSide !== 'auto') s1 = edge.fromSide;
  if (edge.toSide && edge.toSide !== 'auto') s2 = edge.toSide;
  const p1 = port(A, s1, edge.fromOffset || 0), p2 = port(B, s2, edge.toOffset || 0);

  if (Array.isArray(edge.points) && edge.points.length) {
    const inner = edge.points.map(p => [Number(p[0]), Number(p[1])]);
    return { pts: simplify(ortho([p1, ...inner, p2], H(s1))), s1, s2, midAxis: null };
  }

  const [d1x, d1y] = DIR[s1], [d2x, d2y] = DIR[s2];
  // Side-to-side
  if (H(s1) && H(s2)) {
    if (Math.abs(p1[1] - p2[1]) < 0.5 && edge.mid == null && (p2[0] - p1[0]) * d1x > 0 && d1x === -d2x) return { pts: [p1, p2], s1, s2, midAxis: 'x' };
    let mx;
    if (s1 !== s2 && (p2[0] - p1[0]) * d1x > 2 * STUB / 2) mx = (p1[0] + p2[0]) / 2;
    else if (s1 === s2) mx = d1x > 0 ? Math.max(p1[0], p2[0]) + 2 * STUB : Math.min(p1[0], p2[0]) - 2 * STUB;
    else {
      // backwards: go around via a horizontal corridor
      const a = [p1[0] + d1x * STUB, p1[1]], b = [p2[0] + d2x * STUB, p2[1]];
      const my = edge.mid ?? (Math.max(A.y + A.h, B.y + B.h) + 2 * STUB);
      return { pts: simplify([p1, a, [a[0], my], [b[0], my], b, p2]), s1, s2, midAxis: 'y' };
    }
    mx = edge.mid ?? mx;
    return { pts: simplify([p1, [mx, p1[1]], [mx, p2[1]], p2]), s1, s2, midAxis: 'x' };
  }
  // Top/bottom to top/bottom
  if (!H(s1) && !H(s2)) {
    if (Math.abs(p1[0] - p2[0]) < 0.5 && edge.mid == null && (p2[1] - p1[1]) * d1y > 0 && d1y === -d2y) return { pts: [p1, p2], s1, s2, midAxis: 'y' };
    let my;
    if (s1 !== s2 && (p2[1] - p1[1]) * d1y > STUB) my = (p1[1] + p2[1]) / 2;
    else if (s1 === s2) my = d1y > 0 ? Math.max(p1[1], p2[1]) + 2 * STUB : Math.min(p1[1], p2[1]) - 2 * STUB;
    else {
      const a = [p1[0], p1[1] + d1y * STUB], b = [p2[0], p2[1] + d2y * STUB];
      const mx = edge.mid ?? (Math.max(A.x + A.w, B.x + B.w) + 2 * STUB);
      return { pts: simplify([p1, a, [mx, a[1]], [mx, b[1]], b, p2]), s1, s2, midAxis: 'x' };
    }
    my = edge.mid ?? my;
    return { pts: simplify([p1, [p1[0], my], [p2[0], my], p2]), s1, s2, midAxis: 'y' };
  }
  // Mixed: one horizontal side, one vertical side
  if (H(s1)) {
    const corner = [p2[0], p1[1]];
    const okA = (corner[0] - p1[0]) * d1x > 0, okB = (corner[1] - p2[1]) * d2y > 0;
    if (okA && okB && edge.mid == null) return { pts: simplify([p1, corner, p2]), s1, s2, midAxis: null };
    const a = [p1[0] + d1x * STUB, p1[1]], b = [p2[0], p2[1] + d2y * STUB];
    const mx = edge.mid ?? (okA ? (p1[0] + p2[0]) / 2 : a[0]);
    return { pts: simplify([p1, [mx, p1[1]], [mx, b[1]], b, p2]), s1, s2, midAxis: 'x' };
  }
  const corner = [p1[0], p2[1]];
  const okA = (corner[1] - p1[1]) * d1y > 0, okB = (corner[0] - p2[0]) * d2x > 0;
  if (okA && okB && edge.mid == null) return { pts: simplify([p1, corner, p2]), s1, s2, midAxis: null };
  const a = [p1[0], p1[1] + d1y * STUB], b = [p2[0] + d2x * STUB, p2[1]];
  const my = edge.mid ?? (okA ? (p1[1] + p2[1]) / 2 : a[1]);
  return { pts: simplify([p1, [p1[0], my], [b[0], my], b, p2]), s1, s2, midAxis: 'y' };
}

// Point and segment orientation at fraction t of the polyline length.
export function along(pts, t = 0.5) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    segs.push(l); total += l;
  }
  let d = total * t;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) {
      const f = segs[i] ? Math.min(1, d / segs[i]) : 0;
      const a = pts[i], b = pts[i + 1];
      return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, horizontal: a[1] === b[1] };
    }
    d -= segs[i];
  }
  return { x: pts[0][0], y: pts[0][1], horizontal: true };
}

// Middle segment (the one `mid` moves), for the editor's drag handle.
export function midSegment(pts, axis) {
  if (!axis || pts.length < 4) return null;
  for (let i = 1; i < pts.length - 2; i++) {
    const a = pts[i], b = pts[i + 1];
    if (axis === 'x' && a[0] === b[0]) return { x: a[0], y: (a[1] + b[1]) / 2 };
    if (axis === 'y' && a[1] === b[1]) return { x: (a[0] + b[0]) / 2, y: a[1] };
  }
  return null;
}
