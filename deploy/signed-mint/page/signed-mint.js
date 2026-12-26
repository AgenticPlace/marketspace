/* signed-mint.js: what the signing tool (sign.html) and the client page (signed.html) share.
 *
 * A quote is seven fields: label, owner, sovereign, token, amount, deadline, salt. The holder of mindx.eth signs it
 * as EIP-712 typed data for the SignedMint contract (ens/contracts/src/signed_mint.sol); the client sends it, with the
 * signature and the fee, in one transaction to that contract. Nothing here holds a key or sends anything by itself:
 * the wallet signs and sends. No library: the call data is written out, and checked against the contract in
 * agent/test/run/signed-mint-rehearsal.mjs. */

export const SEL = {
  mint: '0x6a0a78cf', hashOf: '0x1c2fd6eb', used: '0xb07c411f', mintDelegated: '0x1ae45621', hashOfDelegation: '0x2d299426', phiFee: '0x92891f8c', least: '0x6093a5f4', epochOf: '0x582805d9', revokeAll: '0xa340fff4',                       // SignedMint
  quote: '0x088f0dc2', priceOf: '0xab9a78df', serviceFee: '0x8abdf5aa', sovereignFee: '0xb662f903', holder: '0xe534155d', payee: '0xae90b213',   // registrar
  findOwner: '0x63560a8e',                                                           // registry
  allowance: '0xdd62ed3e', approve: '0x095ea7b3', balanceOf: '0x70a08231',           // ERC-20
};
/** what a refusal means, by the four bytes the contracts answer with */
export const WHY = {
  '0x203d82d8': 'The quote has expired. Ask mindX for a new one.',
  '0x31a496a3': 'This quote was already used.',
  '0x5cd5d233': 'The signature is not the mindx.eth holder\u2019s for this quote.',
  '0x788a686f': 'The payment sent is not the amount in the quote.',
  '0x949ce241': 'The quote is below the least fee for this name now: the registrar\u2019s price and the PHIfee on the gas. Ask mindX for a new one.',
  '0x5cc96d38': 'The contract holds too little ETH to pay the registrar for a token-paid mint. mindX has to top it up.',
  '0x90b8ec18': 'The token transfer was refused: check the balance and the approval.',
  '0x9ccd6d76': 'The delegation is not signed by the holder of mindx.eth.',
  '0x9a8d44a4': 'The delegation of the key that signed this quote has ended or was revoked. Ask mindX for a new quote.',
  '0x4e7e2916': 'The fee is below the floor the holder set for the delegated key (price, PHIfee on the gas, and markup), or that key may not quote this token.',
  '0x7623fb52': 'Only the holder of mindx.eth can do that.',
  '0x1cdde67b': 'Minting under mindx.eth is closed.',
  '0x7b2002ce': 'That name is already taken.',
  '0x6fc70753': 'That name is not valid: lowercase letters, digits and hyphens.',
  '0x73cb018f': 'That owner address cannot hold a name.',
  '0x0a858f85': 'That name is reserved and is not sold.',
  '0xc149905d': 'A name of that length has no price.',
  '0x1834e265': 'mindx.eth is not locked to its registry, so priced names are not sold.',
};

export const ZERO = '0x0000000000000000000000000000000000000000';
export const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const short = (a) => a.slice(0, 6) + '\u2026' + a.slice(-4);
export const validLabel = (s) => /^[a-z0-9-]{1,63}$/.test(s) && !s.startsWith('-') && !s.endsWith('-');

const word = (v) => BigInt(v).toString(16).padStart(64, '0');
const addr = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const utf8 = (s) => [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, '0')).join('');
const padR = (h) => h.padEnd(Math.ceil(h.length / 64) * 64, '0');

