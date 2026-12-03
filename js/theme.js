// Visual system. A diagram only names variants; how a variant looks lives here.
// Values in variants may be a colour token name (e.g. "soft") or a literal colour.

export const DEFAULT_THEME = {
  name: 'thesis',
  font: {
    family: "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif",
    pptx: 'Arial',
    scale: 1,
  },
  colors: {
    ink: '#1A2233',
    muted: '#6A717A',
    faint: '#A3A9B0',
    line: '#7F8790',
    border: '#CDD1D6',
    soft: '#EFF0F2',
    dark: '#16306B',   // thesis navy: headers, tasks, axes
    paper: '#FFFFFF',
    white: '#FFFFFF',
    accent: '#E5782A',
    accentSoft: '#FDEBDD',
    accentInk: '#A9500F',
  },
  // Colour families. Any element can take `"tone": "blue"`: its variant keeps its role
  // (light, outline, accent, solid…) but is drawn in that hue. base = line/solid, soft = fill, ink = text.
  tones: {
    orange: { base: '#E5782A', soft: '#FDEBDD', ink: '#A9500F' },
    navy:   { base: '#16306B', soft: '#E3E8F3', ink: '#16306B' },
    blue:   { base: '#3B7DD8', soft: '#E6EFFB', ink: '#1F4F94' },
    violet: { base: '#8E4FC9', soft: '#F1E8F9', ink: '#5E2E8F' },
    green:  { base: '#4C9A2A', soft: '#E7F2DF', ink: '#2F6418' },
    teal:   { base: '#149C8C', soft: '#DDF1EE', ink: '#0E6A60' },
    sky:    { base: '#2AA7D6', soft: '#DFF2FA', ink: '#0B78A6' },
    periwinkle: { base: '#7A63D6', soft: '#ECE8FA', ink: '#4B33A6' },
    red:    { base: '#D9534F', soft: '#FBE6E5', ink: '#9E2F2C' },
    yellow: { base: '#D9A21B', soft: '#FBF2D5', ink: '#7A5A06' },
    pink:   { base: '#D65A9A', soft: '#FBE6F0', ink: '#9A2F66' },
    grey:   { base: '#7F8790', soft: '#EFF0F2', ink: '#3C434B' },
  },
  // Meanings: use "tone": "variables" (etc.) so the same concept has the same colour in every figure.
  // Each meaning points to a tone above; change the mapping here (or in a doc's theme) to recolour a concept everywhere.
  meanings: {
    structure: 'navy',      // phases, tasks, section headers, axes
    accelerator: 'orange',  // accelerators (A): sampling, complexity reduction, ML speed-ups
    variables: 'blue',      // design variables / parameters
    constraints: 'red',     // constraints
    objectives: 'yellow',   // objectives, KPIs, performance metrics
    simulation: 'teal',     // simulation engines (E), performance analysis
    ml: 'violet',           // ML / surrogate / prediction models
    solution: 'green',      // solution mapping: exploration and optimization, Pareto, MCDM
    data: 'grey',           // data, datasets, sampling sets
    change: 'pink',         // type of change (incremental / non-incremental)
    geometry: 'blue',       // variable type: geometry
    material: 'sky',        // variable type: material properties
    system: 'periwinkle',   // variable type: systems
  },
  size: { title: 14, subtitle: 11, number: 11.5, letter: 20 },
  radius: 8,
  stroke: 1.25,
  edgeWidth: 1.4,
  arrowSize: 7,
  lineHeight: 1.28,
  padding: 14,

  node: {
    light:       { fill: 'soft', stroke: 'none', text: 'ink', sub: 'muted' },
    dark:        { fill: 'dark', stroke: 'none', text: 'white', sub: '#C3C8CF' },
    outline:     { fill: 'paper', stroke: 'ink', sub: 'muted', text: 'ink' },
    accent:      { fill: 'accentSoft', stroke: 'accent', text: 'ink', sub: 'muted' },
    accentSolid: { fill: 'accent', stroke: 'none', text: 'white', sub: '#FFF4E4' },
    ghost:       { fill: 'none', stroke: 'faint', dash: '4 4', text: 'ink', sub: 'muted' },
    pill:        { fill: 'dark', stroke: 'none', text: 'white', sub: '#C3C8CF', shape: 'pill', uppercase: true, tracking: 0.08, fontSize: 11, weight: 700 },
    badge:       { fill: 'accent', stroke: 'none', text: 'white', shape: 'pill', uppercase: true, tracking: 0.06, fontSize: 9.5, weight: 700 },
    text:        { fill: 'none', stroke: 'none', text: 'ink', sub: 'muted' },
    image:       { fill: 'none', stroke: 'none', text: 'ink', sub: 'muted' },
    point:       { fill: 'none', stroke: 'none' },
  },
  group: {
    dashed:  { fill: 'none', stroke: 'faint', dash: '5 4', radius: 12, label: 'muted' },
    soft:    { fill: 'soft', stroke: 'none', radius: 12, label: 'muted' },
    outline: { fill: 'none', stroke: 'border', radius: 12, label: 'muted' },
    accent:  { fill: 'none', stroke: 'accent', dash: '5 4', radius: 12, label: 'accentInk' },
    plain:   { fill: 'none', stroke: 'none', radius: 0, label: 'muted' },
  },
  edge: {
    default:      { color: 'line' },
    dark:         { color: 'ink' },
    dashed:       { color: 'line', dash: '5 4' },
    accent:       { color: 'accent' },
    accentDashed: { color: 'accent', dash: '5 4' },
    muted:        { color: 'border' },
  },
  label: {
    section:  { color: 'muted', fontSize: 10.5, weight: 700, uppercase: true, tracking: 0.16 },
    accent:   { color: 'accent', fontSize: 10.5, weight: 700, uppercase: true, tracking: 0.16 },
    title:    { color: 'ink', fontSize: 26, weight: 700 },
    subtitle: { color: 'muted', fontSize: 13, weight: 400 },
    heading:  { color: 'ink', fontSize: 15, weight: 700 },
    body:     { color: 'ink', fontSize: 12, weight: 400 },
    caption:  { color: 'muted', fontSize: 11, weight: 400 },
    note:     { color: 'muted', fontSize: 11, weight: 400, italic: true },
  },
};

