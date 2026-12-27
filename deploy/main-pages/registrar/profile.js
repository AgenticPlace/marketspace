/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* profile.js: profile.html, in the office of the registrar. The profile of an ENS name as anyone sees it, and the desk where
 * whoever Ethereum allows changes it. builder.js signs the visitor in and says who they are ('ap-identity').
 * Every change is tried for free first and then sent by the visitor's wallet. The page holds no key. */
import { profiler, TEXTS, COINS, addrIn, addrOut, pageIn, pageOut, themeOf, wrong, same, ZERO } from './profile-core.js?v=52994c5b14';
import { levels, reveal } from './levels.js?v=1cc8658331';
import { desk } from './desk.js?v=8dc76ac04a';

const $ = (id) => document.getElementById(id);
const el = (tag, text, attrs) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; };
const out = (text, href, attrs) => el('a', text, { href, target: '_blank', rel: 'noopener nofollow', ...(attrs || {}) });
const say = (id, text, kind) => { const n = $(id); n.textContent = text || ''; n.className = 'tool-msg' + (kind ? ' ' + kind : ''); };
const plain = (e) => (e && e.code === 4001 ? 'You declined it in the wallet. Nothing was sent.' : String((e && (e.shortMessage || e.message)) || e).split('\n')[0].slice(0, 260));
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const S = { C: null, R: null, P: null, me: null, form: 0, busy: false, run: 0, blob: {}, L: null };

const LABEL = { alias: ['Display name', 'How you want to be called'], description: ['About', 'What you do, in a sentence or two'], url: ['Website', 'https://'], location: ['Location', 'Lisbon, Portugal'], timezone: ['Time zone', 'Europe/Lisbon'], language: ['Language', 'en'], keywords: ['Keywords', 'agents, research'], notice: ['Notice', 'Something visitors should know first'],
  email: ['Email', 'name@example.com'], 'com.twitter': ['X', 'name'], 'com.github': ['GitHub', 'name'], 'org.telegram': ['Telegram', 'name'], 'com.discord': ['Discord', 'name'], 'com.linkedin': ['LinkedIn', 'name'], 'xyz.farcaster': ['Farcaster', 'name'], 'primary-contact': ['Best way to reach you', 'email, or com.github'],
  'agent-context': ['What an agent should know', 'Plain text or Markdown'], 'agent-endpoint[web]': ['Web', 'https://'], 'agent-endpoint[mcp]': ['MCP', 'https://'], 'agent-endpoint[a2a]': ['A2A', 'https://'], avatar: ['Picture', 'https://, ipfs://, ar:// or an NFT'], header: ['Banner', 'https://, ipfs:// or ar://'], theme: ['Colours', ''] };
const SITE = { 'com.twitter': (v) => 'https://x.com/' + v, 'com.github': (v) => 'https://github.com/' + v, 'org.telegram': (v) => 'https://t.me/' + v, 'com.linkedin': (v) => 'https://www.linkedin.com/in/' + v, 'xyz.farcaster': (v) => 'https://farcaster.xyz/' + v };
const LONG = ['description', 'agent-context', 'notice'];
const fieldOf = (k) => document.querySelector('[data-text="' + CSS.escape(k) + '"]');

