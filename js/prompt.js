// Builds the copy-paste prompt for any chat LLM (Copilot, ChatGPT, Claude...).
import { S } from './state.js';
import { clean } from './model.js';

let kit = null;
async function loadKit() {
  if (kit) return kit;
  try { kit = await (await fetch('PROMPT.md', { cache: 'no-store' })).text(); } catch { kit = ''; }
  return kit;
}

// Compact but readable: one element per line keeps the prompt short.
export function compactJson(doc) {
  const d = clean(doc);
  const lines = ['{'];
  const keys = Object.keys(d).filter(k => d[k] !== undefined);   // an empty field would print as "undefined" (not JSON)
  keys.forEach((k, i) => {
    const v = d[k];
    const comma = i < keys.length - 1 ? ',' : '';
    if (Array.isArray(v)) {
      if (!v.length) { lines.push(`  "${k}": []${comma}`); return; }
      lines.push(`  "${k}": [`);
      v.forEach((el, j) => lines.push('    ' + JSON.stringify(el) + (j < v.length - 1 ? ',' : '')));
      lines.push(`  ]${comma}`);
    } else lines.push(`  "${k}": ${JSON.stringify(v)}${comma}`);
  });
  lines.push('}');
  return lines.join('\n');
}

// Pictures go to the prompt as placeholders only (id, position, size; no file path): short to send,
// arrows to them still make sense, and the LLM knows which areas to keep free. keepImages() restores them on paste.
const isImg = n => n.variant === 'image';
export function withoutImages(doc) {
  return { ...doc, nodes: doc.nodes.map(n => { if (!isImg(n)) return n; const { src, srcOriginal, ...rest } = n; return rest; }) };
}
/** Give the pictures of the pasted diagram `raw` their files back (the LLM may have moved or resized them). Changes raw. */
export function keepImages(raw, cur) {
  const files = new Map(cur.nodes.filter(isImg).map(n => [n.id, n]));
  let back = 0;
  for (const n of raw.nodes || []) {
    const o = files.get(n.id);
    if (!o) continue;
    n.variant = 'image';
    for (const k of ['src', 'srcOriginal']) if (o[k] != null) n[k] = o[k];
    back++;
  }
  return back;
}

export async function buildPrompt({ request, includeDoc = true, onlySelection = false }) {
  let k = await loadKit();
  const hasContent = S.doc.nodes.length || S.doc.groups.length || S.doc.labels.length;
  // When editing, the current diagram is the best example: drop the generic one to keep the prompt short.
  if (includeDoc && hasContent) k = k.split(/\n## Minimal example/)[0];
  const parts = [k.trim(), '', '---', '', '# TASK', '', (request || '').trim() || '(Describe aquí lo que quieres.)'];
  if (onlySelection && S.sel.size) {
    parts.push('', `Change ONLY these element ids: ${[...S.sel].join(', ')}. Keep every other element exactly as it is (same ids, positions and text).`);
  } else if (S.sel.size) {
    parts.push('', `(Currently selected in the editor: ${[...S.sel].join(', ')}.)`);
  }
  if (includeDoc) {
    const empty = !S.doc.nodes.length && !S.doc.groups.length && !S.doc.labels.length;
    const imgs = S.doc.nodes.filter(isImg);
    if (!empty) parts.push('', '# CURRENT DIAGRAM', '', '```json', compactJson(withoutImages(S.doc)), '```');
    if (imgs.length) parts.push('', `Nodes with variant "image" (${imgs.map(n => n.id).join(', ')}) are pictures the user places by hand; their file is left out here on purpose. Keep their ids. You may move or resize them (keep their proportions) and connect arrows to them. Elements that already sit on top of a picture are there on purpose: keep them (if you move the picture, move them with it). Don't cover pictures with new elements unless asked. Do not add new image nodes.`);
  }
  parts.push('', '# HOW TO ANSWER',
    '- Write the COMPLETE diagram JSON directly in your chat reply, inside ONE ```json code block, so it can be copied and pasted.',
    '- Do NOT create a file, a download link, an attachment, a canvas or a page, and do not run code to produce it.',
    '- No text before or after the block is needed.',
    '- Only if it truly does not fit in one reply: split it into consecutive ```json blocks (part 1, part 2…) that, joined in order, form the JSON.');
  return parts.join('\n');
}
