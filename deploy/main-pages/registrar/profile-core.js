/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* profile-core.js: the profile of an ENS name: read whole in one call, compared, and written. No page code.
 *
 * Reading    ENS's Universal Resolver answers every record at once (its multicall), for names of both ENS versions
 * Writing    call data only: profile.js hands it to the visitor's wallet. Nothing here holds a key or sends anything
 * Who may    is asked of Ethereum: a free trial of the same write from the wallet. Holding a name and being allowed to
 *            change its records are two different things, and a name that changed hands is where they part
 * Names, page addresses and other chains' addresses are read by ENS's own open source (ens-kit.js, ens-kit.txt) */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, encodeAbiParameters, keccak256, concat, stringToHex, toHex, getAddress, isAddress } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';
import { normalize, hashEncode, hashDecode, getCodec, coins } from './ens-kit.js?v=3be6896a1d';

export const ZERO = '0x0000000000000000000000000000000000000000';
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const EVM = 0x80000000;   // ENSIP-11: an EVM chain's coin type is this bit and its chain id; the bit alone is the default for all of them
const REG = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function getResolver(string label) view returns (address)', 'function getTokenId(uint256 anyId) view returns (uint256)', 'function getExpiry(uint256 anyId) view returns (uint64)', 'function setResolver(uint256 anyId, address resolver)']);
const V1 = parseAbi(['function owner(bytes32 node) view returns (address)', 'function resolver(bytes32 node) view returns (address)', 'function ownerOf(uint256 id) view returns (address)', 'function nameExpires(uint256 id) view returns (uint256)',
  'function setText(bytes32 node, string key, string value)', 'function setAddr(bytes32 node, uint256 coinType, bytes value)', 'function setContenthash(bytes32 node, bytes hash)', 'function multicall(bytes[] data) returns (bytes[])']);
const RES = parseAbi(['function text(bytes32 node, string key) view returns (string)', 'function addr(bytes32 node, uint256 coinType) view returns (bytes)', 'function contenthash(bytes32 node) view returns (bytes)', 'function multicall(bytes[] data) view returns (bytes[])']);
const V2 = parseAbi(['function setAddress(bytes name, uint256 coinType, bytes value)', 'function setText(bytes name, string key, string value)', 'function setContenthash(bytes name, bytes hash)', 'function multicall(bytes[] data) returns (bytes[])', 'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)']);
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)', 'function findResolver(bytes name) view returns (address, bytes32, uint256)', 'function reverse(bytes lookupAddress, uint256 coinType) view returns (string, address, address)']);
const FAC = parseAbi(['function deployProxy(address implementation, uint256 salt, bytes data) returns (address)']), REV = parseAbi(['function setName(string name) returns (bytes32)']);
const OURS = parseAbi(['function isSovereign(string label) view returns (bool)']), LIST = parseAbi(['function ownerOf(uint256 id) view returns (address)', 'function tokenURI(uint256 id) view returns (string)']);
const MOVE = parseAbi(['function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)', 'function unsafeTransfer(address to, uint256 tokenId, bytes data)']);
const ALL_ROLES = BigInt('0x' + '1'.repeat(64));   // every role of a resolver, and its admin, as ENS's own app and the mindx.eth registrar grant

/** the text records this page knows: [key, group]. ENSIP-5 and ENSIP-18 (profile), ENSIP-26 (agents), and this site's own */
export const TEXTS = [['alias', 'about'], ['name', 'about'], ['description', 'about'], ['avatar', 'about'], ['header', 'about'], ['url', 'about'], ['location', 'about'], ['timezone', 'about'], ['language', 'about'], ['keywords', 'about'], ['notice', 'about'], ['theme', 'about'],
  ['email', 'links'], ['com.twitter', 'links'], ['com.github', 'links'], ['org.telegram', 'links'], ['com.discord', 'links'], ['com.linkedin', 'links'], ['xyz.farcaster', 'links'], ['primary-contact', 'links'],
  ['agent-context', 'agent'], ['agent-endpoint[web]', 'agent'], ['agent-endpoint[mcp]', 'agent'], ['agent-endpoint[a2a]', 'agent'],
  ['agenticplace.inft', 'site'], ['agenticplace.erc8004', 'site'], ['agenticplace.builds', 'site']];
