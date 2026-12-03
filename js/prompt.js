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
    if (!empty) parts.push('', '# CURRENT DIAGRAM', '', '```json', compactJson(S.doc), '```');
  }
  parts.push('', 'Answer with the COMPLETE diagram JSON in a single ```json code block and nothing else.');
  return parts.join('\n');
}
