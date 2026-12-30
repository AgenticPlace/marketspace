// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* mint-set.js: what is minted, in any combination and any order, what all of it costs in PAI, and the prefix as a search.
 *
 * Every part is a toggle, on until it is switched off: the name, what is written with it, and the agent's parts on Base.
 * Nothing here signs or sends. Each part is still minted by its own code, with its own confirmation in the wallet; this file
 * only says which parts are wanted (flow.js leads through those), adds them up, and answers what is typed.
 *
 * The total: the name's price and the service fee come from the minter, the iNFT's fee from the Agency, the gas prices from
 * the two chains, the price of ETH from PAI.oracle (1 PAI = 1 USDC). The gas of each part was measured on copies of the
 * chains, 2026-12-29 (GAS below), with a tenth added. A figure that cannot be read is said to be unread, and then there is no total.
 *
 * The prefix: the minter keeps its prices by length, so each letter is a step. The steps are read from the contract, never
 * written here. Typing also searches: names that exist, and the shorter, turned round and longer ones, each with its price.
 * What is typed goes to the public Ethereum node as a price question; RAGE search is asked only when its button is pressed. */
import { parseAbi, toHex } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';

const PRICES = parseAbi(['function prices(uint256) view returns (uint256)', 'function freeFrom() view returns (uint8)', 'function sovereignFee() view returns (uint256)', 'function quote(string label) view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen)']);
const MULTI = '0xcA11bde05977b3631167028862bE2a173976CA11', KEEP = 'apSetV2', STEPS = 13;
export const GAS = { name: 665000n, records: 125000n, other: 55000n, save: 45000n, each: 120000n, inft: 1360000n, list: 2100000n, thot: 235000n, dnft: 95000n };
/** the parts, in the order they are shown. needs: what must be wanted or already there. chain 1 is Ethereum, 8453 is Base */
export const PARTS = [
  { id: 'name', word: 'Name' }, { id: 'sov', word: 'Sovereign', needs: 'name', what: 'nobody but you can remove the name' },
  { id: 'store', word: 'Permanent storage', needs: 'name' }, { id: 'pay', word: 'Payments to my wallet', needs: 'name' },
  { id: 'inft', word: 'iNFT', sigs: 3, what: 'the token that is the agent, with its own account' }, { id: 'list', word: 'Listing', sigs: 1, needs: 'inft', what: 'found in the public list of agents' },
  { id: 'thot', word: 'THOT', sigs: 1, what: 'its first memory, anchored' }, { id: 'dnft', word: 'dNFT', sigs: 1, needs: 'inft', what: 'the record of its later states' }];
const HAS = { inft: 'inft', list: 'agent', thot: 'thot1', dnft: 'ver' };   // what flow.js has seen done
const $ = (id) => document.getElementById(id), make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };

/** the price of each letter: 13 steps, the last standing for that many letters and more */
export const ladder = (prices, freeFrom) => Array.from({ length: STEPS }, (_, i) => { const n = i + 1; return freeFrom && n >= freeFrom ? 0n : prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3]; });   // SovereignNames.priceOf
const good = (l) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith('-') && !l.endsWith('-');
/** other prefixes made of the same letters: cut after each letter, in another order, and longer */
export function combos(l) {
  if (!good(l)) return []; const out = new Map(), add = (x, kind) => { if (x !== l && good(x) && !out.has(x)) out.set(x, kind); };
  for (let i = Math.min(l.length - 1, STEPS - 1); i >= 1; i--) add(l.slice(0, i), 'shorter');
  if (l.length > 1 && l.length <= 4) { const turn = (done, left) => { if (!left.length) add(done, 'order'); left.forEach((c, i) => turn(done + c, [...left.slice(0, i), ...left.slice(i + 1)])); }; turn('', [...l]); } else if (l.length <= 12) add([...l].reverse().join(''), 'order');
  if (l.length < STEPS) for (const s of ['-ai', '-agent', '-companion', '-the-agent']) add(l + s, 'longer');
  const kinds = { shorter: 12, order: 5, longer: 4 }; return [...out].filter(([, k]) => kinds[k]-- > 0).map(([label, kind]) => ({ label, kind }));
}