const evmCoin = (label, chainId) => ({ label, type: chainId === 1 ? 60 : chainId ? EVM + chainId : EVM, evm: true });
export const COINS = { eth: evmCoin('Ethereum', 1), evm: evmCoin('Every other EVM chain', 0), base: evmCoin('Base', 8453), op: evmCoin('OP Mainnet', 10), arb: evmCoin('Arbitrum', 42161), pol: evmCoin('Polygon', 137),
  btc: { label: 'Bitcoin' }, sol: { label: 'Solana' }, algo: { label: 'Algorand' }, hbar: { label: 'Hedera' }, ar: { label: 'Arweave' }, ltc: { label: 'Litecoin' }, doge: { label: 'Dogecoin' }, xrp: { label: 'XRP' }, trx: { label: 'Tron' }, ada: { label: 'Cardano' }, dot: { label: 'Polkadot' }, atom: { label: 'Cosmos' }, near: { label: 'NEAR' } };
for (const k in COINS) if (!COINS[k].evm) { COINS[k].type = Number(coins[k].coinType); COINS[k].coder = coins[k]; }

const bytes = (h) => Uint8Array.from((h.slice(2).match(/../g) || []).map((x) => parseInt(x, 16)));
/** what the holder types → the bytes ENS stores; '' clears it; throws a sentence when it is not such an address */
export function addrIn(k, text) {
  const c = COINS[k], t = (text || '').trim(); if (!t) return '0x';
  if (c.evm) { if (!isAddress(t)) throw new Error('The ' + c.label + ' address is not an address. It is 0x and 40 characters.'); return t.toLowerCase(); }
  try { return toHex(c.coder.decode(t)); } catch (e) { throw new Error('The ' + c.label + ' address could not be read. Check it, letter by letter.'); }
}
export function addrOut(k, hex) { const c = COINS[k]; if (!hex || hex === '0x') return ''; if (c.evm) return hex.length === 42 && !same(hex, ZERO) ? getAddress(hex) : ''; try { return c.coder.encode(bytes(hex)); } catch (e) { return hex; } }

const CODEC = { ipfs: 'ipfs', ipns: 'ipns', ar: 'arweave', bzz: 'swarm', onion3: 'onion3' };
/** the page a name opens (ENSIP-7), as ENS's own content-hash library reads it */
export function pageIn(text) {
  const t = (text || '').trim(); if (!t) return '0x'; const m = /^([a-z0-9]+):\/\/([^/\s]+)\/?$/.exec(t);
  if (!m || !CODEC[m[1]]) throw new Error('The page address must be ipfs://…, ipns://…, ar://… or bzz://…');
  try { const h = hashEncode(CODEC[m[1]], m[2]); return (h.startsWith('0x') ? h : '0x' + h).toLowerCase(); } catch (e) { throw new Error('That page address could not be read. Check the part after ' + m[1] + '://'); }
}
export function pageOut(hex) { if (!hex || hex === '0x') return ''; try { const c = getCodec(hex.slice(2)), s = Object.keys(CODEC).find((k) => CODEC[k] === c); return s ? s + '://' + hashDecode(hex.slice(2)) : hex; } catch (e) { return hex; } }

