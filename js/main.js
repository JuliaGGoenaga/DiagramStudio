import { LANG, setLang } from './i18n.js';
import { S, on, emit, undo, redo, toast, change } from './state.js';
import { emptyDoc, extractJson, normalize, clean } from './model.js';
import { draw, setZoom, zoomFit, addElement, deleteSelection, duplicate, connect, arrange } from './editor.js';
import { renderProps, renderTheme } from './inspector.js';
import * as io from './io.js';
import { svgString, svgStringInline, pngBlob, pptxBlob, copyPng, download, fileBase, zipBlob } from './export.js';
import { resolveTheme, styleOf } from './theme.js';
import { nodeColors, bboxOf } from './render.js';
import { buildPrompt, keepImages } from './prompt.js';
import { icon } from './icons.js';
import * as sync from './sync.js';
import { loadStored, storeImage } from './assets.js';
import { layoutBands } from './layout.js';

const $ = id => document.getElementById(id);
const dlg = $('dlg'), dlgForm = $('dlgForm');

// ---------------- dialogs ----------------
function openDialog(html, onReady) {
  dlgForm.innerHTML = html;
  dlg.showModal();
  onReady?.(dlgForm);
}

function pasteDialog() {
  openDialog(`
    <h2>Pegar JSON del LLM</h2>
    <p class="note">Pega la respuesta completa (puede incluir texto y el bloque <code>\`\`\`json</code>). Se aplica como una versión nueva: ⌘Z la deshace.</p>
    <textarea id="pasteArea" placeholder='{ "meta": {...}, "nodes": [...] }'></textarea>
    <label class="check"><input type="checkbox" id="pasteNew"> Abrir como figura nueva (no sustituir la actual)</label>
    <div class="err" id="pasteErr"></div>
    <div class="actions"><button value="cancel">Cancelar</button><button class="primary" id="pasteOk" value="">Aplicar</button></div>`, f => {
    f.querySelector('#pasteArea').focus();
    f.querySelector('#pasteOk').addEventListener('click', async ev => {
      ev.preventDefault();
      const err = f.querySelector('#pasteErr');
      try {
        const raw = extractJson(f.querySelector('#pasteArea').value);
        const { warnings } = normalize(raw);
        if (f.querySelector('#pasteNew').checked || !S.ref) await io.createNew(raw, raw.meta?.title || 'diagrama');
        else {
          io.addVersion('antes de pegar');
          keepImages(raw, S.doc);                 // the prompt left the pictures out: keep them where they were
          io.loadInto(raw, S.ref, { keepHistory: true });
          io.markDirty();                          // loadInto takes it as already saved: it is not
          emit('change');
        }
        dlg.close();
        toast(warnings.length ? `Aplicado con ${warnings.length} aviso(s)` : 'Diagrama aplicado');
      } catch (e) { err.textContent = e.message; }
    });
  });
}

// every figure of a folder (and its sub-folders), as normalised docs: [{ rel, doc }]
async function folderDocs(folder) {
  const pre = folder ? folder + '/' : '';
  const { files } = await io.listTree();
  const out = [];
  for (const f of files.filter(x => x.name.startsWith(pre))) {
    let raw;
    if (S.mode === 'local') { const r = await fetch('api/diagrams/' + encodeURIComponent(f.name), { cache: 'no-store' }); if (!r.ok) continue; raw = await r.json(); }
    else raw = JSON.parse(localStorage.getItem('ds.docs') || '{}')[f.name]?.doc;
    if (raw) out.push({ rel: f.name.slice(pre.length).replace(/\.json$/, ''), doc: normalize(raw).doc });
  }
  return out;
}

function exportDialog(folderArg) {
  const last = JSON.parse(localStorage.getItem('ds.export') || '{}');
  const curFolder = S.ref && (S.ref.type === 'local' || S.ref.type === 'browser') ? dirName(S.ref.name) : '';
  const o = { format: 'svg', bg: 'none', scale: 4, crop: 'content', margin: 16, ...last, scope: typeof folderArg === 'string' ? 'folder' : 'figure' };
  const folder = typeof folderArg === 'string' ? folderArg : curFolder;
  const radio = (name, val, label) => `<label><input type="radio" name="${name}" value="${val}" ${String(o[name]) === String(val) ? 'checked' : ''}>${label}</label>`;
  const canFolder = typeof folderArg === 'string' || !!curFolder;
  openDialog(`
    <h2>Exportar</h2>
    ${canFolder ? `<div class="field"><span>Qué</span><div class="seg">${radio('scope', 'figure', 'Esta figura')}${radio('scope', 'folder', `Carpeta entera «${(folder || 'todas').replace(/</g, '&lt;')}» (.zip)`)}</div></div>` : ''}
    <div class="field"><span>Formato</span><div class="seg">
      ${radio('format', 'svg', 'SVG (vectorial)')}${radio('format', 'png', 'PNG')}${radio('format', 'pptx', 'PowerPoint (editable)')}${radio('format', 'json', 'JSON')}</div></div>
    <div class="field"><span>Fondo</span><div class="seg">${radio('bg', 'none', 'Transparente')}${radio('bg', '#FFFFFF', 'Blanco')}</div></div>
    <div class="field" id="scaleRow"><span>Resolución PNG</span><div class="seg">
      ${[1, 2, 3, 4, 6, 8].map(s => radio('scale', s, `×${s}${s === 4 ? ' (≈384 ppp)' : s === 8 ? ' (≈768 ppp)' : ''}`)).join('')}</div></div>
    <div class="grid2">
      <div class="field"><span>Recorte</span><div class="seg">${radio('crop', 'content', 'Al contenido')}${radio('crop', 'canvas', 'Lienzo completo')}</div></div>
      <label class="field"><span>Margen (px)</span><input type="number" name="margin" value="${o.margin}"></label>
    </div>
    <label class="check"><input type="checkbox" name="caption"> Incluir el pie de figura debajo</label>
    <p class="note small">SVG: texto real, editable en Illustrator/Inkscape/Figma. PowerPoint: cajas, textos y flechas como formas nativas editables (la fuente se sustituye por la indicada en el tema).</p>
    <div class="err" id="expErr"></div>
    <div class="actions"><button value="cancel">Cerrar</button><button id="expCopy">Copiar PNG</button><button class="primary" id="expGo">Descargar</button></div>`, f => {
    const read = () => {
      const fd = new FormData(f);
      const v = { format: fd.get('format'), bg: fd.get('bg'), scale: Number(fd.get('scale')), crop: fd.get('crop'), margin: Number(fd.get('margin') || 0), scope: fd.get('scope') || 'figure' };
      localStorage.setItem('ds.export', JSON.stringify(v));
      v.caption = fd.get('caption') === 'on';   // never remembered: off by default each time
      return v;
    };
    const err = f.querySelector('#expErr');
    f.querySelector('#expGo').addEventListener('click', async ev => {
      ev.preventDefault(); err.textContent = '';
      const v = read();
      const opts = { background: v.bg, scale: v.scale, crop: v.crop, margin: v.margin, caption: v.caption };
      try {
        if (v.scope === 'folder') {
          const docs = await folderDocs(folder);
          if (!docs.length) throw new Error('La carpeta no tiene figuras');
          const entries = [];
          const ext = { svg: '.svg', png: `@${v.scale}x.png`, pptx: '.pptx', json: '.json' }[v.format];
          for (const [i, d] of docs.entries()) {
            err.textContent = `Exportando ${i + 1} de ${docs.length}…`;
            const one = { ...opts, doc: d.doc };
            const data = v.format === 'svg' ? await svgStringInline(one) : v.format === 'png' ? await pngBlob(one) : v.format === 'pptx' ? await pptxBlob(one) : JSON.stringify(clean(d.doc), null, 2);
            entries.push({ name: d.rel + ext, data });
          }
          err.textContent = '';
          download(await zipBlob(entries), (folder ? folder.split('/').pop() : 'figuras') + '_' + v.format + '.zip');
          toast(`Exportadas ${docs.length} figuras`);
          return;
        }
        const base = fileBase();
        if (v.format === 'svg') download(new Blob([await svgStringInline(opts)], { type: 'image/svg+xml' }), base + '.svg');
        else if (v.format === 'png') download(await pngBlob(opts), `${base}@${v.scale}x.png`);
        else if (v.format === 'pptx') download(await pptxBlob(opts), base + '.pptx');
        else download(new Blob([JSON.stringify(clean(S.doc), null, 2)], { type: 'application/json' }), base + '.json');
        toast('Exportado');
      } catch (e) { err.textContent = e.message; console.error(e); }
    });
    f.querySelector('#expCopy').addEventListener('click', async ev => {
      ev.preventDefault(); err.textContent = '';
      const v = read();
      try { await copyPng({ background: v.bg, scale: v.scale, crop: v.crop, margin: v.margin, caption: v.caption }); toast('PNG copiado: pégalo en Word o PowerPoint'); }
      catch (e) { err.textContent = 'No se pudo copiar: ' + e.message; }
    });
  });
}

