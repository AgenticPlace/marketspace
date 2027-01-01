// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint.js: PAImint as a module. What a step costs, as a sum anyone can repeat, in PAI. No library, no wallet, no key.
 *
 *   import * as PAImint from './paimint.js'
 *   const market = await PAImint.read()                    one batch of reads from a public node of each chain
 *   const q = PAImint.quote(['name:5', 'inft'], market)    { rows: [{ id, wei, gasWei, pai, gasPai, chain }], pai, at }
 *   PAImint.define('my-step', { chain: 8453, gas: 90000n, price: (m) => 0n, words: 'My step' })     add a step of your own
 *   PAImint.use(plugin)                                    add an option: a plugin gets this module and returns what it adds
 *   PAImint.toXML(q)                                       the quote as XML
 *
 * 1 PAI = 1 USDC, so a sum in dollars is the sum in PAI. Prices are the minter's own (prices, freeFrom, sovereignFee),
 * gas prices are each chain's, ETH/USD is Chainlink's. The gas of each step was measured on a copy of its chain, with
 * a tenth added. A quote is an estimate: the page a step is minted on reads the chain again and shows the exact amount.
 * This module only reads and adds up. It sends nothing. Paying is the wallet's, on the page of the sale (sale.js).
 * Options: paimint-x402.js turns a quote into an x402 payment requirement. */
export const CHAINS = { 1: { name: 'Ethereum', rpc: 'https://ethereum-rpc.publicnode.com' }, 8453: { name: 'Base', rpc: 'https://mainnet.base.org' } };
export const MINTER = '0x6665a32C4E10131dB66f693CDF00fa01191b6666', FEED = '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419', SERVICE_GAS = 600000n;
/** the registrar's phiFee: the golden ratio at the size of the amount (SovereignNames, and mindx-names.js) */
export function phi(g) { if (g === 0n) return 0n; let place = 1n; while (g / place >= 10n) place *= 10n; const W = 1618033988749894848n, T = 10n ** 19n; return place >= T ? W * (place / T) : W * place / T; }
/** SovereignNames.priceOf: nine prices for 1 to 3 letters, 4 to 10, and 11 and more; nothing from the free length up */
export const namePrice = (m, letters) => (m.freeFrom && letters >= m.freeFrom ? 0n : BigInt(m.prices[letters <= 3 ? 0 : letters >= 11 ? 8 : letters - 3]));
export const serviceFee = (m) => phi(SERVICE_GAS * BigInt(m.baseFee));

const STEPS = new Map();
/** a step that costs something: its chain (0 for none), its gas, and what is paid besides gas, from the market read */
export function define(id, step) { if (!/^[a-z0-9:-]+$/.test(id)) throw new Error('a step id is lower-case letters, digits, : and -'); STEPS.set(id, { chain: step.chain || 0, gas: BigInt(step.gas || 0), price: step.price || (() => 0n), words: step.words || id }); return id; }
export const steps = () => [...STEPS].map(([id, s]) => ({ id, chain: s.chain, gas: s.gas, words: s.words }));
define('name:1', { chain: 1, gas: 665000n, price: (m) => namePrice(m, 1), words: 'A name of 1 to 3 letters' });
define('name:5', { chain: 1, gas: 665000n, price: (m) => namePrice(m, 5), words: 'A name of 5 letters' });
define('name:10', { chain: 1, gas: 665000n, price: (m) => namePrice(m, 10), words: 'A name of 10 letters' });
define('name:free', { chain: 1, gas: 665000n, price: serviceFee, words: 'A free name, from the free length up' });
define('sovereign', { chain: 1, gas: 215000n, price: (m) => BigInt(m.sovereignFee) + serviceFee(m), words: 'Making a free name sovereign' });
define('records', { chain: 1, gas: 125000n, words: 'One change to the name\u2019s records' });
define('ario:submit', { chain: 0, gas: 0n, words: 'Asking for a name on ar.io' });
define('inft', { chain: 8453, gas: 1360000n, words: 'The iNFT' });
define('listing', { chain: 8453, gas: 2100000n, words: 'The listing' });
define('thot', { chain: 8453, gas: 235000n, words: 'A THOT' });
define('dnft', { chain: 8453, gas: 95000n, words: 'The dNFT, or one version of it' });

