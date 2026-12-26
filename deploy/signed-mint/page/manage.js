/* manage.js: the records of a name, for the wallet that holds it. Any .eth name on ENSv2, or a name under one
 * (yourname.mindx.eth): where it resolves, its profile, the permanent page it points at, the wallet's primary name,
 * a resolver of its own, and a transfer. Everything is read from Ethereum for free; each change is tried for free
 * first and then sent by the visitor's wallet. The page holds no key. Addresses: manage.json. */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, encodeAbiParameters, keccak256, concat, stringToHex, toHex, getAddress, isAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
import * as SM from './signed-mint.js';
const { $, el, row, say } = SM;

const BASE_RPC = 'https://mainnet.base.org';
const REG = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function getResolver(string label) view returns (address)', 'function getTokenId(uint256 anyId) view returns (uint256)', 'function getExpiry(uint256 anyId) view returns (uint64)',
  'function setResolver(uint256 anyId, address resolver)', 'function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)', 'function unsafeTransfer(address to, uint256 tokenId, bytes data)']);
const RES = parseAbi(['function addr(bytes32 node) view returns (address)', 'function addr(bytes32 node, uint256 coinType) view returns (bytes)', 'function text(bytes32 node, string key) view returns (string)', 'function contenthash(bytes32 node) view returns (bytes)',
  'function setAddress(bytes name, uint256 coinType, bytes value)', 'function setText(bytes name, string key, string value)', 'function setContenthash(bytes name, bytes hash)', 'function multicall(bytes[] data) returns (bytes[])',
  'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)']);
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)', 'function reverse(bytes lookupAddress, uint256 coinType) view returns (string, address, address)']);
const REV = parseAbi(['function setName(string name) returns (bytes32)']);
const FAC = parseAbi(['function deployProxy(address implementation, uint256 salt, bytes data) returns (address)']);
const ALL_ROLES = BigInt('0x' + '1'.repeat(64));                 // every resolver role and its admin, as the mindx.eth registrar grants
const EVM = 0x80000000n, BASE = EVM | 8453n;                     // ENSIP-11 coin types: the default for every EVM chain, and Base
const TEXTS = [['avatar', 'Picture', 'https://… or ar://…'], ['description', 'Description', ''], ['url', 'Website', 'https://'], ['com.twitter', 'X', 'handle'], ['com.github', 'GitHub', 'handle'], ['email', 'Email', '']];
const ZERO = SM.ZERO, S = { C: null, client: null, N: null, account: null, busy: false };

const labelOk = (s) => /^[a-z0-9-]{1,63}$/.test(s) && !s.startsWith('-') && !s.endsWith('-');
const dns = (name) => concat([...name.split('.').map((l) => concat([toHex(l.length, { size: 1 }), stringToHex(l)])), '0x00']);
const namehash = (name) => name.split('.').reverse().reduce((n, l) => keccak256(concat([n, keccak256(stringToHex(l))])), '0x' + '0'.repeat(64));
const labelId = (l) => BigInt(keccak256(stringToHex(l)));