function versionsDialog() {
  io.addVersion('manual');
  const list = io.listVersions();
  openDialog(`
    <h2>Versiones de “${S.ref?.name || 'sin nombre'}”</h2>
    <p class="note small">Se guardan en este navegador (automáticamente cada ~2 min, al pegar JSON y cuando el agente cambia el archivo). ${S.mode === 'local' ? 'El servidor local guarda además copias en <code>diagrams/.history/</code>.' : ''}</p>
    <div class="version-list">${list.map((v, i) => `<button data-v="${i}"><span>${new Date(v.t).toLocaleString()}</span><small class="note">${v.reason} · ${v.doc.nodes?.length ?? 0} cajas</small></button>`).join('') || '<p class="empty">Aún no hay versiones.</p>'}</div>
    <div class="actions"><button value="cancel">Cerrar</button></div>`, f => {
    f.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', ev => {
      ev.preventDefault();
      const v = list[Number(b.dataset.v)];
      io.addVersion('antes de restaurar');
      io.loadInto(v.doc, S.ref, { keepHistory: true });
      emit('change');
      dlg.close();
      toast('Versión restaurada · ⌘Z para volver');
    }));
  });
}

async function newDialog() {
  const examples = await io.listExamples();
  openDialog(`
    <h2>Nuevo diagrama</h2>
    <label class="field"><span>Nombre</span><input id="newName" value="Nueva figura"></label>
    <div class="field"><span>Empezar desde</span><div class="seg">
      <label><input type="radio" name="from" value="" checked>En blanco</label>
      ${examples.map(e => `<label><input type="radio" name="from" value="${e.file}">${e.title}</label>`).join('')}
    </div></div>
    <p class="note small">Para que lo cree un LLM: crea uno en blanco, ve a la pestaña <b>LLM</b>, describe la figura y usa “Copiar prompt”.</p>
    <div class="actions"><button value="cancel">Cancelar</button><button class="primary" id="newOk">Crear</button></div>`, f => {
    f.querySelector('#newOk').addEventListener('click', async ev => {
      ev.preventDefault();
      const name = f.querySelector('#newName').value.trim() || 'Nueva figura';
      const from = new FormData(f).get('from');
      let raw = emptyDoc(name);
      if (from) { raw = await (await fetch('examples/' + from)).json(); raw.meta = { ...raw.meta, title: name }; }
      await io.createNew(raw, name);
      dlg.close();
      setTimeout(zoomFit, 50);
    });
  });
}

// ---------------- figure list (folders) ----------------
const OPEN_KEY = 'ds.openFolders';
const openFolders = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'));
const saveOpen = () => localStorage.setItem(OPEN_KEY, JSON.stringify([...openFolders]));
const baseName = n => n.split('/').pop();
const dirName = n => n.includes('/') ? n.replace(/\/[^/]*$/, '') : '';
const DRAG_T = 'application/x-ds-item';

