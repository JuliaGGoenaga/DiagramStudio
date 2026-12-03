// Text measurement and wrapping (canvas based, so it matches the browser render).
const ctx = document.createElement('canvas').getContext('2d');

export function fontString(f) {
  return `${f.italic ? 'italic ' : ''}${f.weight || 400} ${f.size}px ${f.family}`;
}

export function measure(text, f) {
  ctx.font = fontString(f);
  const w = ctx.measureText(text).width;
  return w + (f.tracking ? f.tracking * f.size * Math.max(0, text.length - 1) : 0);
}

// Returns an array of lines. Explicit "\n" are respected; maxWidth <= 0 means no wrap.
export function wrap(text, f, maxWidth) {
  if (text == null || text === '') return [];
  const src = f.uppercase ? String(text).toUpperCase() : String(text);
  const out = [];
  for (const para of src.split('\n')) {
    if (!maxWidth || maxWidth <= 0) { out.push(para); continue; }
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const t = line + ' ' + words[i];
      if (measure(t, f) <= maxWidth) line = t; else { out.push(line); line = words[i]; }
    }
    out.push(line);
  }
  return out;
}

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
