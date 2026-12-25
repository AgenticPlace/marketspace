/* app.js: the page. Reads site.json, draws the seal, runs the login, shows the holdings and opens the rooms.
   Copyright (C) 2026 Professor Codephreak · SPDX-License-Identifier: GPL-3.0-or-later */
import { keccak256, utf8 } from './crypto.js';
import { createLogin } from './login.js';
import { read, rung, show, RUNGS } from './assets.js';
import { slotOf, slotRecord, sameAddress, doors } from './slot.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, attrs) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in attrs || {}) e.setAttribute(k, attrs[k]); return e; };
const short = (a) => a.length > 16 ? a.slice(0, 8) + '…' + a.slice(-6) : a;
const safeLink = (h) => /^https:\/\//i.test(h || '') ? h : '';
const LABEL = { public: 'public', participant: 'participant', recognized: 'recognized', holder: 'holder', owner: 'overlord of this slot' };
const STATE = { held: 'held', none: 'none', unavailable: 'no contract there', unreachable: 'no node answered' };

/* the seal: a guilloche whose every curve comes from the hash of an id. The same id always draws the same seal. */
function seal(id) {
  const h = keccak256(utf8(id)), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-110 -110 220 220');
  const ring = (r, w, c) => { const o = document.createElementNS(NS, 'circle'); o.setAttribute('r', r); o.setAttribute('fill', 'none'); o.setAttribute('stroke', c); o.setAttribute('stroke-width', w); svg.appendChild(o); };
  ring(104, 1.5, 'var(--teal)'); ring(98, .5, 'var(--teal)');
  for (let k = 0; k < 4; k++) {
    const petals = 3 + (h[k] % 11), inner = 2 + (h[k + 4] % 7), R = 86 - k * 17, depth = .12 + (h[k + 8] % 40) / 200, turn = h[k + 12] / 255 * Math.PI, pts = [];
    for (let i = 0; i <= 720; i++) { const t = i / 720 * Math.PI * 2, r = R * (1 + depth * Math.sin(petals * t + turn) * Math.cos(inner * t)); pts.push((r * Math.cos(t)).toFixed(1) + ',' + (r * Math.sin(t)).toFixed(1)); }
    const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', pts.join(' ')); p.setAttribute('fill', 'none'); p.setAttribute('stroke', k % 2 ? 'var(--stamp)' : 'var(--teal)'); p.setAttribute('stroke-width', k === 3 ? 1.3 : .7); p.setAttribute('opacity', (.5 + k * .15).toFixed(2)); svg.appendChild(p);
  }
  const box = $('seal'); box.replaceChildren(svg);
}