async function promptName(title, value, hint = '') {
  return new Promise(resolve => {
    openDialog(`<h2>${title}</h2>${hint ? `<p class="note small">${hint}</p>` : ''}
      <label class="field"><span>Nombre</span><input id="pnInput" value="${String(value).replace(/"/g, '&quot;')}"></label>
      <div class="actions"><button value="cancel" id="pnCancel">Cancelar</button><button class="primary" id="pnOk">Aceptar</button></div>`, f => {
      const inp = f.querySelector('#pnInput'); inp.focus(); inp.select();
      const ok = ev => { ev.preventDefault(); const v = inp.value.trim(); dlg.close(); resolve(v || null); };
      f.querySelector('#pnOk').addEventListener('click', ok);
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') ok(ev); });
      f.querySelector('#pnCancel').addEventListener('click', () => resolve(null));
    });
  });
}
const safe = v => v.normalize('NFC').replace(/[\\/:*?"<>|#%]+/g, '-').trim();

// "distribuciones tipo": put the selected boxes in a row, a column or a grid with equal gaps
function arrangeDialog() {
  const idx = new Map(['nodes', 'labels'].flatMap(k => S.doc[k].map(e => [e.id, { el: e, kind: k }])));
  const its = [...S.sel].map(id => idx.get(id)).filter(Boolean);
  if (its.length < 2) { toast(L('Selecciona al menos 2 cajas', 'Select at least 2 boxes')); return; }
  const bands = layoutBands(S.doc.meta);
  const n = its.length, auto = Math.ceil(Math.sqrt(n));
  openDialog(`
    <h2>${L('Colocar la selección', 'Arrange the selection')}</h2>
    <p class="note">${L(`${n} elementos, en orden de lectura (de izquierda a derecha y de arriba abajo).`, `${n} elements, in reading order (left to right, top to bottom).`)}</p>
    <div class="row">
      <button type="button" data-p="${n}">${L('Fila', 'Row')}</button>
      <button type="button" data-p="1">${L('Columna', 'Column')}</button>
      <button type="button" data-p="${auto}">${L(`Rejilla ${auto} × ${Math.ceil(n / auto)}`, `Grid ${auto} × ${Math.ceil(n / auto)}`)}</button>
    </div>
    <div class="grid2">
      <label class="field"><span>${L('columnas', 'columns')}</span><input type="number" id="agCols" min="1" value="${auto}"></label>
      <label class="field"><span>${L('separación', 'gap')}</span><input type="number" id="agGap" min="0" step="8" value="32"></label>
    </div>
    <label class="check"><input type="checkbox" id="agSame" checked> ${L('Mismo tamaño para todas (el de la mayor)', 'Same size for all (the largest one)')}</label>
    ${bands?.cols.length ? `<label class="check"><input type="checkbox" id="agLayout"> ${L('Encajar en las columnas de la rejilla de diseño', 'Fit into the design grid columns')}</label>` : ''}
    <div class="actions"><button value="cancel">${L('Cancelar', 'Cancel')}</button><button class="primary" id="agOk" value="">${L('Colocar', 'Arrange')}</button></div>`, f => {
    f.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { f.querySelector('#agCols').value = b.dataset.p; }));
    f.querySelector('#agOk').addEventListener('click', ev => {
      ev.preventDefault();
      const cols = Math.max(1, Math.round(Number(f.querySelector('#agCols').value) || 1));
      const gap = Math.max(0, Number(f.querySelector('#agGap').value) || 0);
      const same = f.querySelector('#agSame').checked, useL = !!f.querySelector('#agLayout')?.checked;
      // reading order: rows by vertical position, then left to right
      const bs = its.map(it => ({ it, b: bboxOf(it.el, it.kind) }));
      const rowTol = Math.min(...bs.map(o => o.b.h)) / 2;
      bs.sort((a, b) => (Math.abs(a.b.y - b.b.y) > rowTol ? a.b.y - b.b.y : a.b.x - b.b.x));
      const x0 = Math.min(...bs.map(o => o.b.x)), y0 = Math.min(...bs.map(o => o.b.y));
      const cw = Math.max(...bs.map(o => o.b.w)), ch = Math.max(...bs.map(o => o.b.h));
      change(() => {
        bs.forEach((o, i) => {
          const c = i % cols, r = Math.floor(i / cols), el = o.it.el, box = o.it.kind === 'nodes';
          if (useL) {
            const band = bands.cols[c % bands.cols.length];
            el.x = Math.round(band[0]); el.y = Math.round(y0 + r * (ch + gap));
            if (box) { el.w = Math.round(band[1] - band[0]); if (same) el.h = ch; }
          } else {
            if (same && box) { el.w = cw; el.h = ch; }
            el.x = Math.round(x0 + c * (cw + gap)); el.y = Math.round(y0 + r * (ch + gap));
          }
        });
      });
      dlg.close();
    });
  });
}

// a copy of a figure, next to it in the same folder, opened right away
async function duplicateItem(name) {
  try {
    await io.saveNow();
    let raw;
    if (S.mode === 'local') { const r = await fetch('api/diagrams/' + encodeURIComponent(name), { cache: 'no-store' }); if (!r.ok) throw new Error('No se pudo leer ' + name); raw = await r.json(); }
    else raw = structuredClone(JSON.parse(localStorage.getItem('ds.docs') || '{}')[name]?.doc);
    if (!raw) throw new Error('No se pudo leer ' + name);
    raw.meta = { ...(raw.meta || {}), title: (raw.meta?.title || baseName(name).replace(/\.json$/, '')) + L(' (copia)', ' (copy)') };
    const folder = name.includes('/') ? name.replace(/\/[^/]*$/, '') : '';
    await io.createNew(raw, baseName(name).replace(/\.json$/, '') + L('_copia', '_copy'), folder);
    setTimeout(zoomFit, 30);
    toast(L('Figura duplicada', 'Figure duplicated'));
  } catch (e) { toast(e.message, 4000); }
}

async function renameItem(name) {
  const isFile = name.endsWith('.json');
  const cur = isFile ? baseName(name).replace(/\.json$/, '') : baseName(name);
  const v = await promptName(isFile ? 'Renombrar figura' : 'Renombrar carpeta', cur);
  if (!v || v === cur) return;
  const dir = dirName(name);
  const to = (dir ? dir + '/' : '') + safe(v) + (isFile ? '.json' : '');
  try { await io.moveItem(name, to); if (!isFile && openFolders.delete(name)) { openFolders.add(to); saveOpen(); } } catch (e) { toast(e.message, 4000); }
}
async function deleteItem(name) {
  const isFile = name.endsWith('.json');
  const msg = isFile
    ? (S.mode === 'local' ? `¿Quitar «${baseName(name).replace(/\.json$/, '')}»? Se mueve a diagrams/.trash/ (se puede recuperar desde ahí).` : `¿Borrar «${baseName(name)}» de este navegador? No se puede deshacer.`)
    : `¿Borrar la carpeta «${baseName(name)}»? Solo se puede si está vacía.`;
  if (!confirm(msg)) return;
  try {
    await io.removeItem(name);
    if (isFile && S.ref?.name === name) {
      const t = await io.listTree();
      if (t.files[0]) await io.openRef({ type: S.ref.type, name: t.files[0].name });
      else await io.createNew(emptyDoc('Nueva figura'), 'Nueva figura', '');
      setTimeout(zoomFit, 30);
    }
  } catch (e) { toast(e.message, 4000); }
}
async function dropOn(folder, ev) {
  const from = ev.dataTransfer.getData(DRAG_T);
  if (!from) return;
  const to = (folder ? folder + '/' : '') + baseName(from);
  if (to === from || (!from.endsWith('.json') && (folder + '/').startsWith(from + '/'))) return;
  try {
    await io.moveItem(from, to);
    if (folder) { openFolders.add(folder); saveOpen(); }
    toast(`Movido a ${folder || 'la raíz'}`);
  } catch (e) { toast(e.message, 4000); }
}
function dropTarget(el, folder) {
  el.addEventListener('dragover', ev => { if (ev.dataTransfer.types.includes(DRAG_T)) { ev.preventDefault(); ev.stopPropagation(); el.classList.add('drop'); } });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', ev => { ev.preventDefault(); ev.stopPropagation(); el.classList.remove('drop'); dropOn(folder, ev); });
}

