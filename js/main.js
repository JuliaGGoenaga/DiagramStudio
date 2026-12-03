import { LANG, setLang } from './i18n.js';
import { S, on, emit, undo, redo, toast, change } from './state.js';
import { emptyDoc, extractJson, normalize, clean } from './model.js';
import { draw, setZoom, zoomFit, addElement, deleteSelection, duplicate, connect, arrange } from './editor.js';
import { renderProps, renderTheme } from './inspector.js';
import * as io from './io.js';
import { svgString, svgStringInline, pngBlob, pptxBlob, copyPng, download, fileBase } from './export.js';
import { buildPrompt } from './prompt.js';
import { icon } from './icons.js';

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
          io.loadInto(raw, S.ref, { keepHistory: true });
          emit('change');
        }
        dlg.close();
        toast(warnings.length ? `Aplicado con ${warnings.length} aviso(s)` : 'Diagrama aplicado');
      } catch (e) { err.textContent = e.message; }
    });
  });
}

function exportDialog() {
  const last = JSON.parse(localStorage.getItem('ds.export') || '{}');
  const o = { format: 'svg', bg: 'none', scale: 4, crop: 'content', margin: 16, ...last };
  const radio = (name, val, label) => `<label><input type="radio" name="${name}" value="${val}" ${String(o[name]) === String(val) ? 'checked' : ''}>${label}</label>`;
  openDialog(`
    <h2>Exportar</h2>
    <div class="field"><span>Formato</span><div class="seg">
      ${radio('format', 'svg', 'SVG (vectorial)')}${radio('format', 'png', 'PNG')}${radio('format', 'pptx', 'PowerPoint (editable)')}${radio('format', 'json', 'JSON')}</div></div>
    <div class="field"><span>Fondo</span><div class="seg">${radio('bg', 'none', 'Transparente')}${radio('bg', '#FFFFFF', 'Blanco')}</div></div>
    <div class="field" id="scaleRow"><span>Resolución PNG</span><div class="seg">
      ${[1, 2, 3, 4, 6, 8].map(s => radio('scale', s, `×${s}${s === 4 ? ' (≈384 ppp)' : s === 8 ? ' (≈768 ppp)' : ''}`)).join('')}</div></div>
    <div class="grid2">
      <div class="field"><span>Recorte</span><div class="seg">${radio('crop', 'content', 'Al contenido')}${radio('crop', 'canvas', 'Lienzo completo')}</div></div>
      <label class="field"><span>Margen (px)</span><input type="number" name="margin" value="${o.margin}"></label>
    </div>
    <p class="note small">SVG: texto real, editable en Illustrator/Inkscape/Figma. PowerPoint: cajas, textos y flechas como formas nativas editables (la fuente se sustituye por la indicada en el tema).</p>
    <div class="err" id="expErr"></div>
    <div class="actions"><button value="cancel">Cerrar</button><button id="expCopy">Copiar PNG</button><button class="primary" id="expGo">Descargar</button></div>`, f => {
    const read = () => {
      const fd = new FormData(f);
      const v = { format: fd.get('format'), bg: fd.get('bg'), scale: Number(fd.get('scale')), crop: fd.get('crop'), margin: Number(fd.get('margin') || 0) };
      localStorage.setItem('ds.export', JSON.stringify(v));
      return v;
    };
    const err = f.querySelector('#expErr');
    f.querySelector('#expGo').addEventListener('click', async ev => {
      ev.preventDefault(); err.textContent = '';
      const v = read();
      const opts = { background: v.bg, scale: v.scale, crop: v.crop, margin: v.margin };
      try {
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
      try { await copyPng({ background: v.bg, scale: v.scale, crop: v.crop, margin: v.margin }); toast('PNG copiado: pégalo en Word o PowerPoint'); }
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
      + `<span class="acts"><button class="ib sm" data-act="rename" title="Renombrar">${icon('rename', 14)}</button><button class="ib sm" data-act="delete" title="${isFile ? 'Quitar figura' : 'Borrar carpeta vacía'}">${icon('delete', 14)}</button></span>`;
    d.addEventListener('dragstart', ev => { ev.dataTransfer.setData(DRAG_T, name); ev.dataTransfer.effectAllowed = 'move'; });
    d.addEventListener('click', async ev => {
      const act = ev.target.closest('[data-act]')?.dataset.act;
      if (act === 'rename') return renameItem(name);
      if (act === 'delete') return deleteItem(name);
      if (isFile) { if (name !== cur) { await io.saveNow(); await io.openRef({ type: kind, name }); setTimeout(zoomFit, 30); } }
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
  if (!files.length) out.push(Object.assign(document.createElement('div'), { className: 'empty', textContent: 'Aún no hay figuras: usa “Nueva figura”.' }));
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
  newFolder: async () => {
    const base = S.ref?.name && S.ref.name.includes('/') ? dirName(S.ref.name) : '';
    const v = await promptName('Nueva carpeta', 'Nueva carpeta', 'Usa «/» para crear subcarpetas, p. ej. «Tesis/Capítulo 2».');
    if (v) { try { await io.makeFolder(v.split('/').map(safe).join('/')); } catch (e) { toast(e.message, 4000); } }
  },
  multi: () => { S.multi = !S.multi; syncToggles(); toast(S.multi ? 'Selección múltiple: cada clic añade o quita' : 'Selección normal'); },
  snap: () => { S.snap = !S.snap; syncToggles(); },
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
        rd.onload = () => change(() => { el.src = rd.result; });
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
    ['cmd', 'snap', 'snap', 'Ajustar a la rejilla'],
  ]],
];
$('toolbar').innerHTML = TB.map(([g, items]) => `<div class="tb-group" data-group="${g}"><span class="tb-label">${g}</span>${items.map(([t, v, ic, tip]) =>
  `<button class="ib" ${t === 'add' ? `data-add="${v}"` : `data-cmd="${v}"`} title="${tip}" aria-label="${tip}">${icon(ic)}</button>`).join('')}</div>`).join('');
$('btnNewFolder').innerHTML = icon('newFolder', 17);
$('btnNewFig').innerHTML = icon('newFile', 17);
function syncToggles() {
  document.querySelector('[data-cmd="multi"]')?.classList.toggle('on', !!S.multi);
  document.querySelector('[data-cmd="snap"]')?.classList.toggle('on', !!S.snap);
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
  if (!local) { $('llmAgent').open = false; $('llmChat').open = true; $('llmAgent').querySelector('summary').textContent += ' (no disponible: abre la app en local)'; }
  $('linkBtn').classList.toggle('hidden', !io.canLink());
  $('llmMode').innerHTML = local
    ? 'Modo <b>local</b>: el agente de tu app de código (Claude Code, Copilot, Codex…) edita <code>diagrams/*.json</code> y esta vista se actualiza sola. También puedes copiar el prompt para un chat.'
    : 'Modo <b>navegador</b>: escribe la petición, copia el prompt, pégalo en Copilot/ChatGPT/Claude y pega aquí su respuesta.';
  io.connectEvents();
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
})();

window.addEventListener('beforeunload', () => { io.saveNow(); });
// handy for debugging from the console
window.ds = { S, emit };
