const paths = {
  panel:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 4v16M6 8h1m-1 4h1"/>',
  sheets:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h5"/>',
  folderPlus:'<path d="M3 7V5h7l2 3h9v11H3V7Zm9 4v5m-2.5-2.5h5"/>',
  save:'<path d="M4 3h12l5 5v13H3V3Zm3 0v6h9V3M7 21v-8h10v8"/>',
  pencil:'<path d="m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1Zm10-10 4 4"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v13h2"/>',
  more:'<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></g>',
  factory:'<path d="M3 20V10l6 3V8l6 4V4h4l2 16H3Z"/><path d="M7 16h1m4 0h1m4 0h1"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5m-18 5 9 5 9-5" transform="translate(0 -1)"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
  fit:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.2"/><path d="m4 17 5-5 3 3 4-5 5 6"/>',
  paste:'<path d="M14 4h3a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3"/><rect x="8" y="2" width="7" height="4" rx="1.5"/><path d="M8 13h7m-3.5-3.5v7"/>',
  box:'<path d="m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10m-5-17 9 5"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4 2.2c-1.1.7-1.5 1-1.5 2.6M12 17h.01"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5v6l3.5 2"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  hand:'<path d="M8 13V6a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6c0 4-2 6-6 6h-1c-2 0-4-1-6-4l-3-4c-1-2 1-3 2-2l2 2Z"/>',
  link:'<path d="m10 14 4-4m-5 0 2-2-1-1a3 3 0 0 0-4 0l-3 3a3 3 0 0 0 4 4l2-2m6 2 2-2a3 3 0 0 0 0-4l-1-1" transform="rotate(-5 12 12)"/><path d="m13 7 2-2a3.5 3.5 0 0 1 5 5l-2 2"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',trash:'<path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13m-8 4v5m4-5v5"/>',
  chevron:'<path d="m8 10 4 4 4-4"/>',warning:'<path d="m12 3 10 17H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
  check:'<path d="m4 12 5 5L20 6"/>',folder:'<path d="M3 7V5h7l2 3h9v11H3V7Z"/>'
};
export function icon(name, size = 18) {
  return '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
}
export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function iconButton(name, title, cls = 'icon-btn') {
  const button = el('button', cls);
  button.type = 'button'; button.title = title; button.setAttribute('aria-label', title);
  button.innerHTML = icon(name, 16);
  return button;
}