let listTimer = 0;
function renderListSoon() { clearTimeout(listTimer); listTimer = setTimeout(renderList, 80); }
async function renderList() {
  const box = $('docList');
  const kind = S.mode === 'local' ? 'local' : 'browser';
  const { files, folders } = await io.listTree();
  const cur = S.ref && S.ref.type === kind ? S.ref.name : '';
  // the folder of the open figure stays open
  for (const p of dirName(cur) ? dirName(cur).split('/').map((_, i, a) => a.slice(0, i + 1).join('/')) : []) openFolders.add(p);
  const row = (name, depth, isFile) => {
    const d = document.createElement('div');
    d.className = 'item' + (isFile ? '' : ' folder') + (isFile && name === cur ? ' active' : '');
    d.style.paddingLeft = (6 + depth * 14) + 'px';
    d.draggable = true;
    d.title = name;
    const label = isFile ? baseName(name).replace(/\.json$/, '') : baseName(name);
    const open = openFolders.has(name);
    d.innerHTML = (isFile ? `<span class="tw"></span>${icon('file', 15)}` : `<span class="tw${open ? ' open' : ''}">${icon('chevron', 12)}</span>${icon(open ? 'folderOpen' : 'folder', 15)}`)
      + `<span class="nm">${label.replace(/</g, '&lt;')}</span>`
      + `<span class="acts">${isFile ? '' : `<button class="ib sm" data-act="export" title="Exportar la carpeta entera">${icon('download', 14)}</button>`}${isFile ? `<button class="ib sm" data-act="dup" title="Duplicar figura">${icon('duplicate', 14)}</button>` : ''}<button class="ib sm" data-act="rename" title="Renombrar">${icon('rename', 14)}</button><button class="ib sm" data-act="delete" title="${isFile ? 'Quitar figura' : 'Borrar carpeta vacía'}">${icon('delete', 14)}</button></span>`;
    d.addEventListener('dragstart', ev => { ev.dataTransfer.setData(DRAG_T, name); ev.dataTransfer.effectAllowed = 'move'; });
    d.addEventListener('click', async ev => {
      const act = ev.target.closest('[data-act]')?.dataset.act;
      if (act === 'dup') return duplicateItem(name);
      if (act === 'rename') return renameItem(name);
      if (act === 'export') { await io.saveNow(); return exportDialog(name); }
      if (act === 'delete') return deleteItem(name);
      if (isFile) { if (name !== cur) { await io.openRef({ type: kind, name }); setTimeout(zoomFit, 30); } }
      else { open ? openFolders.delete(name) : openFolders.add(name); saveOpen(); renderList(); }
    });
    d.addEventListener('dblclick', ev => { if (!ev.target.closest('[data-act]') && ev.target.closest('.nm')) { ev.preventDefault(); renameItem(name); } });
    if (!isFile) dropTarget(d, name);
    return d;
  };
  const out = [];
  const walk = (folder, depth) => {
    const subs = folders.filter(f => dirName(f) === folder);
    for (const f of subs) { out.push(row(f, depth, false)); if (openFolders.has(f)) walk(f, depth + 1); }
    for (const f of files.filter(x => dirName(x.name) === folder)) out.push(row(f.name, depth, true));
  };
  walk('', 0);
  if (S.ref?.type === 'linked') { const l = document.createElement('div'); l.className = 'item active'; l.textContent = '🔗 ' + S.ref.name; out.unshift(l); }
  if (!files.length) out.push(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Aún no hay figuras tuyas: usa “Nueva figura”.' }));
  // built-in examples: always available, never stored with your figures nor in the Gist
  const ex = await io.listExamples();
  if (ex.length) {
    const exOpen = openFolders.has('::examples') || (!files.length && !openFolders.has('::examples-closed'));
    const h = document.createElement('div');
    h.className = 'item folder examples-head';
    h.innerHTML = `<span class="tw${exOpen ? ' open' : ''}">${icon('chevron', 12)}</span>${icon(exOpen ? 'folderOpen' : 'folder', 15)}<span class="nm">Ejemplos</span><span class="tag">de base</span>`;
    h.title = 'Vienen con la app. Tus cambios en un ejemplo se quedan en este navegador y no se suben al Gist.';
    h.addEventListener('click', () => {
      if (exOpen) { openFolders.delete('::examples'); openFolders.add('::examples-closed'); } else { openFolders.add('::examples'); openFolders.delete('::examples-closed'); }
      saveOpen(); renderList();
    });
    out.push(h);
    if (exOpen) for (const e of ex) {
      const d = document.createElement('div');
      const isCur = S.ref?.type === 'example' && S.ref.name === e.file;
      d.className = 'item example' + (isCur ? ' active' : '');
      d.style.paddingLeft = '20px';
      d.title = e.title || e.file;
      const edited = !!io.exampleEdit(e.file);
      d.innerHTML = `<span class="tw"></span>${icon('file', 15)}<span class="nm">${(e.title || e.file).replace(/^Example · /, '').replace(/</g, '&lt;')}</span>`
        + `<span class="acts"><button class="ib sm" data-act="copy" title="Copiar a mis figuras">${icon('duplicate', 14)}</button>`
        + (edited ? `<button class="ib sm" data-act="reset" title="Volver al ejemplo original">${icon('back', 14)}</button>` : '') + `</span>`;
      d.addEventListener('click', async ev => {
        const act = ev.target.closest('[data-act]')?.dataset.act;
        if (act === 'copy') {
          await io.saveNow();
          const raw = io.exampleEdit(e.file)?.doc || await (await fetch('examples/' + e.file)).json();
          await io.createNew(raw, raw.meta?.title || e.file.replace(/\.json$/, ''), '');
          toast('Copiado a tus figuras');
          return;
        }
        if (act === 'reset') { if (confirm('¿Volver al ejemplo original? Se pierden tus cambios en este ejemplo.')) await io.resetExample(e.file); return; }
        if (!isCur) { await io.openRef({ type: 'example', name: e.file }); setTimeout(zoomFit, 30); }
      });
      out.push(d);
    }
  }
  box.replaceChildren(...out);
}
dropTarget($('docList'), '');
on('list', renderListSoon);
on('doc', () => {
  $('docTitle').value = S.doc.meta.title || '';
  renderList();
});

$('docTitle').addEventListener('change', () => change(d => { d.meta.title = $('docTitle').value; }));

// ---------------- commands ----------------
const commands = {
  new: newDialog,
  help: () => openDialog($('helpText').innerHTML),
  lang: () => setLang(LANG === 'en' ? 'es' : 'en'),
  sync: syncDialog,
  newFolder: async () => {
    const base = S.ref?.name && S.ref.name.includes('/') ? dirName(S.ref.name) : '';
    const v = await promptName('Nueva carpeta', 'Nueva carpeta', 'Usa «/» para crear subcarpetas, p. ej. «Proyecto/Capítulo 2».');
    if (v) { try { await io.makeFolder(v.split('/').map(safe).join('/')); } catch (e) { toast(e.message, 4000); } }
  },
  multi: () => { S.multi = !S.multi; syncToggles(); toast(S.multi ? 'Selección múltiple: cada clic añade o quita' : 'Selección normal'); },
  snap: () => { S.snap = !S.snap; syncToggles(); },
  layout: () => {
    S.showLayout = !S.showLayout; syncToggles(); emit('render');
    if (S.showLayout && !S.doc.meta.layout && !S.doc.meta.guides?.length) toast(L('Elige una rejilla o añade guías en Propiedades (sin nada seleccionado)', 'Pick a grid or add guides in Properties (with nothing selected)'), 4000);
  },
  arrangeGrid: () => arrangeDialog(),
  import: () => $('fileInput').click(),
  paste: pasteDialog,
  link: async () => { try { await io.saveNow(); await io.linkFile(); setTimeout(zoomFit, 30); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } },
  versions: versionsDialog,
  undo, redo,
  zoomIn: () => setZoom(S.zoom * 1.2), zoomOut: () => setZoom(S.zoom / 1.2), zoomFit,
  export: exportDialog,
  connect, duplicate, delete: deleteSelection,
  toggleLeft: () => { document.body.classList.toggle('hide-left'); setTimeout(zoomFit, 30); },
  toggleRight: () => { document.body.classList.toggle('hide-right'); setTimeout(zoomFit, 30); },
};
for (const c of ['front', 'back', 'forward', 'backward', 'alignL', 'alignCx', 'alignR', 'alignT', 'alignCy', 'alignB', 'distH', 'distV', 'sameSize', 'fitText']) commands[c] = () => arrange(c);

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-cmd]');
  if (b && !b.closest('dialog')) { commands[b.dataset.cmd]?.(); return; }
  const a = ev.target.closest('[data-add]');
  if (a) {
    const el = addElement(a.dataset.add);
    if (a.dataset.add === 'node:image') {
      const inp = $('imgInput');
      inp.onchange = () => {
        const f = inp.files[0]; if (!f) return;
        const rd = new FileReader();
        rd.onload = async () => { try { const src = await storeImage(rd.result); change(() => { el.src = src; }); } catch (e) { toast(e.message); } };
        rd.readAsDataURL(f); inp.value = '';
      };
      inp.click();
    }
  }
  const t = ev.target.closest('[data-tab]');
  if (t) {
    document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('active', x === t));
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('hidden', x.id !== 'tab-' + t.dataset.tab));
  }
});