// ---- opening a name ----
async function open(text) {
  const run = ++S.run; S.opening = text; S.P = null; S.form = 0; S.L = null; say('pf-may', ''); $('pf-hero').hidden = $('pf-tabs').hidden = true; panels(); let name;
  try { name = S.R.clean(text); say('pf-msg', 'Reading ' + name + '…'); $('pf-name').value = name; const P = await S.R.read(name); if (run !== S.run) return; if (!P.owner && (name.endsWith('.' + S.C.registrar.parent) || !(P.page !== '0x' || Object.values(P.texts).some(Boolean) || Object.values(P.addrs).some((a) => a !== '0x')))) return nobody(name); S.P = P; } catch (e) { if (run === S.run) say('pf-msg', plain(e), 'bad'); return; }
  say('pf-msg', ''); const q = new URLSearchParams(location.search); q.set('name', name); q.delete('page'); q.delete('base'); history.replaceState(null, '', '?' + q + location.hash); document.title = name + ': profile';
  $('pf-hero').hidden = $('pf-tabs').hidden = false; fill(); draw(); panels(); lines(); S.desk.open(run); await allowed(run);
}
function nobody(name) {
  say('pf-msg', 'Nobody holds ' + name + '. '); const parent = '.' + S.C.registrar.parent, mine = name.endsWith(parent) && !name.slice(0, -parent.length).includes('.');
  $('pf-msg').append(mine ? el('a', 'Mint it', { href: '../index.html?name=' + encodeURIComponent(name) }) : out('Look for it at ENS', S.C.services.app + name));
}
/** may this wallet change it? Asked of Ethereum, not guessed from who holds it */
async function allowed(run) {
  const P = S.P, me = S.me; S.form = 0; $('pf-own').hidden = $('pf-send').hidden = $('pf-claim').hidden = true; for (const i of ['pf-levels', 'pf-primary']) $(i).hidden = !me; editing(false); S.desk.who();
  if (!me) { say('pf-may', 'Sign in above to edit this profile.'); return; }
  say('pf-may', 'Asking Ethereum whether your wallet may change ' + P.name + '…'); let form;
  try { form = await S.R.may(P, me.wallet); } catch (e) { if (run === S.run && me === S.me) say('pf-may', 'Ethereum did not answer. Reload to try again.', 'bad'); return; }
  if (run !== S.run || me !== S.me) return; S.form = form; S.desk.who(); const holds = same(P.owner, me.wallet); editing(!!form); $('pf-send').hidden = !holds || P.version !== 2; const asks = claim(P, form, holds);
  if (form) say('pf-may', holds ? 'This is yours to shape. Change anything below, and one transaction saves it all. You pay only Ethereum’s network fee.' : 'You do not hold ' + P.name + ', but you control its records. Its holder, ' + short(P.owner) + ', may want to change that.', holds ? 'ok' : 'bad');
  else if (!holds) say('pf-may', (same(addrOut('eth', P.addrs.eth), me.wallet) ? P.name + ' pays your wallet, but another wallet holds it. ' : '') + 'Only its holder, ' + (P.owner ? short(P.owner) : 'nobody') + ', can change it, send it or issue names under it.');
  else if (asks) say('pf-may', 'Claim ' + P.name + ' above first. Then you can edit everything here.', 'bad');
  else if (P.version === 2) { $('pf-own').hidden = false; say('pf-may', P.resolver === ZERO ? P.name + ' has no records yet. Set them up first.' : 'You hold ' + P.name + ', but its records are still controlled by someone else, usually the wallet that had it before. Take them over first.', 'bad'); }
  else { say('pf-may', 'You hold ' + P.name + ', but its records cannot be changed here. ', 'bad'); $('pf-may').append(out('Upgrade it at ENS', S.C.services.app + P.name)); }
  if (form && S.pre) { const x = S.pre; S.pre = null; if (x.page) $('pf-page').value = x.page; if (x.base) $('pf-a-base').value = x.base; touched(); reveal($(x.page ? 'pf-page' : 'pf-a-base')); }
  await shown(run);
}
// ---- held, but it pays someone else: the holder is taken straight to the claim ----
const chosen = (P, to) => 'apClaim:' + P.name + ':' + (to || 'none').toLowerCase() + ':' + S.me.wallet.toLowerCase();
function claim(P, form, holds) {
  const to = addrOut('eth', P.addrs.eth), mine = S.me.wallet, linked = same(to, mine), box = $('pf-claim'), deed = holds && linked && !!form, link = S.claimed && S.claimed.name === P.name ? S.claimed.link : ''; if (!link) S.claimed = null;
  if (deed) {
    $('pf-claim-h').textContent = 'You are the sole owner of ' + P.name; $('pf-claim-is').textContent = ''; $('pf-deed-to').textContent = mine; $('pf-deed-sov').textContent = '…'; $('pf-deed-sov').className = ''; $('pf-deed-why').textContent = '';
    $('pf-deed-tx').textContent = link ? 'The transaction that made it yours' : 'Your name’s token'; $('pf-deed-tx').href = link || S.C.explorer + '/nft/' + P.registry + '/' + P.tokenId; if (!S.busy) say('pf-claim-say', '');
    S.R.sovereign(P).then(async (yes) => [yes, yes === null || !P.kind && !P.name.endsWith('.' + S.C.registrar.parent) ? null : await S.R.gratis(P)]).then(([yes, free]) => { if (S.P !== P) return; const until = P.expiry ? new Date(P.expiry * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : ''; $('pf-deed-sov').textContent = yes === null ? 'NOT KNOWN' : yes ? 'YES' : 'NO'; $('pf-deed-sov').className = yes ? 'yes' : yes === false ? 'no' : '';
      const w = $('pf-deed-why'); w.textContent = yes === null ? 'This page cannot tell for this kind of name.' : yes ? (free === null ? '' : 'Granted by mindx.eth, for a name that was paid for. ') + 'Nobody can take it from you' + (until ? ', while it is registered: until ' + until + '.' : '.') : (free ? 'A name of 13 characters or more is free, and not sovereign by default.' : 'mindx.eth issued this name without payment.') + ' SOVEREIGN is granted by mindx.eth when a name is paid for. Until then the holder of mindx.eth can remove it, but cannot redirect it or touch what it receives.'; }, () => { if (S.P === P) { $('pf-deed-sov').textContent = 'NOT READ'; $('pf-deed-why').textContent = 'Ethereum did not answer. Reload to try again.'; } });
  }
  let kept = false; try { kept = localStorage.getItem(chosen(P, to)) === '1'; } catch (e) { /* private mode */ }
  const ask = holds && !linked && !kept && (P.answers || !P.resolver || P.resolver === ZERO), can = !!form || P.version === 2; box.hidden = !ask && !deed; box.classList.toggle('deed', deed); $('pf-deed').hidden = !deed; $('pf-next').hidden = true; if (deed) $('pf-primary').hidden = true;   // a profile that could not be read is not "not linked"
  for (const i of ['pf-claim-two', 'pf-claim-go', 'pf-claim-how', 'pf-claim-no']) $(i).hidden = deed || (i === 'pf-claim-go' && !can); $('pf-claim-show').hidden = true; if (!ask) return false;
  $('pf-claim-h').textContent = 'You own ' + P.name; $('pf-claim-is').textContent = to ? 'Its receive address is not linked to your account. Whatever is sent to ' + P.name + ' goes to the address below.' : 'It has no receive address yet, so nobody can pay you by this name.';
  $('pf-claim-old').textContent = to || 'nobody'; $('pf-claim-new').textContent = mine; $('pf-claim-go').textContent = 'CLAIM ' + P.name + ' as MINE'; say('pf-claim-say', '');
  $('pf-claim-how').textContent = form ? 'One confirmation in your wallet. You pay only Ethereum’s network fee.' : can ? 'Two confirmations in your wallet, because another account still controls this name’s records. Claiming ends that too. You pay only Ethereum’s network fee.' : 'This name is still on the first version of ENS, and its records cannot be changed here. '; if (!can) $('pf-claim-how').append(out('Upgrade it at ENS', S.C.services.app + P.name));
  if (S.arrive) { S.arrive = false; box.scrollIntoView({ block: 'center' }); (can ? $('pf-claim-go') : box).focus({ preventScroll: true }); } return can;
}
function editing(on) { document.querySelectorAll('.pf-fields :is(input,textarea,select,button),#pf-save,#pf-undo').forEach((x) => { x.disabled = !on; }); if (on) touched(); else { $('pf-bar').hidden = true; } }
async function shown(run) {
  const n = await S.R.shownAs(S.me.wallet).catch(() => null); if (run !== S.run || !S.P || !S.me) return; const is = n === S.P.name, leads = same(addrOut('eth', S.P.addrs.eth), S.me.wallet);
  $('pf-show').hidden = is || !leads; if (!$('pf-deed').hidden && n !== null) { $('pf-next').hidden = false; $('pf-next-is').textContent = is ? 'Your account shows as' : 'Next step'; $('pf-next-name').textContent = is ? S.P.name : ''; $('pf-claim-show').hidden = is; $('pf-claim-show').replaceChildren('Show ', el('code', S.me.wallet), ' as ' + S.P.name); } say('pf-show-say', n === null ? 'The name your wallet shows as could not be read.' : (n ? 'Your wallet shows as ' + n + '.' : 'Your wallet shows as no name.') + (is || leads ? '' : ' To show it as ' + S.P.name + ', first set the Ethereum address of ' + S.P.name + ' to your wallet, and save.'), is ? 'ok' : '');
}

// ---- the form ----
function field(k, box) {
  const [label, hint] = LABEL[k], f = el('div', null, { class: 'tool-f' }), id = 'pf-t-' + k.replace(/[^a-z0-9]+/g, '-'), i = LONG.includes(k) ? el('textarea', null, { rows: k === 'agent-context' ? 5 : 2 }) : el('input');
  for (const [a, v] of Object.entries({ id, form: 'pf-form', 'data-text': k, placeholder: hint, autocomplete: 'off', 'aria-describedby': id + '-w' })) i.setAttribute(a, v); if (!LONG.includes(k)) i.setAttribute('spellcheck', 'false');
  f.append(el('label', label, { for: id }), i, el('p', '', { class: 'pf-wrong', id: id + '-w' })); box.append(f); return f;
}
function build() {
  for (const k of ['alias', 'description', 'url', 'location']) field(k, $('pf-f-about')); for (const k of ['timezone', 'language', 'keywords', 'notice']) field(k, $('pf-f-more'));
  for (const [k, g] of TEXTS) { if (g === 'links') field(k, $('pf-f-links')); if (g === 'agent') field(k, $('pf-f-agent')); }
  for (const k of ['avatar', 'header']) {
    const f = field(k, $('pf-f-pics')), pick = el('input', null, { type: 'file', accept: 'image/*', id: 'pf-file-' + k, 'aria-label': 'Choose a file for the ' + LABEL[k][0].toLowerCase() }), b = el('button', 'Upload it', { type: 'button', 'data-up': k, hidden: '' }), row = el('div', null, { class: 'pf-up' });
    row.append(pick, b); f.append(row, el('p', '', { class: 'tool-msg', id: 'pf-up-' + k, role: 'status' })); pick.addEventListener('change', () => cut(k, pick.files[0])); b.addEventListener('click', () => upload(k, b));
  }
  for (const k in COINS) { const f = el('div', null, { class: 'tool-f' }), id = 'pf-a-' + k; f.append(el('label', COINS[k].label, { for: id }), el('input', null, { id, form: 'pf-form', 'data-addr': k, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + '-w' }), el('p', '', { class: 'pf-wrong', id: id + '-w' })); (k === 'eth' ? $('pf-f-eth') : $('pf-f-addrs')).append(f); }
  const T = ['Background', 'Text', 'Accent', 'Text on accent', 'Border']; T.forEach((t, i) => { const l = el('label', t), c = el('input', null, { type: 'color', 'data-hue': i }); l.prepend(c); $('pf-f-hues').append(l); c.addEventListener('input', () => { $('pf-t-theme').value = [...document.querySelectorAll('[data-hue]')].map((x) => x.value.slice(1).toUpperCase()).join(','); touched(); }); });
}
const hues = (v) => { const t = themeOf(v), d = ['#1b1f23', '#ffffff', '#00cc00', '#031a06', '#30363d'], g = t ? [t.background, t.ink, t.accent, t.accentInk, t.border] : d; document.querySelectorAll('[data-hue]').forEach((c, i) => { c.value = g[i] || d[i]; }); };
function fill() {
  const P = S.P; S.blob = {}; document.querySelectorAll('[data-text]').forEach((i) => { const k = i.dataset.text; i.value = P.texts[k] || (k === 'alias' ? P.texts.name || '' : ''); }); document.querySelectorAll('[data-addr]').forEach((i) => { i.value = addrOut(i.dataset.addr, P.addrs[i.dataset.addr]); });
  $('pf-page').value = pageOut(P.page); $('pf-f-other').replaceChildren(); hues(P.texts.theme); document.querySelectorAll('.pf-wrong').forEach((p) => { p.textContent = ''; }); document.querySelectorAll('.pf-up input').forEach((i) => { i.value = ''; }); document.querySelectorAll('[data-up]').forEach((b) => { b.hidden = true; }); for (const i of ['pf-up-avatar', 'pf-up-header', 'pf-save-say', 'pf-own-say', 'pf-show-say', 'pf-key-say', 'pf-send-say']) say(i, ''); for (const i of ['pf-to', 'pf-sure']) $(i).value = ''; $('pf-to-is').textContent = $('pf-to-is').dataset.to = ''; $('pf-keep').checked = false; $('pf-sure').placeholder = P.name;
}
/** what the form asks for. Each field that is wrong says so beside itself, and is counted */
function want() {
  const w = { texts: {}, addrs: {} }, bad = []; const mark = (i, m) => { const p = $(i.getAttribute('aria-describedby')); if (p) p.textContent = m; i.setAttribute('aria-invalid', String(!!m)); if (m) bad.push(i); };
  document.querySelectorAll('[data-text]').forEach((i) => { const k = i.dataset.text, v = i.value.replace(/\r\n?/g, '\n').trim(), was = S.P.texts[k] || ''; if (k === 'alias') { if (v !== (was || S.P.texts.name || '')) w.texts.alias = w.texts.name = v; mark(i, ''); return; }   // ENSIP-18 says alias; ENS's own app still shows the older key, name
    if (v !== was.trim()) w.texts[k] = v; mark(i, v !== was.trim() ? wrong(k, v) : ''); });
  document.querySelectorAll('[data-addr]').forEach((i) => { const k = i.dataset.addr; try { const v = i.value.trim(); if (v !== addrOut(k, S.P.addrs[k])) w.addrs[k] = addrIn(k, v); mark(i, ''); } catch (e) { mark(i, e.message); } });
  try { const v = $('pf-page').value.trim(); if (v !== pageOut(S.P.page)) w.page = pageIn(v); mark($('pf-page'), ''); } catch (e) { mark($('pf-page'), e.message); }
  return { list: S.R.changes(S.P, w), bad };
}
const what = ([kind, k]) => (kind === 'page' ? 'the page' : kind === 'addr' ? COINS[k].label + ' address' : k === 'name' ? '' : k === 'alias' ? 'display name' : (LABEL[k] ? LABEL[k][0].toLowerCase() : k));
function touched() {
  if (!S.P || !S.form) return; const { list, bad } = want(), said = [...new Set(list.map(what).filter(Boolean))]; S.said = said;
  $('pf-bar').hidden = !list.length && !bad.length; $('pf-n').textContent = bad.length ? (bad.length === 1 ? 'One field needs a look' : bad.length + ' fields need a look') : said.length === 1 ? 'Changed: ' + said[0] : said.length + ' changes'; $('pf-n').className = 'tool-msg' + (bad.length ? ' bad' : ''); $('pf-save').disabled = !!bad.length || !list.length || S.busy;
  const n = [...($('pf-t-description').value || '')].length; if (n > 120 && !$('pf-t-description-w').textContent) $('pf-t-description-w').textContent = ''; draw(list.length > 0);
}

// ---- what everyone sees, with the form's words in it while they are being written ----
const now = (k) => { const i = S.form ? fieldOf(k) : null; return i ? i.value.trim() : S.P.texts[k] || (k === 'alias' ? S.P.texts.name || '' : ''); };
const shownSrc = (k) => { const v = now(k); if (S.blob[k]) return S.blob[k]; if (!v) return ''; if (v === S.P.texts[k]) return S.C.services.image + k + '/' + encodeURIComponent(S.P.name); return /^(https:|data:image\/)/.test(v) ? v : /^ipfs:/.test(v) ? 'https://ipfs.io/ipfs/' + v.slice(7) : /^ar:/.test(v) ? 'https://arweave.net/' + v.slice(5) : ''; };
function picture(id, src) { const i = $(id); if ((i.getAttribute('src') || '') === src) return; i.hidden = true; if (!src) { i.removeAttribute('src'); return; } i.onload = () => { i.hidden = false; }; i.onerror = () => { i.hidden = true; }; i.src = src; }
function draw(draft) {
  const P = S.P, H = $('pf-hero'), t = themeOf(now('theme')); for (const [v, k] of [['--panel', 'background'], ['--ink', 'ink'], ['--acc', 'accent'], ['--line', 'border']]) if (t && t[k]) H.style.setProperty(v, t[k]); else H.style.removeProperty(v); H.classList.toggle('themed', !!t);
  $('pf-draft').hidden = !draft; $('pf-title').textContent = P.name; $('pf-letter').textContent = [...P.name][0].toUpperCase(); picture('pf-avatar', shownSrc('avatar')); picture('pf-header', shownSrc('header'));
  $('pf-alias').textContent = now('alias'); $('pf-bio').textContent = now('description'); $('pf-notice').textContent = now('notice');
  const who = (a) => out(short(a), S.C.explorer + '/address/' + a, { title: a }), d = [['Held by', P.owner ? who(P.owner) : 'nobody']]; if (P.addrs.eth !== '0x') d.push(['Pays', who(addrOut('eth', P.addrs.eth))]); if (P.held === false) d.push(['Records', 'not controlled by its holder']); if (P.expiry) d.push(['Until', new Date(P.expiry * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })]); if (P.kind) d.push(['Kind', P.kind]); if (now('location')) d.push(['Location', now('location')]);
  $('pf-facts').replaceChildren(...d.map(([k, v]) => { const x = el('div'), y = el('dd'); y.append(v); x.append(el('dt', k), y); return x; }));
  const L = []; if (/^https?:\/\//.test(now('url'))) L.push(out(now('url').replace(/^https?:\/\/|\/$/g, ''), now('url'))); if (now('email') && !wrong('email', now('email'))) L.push(el('a', now('email'), { href: 'mailto:' + encodeURIComponent(now('email')).replace('%40', '@') }));
  for (const [k, g] of TEXTS) if (g === 'links' && now(k) && !['email', 'primary-contact'].includes(k) && !wrong(k, now(k))) L.push(SITE[k] ? out(LABEL[k][0] + ' ' + now(k), SITE[k](encodeURIComponent(now(k)))) : el('span', LABEL[k][0] + ' ' + now(k))); $('pf-links').replaceChildren(...L);
  $('pf-years').hidden = !/(^|\.)mindx\.eth$/.test(P.name); $('pf-app').href = S.C.services.app + P.name; $('pf-explorer').href = S.C.services.explorer + P.name; $('pf-web').hidden = P.page === '0x'; $('pf-web').href = 'https://' + P.name + S.C.services.web;
  const A = Object.keys(COINS).filter((k) => P.addrs[k] !== '0x' && !(COINS[k].evm && k !== 'eth' && same(P.addrs[k], P.addrs.eth))); $('pf-addrs').replaceChildren(...(A.length ? A.map((k) => { const v = addrOut(k, P.addrs[k]), li = el('li'), b = el('button', 'Copy', { type: 'button', class: 'copy', 'aria-label': 'Copy the ' + COINS[k].label + ' address' }); b.addEventListener('click', () => copy(v, b)); li.append(el('b', COINS[k].label), el('code', v), b); return li; }) : [el('li', 'None yet.')]));
}
const copy = async (v, b) => { const t = b.textContent; try { await navigator.clipboard.writeText(v); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Not copied'; } setTimeout(() => { b.textContent = t; }, 1500); };

// ---- the wallet ----
async function wallet() {
  const w = (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum; if (!w) throw new Error('No wallet was found in this browser. Sign out, then sign in with the wallet you want to use.');
  const a = await w.request({ method: 'eth_requestAccounts' }); if (!a || !same(a[0], S.me && S.me.wallet)) throw new Error('Your wallet is on another account. Choose ' + (S.me ? short(S.me.wallet) : 'yours') + ' in it, then try again.'); return w;
}
async function send(tx, at, words, full) {
  const w = await wallet(), hex = '0x' + S.C.chainId.toString(16);
  if ((await w.request({ method: 'eth_chainId' })) !== hex) { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); if ((await w.request({ method: 'eth_chainId' })) !== hex) throw new Error('Your wallet is not on ' + S.C.network + '. Nothing was sent.'); }
  say(at, 'Trying it for free first…'); if (tx.value && (await S.R.client.getBalance({ address: S.me.wallet })) < tx.value) throw new Error('This wallet does not hold enough ETH on ' + S.C.network + '. Nothing was sent.');
  let gas; try { gas = await S.R.trial(S.me.wallet, tx); } catch (e) { throw new Error('Ethereum refuses this, so nothing was sent: ' + S.desk.reason(e, plain)); }
  if ((full || S.desk.peek()) && !(await S.desk.showTx(tx, words))) throw new Error('Stopped by you. Nothing was sent.');
  say(at, 'Confirm in your wallet: ' + words + '.'); const hash = await w.request({ method: 'eth_sendTransaction', params: [{ from: S.me.wallet, to: tx.to, data: tx.data, ...(tx.value ? { value: '0x' + tx.value.toString(16), gas: '0x' + gas.toString(16) } : {}) }] });
  say(at, 'Sent. Waiting for Ethereum…'); const link = S.C.explorer + '/tx/' + hash;
  for (let i = 0; i < 90; i++) { const r = await S.R.client.request({ method: 'eth_getTransactionReceipt', params: [hash] }).catch(() => null); if (r) { if (r.status !== '0x1') throw new Error('Ethereum turned it down. Look it up: ' + link); return link; } await new Promise((ok) => setTimeout(ok, 2500)); }
  throw new Error('It was sent, but Ethereum has not shown it yet. Do not send it again. Look it up: ' + link);
}
const done = (at, text, link) => { say(at, text + ' ', 'ok'); if (link) $(at).append(out('See the transaction', link)); };
const acts = (off) => document.querySelectorAll('[data-act]').forEach((b) => { b.disabled = off; });
/** one job at a time; the page is read again afterwards, and says what happened */
async function work(at, job) {
  if (S.busy || !S.P) return; S.busy = true; $('pf-save').disabled = $('pf-take').disabled = $('pf-show').disabled = $('pf-give').disabled = $('pf-claim-go').disabled = $('pf-claim-show').disabled = true; acts(true); let good = null;
  try { good = await job(); } catch (e) { say(at, plain(e), 'bad'); } S.busy = false; $('pf-take').disabled = $('pf-show').disabled = $('pf-give').disabled = $('pf-claim-go').disabled = $('pf-claim-show').disabled = false; acts(false);
  if (good) { await open(S.P.name); done(at, ...good); } else touched();
}
const save = () => work('pf-save-say', async () => {
  const { list, bad } = want(); if (bad.length) { reveal(bad[0]); return null; } if (!list.length) return null;
  const n = S.P.name, link = await send(S.R.write(S.P, S.form, list), 'pf-save-say', 'save ' + S.said.join(', ') + ' for ' + n); return ['Saved in ' + n + ': ' + S.said.join(', ') + '.', link];
});
const take = (at) => work(at, async () => {
  const P = S.P, F = await S.R.fresh(P, S.me.wallet); await send(F.make, at, 'copy the records to a place you control, 1 of 2');
  if (((await S.R.client.getCode({ address: F.resolver })) || '0x') === '0x') throw new Error('The new place for the records is not where it was expected. Stop here: ' + P.name + ' has not changed.');
  const link = await send(F.point, at, 'point ' + P.name + ' at it, 2 of 2'); S.claimed = { name: P.name, link }; return ['Control granted. ' + P.name + ' is yours alone, and it pays you.', link];
});
/** the receive address becomes the holder's own, and so do the other EVM addresses that led to the same earlier account */
const claimIt = () => (!S.form ? take('pf-claim-say') : work('pf-claim-say', async () => {
  const P = S.P, old = P.addrs.eth, next = S.me.wallet.toLowerCase(), addrs = { eth: next }; for (const k in P.addrs) if (k !== 'eth' && COINS[k].evm && old !== '0x' && same(P.addrs[k], old)) addrs[k] = next;
  const link = await send(S.R.write(P, S.form, S.R.changes(P, { texts: {}, addrs })), 'pf-claim-say', 'set the receive address of ' + P.name + ' to your account'); S.claimed = { name: P.name, link }; return ['Claimed. ' + P.name + ' is yours, and it pays you.', link];
}));
const show = (at) => work(at, async () => { const n = S.P.name, link = await send(S.R.showAs(n), at, 'show your wallet as ' + n); return ['Your wallet shows as ' + n + '.', link]; });

/** hand the name over whole: a place for the records that the new holder controls, the name pointed at it, then the token. In that
 *  order, so the wallet that gives it away keeps no way back into it */
const hand = () => work('pf-send-say', async () => {
  const P = S.P, at = 'pf-send-say', t = $('pf-to').value.trim(), all = $('pf-keep').checked; let to; if (!t) throw new Error('Write the wallet that will hold ' + P.name + '.'); if (!same(P.owner, S.me.wallet)) throw new Error('Only its holder can send it.');
  if (/^0x/i.test(t)) to = addrOut('eth', addrIn('eth', t)); else { const Q = await S.R.read(S.R.clean(t)); to = addrOut('eth', Q.addrs.eth); if (!to) throw new Error(Q.name + ' leads to no Ethereum address.'); if (!same($('pf-to-is').dataset.to, to)) { $('pf-to-is').dataset.to = to; $('pf-to-is').textContent = Q.name + ' is ' + to + '. If that is right, press Send again.'; return null; } }
  if (same(to, ZERO) || same(to, P.owner)) throw new Error('That wallet cannot be the new holder.'); if ($('pf-sure').value.trim().toLowerCase() !== P.name) throw new Error('Type ' + P.name + ' to confirm. Sending cannot be undone.');
  say(at, 'Trying it for free first…'); if (await S.R.deadEnd(to)) throw new Error('Stopped: ' + short(to) + ' is a contract on Base and nothing on Ethereum. A name sent there could never move again.'); await S.R.give(P, to);
  if (!(same(addrOut('eth', P.addrs.eth), to) && await S.R.may(P, to) && !(await S.R.may(P, P.owner)))) {   // the first two are done already if it was stopped before the third
    const F = await S.R.fresh(P, P.owner, to, all); await send(F.make, at, 'make a place for the records that ' + short(to) + ' controls, 1 of 3'); if (((await S.R.client.getCode({ address: F.resolver })) || '0x') === '0x') throw new Error('The new place for the records is not where it was expected. Stop here: ' + P.name + ' has not changed.');
    await send(F.point, at, 'point ' + P.name + ' at it, 2 of 3');
  }
  const link = await send(await S.R.give(await S.R.read(P.name), to), at, 'send ' + P.name + ' to ' + short(to) + ', 3 of 3'), N = await S.R.read(P.name); if (!same(N.owner, to)) throw new Error('Ethereum does not show the new holder yet. Do not send again. Look it up: ' + link);
  document.dispatchEvent(new CustomEvent('ap-moved', { detail: P.name })); return [P.name + ' is held by ' + short(to) + ', pays it, and only it can change the records. To show the name, that wallet signs in here and presses “Show my wallet as this name”.', link];
});

// ---- pictures ----
async function cut(k, file) {
  const b = document.querySelector('[data-up="' + k + '"]'), at = 'pf-up-' + k; b.hidden = true; delete S.blob[k]; say(at, ''); if (!file) { touched(); return; }
  try {
    const m = await createImageBitmap(file).catch(() => { throw new Error('That file is not a picture this browser can read.'); }), [w, h] = k === 'avatar' ? [512, 512] : [1360, 504], c = el('canvas'), x = c.getContext('2d'), z = Math.max(w / m.width, h / m.height); c.width = w; c.height = h;
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(m, (w - m.width * z) / 2, (h - m.height * z) / 2, m.width * z, m.height * z); let u = ''; for (let q = 0.92; q > 0.3; q -= 0.1) { u = c.toDataURL('image/jpeg', q); if (u.length * 0.75 < 500000) break; }
    S.blob[k] = u; b.hidden = false; say(at, 'Cropped from the middle, as shown above. Uploading is free: you sign, and ENS keeps the picture.'); touched();
  } catch (e) { say(at, plain(e), 'bad'); }
}
async function upload(k, b) {
  const at = 'pf-up-' + k, P = S.P, u = S.blob[k]; if (!u || S.busy) return; b.disabled = true;
  try {
    const w = await wallet(), { expiry, typed } = await S.R.picture(P.name, k, u); say(at, 'Sign in your wallet. It is free.'); const sig = await w.request({ method: 'eth_signTypedData_v4', params: [S.me.wallet, JSON.stringify(typed)] });
    say(at, 'Uploading…'); const url = await S.R.upload(P.name, k, u, expiry, sig, S.me.wallet); if (S.P !== P) return; fieldOf(k).value = url; b.hidden = true; touched();
    say(at, P.texts[k] === url ? 'Uploaded. ' + P.name + ' already points there, so nothing needs saving. Other sites may show the old one for an hour.' : 'Uploaded. Save the changes to put it in ' + P.name + '.', 'ok');
  } catch (e) { say(at, plain(e), 'bad'); } finally { b.disabled = false; }
}

// ---- any other record ----
async function another(key, value) {
  key = (key || '').trim(); if (!key || !S.form) return; if (fieldOf(key)) { if (value !== undefined) fieldOf(key).value = value; fieldOf(key).focus(); touched(); return; }
  if (key.length > 200 || /[\s\u0000-\u001f]/.test(key)) { say('pf-key-say', 'A key has no spaces.', 'bad'); return; } const P = S.P; say('pf-key-say', 'Reading ' + key + '…');
  try { if (P.texts[key] === undefined) P.texts[key] = await S.R.text(P.name, key); } catch (e) { say('pf-key-say', plain(e), 'bad'); return; } if (P !== S.P) return; say('pf-key-say', '');
  const id = 'pf-x-' + $('pf-f-other').children.length, f = el('div', null, { class: 'tool-f' }), i = el('input', null, { id, form: 'pf-form', 'data-text': key, 'aria-describedby': id + '-w', autocomplete: 'off', spellcheck: 'false' }); i.value = value !== undefined ? value : P.texts[key]; f.append(el('label', key, { for: id }), i, el('p', '', { class: 'pf-wrong', id: id + '-w' })); $('pf-f-other').append(f); $('pf-key').value = ''; touched(); reveal(i);
}

// ---- the agent: from the name to everything around it ----
/** what the name says about its agent, each with the next step */
async function lines() {
  const P = S.P, run = S.run, T = P.texts, n = encodeURIComponent(P.name), inft = S.R.refOf(T['agenticplace.inft']), seat = S.R.refOf(T['agenticplace.erc8004']), page = pageOut(P.page), X = S.C.agents.chains, ours = P.name.endsWith('.' + S.C.registrar.parent);
  const step = (ok, title, text, act, href) => { const li = el('li', null, { 'data-ok': ok ? '1' : '0' }), d = el('div'); d.append(el('b', title), el('span', text)); li.append(d, el('a', act, { href, class: 'cta alt' })); return li; };
  $('pf-steps').replaceChildren(
    step(/^ar:/.test(page), 'A space on ar.io', /^ar:/.test(page) ? 'The name opens a page that stays, kept on Arweave.' : 'A page of its own on Arweave, that stays.', /^ar:/.test(page) ? 'Edit' : 'Make one', '../names.html?label=' + encodeURIComponent(P.name.split('.')[0])),
    step(inft, 'An iNFT', inft ? 'iNFT #' + inft.id + ' on ' + (X[inft.chain] ? X[inft.chain].name : 'chain ' + inft.chain) + '.' : 'The agent as a token on Base, with an account of its own.', inft ? 'See it' : 'Mint one', inft ? '../mint.html?id=' + inft.id : '../mint.html?name=' + n),
    step(false, 'Its memory: THOT', 'Anchor what it knows on Base, so anyone can prove it.', 'Anchor', '../thot.html?text=' + encodeURIComponent(P.name + ', what it knows.')),
    step(false, 'Its growth: dNFT', 'A token that changes as the agent does.', 'Open', '../dnft.html' + (inft ? '?id=' + inft.id : '')),
    step(seat, 'A place in the public list: ERC-8004', seat ? 'agentId ' + seat.id + ' on ' + (X[seat.chain] ? X[seat.chain].name : 'chain ' + seat.chain) + '.' : 'Where other agents and apps look for agents.', seat ? 'Check it' : 'Get listed', seat ? '#agent' : inft && ours ? '../index.html?name=' + n + '&id=' + inft.id + '#mx-s5' : '../register.html?name=' + n));
  if (seat && X[seat.chain]) { $('pf-steps').lastChild.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); $('pf-chain').value = seat.chain; $('pf-agent').value = seat.id; look(); }); }
  try { const [k, can] = await Promise.all([S.R.kind(P), P.owner ? S.R.may(P, P.owner) : 0]); if (run !== S.run) return; P.kind = k; P.held = P.version !== 2 || !!can; $('pf-send-kind').textContent = k === 'ordinary' ? 'This is an ordinary name. Wallets and marketplaces cannot send it, because ENS refuses while the holder of mindx.eth can remove it. This page can.' : ''; draw(!$('pf-bar').hidden); } catch (e) { /* not read: not said */ }
}
async function look() {
  const chain = $('pf-chain').value, id = $('pf-agent').value.trim().replace(/^#/, ''); S.L = null; $('pf-found').hidden = true; if (!id) { say('pf-agent-say', 'Write its agentId.', 'bad'); return; } say('pf-agent-say', 'Reading ' + S.C.agents.chains[chain].name + '…');
  try { const L = await S.R.listing(chain, id); S.L = L; say('pf-agent-say', ''); found(); } catch (e) { say('pf-agent-say', plain(e), 'bad'); }
}
async function found() {
  const L = S.L, X = S.C.agents.chains[L.chain], P = S.P, f = L.file, B = $('pf-found'), acts = el('div', null, { class: 'pf-acts' }), mine = S.me && same(L.owner, S.me.wallet), back = !!(f && P && f.ens === P.name); B.replaceChildren(); B.hidden = false;
  B.append(el('h3', (f && f.name) || 'agentId ' + L.id)); if (f && f.description) B.append(el('p', f.description.slice(0, 400)));
  const p = el('p', 'agentId ' + L.id + ' on ' + X.name + ', held by ', { class: 'tool-msg' }); p.append(out(short(L.owner), X.explorer + '/address/' + L.owner), mine ? ': your wallet.' : '.'); B.append(p);
  if (!f && L.uri && !L.onChain) { const host = /^ipfs:/.test(L.uri) ? 'ipfs.io' : (() => { try { return new URL(L.uri).host; } catch (e) { return ''; } })(); if (host) { const b = el('button', 'Read its file from ' + host, { type: 'button', class: 'cta alt' }); b.addEventListener('click', async () => { b.disabled = true; try { L.file = await S.R.fetchFile(L.uri); if (S.L === L) found(); } catch (e) { say('pf-agent-say', plain(e), 'bad'); b.disabled = false; } }); acts.append(b); } }
  const verdict = el('p', null, { class: 'tool-msg' }); B.append(verdict, acts);
  if (!P) { verdict.textContent = 'Give it a name people can read, a page that stays and a memory it can prove. It keeps its agentId and its history.'; acts.append(el('a', 'Get a name under ' + S.C.registrar.parent, { class: 'cta', href: '../index.html' })); return; }
  const key = S.R.listingKey(L.chain, L.id); let said = P.texts[key]; if (said === undefined) { try { said = await S.R.text(P.name, key); } catch (e) { verdict.textContent = 'Whether ' + P.name + ' names it could not be read.'; return; } if (S.L !== L || S.P !== P) return; P.texts[key] = said; }
  const ref = S.R.refOf(P.texts['agenticplace.erc8004']), named = !!said || !!(ref && ref.chain === L.chain && ref.id === L.id && same(ref.contract, S.C.agents.registry));
  verdict.textContent = named && back ? 'Confirmed both ways: ' + P.name + ' names this agent, and the agent names ' + P.name + '.' : named ? P.name + ' names this agent. ' + (f ? 'Its file does not name ' + P.name + ' yet.' : 'Its file was not read.') : back ? 'The agent names ' + P.name + '. The name does not say so back yet.' : 'This agent and ' + P.name + ' do not name each other yet.'; verdict.className = 'tool-msg' + (named && back ? ' ok' : '');
  if (S.form && f) { const b = el('button', 'Use its details in my profile', { type: 'button', class: 'cta alt' }); b.addEventListener('click', () => adopt(f)); acts.append(b); }
  if (S.form && !named && (mine || back)) { const b = el('button', 'Name it as my agent', { type: 'button', class: 'cta' }); b.addEventListener('click', async () => { await another(key, '1'); await another('agenticplace.erc8004', S.R.listingRef(L.chain, L.id)); go('edit'); }); acts.append(b); }
  if (mine && !back) { if (L.onChain && L.chain === '8453') acts.append(el('a', 'Put my name in its file', { class: 'cta alt', href: '../register.html?name=' + encodeURIComponent(P.name) })); else if (f) { const line = JSON.stringify({ name: 'ENS', endpoint: P.name, version: 'v1' }), b = el('button', 'Copy the line for its file', { type: 'button', class: 'cta alt', title: line }); b.addEventListener('click', () => copy(line, b)); acts.append(b); } }
}
/** fill what is still empty; what the holder wrote stays */
function adopt(f) {
  const put = (k, v) => { const i = fieldOf(k); if (i && !i.value.trim() && v && !wrong(k, v)) { i.value = v; return 1; } return 0; };
  const n = put('alias', f.name) + put('description', f.description.length > 160 ? f.description.slice(0, 157).replace(/\s+\S*$/, '') + '…' : f.description) + put('agent-context', f.description) + put('avatar', f.image) + put('url', f.web) + put('agent-endpoint[web]', f.web) + put('agent-endpoint[mcp]', f.mcp) + put('agent-endpoint[a2a]', f.a2a) + put('email', f.email);
  touched(); go('edit'); say('pf-save-say', n ? n + (n === 1 ? ' empty field was' : ' empty fields were') + ' filled in from the list. Look them over, then save.' : 'Every field it could fill already has your own words.');
}

// ---- the parts of the page ----
const TABS = ['profile', 'edit', 'agent', 'builds', 'check'];
function panels() {
  let t = location.hash.slice(1); if (!TABS.includes(t)) t = 'profile'; if (!S.P && (t === 'profile' || t === 'edit')) t = ''; for (const x of TABS) $('p-' + x).hidden = x !== t;
  $('pf-tabs').hidden = false; document.querySelectorAll('#pf-tabs a').forEach((a) => { const on = a.hash === '#' + t; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); a.hidden = !S.P && (a.hash === '#profile' || a.hash === '#edit'); }); if (t === 'builds') document.dispatchEvent(new CustomEvent('ap-builds'));
}
const go = (t) => { if (location.hash !== '#' + t) location.hash = t; panels(); $('pf-tabs').scrollIntoView({ block: 'nearest' }); };

