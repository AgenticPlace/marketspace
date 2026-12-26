/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* builder.js: the sign-in and the Builds part of profile.html. The holder of a .eth name signs in, sees what the wallet built, edits its story and signs it.
 * The chains are read by builder-core.js in this browser. Notes and choices are kept for this tab only (sessionStorage).
 * The page is an offer, not a lock: what it reads is public. The record is what needs the wallet, and its signature. */
import { reader, makeRecord, digest, messageOf, hexText, documentOf, readDoc, same } from './builder-core.js?v=8163441d6f';

const $ = (id) => document.getElementById(id);
const el = (tag, text, attrs) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; };
const say = (id, text, kind) => { const n = $(id); n.textContent = text || ''; n.className = 'tool-msg' + (kind ? ' ' + kind : ''); };
const plain = (e) => (e && e.code === 4001 ? 'You declined it in the wallet. Nothing was signed.' : String((e && (e.shortMessage || e.message)) || e).split('\n')[0].slice(0, 220));
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4), many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');
const S = { C: null, R: null, wallet: null, name: '', run: 0, entries: new Map(), kept: {}, chains: [], transfers: 0, show: 'all', url: '' };

// ---- what the visitor wrote, for this tab ----
const store = () => 'apBuilder.' + S.wallet.toLowerCase();
const load = () => { try { const k = JSON.parse(sessionStorage.getItem(store()) || '{}'); return k && typeof k === 'object' ? k : {}; } catch (e) { return {}; } };
const keep = () => { try { sessionStorage.setItem(store(), JSON.stringify(S.kept)); } catch (e) { /* a private window: the page still holds it */ } };
const forget = () => { try { Object.keys(sessionStorage).filter((k) => k.startsWith('apBuilder.')).forEach((k) => sessionStorage.removeItem(k)); } catch (e) { /* nothing kept */ } };
const mine = (e) => { const id = e.chain + e.hash; S.kept.e = S.kept.e || {}; return S.kept.e[id] || { in: e.ok }; };
const change = (e, what) => { S.kept.e = S.kept.e || {}; S.kept.e[e.chain + e.hash] = { ...mine(e), ...what }; keep(); stale(); count(); };