$('fileInput').addEventListener('change', async () => {
  const f = $('fileInput').files[0];
  if (!f) return;
  try {
    const raw = extractJson(await f.text());
    await io.createNew(raw, raw.meta?.title || f.name.replace(/\.json$/i, ''));
    setTimeout(zoomFit, 30);
  } catch (e) { toast(e.message, 4000); }
  $('fileInput').value = '';
});

// drag & drop a .json onto the window
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', async e => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f || !/json$/i.test(f.name)) return;
  try { const raw = extractJson(await f.text()); await io.createNew(raw, raw.meta?.title || f.name); setTimeout(zoomFit, 30); } catch (er) { toast(er.message); }
});

// ---------------- toolbar ----------------
const TB = [
  ['Insertar', [
    ['add', 'node:light', 'light', 'Caja'], ['add', 'node:dark', 'dark', 'Caja oscura'], ['add', 'node:outline', 'outline', 'Contorno'],
    ['add', 'node:accent', 'accent', 'Acento'], ['add', 'node:accentSolid', 'accentSolid', 'Acento sólido'], ['add', 'node:ghost', 'ghost', 'Caja discontinua'],
    ['add', 'node:pill', 'pill', 'Pastilla'], ['add', 'node:badge', 'badge', 'Badge (número)'], ['add', 'node:text', 'textbox', 'Texto en caja'],
    ['add', 'node:image', 'image', 'Imagen…'], ['add', 'node:point', 'point', 'Punto de unión de flechas'], ['add', 'group:dashed', 'group', 'Grupo (recuadro contenedor)'],
    ['add', 'label:section', 'section', 'Etiqueta de sección'], ['add', 'label:title', 'title', 'Título'], ['add', 'label:caption', 'text', 'Texto libre'],
  ]],
  ['Editar', [
    ['cmd', 'multi', 'multi', 'Selección múltiple: cada clic añade o quita de la selección (igual que mantener Shift)'],
    ['cmd', 'connect', 'connect', 'Conectar: selecciona 2 o más cajas en orden'],
    ['cmd', 'duplicate', 'duplicate', 'Duplicar (⌘D)'], ['cmd', 'delete', 'delete', 'Borrar (⌫)'],
  ]],
  ['Capas', [
    ['cmd', 'front', 'front', 'Traer al frente (⇧⌘])'], ['cmd', 'forward', 'forward', 'Traer adelante (⌘])'],
    ['cmd', 'backward', 'backward', 'Enviar atrás (⌘[)'], ['cmd', 'back', 'back', 'Enviar al fondo (⇧⌘[)'],
  ]],
  ['Alinear', [
    ['cmd', 'alignL', 'alignL', 'Alinear a la izquierda'], ['cmd', 'alignCx', 'alignCx', 'Centrar en horizontal'], ['cmd', 'alignR', 'alignR', 'Alinear a la derecha'],
    ['cmd', 'alignT', 'alignT', 'Alinear arriba'], ['cmd', 'alignCy', 'alignCy', 'Centrar en vertical'], ['cmd', 'alignB', 'alignB', 'Alinear abajo'],
    ['cmd', 'distH', 'distH', 'Distribuir en horizontal'], ['cmd', 'distV', 'distV', 'Distribuir en vertical'],
    ['cmd', 'sameSize', 'sameSize', 'Igualar tamaño'], ['cmd', 'fitText', 'fitText', 'Ajustar la caja al texto'],
    ['cmd', 'arrangeGrid', 'arrangeGrid', 'Colocar en fila, columna o rejilla'],
    ['cmd', 'snap', 'snap', 'Ajustar a la rejilla'], ['cmd', 'layout', 'layout', 'Mostrar rejilla de diseño y guías'],
  ]],
];
$('toolbar').innerHTML = TB.map(([g, items]) => `<div class="tb-group" data-group="${g}"><span class="tb-label">${g}</span>${items.map(([t, v, ic, tip]) =>
  `<button class="ib" ${t === 'add' ? `data-add="${v}"` : `data-cmd="${v}"`} title="${tip}" aria-label="${tip}">${icon(ic)}</button>`).join('')}</div>`).join('');
