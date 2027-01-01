/* admin.js: the control room of mindx.eth. Reads the minter's settings, every name it made and its reserved labels, and
 * lets each of its three roles (holder, controller, payee) change what the contract allows it to. Every change is tried as a
 * free call first, then signed in the visitor's wallet. Nothing here holds a key. */
import { createPublicClient, http, parseAbi, encodeFunctionData, keccak256, stringToHex, parseEther, formatEther, getAddress, isAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
import * as SM from './signed-mint.js?v=134046c2e8';

export const ABI = parseAbi([
  'function controller() view returns (address)', 'function holder() view returns (address)', 'function payee() view returns (address)', 'function open() view returns (bool)', 'function locked() view returns (bool)',
  'function freeFrom() view returns (uint8)', 'function sovereignFee() view returns (uint256)', 'function minted() view returns (uint256)', 'function prices(uint256) view returns (uint256)',
  'function isSovereign(string label) view returns (bool)', 'function removable(string label) view returns (bool)', 'function available(string label) view returns (bool)', 'function valid(string label) pure returns (bool)',
  'function setOpen(bool o)', 'function setPrices(uint256[9] p)', 'function setFreeFrom(uint8 length)', 'function setSovereignFee(uint256 fee)', 'function reserve(string[] labels, bool on)',
  'function issue(string label, address owner) returns (uint256, address)', 'function remove(string label)', 'function redeem() returns (uint256)', 'function setController(address c)', 'function setPayee(address p)',
  'event Minted(string label, address indexed owner, address indexed payer, address resolver, uint256 tokenId, uint256 price, uint64 expiry)', 'event Reserved(string label, bool reserved)',
  'event Removed(string label, address indexed owner, address indexed by)', 'event Sovereign(string label, address indexed owner, uint256 tokenId, uint256 fee)']);
const REG = parseAbi(['function findOwner(string label) view returns (address)']);
export const LENGTHS = ['1 to 3 characters', '4', '5', '6', '7', '8', '9', '10', '11 and more'];
/** the registrar's four events that change the lists: topic → kind. The label is the first field of each one's data. */
const TOPICS = Object.fromEntries([['Minted(string,address,address,address,uint256,uint256,uint64)', 'minted'], ['Reserved(string,bool)', 'reserved'], ['Removed(string,address,address)', 'removed'], ['Sovereign(string,address,uint256,uint256)', 'sovereign']].map(([s, k]) => [keccak256(stringToHex(s)), k]));
export function readLog(l) {
  const kind = TOPICS[l.topics[0]]; if (!kind) return null;
  const d = l.data.slice(2), word = (i) => BigInt('0x' + d.slice(i * 64, i * 64 + 64)), off = Number(word(0)) * 2, n = Number(BigInt('0x' + d.slice(off, off + 64))), hex = d.slice(off + 64, off + 64 + n * 2);
  const label = new TextDecoder().decode(Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16)));
  return { kind, label, block: Number(l.blockNumber), tx: l.transactionHash, on: kind === 'reserved' ? word(1) === 1n : undefined };
}
const RECENT = 8000n;                                   // blocks the page's node answers events for
const $ = (i) => document.getElementById(i), el = SM.el, say = SM.say, short = SM.short, same = SM.same;
const S = { busy: false, account: null, names: new Map(), reserved: new Set() };

