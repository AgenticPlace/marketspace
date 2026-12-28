// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* permascalp.js: bring a site in, make it small, look at it, and hand it to the minter (names.js) to publish and name.
 * The whole site is read by our importer (mindX, permascalp.py), a picture by ar.io's capture service (scalp-ario.js).
 * Everything after that is done on this device (squeeze.js). Nothing on this page publishes. */
import * as SQ from './squeeze.js'; import * as KEEP from './scalp-files.js'; import { captureScreenshot } from './scalp-ario.js';
const $ = (id) => document.getElementById(id), kb = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(2) + ' MB'), sum = (fs) => fs.reduce((n, f) => n + f.size, 0);
const el = (t, text, a) => { const e = document.createElement(t); if (text != null) e.textContent = text; for (const k in a || {}) e.setAttribute(k, a[k]); return e; };
const say = (id, t, bad) => { $(id).textContent = t; $(id).className = 'tool-msg' + (bad ? ' bad' : ''); }, FREE = 105 * 1024;
const q = new URLSearchParams(location.search), here = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
let cfg = null, service = null, site = null, small = null, shown = null, job = 0, links = [];   // site: as it came; small: stripped; shown: the one on the page

const words = (e) => (e && e.name === 'TimeoutError' ? 'It took too long. Try fewer pages, or try again.' : (e && e.message) || String(e));
async function whole(url) {
  const r = await fetch(service + '/names/arns/scalp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, pages: Number($('ps-pages').value) }), signal: AbortSignal.timeout(75000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.detail && j.detail.reason) || 'The importer answered ' + r.status + '.');
  const files = j.files.map((f) => { const raw = atob(f.b64), b = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: f.type }); return { path: f.path, type: f.type, size: b.size, blob: b, source: f.source }; });
  return { source: j.source, title: j.title, at: j.capturedAt, files, notes: j.notes.concat(j.missed.length ? [j.missed.length + (j.missed.length === 1 ? ' file' : ' files') + ' could not be brought in: ' + j.missed.slice(0, 3).map((m) => m.url + ' (' + m.why + ')').join('; ') + (j.missed.length > 3 ? '; …' : '')] : []) };
}
async function picture(url) {
  const c = await captureScreenshot(cfg.capture, { url }), d = document.implementation.createHTMLDocument(c.title || c.finalUrl), at = c.capturedAt.slice(0, 16).replace('T', ' ') + ' UTC';
  d.documentElement.lang = 'en'; const m = d.createElement('meta'); m.name = 'viewport'; m.content = 'width=device-width'; const cs = d.createElement('meta'); cs.setAttribute('charset', 'utf-8'); d.head.prepend(cs, m);
  const s = d.createElement('style'); s.textContent = 'body{margin:0;font:16px/1.5 system-ui,sans-serif}img{display:block;width:100%;height:auto}p{margin:0;padding:.8rem 1rem}'; d.head.append(s);
  const i = d.createElement('img'); i.src = 'capture.png'; i.alt = 'The page ' + (c.title || c.finalUrl) + ' as it looked on ' + at; const p = d.createElement('p'), a = d.createElement('a'); a.href = c.finalUrl; a.textContent = c.finalUrl; p.append('Captured from ', a, ' on ' + at + '.'); d.body.append(i, p);
  const page = new Blob(['<!DOCTYPE html>' + d.documentElement.outerHTML], { type: 'text/html' });
  return { source: c.finalUrl, title: c.title, at: c.capturedAt, notes: [], files: [{ path: 'index.html', type: 'text/html', size: page.size, blob: page, source: c.finalUrl }, { path: 'capture.png', type: 'image/png', size: c.blob.size, blob: c.blob, source: c.finalUrl }] };
}
/** The record that goes with the files: where they came from, when, and what each one is. */
async function record(files, stripped) {
  const hex = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join(''), rest = files.filter((f) => f.path !== 'permascalp.json');
  const list = await Promise.all(rest.map(async (f) => ({ path: f.path, ...(f.source ? { source: f.source } : {}), sha256: await hex(f.blob) }))), blob = new Blob([JSON.stringify({ permascalp: 1, source: site.source, capturedAt: site.at, stripped, files: list }, null, 1)], { type: 'application/json' });
  return rest.concat({ path: 'permascalp.json', type: 'application/json', size: blob.size, blob });
}
/** Pages with nothing on them until a script runs: an app's empty shell. Without its scripts such a page stays blank. */
async function blank(files) {
  const out = []; for (const f of files) { if (f.type !== 'text/html') continue; const d = new DOMParser().parseFromString(await f.blob.text(), 'text/html'); d.querySelectorAll('script,style,noscript,template').forEach((n) => n.remove()); if (!d.body.textContent.trim() && !d.querySelector('img,svg,picture,video,object,iframe')) out.push(f.path); } return out;
}
async function draw() {
  if (!site) return; const mine = ++job, on = $('ps-strip').checked; $('ps-opts').hidden = !on; $('ps-next').disabled = true;
  let files = site.files, notes = site.notes;
  if (on) {
    say('ps-stripsay', 'Working on this device…');
    try { const r = await SQ.strip(site.files.filter((f) => f.path !== 'permascalp.json'), { scripts: $('ps-scripts').checked, fonts: $('ps-fonts').checked, side: Number($('ps-side').value) }); files = r.files; notes = ($('ps-scripts').checked ? notes : notes.filter((n) => !/^It runs scripts/.test(n))).concat(r.notes); } catch (e) { if (mine === job) { $('ps-strip').checked = false; say('ps-stripsay', 'It could not be stripped (' + words(e) + '). It is shown as it came.', true); } files = site.files; }
  }
  const none = await blank(files), kept = !on || $('ps-scripts').checked; if (none.length) notes = [(none.length === 1 ? none[0] + ' is' : none.length + ' pages are') + ' blank until a script draws the page. ' + (kept ? 'The preview runs no scripts, so it shows nothing. It may work once published, if the script needs nothing from its old address. A picture of the page is the safe choice.' : 'With the scripts taken out it would be published blank. Tick Keep scripts, or bring in a picture of the page.')].concat(notes);
  if (mine !== job) return; const done = $('ps-strip').checked; files = await record(files, done); const doc = await SQ.alone(files); if (mine !== job) return;
  shown = files; const n = sum(files), was = sum(site.files), big = files.filter((f) => f.size > FREE);
  $('ps-size').textContent = done ? kb(was) + ' → ' + kb(n) : kb(n); $('ps-count').textContent = files.length + ' files'; $('ps-free').textContent = big.length ? big.length + ' over the free size of 105 KB' : 'each small enough to publish free'; $('ps-free').className = big.length ? 'tag warn' : 'tag ok';
  if (done) say('ps-stripsay', Math.max(0, Math.round((1 - n / was) * 100)) + '% smaller. Switch it off to see it as it came.'); else if (!/bad/.test($('ps-stripsay').className)) say('ps-stripsay', 'takes out scripts, trackers, fonts and unused styles, and makes the pictures small. Done on this device.');
  $('ps-from').textContent = site.source; { const v = $('ps-view').cloneNode(false); v.srcdoc = doc; $('ps-view').replaceWith(v); }   /* a new frame leaves no step in the history */
  const ul = $('ps-files'); ul.textContent = ''; files.slice().sort((a, b) => b.size - a.size).forEach((f) => { const li = el('li'); li.append(el('span', f.path, { class: 'mono' }), el('span', kb(f.size))); ul.append(li); });
  const nt = $('ps-notes'); nt.textContent = ''; notes.forEach((t) => nt.append(el('li', t))); nt.hidden = !notes.length; nt.className = 'tool-msg' + (none.length ? ' bad' : ''); $('ps-next').disabled = false;
}
$('ps-form').addEventListener('submit', async (e) => {
  e.preventDefault(); if ($('ps-go').disabled) return; let url = $('ps-url').value.trim(); const way = document.querySelector('input[name=ps-way]:checked').value;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^[^/]+:\d+/.test(url) ? url : 'https://' + url); if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) throw 0; } catch (x) { say('ps-msg', 'Type the address of a site, such as example.com.', true); $('ps-url').focus(); return; }
  if (!$('ps-mine').checked) { say('ps-msg', 'Tick the box first: only bring in a site you may publish.', true); $('ps-mine').focus(); return; }
  $('ps-go').disabled = true; say('ps-msg', way === 'site' ? 'Reading ' + url.hostname + ' … up to a minute for a large site.' : 'ar.io is opening ' + url.hostname + ' and taking its picture …');
  try {
    site = way === 'site' ? await whole(url.href) : await picture(url.href); $('ps-stripsay').className = 'opt'; await draw(); $('ps-got').hidden = false; $('ps-favsite').hidden = false;
    $('ps-label').value = new URL(site.source).hostname.replace(/^www\./, '').split('.')[0].replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50); under();
    say('ps-msg', 'Brought in from ' + site.source + '. Nothing is published yet.'); $('ps-got').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  } catch (x) { say('ps-msg', words(x), true); }
  $('ps-go').disabled = false;
});
document.querySelectorAll('input[name=ps-way]').forEach((r) => r.addEventListener('change', () => { $('ps-pages-row').hidden = document.querySelector('input[name=ps-way]:checked').value !== 'site'; }));
['ps-strip', 'ps-scripts', 'ps-fonts', 'ps-side'].forEach((id) => $(id).addEventListener('change', () => { $('ps-stripsay').className = 'opt'; draw(); }));
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
function under() { const l = $('ps-label').value, n = $('ps-under').value; $('ps-next').textContent = 'CONTINUE WITH ' + (LABEL.test(l) ? l : 'name') + '_' + n; }
$('ps-label').addEventListener('input', () => { const v = $('ps-label').value.toLowerCase().replace(/[\s._]+/g, '-'); if (v !== $('ps-label').value) $('ps-label').value = v; under(); }); $('ps-under').addEventListener('change', under);
$('ps-next').addEventListener('click', async () => {
  const l = $('ps-label').value; if (!LABEL.test(l)) { say('ps-nextsay', 'A name is a to z, 0 to 9 and hyphens, with no hyphen first or last.', true); $('ps-label').focus(); return; }
  try { await KEEP.save({ source: site.source, files: shown }); } catch (e) { say('ps-nextsay', 'This browser would not keep the files (' + words(e) + '). A private window often refuses; use a normal one.', true); return; }
  const p = new URLSearchParams({ label: l, scalp: '1' }); if (q.get('desk')) p.set('desk', q.get('desk')); location.href = $('ps-under').value + '.html?' + p;
});

