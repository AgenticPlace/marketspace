/* flow.js: carries the chosen name from page to page, so that each form opens filled in.
 *
 * The journey is name -> iNFT -> THOT -> dNFT. What is known so far (the name, the iNFT's token id, the first THOT's
 * root) is kept for this browser tab only (sessionStorage) and read from the address when a link carries it. Each page
 * gets its empty fields filled from it, and each link to a next step is given what that step needs. Nothing is sent
 * anywhere, and a field the visitor has written in is never changed. */
const KEY = 'apFlow', q = new URLSearchParams(location.search), page = location.pathname.split('/').pop() || 'index.html';
const F = (() => { try { const j = JSON.parse(sessionStorage.getItem(KEY) || '{}'); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; } })();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(F)); } catch (e) { /* a private window: the links still carry it */ } };
const $ = (id) => document.getElementById(id);
const fullName = (v) => { let n = String(v || '').trim().toLowerCase(); if (n && !n.includes('.')) n += '.mindx.eth'; return /^[a-z0-9-]{1,63}\.mindx\.eth$/.test(n) && !n.startsWith('-') ? n : ''; };
const isId = (v) => /^[1-9][0-9]{0,77}$/.test(String(v || '')), isRoot = (v) => /^0x[0-9a-fA-F]{64}$/.test(String(v || ''));

// what the address says wins over what was kept
if (fullName(q.get('name'))) F.name = fullName(q.get('name'));
if (page !== 'thot.html' && page !== 'thot-lookup.html' && isId(q.get('id'))) F.inft = q.get('id');   // on the THOT pages an id is a THOT's
if (isRoot(q.get('parent'))) F.root = q.get('parent');
save();