// ---- who ----
const session = () => { const s = window.APLogin && window.APLogin.state && window.APLogin.state(); return s && s.token && !s.unverified && /^0x[0-9a-fA-F]{40}$/.test(s.evm || '') ? s : null; };
function signedIn() {
  const s = session(), w = s && s.evm;
  if (!w) { if (S.wallet) { tell(null); S.run++; S.wallet = null; S.nameless = false; S.name = ''; S.kept = {}; S.entries.clear(); S.chains = []; $('bd-list').replaceChildren(); $('bd-title').value = $('bd-words').value = ''; stale(); } for (const i of ['bd-me', 'bd-log', 'bd-doc']) $(i).hidden = true; $('bd-door').hidden = false; way(); return; }
  if (same(w, S.wallet)) return;
  if (window.APLogin.close) window.APLogin.close();
  S.wallet = w; S.nameless = false; S.kept = load(); S.entries.clear(); S.chains = []; S.transfers = 0; $('bd-list').replaceChildren(); stale();
  $('bd-door').hidden = true; $('bd-me').hidden = false; $('bd-log').hidden = $('bd-doc').hidden = true; way(); who(s);
}
/** the first name, of those the wallet may go by, that it may really speak as */
async function who(s) {
  const run = ++S.run, w = S.wallet; $('bd-name').textContent = short(w); $('bd-notes').replaceChildren(); $('bd-mine').replaceChildren(); say('bd-who', 'Reading your names…');
  const flow = (() => { try { return JSON.parse(sessionStorage.getItem('apFlow') || '{}').name || ''; } catch (e) { return ''; } })(), asked = ((n) => (n && !n.includes('.') ? n + '.mindx.eth' : n))((new URLSearchParams(location.search).get('name') || '').trim().toLowerCase());
  try {
    const [shown, ours] = await Promise.all([S.R.shownAs(w), S.R.issued(w).catch(() => [])]), known = Object.entries(S.C.known).filter(([a]) => same(a, w)).map(([, n]) => n);
    const owns = (s.recognized || []).map((h) => /^owns (\S+\.eth)\b/.exec(h.detail || '')).filter(Boolean).map((m) => m[1]);
    const names = [...new Set([asked, S.kept.name, ...known, shown, ...owns, flow, ...ours].filter(Boolean))].slice(0, 24), at = await Promise.all(names.map((n) => S.R.standing(n, w)));
    if (run !== S.run) return;
    const i = at.findIndex((x) => x.ok), j = names.indexOf(shown);
    if (shown && !at[j].ok) note('This wallet still shows as ' + shown + ', but ' + (at[j].holder ? short(at[j].holder) + ' holds that name now.' : 'nobody holds that name now.'), i >= 0 ? 'Show it as ' + names[i] : '', '#edit');
    if (i < 0) { say('bd-who', 'No .eth name was found that this wallet holds. If it holds one, write it below.'); note('No name yet?', 'Mint one under mindx.eth', '../index.html'); S.nameless = true; way(); tell({ wallet: w, name: '', holds: false }); return; }
    const all = names.filter((n, k) => at[k].holds); $('bd-mine').replaceChildren(...(all.length > 1 ? all.map((n) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = n; b.addEventListener('click', () => { $('bd-other').value = n; $('bd-pick').requestSubmit(); }); return b; }) : []));
    await be(names[i], at[i], run);
    unlinked(all, names[i], w, run);
  } catch (e) { if (run === S.run) say('bd-who', plain(e) + ' Reload to try again.', 'bad'); }
}
/** the other names this wallet holds that do not pay it, each with the way to its claim; the one that is open has its own card */
function unlinked(all, open, w, run) { for (const n of all) if (n !== open) S.R.leadsTo(n).then((to) => { if (run === S.run && !same(to || '', w)) note('You own ' + n + ', but ' + (to ? 'its receive address is not linked to your account.' : 'it has no receive address yet.'), 'CLAIM it as MINE', '?name=' + encodeURIComponent(n) + '#claim'); }, () => {}); }
function note(text, link, href) { const li = el('li', text); if (link) li.append(' ', el('a', link, { href })); $('bd-notes').append(li); }
async function be(name, st, run) {
  S.name = name; S.nameless = false; S.kept.name = name; keep(); stale(); $('bd-name').textContent = name;
  say('bd-who', st.holds ? 'Held by your wallet ' + S.wallet + '.' : 'This site knows your wallet ' + S.wallet + ' as ' + name + '.', 'ok');
  $('bd-log').hidden = $('bd-doc').hidden = false;
  $('bd-title').value = S.kept.title || 'What ' + name + ' built'; $('bd-words').value = S.kept.words || ''; count();
  tell({ wallet: S.wallet, name, holds: st.holds }); begin();
}
/** the history is read when it is first looked at, not before: reading it shows the wallet's address to the index of Ethereum */
function begin() { if (S.looking && S.name && !S.entries.size && !S.chains.length) history(S.run); }
const tell = (d) => document.dispatchEvent(new CustomEvent('ap-identity', { detail: d }));

