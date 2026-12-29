/* flow.js: one journey over all the pages, so that each form opens filled in.
 *
 * The journey is name -> iNFT -> listing -> THOT -> dNFT -> THOT. What is known so far (the name, the role and the
 * answers behind the persona, the token numbers, the first THOT's root) is kept for this browser tab only
 * (sessionStorage) and read from the address when a link carries it. Each page gets its fields filled from it, and each
 * link to a next step is given what that step needs. Nothing is signed or sent from here, and a field the visitor has
 * written in is never changed. A step is marked done only by what a page read from a chain.
 *
 * A page can hold #fl-steps (the bar), #fl-you (the summary) and #fl-next (beside the page's main button). A page with
 * none of them gets the bar and one line under its heading. */
import { templates, roleOf, persona, describe, cards, questions, download } from './templates.js?v=c747b500a3';
const KEY = 'apFlow', q = new URLSearchParams(location.search), page = (location.pathname.split('/').pop() || 'index.html').replace(/^(bankon|spintrade|overlord|deltaverse|dreamodus)\.html$/, 'names.html');   // the ar.io names' own pages are names.html, one each
const F = (() => { try { const j = JSON.parse(sessionStorage.getItem(KEY) || '{}'); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; } })();
let over = false;   // "Start over" was pressed: this page, still open for a moment, writes nothing more
const save = () => { if (over) return; try { sessionStorage.setItem(KEY, JSON.stringify(F)); } catch (e) { /* a private window: the links still carry it */ } };
const $ = (id) => document.getElementById(id);
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
const fullName = (v) => { let n = String(v || '').trim().toLowerCase(); if (n && !n.includes('.')) n += '.mindx.eth'; return /^[a-z0-9-]{1,63}\.mindx\.eth$/.test(n) && !n.startsWith('-') && !n.endsWith('-.mindx.eth') ? n : ''; };
const isId = (v) => /^[1-9][0-9]{0,77}$/.test(String(v || '')), isRoot = (v) => /^0x[0-9a-fA-F]{64}$/.test(String(v || ''));
const front = page === 'index.html', labelOf = (n) => String(n || '').split('.')[0];

/** another name is another agent: what was made for the last one is not carried over. The role stays, as a start. */
function setName(n) { if (!n || n === F.name) return; const was = F.name; F.name = n; if (was) for (const k of ['inft', 'agent', 'root', 'thot1', 'thot2', 'last', 'ver', 'page', 'held', 'brought', 'said']) delete F[k]; }
/** the same for another iNFT under the same name */
function setInft(id) { if (!isId(id) || id === F.inft) return; if (F.inft) for (const k of ['agent', 'root', 'thot1', 'thot2', 'last', 'ver']) delete F[k]; F.inft = id; }

// what the address says wins over what was kept
if (page !== 'names.html') setName(fullName(q.get('name')));   // there ?name= says which ar.io name the page is for
if (page !== 'names.html' && page !== 'thot.html' && page !== 'thot-lookup.html' && fullName(q.get('name'))) setInft(q.get('id'));   // an id counts only beside its name: a look at another agent's token is not a step of this one. On the THOT pages an id is a THOT's
if (isRoot(q.get('parent'))) F.root = q.get('parent');
// text a link carries for the persona is the visitor's own. This script may run before the page's, so it is noted here
if (page === 'mint.html' && (q.get('content') || '').trim() && fullName(q.get('content')) !== F.name) F.text = q.get('content').slice(0, 100000);
save();
/** for the front page's own script: the numbers already made for this name, so nobody types them in again */
window.ApFlow = { seen: () => F, skills: () => { const r = role(); return r && !F.built && !F.brought ? r.capabilities : []; },
  /** an agent that is in the public list already (agent-8004.js): its number and its own words go before the template's */
  bring: (b) => { const n = fullName(b.name); if (n) setName(n); F.agent = String(b.agent); F.brought = F.agent; F.said = String(b.about || '').slice(0, 400); if (b.img) F.img = b.img; const l = $('mx-label'); if (n && l) { l.value = labelOf(n); l.dataset.mine = '1'; } save(); if (l) l.dispatchEvent(new Event('input', { bubbles: true })); run(); },
  known: (name) => (F.name && fullName(name) === F.name ? { inft: F.inft, agent: F.agent, first: F.thot1, last: F.thot2 } : {}) };