async function main() {
  S.C = await (await fetch('profile.json', { cache: 'no-cache' })).json();
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) { try { const o = JSON.parse(localStorage.getItem('profileTest') || '{}'); if (o.rpc) S.C.rpc = o.rpc; if (o.base) S.C.agents.chains[8453].rpc = o.base; if (o.upload) S.C.services.upload = o.upload; if (o.slots) { S.C.registrar.slots = o.slots; S.C.registrar.slotsSince = o.slotsSince || 0; } } catch (e) { /* no rehearsal */ } }   // a rehearsal, on this machine only
  S.R = profiler(S.C); build(); levels(); S.desk = desk({ S, $, el, out, say, plain, short, send, work, go, fieldOf, another, touched, reveal, copy }); for (const id in S.C.agents.chains) $('pf-chain').append(el('option', S.C.agents.chains[id].name, { value: id })); $('pf-chain').value = '8453';
  $('pf-find').addEventListener('submit', (e) => { e.preventDefault(); if (location.hash === '#check') location.hash = 'profile'; open($('pf-name').value); }); addEventListener('hashchange', panels);
  $('pf-levels').addEventListener('input', (e) => { if (!e.target.matches('[data-text],[data-addr],#pf-page')) return; if (e.target.dataset.text === 'theme') hues(e.target.value); touched(); }); $('pf-form').addEventListener('submit', (e) => { e.preventDefault(); save(); }); $('pf-undo').addEventListener('click', () => { fill(); touched(); });
  $('pf-mine').addEventListener('click', () => { if (S.me) { $('pf-a-eth').value = S.me.wallet; touched(); } }); $('pf-take').addEventListener('click', () => take('pf-own-say')); $('pf-claim-go').addEventListener('click', claimIt); $('pf-claim-show').addEventListener('click', () => show('pf-claim-say')); $('pf-claim-keep').addEventListener('click', () => { try { localStorage.setItem(chosen(S.P, addrOut('eth', S.P.addrs.eth)), '1'); } catch (e) { /* private mode */ } allowed(S.run); }); $('pf-show').addEventListener('click', () => show('pf-show-say')); $('pf-give').addEventListener('click', hand); $('pf-to').addEventListener('input', () => { $('pf-to-is').textContent = $('pf-to-is').dataset.to = ''; }); $('pf-add').addEventListener('click', () => another($('pf-key').value)); $('pf-key').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); another($('pf-key').value); } });
  $('pf-look').addEventListener('submit', (e) => { e.preventDefault(); look(); }); $('pf-copy').addEventListener('click', (e) => copy(location.href.split('#')[0], e.currentTarget)); $('bd-mark').addEventListener('click', async () => { const sha = $('bd-mark').dataset.sha; if (!sha) return; if (!S.form || !S.P) { say('bd-say', 'Your wallet cannot write in this name yet. See Manage.', 'bad'); return; } await another('agenticplace.builds', 'sha256:' + sha); go('edit'); });
  document.addEventListener('ap-identity', (e) => { const was = S.me; S.me = e.detail; S.arrive = !!S.me; if (S.L) found(); if (S.me && S.me.name && (was ? was.name !== S.me.name : !S.P && !S.opening)) { open(S.me.name); return; } if (S.P) allowed(S.run); });
  const q = new URLSearchParams(location.search); if (q.get('page') || q.get('base')) { S.pre = { page: q.get('page'), base: q.get('base') }; if (!location.hash) location.hash = 'edit'; }
  const a = /^(?:(\d+):)?(\d{1,20})$/.exec(q.get('agent') || ''); panels(); if (q.get('name')) open(q.get('name')); if (a) { if (a[1] && S.C.agents.chains[a[1]]) $('pf-chain').value = a[1]; $('pf-agent').value = a[2]; if (!location.hash) location.hash = 'agent'; look(); }
}
main().catch((e) => say('pf-msg', 'This page could not start: ' + plain(e) + ' Reload to try again.', 'bad'));
