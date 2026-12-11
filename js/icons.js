// Small line icons (24×24, currentColor) for the toolbar and the figure list.
const I = {
  // insert
  // box icons follow the open figure's colours (CSS variables set in main.js from its theme)
  light: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" style="fill:var(--tb-light-f,#E6EBF3);stroke:var(--tb-light-s,#9AA6B8)"/>',
  dark: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" style="fill:var(--tb-dark-f,#16306B);stroke:var(--tb-dark-s,#16306B)"/>',
  outline: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" style="fill:var(--tb-outline-f,none);stroke:var(--tb-outline-s,currentColor)"/>',
  accent: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" style="fill:var(--tb-accent-f,#FDEBDD);stroke:var(--tb-accent-s,#E5782A)"/>',
  accentSolid: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" style="fill:var(--tb-accentSolid-f,#E5782A);stroke:var(--tb-accentSolid-s,#E5782A)"/>',
  ghost: '<rect x="3.5" y="6.5" width="17" height="11" rx="2.5" stroke-dasharray="2.5 2" style="fill:var(--tb-ghost-f,none);stroke:var(--tb-ghost-s,currentColor)"/>',
  pill: '<rect x="2.5" y="8" width="19" height="8" rx="4" style="fill:var(--tb-pill-f,#16306B);stroke:var(--tb-pill-s,#16306B)"/><path d="M7 12h10" style="stroke:var(--tb-pill-t,#fff)"/>',
  badge: '<circle cx="12" cy="12" r="6" style="fill:var(--tb-badge-f,#E5782A);stroke:var(--tb-badge-s,#E5782A)"/><path d="M12 9.5v5" style="stroke:var(--tb-badge-t,#fff)"/>',
  textbox: '<rect x="3.5" y="5.5" width="17" height="13" rx="2" stroke-dasharray="2 2"/><path d="M8.5 9h7M12 9v7"/>',
  image: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17"/>',
  point: '<path d="M4 12h16M12 4v16" stroke="#B5BCC6"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  group: '<rect x="2.5" y="4.5" width="19" height="15" rx="3" stroke-dasharray="3 2"/><rect x="6" y="10" width="5" height="5" rx="1"/><rect x="13" y="10" width="5" height="5" rx="1"/>',
  section: '<rect x="3" y="4" width="11" height="5" rx="2.5" fill="currentColor"/><path d="M3 14h18M3 18h12"/>',
  title: '<path d="M6 5v14M18 5v14M6 12h12"/>',
  text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  // organise
  connect: '<rect x="2.5" y="8.5" width="6" height="7" rx="1.5"/><rect x="15.5" y="8.5" width="6" height="7" rx="1.5"/><path d="M8.5 12h6m-2.5-2.5L14.5 12 12 14.5"/>',
  duplicate: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  delete: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 10.5v6M13.5 10.5v6"/>',
  front: '<rect x="3.5" y="3.5" width="10" height="10" rx="1.5" stroke="#B5BCC6"/><rect x="10.5" y="10.5" width="10" height="10" rx="1.5" fill="#16306B" stroke="#16306B"/>',
  forward: '<rect x="3.5" y="3.5" width="10" height="10" rx="1.5" stroke="#B5BCC6"/><rect x="10.5" y="10.5" width="10" height="10" rx="1.5" fill="#fff"/><path d="M15.5 18v-5m-2 2 2-2 2 2"/>',
  backward: '<rect x="10.5" y="10.5" width="10" height="10" rx="1.5" stroke="#B5BCC6"/><rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="#fff"/><path d="M8.5 6v5m-2-2 2 2 2-2"/>',
  back: '<rect x="10.5" y="10.5" width="10" height="10" rx="1.5" fill="#16306B" stroke="#16306B"/><rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="#fff" stroke="#B5BCC6"/>',
  alignL: '<path d="M4 3v18"/><rect x="6.5" y="6" width="12" height="4" rx="1"/><rect x="6.5" y="14" width="7" height="4" rx="1"/>',
  alignCx: '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  alignR: '<path d="M20 3v18"/><rect x="5.5" y="6" width="12" height="4" rx="1"/><rect x="10.5" y="14" width="7" height="4" rx="1"/>',
  alignT: '<path d="M3 4h18"/><rect x="6" y="6.5" width="4" height="12" rx="1"/><rect x="14" y="6.5" width="4" height="7" rx="1"/>',
  alignCy: '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
  alignB: '<path d="M3 20h18"/><rect x="6" y="5.5" width="4" height="12" rx="1"/><rect x="14" y="10.5" width="4" height="7" rx="1"/>',
  distH: '<path d="M3 4v16M21 4v16"/><rect x="9" y="7" width="6" height="10" rx="1"/>',
  distV: '<path d="M4 3h16M4 21h16"/><rect x="7" y="9" width="10" height="6" rx="1"/>',
  sameSize: '<rect x="3.5" y="7.5" width="7" height="9" rx="1"/><rect x="13.5" y="7.5" width="7" height="9" rx="1"/><path d="M3.5 4h17M3.5 20h17" stroke-dasharray="2 2"/>',
  fitText: '<rect x="3.5" y="6.5" width="17" height="11" rx="2" stroke-dasharray="2.5 2"/><path d="M8 12h8"/>',
  multi: '<path d="M5 3.5l11 6.2-4.6 1.4L9.3 15.5z" fill="#fff"/><path d="M17 14v6M14 17h6"/>',
  layout: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M9.5 4.5v15M14.5 4.5v15" stroke-dasharray="2 1.6"/>',
  arrangeGrid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  snap: '<path d="M4 4v16M10 4v16M16 4v16M4 4h16M4 10h16M4 16h16" stroke="#B5BCC6"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/>',
  // list
  folder: '<path d="M3.5 7.5V17a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9a1.5 1.5 0 0 0-1.5-1.5h-7L10 5.5H5A1.5 1.5 0 0 0 3.5 7v.5z"/>',
  folderOpen: '<path d="M3.5 17V7a1.5 1.5 0 0 1 1.5-1.5h5l2 2h7a1.5 1.5 0 0 1 1.5 1.5v1.5"/><path d="M3.5 17.5l2.3-6.2a1.5 1.5 0 0 1 1.4-1h13.3l-2.6 7.2a1.5 1.5 0 0 1-1.4 1H5a1.5 1.5 0 0 1-1.5-1z"/>',
  newFolder: '<path d="M3.5 7.5V17a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9a1.5 1.5 0 0 0-1.5-1.5h-7L10 5.5H5A1.5 1.5 0 0 0 3.5 7v.5z"/><path d="M12 10.5v5M9.5 13h5"/>',
  newFile: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M12 11v6M9 14h6"/>',
  file: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>',
  rename: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  importFile: '<path d="M12 15V4.5m-4.5 4.5L12 4.5 16.5 9M5 14.5v5h14v-5"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14"/>',
  more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
};

export function icon(name, size = 18) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ''}</svg>`;
}