let T = null; const role = () => (T ? roleOf(T, F.role) || T.roles[0] : null);
const thotText = () => (F.root ? F.name + ', its state now.' : F.name + ' begins.' + (F.inft ? ' iNFT #' + F.inft + ' on Base.' : ''));
const about = () => { if (F.brought && F.said) return F.said; const r = role(); return r && F.name ? describe(r, F.name, F.a) : F.name ? 'The agent at ' + F.name : ''; };

/* ---------- links ---------- */
const GIVEN = ['uri', 'desc', 'image', 'content', 'from'];   // a name's permanent page hands these over with its name; they go on to the mint unchanged
/** give every link to a next step what that step needs, unless the link already says it */
function carry() {
  for (const a of document.querySelectorAll('a[href]')) {
    const raw = a.getAttribute('href'); if (!/^(mint|thot|dnft|manage|names)\.html(\?|#|$)/.test(raw)) continue;
    const u = new URL(raw, location.href), p = u.searchParams, before = u.search;
    if (raw.startsWith('mint.html') && F.name && !p.get('name')) p.set('name', F.name);
    if (raw.startsWith('mint.html') && front) for (const k of GIVEN) { const v = (q.get(k) || '').trim(); if (v && !p.get(k)) p.set(k, v.slice(0, 20000)); }
    if (raw.startsWith('thot.html') && F.name && !p.get('text') && !p.get('id')) { p.set('text', !F.root && front && (q.get('text') || '').trim() || thotText()); if (F.root && !p.get('parent')) p.set('parent', F.root); }
    if (raw.startsWith('dnft.html') && F.inft && !p.get('id')) p.set('id', F.inft);
    if (raw.startsWith('dnft.html') && F.name && !p.get('name') && p.get('id') === F.inft) p.set('name', F.name);
    if (raw.startsWith('manage.html') && F.name && !p.get('name')) p.set('name', F.name);
    if (raw.startsWith('manage.html') && F.page && !p.get('page')) p.set('page', 'ar://' + F.page);
    if (raw.startsWith('names.html') && F.name && !p.get('label') && !p.get('edit')) p.set('label', labelOf(F.name));   // the same label under overlord: the name's permanent page
    if (u.search !== before) a.setAttribute('href', u.pathname.split('/').pop() + u.search + u.hash);
  }
}

/* ---------- fields ---------- */
document.addEventListener('input', (e) => { if (e.isTrusted && e.target && e.target.dataset) e.target.dataset.mine = '1'; }, true);
/** write into a field that is empty or still holds what was written here before, and tell the page, which works out what follows */
function fill(id, value) {
  const e = $(id); if (!e || e.disabled || !value || e.dataset.mine || e.value === value) return false;
  if (e.value.trim() && e.value !== e.dataset.auto) return false;
  e.dataset.auto = value; e.value = value; if (e.value !== value) e.dataset.auto = e.value;
  // a page may attach its own listeners a moment after it loads, so it is told again while the field still holds what was written
  const now = e.value, say = () => { if (e.value === now) { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } };
  say(); if (!e.dataset.told) { e.dataset.told = '1'; setTimeout(say, 1500); setTimeout(say, 4500); setTimeout(say, 12000); } return true;
}
const shown = (id) => { const e = $(id); return !!e && !e.hidden; };

/* ---------- the persona, on the mint page; the role, on both ---------- */
const mintName = () => (($('mt-label') || {}).value || '').trim() || F.name || '';
/** the file goes into the page's own field, until the visitor edits it there */
function write() {
  const f = $('mt-content'), r = role(); if (!f || !r || shown('mt-result')) return;
  const own = typeof F.text === 'string', note = $('tp-own'); if (note) note.hidden = !own;
  if (own) { if (!f.value) fill('mt-content', F.text); return; }
  if (f.value && f.value === F.name) f.dataset.auto = f.value;      // an old link handed over the bare name: the file replaces it
  const text = persona(r, mintName(), F.a, T.format);
  if (text) fill('mt-content', text); else if (f.value && f.value === f.dataset.auto) { f.value = f.dataset.auto = ''; f.dispatchEvent(new Event('input', { bubbles: true })); }
  const s = $('tp-size'); if (s) s.textContent = f.value ? 'Ready: ' + f.value.length.toLocaleString('en-US') + ' characters.' : F.name || mintName() ? 'Say what it does, and the file is written.' : 'Give it a name, and the file is written.';
}
function draw() {
  const box = $('tp-cards'); if (!box || !T) return;
  const ask = () => { if ($('tp-ask')) questions($('tp-ask'), role(), F.a, (k, v) => { F.a = { ...(F.a || {}), [k]: v }; save(); run(); }); };
  cards(box, T, role().id, (id) => { F.role = id; delete F.a; save(); ask(); run(); });   // a new role brings its own answers
  ask();
  const f = $('mt-content'); if (!f) return;
  f.addEventListener('input', (e) => { if (e.isTrusted) { F.text = f.value; save(); run(); } });
  if (f.value.trim() && f.value !== F.name && f.value !== f.dataset.auto && typeof F.text !== 'string') { F.text = f.value; save(); }   // handed over by a link
  $('tp-again').addEventListener('click', () => { delete F.text; delete f.dataset.mine; f.dataset.auto = f.value; save(); run(); });
  $('tp-save').addEventListener('click', () => { if (f.value) download(f.value, mintName()); });
  // the text is folded away; when the page finds something wrong with it, it is opened
  const fold = $('tp-text'), row = f.closest('.mt-f'); new MutationObserver(() => { if (row.classList.contains('is-bad') && f.value) fold.open = true; }).observe(row, { attributes: true, attributeFilter: ['class'] });
}

/* ---------- where the visitor is ---------- */
/** the parts switched off on the front page (mint-set.js): they are not led to. A part that hangs on the iNFT goes with it */
const OFF = { name: 'name', inft: 'inft', agent: 'list', thot1: 'thot', dnft: 'dnft', thot2: 'thot' };
const skip = (k) => { let l = []; try { l = JSON.parse(sessionStorage.getItem('apSet') || '[]'); } catch (e) { /* all wanted */ } return l.includes(OFF[k]) || (!F.inft && l.includes('inft') && (k === 'agent' || k === 'dnft')); };
/** the steps in order: what is done, where it is done, and what to call it */
function journey() {
  const n = F.name ? encodeURIComponent(F.name) : '', id = F.inft, home = 'index.html' + (n ? '?name=' + n : '');
  return [
    { key: 'name', word: 'Name', done: !!F.held, value: F.name || '', href: F.held ? 'registrar/profile.html?name=' + n : home + '#mx-form', act: F.name ? 'Mint ' + F.name : 'Choose a name' },
    { key: 'inft', word: 'iNFT', done: !!id, value: id ? '#' + id : '', href: id ? 'dnft.html?id=' + id : 'mint.html', act: 'Mint its iNFT' },
    { key: 'agent', word: 'Listing', done: !!F.agent, value: F.agent ? 'agentId ' + F.agent : '', href: page === 'mint.html' && shown('mt-result') ? '#mt-list' : home + '#mx-s5', act: 'List it, so it can be found' },
    { key: 'thot1', word: 'THOT', done: !!F.root, value: F.root ? 'first memory' : '', href: F.thot1 ? 'thot-lookup.html?id=' + F.thot1 : 'thot.html', act: 'Anchor its first memory' },
    { key: 'dnft', word: 'dNFT', done: !!F.ver, value: F.ver ? 'has a state' : '', href: id ? 'dnft.html?id=' + id : 'dnft.html', act: 'Record its state' },
    { key: 'thot2', word: 'THOT', done: !!F.last, value: F.last ? 'latest memory' : '', href: F.last && F.thot2 ? 'thot-lookup.html?id=' + F.thot2 : 'thot.html', act: 'Anchor its latest memory' },
  ];
}
/** the one thing to do next. The name can be minted last, so away from the front page the agent comes first. */
function nextOf(steps) {
  const name = !skip('name'), open = steps.slice(1).find((s) => !s.done && !skip(s.key));
  if (name && (!F.name || (front && !F.held && !F.inft))) return steps[0];
  return open || (!name && !F.held ? { key: 'end', word: 'Name', href: 'index.html#mx-form', act: 'Add a name, when you want one' } : F.held ? { key: 'save', word: 'Save', href: 'index.html?name=' + encodeURIComponent(F.name) + '#mx-save', act: 'Save it all to the name' } : steps[0]);
}
const HERE = { 'index.html': ['name'], 'mint.html': ['inft'], 'thot.html': ['thot1', 'thot2'], 'dnft.html': ['dnft'] }[page] || [];
const mine = (steps) => steps.find((s) => HERE.includes(s.key) && !s.done) || steps.find((s) => HERE.includes(s.key));   // the step this page is for
const isHere = (s) => HERE.includes(s.key) && !(page === 'mint.html' && shown('mt-result')) && !(page === 'thot.html' && shown('th-result'));
function bar(steps, next) {
  return steps.map((s, i) => {
    const a = make('a', { href: s.href, className: s.done ? 'done' : '' }, make('b', { textContent: s.done ? '\u2713' : String(i + 1) }), make('span', { textContent: s.word }));
    if (s === (mine(steps) || next)) a.setAttribute('aria-current', 'step'); else if (s === next) a.classList.add('next'); a.setAttribute('aria-label', 'Step ' + (i + 1) + ', ' + s.word + (s.done ? ', done' : s === next ? ', next' : '')); return a;
  });
}
const cta = (next, quiet) => make('a', { className: 'cta fl-go' + (quiet ? ' quiet' : ''), href: next.href, textContent: 'Next: ' + next.act + ' \u2192' });
function again() { const b = make('button', { type: 'button', className: 'link', textContent: 'Start over with another name' }); b.addEventListener('click', () => { over = true; sessionStorage.removeItem(KEY); sessionStorage.removeItem('apSet'); sessionStorage.removeItem('apFile'); location.href = 'index.html'; }); return b; }
function tell() {
  const steps = journey(), next = nextOf(steps), here = isHere(next), sig = JSON.stringify([F.name, steps, next, here, steps.map((s) => skip(s.key))]);
  const nav = $('fl-steps'), you = $('fl-you'), by = $('fl-next');
  if (!nav && !you) return legacy(steps, next, here, sig);
  if (nav && nav.dataset.sig !== sig) {
    nav.dataset.sig = sig; nav.replaceChildren(...bar(steps, next)); const c = nav.querySelector('[aria-current]');
    if (c && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = c.offsetLeft - nav.clientWidth / 2 + c.offsetWidth / 2;
  }
  if (you && you.dataset.sig !== sig) {
    you.dataset.sig = sig; const ul = make('ul', { className: 'fl-list' });
    for (const s of steps) { const li = make('li', { className: s.done ? 'done' : s === next ? 'next' : '' }, make('b', { textContent: s.word }), make('span', { textContent: s.value ? (s.key === 'name' && !s.done ? s.value + ', not minted yet' : s.value) : s === next ? 'next' : skip(s.key) ? 'switched off' : 'to do' })); ul.append(li); }
    const more = make('p', { className: 'fl-more' });
    if (F.name && F.inft) more.append(make('a', { href: 'agents.html?label=' + encodeURIComponent(labelOf(F.name)) + '&inft=' + F.inft, textContent: 'Everything about it' }));
    if (F.name && !front) more.append(make('a', { href: 'names.html', textContent: F.page ? 'Its permanent page' : 'Optional: a permanent page' })); if (F.name) more.append(again());
    you.replaceChildren(make('h2', { textContent: F.name || 'Your agent' }), ul, ...(F.name ? [more] : [make('p', { className: 'tool-msg', textContent: 'Choose a name and what it starts from. Every form after this one opens filled in.' })]));
  }
  if (by && by.dataset.sig !== sig) { by.dataset.sig = sig; const own = here || (!F.name && next.key === 'name') || (front && next.key === 'name'); const m = mine(steps); by.replaceChildren(...(own ? [] : [cta(next, !!m && !m.done && isHere(m))])); }
}
/** pages outside the journey: the bar and one line under the heading */
function legacy(steps, next, here, sig) {
  if (!F.name || page === 'agents.html') return; const main = document.querySelector('main .tool, main'); if (!main) return;
  let box = $('flow-note'); if (box && box.dataset.sig === sig) return;
  if (!box) { box = make('div', { id: 'flow-note' }); const head = main.querySelector('.tool-head, h1'); (head ? head : main.firstElementChild).after(box); }
  box.dataset.sig = sig; const nav = make('nav', { className: 'fl-steps' }, ...bar(steps, next)); nav.setAttribute('aria-label', 'The steps for ' + F.name);
  box.replaceChildren(nav, make('p', { className: 'tool-msg' }, make('b', { textContent: F.name }), F.inft ? ', iNFT #' + F.inft + '. ' : '. ', here ? '' : cta(next), ' ', again()));
}
/** on the names page: the published page, offered to the name as its permanent page */
function offer() {
  let p = $('flow-page'); if (!p) { p = make('p', { id: 'flow-page', className: 'tool-msg ok' }); const n = $('flow-note'); if (n) n.after(p); else (document.querySelector('main .tool, main') || document.body).prepend(p); }
  p.replaceChildren('This page can be the permanent page of ' + F.name + ': ', make('a', { className: 'cta', href: 'manage.html?name=' + encodeURIComponent(F.name) + '&page=' + encodeURIComponent('ar://' + F.page), textContent: 'Point ' + F.name + ' at it \u2192' }));
}
/** thot.html?root=0x… : a hash to anchor as it stands, such as an agent's manifest, with no text to hash */
function rootIn() { const r = q.get('root') || '', f = $('th-root'); if (page === 'thot.html' && f && /^0x[0-9a-f]{64}$/i.test(r) && !f.value && !($('th-text') && $('th-text').value)) { f.value = r.toLowerCase(); f.dispatchEvent(new Event('input', { bubbles: true })); } }
const val0 = (id) => (($(id) || {}).value || '').trim();
function fields() {
  if (front && q.get('issue')) { fill('mx-i-label', q.get('issue').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 63)); if (/^0x[0-9a-fA-F]{40}$/.test(q.get('for') || '')) fill('mx-i-owner', q.get('for')); }
  if (page === 'mint.html') {
    { const l = $('mt-label'); if (F.name && l && !l.dataset.mine && l.value && fullName(l.value) === F.name) l.dataset.auto = l.value; }   // a link that carried the short name
    if (F.name) fill('mt-label', F.name.slice(0, 48));
    write(); const r = role(); if (r && mintName() && !q.get('desc')) fill('mt-desc', describe(r, mintName(), F.a));
  }
  if (page === 'mint.html' && F.brought && F.agent === F.brought && val0('mx-inft') === F.inft && !val0('mx-agent')) { $('mx-agent').value = F.agent; $('mx-agent').dispatchEvent(new Event('input', { bubbles: true })); }   // an entry that was brought in is moved, not made a second time
  if (F.name && T) fill('mx-about', about());                                       // what the listing says, on the front page and after a mint
  if (!F.name) return;
  if (front) { const l = $('mx-label'), v = l && l.dataset.mine ? fullName(l.value) : ''; fill('mx-name', labelOf(v || F.name)); if (!F.held) fill('mx-label', labelOf(F.name)); }
  if (page === 'thot.html' && !shown('th-result')) { if (!q.get('root')) fill('th-text', (q.get('text') || '').trim() || thotText()); if (F.root && fill('th-parent', F.root)) { const m = $('th-more'); if (m) m.open = true; } }
  if (page === 'dnft.html' && F.inft && ($('dn-id') || {}).value === F.inft) {   // only for this journey's own token
    fill('dn-text', F.name + ', its state now.'); if (fill('dn-key', 'name')) fill('dn-val', F.name);
    const t = $('dn-text'), u = t && t.value ? 'data:text/plain;charset=utf-8,' + encodeURIComponent(t.value) : '', w = $('dn-uri'); if (u && u.length <= 2048) fill('dn-uri', u); else if (w && w.value && w.value === w.dataset.auto) w.value = w.dataset.auto = '';   // the text itself, so the version can be checked against its hash
  }
  if (page === 'names.html') fill('on-label', labelOf(F.name));
}

/** what a page learns goes back into the journey */
let pending = '', wait;
function named(n) { if (!n || n === F.name) { clearTimeout(wait); pending = ''; return; } if (n === pending) return; pending = n; clearTimeout(wait); wait = setTimeout(() => { pending = ''; setName(n); save(); run(); }, 700); }   // once the typing has stopped
let told = '';
function learn() {
  const val = (id) => (($(id) || {}).value || '').trim().replace(/^#/, ''), done = (id) => { const e = $(id); return !!e && e.classList.contains('done'); };
  if (front) {
    const l = $('mx-label'), n = $('mx-name'); named(fullName(l && l.dataset.mine && !(n && n.dataset.mine) ? l.value : n && n.value));
    if (F.name && n && fullName(n.value) === F.name) {
      if (n.dataset.held === F.name) F.held = 1; else if (n.dataset.held === 'other') delete F.held;
      if (done('mx-s1')) setInft(val('mx-inft')); if (done('mx-s5')) F.agent = val('mx-agent'); if (done('mx-s3')) F.ver = 1;
      if (done('mx-s2')) { F.thot1 = val('mx-thot1'); const r = (($('mx-parent') || {}).textContent || '').trim(); if (isRoot(r)) F.root = r; }
      if (done('mx-s4')) { F.thot2 = val('mx-thot2'); F.last = F.last || F.thot2; }
    }
  }
  if (page === 'mint.html') {
    const l = $('mt-label'); if (l && !F.name && !q.get('id') && l.value.includes('.') && fullName(l.value)) named(fullName(l.value));
    const a = document.querySelector('#mt-next a[href*="dnft.html?id="]'), id = a && new URL(a.href).searchParams.get('id'); if (isId(id) && !q.get('id')) { setInft(id); if (isId(val('mx-agent'))) F.agent = val('mx-agent'); }
  }
  if (page === 'thot.html' && shown('th-result')) {
    const v = val('th-root'), a = document.querySelector('#th-next a[href*="thot-lookup.html?id="]'), id = a ? new URL(a.href).searchParams.get('id') : '';
    if (isRoot(v) && id) { if (!F.root) { F.root = v; F.thot1 = id; } else if (v.toLowerCase() !== F.root.toLowerCase()) { F.last = v; F.thot2 = id; } }
  }
  if (page === 'names.html') {   // a page published to Arweave here becomes the name's permanent page, one press away
    const id = val('on-target'); if (F.name && /^[A-Za-z0-9_-]{43}$/.test(id) && id !== F.page) { F.page = id; offer(); }
  }
  if (page === 'dnft.html') { const s = $('dn-line-state'); if (F.inft && val('dn-id') === F.inft && s && /genesis and \d+ version/.test(s.textContent)) F.ver = 1; }
  save();
}
// the dNFT page opens the token its address names, so the address is given the journey's iNFT
if (page === 'dnft.html' && F.inft && !q.get('id')) { q.set('id', F.inft); location.replace('dnft.html?' + q.toString() + location.hash); }
let t; const run = () => { clearTimeout(t); t = setTimeout(() => { learn(); fields(); rootIn(); tell(); carry(); const now = JSON.stringify(F); if (now !== told) { told = now; window.dispatchEvent(new Event('apflow')); } }, 150); };
window.addEventListener('apset', () => run());
new MutationObserver(run).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'href', 'data-held', 'class'] });
document.addEventListener('input', run, true); run();
if ($('tp-cards') || $('mx-about')) templates().then((all) => { T = all; draw(); run(); }).catch(() => { const b = $('tp-cards'); if (b) b.textContent = 'The templates could not be read. Write or paste what the agent is; reload to try again.'; const f = $('tp-text'); if (f) f.open = true; run(); });