/** call data for f(string) */
export const withString = (sel, s) => { const h = utf8(s); return sel + word(32) + word(h.length / 2) + padR(h); };
/** call data for f(address) and f(address,address) */
export const withAddrs = (sel, ...a) => sel + a.map(addr).join('');
/** approve(spender, amount) */
export const approveData = (spender, amount) => SEL.approve + addr(spender) + word(amount);

/** the quote as the contract's tuple: seven head words, then the label */
function tuple(q) {
  const lab = utf8(q.label);
  return word(0xe0) + addr(q.owner) + word(q.sovereign ? 1 : 0) + addr(q.token) + word(q.amount) + word(q.deadline) + word(q.salt) + word(lab.length / 2) + padR(lab);
}
/** hashOf(Quote): the hash the holder signs, asked of the contract itself */
export const hashOfData = (q) => SEL.hashOf + word(32) + tuple(q);
/** mint(Quote, bytes signature) */
export function mintData(q, signature) {
  const t = tuple(q), s = signature.slice(2);
  return SEL.mint + word(0x40) + word(0x40 + t.length / 2) + t + word(s.length / 2) + padR(s);
}

/* ---- the delegated quote key: the holder signs once that another key signs quotes ---- */
/** a delegation, checked field by field */
export function cleanDelegation(d) {
  if (!d || typeof d !== 'object') throw new Error('That is not a delegation.');
  if (!isAddr(d.key) || same(d.key, ZERO)) throw new Error('The delegation\u2019s key is not an address.');
  if (!isAddr(d.token)) throw new Error('The delegation\u2019s token is not an address.');
  const out = { key: d.key, token: d.token };
  for (const k of ['until', 'epoch', 'tokenPerEth', 'markupBps']) { if (!/^\d{1,78}$/.test(String(d[k]))) throw new Error('The delegation\u2019s ' + k + ' is not a number.'); out[k] = String(d[k]); }
  return out;
}
const dWords = (d) => addr(d.key) + word(d.until) + word(d.epoch) + addr(d.token) + word(d.tokenPerEth) + word(d.markupBps);
/** hashOfDelegation(Delegation) */
export const hashOfDelegationData = (d) => SEL.hashOfDelegation + dWords(d);
/** mintDelegated(Quote, bytes signature, Delegation, bytes grant): nine head words, then the quote, the signature, the grant */
export function mintDelegatedData(q, signature, d, grant) {
  const t = tuple(q), s = signature.slice(2), g = grant.slice(2), sBody = word(s.length / 2) + padR(s);
  return SEL.mintDelegated + word(0x120) + word(0x120 + t.length / 2) + dWords(d) + word(0x120 + t.length / 2 + sBody.length / 2) + t + sBody + word(g.length / 2) + padR(g);
}
/** the call data for a package: the holder's own quote, or a delegated key's */
export const mintCall = (p) => (p.delegation ? mintDelegatedData(p.quote, p.signature, p.delegation, p.grant) : mintData(p.quote, p.signature));
/** least(label, sovereign): the registrar's take and the PHIfee on the gas, asked of the contract */
export const leastData = (label, sovereign) => { const h = utf8(label); return SEL.least + word(0x40) + word(sovereign ? 1 : 0) + word(h.length / 2) + padR(h); };
/** the least fee in ETH a delegated key may quote: `least` from the contract and the markup on what the registrar takes (`paid`) */
export const floorEth = (d, least, paid) => BigInt(least) + BigInt(paid) * BigInt(d.markupBps) / 10000n;
/** the same in the delegation's token */
export const floorToken = (d, least, paid) => (floorEth(d, least, paid) * BigInt(d.tokenPerEth) + 10n ** 18n - 1n) / 10n ** 18n;
export function delegationTyped(chainId, gate, d) {
  return {
    types: {
      EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
      Delegation: [{ name: 'key', type: 'address' }, { name: 'until', type: 'uint256' }, { name: 'epoch', type: 'uint256' }, { name: 'token', type: 'address' }, { name: 'tokenPerEth', type: 'uint256' }, { name: 'markupBps', type: 'uint256' }],
    },
    primaryType: 'Delegation',
    domain: { name: 'SignedMint', version: '1', chainId, verifyingContract: gate },
    message: { key: d.key, until: String(d.until), epoch: String(d.epoch), token: d.token, tokenPerEth: String(d.tokenPerEth), markupBps: String(d.markupBps) },
  };
}
const SIG = /^0x([0-9a-fA-F]{2}){1,2048}$/;
/** the delegation as the holder hands it to whoever runs the quote key: public, it carries no key */
export function readDelegation(text, C) {
  let j; try { j = JSON.parse(String(text || '').trim()); } catch (e) { throw new Error('That is not a delegation: it could not be read.'); }
  if (!j || j.v !== 1 || !j.delegation || !SIG.test(j.grant || '')) throw new Error('That is not a delegation this page knows.');
  if (j.chainId !== C.chainId || !same(j.gate, C.gate)) throw new Error('This delegation was made for a different contract than the one this page knows.');
  return { delegation: cleanDelegation(j.delegation), grant: j.grant };
}