/* ---------- favicon maker ---------- */
let icons = null, favT = 0, favN = 0;
async function fav() {
  const f = $('ps-favfile').files[0], n = ++favN;
  try { const made = await SQ.favicons(f ? { blob: f } : { letter: $('ps-letter').value, ink: $('ps-ink').value, ground: $('ps-ground').value, round: $('ps-round').checked }); if (n !== favN) return; icons = made; } catch (e) { if (n === favN) say('ps-favmsg', 'That picture could not be read: ' + words(e), true); return; }
  say('ps-favmsg', ''); links.forEach((u) => URL.revokeObjectURL(u)); links = []; const box = $('ps-icons'); box.textContent = '';
  icons.files.forEach((i) => { const u = URL.createObjectURL(i.blob), fg = el('figure'), a = el('a', i.name, { href: u, download: i.name }); links.push(u); if (i.name !== 'favicon.ico') { const im = el('img', null, { src: u, alt: '', width: Math.min(96, i.px) }); fg.append(im); } fg.append(a, el('br'), kb(i.blob.size)); box.append(fg); }); $('ps-head').textContent = icons.head;
}
['ps-favfile', 'ps-letter', 'ps-ink', 'ps-ground', 'ps-round'].forEach((id) => $(id).addEventListener('input', () => { if (id === 'ps-letter' || id === 'ps-ground' || id === 'ps-ink') $('ps-favfile').value = ''; clearTimeout(favT); favT = setTimeout(fav, 200); })); fav();
$('ps-favsite').addEventListener('click', async () => {
  if (!site || !icons) return; const add = icons.files.filter((i) => ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png'].includes(i.name)).map((i) => ({ path: i.name, type: i.blob.type, size: i.blob.size, blob: i.blob })), out = [];
  for (const f of site.files) { if (add.some((a) => a.path === f.path)) continue; if (f.type !== 'text/html') { out.push(f); continue; }
    const up = '../'.repeat(f.path.split('/').length - 1), d = new DOMParser().parseFromString(await f.blob.text(), 'text/html'); d.querySelectorAll('link[rel~=icon],link[rel^=apple-touch-icon]').forEach((n) => n.remove());
    d.head.insertAdjacentHTML('beforeend', icons.head.replace(/href="/g, 'href="' + up)); const b = new Blob(['<!DOCTYPE html>' + d.documentElement.outerHTML], { type: 'text/html' }); out.push({ ...f, blob: b, size: b.size }); }
  site = { ...site, files: out.concat(add) }; await draw(); say('ps-favmsg', 'It is on the imported site now.');
});

/* ---------- picture reducer ---------- */
async function reduce() {
  const ul = $('ps-out'); ul.querySelectorAll('a').forEach((a) => URL.revokeObjectURL(a.href)); ul.textContent = '';
  for (const f of [...$('ps-pics').files].slice(0, 30)) {
    const li = el('li', f.name + ': working…'); ul.append(li);
    try { const r = await SQ.jpeg(f, { side: Number($('ps-max').value), budget: Number($('ps-kb').value) * 1024 }), u = URL.createObjectURL(r.blob), name = f.name.replace(/\.[^.]*$/, '') + (/\.jpe?g$/i.test(f.name) ? '-small' : '') + '.jpg';
      li.replaceChildren(el('img', null, { src: u, alt: '' }), el('span', name + ', ' + r.width + ' × ' + r.height + ': ' + kb(f.size) + ' → ' + kb(r.blob.size) + (r.blob.size >= f.size ? '. The original was already small: keep that one.' : '') + (r.clear ? '. Its see-through parts are white now.' : '')), el('a', 'Save', { href: u, download: name, class: 'cta alt' })); } catch (e) { li.textContent = f.name + ': this browser cannot read it.'; }
  }
}
['ps-pics', 'ps-kb', 'ps-max'].forEach((id) => $(id).addEventListener('change', reduce));

(async () => {
  try { cfg = await (await fetch('domains.json', { cache: 'no-cache' })).json(); } catch (e) { return say('ps-msg', 'This page could not read its settings. Reload to try again.', true); }
  cfg.order.forEach((n) => $('ps-under').append(el('option', n, { value: n }))); if (cfg.order.includes(q.get('name'))) $('ps-under').value = q.get('name'); under(); service = here ? '' : cfg.scalp || null;
  if (service === null) { const s = document.querySelector('input[value=site]'); s.disabled = true; document.querySelector('input[value=picture]').click(); $('ps-site-say').textContent = 'Not open yet. A picture works today.'; }
})();
