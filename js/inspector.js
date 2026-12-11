// Right panel: properties of the selection, document settings and the global theme.
import { S, on, change, emit, select, toast } from './state.js';
import { index, autoSize } from './model.js';
import { resolveTheme, VARIANTS, FONT_CHOICES, DEFAULT_THEME, deepMerge, setUserDefaultTheme, baseTheme, toneOf } from './theme.js';
import { bboxOf } from './render.js';
import { cropDialog, trimMargins, restoreOriginal } from './crop.js';
import { storeImage } from './assets.js';
import { LAYOUTS, presetOf } from './layout.js';
import { viewCenter } from './editor.js';

const props = document.getElementById('tab-props');
const themeTab = document.getElementById('tab-theme');

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};

// A field edits `get()` and writes through `set(value)` inside an undoable change.
// Typing in text fields coalesces into one undo step per focus.
function field(label, type, get, set, opts = {}) {
  let input;
  const val = get();
  if (type === 'select') {
    input = h('select', {}, ...opts.options.map(o => {
      const [v, t] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: v, selected: String(val ?? '') === String(v) }, t);
    }));
  } else if (type === 'textarea') {
    input = h('textarea', { rows: opts.rows || 2 });
    input.value = val ?? '';
  } else if (type === 'checkbox') {
    input = h('input', { type: 'checkbox' });
    input.checked = !!val;
  } else {
    input = h('input', { type, step: opts.step, min: opts.min, max: opts.max, placeholder: opts.placeholder });
    input.value = val ?? '';
  }
  let first = true;
  const commit = () => {
    let v = type === 'checkbox' ? input.checked : input.value;
    if (type === 'number') v = v === '' ? null : Number(v);
    change(() => set(v), { record: first });
    if (type === 'text' || type === 'textarea' || type === 'number') first = false;
  };
  input.addEventListener(type === 'select' || type === 'checkbox' ? 'change' : 'input', commit);
  input.addEventListener('focus', () => { first = true; });
  if (type === 'checkbox') return h('label', { class: 'check' }, input, label);
  return h('label', { class: 'field' }, h('span', {}, label), input);
}

// Colour family picker: a row of swatches (tone = hue applied to the variant's role).
function toneField(els, theme) {
  const cur = els[0].tone || '';
  const swatch = (name, t, label) => {
    const b = h('button', { type: 'button', class: 'tone' + (label ? ' meaning' : '') + (cur === name ? ' on' : ''), title: name ? (label ? `${name} → ${theme.meanings[name]}` : name) : 'sin color (tema)' });
    if (t) { b.style.background = t.soft; b.style.borderColor = t.base; b.append(h('span', { style: `background:${t.base}` })); }
    else b.textContent = '∅';
    if (label) b.append(h('em', {}, name));
    b.addEventListener('click', () => change(() => { for (const e of els) { if (name) e.tone = name; else delete e.tone; } }));
    return b;
  };
  const meaningRow = h('div', { class: 'tones meanings' }, ...Object.keys(theme.meanings || {}).map(m => swatch(m, toneOf(theme, m), true)));
  const toneRow = h('div', { class: 'tones' }, swatch('', null), ...Object.entries(theme.tones || {}).map(([n, t]) => swatch(n, t)));
  return h('div', { class: 'field' }, h('span', {}, 'color por significado'), meaningRow, h('span', {}, 'o tono libre'), toneRow);
}

function colorField(label, theme, get, set) {
  const tokens = Object.keys(theme.colors);
  const cur = get();
  const toneTokens = Object.keys(theme.tones || {}).flatMap(n => [n, n + 'Soft', n + 'Ink']);
  const isToken = cur == null || cur === '' || cur === 'none' || tokens.includes(cur) || toneTokens.includes(cur);
  const sel = h('select', {},
    h('option', { value: '' }, '— variante —'),
    h('option', { value: 'none', selected: cur === 'none' }, 'ninguno'),
    ...tokens.map(t => h('option', { value: t, selected: cur === t }, t)),
    ...Object.keys(theme.tones || {}).flatMap(n => [n, n + 'Soft', n + 'Ink']).map(t => h('option', { value: t, selected: cur === t }, t)),
    h('option', { value: '#custom', selected: !isToken }, 'propio…'));
  const pick = h('input', { type: 'color', class: isToken ? 'hidden' : '' });
  pick.value = !isToken && /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#E0962A';
  sel.addEventListener('change', () => {
    if (sel.value === '#custom') { pick.classList.remove('hidden'); change(() => set(pick.value)); }
    else { pick.classList.add('hidden'); change(() => set(sel.value || undefined)); }
  });
  let first = true;
  pick.addEventListener('input', () => { change(() => set(pick.value), { record: first }); first = false; });
  pick.addEventListener('focus', () => { first = true; });
  return h('label', { class: 'field' }, h('span', {}, label), h('div', { style: 'display:flex;gap:4px' }, sel, pick));
}