/** every change the page can make, as { to, data }: kept apart so it can be rehearsed without a browser */
export const calls = (registrar) => {
  const c = (functionName, args) => ({ to: registrar, data: encodeFunctionData({ abi: ABI, functionName, args }) });
  return { setOpen: (o) => c('setOpen', [o]), setPrices: (p) => c('setPrices', [p]), setFreeFrom: (n) => c('setFreeFrom', [n]), setSovereignFee: (f) => c('setSovereignFee', [f]), reserve: (labels, on) => c('reserve', [labels, on]),
    issue: (label, owner) => c('issue', [label, owner]), remove: (label) => c('remove', [label]), redeem: () => c('redeem', []), setController: (a) => c('setController', [a]), setPayee: (a) => c('setPayee', [a]) };
};
/** fold the registrar's events, oldest first, into the names it made and the labels it reserves */
export function fold(events, names = new Map(), reserved = new Set()) {
  for (const e of events) {
    if (e.kind === 'minted') { names.set(e.label, { label: e.label, block: e.block, tx: e.tx }); reserved.delete(e.label); }
    else if (e.kind === 'removed') { names.delete(e.label); reserved.add(e.label); }
    else if (e.kind === 'reserved') { if (e.on) reserved.add(e.label); else reserved.delete(e.label); }
  }
  return { names, reserved };
}
/** The operator's rule of 2027-01-01: every priced length costs 0.87 dollars in ETH, sovereign included; names are free from 13 letters,
 *  and the sovereign fee for a free name is the same 0.87 dollars. The contract holds amounts of ETH, so they are worked out at the price of ETH
 *  on the day they are set and their dollar value moves with ETH after that. */
export const LADDER = { usd: '0.87', freeFrom: 13, sovereignUsd: '0.87' };
/** dollars as ETH to six places, at a price of ETH in dollars; null when there is no price to go by */
export const usdToEth = (usd, perEth) => { const u = Math.round(Number(usd) * 100), e = Math.round(Number(perEth) * 100); if (!(u > 0) || !(e > 0)) return null; const micro = (BigInt(u) * 10n ** 6n + BigInt(e) / 2n) / BigInt(e); return formatEther(micro * 10n ** 12n); };
/** what a buyer pays at each length, 1 to `upTo`, from nine prices, the free length and the fee: SovereignNames.priceOf, row by row */
export const buyerRows = (prices, freeFrom, fee, upTo = 14) => Array.from({ length: upTo }, (_, k) => { const n = k + 1, free = !!freeFrom && n >= freeFrom, wei = free ? 0n : prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
  return { n, wei, free, kind: free ? 'bound; sovereign for the fee' : wei ? 'sovereign from the mint' : 'not for sale', fee: free ? fee : 0n }; });
export const ethIn = (s) => { const v = String(s).trim(); if (!/^\d+(\.\d{1,18})?$/.test(v)) throw new Error('Write an amount in ETH, such as 0.001618.'); return parseEther(v); };

const role = () => ({ holder: same(S.account, S.v && S.v.holder), controller: same(S.account, S.v && S.v.controller), payee: same(S.account, S.v && S.v.payee) });
function who() {
  $('ad-wallet').textContent = S.account ? 'Your wallet: ' + S.account : 'Your wallet: not connected'; $('ad-connect').hidden = !!S.account;
  const r = role(), at = $('ad-roles'); at.textContent = '';
  if (!S.account) at.textContent = 'Connect a wallet to see what it may change. Without one, everything here can still be read.';
  else { const have = Object.keys(r).filter((k) => r[k]); if (have.length) { at.append('This wallet is: '); have.forEach((k) => at.append(el('b', k))); at.append(' Controls for other roles are switched off.'); } else at.textContent = 'This wallet holds none of the three roles, so it can read everything and change nothing.'; }
  for (const b of document.querySelectorAll('[data-role]')) { const want = b.dataset.role.split(' '), ok = !!S.account && want.some((k) => r[k]); b.dataset.off = ok ? '' : '1'; b.title = ok ? '' : 'For the ' + want.join(' or the ') + (S.account ? ': this wallet is not it' : ': connect its wallet'); }
  gate();
}
const allowed = (b) => !b.dataset.role || b.dataset.off === '';
async function connect() { try { S.account = getAddress(await SM.connect(S.C)); } catch (e) { say($('ad-roles'), SM.reason(e), 'bad'); return false; } who(); drawNames(); drawReserved(); return true; }