$('btnNewFolder').innerHTML = icon('newFolder', 17);
$('btnNewFig').innerHTML = icon('newFile', 17);
$('btnImport').innerHTML = icon('importFile', 17);
function syncToggles() {
  document.querySelector('[data-cmd="multi"]')?.classList.toggle('on', !!S.multi);
  document.querySelector('[data-cmd="snap"]')?.classList.toggle('on', !!S.snap);
  document.querySelector('[data-cmd="layout"]')?.classList.toggle('on', !!S.showLayout);
  document.body.classList.toggle('multi', !!S.multi);
}
syncToggles();

// ---------------- LLM tab ----------------
$('copyPrompt').addEventListener('click', async () => {
  const text = await buildPrompt({ request: $('llmRequest').value, includeDoc: $('llmIncludeDoc').checked, onlySelection: $('llmOnlySel').checked });
  try {
    await navigator.clipboard.writeText(text);
    toast(`Prompt copiado (${text.length.toLocaleString()} caracteres)${text.length > 10000 ? ' · es largo: si el chat lo corta, usa «Prompt .txt» y adjúntalo' : ''}`, 4000);
  } catch {
    openDialog(`<h2>Copia este prompt</h2><textarea>${text.replace(/</g, '&lt;')}</textarea><div class="actions"><button value="cancel">Cerrar</button></div>`);
  }
});
$('downloadPrompt').addEventListener('click', async () => {
  const text = await buildPrompt({ request: $('llmRequest').value, includeDoc: $('llmIncludeDoc').checked, onlySelection: $('llmOnlySel').checked });
  download(new Blob([text], { type: 'text/plain' }), 'prompt_' + fileBase() + '.txt');
});
$('sendAgent').addEventListener('click', async () => {
  await io.saveNow();
  if (await io.sendSelection($('agentRequest').value)) toast('Petición guardada. En el chat de Claude Code di: «haz lo que pide .selection.json»', 4500);
});
on('select', () => { if (S.mode === 'local') io.sendSelection($('agentRequest').value).catch(() => {}); });

// ---------------- toolbar box icons take the open figure's colours ----------------
function paintToolbar() {
  if (!S.doc) return;
  const theme = resolveTheme(S.doc), tb = $('toolbar');
  for (const v of ['light', 'dark', 'outline', 'accent', 'accentSolid', 'ghost', 'pill', 'badge']) {
    try {
      const nd = { variant: v }, c = nodeColors(theme, styleOf(theme, 'node', nd), nd);
      tb.style.setProperty(`--tb-${v}-f`, c.fill === 'none' ? 'none' : c.fill);
      tb.style.setProperty(`--tb-${v}-s`, c.stroke === 'none' ? (c.fill === 'none' ? 'currentColor' : c.fill) : c.stroke);
      tb.style.setProperty(`--tb-${v}-t`, c.text);
    } catch { /* keep defaults */ }
  }
}
on('doc', paintToolbar);
on('change', paintToolbar);
on('change-external', paintToolbar);

// ---------------- Gist sync ----------------
const L = (es, en) => (LANG === 'en' ? en : es);
const hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function syncLine(st = sync.status) {
  if (!sync.configured()) return L('Sin conectar.', 'Not connected.');
  if (st.state === 'busy') return st.msg || L('Sincronizando…', 'Syncing…');
  if (st.state === 'pending') return L('Cambios guardados aquí; se subirán al cambiar de figura o al salir de la pestaña.', 'Changes saved here; they will be uploaded when you switch figure or leave the tab.');
  if (st.state === 'err') return '⚠ ' + st.msg;
  if (st.state === 'ask') return L('Esperando tu respuesta…', 'Waiting for your answer…');
  const at = sync.lastSync();
  return at ? L(`Sincronizado a las ${hm(at)}`, `Synced at ${hm(at)}`) + (st.figures ? ` · ${st.figures} ${L('figuras', 'figures')} · ${st.images} ${L('imágenes', 'images')}` : '') : L('Conectado.', 'Connected.');
}
function paintSync(st = sync.status) {
  const b = $('syncBtn'), state = sync.configured() ? (st.state === 'idle' ? 'ok' : st.state) : 'off';
  b.className = 'sync-btn ' + state;
  const at = sync.lastSync();
  b.querySelector('.lbl').textContent = {
    off: 'Gist',
    pending: L('Gist · pendiente', 'Gist · pending'),
    busy: L('Gist · guardando…', 'Gist · saving…'),
    ok: at ? L(`Gist · guardado ${hm(at)}`, `Gist · saved ${hm(at)}`) : L('Gist · conectado', 'Gist · connected'),
    err: L('Gist · error', 'Gist · error'),
    ask: L('Gist · responde', 'Gist · answer'),
  }[state] || 'Gist';
  b.title = L('Sincronizar con GitHub Gist', 'Sync with GitHub Gist') + ' · ' + syncLine(st);
  const el = document.getElementById('syncStatus');
  if (el) { el.textContent = syncLine(st); el.className = 'sync-status ' + (st.state === 'err' ? 'err' : st.state === 'ok' ? 'ok' : ''); }
}
on('sync-status', paintSync);
on('sync-ask', ({ here, there }) => {
  const up = confirm(L(
    `El Gist ya tiene ${there} figuras y este ${S.mode === 'local' ? 'ordenador' : 'navegador'} tiene ${here}.\n\nAceptar: juntarlas (se suben también las de aquí).\nCancelar: traer solo las del Gist (las de aquí no se suben, pero no se borran).`,
    `The Gist already has ${there} figures and this ${S.mode === 'local' ? 'computer' : 'browser'} has ${here}.\n\nOK: merge them (the ones here are uploaded too).\nCancel: only bring the Gist's figures (the ones here are not uploaded, nor deleted).`));
  sync.syncNow({ uploadHere: up });
});
on('sync-lost-current', async () => {
  io.forgetCurrent();
  const t = await io.listTree();
  if (t.files[0]) await io.openRef({ type: S.mode === 'local' ? 'local' : 'browser', name: t.files[0].name });
});

