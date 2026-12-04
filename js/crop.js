// Crop an image box: draw the area to keep, or trim the empty margins automatically.
// The cropped picture is saved as a new file (assets/crops/…): the original stays untouched,
// ⌘Z goes back, and the Gist sync carries it like any other image.
import { S, change, toast } from './state.js';
import { srcFor, putStored } from './assets.js';

const $dlg = () => document.getElementById('dlg');
const $form = () => document.getElementById('dlgForm');

function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('No se pudo leer la imagen')); im.src = src; });
}

/** Bounding box of the "ink": pixels that are neither transparent nor (almost) white. */
export function inkBox(im, tol = 12) {
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const { data, width: W, height: H } = g.getImageData(0, 0, c.width, c.height);
  const lim = 255 - tol;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (data[i + 3] < 10 || (data[i] > lim && data[i + 1] > lim && data[i + 2] > lim)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return { x: 0, y: 0, w: W, h: H };
  const pad = 2;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

async function sha(s) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function saveCrop(dataUrl, ext) {
  const path = `assets/crops/${(await sha(dataUrl)).slice(0, 16)}.${ext}`;
  if (S.mode === 'local') {
    const r = await fetch('api/assets/' + encodeURIComponent(path), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: dataUrl }) });
    if (!r.ok) throw new Error('No se pudo guardar la imagen recortada');
  } else await putStored(path, dataUrl);
  return path;
}