/* ---------- which parts ---------- */
// version 2: a free name is not sovereign until the visitor ticks Sovereign, so that part starts off
let off = new Set(['sov']); try { const kept = sessionStorage.getItem(KEEP); if (kept) off = new Set(JSON.parse(kept)); } catch (e) { /* a private window */ }
const seen = () => (window.ApFlow && window.ApFlow.seen ? window.ApFlow.seen() : {});
export const done = (id) => (id === 'name' ? !!(S.ctx && S.ctx.mine()) : !!HAS[id] && !!seen()[HAS[id]]);   // a name counts only while the connected wallet holds it
/** wanted: switched on, and what it hangs on is wanted too, or is there already */
export const on = (id) => { const p = PARTS.find((x) => x.id === id); return !off.has(id) && (!p.needs || on(p.needs) || (p.needs === 'inft' && done('inft'))); };
const box = { sov: 'mx-sov', store: 'mx-store', pay: 'mx-pay' };   // these three are the page's own
function pills() {
  for (const p of PARTS) {
    const i = $(box[p.id] || 'ms-' + p.id), l = i.closest('label'), free = !p.needs || on(p.needs) || (p.needs === 'inft' && done('inft'));
    i.disabled = !free || S.busy; l.classList.toggle('is-done', done(p.id)); l.title = !free ? 'It needs the ' + (p.needs === 'inft' ? 'iNFT' : 'name') : done(p.id) ? 'Done already' : p.what || '';
  }
  document.body.classList.toggle('ms-noname', !on('name'));
}

/* ---------- what it costs ---------- */
const S = { ctx: null, chain: null, tiers: null, rate: null, from: '', busy: false, view: {}, n: 0, names: null };
export const pai = (n) => (n === 0 ? '0' : n >= 100 ? n.toFixed(0) : n >= 0.1 ? n.toFixed(2) : n >= 0.001 ? n.toFixed(3) : 'under 0.001') + ' PAI';
const inPai = (wei) => (S.rate == null ? null : Number(wei) / 1e18 * S.rate), eth = (wei) => (Number(wei) / 1e18).toFixed(wei && wei < 10n ** 13n ? 8 : 6) + ' ETH';
const settled = (p) => p.then((v) => v, () => null);
async function read() {
  const C = S.ctx; if (!C || document.hidden) return;
  const [g1, g2, chains, rate] = await Promise.all([settled(C.pub.getGasPrice()), settled(C.agent.getGasPrice()), settled(fetch('chains.json').then((r) => r.json())), settled(import('../pai-oracle.js?v=e91bbdf0d0').then((P) => P.toPAI(1, 'ETH')))]);
  const agency = chains && ((chains.inft || {})['8453'] || {}).Agency;
  // quote(1, 0): the fee for one agent at the gas price of the moment, which is why the price goes with the question
  const fee = g2 && agency ? await settled(C.agent.request({ method: 'eth_call', params: [{ to: agency, gasPrice: toHex(g2), data: '0x13b0be33' + '1'.padStart(64, '0') + ''.padStart(64, '0') }, 'latest'] }).then((o) => BigInt('0x' + o.slice(2 + 64 * 3, 2 + 64 * 4)))) : null;
  S.chain = { g1, g2, fee, sov: S.sov }; if (rate && rate.state === 'value') { S.rate = rate.rate; S.from = rate.source; } else S.rate = null;
  if (!S.tiers) { const at = { address: C.registrar, abi: PRICES }, r = await settled(C.pub.multicall({ multicallAddress: MULTI, allowFailure: false, contracts: [...Array.from({ length: 9 }, (_, i) => ({ ...at, functionName: 'prices', args: [BigInt(i)] })), { ...at, functionName: 'freeFrom' }, { ...at, functionName: 'sovereignFee' }] })); if (r) { S.tiers = ladder(r.slice(0, 9), Number(r[9])); S.sov = S.chain.sov = r[10]; } }
  draw();
}
/** the rows of the bill. wei is null where something could not be read; done parts cost nothing more */
export function bill(v, chain, want, isDone) {
  const rows = [], gas = (g, n) => (g == null ? null : g * n), add = (...x) => x.some((y) => y == null) ? null : x.reduce((a, b) => a + b, 0n), row = (id, title, note, wei, sigs, layer) => rows.push({ id, title, note, wei, sigs, layer });
  const { g1, g2, fee } = chain || {}, sovFee = v.sovFee == null ? (chain || {}).sov : v.sovFee;
  if (want('name') && !isDone('name')) {
    const sov = v.gratis && want('sov') ? sovFee : 0n;
    row('name', v.name || 'The name', (v.typed ? v.length : 'type a prefix; from 13 letters it has no price') + (v.gratis ? ', plus the service fee' : ''), add(v.price, v.gratis ? v.service : 0n, gas(g1, GAS.name)), 1, 1);
    if (v.gratis && want('sov')) row('sov', 'Sovereign', 'paid once, in the same confirmation', sov, 0, 1);
    if (want('store') || v.pay !== 'owner') row('records', want('store') ? (v.pay !== 'owner' ? 'Permanent storage and payments' : 'Permanent storage') : 'Payments', want('store') ? 'storing is free; the name is pointed at it' : v.pay === 'none' ? 'the name is given no payment address' : 'the name is pointed at that wallet', gas(g1, (want('store') ? GAS.records : 25000n) + (v.pay !== 'owner' ? GAS.other : 0n)), 1, 1);
    if (want('pay') && v.pay === 'owner') row('pay', 'Payments to your wallet', 'part of the mint', 0n, 0, 1);
  }
  for (const [id, title, f] of [['inft', 'iNFT', fee], ['list', 'Listing', 0n], ['thot', 'THOT', 0n], ['dnft', 'dNFT', 0n]]) if (want(id) && !isDone(id)) row(id, title, PARTS.find((p) => p.id === id).what, add(f, gas(g2, GAS[id])), PARTS.find((p) => p.id === id).sigs, 8453);
  const told = ['inft', 'list', 'thot'].filter((id) => want(id) || isDone(id)).length;   // one record in the name for each
  if ((want('name') || isDone('name')) && told && rows.length) row('save', 'Joined together', 'the name is told which agent is its own', gas(g1, GAS.save + GAS.each * BigInt(told)), 1, 1);
  const total = rows.some((r) => r.wei == null) ? null : rows.reduce((a, r) => a + r.wei, 0n), on = (n) => rows.filter((r) => r.layer === n).reduce((a, r) => a + r.sigs, 0);
  return { rows, total, sigs: on(1) + on(8453), eth: on(1), base: on(8453) };
}
function drawBill() {
  const v = on('name') ? S.view : { ...S.view, gone: '' }, dl = $('ms-bill'), B = bill(v, S.chain, on, done), read = (w) => (w == null || S.rate == null ? (S.chain ? 'not read' : 'reading…') : pai(inPai(w))); dl.textContent = '';
  const line = (title, note, value, sub, cls) => { const dt = make('dt', { className: cls || '' }, title), dd = make('dd', { className: cls || '' }, value); if (note) dt.append(make('small', { textContent: note })); if (sub) dd.append(make('small', { textContent: sub })); dl.append(dt, dd); };
  for (const r of B.rows) line(r.title, r.note, read(r.wei), r.wei ? eth(r.wei) : '');
  const all = v.gone ? 'no total' : (v.label || !on('name') || done('name') || !B.total ? '' : 'from ') + read(B.total);
  if (B.rows.length) line('Total, gas and fees included', B.sigs + (B.sigs === 1 ? ' confirmation' : ' confirmations') + ' in your wallet' + (B.eth && B.base ? ': ' + B.eth + ' on Ethereum, ' + B.base + ' on Base' : B.eth ? ', on Ethereum' : ', on Base'), all, v.gone || B.total == null ? '' : eth(B.total), 'sum');
  dl.dataset.total = B.total == null || S.rate == null || v.gone ? '' : String(inPai(B.total)); dl.dataset.sigs = B.sigs;
  $('ms-say').textContent = !B.rows.length ? (PARTS.some((p) => on(p.id)) ? 'Everything you chose is done.' : 'Nothing is chosen. Switch on what you want.') : v.gone ? v.gone : S.rate == null && S.chain ? 'The price of ETH could not be read, so the amounts are in ETH alone.' : S.rate ? 'Gas is an estimate; your wallet shows the exact amount each time, and each confirmation is its own. 1 PAI = 1 USDC. ETH is at ' + S.rate.toFixed(2) + ' PAI, from ' + S.from + '.' : '';
  // any order: the other places to begin, while they are still open
  const go = $('ms-first'), open = [['inft', 'mint.html', 'the iNFT'], ['thot', 'thot.html', 'the THOT']].filter(([id]) => on(id) && !done(id)); go.textContent = '';
  if (on('name') && !done('name') && open.length) { go.append('Any order works. Start with '); open.forEach(([, href, word], i) => { if (i) go.append(' or '); go.append(make('a', { href, textContent: word })); }); go.append(' and add the name later.'); }
}