function syncDialog() {
  const { token, id } = sync.cfg();
  openDialog(`
    <h2>${L('Sincronizar con GitHub Gist', 'Sync with GitHub Gist')}</h2>
    <p class="note">${L(
      'Guarda todas tus figuras, carpetas e imágenes en un Gist secreto de tu cuenta de GitHub y las mantiene iguales en todos tus ordenadores y navegadores. Se sincroniza al abrir la app, al cambiar de figura y al salir o volver a la pestaña (no mientras editas, para gastar pocas llamadas de GitHub); «Sincronizar ahora» lo fuerza. Cada figura es un archivo .json del Gist, así una IA conectada a GitHub puede editarlas (ver Pedir a la IA → B).',
      'Keeps all your figures, folders and images in a secret Gist in your GitHub account, the same on every computer and browser. It syncs when the app opens, when you switch figure and when you leave or come back to the tab (not while you edit, to use few GitHub calls); “Sync now” forces it. Each figure is a .json file in the Gist, so an AI connected to GitHub can edit them (see Ask the AI → B).')}</p>
    ${sync.configured() ? '' : `<ol class="sync-steps">
      <li>${L('Crea un token en', 'Create a token at')} <a href="https://github.com/settings/tokens/new?scopes=gist&description=Diagram%20Studio" target="_blank" rel="noopener">github.com/settings/tokens/new</a>: ${L('<b>Classic</b>, marca solo <b>gist</b> → Generate token.', '<b>Classic</b>, tick only <b>gist</b> → Generate token.')}</li>
      <li>${L('Pégalo aquí. La primera vez deja el ID vacío: la app crea el Gist.', 'Paste it here. The first time leave the ID empty: the app creates the Gist.')}</li>
      <li>${L('En otro ordenador o navegador pega el mismo token y el ID del Gist.', 'On another computer or browser paste the same token and the Gist ID.')}</li>
    </ol>`}
    <label class="field"><span>Token (ghp_…)</span><input id="syToken" type="password" autocomplete="off" value="${token ? '••••••••' : ''}" ${token ? 'disabled' : ''} placeholder="ghp_…"></label>
    <label class="field"><span>${L('ID del Gist', 'Gist ID')}</span><input id="syId" value="${id}" ${id ? 'readonly' : ''} placeholder="${L('vacío = crear uno nuevo', 'empty = create a new one')}"></label>
    ${id ? `<p class="note small"><a href="${sync.gistUrl()}" target="_blank" rel="noopener">${L('Abrir el Gist en GitHub', 'Open the Gist on GitHub')}</a></p>` : ''}
    <div id="syncStatus" class="sync-status"></div>
    <p class="note small">${L(
      'El token se guarda solo en este navegador y solo se envía a GitHub. Los Gists secretos no salen en tu perfil ni en buscadores, pero cualquiera con el enlace puede verlos.',
      'The token is kept only in this browser and only sent to GitHub. Secret Gists are not listed on your profile or in search engines, but anyone with the link can see them.')}</p>
    <div class="actions">
      ${sync.configured() ? `<button id="syOff">${L('Desconectar', 'Disconnect')}</button><button id="syClean">${L('Limpiar imágenes sin usar', 'Clean up unused images')}</button><span class="spacer"></span><button value="cancel">${L('Cerrar', 'Close')}</button><button class="primary" id="syNow">${L('Sincronizar ahora', 'Sync now')}</button>`
        : `<button value="cancel">${L('Cancelar', 'Cancel')}</button><button class="primary" id="syGo">${L('Conectar', 'Connect')}</button>`}
    </div>`, f => {
    paintSync();
    f.querySelector('#syNow')?.addEventListener('click', ev => { ev.preventDefault(); sync.syncNow(); });
    f.querySelector('#syClean')?.addEventListener('click', ev => { ev.preventDefault(); cleanImagesDialog(); });
    f.querySelector('#syOff')?.addEventListener('click', ev => {
      ev.preventDefault();
      if (!confirm(L('¿Desconectar este navegador del Gist? Tus figuras se quedan aquí y en el Gist; solo se deja de sincronizar.', 'Disconnect this browser from the Gist? Your figures stay here and in the Gist; syncing just stops.'))) return;
      sync.disconnect(); paintSync(); dlg.close();
    });
    f.querySelector('#syGo')?.addEventListener('click', async ev => {
      ev.preventDefault();
      const tok = f.querySelector('#syToken').value.trim(), gid = f.querySelector('#syId').value.trim();
      const st = f.querySelector('#syncStatus');
      if (!tok) { st.textContent = L('Falta el token.', 'The token is missing.'); st.className = 'sync-status err'; return; }
      st.textContent = L('Conectando…', 'Connecting…'); st.className = 'sync-status';
      try {
        await sync.connect(tok, gid);
        dlg.close();
        toast(L('Conectado al Gist · sincronizando…', 'Connected to the Gist · syncing…'), 3000);
        await sync.syncNow();
      } catch (e) { sync.disconnect(); st.textContent = '⚠ ' + e.message; st.className = 'sync-status err'; }
    });
  });
}

