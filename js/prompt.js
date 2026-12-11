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
  const keys = Object.keys(d);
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

// Pictures stay out of the prompt: they are heavy, an LLM can't see them anyway, and the user places them by hand.
// When the answer is pasted back, keepImages() puts them back where they were.
const isImg = n => n.variant === 'image';
export function withoutImages(doc) {
  const imgs = new Set(doc.nodes.filter(isImg).map(n => n.id));
  return { ...doc, nodes: doc.nodes.filter(n => !imgs.has(n.id)), edges: doc.edges.filter(e => !imgs.has(e.from) && !imgs.has(e.to)) };
}
/** Put back the images of `cur` (and their arrows) that the pasted diagram `raw` does not have. Changes raw. */
export function keepImages(raw, cur) {
  const nodes = (raw.nodes ||= []), edges = (raw.edges ||= []);
  const ids = new Set(nodes.map(n => n.id));
  let back = 0;
  cur.nodes.forEach((n, i) => {
    if (!isImg(n) || ids.has(n.id)) return;
    nodes.splice(Math.min(i, nodes.length), 0, structuredClone(n)); ids.add(n.id); back++;
  });
  const eids = new Set(edges.map(e => e.id));
  const imgIds = new Set(cur.nodes.filter(isImg).map(n => n.id));
  for (const e of cur.edges) {
    if (eids.has(e.id) || !(imgIds.has(e.from) || imgIds.has(e.to)) || !ids.has(e.from) || !ids.has(e.to)) continue;
    edges.push(structuredClone(e));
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
    if (imgs.length) parts.push('', `The figure also has ${imgs.length} picture(s), left out here on purpose: the user keeps and moves them by hand. Do not add image nodes. Keep these areas free (x, y, w, h): ${imgs.map(n => `[${n.x}, ${n.y}, ${n.w}, ${n.h}]`).join(', ')}.`);
  }
  parts.push('', '# HOW TO ANSWER',
    '- Write the COMPLETE diagram JSON directly in your chat reply, inside ONE ```json code block, so it can be copied and pasted.',
    '- Do NOT create a file, a download link, an attachment, a canvas or a page, and do not run code to produce it.',
    '- No text before or after the block is needed.',
    '- Only if it truly does not fit in one reply: split it into consecutive ```json blocks (part 1, part 2…) that, joined in order, form the JSON.');
  return parts.join('\n');
}