/** ENSIP-18's theme: background,text,accent,accent text,border. null when unreadable, or when the contrast is under 4.5 to 1 */
export function themeOf(text) {
  const p = (text || '').split(',').map((x) => x.trim().replace(/^#/, '')); if (p.length > 5 || !p[0] || !p[1] || p.some((x) => x && !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x))) return null;
  const full = p.map((x) => (x.length === 3 ? [...x].map((c) => c + c).join('') : x)), lum = (h) => { const [r, g, b] = h.match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  if (ratio(full[0], full[1]) < 4.5 || (full[2] && full[3] && ratio(full[2], full[3]) < 4.5)) return null;
  const [background, ink, accent, accentInk, border] = full.map((x) => (x ? '#' + x.toLowerCase() : '')); return { background, ink, accent: accent || '', accentInk: accentInk || '', border: border || '' };
}
/** what is wrong with a text record, or '' */
export function wrong(key, v) {
  if (!v) return '';
  if (new TextEncoder().encode(v).length > 4000) return 'That is too long for a record.';
  if (key === 'description' && [...v].length > 160) return 'A description is at most 160 characters (ENSIP-18). This one is ' + [...v].length + '.';
  if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'That is not an email address.';
  if ((key === 'url' || /^agent-endpoint/.test(key)) && !/^(https?|ipfs|ar):\/\/\S+$/.test(v)) return 'Write the whole link, starting with https://';
  if ((key === 'avatar' || key === 'header') && !/^(https:\/\/|ipfs:\/\/|ar:\/\/|data:image\/|eip155:)\S+$/.test(v)) return 'Write https://…, ipfs://…, ar://… or eip155:… for an NFT you hold.';
  if (key === 'language' && !/^[a-z]{2}$/.test(v)) return 'Write the two letters of the language, such as en.';
  if (key === 'timezone') { try { new Intl.DateTimeFormat('en', { timeZone: v }); } catch (e) { return 'Write a time zone such as Europe/Paris.'; } }
  if (key === 'theme' && !themeOf(v)) return 'Those colours cannot be used: text must stand out from its background by at least 4.5 to 1.';
  if (/^(com|org|xyz)\./.test(key) && /^@|\/|\s/.test(v)) return 'Write the name alone, without @ and without the link.';
  return '';
}

export function profiler(C) {
  const client = createPublicClient({ transport: http(C.rpc, { batch: true, retryCount: 2 }) });
  const view = (address, abi, functionName, args) => client.readContract({ address, abi, functionName, args });
  const lh = (l) => keccak256(stringToHex(l)), node = (n) => n.split('.').reverse().reduce((h, l) => keccak256(concat([h, lh(l)])), '0x' + '0'.repeat(64));
  const dns = (n) => concat([...n.split('.').map((l) => { const b = stringToHex(l), k = (b.length - 2) / 2; if (k > 255 || !k) throw new Error('That is not a name.'); return concat([toHex(k, { size: 1 }), b]); }), '0x00']);
  const silent = (e) => /revert|0x[0-9a-f]{8}\b|returned no data/i.test(String((e && e.shortMessage) || '') + String((e && e.message) || ''));   // the contract said no, as opposed to a node that did not answer
  const or = (p, v) => p.catch((e) => { if (silent(e)) return v; throw e; });

  /** a name as ENS writes it (ENSIP-15), or a sentence saying why not */
  function clean(text) {
    let t = (text || '').trim().replace(/^https?:\/\/(app|explorer)\.ens\.domains\//i, '').replace(/[/?#].*$/, ''); if (!t) throw new Error('Write a name, such as mindx.eth.'); if (!t.includes('.')) t += '.' + C.defaultParent;   // this is the office of mindx.eth: a bare name is one of its own
    try { t = normalize(t); } catch (e) { throw new Error('ENS does not allow that name: ' + String(e.message).replace(/["‎]/g, '').slice(0, 120)); }
    if (!t.endsWith('.eth')) throw new Error('This page reads names ending in .eth.'); return t;
  }
  /** where a name is kept, and who holds it: ENS's second version first, then the first */
  async function place(name) {
    const p = name.split('.').slice(0, -1).reverse(), label = p[p.length - 1]; let registry = C.ethRegistry;
    for (let i = 0; i < p.length - 1 && registry !== ZERO; i++) registry = await or(view(registry, REG, 'getSubregistry', [p[i]]), ZERO);
    const owner = registry === ZERO ? ZERO : await or(view(registry, REG, 'findOwner', [label]), ZERO);
    if (owner !== ZERO) {
      const id = BigInt(lh(label)), [tokenId, expiry, resolver] = await Promise.all([view(registry, REG, 'getTokenId', [id]), or(view(registry, REG, 'getExpiry', [id]), 0n), or(view(registry, REG, 'getResolver', [label]), ZERO)]);
      return { version: 2, owner: getAddress(owner), registry, tokenId, expiry: Number(expiry), resolver };
    }
    const h = node(name), id = BigInt(lh(label)); let [who, resolver, expiry] = await Promise.all([p.length === 1 ? or(view(C.v1.registrar, V1, 'ownerOf', [id]), ZERO) : or(view(C.v1.registry, V1, 'owner', [h]), ZERO), or(view(C.v1.registry, V1, 'resolver', [h]), ZERO), p.length === 1 ? or(view(C.v1.registrar, V1, 'nameExpires', [id]), 0n) : 0n]);
    if (same(who, C.v1.wrapper)) who = await or(view(C.v1.wrapper, V1, 'ownerOf', [BigInt(h)]), ZERO);
    return { version: 1, owner: who === ZERO ? '' : getAddress(who), expiry: Number(expiry), resolver };
  }
  /** the whole profile: { name, owner, version, resolver, expiry, texts, addrs, page } */
  async function read(name, extra = []) {
    const h = node(name), keys = [...new Set([...TEXTS.map(([k]) => k), ...extra])], ck = Object.keys(COINS);
    const calls = [...keys.map((k) => encodeFunctionData({ abi: RES, functionName: 'text', args: [h, k] })), ...ck.map((k) => encodeFunctionData({ abi: RES, functionName: 'addr', args: [h, BigInt(COINS[k].type)] })), encodeFunctionData({ abi: RES, functionName: 'contenthash', args: [h] })];
    const [at, got] = await Promise.all([place(name), or(view(C.universalResolver, UR, 'resolve', [dns(name), encodeFunctionData({ abi: RES, functionName: 'multicall', args: [calls] })]).then(([out]) => decodeFunctionResult({ abi: RES, functionName: 'multicall', data: out })), null)]);
    const un = (i, functionName, none) => { try { return got && got[i] && got[i] !== '0x' ? decodeFunctionResult({ abi: RES, functionName, data: got[i] }) : none; } catch (e) { return none; } };
    return { name, node: h, ...at, answers: !!got, texts: Object.fromEntries(keys.map((k, i) => [k, un(i, 'text', '')])), addrs: Object.fromEntries(ck.map((k, i) => { const b = un(keys.length + i, 'addr', '0x'); return [k, COINS[k].evm && same(b, ZERO) ? '0x' : b.toLowerCase()]; })), page: un(calls.length - 1, 'contenthash', '0x').toLowerCase() };
  }

  // ---- writing: the calls, in the words of the resolver that will take them ----
  const say = { 2: (P) => { const d = dns(P.name); return { text: (k, v) => encodeFunctionData({ abi: V2, functionName: 'setText', args: [d, k, v] }), addr: (k, b) => encodeFunctionData({ abi: V2, functionName: 'setAddress', args: [d, BigInt(COINS[k].type), b] }), page: (b) => encodeFunctionData({ abi: V2, functionName: 'setContenthash', args: [d, b] }) }; },
    1: (P) => ({ text: (k, v) => encodeFunctionData({ abi: V1, functionName: 'setText', args: [P.node, k, v] }), addr: (k, b) => encodeFunctionData({ abi: V1, functionName: 'setAddr', args: [P.node, BigInt(COINS[k].type), b] }), page: (b) => encodeFunctionData({ abi: V1, functionName: 'setContenthash', args: [P.node, b] }) }) };
  /** what differs between a profile and what is wanted: [[kind, key, value]] */
  function changes(P, want) {
    const out = [];
    for (const k in want.texts) if (want.texts[k] !== (P.texts[k] || '')) out.push(['text', k, want.texts[k]]);
    for (const k in want.addrs) if (want.addrs[k] !== (P.addrs[k] || '0x')) out.push(['addr', k, want.addrs[k]]);
    if (want.page !== undefined && want.page !== P.page) out.push(['page', '', want.page]);
    return out;
  }
  const calls = (P, form, list) => { const s = say[form](P); return list.map(([kind, k, v]) => (kind === 'page' ? s.page(v) : s[kind](k, v))); };
  const write = (P, form, list) => { const c = calls(P, form, list); return { to: P.resolver, data: c.length === 1 ? c[0] : encodeFunctionData({ abi: V2, functionName: 'multicall', args: [c] }) }; };
  /** the form of call this wallet may change the records with, asked of Ethereum by a free trial; 0 when it may not */
  async function may(P, wallet) {
    if (!P.resolver || P.resolver === ZERO || ((await client.getCode({ address: P.resolver })) || '0x') === '0x') return 0;
    for (const form of P.version === 2 ? [2, 1] : [1]) if (await or(client.call({ account: wallet, ...write(P, form, [['text', 'description', P.texts.description || '']]) }).then(() => true), false)) return form;
    return 0;
  }
  /** the free trial. A call that pays an exact fee is run at the block's real base fee, which that fee depends on: a fee cap makes the
   *  node do so, and a made-up balance keeps the cap from failing it. Then it answers how much gas to allow, a fifth above the estimate */
  async function trial(wallet, { to, data, value }) {
    if (!value) return client.call({ account: wallet, to, data }); const cap = { maxFeePerGas: ((await client.getBlock()).baseFeePerGas || 0n) * 2n + 10n ** 9n, stateOverride: [{ address: wallet, balance: 10n ** 21n }] };
    await client.call({ account: wallet, to, data, value, gas: 2000000n, ...cap }); return client.estimateGas({ account: wallet, to, data, value, ...cap }).then((g) => g * 12n / 10n, () => 1200000n);
  }

  /** a resolver of the holder's own, born with every record this page can read. The addresses that led to the wallet the
   *  name used to resolve to now lead to the holder. → { make, resolver, point, moved } : two transactions */
  /** to: who will control it, the holder unless the name is being handed over. all: the profile and the other addresses go along;
   *  without it a new holder starts clean, and nobody pays the wallet that had the name before */
  async function fresh(P, wallet, to = wallet, all = true) {
    if (P.version !== 2 || !same(P.owner, wallet)) throw new Error('Only the wallet that holds ' + P.name + ' can give it a resolver.');
    const old = P.addrs.eth, next = to.toLowerCase(), list = [['addr', 'eth', next]], moved = [];
    if (all) for (const k in P.addrs) { if (k === 'eth' || P.addrs[k] === '0x') continue; const mine = COINS[k].evm && (same(P.addrs[k], old) || same(P.addrs[k], P.owner)); if (mine) moved.push(COINS[k].label); list.push(['addr', k, mine ? next : P.addrs[k]]); }
    if (!all || P.addrs.evm === '0x') list.push(['addr', 'evm', next]);
    if (all) for (const k in P.texts) if (P.texts[k]) list.push(['text', k, P.texts[k]]);
    if (all && P.page !== '0x') list.push(['page', '', P.page]);
    const init = encodeFunctionData({ abi: V2, functionName: 'initialize', args: [[{ account: to, roleBitmap: ALL_ROLES }], calls(P, 2, list)] });
    for (let v = 0n; v < 12n; v++) {   // one resolver for each holder and number: the first number still free
      const salt = BigInt(keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }], [keccak256(stringToHex('OwnedResolver')), wallet, v]))), make = { to: C.verifiableFactory, data: encodeFunctionData({ abi: FAC, functionName: 'deployProxy', args: [C.resolverImpl, salt, init] }) };
      const r = await or(trial(wallet, make), null); if (!r || !r.data) continue;
      const resolver = getAddress(decodeFunctionResult({ abi: FAC, functionName: 'deployProxy', data: r.data }));
      return { make, resolver, point: { to: P.registry, data: encodeFunctionData({ abi: REG, functionName: 'setResolver', args: [P.tokenId, resolver] }) }, moved, carried: list.length };
    }
    throw new Error('Ethereum would not make a resolver for this wallet. Nothing was sent.');
  }
  /** the token itself. ENS's registry refuses the standard send for an ordinary name, because someone (here the holder of
   *  mindx.eth) may still remove it; its own unsafeTransfer moves it all the same. The standard one is used where it is allowed */
  async function give(P, to) {
    if (P.version !== 2 || !P.owner) throw new Error(P.name + ' cannot be sent from here.'); const ways = [['safeTransferFrom', [P.owner, to, P.tokenId, 1n, '0x']], ['unsafeTransfer', [to, P.tokenId, '0x']]]; let why;
    for (const [functionName, args] of ways) { const tx = { to: P.registry, data: encodeFunctionData({ abi: MOVE, functionName, args }), standard: functionName === 'safeTransferFrom' }; try { await trial(P.owner, tx); return tx; } catch (e) { why = e; } } throw why;
  }
  /** a contract on Base that is nothing on Ethereum, such as an iNFT's own account: a name sent there could never move again */
  async function deadEnd(to) { const at = (c) => c.getCode({ address: to }), [here, there] = await Promise.all([at(client), at(lists[8453] = lists[8453] || createPublicClient({ transport: http(C.agents.chains[8453].rpc, { retryCount: 2 }) }))]); return (!here || here === '0x') && !!there && there !== '0x' && !there.startsWith('0xef0100'); }
  /** one text record of a name, for a key this page does not know beforehand */
  const text = async (name, key) => { const r = await or(view(C.universalResolver, UR, 'resolve', [dns(name), encodeFunctionData({ abi: RES, functionName: 'text', args: [node(name), key] })]), null); return r && r[0] !== '0x' ? decodeFunctionResult({ abi: RES, functionName: 'text', data: r[0] }) : ''; };
  /** a name issued by this office: 'sovereign' (nobody can remove it) or 'ordinary' (the holder of mindx.eth can); '' for any other name */
  async function kind(P) { if (P.version !== 2 || !same(P.registry, C.registrar.registry)) return ''; return (await view(C.registrar.address, OURS, 'isSovereign', [P.name.split('.')[0]])) ? 'sovereign' : 'ordinary'; }
  /** can anyone but the holder take the name away, while it stays registered? true: nobody. false: somebody. null: not known here.
   *  A .eth name on ENS's own registry: read from it on 2026-12-26, nobody holds the power to remove, redirect or move one, and nobody can
   *  be given it (ENS keeps the powers to sell names and to renew them). It is asked again here for ENS's own wallet, the only one with powers there. */
  const NOBODY = parseAbi(['function hasRootRoles(uint256, address) view returns (bool)']);
  async function sovereign(P) {
    if (P.version !== 2) return null; const k = await kind(P); if (k) return k === 'sovereign'; if (!same(P.registry, C.ethRegistry)) return null;
    const powers = [12n, 20n, 24n, 28n].flatMap((b) => [1n << b, 1n << (b + 128n)]), held = await Promise.all(powers.map((x) => view(C.ethRegistry, NOBODY, 'hasRootRoles', [x, C.ensDao]))); return held.some(Boolean) ? null : true;
  }
  /** a name long enough to be free (13 characters today), asked of the registrar */
  const gratis = (P) => view(C.registrar.address, parseAbi(['function isGratis(string) view returns (bool)']), 'isGratis', [P.name.split('.')[0]]);
  const shownAs = async (wallet) => { const r = await or(view(C.universalResolver, UR, 'reverse', [wallet, 60n]), ['']); return r[0] || ''; };
  const showAs = (name) => ({ to: C.reverseRegistrar, data: encodeFunctionData({ abi: REV, functionName: 'setName', args: [name] }) });

  /** code at an address on Ethereum (1) or Base (8453). A wallet with EIP-7702 code is still a wallet */
  const on = (chain) => (Number(chain) === 1 ? client : (lists[chain] = lists[chain] || createPublicClient({ transport: http(C.agents.chains[chain].rpc, { retryCount: 2 }) })));
  const codeAt = async (chain, address) => { const c = await on(chain).getCode({ address }); return !!c && c !== '0x' && !c.startsWith('0xef0100'); };
  /** who holds an ERC-721 token named by a record; '' when there is no such token */
  async function tokenHolder(r) { if (!C.agents.chains[r.chain]) throw new Error('This page does not read chain ' + r.chain + '.'); const o = await or(on(r.chain).readContract({ address: r.contract, abi: LIST, functionName: 'ownerOf', args: [BigInt(r.id)] }), ''); return o ? getAddress(o) : ''; }

  // ---- a picture, kept by ENS's own free service (github.com/ensdomains/ens-avatar-worker, MIT) ----
  const imageAt = (name, kind) => C.services.upload + encodeURIComponent(name) + (kind === 'header' ? '/h' : '');
  /** what the wallet signs so that the service takes the picture: free, and it allows this one picture only, for an hour */
  async function picture(name, kind, dataURL, now = Date.now()) {
    const raw = Uint8Array.from(atob(dataURL.split(',')[1]), (c) => c.charCodeAt(0)), hash = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', raw))), expiry = String(now + 3600000);
    return { expiry, typed: { domain: { name: 'Ethereum Name Service', version: '1' }, primaryType: 'Upload', types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }], Upload: ['upload', 'expiry', 'name', 'hash'].map((n) => ({ name: n, type: 'string' })) }, message: { upload: kind, expiry, name, hash } } };
  }
  async function upload(name, kind, dataURL, expiry, sig, wallet) {
    let r; try { r = await fetch(imageAt(name, kind), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiry, dataURL, sig, unverifiedAddress: wallet }) }); } catch (e) { throw new Error('ENS’s picture service did not answer this page. Paste the link of a picture instead.'); }
    if (!r.ok) { const t = (await r.text()).slice(0, 160); const e = new Error('ENS’s picture service refused it: ' + (t || r.status)); e.status = r.status; throw e; }
    return imageAt(name, kind);
  }
  // ---- ERC-8004: the public list of agents ----
  const lists = {};
  /** ENSIP-25's key: the holder of the name says that this listing is the name's agent */
  const listingKey = (chain, id) => { let c = Number(chain).toString(16); if (c.length % 2) c = '0' + c; return 'agent-registration[0x00010000' + (c.length / 2).toString(16).padStart(2, '0') + c + '14' + C.agents.registry.slice(2).toLowerCase() + '][' + id + ']'; };
  const listingRef = (chain, id) => 'eip155:' + chain + '/erc721:' + C.agents.registry + '/' + id;
  const refOf = (v) => { const m = /^eip155:(\d+)\/erc721:(0x[0-9a-fA-F]{40})\/(\d+)$/.exec(v || ''); return m ? { chain: m[1], contract: m[2], id: m[3] } : null; };
  /** what a listing's file says, only the parts used here, as plain text */
  function fileOf(j) {
    if (!j || typeof j !== 'object') return null; const s = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n) : ''), list = (Array.isArray(j.services) ? j.services : Array.isArray(j.endpoints) ? j.endpoints : []).slice(0, 50), at = (n) => { const x = list.find((y) => y && String(y.name).toLowerCase() === n); return x ? s(x.endpoint, 400) : ''; };
    return { name: s(j.name, 120), description: s(j.description, 2000), image: s(j.image, 1000), ens: at('ens').toLowerCase(), web: at('web'), mcp: at('mcp'), a2a: at('a2a'), email: at('email') };
  }
  async function listing(chain, id) {
    const X = C.agents.chains[chain]; if (!X || !/^\d{1,20}$/.test(id)) throw new Error('An agentId is a whole number.');
    const c = lists[chain] = lists[chain] || createPublicClient({ transport: http(X.rpc, { retryCount: 2 }) }), ask = (functionName) => c.readContract({ address: C.agents.registry, abi: LIST, functionName, args: [BigInt(id)] });
    const owner = await or(ask('ownerOf'), null); if (!owner) throw new Error('There is no agentId ' + id + ' on ' + X.name + '.');
    const uri = await or(ask('tokenURI'), ''), m = /^data:application\/json;base64,([A-Za-z0-9+/=]+)$/.exec(uri); let file = null; if (m) try { file = fileOf(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (x) => x.charCodeAt(0))))); } catch (e) { file = null; }
    return { chain: String(chain), id: String(id), owner: getAddress(owner), uri, onChain: !!m, file };
  }
  /** a file kept on a web host or IPFS: read only when the visitor asks for it */
  async function fetchFile(uri) {
    const u = /^ipfs:\/\//.test(uri) ? 'https://ipfs.io/ipfs/' + uri.slice(7) : uri; if (!/^https:\/\//.test(u)) throw new Error('Its file is not at an address this page can read.');
    let r; try { r = await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); } catch (e) { throw new Error('The host of its file did not answer this page.'); }
    if (!r.ok) throw new Error('The host of its file answered ' + r.status + '.'); const t = await r.text(); if (t.length > 200000) throw new Error('Its file is too large.'); let f = null; try { f = fileOf(JSON.parse(t)); } catch (e) { /* said below */ } if (!f) throw new Error('Its file is not a list entry.'); return f;
  }
  return { give, deadEnd, text, kind, sovereign, gratis, listing, fetchFile, listingKey, listingRef, refOf, client, clean, read, changes, write, may, trial, fresh, shownAs, showAs, picture, upload, imageAt, dns, node, hash: lh, codeAt, tokenHolder };
}