// Images kept in the images Gist that no figure uses any more: shown with thumbnails, deleted only when asked.
async function cleanImagesDialog() {
  const mb = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
  openDialog(`<h2>${L('Imágenes sin usar en el Gist', 'Unused images in the Gist')}</h2><p class="note" id="clMsg">${L('Buscando imágenes que ninguna figura usa…', 'Looking for images no figure uses…')}</p><div class="actions"><button value="cancel">${L('Cerrar', 'Close')}</button></div>`);
  let res;
  try { res = await sync.findUnusedImages(); }
  catch (e) { const m = dlgForm.querySelector('#clMsg'); if (m) { m.textContent = '⚠ ' + e.message; m.className = 'err'; } return; }
  if (!dlg.open) return;
  const { orphans, total } = res;
  if (!orphans.length) { dlgForm.querySelector('#clMsg').textContent = L(`Todas las imágenes del Gist (${total}) se usan en alguna figura. No hay nada que limpiar.`, `All the images in the Gist (${total}) are used by some figure. Nothing to clean up.`); return; }
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const safe = d => /^data:image\/[\w+.-]+;base64,[A-Za-z0-9+/=\s]+$/.test(d) ? d : '';
  openDialog(`
    <h2>${L('Imágenes sin usar en el Gist', 'Unused images in the Gist')}</h2>
    <p class="note">${L(
      `Ninguna figura (de este dispositivo ni del Gist) usa estas ${orphans.length} de ${total} imágenes. Las marcadas se borran del Gist de imágenes; las copias de este dispositivo se quedan, y GitHub guarda las versiones anteriores del Gist por si hiciera falta recuperarlas.`,
      `No figure (on this device or in the Gist) uses these ${orphans.length} of ${total} images. The ticked ones are deleted from the images Gist; the copies on this device stay, and GitHub keeps earlier versions of the Gist in case they are needed.`)}</p>
    <label class="check"><input type="checkbox" id="clAll" checked> ${L('Seleccionar todas', 'Select all')}</label>
    <div class="cl-grid">${orphans.map((o, i) => `<label class="cl-item" title="${esc(o.file)}"><input type="checkbox" data-i="${i}" checked>${safe(o.data) ? `<img src="${safe(o.data)}" alt="" loading="lazy">` : `<span class="cl-none">${L('sin vista previa', 'no preview')}</span>`}<small>${mb(o.size)}</small></label>`).join('')}</div>
    <div class="err" id="clErr"></div>
    <div class="actions"><span id="clSum" class="note small"></span><span class="spacer"></span><button value="cancel">${L('Cancelar', 'Cancel')}</button><button class="primary" id="clGo"></button></div>`, f => {
    const boxes = [...f.querySelectorAll('.cl-grid input')], all = f.querySelector('#clAll'), go = f.querySelector('#clGo');
    const picked = () => boxes.filter(b => b.checked).map(b => orphans[b.dataset.i]);
    const paint = () => {
      const p = picked(), bytes = p.reduce((s, o) => s + o.size, 0);
      f.querySelector('#clSum').textContent = L(`${p.length} marcada(s) · ${mb(bytes)}`, `${p.length} ticked · ${mb(bytes)}`);
      go.textContent = L(`Borrar ${p.length}`, `Delete ${p.length}`); go.disabled = !p.length;
      all.checked = p.length === boxes.length; all.indeterminate = p.length > 0 && p.length < boxes.length;
    };
    all.addEventListener('change', () => { boxes.forEach(b => { b.checked = all.checked; }); paint(); });
    boxes.forEach(b => b.addEventListener('change', paint));
    paint();
    go.addEventListener('click', async ev => {
      ev.preventDefault();
      const p = picked();
      if (!p.length || !confirm(L(`¿Borrar ${p.length} imagen(es) sin usar del Gist (${mb(p.reduce((s, o) => s + o.size, 0))})?`, `Delete ${p.length} unused image(s) from the Gist (${mb(p.reduce((s, o) => s + o.size, 0))})?`))) return;
      go.disabled = true; go.textContent = L('Borrando…', 'Deleting…');
      try {
        const r = await sync.deleteImages(p.map(o => o.file));
        dlg.close();
        toast(r.count ? L(`${r.count} imagen(es) borrada(s) del Gist · ${mb(r.bytes)} liberados`, `${r.count} image(s) deleted from the Gist · ${mb(r.bytes)} freed`) : L('Nada borrado: ahora alguna figura las usa', 'Nothing deleted: some figure uses them now'), 4000);
        paintSync();
      } catch (e) { f.querySelector('#clErr').textContent = '⚠ ' + e.message; paint(); }
    });
  });
}

// ---------------- boot ----------------
(async function boot() {
  $('langBtn').textContent = LANG === 'en' ? 'ES' : 'EN';
  $('langBtn').title = LANG === 'en' ? 'Cambiar a español' : 'Switch to English';
  if (innerWidth < 1100) document.body.classList.add('hide-left');
  if (innerWidth < 760) document.body.classList.add('hide-right');
  await io.detectMode();
  const local = S.mode === 'local';
  $('modeBadge').textContent = local ? 'Local · agente conectado' : 'Navegador';
  $('modeBadge').classList.toggle('local', local);
  if (local) $('llmAgent').open = true;
  if (!local) { $('llmAgent').querySelector('summary').textContent += ' (no disponible: abre la app en local)'; }
  $('llmMode').innerHTML = local
    ? 'Modo <b>local</b>: el agente de tu app de código (Claude Code, Copilot, Codex…) edita <code>diagrams/*.json</code> y esta vista se actualiza sola. También puedes copiar el prompt para un chat.'
    : 'Modo <b>navegador</b>: escribe la petición, copia el prompt, pégalo en Copilot/ChatGPT/Claude y pega aquí su respuesta.';
  io.connectEvents();
  await io.untangleExamples();
  io.freeSpace().catch(() => {});
  if (!local) await loadStored();
  paintSync();
  if (!(await io.restoreLast())) {
    // the last figure may have been moved to a folder: look for it by file name, else open the first one
    let last = null; try { last = JSON.parse(localStorage.getItem('ds.current') || 'null'); } catch { /* */ }
    const t = await io.listTree();
    const hit = last && t.files.find(f => f.name.split('/').pop() === String(last.name).split('/').pop()) || t.files[0];
    if (hit) await io.openRef({ type: local ? 'local' : 'browser', name: hit.name });
    else {
    const ex = await io.listExamples();
    if (ex.length) await io.openRef({ type: 'example', name: ex[0].file });
    else await io.createNew(emptyDoc('Nueva figura'), 'Nueva figura');
    }
  }
  renderProps(); renderTheme(); draw();
  setTimeout(zoomFit, 60);
  if (sync.configured()) sync.syncNow();
})();

window.addEventListener('beforeunload', () => { io.saveNow(); });
window.addEventListener('pagehide', () => { io.saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) io.saveNow(); });
// handy for debugging from the console
window.ds = { S, emit };

// ---------------- side panels: drag their inner edge to change the width ----------------
(() => {
  const root = document.documentElement, saved = JSON.parse(localStorage.getItem('ds.panels') || '{}');
  const LIM = { lw: [160, 520], rw: [260, 720] };
  const set = (k, v) => root.style.setProperty('--' + k, Math.round(Math.min(LIM[k][1], Math.max(LIM[k][0], v))) + 'px');
  for (const k of ['lw', 'rw']) if (saved[k]) set(k, saved[k]);
  for (const [sel, k] of [['aside.left', 'lw'], ['aside.right', 'rw']]) {
    const panel = document.querySelector(sel); if (!panel) continue;
    const grip = document.createElement('div');
    grip.className = 'pgrip ' + (k === 'lw' ? 'l' : 'r'); grip.title = LANG === 'en' ? 'Drag to resize · double-click: default width' : 'Arrastra para cambiar el ancho · doble clic: ancho normal';
    panel.parentElement.append(grip);
    grip.addEventListener('pointerdown', ev => {
      ev.preventDefault(); grip.setPointerCapture(ev.pointerId); grip.classList.add('on'); document.body.classList.add('resizing');
      const x0 = ev.clientX, w0 = panel.getBoundingClientRect().width;
      const move = e => set(k, k === 'lw' ? w0 + e.clientX - x0 : w0 - (e.clientX - x0));
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.classList.remove('on'); document.body.classList.remove('resizing');
        saved[k] = panel.getBoundingClientRect().width; localStorage.setItem('ds.panels', JSON.stringify(saved));
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true });
    });
    grip.addEventListener('dblclick', () => { root.style.removeProperty('--' + k); delete saved[k]; localStorage.setItem('ds.panels', JSON.stringify(saved)); });
  }
})();