/* ---------- the prefix: steps and search ---------- */
function drawLadder() {
  const ol = $('ms-ladder'), l = S.view.typed || ''; if (!S.tiers) { ol.hidden = true; return; } ol.hidden = false;
  ol.replaceChildren(...S.tiers.map((p, i) => {
    const n = i + 1, last = n === STEPS, at = Math.min(l.length, STEPS), v = inPai(p), li = make('li', { className: (n <= at ? 'has' : '') + (n === at ? ' at' : '') }, make('b', { textContent: last && l.length > STEPS ? l[i] + '…' : l[i] || String(n) + (last ? '+' : '') }), make('small', { textContent: p === 0n ? 'free' : v == null ? eth(p).replace(' ETH', '') : v >= 10 ? v.toFixed(0) : v.toFixed(2) }));
    li.title = n + (last ? ' letters or more: ' : n === 1 ? ' letter: ' : ' letters: ') + (p === 0n ? 'no price; the service fee and gas' : eth(p) + (v == null ? '' : ', ' + pai(v))); li.setAttribute('aria-label', li.title); if (n === at) li.setAttribute('aria-current', 'step'); return li;
  }));
}
const pick = (label) => { const f = $('mx-label'); f.value = label; f.dataset.mine = '1'; f.dispatchEvent(new Event('input', { bubbles: true })); f.focus(); };
async function search() {
  const l = S.view.typed || '', mine = ++S.n, out = $('ms-found'), C = S.ctx; if (!C || !good(l)) { out.replaceChildren(); return; }
  if (!S.names) S.names = settled(C.names()).then((x) => { if (!x) S.names = null; return x; });
  const list = combos(l), [all, asked] = await Promise.all([S.names, settled(C.pub.multicall({ multicallAddress: MULTI, contracts: list.map((c) => ({ address: C.registrar, abi: PRICES, functionName: 'quote', args: [c.label] })) }))]); if (mine !== S.n) return;
  const near = (all || []).filter((x) => x !== l && (x.includes(l) || (x.length > 2 && l.includes(x)))).slice(0, 8), rows = [];
  const line = (word, kids) => { if (kids.length) rows.push(make('p', {}, make('span', { textContent: word }), ...kids)); };
  const priced = (c, i) => { const q = asked && asked[i] && asked[i].status === 'success' ? asked[i].result : null, v = q && inPai(q[1]), free = q && q[0], b = make('button', { type: 'button', className: 'ms-c' + (q && !free ? ' no' : '') }, make('b', { textContent: c.label }), make('small', { textContent: !q ? 'not read' : free ? (q[1] === 0n ? 'free' : v == null ? eth(q[1]) : pai(v)) : q[4] ? 'reserved' : !q[3] ? 'taken' : 'not on sale' })); b.addEventListener('click', () => pick(c.label)); return [c.kind, b]; };
  const made = list.map(priced), of = (k) => made.filter((m) => m[0] === k).map((m) => m[1]);
  line('Exists', near.map((x) => make('a', { className: 'ms-c no', href: 'registrar/profile.html?name=' + encodeURIComponent(x + '.mindx.eth') }, make('b', { textContent: x }), make('small', { textContent: 'see it' }))));
  line('Shorter', of('shorter')); line('Turned round', of('order')); line('Longer', of('longer'));
  const rage = make('button', { type: 'button', className: 'ms-c', id: 'ms-rage' }, make('b', { textContent: 'Search RAGE for “' + l + '”' })); rage.addEventListener('click', () => { if (window.APRage) window.APRage.open(l); }); if (window.APRage) line('Elsewhere', [rage]);
  if (!all) rows.push(make('p', { className: 'tool-msg', textContent: 'The names that exist could not be read just now.' })); out.replaceChildren(...rows); out.dataset.of = l;
}
/** the other way round: a button on the RAGEbar takes the words typed there as a prefix here */
let tries = 0; function fromRage() {
  if (!window.APRage || !window.APRage.button) { if (tries++ < 20) setTimeout(fromRage, 500); return; }   // the bar is loaded by the site's own menu, after the page
  if (S.view.typed && !$('ms-rage')) search();
  window.APRage.button({ id: 'mindx-prefix', label: 'prefix', title: 'Try these words as a prefix under mindx.eth', run: () => { const f = document.querySelector('.ri .ri-q'), v = f ? f.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63) : ''; if (!v) return; if (window.RagebarImmersive) window.RagebarImmersive.close(); pick(v); $('mx-label').scrollIntoView({ block: 'center' }); } });
}

/* ---------- the page's side ---------- */
let later; const draw = () => { if (!S.ctx) return; pills(); drawBill(); drawLadder(); };
/** what mindx-names.js knows about the prefix in hand; typed is what stands in the field */
export function show(view) { const was = S.view.typed; S.view = view; S.busy = !!view.busy; draw(); if (was !== view.typed) { S.n++; const f = $('ms-found'); if (!good(view.typed || '')) f.replaceChildren(); else f.classList.add('old'); clearTimeout(later); later = setTimeout(() => search().then(() => f.classList.remove('old')), 500); } }
export function start(ctx) {
  S.ctx = ctx;
  for (const p of PARTS) { const i = $(box[p.id] || 'ms-' + p.id); i.checked = !off.has(p.id); i.addEventListener('change', () => { if (i.checked) off.delete(p.id); else off.add(p.id); try { sessionStorage.setItem(KEEP, JSON.stringify([...off])); } catch (e) { /* kept while the page is open */ } window.dispatchEvent(new Event('apset')); ctx.changed(); draw(); }); }
  window.addEventListener('apflow', draw); if (document.readyState === 'complete') fromRage(); else window.addEventListener('load', fromRage);
  draw(); read(); setInterval(read, 60000);
}