/** Crop node n to rectangle r (in image pixels) and keep the visible part where it was on the canvas. */
export async function applyCrop(n, im, r) {
  const iw = im.naturalWidth, ih = im.naturalHeight;
  const jpg = /^data:image\/jpe?g|\.jpe?g($|\?)/i.test(n.src || '');
  const c = document.createElement('canvas'); c.width = r.w; c.height = r.h;
  c.getContext('2d').drawImage(im, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const dataUrl = jpg ? c.toDataURL('image/jpeg', 0.92) : c.toDataURL('image/png');
  const path = await saveCrop(dataUrl, jpg ? 'jpg' : 'png');
  const s = Math.min(n.w / iw, n.h / ih);
  const ox = n.x + (n.w - iw * s) / 2, oy = n.y + (n.h - ih * s) / 2;
  const R = v => Math.round(v * 10) / 10;
  change(() => {
    if (!n.srcOriginal) n.srcOriginal = n.src;
    n.src = path;
    n.x = R(ox + r.x * s); n.y = R(oy + r.y * s); n.w = R(r.w * s); n.h = R(r.h * s);
  });
}

export async function trimMargins(n) {
  try {
    const im = await loadImage(srcFor(n.src));
    const r = inkBox(im);
    if (r.w === im.naturalWidth && r.h === im.naturalHeight) { toast('La imagen no tiene márgenes que quitar'); return; }
    await applyCrop(n, im, r);
    toast('Márgenes quitados · ⌘Z para deshacer');
  } catch (e) { toast(e.message, 4000); }
}

export async function cropDialog(n) {
  let im;
  try { im = await loadImage(srcFor(n.src)); } catch (e) { toast(e.message, 4000); return; }
  const iw = im.naturalWidth, ih = im.naturalHeight;
  const k = Math.min(1, 596 / iw, 380 / ih), vw = Math.round(iw * k), vh = Math.round(ih * k);
  let r = { x: 0, y: 0, w: iw, h: ih };
  const f = $form();
  f.innerHTML = `
    <h2>Recortar imagen</h2>
    <p class="note small">Arrastra sobre la imagen para marcar la parte que quieres conservar, o usa <b>Quitar márgenes</b>. La imagen original no se borra y ⌘Z deshace el recorte.</p>
    <div class="crop-stage" style="width:${vw}px;height:${vh}px">
      <img src="${srcFor(n.src).replace(/"/g, '&quot;')}" width="${vw}" height="${vh}" draggable="false" alt="">
      <svg width="${vw}" height="${vh}"><path class="crop-mask" fill-rule="evenodd"/><rect class="crop-rect"/></svg>
    </div>
    <div class="grid4 crop-nums">
      ${['izquierda', 'arriba', 'derecha', 'abajo'].map((l, i) => `<label class="field"><span>Quitar ${l} (px)</span><input type="number" min="0" data-side="${i}"></label>`).join('')}
    </div>
    <div class="actions">
      <button id="crAuto">Quitar márgenes</button><button id="crAll">Imagen entera</button>
      <span class="spacer"></span>
      <button value="cancel">Cancelar</button><button class="primary" id="crOk">Recortar</button>
    </div>`;
  const svg = f.querySelector('.crop-stage svg'), mask = svg.querySelector('.crop-mask'), rect = svg.querySelector('.crop-rect');
  const nums = [...f.querySelectorAll('.crop-nums input')];
  const paint = () => {
    const x = r.x * k, y = r.y * k, w = r.w * k, h = r.h * k;
    mask.setAttribute('d', `M0 0H${vw}V${vh}H0Z M${x} ${y}h${w}v${h}h${-w}Z`);
    Object.entries({ x, y, width: w, height: h }).forEach(([a, v]) => rect.setAttribute(a, v));
    const vals = [r.x, r.y, iw - r.x - r.w, ih - r.y - r.h];
    nums.forEach((inp, i) => { if (inp !== typing) inp.value = Math.round(vals[i]); });
  };
  const clamp = q => {
    const x = Math.max(0, Math.min(iw - 1, Math.round(q.x))), y = Math.max(0, Math.min(ih - 1, Math.round(q.y)));
    return { x, y, w: Math.max(1, Math.min(iw - x, Math.round(q.w))), h: Math.max(1, Math.min(ih - y, Math.round(q.h))) };
  };
  let typing = null;
  nums.forEach(inp => inp.addEventListener('blur', () => { typing = null; paint(); }));
  nums.forEach(inp => inp.addEventListener('input', () => {
    typing = inp;
    const [L, T, Rr, B] = nums.map(i => Math.max(0, Number(i.value) || 0));
    r = clamp({ x: L, y: T, w: iw - L - Rr, h: ih - T - B }); paint();
  }));
  let start = null;
  const pt = ev => { const b = svg.getBoundingClientRect(); return { x: Math.max(0, Math.min(vw, ev.clientX - b.left)) / k, y: Math.max(0, Math.min(vh, ev.clientY - b.top)) / k }; };
  svg.addEventListener('pointerdown', ev => { ev.preventDefault(); svg.setPointerCapture(ev.pointerId); start = pt(ev); });
  svg.addEventListener('pointermove', ev => {
    if (!start) return;
    const p = pt(ev);
    if (Math.abs(p.x - start.x) * k < 3 && Math.abs(p.y - start.y) * k < 3) return;
    r = clamp({ x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }); paint();
  });
  svg.addEventListener('pointerup', () => { start = null; });
  f.querySelector('#crAuto').addEventListener('click', ev => { ev.preventDefault(); r = inkBox(im); paint(); });
  f.querySelector('#crAll').addEventListener('click', ev => { ev.preventDefault(); r = { x: 0, y: 0, w: iw, h: ih }; paint(); });
  f.querySelector('#crOk').addEventListener('click', async ev => {
    ev.preventDefault();
    if (r.x === 0 && r.y === 0 && r.w === iw && r.h === ih) { $dlg().close(); return; }
    try { await applyCrop(n, im, r); $dlg().close(); toast('Imagen recortada · ⌘Z para deshacer'); }
    catch (e) { toast(e.message, 4000); }
  });
  $dlg().showModal();
  paint();
}

/** Back to the picture as it was before any crop. */
export function restoreOriginal(n) {
  if (!n.srcOriginal) return;
  change(() => { n.src = n.srcOriginal; delete n.srcOriginal; });
  toast('Imagen original recuperada · ajusta el tamaño de la caja si hace falta');
}
