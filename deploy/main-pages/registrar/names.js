/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 BANKON. All rights preserved. */
/* names.js: names.html. Every name under mindx.eth and how it stands now. It reads; it never asks a wallet for anything. */
import { names, snapshot } from './names-core.js?v=e0177c3a2b';
import { formatEther } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';
const $ = (id) => document.getElementById(id), el = (t, x, a) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const k in (a || {})) e.setAttribute(k, a[k]); return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4), day = (s) => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const WORD = { good: 'In order', attention: 'To look at', gone: 'Removed', unread: 'Not read' }, S = { rows: [], me: '', whole: false };
const price = (r) => (r.price ? formatEther(r.price) + ' ETH' : 'no price');
function why(r, w) { if (w !== 'attention') return ''; if (!r.pays) return 'Pays nobody'; if (!same(r.pays, r.owner)) return 'Pays another wallet'; return 'Ends soon'; }
function draw(N) {
  const q = $('nl-q').value.trim().toLowerCase(), f = $('nl-show').value, o = $('nl-sort').value, by = { new: (a, b) => b.block - a.block, old: (a, b) => a.block - b.block, name: (a, b) => a.label.localeCompare(b.label), holder: (a, b) => (a.owner || '~').localeCompare(b.owner || '~') || b.block - a.block }[o];
  const rows = S.rows.filter((r) => (!q || r.name.includes(q) || [r.owner, r.pays].some((a) => a && a.toLowerCase().includes(q))) && (!f || (f === 'attention' ? r.word === 'attention' : f === 'sovereign' ? r.sovereign === true : r.sovereign === false && r.owner))).sort(by); S.shown = rows;
  $('nl-list').replaceChildren(...rows.map((r) => {
    const li = el('li'), cell = (label, ...x) => { const d = el('div'); if (label) d.append(el('small', label)); d.append(...x.filter((y) => y || y === 0)); li.append(d); return d; }, acc = (a) => el('a', short(a), { href: S.C.explorer + '/address/' + a, target: '_blank', rel: 'noopener nofollow', title: a });
    cell('', el('a', r.name, { class: 'n', href: 'profile.html?name=' + encodeURIComponent(r.name) }), r.texts && r.texts.description ? el('small', r.texts.description.slice(0, 160)) : '', r.texts && (r.texts['agenticplace.erc8004'] || r.texts['agenticplace.inft']) ? el('small', 'An agent' + (r.texts['agenticplace.erc8004'] ? ', in the public list' : ', as an iNFT')) : '', r.space ? el('small', 'It has names of its own below it') : '');
    cell('Held by', r.owner ? acc(r.owner) : r.owner === null ? 'not read' : 'nobody', same(r.owner, S.me) ? el('small', 'Your wallet', { class: 'mine' }) : ''); cell('Pays', r.pays ? (same(r.pays, r.owner) ? 'its holder' : acc(r.pays)) : r.pays === null ? 'not read' : 'nobody');
    cell('Minted', el('a', day(r.time), { href: S.C.explorer + '/tx/' + r.tx, target: '_blank', rel: 'noopener nofollow' }), el('small', price(r) + (r.times > 1 ? ', minted ' + r.times + ' times' : ''))); cell(r.sovereign === null ? 'Not read' : r.sovereign ? 'Sovereign' : 'Ordinary', el('b', WORD[r.word], { class: 's-' + r.word }), why(r, r.word) ? el('small', why(r, r.word)) : '', r.expiry ? el('small', 'Until ' + new Date(r.expiry * 1000).getUTCFullYear()) : ''); return li;
  })); $('nl-none').hidden = !S.rows.length || !!rows.length;
}
const save = (name, type, text) => { const u = URL.createObjectURL(new Blob([text], { type })), a = el('a', null, { href: u, download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
const plain = (r) => ({ name: r.name, holder: r.owner, pays: r.pays, sovereign: r.sovereign, minted: new Date(r.time * 1000).toISOString(), price_eth: formatEther(r.price), paid_by: r.payer, transaction: r.tx, expires: r.expiry ? new Date(r.expiry * 1000).toISOString() : '', inft: (r.texts || {})['agenticplace.inft'] || '', erc8004: (r.texts || {})['agenticplace.erc8004'] || '', state: r.word });
/** a cell that a spreadsheet will not run as a formula */
const cellOf = (v) => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
async function main() {
  const C = S.C = await (await fetch('profile.json', { cache: 'no-cache' })).json(); if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) { try { const o = JSON.parse(localStorage.getItem('profileTest') || '{}'); if (o.rpc) C.rpc = o.rpc; } catch (e) { /* no rehearsal */ } }
  const N = names(C, snapshot()), again = () => draw(N); for (const [i, ev] of [['nl-q', 'input'], ['nl-show', 'change'], ['nl-sort', 'change']]) $(i).addEventListener(ev, again);
  try { const s = window.APLogin && window.APLogin.state && window.APLogin.state(); S.me = (s && s.evm) || ''; } catch (e) { /* signed out */ }
  $('nl-csv').addEventListener('click', () => { const r = (S.shown || []).map(plain); if (r.length) save('mindx-names.csv', 'text/csv', [Object.keys(r[0]).join(','), ...r.map((x) => Object.values(x).map(cellOf).join(','))].join('\r\n') + '\r\n'); }); $('nl-json').addEventListener('click', () => { const r = (S.shown || []).map(plain); save('mindx-names.json', 'application/json', JSON.stringify({ parent: C.registrar.parent, read: new Date().toISOString(), complete: S.whole, names: r }, null, 1) + '\n'); });
  N.parent().then((p) => { $('nl-parent').textContent = p.expiry === null ? 'How long mindx.eth is paid for could not be read.' : 'mindx.eth is registered until ' + day(p.expiry) + ', and every name here with it. ' + (p.open === null ? '' : p.open ? 'Minting is open. ' : 'Minting is closed. ') + (p.locked ? 'It is locked to its registry, so sovereign names can be kept.' : ''); });
  let G; try { G = await N.minted(); } catch (e) { $('nl-count').textContent = 'Ethereum did not answer. Reload to try again.'; return; } S.whole = G.whole;
  $('nl-count').textContent = G.rows.length + (G.rows.length === 1 ? ' name' : ' names') + (G.whole ? ', all of them' : G.count === null ? '. The registrar’s own count could not be read' : ' found of ' + G.count + ' minted. The rest could not be read just now');
  for (let i = 0; i < G.rows.length; i += 20) { S.rows.push(...(await Promise.all(G.rows.slice(i, i + 20).map((r) => N.state(r)))).map((r) => ({ ...r, word: N.word(r) }))); draw(N); }
}
main().catch(() => { $('nl-count').textContent = 'This page could not start. Reload to try again.'; });
