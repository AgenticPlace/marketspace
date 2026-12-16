<?php http_response_code(404); __halt_compiler(); ?>
/* source.js: the source and the description of every contract the launches deploy (source.json, deploy/publish_source.py).
 * Reads files only: no wallet, no chain. A link such as #Agency.md or #Agency.sol opens that file. */
const get = async (name) => (window.overlordGet ? window.overlordGet(name) : fetch(name, { cache: 'no-store' }));
const DOC = window.overlordGet ? await import(URL.createObjectURL(new Blob([await (await get('doc-view.js')).text()], { type: 'text/javascript' }))) : await import('./doc-view.js');
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const GROUPS = [['suite', 'The agent suite'], ['names', 'The names: yourname.mindx.eth'], ['token', 'PYTHAI'], ['mind', 'MIND'], ['scien', 'SCIEN·TIFIC']];
const base = (p) => p.split('/').pop();
let J;
// a short name when only one file has it, the whole path otherwise
const hash = (p) => '#' + (Object.keys(J.files).filter((x) => base(x) === base(p)).length === 1 ? base(p) : p);
const pathOf = (h) => { const n = decodeURIComponent(h.replace(/^#/, '')); return J.files[n] ? n : Object.keys(J.files).find((p) => base(p) === n); };
const salt = (t) => (window.overlordGet ? '/overlord/?tool=salt#' : 'salt.html#') + t;
function a(text, path) { const x = el('a', text, 'mono'); x.href = hash(path); x.addEventListener('click', (e) => { e.preventDefault(); open(path); }); return x; }

function open(path, quiet) {
  const f = J.files[path]; if (!f) return;
  const c = J.contracts.find((x) => x.sol === path || x.md === path);
  $('src-title').textContent = base(path); $('src-meta').textContent = path + ' · ' + f.lines + ' lines · sha256 ' + f.sha256;
  const l = $('src-links'); l.textContent = '';
  if (c) l.append(c.sol === path ? 'Description: ' : 'Source: ', a(base(c.sol === path ? c.md : c.sol), c.sol === path ? c.md : c.sol));
  const b = $('src-body'); b.textContent = '';
  const find = (href) => { // relative to the open file; a fragment is dropped
    const q = []; for (const s of (path.replace(/[^/]+$/, '') + href.split('#')[0]).split('/')) { if (s === '..') q.pop(); else if (s !== '.') q.push(s); }
    const p = q.join('/'); return J.files[p] && { href: hash(p), open: () => open(p) };
  };
  b.append(/\.md$/.test(path) ? DOC.markdown(f.text, find) : DOC.source(f.text));
  $('src-doc').hidden = false;
  if (!quiet) { history.pushState(null, '', hash(path)); $('src-title').focus({ preventScroll: true }); }
  $('src-doc').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function row(c) {
  const tr = el('tr'), n = el('td'), f = el('td'), w = el('td');
  n.append(el('b', c.name), el('div', c.what, 'muted'));
  f.append(a(base(c.sol), c.sol), el('br'), a(base(c.md), c.md));
  if (c.files.length) { const d = el('details'), u = el('div'); d.append(el('summary', c.files.length + ' more file' + (c.files.length === 1 ? '' : 's'))); c.files.forEach((p) => u.append(a(p, p), el('br'))); d.append(u); f.append(d); }
  w.append(el('div', c.where));
  if (c.address) { const s = el('a', c.target === 'registry' ? 'salt version ' + c.salt : c.salt, 'mono'); s.href = salt(c.target); w.append(el('div', c.address, 'mono'), s); }
  if (c.proven) w.append(' ', el('span', 'matches the launch list', 'tag ok'));
  if (c.note) w.append(el('div', c.note, 'muted'));
  tr.append(n, f, w); return tr;
}
try {
  J = await (await get('source.json')).json();
  for (const [g, title] of GROUPS) {
    const t = el('table', undefined, 'data'), h = el('tr'), w = el('div', undefined, 'table'); ['Contract', 'Source and description', 'Where'].forEach((x) => h.append(el('th', x)));
    t.append(h, ...J.contracts.filter((c) => c.group === g).map(row)); w.append(t); $('src-list').append(el('h3', title), w);
  }
  $('src-state').textContent = J.contracts.length + ' contracts'; $('src-state').className = 'tag ok';
  $('src-note').textContent = '“Matches the launch list” means these exact files were compiled, and the result is the code the launch will send. No contract here has had an outside audit.';
  const at = () => { const p = location.hash && pathOf(location.hash); if (p) open(p, true); else $('src-doc').hidden = true; };
  $('src-back').addEventListener('click', () => { history.pushState(null, '', location.pathname + location.search); $('src-doc').hidden = true; $('src-all').scrollIntoView(); });
  window.addEventListener('popstate', at); if (location.hash) at();
} catch (e) { $('src-state').textContent = 'not loaded'; $('src-state').className = 'tag bad'; $('src-note').textContent = 'The sources could not be loaded: ' + String((e && e.message) || e).slice(0, 200); }
