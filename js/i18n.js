// Interface language (ES / EN). The app is written in Spanish; in English every interface
// text node and tooltip is swapped through the dictionary below as it appears on screen.
// The figure itself (canvas) and the figure names in the list are never translated.
export const LANG = localStorage.getItem('ds.lang') === 'es' ? 'es' : 'en'; // English unless Spanish was chosen
export function setLang(l) { localStorage.setItem('ds.lang', l); location.reload(); }

const D = {
  // header & toolbar
  'Nuevo': 'New', 'Nuevo diagrama': 'New diagram', 'Importar': 'Import', 'Importar archivo .json': 'Import a .json file',
  'Pegar JSON': 'Paste JSON', 'Pegar el JSON que te devuelve el LLM': 'Paste the JSON returned by the AI',
  'Enlazar archivo': 'Link file', 'Enlazar un archivo .json del disco: se recarga si otro programa lo cambia (Chrome/Edge)': 'Link a .json file on disk: it reloads when another program changes it (Chrome/Edge)',
  'Versiones': 'Versions', 'Versiones guardadas': 'Saved versions', 'Deshacer (⌘Z)': 'Undo (⌘Z)', 'Rehacer (⇧⌘Z)': 'Redo (⇧⌘Z)',
  'Exportar': 'Export', 'Incluir el pie de figura debajo': 'Include the figure caption underneath', 'Cómo funciona la app': 'How the app works', 'Título del diagrama': 'Diagram title',
  'Mostrar/ocultar panel izquierdo': 'Show/hide left panel', 'Mostrar/ocultar panel derecho': 'Show/hide right panel',
  'Local · agente conectado': 'Local · agent connected', 'Navegador': 'Browser',
  'Cambios sin guardar…': 'Unsaved changes…', '⚠ No guardado': '⚠ Not saved', '⚠ Servidor desconectado': '⚠ Server disconnected',
  'Insertar': 'Insert', 'Editar': 'Edit', 'Capas': 'Layers', 'Alinear': 'Align',
  'Caja': 'Box', 'Caja oscura': 'Dark box', 'Contorno': 'Outline', 'Acento': 'Accent', 'Acento sólido': 'Solid accent',
  'Caja discontinua': 'Dashed box', 'Pastilla': 'Pill', 'Badge (número)': 'Badge (number)', 'Texto en caja': 'Text in a box',
  'Imagen…': 'Image…', 'Punto de unión de flechas': 'Arrow junction point', 'Grupo (recuadro contenedor)': 'Group (container)',
  'Etiqueta de sección': 'Section label', 'Título': 'Title', 'Texto libre': 'Free text',
  'Selección múltiple: cada clic añade o quita de la selección (igual que mantener Shift)': 'Multiple selection: each click adds or removes (same as holding Shift)',
  'Conectar: selecciona 2 o más cajas en orden': 'Connect: select 2 or more boxes in order', 'Duplicar (⌘D)': 'Duplicate (⌘D)', 'Borrar (⌫)': 'Delete (⌫)',
  'Traer al frente (⇧⌘])': 'Bring to front (⇧⌘])', 'Traer adelante (⌘])': 'Bring forward (⌘])', 'Enviar atrás (⌘[)': 'Send backward (⌘[)', 'Enviar al fondo (⇧⌘[)': 'Send to back (⇧⌘[)',
  'Alinear a la izquierda': 'Align left', 'Centrar en horizontal': 'Centre horizontally', 'Alinear a la derecha': 'Align right',
  'Alinear arriba': 'Align top', 'Centrar en vertical': 'Centre vertically', 'Alinear abajo': 'Align bottom',
  'Distribuir en horizontal': 'Distribute horizontally', 'Distribuir en vertical': 'Distribute vertically',
  'Igualar tamaño': 'Same size', 'Ajustar la caja al texto': 'Fit box to text', 'Ajustar a la rejilla': 'Snap to grid',
  'Arrastra en vacío o dentro de un grupo: selección por área · grupos: clic en su borde o etiqueta · Shift o botón de selección múltiple: añadir a la selección · Doble clic: editar texto · ⌫ borrar · ⌘D duplicar · flechas: mover':
    'Drag on empty space or inside a group: area selection · groups: click their border or label · Shift or multiple-selection button: add to selection · Double click: edit text · ⌫ delete · ⌘D duplicate · arrows: move',
  // left panel
  'Figuras': 'Figures', 'Nueva carpeta': 'New folder', 'Nueva figura': 'New figure', 'Renombrar': 'Rename', 'Duplicar figura': 'Duplicate figure', 'Importar figura (.json)': 'Import figure (.json)', 'Colocar en fila, columna o rejilla': 'Arrange in a row, column or grid', 'Mostrar rejilla de diseño y guías': 'Show design grid and guides',
  'Rejilla de diseño y guías': 'Design grid and guides', 'Solo se ven al editar (no salen al exportar). Las cajas se pegan a sus líneas al moverlas o cambiar su tamaño.': 'Only visible while editing (not exported). Boxes stick to their lines when you move or resize them.',
  'plantilla': 'template', 'columnas': 'columns', 'filas': 'rows', 'margen': 'margin', 'separación': 'gap', '+ Guía vertical': '+ Vertical guide', '+ Guía horizontal': '+ Horizontal guide', 'Quitar guías': 'Remove guides',
  'Arrastra una guía para moverla; doble clic o sacarla del lienzo la quita.': 'Drag a guide to move it; double-click it or drag it off the canvas to remove it.', 'Guía quitada': 'Guide removed', 'Personalizada': 'Custom', 'Ninguna': 'None',
  '2 columnas': '2 columns', '3 columnas': '3 columns', '4 columnas': '4 columns', '6 columnas': '6 columns', '12 columnas': '12 columns', '2 filas': '2 rows', '3 filas': '3 rows',
  'Rejilla 2 × 2': 'Grid 2 × 2', 'Rejilla 3 × 2': 'Grid 3 × 2', 'Rejilla 3 × 3': 'Grid 3 × 3', 'Rejilla 4 × 3': 'Grid 4 × 3', 'con codos (ortogonal)': 'with elbows (orthogonal)', 'curva suave': 'smooth curve', 'recta directa': 'straight line',
  'Quitar figura': 'Remove figure', 'Borrar carpeta vacía': 'Delete empty folder',
  'Arrastra una figura a una carpeta para moverla. Doble clic en el nombre para renombrar.': 'Drag a figure onto a folder to move it. Double-click a name to rename it.',
  'Aún no hay figuras: usa “Nueva figura”.': 'No figures yet: use “New figure”.',
  'Aún no hay figuras tuyas: usa “Nueva figura”.': 'No figures of yours yet: use “New figure”.',
  'Ejemplos': 'Examples', 'de base': 'built-in', 'Copiar a mis figuras': 'Copy to my figures', 'Volver al ejemplo original': 'Back to the original example',
  'Copiado a tus figuras': 'Copied to your figures',
  'Vienen con la app. Tus cambios en un ejemplo se quedan en este navegador y no se suben al Gist.': 'They come with the app. Your changes to an example stay in this browser and are not uploaded to the Gist.',
  '¿Volver al ejemplo original? Se pierden tus cambios en este ejemplo.': 'Go back to the original example? Your changes to this example are lost.',
  'Sincronizar con GitHub Gist': 'Sync with GitHub Gist',
  'Recortar…': 'Crop…', 'Quitar márgenes': 'Trim margins', 'Original': 'Original', 'Recortar imagen': 'Crop image', 'Recortar': 'Crop', 'Imagen entera': 'Whole image',
  'Quita los bordes blancos o transparentes alrededor del dibujo': 'Removes the white or transparent edges around the drawing', 'Volver a la imagen sin recortar': 'Back to the uncropped image',
  'Quitar izquierda (px)': 'Cut left (px)', 'Quitar arriba (px)': 'Cut top (px)', 'Quitar derecha (px)': 'Cut right (px)', 'Quitar abajo (px)': 'Cut bottom (px)',
  'Arrastra sobre la imagen para marcar la parte que quieres conservar, o usa': 'Drag over the image to mark the part you want to keep, or use', '. La imagen original no se borra y ⌘Z deshace el recorte.': '. The original image is kept and ⌘Z undoes the crop.',
  'Imagen recortada · ⌘Z para deshacer': 'Image cropped · ⌘Z to undo', 'Márgenes quitados · ⌘Z para deshacer': 'Margins trimmed · ⌘Z to undo', 'La imagen no tiene márgenes que quitar': 'The image has no margins to trim',
  'Imagen original recuperada · ajusta el tamaño de la caja si hace falta': 'Original image restored · resize the box if needed', 'No se pudo leer la imagen': 'Could not read the image',
  'Contenido': 'Content', 'Posición y forma': 'Position and shape', 'Imagen': 'Image', 'General': 'General',
  'Qué': 'What', 'Esta figura': 'This figure', 'Exportar la carpeta entera': 'Export the whole folder', 'La carpeta no tiene figuras': 'The folder has no figures',
  'Usa «/» para crear subcarpetas, p. ej. «Proyecto/Capítulo 2».': 'Use “/” for sub-folders, e.g. “Project/Chapter 2”.',
  'Renombrar figura': 'Rename figure', 'Renombrar carpeta': 'Rename folder', 'Nombre': 'Name', 'Aceptar': 'OK', 'Cancelar': 'Cancel',
  // right panel tabs
  'Propiedades': 'Properties', 'Tema': 'Theme', 'Pedir a la IA': 'Ask the AI',
  // properties
  'Nada seleccionado. Haz clic en un elemento, arrastra para seleccionar varios, o doble clic para editar texto.': 'Nothing selected. Click an element, drag to select several, or double-click to edit text.',
  'Documento': 'Document', 'título': 'title', 'pie de figura (caption)': 'figure caption', 'lienzo ancho': 'canvas width', 'lienzo alto': 'canvas height', 'rejilla': 'grid',
  'Selección mixta: usa Organizar (alinear, distribuir) o selecciona elementos del mismo tipo para editar sus propiedades.': 'Mixed selection: use Align (align, distribute) or select elements of the same type to edit their properties.',
  'Orden de capas (⌘] adelante · ⌘[ atrás · ⇧⌘] al frente · ⇧⌘[ al fondo). Los grupos van siempre detrás de las cajas y los textos libres siempre delante.':
    'Layer order (⌘] forward · ⌘[ backward · ⇧⌘] to front · ⇧⌘[ to back). Groups always sit behind boxes and free texts always in front.',
  'Al frente': 'To front', 'Adelante': 'Forward', 'Atrás': 'Backward', 'Al fondo': 'To back',
  'Al frente (⇧⌘])': 'To front (⇧⌘])', 'Adelante (⌘])': 'Forward (⌘])', 'Atrás (⌘[)': 'Backward (⌘[)', 'Al fondo (⇧⌘[)': 'To back (⇧⌘[)',
  'variante': 'variant', '— variante —': '— variant —', 'color por significado': 'colour by meaning', 'o tono libre': 'or any tone', 'sin color (tema)': 'no colour (theme)',
  'subtítulo': 'subtitle', 'número / letra': 'number / letter', 'estilo nº': 'number style', 'alineación': 'alignment', 'alineación título': 'title alignment',
  'forma': 'shape', 'ancho': 'width', 'alto': 'height', 'ancho (todos)': 'width (all)', 'alto (todos)': 'height (all)', 'ancho (ajuste)': 'width (wrap)', 'rotación (°)': 'rotation (°)',
  'tamaño': 'size', 'peso': 'weight', 'cursiva': 'italic', 'mayúsculas': 'uppercase', 'MAYÚSCULAS': 'UPPERCASE', 'interlineado': 'line height',
  'color': 'colour', 'color del texto': 'text colour', 'color del título': 'title colour', 'color subtítulo': 'subtitle colour', 'tamaño subtítulo': 'subtitle size',
  'estilo del título': 'title style', 'relleno': 'fill', 'borde': 'border', 'grosor': 'width', 'grosor borde': 'border width', 'radio': 'radius', 'trazo': 'dash',
  'continua': 'solid', 'discontinua': 'dashed', 'punteada': 'dotted', 'trazo largo': 'long dash',
  'círculo': 'circle', 'rectángulo': 'rectangle', 'pastilla': 'pill', 'letra': 'letter', 'oculto': 'hidden', 'ninguno': 'none', 'ninguna': 'none', '(ninguno)': '(none)',
  'izquierda': 'left', 'derecha': 'right', 'arriba': 'top', 'abajo': 'bottom', 'centro': 'centre', 'ambas': 'both', 'dentro': 'inside', 'encima': 'above', 'pestaña': 'tab',
  'al inicio': 'at start', 'al final': 'at end', 'grupo': 'group', 'etiqueta': 'label', 'texto': 'text', 'tema': 'theme', 'propio…': 'custom…', 'Otra…': 'Other…',
  'Estilo propio': 'Custom style', 'Estilo propio (sobre la variante)': 'Custom style (over the variant)', 'Quitar estilo propio': 'Remove custom style',
  'Elegir imagen…': 'Choose image…', 'o URL / ruta': 'or URL / path', '(imagen incrustada)': '(embedded image)',
  'Ajustar al texto': 'Fit to text', 'Ajustar al contenido': 'Fit to content', 'Seleccionar contenido': 'Select contents',
  'El grupo no tiene elementos (asigna "grupo" en cada caja)': 'The group has no elements (set “group” on each box)',
  'desde': 'from', 'hasta': 'to', 'lado salida': 'start side', 'lado llegada': 'end side', 'desfase salida': 'start offset', 'desfase llegada': 'end offset',
  'codo (mid)': 'elbow (mid)', 'Codo automático': 'Automatic elbow', 'Invertir sentido': 'Reverse direction', 'punta': 'arrowhead',
  'etiqueta sobre la línea': 'label on the line', 'posición etiqueta (0–1)': 'label position (0–1)', 'tamaño etiqueta': 'label size', 'peso etiqueta': 'label weight', 'color etiqueta': 'label colour',
  'Regular': 'Regular', 'Medium': 'Medium', 'Semibold': 'Semibold', 'Bold': 'Bold', 'Extra bold': 'Extra bold',
  // theme
  'El tema define el aspecto de la figura abierta: si cambias algo aquí, cambian a la vez todas sus cajas, textos y flechas (las demás figuras no cambian). Para cambiar un solo elemento, usa Propiedades.':
    'The theme sets the look of the open figure: whatever you change here changes all its boxes, texts and arrows at once (other figures do not change). To change a single element, use Properties.',
  'Texto': 'Text', 'Cajas': 'Boxes', 'Flechas': 'Arrows', 'Fuente': 'Font', 'en la app, SVG y PNG': 'in the app, SVG and PNG',
  'Fuente en PowerPoint': 'PowerPoint font', 'debe estar instalada': 'must be installed', 'Tamaño general': 'Overall size', 'multiplica todos los textos': 'scales every text',
  'Título de caja': 'Box title', 'Subtítulo de caja': 'Box subtitle', 'Interlineado': 'Line height', 'separación entre líneas': 'space between lines',
  'Radio de esquinas': 'Corner radius', '0 = esquinas rectas': '0 = square corners', 'Margen interior': 'Inner padding', 'del borde al texto': 'from border to text',
  'Grosor de borde': 'Border width', 'Grosor de línea': 'Line width', 'Tamaño de la punta': 'Arrowhead size',
  'Colores por significado': 'Colours by meaning',
  'Cada concepto del proyecto tiene su color (debajo del nombre ves qué conceptos lo usan). Cada color tiene tres versiones: línea (bordes y rellenos sólidos), fondo (rellenos suaves) y texto. Si cambias uno, cambian todos los elementos de esa figura que lo usan.':
    'Each project concept has its colour (under each name you see which concepts use it). Each colour has three versions: line (borders and solid fills), background (soft fills) and text. Change one and every element of this figure that uses it changes.',
  'Color · conceptos': 'Colour · concepts', 'línea': 'line', 'fondo': 'fill', '+ Añadir tono': '+ Add tone',
  'Colores generales': 'General colours', 'Neutros y acento: los usan las cajas sin color de significado.': 'Neutrals and accent: used by boxes without a meaning colour.',
  'Elegir paleta…': 'Choose palette…', 'Proyecto · negro + naranja': 'Project · navy + orange', 'Monocromo': 'Monochrome', 'Azul académico': 'Academic blue', 'Verde': 'Green', 'Violeta': 'Violet',
  'Texto secundario': 'Secondary text', 'Gris claro': 'Light grey', 'Bordes': 'Borders', 'Relleno suave': 'Soft fill', 'Navy': 'Navy', 'Fondo de caja': 'Box background',
  'Blanco': 'White', 'Acento suave': 'Soft accent', 'Texto acento': 'Accent text',
  'textos normales': 'normal texts', 'subtítulos y notas': 'subtitles and notes', 'bordes discontinuos': 'dashed borders', 'color de las flechas': 'arrow colour',
  'contornos finos': 'thin outlines', 'cajas «light»': '“light” boxes', 'cajas «outline»': '“outline” boxes', 'estructura, cajas oscuras, pastillas': 'structure, dark boxes, pills',
  'texto sobre oscuro': 'text on dark', 'naranja: elemento focal': 'orange: focal element', 'fondo de caja acento': 'accent box fill', 'texto sobre acento': 'text on accent',
  'Restablecer': 'Reset', 'Usar para figuras nuevas': 'Use for new figures',
  'Estructura / tareas': 'Structure / tasks', 'Aceleradores': 'Accelerators', 'Variables': 'Variables', 'Restricciones': 'Constraints', 'Objetivos / KPIs': 'Objectives / KPIs',
  'Motores de simulación': 'Simulation engines', 'ML / modelos': 'ML / models', 'Solución (exploración, Pareto)': 'Solution (exploration, Pareto)', 'Datos': 'Data',
  'Tipo de cambio': 'Type of change', 'Var. geometría': 'Geometry var.', 'Var. material': 'Material var.', 'Var. sistemas': 'System var.',
  'Tema guardado como predeterminado para figuras nuevas': 'Theme saved as the default for new figures',
  // dialogs
  'Pegar JSON del LLM': 'Paste JSON from the AI', 'Pega la respuesta completa (puede incluir texto y el bloque': 'Paste the whole reply (it may include text and the',
  '). Se aplica como una versión nueva: ⌘Z la deshace.': ' block). It is applied as a new version: ⌘Z undoes it.',
  'Abrir como figura nueva (no sustituir la actual)': 'Open as a new figure (do not replace the current one)', 'Aplicar': 'Apply',
  'Formato': 'Format', 'Fondo': 'Background', 'Documento ': 'Document', 'SVG (vectorial)': 'SVG (vector)', 'PowerPoint (editable)': 'PowerPoint (editable)', 'Transparente': 'Transparent',
  'Resolución PNG': 'PNG resolution', 'Recorte': 'Crop', 'Al contenido': 'To content', 'Lienzo completo': 'Whole canvas', 'Margen (px)': 'Margin (px)',
  '×4 (≈384 ppp)': '×4 (≈384 dpi)', '×8 (≈768 ppp)': '×8 (≈768 dpi)',
  'SVG: texto real, editable en Illustrator/Inkscape/Figma. PowerPoint: cajas, textos y flechas como formas nativas editables (la fuente se sustituye por la indicada en el tema).':
    'SVG: real text, editable in Illustrator/Inkscape/Figma. PowerPoint: boxes, texts and arrows as native editable shapes (the font is replaced by the one set in the theme).',
  'Cerrar': 'Close', 'Copiar PNG': 'Copy PNG', 'Descargar': 'Download', 'Crear': 'Create', 'Empezar desde': 'Start from', 'En blanco': 'Blank',
  'Para que lo cree un LLM: crea uno en blanco, ve a la pestaña': 'To have an AI create it: create a blank one, go to the tab',
  ', describe la figura y usa “Copiar prompt”.': ', describe the figure and use “Copy prompt”.', 'LLM': 'Ask the AI',
  'Se guardan en este navegador (automáticamente cada ~2 min, al pegar JSON y cuando el agente cambia el archivo). El servidor local guarda además copias en':
    'Kept in this browser (automatically every ~2 min, when pasting JSON and when the agent changes the file). The local server also keeps copies in',
  'Aún no hay versiones.': 'No versions yet.', 'Entendido': 'Got it',
  // toasts and messages
  'Diagrama aplicado': 'Diagram applied', 'Exportado': 'Exported', 'Versión restaurada · ⌘Z para volver': 'Version restored · ⌘Z to go back',
  'PNG copiado: pégalo en Word o PowerPoint': 'PNG copied: paste it into Word or PowerPoint',
  'Selección múltiple: cada clic añade o quita': 'Multiple selection: each click adds or removes', 'Selección normal': 'Normal selection',
  'Petición guardada. En el chat de Claude Code di: «haz lo que pide .selection.json»': 'Request saved. In the Claude Code chat say: “do what .selection.json asks”',
  'Selecciona 2 o más cajas (en orden) para conectarlas': 'Select 2 or more boxes (in order) to connect them', 'Selecciona al menos 2 elementos': 'Select at least 2 elements',
  'Diagrama actualizado por el agente · ⌘Z para deshacer': 'Diagram updated by the agent · ⌘Z to undo', 'Archivo actualizado desde fuera · ⌘Z para deshacer': 'File updated from outside · ⌘Z to undo',
  'El navegador no tiene más espacio: descarga el JSON o usa imágenes más ligeras': 'The browser is out of space: download the JSON or use lighter images',
  'la carpeta no está vacía': 'the folder is not empty', 'No encuentro ningún objeto JSON en el texto pegado.': 'No JSON object found in the pasted text.',
  'El diagrama debe ser un objeto JSON.': 'The diagram must be a JSON object.', 'No hay archivo enlazado': 'No linked file',
  'Nombre del nuevo tono (una palabra, p. ej. "cobre"):': 'Name of the new tone (one word, e.g. "copper"):',
  '¿Volver al tema por defecto en esta figura?': 'Go back to the default theme in this figure?',
  'Prompt .txt': 'Prompt .txt',
};