/** EIP-712 typed data for eth_signTypedData_v4: must match DOMAIN_TYPEHASH and QUOTE_TYPEHASH in signed_mint.sol */
export function typedData(chainId, gate, q) {
  return {
    types: {
      EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
      Quote: [{ name: 'label', type: 'string' }, { name: 'owner', type: 'address' }, { name: 'sovereign', type: 'bool' }, { name: 'token', type: 'address' }, { name: 'amount', type: 'uint256' }, { name: 'deadline', type: 'uint256' }, { name: 'salt', type: 'uint256' }],
    },
    primaryType: 'Quote',
    domain: { name: 'SignedMint', version: '1', chainId, verifyingContract: gate },
    message: { label: q.label, owner: q.owner, sovereign: !!q.sovereign, token: q.token, amount: String(q.amount), deadline: String(q.deadline), salt: String(q.salt) },
  };
}

/** a quote, checked field by field: throws a sentence, returns the quote with its numbers as decimal strings */
export function clean(q) {
  if (!q || typeof q !== 'object') throw new Error('That is not a quote.');
  if (typeof q.label !== 'string' || !validLabel(q.label)) throw new Error('The quote\u2019s name is not valid.');
  if (!isAddr(q.owner) || same(q.owner, ZERO)) throw new Error('The quote\u2019s owner is not an address.');
  if (!isAddr(q.token)) throw new Error('The quote\u2019s token is not an address.');
  const out = { label: q.label, owner: q.owner, sovereign: q.sovereign === true, token: q.token };
  for (const k of ['amount', 'deadline', 'salt']) { if (!/^\d{1,78}$/.test(String(q[k]))) throw new Error('The quote\u2019s ' + k + ' is not a number.'); out[k] = String(q[k]); }
  return out;
}