const word = (n) => n.toString(16).padStart(64, '0'), big = (x) => BigInt(x && x !== '0x' ? x : '0x0');
async function rpc(url, calls, get) {
  const r = await (get || fetch)(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c[0], params: c[1] }))) });
  const j = await r.json(), out = []; (Array.isArray(j) ? j : [j]).forEach((a) => { out[a.id] = a.result; }); return out;
}
const call = (to, data) => ['eth_call', [{ to, data }, 'latest']];
/** the market, read now: { at, usd, gas: { 1, 8453 }, baseFee, freeFrom, sovereignFee, prices[9] }, amounts as decimal strings of wei */
export async function read(opts = {}) {
  const calls = [['eth_gasPrice', []], ['eth_getBlockByNumber', ['latest', false]], call(FEED, '0x50d25bcd'), call(MINTER, '0x84f00d0f'), call(MINTER, '0xb662f903')];
  for (let i = 0; i < 9; i++) calls.push(call(MINTER, '0xbc31c1c1' + word(i)));
  const [e, b] = await Promise.all([rpc((opts.rpc && opts.rpc[1]) || CHAINS[1].rpc, calls, opts.fetch), rpc((opts.rpc && opts.rpc[8453]) || CHAINS[8453].rpc, [['eth_gasPrice', []]], opts.fetch)]);
  const usd = Number(big(e[2])) / 1e8; if (!(usd > 0) || !e[0] || !b[0]) throw new Error('a chain did not answer');
  return { at: new Date().toISOString(), usd, gas: { 1: big(e[0]).toString(), 8453: big(b[0]).toString() }, baseFee: big(e[1] && e[1].baseFeePerGas).toString(), freeFrom: Number(big(e[3])), sovereignFee: big(e[4]).toString(), prices: e.slice(5, 14).map((p) => big(p).toString()) };
}
/** is this a market read() made, whole? (what a page kept from an earlier day is checked with this before it is used) */
export const whole = (m) => !!m && typeof m.at === 'string' && m.usd > 0 && !!m.gas && !!m.gas[1] && !!m.gas[8453] && Array.isArray(m.prices) && m.prices.length === 9;
/** what the steps cost at that market. Unknown ids are refused, so a sum never silently leaves one out */
export function quote(ids, m) {
  const rows = ids.map((id) => { const s = STEPS.get(id); if (!s) throw new Error('no step called ' + id);
    const gasWei = s.gas * BigInt(s.chain ? m.gas[s.chain] : 0), wei = BigInt(s.price(m)) + gasWei, toPai = (w) => Number(w) / 1e18 * m.usd;
    return { id, words: s.words, chain: s.chain, gas: s.gas, wei, gasWei, pai: toPai(wei), gasPai: toPai(gasWei) }; });
  return { at: m.at, usd: m.usd, gas: m.gas, rows, pai: rows.reduce((a, r) => a + r.pai, 0), wei: rows.reduce((a, r) => a + r.wei, 0n) };
}
export const show = (n) => (n === 0 ? '0 PAI' : n >= 100 ? n.toFixed(0) + ' PAI' : n >= 0.1 ? n.toFixed(2) + ' PAI' : n >= 0.001 ? n.toFixed(3) + ' PAI' : 'under 0.001 PAI');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export function toXML(q) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<estimate read="' + esc(q.at) + '" unit="PAI" total="' + q.pai.toFixed(6) + '" note="1 PAI = 1 USDC; an estimate, the minting page shows the exact amount">\n  <eth usd="' + q.usd.toFixed(2) + '"/>\n'
    + Object.keys(q.gas).map((c) => '  <gas chain="' + c + '" wei="' + q.gas[c] + '"/>').join('\n') + '\n'
    + q.rows.map((r) => '  <step id="' + esc(r.id) + '" name="' + esc(r.words) + '" chain="' + r.chain + '" pai="' + r.pai.toFixed(6) + '" gasPai="' + r.gasPai.toFixed(6) + '" wei="' + r.wei + '"/>').join('\n') + '\n</estimate>';
}
const OPTIONS = {};
/** an option: plugin(this module) returns { name, ...what it adds }. It is kept under its name and returned */
export function use(plugin) { const o = plugin({ define, steps, read, quote, show, toXML, phi, namePrice, serviceFee, CHAINS }); if (!o || !o.name) throw new Error('an option names itself'); OPTIONS[o.name] = o; return o; }
export const option = (name) => OPTIONS[name] || null;