const thotText = () => (F.root ? F.name + ', its state now.' : F.name + ' begins.' + (F.inft ? ' iNFT #' + F.inft + '.' : ''));
/** give every link to a next step what that step needs, unless the link already says it */
function carry() {
  for (const a of document.querySelectorAll('a[href]')) {
    const raw = a.getAttribute('href'); if (!/^(mint|thot|dnft|manage|names)\.html(\?|#|$)/.test(raw)) continue;
    const u = new URL(raw, location.href), p = u.searchParams, before = u.search;
    if (raw.startsWith('mint.html') && F.name && !p.get('name')) { p.set('name', F.name); if (!p.get('desc')) p.set('desc', 'The agent at ' + F.name); if (!p.get('content')) p.set('content', F.name); }
    if (raw.startsWith('thot.html') && F.name && !p.get('text') && !p.get('id')) { p.set('text', thotText()); if (F.root && !p.get('parent')) p.set('parent', F.root); }
    if (raw.startsWith('dnft.html') && F.inft && !p.get('id')) p.set('id', F.inft);
    if (raw.startsWith('dnft.html') && F.name && !p.get('name')) p.set('name', F.name);
    if (raw.startsWith('manage.html') && F.name && !p.get('name')) p.set('name', F.name);
    if (raw.startsWith('manage.html') && F.page && !p.get('page')) p.set('page', 'ar://' + F.page);
    if (raw.startsWith('names.html') && F.name && !p.get('label') && !p.get('edit')) p.set('label', F.name.split('.')[0]);   // the same label under overlord: the name's permanent page
    if (u.search !== before) a.setAttribute('href', u.pathname.split('/').pop() + u.search + u.hash);
  }
}
/** write into a field only when it is empty, and tell the page, which works out what follows from it */
function fill(id, value) {
  const e = $(id); if (!e || e.disabled || e.value.trim() || !value || e.dataset.flowTried) return false;
  e.dataset.flowTried = '1'; e.value = value;
  // a page may attach its own listeners a moment after it loads, so it is told again while the field still holds what was written
  const say = () => { if (e.value === value) { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } };
  say(); setTimeout(say, 1500); setTimeout(say, 4500); return true;
}
/** on the names page: the published page, offered to the name as its permanent page */
function offer() {
  let p = $('flow-page'); if (!p) { p = document.createElement('p'); p.id = 'flow-page'; p.className = 'tool-msg ok'; const n = $('flow-note'); if (n) n.after(p); else (document.querySelector('main .tool, main') || document.body).prepend(p); }
  p.textContent = 'This page can be the permanent page of ' + F.name + ': ';
  const a = document.createElement('a'); a.className = 'cta'; a.href = 'manage.html?name=' + encodeURIComponent(F.name) + '&page=' + encodeURIComponent('ar://' + F.page); a.textContent = 'Point ' + F.name + ' at it \u2192'; p.append(a);
}
let told = false;
/** the journey, in order: what is done, and the one thing to do next. Every step is a link to its tool. */
function journey() {
  const label = F.name.split('.')[0], id = F.inft;
  return [
    ['Name', true, 'manage.html?name=' + encodeURIComponent(F.name), F.name],
    ['iNFT', !!id, id ? 'inft.html?id=' + id : 'mint.html', 'Mint its iNFT'],
    ['Page', !!F.page, 'names.html?label=' + encodeURIComponent(label), 'Make its permanent page'],
    ['THOT', !!F.root, 'thot.html', 'Anchor its first THOT'],
    ['dNFT', !!F.ver, id ? 'dnft.html?id=' + id : 'dnft.html', 'Record a version'],
    ['THOT', !!F.last, 'thot.html', 'Anchor its latest THOT']
  ];
}
function style() {
  if ($('flow-css')) return; const s = document.createElement('style'); s.id = 'flow-css';
  s.textContent = '#flow-note{margin:.6rem 0 1rem}#flow-note .mn-path{display:flex;flex-wrap:wrap;gap:.5rem;margin:.2rem 0 .4rem}#flow-note .mn-path a{display:inline-flex;align-items:center;gap:.45rem;padding:.4rem .8rem;border:2px solid var(--line,#333);border-radius:var(--r-s,8px);background:var(--panel,transparent);color:var(--ink,inherit);text-decoration:none}#flow-note .mn-path a.done{border-color:var(--ok,#0c0)}#flow-note .mn-path a[aria-current]{border-color:var(--acc,#0c0);font-weight:700}#flow-note .mn-path b{display:inline-grid;place-items:center;min-width:1.5rem;height:1.5rem;border-radius:50%;border:1px solid var(--line,#333);font-size:.8rem}';
  document.head.append(s);
}
function tell() {
  if (!F.name) return; const main = document.querySelector('main .tool, main'); if (!main) return;
  const sig = JSON.stringify(F); let box = $('flow-note');
  if (box && box.dataset.sig === sig) return;                     // nothing learned since it was drawn
  if (!box) { box = document.createElement('div'); box.id = 'flow-note'; const head = main.querySelector('.tool-head, h1'); (head ? head : main.firstElementChild).after(box); }
  style(); box.dataset.sig = sig; box.textContent = ''; told = true;
  const steps = journey(), next = steps.find((s) => !s[1]), nav = document.createElement('nav'); nav.className = 'mn-path'; nav.setAttribute('aria-label', 'The steps for ' + F.name);
  steps.forEach(([word, done, href], i) => { const a = document.createElement('a'); a.href = href; if (done) a.className = 'done'; else if (steps[i] === next) a.setAttribute('aria-current', 'step'); a.append(Object.assign(document.createElement('b'), { textContent: done ? '\u2713' : String(i + 1) }), ' ' + word); nav.append(a); });
  const p = document.createElement('p'); p.className = 'tool-msg';
  p.append(Object.assign(document.createElement('b'), { textContent: F.name }), F.inft ? ', iNFT #' + F.inft : '', '. ');
  const here = next && new RegExp('^' + next[2].split(/[?#]/)[0].replace('.', '\\.') + '$').test(page);
  if (!next) p.append('Every step is done. ');
  else if (here) p.append('This step: ' + next[3].toLowerCase() + '. The form is filled in from the name: check it and send. ');
  else { const a = document.createElement('a'); a.className = 'cta'; a.href = next[2]; a.textContent = 'Next: ' + next[3] + ' \u2192'; p.append(a, ' '); }
  const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = 'Start over with another name';
  b.addEventListener('click', () => { sessionStorage.removeItem(KEY); location.href = 'index.html'; }); p.append(b);
  if (F.inft) { const all = document.createElement('a'); all.href = 'agents.html?label=' + encodeURIComponent(F.name.split('.')[0]) + '&inft=' + F.inft; all.textContent = 'Everything about it'; p.append(' \u00b7 ', all); }
  box.append(nav, p);
}
/** thot.html?root=0x… : a hash to anchor as it stands, such as an agent's manifest, with no text to hash */
function rootIn() { const r = q.get('root') || '', f = $('th-root'); if (page === 'thot.html' && f && /^0x[0-9a-f]{64}$/i.test(r) && !f.value && !($('th-text') && $('th-text').value)) { f.value = r.toLowerCase(); f.dispatchEvent(new Event('input', { bubbles: true })); } }
function fields() {
  if ((page === 'index.html' || page === '') && q.get('issue')) { fill('mx-i-label', q.get('issue').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 63)); if (/^0x[0-9a-fA-F]{40}$/.test(q.get('for') || '')) fill('mx-i-owner', q.get('for')); }
  if (!F.name) return; let did = false;
  if (page === 'index.html' || page === '') did = fill('mx-name', F.name.split('.')[0]) || did;
  if (page === 'mint.html') { did = fill('mt-label', F.name.slice(0, 48)) || did; did = fill('mt-desc', 'The agent at ' + F.name) || did; did = fill('mt-content', F.name) || did; }
  if (page === 'thot.html') { if (!q.get('root')) did = fill('th-text', thotText()) || did; if (F.root && fill('th-parent', F.root)) { did = true; const m = $('th-more'); if (m) m.open = true; } }
  if (page === 'dnft.html') { did = fill('dn-text', F.name + ', its state now.') || did; if (fill('dn-key', 'name')) { did = true; fill('dn-val', F.name); } }
  if (page === 'names.html') did = fill('on-label', F.name.split('.')[0]) || did;
  if (page !== 'index.html' && page !== '' && page !== 'agents.html') tell();   // the front page has its own path, and the agents page its own lists
}
/** what a page learns goes back into the journey: the name typed on the first page, the iNFT just minted, the THOT's root */
function learn() {
  if (page === 'index.html' || page === '') { const n = $('mx-name'), i = $('mx-inft'); if (n && fullName(n.value) && fullName(n.value) !== F.name) { F.name = fullName(n.value); delete F.inft; delete F.root; } if (i && isId(i.value.replace(/^#/, ''))) F.inft = i.value.replace(/^#/, ''); }
  if (page === 'mint.html') { const a = document.querySelector('#mt-next a[href*="dnft.html?id="]'); const id = a && new URL(a.href).searchParams.get('id'); if (isId(id)) F.inft = id; const l = $('mt-label'); if (l && !F.name && fullName(l.value) && l.value.includes('.')) F.name = fullName(l.value); }
  if (page === 'thot.html') { const r = $('th-result'), root = $('th-root'), v = root ? root.value.trim() : ''; if (r && !r.hidden && isRoot(v)) { if (!F.root) F.root = v; else if (v !== F.root) F.last = v; } }
  if (page === 'names.html') {   // a page published to Arweave here becomes the name's permanent page, one press away
    const id = (($('on-target') || {}).value || '').trim();
    if (F.name && /^[A-Za-z0-9_-]{43}$/.test(id) && id !== F.page) { F.page = id; offer(); }
  }
  if (page === 'dnft.html') { const i = $('dn-id'); if (i && isId(i.value) && q.get('id') === i.value) { F.inft = i.value; const s = $('dn-line-state'); if (s && /genesis and \d+ version/.test(s.textContent)) F.ver = 1; } }
  save();
}
// the dNFT page opens the token its address names, so the address is given the journey's iNFT
if (page === 'dnft.html' && F.inft && !q.get('id')) { q.set('id', F.inft); location.replace('dnft.html?' + q.toString() + location.hash); }
let t; const run = () => { clearTimeout(t); t = setTimeout(() => { learn(); fields(); rootIn(); carry(); }, 150); };
new MutationObserver(run).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'href'] });
document.addEventListener('input', run, true); run();