/** the package mindX hands the client: the quote, its signature, and where it is valid */
export function pack(p) {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, chainId: p.chainId, gate: p.gate, quote: p.quote, signature: p.signature, ...(p.delegation ? { delegation: p.delegation, grant: p.grant } : {}) }));
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unpack(text) {
  let t = String(text || '').trim(); if (!t) throw new Error('Paste the quote mindX sent you, or open its link.');
  const m = t.match(/[#&?]q=([A-Za-z0-9_-]+)/); if (m) t = m[1];
  let j;
  try { j = JSON.parse(t.startsWith('{') ? t : new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); }
  catch (e) { throw new Error('That is not a quote: it could not be read.'); }
  if (!j || j.v !== 1 || !isAddr(j.gate) || !Number.isInteger(j.chainId)) throw new Error('That is not a quote this page knows.');
  if (!SIG.test(j.signature || '')) throw new Error('The quote carries no signature.');
  const out = { chainId: j.chainId, gate: j.gate, quote: clean(j.quote), signature: j.signature };
  if (j.delegation != null || j.grant != null) { if (!SIG.test(j.grant || '')) throw new Error('The quote\u2019s delegation carries no signature.'); out.delegation = cleanDelegation(j.delegation); out.grant = j.grant; }
  return out;
}

/** "1.5" with 18 decimals -> 1500000000000000000n; throws on anything but a plain positive decimal */
export function parseUnits(text, decimals) {
  const t = String(text).trim(); if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('The amount must be a plain number.');
  const [a, b = ''] = t.split('.'); if (b.length > decimals) throw new Error('The amount has more than ' + decimals + ' decimal places.');
  return BigInt(a + b.padEnd(decimals, '0'));
}
export function formatUnits(v, decimals) {
  const s = BigInt(v).toString().padStart(decimals + 1, '0'), a = s.slice(0, s.length - decimals), b = s.slice(s.length - decimals).replace(/0+$/, '');
  return b ? a + '.' + b : a;
}

/** one JSON-RPC call to a public node */
let n = 0;
export async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }), signal: AbortSignal.timeout(20000) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'the node refused'); e.data = j.error.data; throw e; } return j.result;
}
export const call = (url, to, data, extra) => rpc(url, 'eth_call', [{ to, data, ...(extra || {}) }, 'latest']);
/** the sentence behind a refusal, from the revert data wherever the node or the wallet put it */
export function reason(e) {
  if (e && e.code === 4001) return 'You declined in the wallet. Nothing was sent.';
  const find = (x, d) => { if (d > 4 || x == null) return null; if (typeof x === 'string') { const m = x.match(/0x[0-9a-fA-F]{8}/); return m && WHY[m[0].toLowerCase()] ? WHY[m[0].toLowerCase()] : null; } if (typeof x === 'object') { for (const k of ['data', 'error', 'cause', 'originalError', 'message']) { const r = find(x[k], d + 1); if (r) return r; } } return null; };
  return find(e, 0) || String((e && e.message) || e).split('\n')[0].slice(0, 220);
}

/** the page's settings: signed-mint.json. On a local host only, a rehearsal may point the page at a local copy of
 *  Ethereum (localStorage.signedMintTest = {"rpc","gate"}); the live site never reads that. */
export async function config() {
  const C = await (await fetch('signed-mint.json', { cache: 'no-cache' })).json();
  if (/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname)) {
    try { const o = JSON.parse(localStorage.getItem('signedMintTest') || 'null'); if (o && typeof o === 'object') { if (o.rpc) C.rpc = o.rpc; if (isAddr(o.gate)) C.gate = o.gate; C.test = true; } } catch (e) { /* no override */ }
  }
  return C;
}

/* ---- the wallet: it signs and sends, this page never does ---- */
export const provider = () => (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum || null;
/** the connected account, on the page's chain; throws a sentence */
export async function connect(C) {
  const w = provider(); if (!w) throw new Error('No wallet was found in this browser.');
  const acc = await w.request({ method: 'eth_requestAccounts' }); if (!acc || !acc[0]) throw new Error('The wallet gave no account.');
  const want = '0x' + C.chainId.toString(16);
  if (!C.test && (await w.request({ method: 'eth_chainId' })) !== want) {
    await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] });
    if ((await w.request({ method: 'eth_chainId' })) !== want) throw new Error('The wallet is not on ' + C.network + '.');
  }
  return acc[0];
}
/** wait for a transaction: its receipt, or a sentence after ten minutes */
export async function receipt(C, hash) {
  for (let i = 0; i < 200; i++) { const r = await rpc(C.rpc, 'eth_getTransactionReceipt', [hash]).catch(() => null); if (r) return r; await new Promise((s) => setTimeout(s, 3000)); }
  throw new Error('No receipt after ten minutes. Look the transaction up before trying again.');
}
/** what the network will take for this transaction, about: gas (estimated from the owner's address with a made-up balance,
 *  or the measured figure when the node will not estimate) at the base fee plus the node's tip. An estimate, said as one. */