const styleSetter = (els, key) => v => {
  for (const el of els) {
    el.style ||= {};
    if (v === undefined || v === null || v === '') delete el.style[key]; else el.style[key] = v;
    if (!Object.keys(el.style).length) delete el.style;
  }
};
const styleGet = (el, key) => el.style?.[key];

const SIDES = [['auto', 'auto'], ['left', 'izquierda'], ['right', 'derecha'], ['top', 'arriba'], ['bottom', 'abajo']];
const DASHES = [['', '— variante —'], ['none', 'continua'], ['5 4', 'discontinua'], ['2 3', 'punteada'], ['8 4', 'trazo largo']];
const WEIGHTS = [['', '— variante —'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold']];

function geometry(el, withSize = true) {
  return h('div', { class: withSize ? 'grid4' : 'grid2' },
    field('x', 'number', () => el.x, v => { el.x = v ?? 0; }),
    field('y', 'number', () => el.y, v => { el.y = v ?? 0; }),
    withSize ? field('ancho', 'number', () => el.w, v => { if (v) el.w = v; }) : null,
    withSize ? field('alto', 'number', () => el.h, v => { if (v) el.h = v; }) : null);
}

function textStyle(els, theme) {
  const e0 = els[0];
  return [
    h('h4', {}, 'Texto'),
    h('div', { class: 'grid2' },
      field('tamaño', 'number', () => styleGet(e0, 'fontSize'), styleSetter(els, 'fontSize'), { step: 0.5, placeholder: 'variante' }),
      field('peso', 'select', () => styleGet(e0, 'weight') ?? '', v => styleSetter(els, 'weight')(v ? Number(v) : undefined), { options: WEIGHTS })),
    field('interlineado', 'number', () => styleGet(e0, 'lineHeight'), styleSetter(els, 'lineHeight'), { step: 0.05, placeholder: 'tema' }),
    colorField('color del texto', theme, () => styleGet(e0, 'text'), styleSetter(els, 'text')),
    h('div', { class: 'grid2' },
      field('MAYÚSCULAS', 'checkbox', () => styleGet(e0, 'uppercase'), v => styleSetter(els, 'uppercase')(v || undefined)),
      field('cursiva', 'checkbox', () => styleGet(e0, 'italic'), v => styleSetter(els, 'italic')(v || undefined))),
  ];
}

function nodePanel(els, theme) {
  const n = els[0], one = els.length === 1;
  const all = (k, v) => { for (const e of els) { if (v === '' || v == null) delete e[k]; else e[k] = v; } };
  const out = [];
  out.push(field('variante', 'select', () => n.variant, v => all('variant', v), { options: VARIANTS.node }));
  out.push(toneField(els, theme));
  if (one) {
    out.push(field('título', 'textarea', () => n.title, v => { n.title = v; }));
    out.push(field('subtítulo', 'textarea', () => n.subtitle, v => { if (v) n.subtitle = v; else delete n.subtitle; }));
    out.push(h('div', { class: 'grid2' },
      field('número / letra', 'text', () => n.number, v => { if (v) n.number = v; else delete n.number; }),
      field('estilo nº', 'select', () => n.numberStyle || 'circle', v => { n.numberStyle = v; }, { options: [['circle', 'círculo'], ['letter', 'letra']] })));
  }
  out.push(h('h4', {}, 'Posición y forma'));
  out.push(h('div', { class: 'grid2' },
    field('alineación', 'select', () => n.align || '', v => all('align', v), { options: [['', 'auto'], ['left', 'izquierda'], ['center', 'centro'], ['right', 'derecha']] }),
    field('forma', 'select', () => n.shape || '', v => all('shape', v), { options: [['', 'variante'], ['rect', 'rectángulo'], ['pill', 'pastilla'], ['circle', 'círculo']] })));
  out.push(h('div', { class: 'grid2' }, field('rotación (°)', 'number', () => styleGet(n, 'rotate'), v => styleSetter(els, 'rotate')(v ? ((Number(v) + 180) % 360 + 360) % 360 - 180 : undefined), { step: 15, placeholder: '0' })));
  if (one) {
    out.push(geometry(n));
    out.push(field('grupo', 'select', () => n.group || '', v => { if (v) n.group = v; else delete n.group; }, { options: [['', '(ninguno)'], ...S.doc.groups.map(g => [g.id, `${g.label || g.id}`])] }));
    if (n.variant === 'image') {
      out.push(h('h4', {}, 'Imagen'));
      out.push(h('div', { class: 'row' }, h('button', { onclick: () => pickImage(n) }, 'Elegir imagen…')));
      if (n.src) out.push(h('div', { class: 'row' },
        h('button', { onclick: () => cropDialog(n) }, 'Recortar…'),
        h('button', { onclick: () => trimMargins(n), title: 'Quita los bordes blancos o transparentes alrededor del dibujo' }, 'Quitar márgenes'),
        ...(n.srcOriginal ? [h('button', { onclick: () => restoreOriginal(n), title: 'Volver a la imagen sin recortar' }, 'Original')] : [])));
      out.push(field('o URL / ruta', 'text', () => (n.src || '').startsWith('data:') ? '(imagen incrustada)' : n.src, v => { if (v && v !== '(imagen incrustada)') n.src = v; }));
    }
  } else {
    out.push(h('div', { class: 'grid2' },
      field('ancho (todos)', 'number', () => n.w, v => { if (v) for (const e of els) e.w = v; }),
      field('alto (todos)', 'number', () => n.h, v => { if (v) for (const e of els) e.h = v; })));
  }
  out.push(h('h4', {}, 'Estilo propio (sobre la variante)'));
  out.push(h('div', { class: 'grid2' },
    colorField('relleno', theme, () => styleGet(n, 'fill'), styleSetter(els, 'fill')),
    colorField('borde', theme, () => styleGet(n, 'stroke'), styleSetter(els, 'stroke'))));
  out.push(h('div', { class: 'grid2' },
    field('grosor borde', 'number', () => styleGet(n, 'strokeWidth'), styleSetter(els, 'strokeWidth'), { step: 0.25 }),
    field('radio', 'number', () => styleGet(n, 'radius'), styleSetter(els, 'radius'), { step: 1 })));
  out.push(field('trazo', 'select', () => styleGet(n, 'dash') ?? '', v => styleSetter(els, 'dash')(v || undefined), { options: DASHES }));
  out.push(...textStyle(els, theme));
  out.push(h('div', { class: 'grid2' },
    field('tamaño subtítulo', 'number', () => styleGet(n, 'subSize'), styleSetter(els, 'subSize'), { step: 0.5 }),
    colorField('color subtítulo', theme, () => styleGet(n, 'sub'), styleSetter(els, 'sub'))));
  out.push(h('div', { class: 'row keep-out' },
    h('button', { onclick: () => change(() => { for (const e of els) delete e.style; }) }, 'Quitar estilo propio'),
    h('button', { onclick: () => change(() => { for (const e of els) Object.assign(e, autoSize(theme, { ...e })); }) }, 'Ajustar al texto')));
  return out;
}

function groupPanel(els, theme) {
  const g = els[0];
  const out = [
    field('título', 'text', () => g.label, v => { g.label = v; }),
    h('div', { class: 'grid2' },
      field('variante', 'select', () => g.variant, v => { for (const e of els) e.variant = v; }, { options: VARIANTS.group }),
      field('estilo del título', 'select', () => g.labelStyle, v => { for (const e of els) e.labelStyle = v; }, { options: [['inside', 'dentro'], ['pill', 'pastilla'], ['tab', 'pestaña'], ['above', 'encima'], ['none', 'oculto']] })),
    toneField(els, theme),
    field('alineación título', 'select', () => g.labelAlign || 'left', v => { for (const e of els) e.labelAlign = v; }, { options: [['left', 'izquierda'], ['center', 'centro'], ['right', 'derecha']] }),
    geometry(g),
    h('h4', {}, 'Estilo propio'),
    h('div', { class: 'grid2' },
      colorField('relleno', theme, () => styleGet(g, 'fill'), styleSetter(els, 'fill')),
      colorField('borde', theme, () => styleGet(g, 'stroke'), styleSetter(els, 'stroke'))),
    h('div', { class: 'grid2' },
      field('radio', 'number', () => styleGet(g, 'radius'), styleSetter(els, 'radius')),
      field('trazo', 'select', () => styleGet(g, 'dash') ?? '', v => styleSetter(els, 'dash')(v || undefined), { options: DASHES })),
    colorField('color del título', theme, () => styleGet(g, 'label'), styleSetter(els, 'label')),
    h('div', { class: 'row' },
      h('button', { onclick: () => fitGroup(g) }, 'Ajustar al contenido'),
      h('button', { onclick: () => selectMembers(g) }, 'Seleccionar contenido')),
  ];
  return out;
}

function fitGroup(g) {
  const members = ['nodes', 'labels'].flatMap(k => S.doc[k].filter(e => e.group === g.id).map(e => bboxOf(e, k)));
  if (!members.length) { toast('El grupo no tiene elementos (asigna "grupo" en cada caja)'); return; }
  const top = g.labelStyle === 'inside' ? 40 : 24;
  change(() => {
    const x0 = Math.min(...members.map(b => b.x)) - 24, y0 = Math.min(...members.map(b => b.y)) - top;
    const x1 = Math.max(...members.map(b => b.x + b.w)) + 24, y1 = Math.max(...members.map(b => b.y + b.h)) + 24;
    Object.assign(g, { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) });
  });
}
function selectMembers(g) {
  select(['nodes', 'labels'].flatMap(k => S.doc[k].filter(e => e.group === g.id).map(e => e.id)));
}

function labelPanel(els, theme) {
  const l = els[0];
  return [
    els.length === 1 ? field('texto', 'textarea', () => l.text, v => { l.text = v; }, { rows: 3 }) : null,
    h('div', { class: 'grid2' },
      field('variante', 'select', () => l.variant, v => { for (const e of els) e.variant = v; }, { options: VARIANTS.label }),
      field('alineación', 'select', () => l.align || 'left', v => { for (const e of els) e.align = v; }, { options: [['left', 'izquierda'], ['center', 'centro'], ['right', 'derecha']] })),
    toneField(els, theme),
    els.length === 1 ? h('div', { class: 'grid4' },
      field('x', 'number', () => l.x, v => { l.x = v ?? 0; }),
      field('y', 'number', () => l.y, v => { l.y = v ?? 0; }),
      field('ancho (ajuste)', 'number', () => l.w, v => { if (v) l.w = v; else delete l.w; })) : null,
    h('div', { class: 'grid2' }, field('rotación (°)', 'number', () => styleGet(l, 'rotate'), v => styleSetter(els, 'rotate')(v ? ((Number(v) + 180) % 360 + 360) % 360 - 180 : undefined), { step: 15, placeholder: '0' })),
    els.length === 1 ? field('grupo', 'select', () => l.group || '', v => { if (v) l.group = v; else delete l.group; }, { options: [['', '(ninguno)'], ...S.doc.groups.map(g => [g.id, g.label || g.id])] }) : null,
    h('h4', {}, 'Estilo propio'),
    h('div', { class: 'grid2' },
      field('tamaño', 'number', () => styleGet(l, 'fontSize'), styleSetter(els, 'fontSize'), { step: 0.5 }),
      field('peso', 'select', () => styleGet(l, 'weight') ?? '', v => styleSetter(els, 'weight')(v ? Number(v) : undefined), { options: WEIGHTS })),
    colorField('color', theme, () => styleGet(l, 'color'), styleSetter(els, 'color')),
    h('div', { class: 'grid2' },
      field('MAYÚSCULAS', 'checkbox', () => styleGet(l, 'uppercase'), v => styleSetter(els, 'uppercase')(v)),
      field('cursiva', 'checkbox', () => styleGet(l, 'italic'), v => styleSetter(els, 'italic')(v))),
    field('espaciado letras (em)', 'number', () => styleGet(l, 'tracking'), styleSetter(els, 'tracking'), { step: 0.02 }),
    h('div', { class: 'row' }, h('button', { onclick: () => change(() => { for (const e of els) delete e.style; }) }, 'Quitar estilo propio')),
  ];
}

function edgePanel(els, theme) {
  const e = els[0], one = els.length === 1;
  const ids = ['nodes', 'groups'].flatMap(k => S.doc[k].map(x => [x.id, `${x.title || x.label || x.id}`.replace(/\n/g, ' ').slice(0, 36)]));
  const all = (k, v) => { for (const x of els) { if (v === '' || v == null) delete x[k]; else x[k] = v; } };
  return [
    one ? h('div', { class: 'grid2' },
      field('desde', 'select', () => e.from, v => { e.from = v; }, { options: ids }),
      field('hasta', 'select', () => e.to, v => { e.to = v; }, { options: ids })) : null,
    h('div', { class: 'grid2' },
      field('lado salida', 'select', () => e.fromSide || 'auto', v => all('fromSide', v === 'auto' ? '' : v), { options: SIDES }),
      field('lado llegada', 'select', () => e.toSide || 'auto', v => all('toSide', v === 'auto' ? '' : v), { options: SIDES })),
    h('div', { class: 'grid2' },
      field('desfase salida', 'number', () => e.fromOffset, v => all('fromOffset', v || null)),
      field('desfase llegada', 'number', () => e.toOffset, v => all('toOffset', v || null))),
    field('forma', 'select', () => e.shape || '', v => all('shape', v), { options: [['', 'con codos (ortogonal)'], ['curved', 'curva suave'], ['straight', 'recta directa']] }),
    h('div', { class: 'grid2' },
      field('codo (mid)', 'number', () => e.mid, v => all('mid', v)),
      h('label', { class: 'field' }, h('span', {}, ' '), h('button', { onclick: () => change(() => { for (const x of els) { delete x.mid; delete x.points; } }) }, 'Codo automático'))),
    h('div', { class: 'grid2' },
      field('variante', 'select', () => e.variant, v => all('variant', v), { options: VARIANTS.edge }),
      field('punta', 'select', () => e.arrow, v => all('arrow', v), { options: [['end', 'al final'], ['start', 'al inicio'], ['both', 'ambas'], ['none', 'ninguna']] })),
    toneField(els, theme),
    one ? field('etiqueta', 'text', () => e.label, v => { if (v) e.label = v; else delete e.label; }) : null,
    h('div', { class: 'grid2' },
      field('posición etiqueta (0–1)', 'number', () => e.labelPos, v => all('labelPos', v), { step: 0.05, min: 0, max: 1 }),
      field('etiqueta sobre la línea', 'checkbox', () => e.labelOnLine, v => all('labelOnLine', v || null))),
    h('div', { class: 'grid2' },
      field('tamaño etiqueta', 'number', () => styleGet(e, 'labelSize') ?? 10.5, styleSetter(els, 'labelSize'), { step: 0.5, min: 6 }),
      field('peso etiqueta', 'select', () => String(styleGet(e, 'labelWeight') ?? 400), v => styleSetter(els, 'labelWeight')(Number(v)), { options: ['400', '500', '600', '700'] })),
    h('div', { class: 'grid2' },
      field('cursiva', 'checkbox', () => styleGet(e, 'labelItalic') ?? true, v => styleSetter(els, 'labelItalic')(!!v)),
      field('mayúsculas', 'checkbox', () => !!styleGet(e, 'labelUppercase'), v => styleSetter(els, 'labelUppercase')(v ? true : undefined))),
    colorField('color etiqueta', theme, () => styleGet(e, 'labelColor'), styleSetter(els, 'labelColor')),
    h('h4', {}, 'Estilo propio'),
    h('div', { class: 'grid2' },
      colorField('color', theme, () => styleGet(e, 'color'), styleSetter(els, 'color')),
      field('grosor', 'number', () => styleGet(e, 'width'), styleSetter(els, 'width'), { step: 0.2 })),
    field('trazo', 'select', () => styleGet(e, 'dash') ?? '', v => styleSetter(els, 'dash')(v || undefined), { options: DASHES }),
    h('div', { class: 'row' },
      h('button', { onclick: () => change(() => { for (const x of els) { [x.from, x.to] = [x.to, x.from]; [x.fromSide, x.toSide] = [x.toSide, x.fromSide]; [x.fromOffset, x.toOffset] = [x.toOffset, x.fromOffset]; } }) }, 'Invertir sentido'),
      h('button', { onclick: () => change(() => { for (const x of els) delete x.style; }) }, 'Quitar estilo propio')),
  ];
}

function docPanel() {
  const m = S.doc.meta;
  return [
    h('p', { class: 'empty' }, 'Nada seleccionado. Haz clic en un elemento, arrastra para seleccionar varios, o doble clic para editar texto.'),
    h('h4', {}, 'Documento'),
    field('título', 'text', () => m.title, v => { m.title = v; emit('doc'); }),
    field('pie de figura (caption)', 'textarea', () => m.caption, v => { m.caption = v; }),
    h('div', { class: 'grid2' },
      field('lienzo ancho', 'number', () => m.canvas.w, v => { if (v) m.canvas.w = v; }),
      field('lienzo alto', 'number', () => m.canvas.h, v => { if (v) m.canvas.h = v; })),
    field('rejilla', 'number', () => m.canvas.grid, v => { m.canvas.grid = v || 1; }),
    h('p', { class: 'note small' }, `${S.doc.nodes.length} cajas · ${S.doc.groups.length} grupos · ${S.doc.edges.length} flechas · ${S.doc.labels.length} textos`),
    ...layoutPanel(m),
  ];
}

// design grid (columns / rows inside margins) and the user's guides: only visible in the editor
function layoutPanel(m) {
  const L = () => (m.layout ||= {});
  const tidy = () => { if (m.layout && !m.layout.cols && !m.layout.rows) delete m.layout; };
  const addGuide = axis => change(() => { const c = viewCenter(); (m.guides ||= []).push(axis === 'x' ? { x: Math.round(c.x / 8) * 8 } : { y: Math.round(c.y / 8) * 8 }); S.showLayout = true; });
  return [
    h('h4', {}, 'Rejilla de diseño y guías'),
    h('p', { class: 'note small' }, 'Solo se ven al editar (no salen al exportar). Las cajas se pegan a sus líneas al moverlas o cambiar su tamaño.'),
    field('plantilla', 'select', () => presetOf(m.layout), v => {
      const hit = LAYOUTS.find(([k]) => k === v);
      if (!hit || !hit[2]) delete m.layout; else m.layout = { margin: m.layout?.margin ?? 32, gutter: m.layout?.gutter ?? 24, ...hit[2] };
      S.showLayout = true;
    }, { options: [...LAYOUTS.map(([k, t]) => [k, t]), ...(presetOf(m.layout) === 'custom' ? [['custom', 'Personalizada']] : [])] }),
    h('div', { class: 'grid4' },
      field('columnas', 'number', () => m.layout?.cols, v => { L().cols = Math.max(0, Math.round(v || 0)); tidy(); }),
      field('filas', 'number', () => m.layout?.rows, v => { L().rows = Math.max(0, Math.round(v || 0)); tidy(); }),
      field('margen', 'number', () => m.layout?.margin ?? 32, v => { L().margin = v ?? 0; tidy(); }),
      field('separación', 'number', () => m.layout?.gutter ?? 24, v => { L().gutter = v ?? 0; tidy(); })),
    h('div', { class: 'row keep-out' },
      h('button', { onclick: () => addGuide('x') }, '+ Guía vertical'),
      h('button', { onclick: () => addGuide('y') }, '+ Guía horizontal'),
      ...(m.guides?.length ? [h('button', { onclick: () => change(() => { delete m.guides; }) }, 'Quitar guías')] : [])),
    h('p', { class: 'note small' }, 'Arrastra una guía para moverla; doble clic o sacarla del lienzo la quita.'),
  ];
}

export function renderProps() {
  const idx = index(S.doc);
  const theme = resolveTheme(S.doc);
  const items = [...S.sel].map(id => idx.get(id)).filter(Boolean);
  props.replaceChildren();
  if (!items.length) { props.append(...sectionize(docPanel(), null)); return; }
  const kind = items[0].kind;
  const same = items.every(i => i.kind === kind);
  const els = items.map(i => i.el);
  const head = h('div', { class: 'note small', style: 'margin-bottom:6px' },
    items.length === 1 ? `${{ nodes: 'Caja', groups: 'Grupo', labels: 'Texto', edges: 'Flecha' }[kind]} · id ` : `${items.length} elementos seleccionados`,
    items.length === 1 ? h('code', {}, els[0].id) : null);
  props.append(head);
  if (kind !== 'edges') props.append(h('div', { class: 'row layers', title: 'Orden de capas (⌘] adelante · ⌘[ atrás · ⇧⌘] al frente · ⇧⌘[ al fondo). Los grupos van siempre detrás de las cajas y los textos libres siempre delante.' },
    h('span', { class: 'note small' }, 'Capas'),
    h('button', { 'data-cmd': 'front', title: 'Al frente (⇧⌘])' }, 'Al frente'),
    h('button', { 'data-cmd': 'forward', title: 'Adelante (⌘])' }, 'Adelante'),
    h('button', { 'data-cmd': 'backward', title: 'Atrás (⌘[)' }, 'Atrás'),
    h('button', { 'data-cmd': 'back', title: 'Al fondo (⇧⌘[)' }, 'Al fondo')));
  if (!same) { props.append(h('p', { class: 'empty' }, 'Selección mixta: usa Organizar (alinear, distribuir) o selecciona elementos del mismo tipo para editar sus propiedades.')); return; }
  const panel = { nodes: nodePanel, groups: groupPanel, labels: labelPanel, edges: edgePanel }[kind](els, theme);
  props.append(...sectionize(panel.filter(Boolean), kind === 'nodes' ? 'Contenido' : 'General'));
}

// Fold the flat list of fields into collapsible cards, one per heading (like the Theme tab).
// The first card starts open; the others remember what you open while you work.
function sectionize(list, firstTitle) {
  const out = [];
  let cur = null;
  const card = title => {
    const key = 'ds.propOpen.' + title, saved = sessionStorage.getItem(key);
    const d = h('details', { class: 'tcard' }, h('summary', {}, title));
    d.open = saved === null ? !out.some(x => x.tagName === 'DETAILS') : saved === '1';
    d.addEventListener('toggle', () => sessionStorage.setItem(key, d.open ? '1' : '0'));
    out.push(d);
    return d;
  };
  for (const el of list) {
    if (!el) continue;
    if (el.classList?.contains('keep-out')) { out.push(el); cur = null; continue; }
    if (el.tagName === 'H4') { cur = card(el.textContent); continue; }
    if (!cur) { if (!firstTitle) { out.push(el); continue; } cur = card(firstTitle); }
    cur.append(el);
  }
  return out;
}

function pickImage(n) {
  const inp = document.getElementById('imgInput');
  inp.onchange = () => {
    const f = inp.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => { try { const src = await storeImage(rd.result); change(() => { n.src = src; delete n.srcOriginal; }); } catch (e) { toast(e.message); } };
    rd.readAsDataURL(f);
    inp.value = '';
  };
  inp.click();
}

// ---------------- Theme tab ----------------
const PRESETS = {
  'Proyecto · negro + naranja': {},
  'Monocromo': { colors: { accent: '#2A2F37', accentSoft: '#E6E8EB', accentInk: '#2A2F37' } },
  'Azul académico': { colors: { accent: '#2F6FDE', accentSoft: '#E5EEFD', accentInk: '#1D4FA8', dark: '#1F2A3C' } },
  'Verde': { colors: { accent: '#2E9D6A', accentSoft: '#E1F3EA', accentInk: '#1D6E49' } },
  'Violeta': { colors: { accent: '#7656E8', accentSoft: '#EEE9FD', accentInk: '#5235C2' } },
};

function themeSet(path, v) {
  const t = S.doc.theme ||= {};
  let o = t;
  for (const k of path.slice(0, -1)) o = o[k] ||= {};
  o[path[path.length - 1]] = v;
}

const COLOR_NAMES = {
  ink: ['Texto', 'textos normales'], muted: ['Texto secundario', 'subtítulos y notas'], faint: ['Gris claro', 'bordes discontinuos'],
  line: ['Flechas', 'color de las flechas'], border: ['Bordes', 'contornos finos'], soft: ['Relleno suave', 'cajas «light»'],
  dark: ['Navy', 'estructura, cajas oscuras, pastillas'], paper: ['Fondo de caja', 'cajas «outline»'], white: ['Blanco', 'texto sobre oscuro'],
  accent: ['Acento', 'naranja: elemento focal'], accentSoft: ['Acento suave', 'fondo de caja acento'], accentInk: ['Texto acento', 'texto sobre acento'],
};
const MEANING_NAMES = {
  structure: 'Estructura / tareas', accelerator: 'Aceleradores', variables: 'Variables', constraints: 'Restricciones',
  objectives: 'Objetivos / KPIs', simulation: 'Motores de simulación', ml: 'ML / modelos', solution: 'Solución (exploración, Pareto)',
  data: 'Datos', change: 'Tipo de cambio', geometry: 'Var. geometría', material: 'Var. material', system: 'Var. sistemas',
};

// One labelled line: name (+ hint) on the left, control on the right.
const trow = (label, hint, ...ctrl) => h('div', { class: 'trow' }, h('div', { class: 'tl' }, h('span', {}, label), hint ? h('small', {}, hint) : null), h('div', { class: 'tc' }, ...ctrl));
const section = (title, help, ...kids) => {
  // closed by default; remembers the ones you open while you work (this session)
  const key = 'ds.themeOpen.' + title;
  const d = h('details', { class: 'tcard' }, h('summary', {}, title), help ? h('p', { class: 'note small' }, help) : null, ...kids);
  d.open = sessionStorage.getItem(key) === '1';
  d.addEventListener('toggle', () => sessionStorage.setItem(key, d.open ? '1' : '0'));
  return d;
};
function colorInput(get, set, title) {
  const inp = h('input', { type: 'color', title });
  const v = get(); inp.value = /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000';
  let first = true;
  inp.addEventListener('input', () => { change(() => set(inp.value), { record: first }); first = false; });
  inp.addEventListener('focus', () => { first = true; });
  return inp;
}

export function renderTheme() {
  const t = resolveTheme(S.doc);
  themeTab.replaceChildren();

  // a number with its unit, changed in one undo step per edit
  const num = (path, step, unit) => {
    const inp = h('input', { type: 'number', step });
    inp.value = path.reduce((o, k) => o?.[k], t) ?? '';
    inp.addEventListener('change', () => { if (inp.value !== '') change(() => themeSet(path, Number(inp.value))); });
    return h('span', { class: 'num' }, inp, unit ? h('em', {}, unit) : null);
  };

  const presetSel = h('select', {}, h('option', { value: '' }, 'Elegir paleta…'), ...Object.keys(PRESETS).map(k => h('option', { value: k }, k)));
  presetSel.addEventListener('change', () => {
    if (!presetSel.value) return;
    change(doc => { doc.theme = deepMerge(doc.theme || {}, { colors: deepMerge(DEFAULT_THEME.colors, PRESETS[presetSel.value].colors || {}) }); });
    renderTheme();
  });
  const famSel = h('select', {}, ...FONT_CHOICES.map(f => h('option', { value: f, selected: f === t.font.family }, f.split(',')[0].replace(/'/g, ''))),
    h('option', { value: '#custom', selected: !FONT_CHOICES.includes(t.font.family) }, 'Otra…'));
  const famCustom = h('input', { type: 'text', class: FONT_CHOICES.includes(t.font.family) ? 'hidden' : '', placeholder: "p. ej. 'Lato', Arial" });
  famCustom.value = t.font.family;
  famSel.addEventListener('change', () => {
    if (famSel.value === '#custom') { famCustom.classList.remove('hidden'); famCustom.focus(); return; }
    famCustom.classList.add('hidden');
    change(() => themeSet(['font', 'family'], famSel.value));
  });
  famCustom.addEventListener('change', () => change(() => themeSet(['font', 'family'], famCustom.value)));
  const pptx = h('input', { type: 'text' }); pptx.value = t.font.pptx || '';
  pptx.addEventListener('change', () => change(() => themeSet(['font', 'pptx'], pptx.value)));

  // which meanings use each tone
  const usedBy = {};
  for (const [m, tn] of Object.entries(t.meanings || {})) (usedBy[tn] ||= []).push(MEANING_NAMES[m] || m);

  themeTab.append(
    h('p', { class: 'note small intro' }, 'El tema define el aspecto de la figura abierta: si cambias algo aquí, cambian a la vez todas sus cajas, textos y flechas (las demás figuras no cambian). Para cambiar un solo elemento, usa Propiedades.'),

    section('Texto', null,
      trow('Fuente', 'en la app, SVG y PNG', famSel, famCustom),
      trow('Fuente en PowerPoint', 'debe estar instalada', pptx),
      trow('Tamaño general', 'multiplica todos los textos', num(['font', 'scale'], 0.05, '×')),
      trow('Título de caja', null, num(['size', 'title'], 0.5, 'pt')),
      trow('Subtítulo de caja', null, num(['size', 'subtitle'], 0.5, 'pt')),
      trow('Interlineado', 'separación entre líneas', num(['lineHeight'], 0.02, '×'))),

    section('Cajas', null,
      trow('Radio de esquinas', '0 = esquinas rectas', num(['radius'], 1, 'px')),
      trow('Margen interior', 'del borde al texto', num(['padding'], 1, 'px')),
      trow('Grosor de borde', null, num(['stroke'], 0.25, 'px'))),

    section('Flechas', null,
      trow('Grosor de línea', null, num(['edgeWidth'], 0.2, 'px')),
      trow('Tamaño de la punta', null, num(['arrowSize'], 0.5, 'px'))),

    section('Colores por significado', 'Cada concepto del proyecto tiene su color (debajo del nombre ves qué conceptos lo usan). Cada color tiene tres versiones: línea (bordes y rellenos sólidos), fondo (rellenos suaves) y texto. Si cambias uno, cambian todos los elementos de esa figura que lo usan.',
      h('div', { class: 'thead tones' }, h('span', {}, 'Color · conceptos'), h('span', {}, 'línea'), h('span', {}, 'fondo'), h('span', {}, 'texto')),
      ...Object.entries(t.tones || {}).map(([name, tone]) => h('div', { class: 'tone-row' },
        h('div', { class: 'tl' }, h('span', {}, name), usedBy[name] ? h('small', {}, usedBy[name].join(', ')) : null),
        ...['base', 'soft', 'ink'].map(k => colorInput(() => tone[k], v => themeSet(['tones', name, k], v), `${name} · ${k}`)))),
      h('div', { class: 'row' }, h('button', { onclick: () => {
        const name = (prompt('Nombre del nuevo tono (una palabra, p. ej. "cobre"):') || '').trim().replace(/\W+/g, '');
        if (!name) return;
        change(() => themeSet(['tones', name], { base: '#8A6FB0', soft: '#F1ECF7', ink: '#4F3A73' }));
        renderTheme();
      } }, '+ Añadir tono'))),

    section('Colores generales', 'Neutros y acento: los usan las cajas sin color de significado.',
      h('div', { class: 'row' }, presetSel),
      ...Object.entries(t.colors).map(([k, v]) => trow((COLOR_NAMES[k] || [k])[0], (COLOR_NAMES[k] || [])[1],
        colorInput(() => v, val => themeSet(['colors', k], val), k), h('code', { class: 'hex' }, v)))),

    h('div', { class: 'row tfoot' },
      h('button', { onclick: () => { if (confirm('¿Volver al tema por defecto en esta figura?')) change(doc => { doc.theme = {}; }); } }, 'Restablecer'),
      h('button', { onclick: () => { setUserDefaultTheme(structuredClone(S.doc.theme || {})); toast('Tema guardado como predeterminado para figuras nuevas'); } }, 'Usar para figuras nuevas')),
  );
}

let lastSelKey = '';
on('select', () => { lastSelKey = [...S.sel].join(','); renderProps(); });
on('doc', () => { renderProps(); renderTheme(); });
// After a canvas gesture, refresh numbers (x, y, w, h) unless the user is typing in the panel.
on('change', () => {
  if (props.contains(document.activeElement) || themeTab.contains(document.activeElement)) return;
  renderProps(); renderTheme();
});