// ---- the history ----
async function history(run) {
  S.chains = [S.R.ethereum(S.wallet), S.R.base(S.wallet)].map((h) => ({ h, busy: true, error: '' })); $('bd-left').textContent = ''; $('bd-left').className = 'tool-msg'; count(); draw();
  for (const c of S.chains) older(c, run);
}
async function older(c, run) {
  c.busy = true; c.error = ''; state(); const fresh = [];
  try { const r = await c.h.next((e) => { if (run !== S.run) return; fresh.push(e); place(e); S.R.label(e).then(() => { if (run === S.run) { stale(); const n = $('bd-list').querySelector('[data-id="' + e.chain + e.hash + '"]'); if (n) head(n, e); } }, () => {}); }); if (run === S.run) S.transfers += r.transfers; }
  catch (e) { c.error = plain(e); }
  if (run !== S.run) return; c.busy = false; state();
}
function state() {
  const busy = S.chains.filter((c) => c.busy), nameOf = (c) => S.C.chains[c.h.id].name;
  $('bd-state').textContent = busy.length ? 'reading ' + busy.map(nameOf).join(' and ') + '…' : many(S.entries.size, 'step') + ' found'; count();
  const bad = S.chains.filter((c) => c.error);
  say('bd-left', [bad.map((c) => c.error).join(' '), S.transfers && !busy.length ? many(S.transfers, 'plain transfer') + ' left out.' : '', !busy.length && !bad.length && !S.entries.size ? 'This wallet has deployed no contract and called none on Ethereum or Base.' : ''].filter(Boolean).join(' '), bad.length ? 'bad' : '');
  const at = document.activeElement && document.activeElement.dataset.older;
  $('bd-more').replaceChildren(...S.chains.filter((c) => !c.busy && (!c.h.done || c.error)).map((c) => { const b = el('button', (c.error ? 'Try ' + nameOf(c) + ' again' : 'Older on ' + nameOf(c)), { type: 'button', class: 'cta alt', 'data-older': c.h.id }); b.addEventListener('click', () => older(c, S.run)); return b; }));
  const f = at && $('bd-more').querySelector('[data-older="' + at + '"]'); if (f) f.focus();
}
const shows = (e) => S.show === 'all' || (S.show === 'moment' ? !!mine(e).moment : e.what === S.show);
const order = (a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : b.block - a.block || (a.hash < b.hash ? -1 : 1));
function place(e) {
  const id = e.chain + e.hash; if (S.entries.has(id)) return; S.entries.set(id, e); stale(); count(); if (!shows(e)) return;
  const li = item(e), next = [...$('bd-list').children].find((n) => order(e, S.entries.get(n.dataset.id)) < 0); if (next) next.before(li); else $('bd-list').append(li);
}
function draw() { $('bd-list').replaceChildren(...[...S.entries.values()].filter(shows).sort(order).map(item)); }
/** in plain words where the contract is known; the call itself stands in the line under it, and is what is signed */
const titleOf = (e) => S.C.plain[e.contractName + '.' + String(e.call || '').split('(')[0]] || (e.what === 'deployed' ? 'Launched ' + (e.contractName || 'a contract') : 'Called ' + (e.call || 'function ' + e.selector) + ' on ' + (e.contractName || short(e.contract)));
function head(li, e) { li.querySelector('.bd-call').textContent = S.C.plain[e.contractName + '.' + String(e.call || '').split('(')[0]] ? e.call.split('(')[0] + ' on ' + e.contractName + ' · ' : ''; li.querySelector('.bd-what b').textContent = titleOf(e); li.querySelector('.bd-note').setAttribute('aria-label', 'Note on: ' + titleOf(e)); }
function item(e) {
  const m = mine(e), X = S.C.chains[e.chain], li = el('li', null, { 'data-id': e.chain + e.hash }), top = el('div', null, { class: 'bd-top' }), lab = el('label'), box = el('input', null, { type: 'checkbox' }), what = el('span', null, { class: 'bd-what' });
  what.append(el('b')); if (!e.ok) what.append(' ', el('span', 'refused by the chain', { class: 'tag warn' })); lab.append(box, what);
  const star = el('button', '★ Made history', { type: 'button', class: 'bd-star', title: 'This one made history' }), text = el('input', null, { class: 'bd-note', maxlength: '500', placeholder: 'What this was, and why it mattered', autocomplete: 'off' });
  const meta = el('p', new Date(e.time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + X.name + ' · ', { class: 'bd-meta' }); meta.append(el('span', null, { class: 'bd-call' }));
  meta.append(el('a', 'contract', { href: X.explorer + '/address/' + e.contract, target: '_blank', rel: 'noopener' }), ' · ', el('a', 'transaction', { href: X.explorer + '/tx/' + e.hash, target: '_blank', rel: 'noopener' }));
  const look = () => { const n = mine(e); box.checked = !!n.in; li.classList.toggle('out', !n.in); li.classList.toggle('moment', !!n.moment); star.setAttribute('aria-pressed', String(!!n.moment)); };
  box.addEventListener('change', () => { change(e, { in: box.checked }); look(); });
  star.addEventListener('click', () => { const on = !mine(e).moment; change(e, on ? { moment: true, in: true } : { moment: false }); look(); });
  text.value = m.note || ''; text.addEventListener('input', () => change(e, { note: text.value }));
  top.append(lab, star); li.append(top, meta, text); head(li, e); look(); return li;
}
const chosen = () => [...S.entries.values()].filter((e) => mine(e).in);
function count() {
  const L = chosen().sort(order), n = L.filter((e) => e.what === 'deployed').length, m = L.filter((e) => mine(e).moment).length, day = (e) => new Date(e.time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  $('bd-count').textContent = !L.length ? (S.chains.some((c) => c.busy) ? 'Reading what this wallet did…' : 'Nothing is in it yet. Tick the steps that belong in your story, below.') : S.name + ': ' + [n && many(n, 'contract') + ' launched', L.length - n && many(L.length - n, 'call') + ' made', m && many(m, 'moment') + ' that mattered'].filter(Boolean).join(', ') + '. ' + (day(L[L.length - 1]) === day(L[0]) ? day(L[0]) : day(L[L.length - 1]) + ' to ' + day(L[0])) + '.';
  way();
}
/** where the person is on the way: sign in, tell, sign */
function way() {
  const busy = S.chains.some((c) => c.busy), at = !S.wallet || !S.name ? 0 : $('bd-out').hidden ? 1 : 3; [...$('bd-way').children].forEach((li, i) => { li.classList.toggle('done', i < at || (i === 0 && !!S.wallet)); li.toggleAttribute('aria-current', i === at); });
  $('bd-start').hidden = !!S.wallet; $('bd-none-yet').hidden = !S.nameless; $('bd-ask').hidden = !$('bd-out').hidden; $('bd-sign').disabled = busy || !!S.signing; $('bd-sign').textContent = busy ? 'Reading your history…' : 'SIGN to make history';
}
function all(on) { for (const e of S.entries.values()) if (shows(e)) { S.kept.e = S.kept.e || {}; S.kept.e[e.chain + e.hash] = { ...mine(e), in: on }; } keep(); stale(); count(); draw(); }

// ---- the record ----
function stale() { $('bd-out').hidden = true; say('bd-say', ''); if (S.url) { URL.revokeObjectURL(S.url); S.url = ''; } S.edit = (S.edit || 0) + 1; way(); }
async function sign() {
  const b = $('bd-sign'); stale(); const edit = S.edit; b.disabled = S.signing = true;
  try {
    if (S.chains.some((c) => c.busy)) throw new Error('The history is still being read. Sign when it is complete.');
    const list = chosen(); if (!list.length) throw new Error('Tick at least one step first.');
    const w = (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum; if (!w) throw new Error('No wallet was found in this browser. Sign out, then sign in with the wallet you want to sign with.');
    const acc = await w.request({ method: 'eth_requestAccounts' }); if (!acc || !same(acc[0], S.wallet)) throw new Error('Your wallet is on another account. Choose ' + short(S.wallet) + ' in it, then sign.');
    say('bd-say', 'Checking that the name is still yours…'); const st = await S.R.standing(S.name, S.wallet); if (!st.ok) throw new Error('This wallet does not hold ' + S.name + ' any more.');
    const record = makeRecord({ name: S.name, wallet: S.wallet, made: new Date().toISOString().slice(0, 19) + 'Z', title: $('bd-title').value, statement: $('bd-words').value, entries: list.map((e) => ({ ...e, moment: !!mine(e).moment, note: mine(e).note || '' })) });
    const sha = await digest(record); say('bd-say', 'Sign the message in your wallet. It is free.');
    const sig = await w.request({ method: 'personal_sign', params: [hexText(messageOf(record, sha)), S.wallet] });
    if (!(await S.R.signedBy(record, sha, sig))) throw new Error('The signature is not from ' + short(S.wallet) + ', so no document was made.');
    if (edit !== S.edit) throw new Error('The record changed while you were signing. Sign it again.');
    const page = documentOf(record, sha, sig, S.C, new URL('profile.html', location.href).href.split(/[?#]/)[0] + '#check');
    S.url = URL.createObjectURL(new Blob([page], { type: 'text/html' })); const a = $('bd-save'); a.href = $('bd-open').href = S.url; a.download = S.name.replace(/[^a-z0-9-]+/g, '-') + '-builds-' + record.made.slice(0, 10) + '.html';
    $('bd-mark').dataset.sha = sha; $('bd-out').hidden = false; way(); say('bd-say', 'Signed by ' + S.name + '. Save the document now: this page keeps no copy.', 'ok');
  } catch (e) { say('bd-say', plain(e), 'bad'); } finally { S.signing = false; way(); }
}

// ---- checking someone's record ----
async function check(ev) {
  ev.preventDefault(); const f = $('bd-file').files[0], b = ev.target.querySelector('[type=submit]'); $('bd-steps').replaceChildren(); if (!f) { say('bd-check-say', 'Choose the document first.', 'bad'); return; }
  b.disabled = true; say('bd-check-say', 'Reading the chains…');
  try {
    if (f.size > 5e6) throw new Error('That file is too large to be a builder’s record.');
    const r = await S.R.check(readDoc(await f.text()));
    $('bd-steps').replaceChildren(...r.steps.map(([ok, what, more]) => { const li = el('li'); li.append(el('span', ok ? '✓ yes' : ok === null ? 'not checked' : '✗ no', { class: 'tag ' + (ok ? 'ok' : ok === null ? 'warn' : 'bad') }), el('b', what)); if (more) li.append(el('small', more)); return li; }));
    say('bd-check-say', r.ok === null ? 'The signature is genuine, but not every build could be read from the chain just now. Try again later.' : r.ok ? 'Genuine: ' + r.record.wallet + ' signed this record, and every build in it is on the chain.' + (r.steps[2][0] ? '' : ' The name has changed hands since, or was never the signer’s.') : 'This record does not hold up. See what failed below.', r.ok ? 'ok' : 'bad');
  } catch (e) { say('bd-check-say', plain(e), 'bad'); } finally { b.disabled = false; }
}

async function main() {
  S.C = await (await fetch('builder.json', { cache: 'no-cache' })).json();
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) { try { const o = JSON.parse(localStorage.getItem('builderTest') || '{}'); for (const id in (o.rpc || {})) S.C.chains[id].rpc = o.rpc[id]; if (o.history) S.C.chains[1].history = o.history; } catch (e) { /* no rehearsal */ } }   // a rehearsal, on this machine only
  S.R = reader(S.C);
  S.looking = location.hash === '#builds'; for (const [i, slot] of [['bd-in', 'bd-slot'], ['bd-in2', 'bd-slot2']]) $(i).addEventListener('click', (e) => { if (window.APLogin && window.APLogin.open) window.APLogin.open($(slot), e.currentTarget, { note: 'You sign a free message. It proves the wallet is yours, and allows nothing.' }); });
  $('bd-pick').addEventListener('submit', async (e) => { e.preventDefault(); const n = $('bd-other').value.trim().toLowerCase(), run = S.run; if (!n) return; say('bd-who', 'Reading ' + n + '…'); try { const st = await S.R.standing(n, S.wallet); if (run !== S.run) return; if (!st.ok) { say('bd-who', st.holder ? n + ' is held by ' + st.holder + ', not by this wallet.' : 'Nobody holds ' + n + '.', 'bad'); return; } $('bd-notes').replaceChildren(); S.kept.title = ''; await be(n, st, run); } catch (x) { say('bd-who', plain(x), 'bad'); } });
  document.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => { S.show = b.dataset.show; document.querySelectorAll('[data-show]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
  $('bd-all').addEventListener('click', () => all(true)); $('bd-none').addEventListener('click', () => all(false));
  $('bd-title').addEventListener('input', () => { S.kept.title = $('bd-title').value; keep(); stale(); }); $('bd-words').addEventListener('input', () => { S.kept.words = $('bd-words').value; keep(); stale(); });
  $('bd-sign').addEventListener('click', sign); $('bd-check').addEventListener('submit', check);
  document.addEventListener('ap-builds', () => { S.looking = true; begin(); });
  document.addEventListener('ap-moved', (e) => { const n = e.detail; for (const b of [...$('bd-mine').children]) if (b.textContent === n) b.remove(); if (S.name !== n) return; S.run++; S.name = S.kept.name = ''; stale(); $('bd-name').textContent = short(S.wallet); $('bd-notes').replaceChildren(); $('bd-log').hidden = $('bd-doc').hidden = true; say('bd-who', 'This wallet no longer holds ' + n + '. Use another name you hold, below.'); });
  document.addEventListener('aplogin', signedIn); document.addEventListener('aplogout', forget); signedIn();
}
main().catch((e) => { $('bd-in').disabled = true; $('bd-door').append(el('p', 'This page could not start: ' + plain(e) + ' Reload to try again.', { class: 'tool-msg bad' })); });