const P = [
  [/^(\d+) elementos seleccionados$/, '$1 elements selected'],
  [/^(\d+) cajas · (\d+) grupos · (\d+) flechas · (\d+) textos$/, '$1 boxes · $2 groups · $3 arrows · $4 texts'],
  [/^Caja · id$/, 'Box · id'], [/^Grupo · id$/, 'Group · id'], [/^Texto · id$/, 'Text · id'], [/^Flecha · id$/, 'Arrow · id'],
  [/^auto · (\d+) cajas$/, 'auto · $1 boxes'],
  [/^Versiones de “(.*)”$/, 'Versions of “$1”'],
  [/^Guardado (.*)$/, 'Saved $1'],
  [/^Carpeta entera «(.*)» \(\.zip\)$/, 'Whole folder “$1” (.zip)'],
  [/^Exportando (\d+) de (\d+)…$/, 'Exporting $1 of $2…'], [/^Exportadas (\d+) figuras$/, 'Exported $1 figures'],
  [/^Aplicado con (\d+) aviso\(s\)$/, 'Applied with $1 warning(s)'],
  [/^Prompt copiado \((.*) caracteres\) · es largo: si el chat lo corta, usa «Prompt \.txt» y adjúntalo$/, 'Prompt copied ($1 characters) · it is long: if the chat cuts it, use the .txt and attach it'],
  [/^Prompt copiado \((.*) caracteres\)$/, 'Prompt copied ($1 characters)'],
  [/^Movido a la raíz$/, 'Moved to the root'], [/^Movido a (.*)$/, 'Moved to $1'],
  [/^No se pudo copiar: (.*)$/, 'Could not copy: $1'], [/^Error al guardar: (.*)$/s, 'Error while saving: $1'],
  [/^No se pudo abrir (.*)$/, 'Could not open $1'], [/^No encontrado en este navegador: (.*)$/, 'Not found in this browser: $1'],
  [/^El agente dejó un JSON no válido: (.*)$/, 'The agent left invalid JSON: $1'], [/^JSON no válido: (.*)$/, 'Invalid JSON: $1'],
  [/^Avisos: (.*)$/, 'Warnings: $1'], [/^Ya existe (.*)$/, 'Already exists: $1'],
  [/^¿Quitar «(.*)»\? Se mueve a diagrams\/\.trash\/ \(se puede recuperar desde ahí\)\.$/, 'Remove “$1”? It goes to diagrams/.trash/ (you can recover it from there).'],
  [/^¿Borrar «(.*)» de este navegador\? No se puede deshacer\.$/, 'Delete “$1” from this browser? This cannot be undone.'],
  [/^¿Borrar la carpeta «(.*)»\? Solo se puede si está vacía\.$/, 'Delete the folder “$1”? Only possible when it is empty.'],
  [/^(.*) \(no disponible: abre la app en local\)$/, '$1 (not available: open the app locally)'],
];