// ---- the page a name points at (ENSIP-7 content hash): ar://, ipfs://, or the bytes themselves ----
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const hex = (bytes) => '0x' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => new Uint8Array((h.slice(2).match(/../g) || []).map((x) => parseInt(x, 16)));
function b58dec(s) { let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('bad'); n = n * 58n + BigInt(i); } let h = n.toString(16); if (h.length % 2) h = '0' + h; const lead = (s.match(/^1*/) || [''])[0].length; return new Uint8Array([...new Array(lead).fill(0), ...unhex('0x' + h)]); }
function b58enc(b) { let n = BigInt(hex(b)), s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; }
function b32dec(s) { let bits = 0, v = 0; const out = []; for (const c of s) { const i = B32.indexOf(c); if (i < 0) throw new Error('bad'); v = (v << 5) | i; bits += 5; if (bits >= 8) { bits -= 8; out.push((v >> bits) & 255); } } return new Uint8Array(out); }
function b32enc(b) { let bits = 0, v = 0, s = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; s += B32[(v >> bits) & 31]; } } if (bits) s += B32[(v << (5 - bits)) & 31]; return s; }
const b64u = { dec: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), enc: (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
const AR = '0x90b2ca05', IPFS = '0xe301';                          // multicodec arweave-ns (0xb29910) and ipfs-ns (0xe3), as varints
/** text the holder types -> the bytes the resolver stores; '' clears it; throws a sentence when it cannot be read */
export function hashFromText(t) {
  t = t.trim(); if (!t) return '0x';
  if (/^0x([0-9a-fA-F]{2})+$/.test(t)) return t.toLowerCase();
  let m = /^ar:\/\/([A-Za-z0-9_-]{43})$/.exec(t);
  if (m) { const b = b64u.dec(m[1]); if (b.length !== 32) throw new Error('That Arweave id is not 32 bytes.'); return AR + hex(b).slice(2); }
  m = /^ipfs:\/\/([A-Za-z0-9]+)$/.exec(t);
  if (m) { try { const id = m[1], cid = id.startsWith('Qm') ? new Uint8Array([1, 0x70, ...b58dec(id)]) : id.startsWith('b') ? b32dec(id.slice(1)) : null; if (cid && cid[0] === 1) return IPFS + hex(cid).slice(2); } catch (e) { /* said below */ } throw new Error('That IPFS address could not be read. Use a CID starting with Qm or b.'); }
  throw new Error('Write ar://… (an Arweave id of 43 characters), ipfs://…, or leave it empty.');
}
export function hashToText(h) {
  if (!h || h === '0x') return '';
  if (h.startsWith(AR) && h.length === AR.length + 64) return 'ar://' + b64u.enc(unhex('0x' + h.slice(AR.length)));
  if (h.startsWith(IPFS)) { const cid = unhex('0x' + h.slice(IPFS.length)); return 'ipfs://' + (cid[0] === 1 && cid[1] === 0x70 && cid[2] === 0x12 ? b58enc(cid.slice(2)) : 'b' + b32enc(cid)); }
  return h;
}

// ---- reading ----
const through = async (name, abiFn, args) => {   // one record through the Universal Resolver: its answer, or null when there is none
  try { const data = encodeFunctionData({ abi: RES, functionName: abiFn.name, args }); const [out] = await S.client.readContract({ address: S.C.universalResolver, abi: UR, functionName: 'resolve', args: [dns(name), data] }); return decodeFunctionResult({ abi: [abiFn], data: out }); } catch (e) { return null; }
};
const F = { addr: RES.find((f) => f.name === 'addr' && f.inputs.length === 1), addrOf: RES.find((f) => f.name === 'addr' && f.inputs.length === 2), text: RES.find((f) => f.name === 'text'), hash: RES.find((f) => f.name === 'contenthash') };
const evmOf = (b) => (b && b.length === 42 ? getAddress(b) : '');

async function read(name) {
  const C = S.C, parts = name.split('.');
  if (parts.length < 2 || parts.length > 3 || parts[parts.length - 1] !== 'eth' || !parts.every(labelOk)) throw new Error('Write a name such as yourname.mindx.eth, or a .eth name of your own.');
  const label = parts[0], rd = (address, functionName, args) => S.client.readContract({ address, abi: REG, functionName, args });
  let registry = C.ethRegistry;
  if (parts.length === 3) { registry = await rd(C.ethRegistry, 'getSubregistry', [parts[1]]); if (!registry || registry === ZERO) throw new Error(parts.slice(1).join('.') + ' issues no names of its own.'); }
  const owner = await rd(registry, 'findOwner', [label]); if (!owner || owner === ZERO) throw new Error(name + ' is not registered.');
  const node = namehash(name);
  const [resolver, tokenId, expiry, eth, evm, base, hash, ...texts] = await Promise.all([rd(registry, 'getResolver', [label]), rd(registry, 'getTokenId', [labelId(label)]), rd(registry, 'getExpiry', [labelId(label)]).catch(() => 0n),
    through(name, F.addr, [node]), through(name, F.addrOf, [node, EVM]), through(name, F.addrOf, [node, BASE]), through(name, F.hash, [node]), ...TEXTS.map(([k]) => through(name, F.text, [node, k]))]);
  return { name, label, registry, owner: getAddress(owner), resolver, tokenId, expiry, node, eth: eth && eth !== ZERO ? getAddress(eth) : '', evm: evmOf(evm), base: evmOf(base), hash: hash || '0x', texts: Object.fromEntries(TEXTS.map(([k], i) => [k, texts[i] || ''])) };
}
const primaryOf = async (a) => { try { const [n] = await S.client.readContract({ address: S.C.universalResolver, abi: UR, functionName: 'reverse', args: [a, 60n] }); return n || ''; } catch (e) { return ''; } };

// ---- sending: tried for free, then the wallet ----
async function send(to, data, sayAt, what) {
  if (S.busy) return null; S.busy = true;
  try {
    S.account = getAddress(await SM.connect(S.C)); who();
    say(sayAt, 'Trying it for free first…');
    try { await S.client.call({ account: S.account, to, data }); } catch (e) { throw new Error(/0x4b27a133|Unauthorized/i.test(String(e.message) + JSON.stringify(e.cause || '')) ? 'This wallet is not allowed to do that on ' + S.N.name + '. Nothing was sent.' : 'Ethereum refuses this: ' + (e.shortMessage || SM.reason(e)) + ' Nothing was sent.'); }
    say(sayAt, 'Confirm in your wallet: ' + what + '.');
    const hash = await SM.provider().request({ method: 'eth_sendTransaction', params: [{ from: S.account, to, data }] });
    say(sayAt, 'Sent. Waiting for Ethereum…'); const rc = await SM.receipt(S.C, hash);
    if (rc.status !== '0x1') throw new Error('The transaction was reverted. Look it up: ' + S.C.explorer + '/tx/' + hash);
    say(sayAt, ''); const a = el('a', 'Done: ' + what + '. The transaction', { href: S.C.explorer + '/tx/' + hash, target: '_blank', rel: 'noopener' }); sayAt.append(a); sayAt.className = 'tool-msg ok';
    return rc;
  } catch (e) { say(sayAt, e.code === 4001 ? 'You declined it in the wallet. Nothing was sent.' : SM.reason(e), 'bad'); return null; } finally { S.busy = false; }
}

// ---- the page ----
const holds = () => !!S.account && !!S.N && SM.same(S.account, S.N.owner);
function who() { $('mg-wallet').textContent = S.account ? 'Your wallet: ' + S.account + (S.N ? (holds() ? ', the holder of ' + S.N.name : ', which does not hold ' + S.N.name + ': you can read, and Ethereum will refuse changes') : '') : 'Your wallet: not connected'; }

async function show(name) {
  const C = S.C; say($('mg-msg'), 'Reading ' + name + '…'); $('mg-card').hidden = true;
  try { S.N = await read(name); } catch (e) { S.N = null; say($('mg-msg'), e.shortMessage || e.message, 'bad'); return; }
  const N = S.N, rows = $('mg-rows'); rows.textContent = ''; say($('mg-msg'), '');
  $('mg-title').textContent = N.name;
  row(rows, 'Held by', N.owner, C.explorer + '/address/' + N.owner);
  row(rows, 'Resolves to', N.eth || 'nothing yet', N.eth ? C.explorer + '/address/' + N.eth : undefined);
  row(rows, 'Resolver', N.resolver && N.resolver !== ZERO ? N.resolver : 'none', N.resolver && N.resolver !== ZERO ? C.explorer + '/address/' + N.resolver : undefined);
  if (N.expiry) row(rows, 'Registered until', new Date(Number(N.expiry) * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));
  const page = hashToText(N.hash); if (/^ar:\/\//.test(page)) row(rows, 'Permanent page', page, C.gateway + page.slice(5));
  const off = N.eth && !SM.same(N.eth, N.owner);
  say($('mg-verdict'), off ? N.name + ' resolves to a wallet that does not hold it. The holder can change that below.' : N.eth ? N.name + ' resolves to the wallet that holds it.' : N.name + ' resolves to no address yet.', off || !N.eth ? 'bad' : 'ok');
  $('mg-eth').value = N.eth; $('mg-evm').value = N.evm; $('mg-base').value = N.base; $('mg-hash').value = page;
  for (const [k] of TEXTS) $('mg-t-' + k).value = N.texts[k];
  for (const x of document.querySelectorAll('a[href^="names.html"]')) x.setAttribute('href', 'names.html?label=' + encodeURIComponent(N.label));   // a permanent page for this name
  $('mg-to').value = ''; $('mg-confirm').value = ''; for (const i of ['mg-save-say', 'mg-primary-say', 'mg-own-say', 'mg-move-say']) say($(i), '');
  // a page handed over by the names page (?page=ar://…): put in the field, for the holder to save
  const want = new URLSearchParams(location.search).get('page') || '';
  if (want && !S.handed) { S.handed = true; try { if (hashFromText(want) !== (N.hash || '0x').toLowerCase()) { $('mg-hash').value = want; say($('mg-save-say'), 'The page you published is in the Permanent page field. Press Save changes to point ' + N.name + ' at it.'); } } catch (e) { /* not an address this page reads: left out */ } }
  // the agent's own account on Base, handed over by the agents page (?base=0x…)
  const wb = new URLSearchParams(location.search).get('base') || '';
  if (wb && isAddress(wb) && !S.handedBase) { S.handedBase = true; if (!SM.same(wb, N.base || ZERO)) { $('mg-base').value = getAddress(wb); say($('mg-save-say'), 'The agent\u2019s account is in the Base address field. Press Save changes so ' + N.name + ' leads to it on Base.'); } }
  $('mg-card').hidden = false; who(); primary();
  if (!want && !wb) history.replaceState(null, '', '?name=' + encodeURIComponent(N.name));
}
async function primary() {
  const p = $('mg-primary-now'); if (!S.account) { p.textContent = 'Connect the wallet to see the name it shows as.'; return; }
  const n = await primaryOf(S.account); p.textContent = n ? 'This wallet shows as ' + n + ' now.' : 'This wallet shows as no name now.';
}

async function save() {
  const N = S.N, at = $('mg-save-say'), d = dns(N.name), calls = [], said = [];
  try {
    const setA = (id, was, coin, label) => { const v = $(id).value.trim(); if (v && !isAddress(v)) throw new Error(label + ' is not an address.'); if (!SM.same(v || ZERO, was || ZERO)) { calls.push(encodeFunctionData({ abi: RES, functionName: 'setAddress', args: [d, coin, v ? getAddress(v) : '0x'] })); said.push(label); } };
    setA('mg-eth', N.eth, 60n, 'the Ethereum address'); setA('mg-evm', N.evm, EVM, 'the address on every EVM chain'); setA('mg-base', N.base, BASE, 'the Base address');
    for (const [k, label] of TEXTS) { const v = $('mg-t-' + k).value.trim(); if (v !== N.texts[k]) { calls.push(encodeFunctionData({ abi: RES, functionName: 'setText', args: [d, k, v] })); said.push(label.toLowerCase()); } }
    const h = hashFromText($('mg-hash').value); if (h !== (N.hash || '0x').toLowerCase()) { calls.push(encodeFunctionData({ abi: RES, functionName: 'setContenthash', args: [d, h] })); said.push('the permanent page'); }
  } catch (e) { say(at, e.message, 'bad'); return; }
  if (!calls.length) { say(at, 'Nothing was changed.'); return; }
  if (!N.resolver || N.resolver === ZERO) { say(at, N.name + ' has no resolver. Give it one below first.', 'bad'); return; }
  const data = calls.length === 1 ? calls[0] : encodeFunctionData({ abi: RES, functionName: 'multicall', args: [calls] });
  if (await send(N.resolver, data, at, 'save ' + said.join(', ') + ' for ' + N.name)) { const keep = at.cloneNode(true); await show(N.name); $('mg-save-say').replaceWith(keep); }
}
async function setPrimary() {
  const N = S.N, at = $('mg-primary-say');
  try { S.account = getAddress(await SM.connect(S.C)); who(); } catch (e) { say(at, SM.reason(e), 'bad'); return; }
  if (!SM.same(N.eth, S.account)) { say(at, N.name + ' does not resolve to this wallet, so wallets and explorers would not show the name. Set its Ethereum address to this wallet first.', 'bad'); return; }
  if (await send(S.C.reverseRegistrar, encodeFunctionData({ abi: REV, functionName: 'setName', args: [N.name] }), at, 'show this wallet as ' + N.name)) primary();
}
/** a resolver that the holder controls, with the name already resolving to the holder: two transactions */
async function own() {
  const N = S.N, C = S.C, at = $('mg-own-say');
  try { S.account = getAddress(await SM.connect(C)); who(); } catch (e) { say(at, SM.reason(e), 'bad'); return; }
  if (!holds()) { say(at, 'Only the wallet that holds ' + N.name + ' can give it a resolver.', 'bad'); return; }
  const d = dns(N.name), init = encodeFunctionData({ abi: RES, functionName: 'initialize', args: [[{ account: S.account, roleBitmap: ALL_ROLES }], [encodeFunctionData({ abi: RES, functionName: 'setAddress', args: [d, 60n, S.account] }), encodeFunctionData({ abi: RES, functionName: 'setAddress', args: [d, EVM, S.account] })]] });
  let made = null, data = null;
  for (let v = 0n; v < 8n && !made; v++) {   // one resolver per holder and version: the first version that is still free
    const salt = BigInt(keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }], [keccak256(stringToHex('OwnedResolver')), S.account, v])));
    data = encodeFunctionData({ abi: FAC, functionName: 'deployProxy', args: [C.resolverImpl, salt, init] });
    try { const r = await S.client.call({ account: S.account, to: C.verifiableFactory, data }); made = decodeFunctionResult({ abi: FAC, functionName: 'deployProxy', data: r.data }); } catch (e) { /* taken: the next version */ }
  }
  if (!made) { say(at, 'Ethereum would not make a resolver for this wallet. Nothing was sent.', 'bad'); return; }
  if (!(await send(C.verifiableFactory, data, at, 'make a resolver held by this wallet (1 of 2)'))) return;
  if ((await S.client.getCode({ address: made }) || '0x') === '0x') { say(at, 'The resolver is not where it was expected. Stop here.', 'bad'); return; }
  if (await send(N.registry, encodeFunctionData({ abi: REG, functionName: 'setResolver', args: [N.tokenId, made] }), at, 'point ' + N.name + ' at its new resolver (2 of 2)')) { const keep = at.cloneNode(true); await show(N.name); $('mg-own-say').replaceWith(keep); }
}
async function move() {
  const N = S.N, at = $('mg-move-say'), to = $('mg-to').value.trim();
  if (!isAddress(to) || SM.same(to, ZERO)) { say(at, 'Write the wallet that will hold ' + N.name + '.', 'bad'); return; }
  if ($('mg-confirm').value.trim().toLowerCase() !== N.name) { say(at, 'Type ' + N.name + ' to confirm: a transfer cannot be undone by this page.', 'bad'); return; }
  try {
    const here = await S.client.getCode({ address: getAddress(to) }), r = await fetch(BASE_RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [getAddress(to), 'latest'] }) }), there = (await r.json()).result;
    if ((!here || here === '0x') && there && there !== '0x') { say(at, 'Stopped: ' + SM.short(to) + ' is a contract on Base, such as an iNFT\u2019s own account, and nothing on Ethereum. A name sent there could never be moved again. Keep the name in a wallet, and put that account in the Base address field above.', 'bad'); return; }
  } catch (e) { /* Base could not be asked: the holder decides */ }
  try { S.account = getAddress(await SM.connect(S.C)); who(); } catch (e) { say(at, SM.reason(e), 'bad'); return; }
  // ENS's registry refuses the standard send for an ordinary name, which the holder of its parent can still remove; its own unsafeTransfer moves it
  let data = encodeFunctionData({ abi: REG, functionName: 'safeTransferFrom', args: [S.account, getAddress(to), N.tokenId, 1n, '0x'] });
  try { await S.client.call({ account: S.account, to: N.registry, data }); } catch (e) { data = encodeFunctionData({ abi: REG, functionName: 'unsafeTransfer', args: [getAddress(to), N.tokenId, '0x'] }); }
  if (await send(N.registry, data, at, 'transfer ' + N.name + ' to ' + SM.short(to))) { const keep = at.cloneNode(true); await show(N.name); $('mg-move-say').replaceWith(keep); }
}