export const VARIANTS = {
  node: Object.keys(DEFAULT_THEME.node),
  group: Object.keys(DEFAULT_THEME.group),
  edge: Object.keys(DEFAULT_THEME.edge),
  label: Object.keys(DEFAULT_THEME.label),
};

export const FONT_CHOICES = [
  "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  "'Helvetica Neue', Helvetica, Arial, sans-serif",
  'Arial, Helvetica, sans-serif',
  "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif",
  "'Source Sans 3', 'Source Sans Pro', Arial, sans-serif",
  "'Roboto', Arial, sans-serif",
  "'Avenir Next', Avenir, 'Helvetica Neue', sans-serif",
  "Futura, 'Trebuchet MS', sans-serif",
  "Georgia, 'Times New Roman', serif",
  "'Times New Roman', Times, serif",
];

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

export function deepMerge(base, over) {
  if (!isObj(over)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) {
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : structuredClone(v);
  }
  return out;
}

let userDefault = null;
try { userDefault = JSON.parse(localStorage.getItem('ds.defaultTheme') || 'null'); } catch { /* ignore */ }

export function baseTheme() { return userDefault ? deepMerge(DEFAULT_THEME, userDefault) : DEFAULT_THEME; }
export function setUserDefaultTheme(t) {
  userDefault = t;
  localStorage.setItem('ds.defaultTheme', JSON.stringify(t));
}
export function resolveTheme(doc) { return deepMerge(baseTheme(), doc.theme || {}); }

export function color(theme, v) {
  if (v == null || v === 'none' || v === '') return 'none';
  if (theme.colors[v]) return theme.colors[v];
  const t0 = toneOf(theme, v);
  if (t0) return t0.base;
  const m = /^(.+?)(Soft|Ink|Base)$/.exec(v);
  const t1 = m && toneOf(theme, m[1]);
  if (t1) return t1[m[2].toLowerCase()];
  return v;
}

// A tone by name, or by meaning ("variables" → blue).
export function toneOf(theme, name) {
  if (!name) return null;
  const tones = theme.tones || {};
  return tones[name] || tones[theme.meanings?.[name]] || null;
}

export function toneNames(theme) { return Object.keys(theme.tones || {}); }

// How a tone recolours each role. Keys are style fields; values pick base | soft | ink | white.
const TONE_MAP = {
  node: {
    light:       { fill: 'soft', badgeFill: 'base', letterColor: 'base', sub: 'ink' },
    outline:     { stroke: 'base', badgeFill: 'base', letterColor: 'base' },
    accent:      { fill: 'soft', stroke: 'base', badgeFill: 'base', letterColor: 'base' },
    accentSolid: { fill: 'base', letterColor: 'white' },
    dark:        { fill: 'ink', badgeText: 'ink' },
    ghost:       { stroke: 'base', text: 'ink', letterColor: 'base' },
    pill:        { fill: 'base' },
    badge:       { fill: 'base' },
    text:        { text: 'ink', sub: 'ink' },
    image:       {},
    point:       {},
  },
  group: {
    dashed:  { stroke: 'base', label: 'ink', pillFill: 'base' },
    soft:    { fill: 'soft', label: 'ink', pillFill: 'base' },
    outline: { stroke: 'base', label: 'ink', pillFill: 'base' },
    accent:  { stroke: 'base', label: 'ink', pillFill: 'base' },
    plain:   { label: 'ink', pillFill: 'base' },
  },
  edge: { '*': { color: 'base', labelColor: 'ink' } },
  label: { '*': { color: 'ink' } },
};

// Resolved style of an element: theme variant (+ tone) + per-element overrides.
export function styleOf(theme, kind, el) {
  const table = theme[kind] || {};
  const v = table[el.variant] || table[Object.keys(table)[0]] || {};
  let toned = {};
  const t = toneOf(theme, el.tone);
  if (t) {
    const map = TONE_MAP[kind]?.[el.variant] || TONE_MAP[kind]?.['*'] || {};
    for (const [k, which] of Object.entries(map)) toned[k] = which === 'white' ? '#FFFFFF' : t[which];
  }
  return { ...v, ...toned, ...(el.style || {}) };
}