/** the registrar's phiFee, worked out here: the golden ratio's digits one place right of the gas fee's first digit */
export const PHI_WAD = 1618033988749894848n, FEE_GAS = 600000n;
export function phiOf(gasFee) { gasFee = BigInt(gasFee); if (gasFee === 0n) return 0n; let place = 1n; while (gasFee / place >= 10n) place *= 10n; return place >= 10n ** 19n ? PHI_WAD * (place / 10n ** 19n) : PHI_WAD * place / 10n ** 19n; }
/** the fee that follows the gas price (the registrar's serviceFee, and SignedMint's phiFee: both are phiFee of 600,000 gas at
 *  the block's base fee), from the latest block. A free read of either answers 0 on most nodes, which run it with a base fee
 *  of zero, so it is not asked of the contract. */
export async function gasFeeNow(C) { const head = await rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]); return phiOf(FEE_GAS * BigInt(head.baseFeePerGas || '0x0')); }

/** ETH into paiUSD (1 paiUSD = 1 USDC), from the ETH / USD feed named in the config: a function of wei to text, or null when
 *  there is no fresh reading. It reads latestRoundData() once; nothing is paid. */
export async function paiRate(C) {
  try {
    const f = C.pai; if (!f || !f.feed) return null;
    const h = (await call(C.rpc, f.feed, '0xfeaf968c')).slice(2); if (h.length < 320) return null;
    const answer = BigInt('0x' + h.slice(64, 128)), at = Number(BigInt('0x' + h.slice(192, 256)));
    if (answer <= 0n || Date.now() / 1000 - at > (f.staleSeconds || 7200)) return null;
    const dec = BigInt(f.feedDecimals || 8);
    const of = (wei) => formatUnits(BigInt(wei) * answer * 100n / 10n ** dec / 10n ** 16n, 4) + ' paiUSD';   // to 4 places
    return { of, perEth: formatUnits(answer * 100n / 10n ** dec, 2), at };
  } catch (e) { return null; }
}

export async function gasCost(C, tx) {
  let gas = 620000n;
  try { gas = BigInt(await rpc(C.rpc, 'eth_estimateGas', [tx, 'latest', { [tx.from]: { balance: '0x' + (10n ** 21n).toString(16) } }])) * 11n / 10n; } catch (e) { /* the measured figure stands */ }
  const head = await rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]); let tip = 0n;
  try { tip = BigInt(await rpc(C.rpc, 'eth_maxPriorityFeePerGas', [])); } catch (e) { /* no tip known */ }
  const price = BigInt(head.baseFeePerGas || '0x0') + tip;
  return { gas, price, cost: gas * price };
}
/** the registrar's answer for one label */
export async function nameState(C, label) {
  const hex = (await call(C.rpc, C.registrar, withString(SEL.quote, label))).slice(2), w = (i) => BigInt('0x' + hex.slice(i * 64, i * 64 + 64));
  // the registrar's isFree means not taken; gratis (no price, a service fee instead) is a mintable name with price 0
  const st = { canMint: w(0) === 1n, price: w(1), isValid: w(2) === 1n, notTaken: w(3) === 1n, isReserved: w(4) === 1n, isOpen: w(5) === 1n };
  st.gratis = st.canMint && st.price === 0n; return st;
}
/** small DOM helpers: text only, never markup from the chain or from a quote */
export const $ = (id) => document.getElementById(id);
export function el(tag, text, attrs) { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; }
export function row(tbody, k, v, href) { const tr = el('tr'); tr.append(el('th', k, { scope: 'row' })); const td = el('td'); td.append(href ? el('a', v, { href, target: '_blank', rel: 'noopener' }) : document.createTextNode(v)); tr.append(td); tbody.append(tr); }
export function say(node, text, kind) { node.textContent = text; node.className = 'tool-msg' + (kind ? ' ' + kind : ''); }
