// SPDX-License-Identifier: Apache-2.0
// The right wallet on the right chain (deploy/main-pages/wallet-home.js), with wallets played by this file:
//   node test/flow/wallet-home.test.mjs <path to the site's ap-chains.js>
// Nothing is read from a chain, signed or sent.
import { readFileSync } from 'node:fs';
const [,, chainsJs] = process.argv; if (!chainsJs) { console.error('give the path to ap-chains.js'); process.exit(2); }
let n = 0, bad = 0; const ok = (what, pass, more) => { n++; if (!pass) bad++; console.log((pass ? 'ok   ' : 'FAIL ') + what + (pass || !more ? '' : '  ' + more)); };
const BASE = 8453, X = '0x' + '1'.repeat(40), Y = '0x' + 'ab'.repeat(20);
/** a wallet: its accounts (none while locked), its chain, the chains it knows, and every request it was sent */
function fake(name, o) {
  const w = { name, accounts: o.accounts, chain: o.chain || 1, knows: o.knows || [1, BASE], locked: !!o.locked, asked: [] };
  w.provider = { request: async ({ method, params }) => { w.asked.push(method);
    if (method === 'eth_accounts') return w.locked ? [] : w.accounts;
    if (method === 'eth_requestAccounts') { w.locked = false; return w.accounts; }   // the wallet's own popup: password, then the account
    if (method === 'eth_chainId') return '0x' + w.chain.toString(16);
    if (method === 'wallet_switchEthereumChain') { const c = parseInt(params[0].chainId, 16); if (!w.knows.includes(c)) throw Object.assign(new Error('Unrecognized chain ID'), { code: 4902 }); if (o.refuses) throw Object.assign(new Error('User rejected the request'), { code: 4001 }); w.chain = c; return null; }
    if (method === 'wallet_addEthereumChain') { const c = parseInt(params[0].chainId, 16); w.knows.push(c); w.chain = c; return null; }
    throw new Error('not played: ' + method); } };
  w.detail = { info: { uuid: name, name, rdns: 'test.' + name }, provider: w.provider }; return w;
}
const store = {}, hear = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window = globalThis; globalThis.Event = class { constructor(t) { this.type = t; } };
globalThis.addEventListener = (t, f) => { (hear[t] = hear[t] || []).push(f); }; globalThis.dispatchEvent = () => true;
globalThis.document = { currentScript: null };
globalThis.fetch = async (u) => ({ ok: true, json: async () => (/chains\.json$/.test(String(u)) ? { marketcap: {}, inft: {}, builtin: [{ chainId: BASE, name: 'Base', rpc: ['https://mainnet.base.org'], explorers: [{ url: 'https://basescan.org' }] }], feed: { chains: 'feed' } } : []) });
new Function('window', readFileSync(chainsJs, 'utf8'))(globalThis);
const other = fake('other', { accounts: [X] }), mine = fake('mine', { accounts: [Y] });
globalThis.ethereum = other.provider;   // the wallet that got to window.ethereum first is not the one that holds the address
const WH = await import('../../deploy/main-pages/wallet-home.js');
for (const w of [other, mine]) hear['eip6963:announceProvider'].forEach((f) => f({ detail: w.detail }));

ok('the wallet that holds the address is found, not window.ethereum', (await WH.find(Y, null)) === mine.provider);
ok('a signed-in wallet comes first', (await WH.find(Y, other.provider)) === other.provider);
ok('an address no wallet reports finds none', (await WH.find('0x' + '9'.repeat(40), null)) === null);
let a = await WH.home(mine.provider, BASE);
ok('it is moved to Base and answers its address', a === Y && mine.chain === BASE && mine.asked.includes('wallet_switchEthereumChain'));
ok('the other wallet was left where it was', other.chain === 1 && !other.asked.includes('wallet_switchEthereumChain'));
ok('already on Base: nothing more is asked of it', (mine.asked.length = 0, await WH.home(mine.provider, BASE), !mine.asked.includes('wallet_switchEthereumChain')));
const fresh = fake('fresh', { accounts: [Y], knows: [1] });
a = await WH.home(fresh.provider, BASE); ok('a wallet that lacks Base is given it, and lands there', a === Y && fresh.chain === BASE && fresh.asked.includes('wallet_addEthereumChain'));
const no = fake('no', { accounts: [Y], refuses: true }); let err = null; try { await WH.home(no.provider, BASE); } catch (e) { err = e; }
ok('a declined switch is an error, and the wallet is not said to be on Base', !!err && err.code === 4001 && no.chain === 1);
ok('the chain a wallet is on is read', (await WH.chainOf(no.provider)) === 1 && (await WH.chainOf(mine.provider)) === BASE);
mine.locked = true; localStorage.setItem('wallet-pick', 'test.mine');
ok('a locked wallet reports nothing, so none is found silently', (await WH.find(Y, null)) === null);
a = await WH.home(mine.provider, BASE); ok('asked to connect, it unlocks and is on Base', a === Y && !mine.locked);
console.log(bad ? bad + ' of ' + n + ' FAILED' : n + ' checks passed'); process.exit(bad ? 1 : 0);