async function main() {
  S.C = await (await fetch('manage.json')).json();
  const over = (() => { try { return /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? JSON.parse(localStorage.getItem('manageTest') || '{}') : {}; } catch (e) { return {}; } })();
  if (over.rpc) { S.C.rpc = over.rpc; S.C.test = true; }
  S.client = createPublicClient({ transport: http(S.C.rpc, { batch: true }) });
  const box = $('mg-texts'); for (const [k, label, hint] of TEXTS) { const f = el('div', null, { class: 'tool-f' }); f.append(el('label', label, { for: 'mg-t-' + k }), el('input', null, { id: 'mg-t-' + k, placeholder: hint, autocomplete: 'off', spellcheck: 'false', maxlength: '500' })); box.append(f); }
  $('mg-find').addEventListener('submit', (e) => { e.preventDefault(); let n = $('mg-name').value.trim().toLowerCase(); if (n && !n.includes('.')) n += '.' + S.C.defaultParent; if (n) show(n); });
  $('mg-connect').addEventListener('click', async () => { try { S.account = getAddress(await SM.connect(S.C)); who(); primary(); } catch (e) { say($('mg-msg'), SM.reason(e), 'bad'); } });
  $('mg-mine').addEventListener('click', () => { if (S.account) $('mg-eth').value = S.account; else say($('mg-save-say'), 'Connect the wallet first.', 'bad'); });
  $('mg-save').addEventListener('click', save); $('mg-primary').addEventListener('click', setPrimary); $('mg-own').addEventListener('click', own); $('mg-move').addEventListener('click', move);
  const w = SM.provider(); if (w && w.on) w.on('accountsChanged', (a) => { S.account = a && a[0] ? getAddress(a[0]) : null; who(); primary(); });
  const q = new URLSearchParams(location.search).get('name') || (() => { try { return (JSON.parse(sessionStorage.getItem('apFlow') || '{}').name) || ''; } catch (e) { return ''; } })();
  $('mg-state').textContent = 'live on ' + S.C.network; $('mg-state').className = 'tag ok';
  if (q) { $('mg-name').value = q; show(q.toLowerCase()); }
}
if (typeof document !== 'undefined' && document.getElementById('mg-find')) main().catch((e) => { const t = $('mg-state'); if (t) { t.textContent = 'could not start'; t.className = 'tag bad'; } say($('mg-msg'), SM.reason(e), 'bad'); });