async function send(tx, at, what) {
  if (S.busy) return null;
  if (!S.account && !(await connect())) return null;
  S.busy = true; gate();
  try {
    say(at, 'Trying it for free first…');
    try { await S.pub.call({ account: S.account, to: tx.to, data: tx.data }); } catch (e) { throw new Error('Ethereum refuses this: ' + (e.shortMessage || SM.reason(e)) + ' Nothing was sent.'); }
    say(at, 'Confirm in your wallet: ' + what + '.');
    const hash = await SM.provider().request({ method: 'eth_sendTransaction', params: [{ from: S.account, to: tx.to, data: tx.data }] });
    say(at, 'Sent. Waiting for Ethereum…'); const rc = await SM.receipt(S.C, hash);
    if (rc.status !== '0x1') throw new Error('The transaction was reverted. Look it up: ' + S.C.explorer + '/tx/' + hash);
    say(at, ''); at.append(el('a', '\u2713 Done: ' + what + '. The transaction', { href: S.C.explorer + '/tx/' + hash, target: '_blank', rel: 'noopener' })); at.className = 'tool-msg ok';
    return rc;
  } catch (e) { say(at, e.code === 4001 ? 'You declined it in the wallet. Nothing was sent.' : SM.reason(e), 'bad'); return null; } finally { S.busy = false; gate(); }
}

/* ---------- read ---------- */
async function read() {
  const R = S.C.registrar, rd = (functionName, args = []) => S.pub.readContract({ address: R, abi: ABI, functionName, args });
  const [controller, holder, payee, open, locked, freeFrom, sovereignFee, minted, held, ...prices] = await Promise.all([rd('controller'), rd('holder'), rd('payee'), rd('open'), rd('locked'), rd('freeFrom'), rd('sovereignFee'), rd('minted'),
    S.pub.getBalance({ address: R }), ...LENGTHS.map((_, i) => rd('prices', [BigInt(i)]))]);
  S.v = { controller, holder, payee, open, locked, freeFrom: Number(freeFrom), sovereignFee, minted, held, prices };
  try { S.rate = await SM.paiRate(S.C); } catch (e) { S.rate = null; }
}
const pai = (wei) => S.rate && wei ? ' (' + S.rate.of(wei) + ')' : '';
function draw() {
  const v = S.v, X = S.C.explorer + '/address/', t = $('ad-rows'); t.textContent = '';
  SM.row(t, 'Holder of ' + S.C.parent, v.holder, X + v.holder); SM.row(t, 'Controller', v.controller, X + v.controller); SM.row(t, 'Payee', v.payee, X + v.payee);
  SM.row(t, 'Minter', S.C.registrar, X + S.C.registrar); SM.row(t, 'Names minted', String(v.minted)); SM.row(t, 'Locked to this minter', v.locked ? 'yes: sovereign names are possible' : 'no');
  $('ad-state').textContent = v.open ? 'open' : 'closed'; $('ad-state').className = 'tag ' + (v.open ? 'ok' : 'warn');
  $('ad-open-tag').textContent = v.open ? 'open' : 'closed'; $('ad-open-tag').className = 'tag ' + (v.open ? 'ok' : 'warn'); $('ad-open').textContent = v.open ? 'Close minting' : 'Open minting';
  const m = $('ad-money'); m.textContent = ''; SM.row(m, 'Held by the minter for the payee', formatEther(v.held) + ' ETH' + pai(v.held)); SM.row(m, 'Goes to', v.payee, X + v.payee);
  const box = $('ad-prices');
  if (!box.childElementCount) LENGTHS.forEach((l, i) => { const f = el('div', null, { class: 'tool-f' }); f.append(el('label', l, { for: 'ad-p' + i }), el('input', null, { id: 'ad-p' + i, inputmode: 'decimal', autocomplete: 'off' }), el('span', '', { class: 'opt', id: 'ad-p' + i + '-pai' })); box.append(f); $('ad-p' + i).addEventListener('input', gate); });
  reset();
}
function reset() { const v = S.v; LENGTHS.forEach((_, i) => { $('ad-p' + i).value = formatEther(v.prices[i]); }); $('ad-free').value = String(v.freeFrom); $('ad-sov').value = formatEther(v.sovereignFee); gate(); }
const tryEth = (s) => { try { return ethIn(s); } catch (e) { return null; } };
/** outline what differs from the chain and switch each Save on only when it has something valid to save */
function gate() {
  const v = S.v; if (!v) return; let changed = 0, bad = 0;
  LENGTHS.forEach((_, i) => { const inp = $('ad-p' + i), w = tryEth(inp.value), diff = w === null || w !== v.prices[i]; inp.classList.toggle('changed', diff); if (w === null) bad++; else if (diff) changed++;
    $('ad-p' + i + '-pai').textContent = w === null ? 'not an amount' : (i + 3 >= v.freeFrom && v.freeFrom && i < 8 ? 'free at this length' : w ? pai(w).replace(/[()]/g, '').trim() : 'no price'); });
  const pv = LENGTHS.map((_, i) => tryEth($('ad-p' + i).value)), fv = Number($('ad-free').value.trim()), sv0 = tryEth($('ad-sov').value), tb = $('ad-buyer');
  if (tb) { tb.textContent = ''; if (pv.every((w) => w !== null) && Number.isInteger(fv) && sv0 !== null) for (const r of buyerRows(pv, fv, sv0)) { const tr = el('tr');
    tr.append(el('td', r.n === 14 ? '14 and more' : String(r.n)), el('td', r.free ? 'free: gas and the service fee' : r.wei ? formatEther(r.wei) + ' ETH' : 'no price'), el('td', r.free ? (pai(r.fee).replace(/[()]/g, '').trim() || formatEther(r.fee) + ' ETH') + ' to be sovereign' : pai(r.wei).replace(/[()]/g, '').trim()), el('td', r.kind)); tb.append(tr); } }
  const off = (id, cond) => { const b = $(id); b.disabled = S.busy || cond || !allowed(b); };
  off('ad-prices-save', !changed || bad > 0);
  const fr = $('ad-free').value.trim(), frOk = /^\d{1,3}$/.test(fr) && Number(fr) <= 255, frDiff = !frOk || Number(fr) !== v.freeFrom; $('ad-free').classList.toggle('changed', frDiff); off('ad-free-save', !frOk || !frDiff);
  const sv = tryEth($('ad-sov').value), svDiff = sv === null || sv !== v.sovereignFee; $('ad-sov').classList.toggle('changed', svDiff); off('ad-sov-save', sv === null || !svDiff);
  for (const id of ['ad-open', 'ad-issue', 'ad-res-save', 'ad-ctl-save', 'ad-pay-save']) off(id, false);
  off('ad-redeem', v.held === 0n);
}