export function t(s) {
  if (LANG !== 'en' || !s) return s;
  const k = s.replace(/\s+/g, ' ').trim();
  if (!k) return s;
  let out = D[k];
  if (out === undefined) for (const [re, rep] of P) if (re.test(k)) { out = k.replace(re, rep); break; }
  if (out === undefined && k.includes(', ') && k.split(', ').every(x => D[x])) out = k.split(', ').map(x => D[x]).join(', ');
  if (out === undefined) return s;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  return lead + out + trail;
}

const SKIP = '#canvas, #docList, svg, textarea, script, style, code, template';
const ATTRS = ['title', 'placeholder', 'aria-label'];
function translateTree(root) {
  if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP)) { const v = t(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; } return; }
  if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
  for (const el of [root, ...root.querySelectorAll('[title],[placeholder],[aria-label]')]) {
    if (el.closest(SKIP) && !(el.tagName === 'TEXTAREA' && el.hasAttribute('placeholder'))) continue;
    for (const a of ATTRS) if (el.hasAttribute?.(a)) { const v = el.getAttribute(a), n = t(v); if (n !== v) el.setAttribute(a, n); }
  }
  if (root.tagName === 'TEXTAREA' && root.placeholder) root.placeholder = t(root.placeholder);
  root.querySelectorAll('textarea[placeholder]').forEach(e => { e.placeholder = t(e.placeholder); });
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; const list = [];
  while ((n = w.nextNode())) if (!n.parentElement.closest(SKIP)) list.push(n);
  for (const x of list) { const v = t(x.nodeValue); if (v !== x.nodeValue) x.nodeValue = v; }
}

if (LANG === 'en') {
  document.documentElement.lang = 'en';
  for (const id of ['tab-llm', 'helpText']) {
    const en = document.getElementById(id + '-en');
    const el = document.getElementById(id);
    if (en && el) el.innerHTML = en.innerHTML;
  }
  translateTree(document.body);
  new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'characterData') translateTree(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName), n = t(v); if (n !== v) m.target.setAttribute(m.attributeName, n); }
      else m.addedNodes.forEach(translateTree);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const c = window.confirm.bind(window), p = window.prompt.bind(window);
  window.confirm = m => c(t(m));
  window.prompt = (m, d) => p(t(m), d);
}
document.documentElement.dataset.lang = LANG;
document.documentElement.lang = LANG;