const config = await fetch('site.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
if (!config) { $('say').textContent = 'site.json could not be read, so this page has no settings.'; $('say').className = 'say bad'; throw new Error('no site.json'); }
const login = createLogin({ statement: (config.login || {}).statement, base: safeLink((config.login || {}).server) });
const slot = slotOf(location.hostname, config.slot || {}), door = doors(slot, config.slot || {});
let session = login.session(), connected = null, rows = null, record = { state: slot ? 'reading' : 'none' }, busy = false;

document.title = config.name || 'Recognized';
$('name').textContent = config.name || 'Recognized'; $('line').textContent = config.line || ''; $('about').textContent = config.about || '';
$('where').textContent = slot ? slot.name + ' · ' + slot.gateway : location.hostname;
for (const l of config.links || []) { const h = safeLink(l.href); if (h) { const li = el('li'); li.appendChild(el('a', l.label || h, { href: h, rel: 'noopener' })); $('links').appendChild(li); } }
$('made').textContent = 'Template "recognized", after login333. Zero dependencies; it loads nothing but its own files and reads public nodes.';

function say(text, bad) { $('say').textContent = text || ''; $('say').className = 'say' + (bad ? ' bad' : ''); }
function now() {
  const address = session ? session.address : connected ? connected.address : '';
  const slotOwner = !!session && record.state === 'found' && sameAddress(session.address, record.owner);
  return { address, signed: !!session, slotOwner, ...rung(config, { address, signed: !!session, rows, slotOwner }) };
}
function draw() {
  const me = now();
  seal(session ? session.sub : (slot ? slot.name : config.name || location.hostname));
  $('seal').setAttribute('aria-label', session ? 'The seal of ' + session.address + ': drawn from the address, the same every time' : "A seal drawn from this page's name");
  const st = $('stamp'); if (st.textContent !== LABEL[me.rung]) { st.textContent = LABEL[me.rung]; st.classList.add('hit'); setTimeout(() => st.classList.remove('hit'), 340); }
  $('addr').textContent = me.address ? me.address + (session ? ' · ' + (session.wallet || '') : ' · connected, not signed in') : 'No wallet connected.';
  $('why').textContent = me.rung === 'public' ? 'Anyone may read this page. Sign in with a wallet to be recognized: it costs nothing and moves nothing.' : me.why
    + (session && session.mode === 'unchecked' ? ' This browser cannot check that kind of signature itself, so it is taken on the wallet\'s word.' : '')
    + (session && session.mode === 'erc1271' ? ' Checked by asking the contract wallet itself (ERC-1271).' : '');
  $('ladder').replaceChildren(...RUNGS.map((r, i) => el('li', LABEL[r], { class: i === me.rank ? 'now' : i < me.rank ? 'on' : '', ...(i === me.rank ? { 'aria-current': 'step' } : {}) })));
  $('in').hidden = !!session; $('out').hidden = !session && !connected; $('in').disabled = busy;
  const edit = $('edit'); edit.hidden = me.rung !== 'owner'; if (!edit.hidden) { edit.href = door.edit; edit.textContent = slot ? 'Edit this slot' : 'Edit your names'; }
  // rooms: every room is listed; the ones above your rung say so
  $('rooms').replaceChildren(...(config.rooms || []).map((room) => {
    const need = Math.max(0, RUNGS.indexOf(room.rung)), open = me.rank >= need, d = el('div', null, { class: 'room' + (open ? '' : ' shut') });
    d.appendChild(el('h4', room.title || LABEL[room.rung])); d.appendChild(el('p', open ? room.text || '' : 'It opens at "' + LABEL[RUNGS[need]] + '".')); return d;
  }));
  // the slot
  const s = $('slot'), p = (t) => el('p', t); s.replaceChildren();
  if (!slot) { s.appendChild(p('This page is not being read under a name of overlord, so it has no slot here. The wallets listed as owners in site.json are its owners.')); const a = el('p'); a.appendChild(el('a', me.rung === 'owner' ? 'Open the minter: your names are listed there once you connect, each with its editor' : 'Mint a slot of your own under overlord', { href: door.mint, rel: 'noopener' })); s.appendChild(a); }
  else {
    $('slot-at').textContent = slot.name;
    if (record.state === 'reading') s.appendChild(p('Reading who ' + slot.name + ' belongs to…'));
    else if (record.state === 'unreachable') s.appendChild(p('The list of records did not answer, so the owner of ' + slot.name + ' is not known right now. Nobody is refused or admitted on that.'));
    else if (record.state === 'missing') s.appendChild(p(slot.name + ' is not in the list of records yet. If it was minted a moment ago, the list is read again every five minutes.'));
    else if (!record.owner) s.appendChild(p(slot.name + ' is minted. The record names no owner wallet, so ownership here follows the owners listed in site.json.'));
    else if (me.slotOwner) s.appendChild(p('This slot is yours. You signed in as ' + short(record.owner) + ', the wallet ' + slot.name + ' belongs to: you are the overlord of this slot, and of this slot only.'));
    else s.appendChild(p(slot.name + ' belongs to ' + short(record.owner) + '.' + (session ? ' You are signed in as another wallet, so you are a guest here.' : ' Sign in as that wallet to be recognized as its overlord.')));
    const a = el('p'); if (me.rung === 'owner') { a.appendChild(el('a', 'Edit and republish this slot at the minter', { href: door.edit, rel: 'noopener' })); } else a.appendChild(el('a', 'Mint a slot of your own under overlord', { href: door.mint, rel: 'noopener' })); s.appendChild(a);
  }
  // holdings
  const tb = $('rows');
  if (!me.address) tb.replaceChildren(row1('Sign in, and what your wallet holds on the chains this page reads is shown here. It is read from public nodes; nothing is sent anywhere else.'));
  else if (!rows) tb.replaceChildren(row1('Reading the chains…'));
  else if (!rows.length) tb.replaceChildren(row1('This page reads no chain for this kind of wallet. Add one in site.json.'));
  else tb.replaceChildren(...rows.map((r) => { const tr = el('tr'); tr.appendChild(el('td', r.chainName)); const a = el('td'); a.appendChild(document.createTextNode(r.symbol + (r.name && r.name !== r.symbol && r.name !== r.chainName ? ' · ' + r.name : ''))); tr.appendChild(a); tr.appendChild(el('td', r.amount !== undefined ? show(r.amount, r.decimals) : '—', { class: 'n' })); const s2 = el('td'); s2.appendChild(el('span', STATE[r.state] || r.state, { class: 'st ' + r.state })); tr.appendChild(s2); return tr; }));
  document.documentElement.dataset.rung = me.rung;
}
const row1 = (t) => { const tr = el('tr'); tr.appendChild(el('td', t, { colspan: '4' })); return tr; };

async function holdings() {
  const who = session || connected; if (!who) { rows = null; return draw(); }
  rows = null; draw(); const mine = who.address;
  const got = await read(config, session ? session.family : who.family, mine);
  if ((session || connected || {}).address !== mine) return;      // logged out or changed while reading
  rows = got; $('held-at').textContent = 'read ' + new Date().toISOString().slice(11, 19) + ' UTC'; draw();
}
async function signIn(w) {
  busy = true; $('chooser').hidden = true; say('Waiting for ' + w.name + '. It will show the text to sign.'); draw();
  try {
    session = await login.signIn(w); connected = null; say('Signed in.'); busy = false; draw(); await holdings();
    const me = now(), after = (config.slot || {}).afterSignIn || 'ask';
    if (me.rung === 'owner' && slot && after === 'go') { say('This slot is yours. Opening the minter to edit it…'); setTimeout(() => { if (session) location.href = door.edit; }, 2100); }
    else if (me.rung === 'owner' && slot) say('This slot is yours. "Edit this slot" opens it in the minter.');
    else if (me.rung === 'owner') say('You are an owner of this page. "Edit your names" opens the minter.');
  } catch (e) { busy = false; say(e && e.code === 4001 ? 'You declined in the wallet. Nothing was signed.' : (e && e.message) || 'The wallet did not sign.', true); draw(); }
}
$('in').addEventListener('click', async () => {
  const list = await login.wallets(), c = $('chooser'); c.replaceChildren();
  if (!list.length) { c.appendChild(el('p', 'No wallet was found in this browser. Install Solflare, Phantom or MetaMask, or open this page in your wallet\'s own browser, then try again.')); c.hidden = false; return; }
  c.appendChild(el('p', 'Choose the wallet to sign in with:'));
  for (const w of list) { const b = el('button', null, { type: 'button', class: 'quiet' }); if (w.icon) { const i = el('img', null, { alt: '' }); i.src = w.icon; b.appendChild(i); } b.appendChild(document.createTextNode(w.name + (w.family === 'solana' ? ' · Solana' : ''))); b.addEventListener('click', () => signIn(w)); c.appendChild(b); }
  c.hidden = false;
});
$('out').addEventListener('click', async () => { session = null; connected = null; rows = null; $('held-at').textContent = ''; await login.signOut(); say('Logged out. The wallet was asked to forget this page.'); draw(); });

draw();
if (slot) slotRecord(slot, config.slot || {}).then((r) => { record = r; draw(); });
if (session) holdings();