/* ---------- names and reserved labels ---------- */
async function history() {
  let seed = { events: [], block: 0 }; try { seed = await (await fetch('admin-names.json', { cache: 'no-cache' })).json(); } catch (e) { /* no record: the recent events only */ }
  let kept = []; try { const k = JSON.parse(localStorage.getItem('adminNames') || 'null'); if (k && k.registrar === S.C.registrar) kept = k.events; } catch (e) { /* none kept */ }
  const head = await S.pub.getBlockNumber(), from = head > RECENT ? head - RECENT : 0n; let fresh = [], gap = false;
  try {
    const logs = await S.pub.getLogs({ address: S.C.registrar, fromBlock: from, toBlock: head });
    for (const l of logs) { const e = readLog(l); if (e) fresh.push(e); }
  } catch (e) { gap = true; }
  const seen = new Set(), all = [];
  for (const e of [...seed.events, ...kept, ...fresh]) { const k = e.tx + e.kind + e.label; if (!seen.has(k)) { seen.add(k); all.push(e); } }
  all.sort((a, b) => a.block - b.block);
  const lastKnown = Math.max(seed.block || 0, ...kept.map((e) => e.block), 0); if (BigInt(lastKnown) < from) gap = true;
  try { localStorage.setItem('adminNames', JSON.stringify({ registrar: S.C.registrar, events: all.filter((e) => e.block > (seed.block || 0)) })); } catch (e) { /* not kept */ }
  const f = fold(all); S.names = f.names; S.reserved = f.reserved;
  S.gap = gap || Number(S.v.minted) !== S.names.size;
}
async function fill(n) {
  const R = S.C.registrar, A = { address: R, abi: ABI, args: [n.label] };
  const [owner, sovereign, removable] = await Promise.all([S.pub.readContract({ address: S.C.registry, abi: REG, functionName: 'findOwner', args: [n.label] }), S.pub.readContract({ ...A, functionName: 'isSovereign' }), S.pub.readContract({ ...A, functionName: 'removable' })]);
  Object.assign(n, { owner, sovereign, removable, read: true });
}
function drawNames() {
  const q = $('ad-filter').value.trim().toLowerCase(), tb = $('ad-names'); tb.textContent = '';
  const list = [...S.names.values()].filter((n) => !q || n.label.includes(q)).sort((a, b) => a.label.localeCompare(b.label));
  $('ad-count').textContent = S.names.size + (S.gap ? ' known' : ''); const r = role();
  for (const n of list) {
    const tr = el('tr'), name = n.label + '.' + S.C.parent, act = el('td');
    tr.append(el('td', name), el('td', n.read ? (n.owner && !same(n.owner, SM.ZERO) ? short(n.owner) : 'nobody') : '…', n.owner ? { title: n.owner } : {}), el('td', !n.read ? '…' : n.sovereign ? 'sovereign' : 'ordinary'), act);
    act.append(el('a', 'Edit records', { href: 'manage.html?name=' + encodeURIComponent(name) }));
    if (n.read && n.removable) { const b = el('button', 'Remove', { type: 'button', class: 'link' }); b.disabled = S.busy || !r.holder; b.title = r.holder ? 'Removes the name and reserves its label' : 'For the holder of ' + S.C.parent; b.addEventListener('click', () => removeName(n)); act.append(b); }
    else if (n.read && n.sovereign) act.append(el('span', 'cannot be removed', { class: 'opt' }));
    tb.append(tr);
  }
  const at = $('ad-names-say');
  if (!list.length && q && SM.validLabel(q) && !S.names.has(q)) { say(at, ''); const b = el('button', 'Look up ' + q + '.' + S.C.parent + ' on the chain', { type: 'button', class: 'link' }); b.addEventListener('click', () => lookup(q)); at.append(b); }
  else say(at, S.gap ? 'The minter says it made ' + S.v.minted + '. This list is built from its events and may miss some: type a whole label above to look one up.' : list.length ? '' : 'No names yet.');
}
async function lookup(label) {
  const at = $('ad-names-say'); say(at, 'Reading…');
  try { const n = { label }; await fill(n); if (!n.owner || same(n.owner, SM.ZERO)) return say(at, label + '.' + S.C.parent + ' is not minted.' + (S.reserved.has(label) ? ' Its label is reserved.' : '')); S.names.set(label, n); drawNames(); } catch (e) { say(at, SM.reason(e), 'bad'); }
}
async function removeName(n) {
  const name = n.label + '.' + S.C.parent, at = $('ad-names-say');
  say(at, ''); const inp = el('input', null, { placeholder: 'type ' + n.label + ' to confirm', spellcheck: 'false', autocomplete: 'off' }), go = el('button', 'Remove ' + name, { type: 'button', class: 'cta alt' }), no = el('button', 'Keep it', { type: 'button', class: 'link' });
  at.append('Removing ' + name + ' takes it from ' + short(n.owner) + ' and reserves the label. It cannot be undone here. ', inp, ' ', go, ' ', no);
  no.addEventListener('click', () => say(at, '')); inp.focus();
  go.addEventListener('click', async () => { if (inp.value.trim().toLowerCase() !== n.label) { inp.classList.add('changed'); return; } if (await send(calls(S.C.registrar).remove(n.label), at, 'remove ' + name)) { const keep = at.cloneNode(true); await refresh(); $('ad-names-say').replaceWith(keep); keep.id = 'ad-names-say'; } });
}
function drawReserved() {
  const box = $('ad-res'); box.textContent = ''; const r = role(); $('ad-res-count').textContent = String(S.reserved.size);
  for (const l of [...S.reserved].sort()) { const s = el('span', l), b = el('button', '\u00d7', { type: 'button', 'aria-label': 'Release ' + l }); b.disabled = S.busy || !r.controller; b.title = r.controller ? 'Release ' + l + ', so anyone can mint it' : 'For the controller';
    b.addEventListener('click', async () => { if (await send(calls(S.C.registrar).reserve([l], false), $('ad-res-say'), 'release the label ' + l)) after('ad-res-say'); }); s.append(b); box.append(s); }
}

/* ---------- actions ---------- */
async function after(id) { const keep = $(id).cloneNode(true); await refresh(); $(id).replaceWith(keep); }
async function refresh() { await read(); draw(); await history(); drawNames(); drawReserved(); who(); await Promise.all([...S.names.values()].map((n) => fill(n).catch(() => {}))); drawNames(); }
function wire() {
  const C = () => calls(S.C.registrar), on = (id, fn) => $(id).addEventListener('click', fn);
  on('ad-connect', connect);
  on('ad-open', async () => { const to = !S.v.open; if (await send(C().setOpen(to), $('ad-open-say'), to ? 'open minting' : 'close minting')) after('ad-open-say'); });
  on('ad-ladder', () => { const e = S.rate && usdToEth(LADDER.usd, S.rate.perEth), f = S.rate && usdToEth(LADDER.sovereignUsd, S.rate.perEth);
    if (!e || !f) return say($('ad-prices-say'), 'The price of ETH could not be read, so nothing was filled in. Try again in a minute.', 'bad');
    LENGTHS.forEach((_, i) => { $('ad-p' + i).value = e; }); $('ad-free').value = String(LADDER.freeFrom); $('ad-sov').value = f; gate();
    say($('ad-prices-say'), 'Filled in, nothing sent: ' + e + ' ETH is ' + LADDER.usd + ' dollars now. Read the table, then press each Save: prices' + (Number($('ad-free').value) !== S.v.freeFrom ? ', the free length' : '') + ' and the sovereign fee are separate signatures.'); });
  on('ad-prices-reset', reset);
  on('ad-prices-save', async () => { let p; try { p = LENGTHS.map((_, i) => ethIn($('ad-p' + i).value)); } catch (e) { return say($('ad-prices-say'), e.message, 'bad'); } const n = p.filter((w, i) => w !== S.v.prices[i]).length; if (await send(C().setPrices(p), $('ad-prices-say'), 'set the prices (' + n + ' changed)')) after('ad-prices-say'); });
  on('ad-free-save', async () => { const n = Number($('ad-free').value.trim()); if (await send(C().setFreeFrom(n), $('ad-fee-say'), n ? 'make names free from ' + n + ' characters' : 'make no length free')) after('ad-fee-say'); });
  on('ad-sov-save', async () => { let f; try { f = ethIn($('ad-sov').value); } catch (e) { return say($('ad-fee-say'), e.message, 'bad'); } if (await send(C().setSovereignFee(f), $('ad-fee-say'), 'set the sovereign fee to ' + formatEther(f) + ' ETH')) after('ad-fee-say'); });
  for (const i of ['ad-free', 'ad-sov']) $(i).addEventListener('input', gate);
  $('ad-filter').addEventListener('input', drawNames);
  on('ad-i-mine', async () => { if (S.account || await connect()) $('ad-i-owner').value = S.account; });
  on('ad-issue', async () => {
    const at = $('ad-issue-say'), label = $('ad-i-label').value.trim().toLowerCase().replace(/\.mindx\.eth$/, ''), owner = $('ad-i-owner').value.trim();
    if (!SM.validLabel(label)) return say(at, 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.', 'bad');
    if (!isAddress(owner) || same(owner, SM.ZERO)) return say(at, 'Write the wallet that will hold ' + label + '.' + S.C.parent + '.', 'bad');
    try { const code = await S.pub.getCode({ address: getAddress(owner) }); if (!code || code === '0x') { const r = await fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [getAddress(owner), 'latest'] }) }), there = (await r.json()).result;
      if (there && there !== '0x') return say(at, 'Stopped: ' + short(owner) + ' is a contract on Base, such as an iNFT\u2019s own account, and nothing on Ethereum. A name issued there could never be moved. Issue it to a wallet.', 'bad'); } } catch (e) { /* Base could not be asked */ }
    if (await send(C().issue(label, getAddress(owner)), at, 'issue ' + label + '.' + S.C.parent + ' to ' + short(owner))) { $('ad-i-label').value = ''; after('ad-issue-say'); }
  });
  on('ad-res-save', async () => { const at = $('ad-res-say'), labels = [...new Set($('ad-res-add').value.toLowerCase().split(/[\s,]+/).filter(Boolean))], bad = labels.filter((l) => !SM.validLabel(l));
    if (!labels.length) return say(at, 'Write one or more labels.', 'bad'); if (bad.length) return say(at, 'Not a label: ' + bad.join(', ') + '.', 'bad');
    const taken = labels.filter((l) => S.names.has(l)), note = taken.length ? ' (' + taken.join(', ') + ' already minted: reserving changes nothing for them)' : '';
    if (await send(C().reserve(labels, true), at, 'reserve ' + labels.join(', ') + note)) { $('ad-res-add').value = ''; after('ad-res-say'); } });
  on('ad-redeem', async () => { if (await send(C().redeem(), $('ad-redeem-say'), 'send ' + formatEther(S.v.held) + ' ETH to the payee, ' + short(S.v.payee))) after('ad-redeem-say'); });
  const hand = (inp, ok, word, at, make, what) => async () => { const a = $(inp).value.trim(); if (!isAddress(a) || same(a, SM.ZERO)) return say($(at), 'Write the new address.', 'bad'); if ($(ok).value.trim().toLowerCase() !== word) return say($(at), 'Type ' + word + ' to confirm.', 'bad');
    if (await send(make(getAddress(a)), $(at), what + short(a))) { $(inp).value = ''; $(ok).value = ''; after(at); } };
  on('ad-ctl-save', hand('ad-ctl', 'ad-ctl-ok', 'controller', 'ad-ctl-say', (a) => C().setController(a), 'hand the controller role to '));
  on('ad-pay-save', hand('ad-pay', 'ad-pay-ok', 'payee', 'ad-pay-say', (a) => C().setPayee(a), 'make the payee '));
  const w = SM.provider(); if (w && w.on) w.on('accountsChanged', (a) => { S.account = a && a[0] ? getAddress(a[0]) : null; who(); drawNames(); drawReserved(); });
}
async function main() {
  try {
    S.C = await SM.config(); const N = await (await fetch('mindx-names.json', { cache: 'no-cache' })).json(); S.C.registry = S.C.registry || N.registry; S.C.registrar = S.C.registrar || N.registrar;
    S.pub = createPublicClient({ transport: http(S.C.rpc, { batch: true }) });
    $('ad-title').textContent = S.C.parent; $('ad-parent').href = 'manage.html?name=' + encodeURIComponent(S.C.parent);
    wire(); await refresh();
    const w = SM.provider(); if (w) { try { const a = await w.request({ method: 'eth_accounts' }); if (a && a[0]) { S.account = getAddress(a[0]); who(); drawNames(); drawReserved(); } } catch (e) { /* not connected */ } }
  } catch (e) { $('ad-state').textContent = 'not read'; $('ad-state').className = 'tag bad'; say($('ad-roles'), 'Ethereum could not be read (' + SM.reason(e) + '). Reload in a moment.', 'bad'); }
}
if (typeof document !== 'undefined' && document.getElementById('ad-rows')) main();
