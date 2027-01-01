// SPDX-License-Identifier: Apache-2.0
// plan.mjs: the steps of the test network run, what each one sends, and the check that it was sent and worked.
// It holds no key and signs nothing. Used by run.mjs (the page) and rehearse.mjs (a copy of the chain).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import { join, dirname } from 'node:path';
import { idHex } from '../paiin/arweave.mjs';
const run = promisify(execFile), cast = async (...a) => (await run('cast', a.map(String), { timeout: 60000, maxBuffer: 1e8 })).stdout.trim(), plain = (s) => s.replace(/ \[[^\]]*e\d+\]/g, '');
const ADDR = /^0x[0-9a-fA-F]{40}$/, low = (s) => String(s).toLowerCase();
export function problems(S) {
  const w = [...S.firstBench, ...S.secondBench], out = []; if (S.chain !== 84532) out.push('this run is for Base Sepolia only'); if (S.arAddress !== null && !/^[\w-]{43}$/.test(S.arAddress || '')) out.push('arAddress: an Arweave address, or null until there is one');
  if (!S.firstBench.length || !S.secondBench.length || !w.every((a) => ADDR.test(a || ''))) out.push('firstBench and secondBench: the address of each watcher'); else if (new Set(w.map(low)).size !== w.length) out.push('a watcher sits twice'); return out;
}
export class Run {
  constructor({ settings, file, out, verifierOut }) { this.S = settings; this.file = file; this.art = { PaiMint: join(out, 'PaiMint.sol/PaiMint.json'), PAIin: join(out, 'PAIin.sol/PAIin.json'), PAIVerifier: verifierOut }; this.st = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { done: {}, at: {} }; }
  save() { mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file, JSON.stringify(this.st, null, 2) + '\n'); }
  async read(to, sig, ...a) { return plain(await cast('call', to, sig, ...a, '--rpc-url', this.S.rpc)).split('\n'); }
  async code(name, sig, ...a) { return JSON.parse(readFileSync(this.art[name], 'utf8')).bytecode.object + (await cast('abi-encode', sig, ...a)).slice(2); }
  /** every step in order; `tx` is null while an earlier step has to come first */
  async steps() {
    const S = this.S, at = this.st.at, O = S.overlord, T = S.terms, call = async (to, sig, ...a) => ({ to, data: await cast('calldata', sig, ...a), value: '0x0' }), make = async (...a) => ({ to: null, data: await this.code(...a), value: '0x0' }), list = (b) => `[${b.join(',')}]`, q = (b) => Math.floor(b.length / 2) + 1;
    const L = [
      ['verifier', 'Deploy PAIVerifier, the one that checks the watchers\u2019 signatures. It is this run\u2019s own, not the bridge\u2019s.', () => make('PAIVerifier', 'c(address,uint64)', O, 600)],
      ['paimint', 'Deploy PaiMint, for the bridge\u2019s testnet PAI, with agent-8004 as its OVERLORD.', () => make('PaiMint', 'c(address,address)', S.pai, O)],
      ['benches', 'Seat the watchers on both benches.', () => at.verifier && call(at.verifier, 'proposeBenches(address[],uint256,address[],uint256)', list(S.firstBench), q(S.firstBench), list(S.secondBench), q(S.secondBench))],
      ['paiin', 'Deploy PAIin, which joins the two and names the Arweave address.', () => S.arAddress && at.paimint && at.verifier && make('PAIin', 'c(address,address,address,bytes32)', at.paimint, at.verifier, O, idHex(S.arAddress))],
      ['terms', `Set the terms: ${Number(T.minWinston) / 1e12} to ${Number(T.maxWinston) / 1e12} AR a payment, 1 AR between ${Number(T.minPrice) / 1e18} and ${Number(T.maxPrice) / 1e18} PAI, ${Number(T.dayLimit) / 1e18} PAI a day.`, () => at.paiin && call(at.paiin, 'setTerms((uint128,uint128,uint128,uint128,uint128))', `(${T.minWinston},${T.maxWinston},${T.minPrice},${T.maxPrice},${T.dayLimit})`)],
      ['approve', `Allow the well to take ${Number(S.floatUsdc) / 1e6} test USDC, and no more.`, () => call(S.usdc, 'approve(address,uint256)', S.well, S.floatUsdc)],
      ['float', `Turn those ${Number(S.floatUsdc) / 1e6} test USDC into PAI, sent straight to PAIin. This is what it credits from.`, () => at.paiin && this.st.done.approve && call(S.well, 'deposit(uint256,address)', S.floatUsdc, at.paiin)],
      BigInt(S.gasForSender) > 0n && ['gas', `Send ${Number(S.gasForSender) / 1e18} test ETH to the watcher that delivers.`, () => ({ to: S.secondBench[0], data: '0x', value: '0x' + BigInt(S.gasForSender).toString(16) })],
      ['ask', 'Ask to withdraw everything credited to agent-8004. It can be taken one day later.', async () => { if (!at.paimint) return null; const b = (await this.read(at.paimint, 'balanceOf(address)(uint256)', O))[0]; return b === '0' ? null : call(at.paimint, 'askWithdraw(uint256)', b); }],
      ['withdraw', 'Take the withdrawal.', async () => { if (!this.st.done.ask) return null; const [, r] = await this.read(at.paimint, 'exits(address)(uint256,uint256)', O), now = Number(plain(await cast('block', 'latest', '--field', 'timestamp', '--rpc-url', S.rpc))); return r !== '0' && now >= Number(r) ? call(at.paimint, 'withdraw()') : null; }],
    ].filter(Boolean); const rows = [], wait = { ...(S.arAddress ? {} : { paiin: 'Waits for the Arweave address that receives the AR. The contract names it for good.' }), ask: 'Waits for the AR payment to be credited.', withdraw: 'Waits one day after the request.' }; let open = true;
    for (const [id, what, tx] of L) { const done = this.st.done[id]; let t = null; if (!done && open) { t = (await tx()) || null; open = false; } if (t) { const k = JSON.stringify({ to: t.to, data: t.data, value: t.value }), o = ((this.st.asked ||= {})[id] ||= []); if (!o.includes(k)) { o.push(k); this.save(); } } rows.push({ id, what, done: done || null, tx: t, address: at[id] || null, why: done || t ? '' : wait[id] || 'Comes after the steps above.' }); } return rows;
  }
  /** a step counts only if the chain shows exactly the transaction that was asked for, from the OVERLORD, and it worked */
  async sent(id, hash) {
    if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('that is not a transaction id'); if (this.st.done[id]) return this.steps(); const asked = ((this.st.asked || {})[id] || []).map((k) => JSON.parse(k)); if (!asked.length) throw new Error('this step was not asked for yet');   // what was asked is remembered: once a step is sent, the chain no longer offers it
    let r = null; for (let i = 0; i < 40 && !r; i++) { const x = JSON.parse(await cast('rpc', 'eth_getTransactionReceipt', hash, '--rpc-url', this.S.rpc)); if (x) r = x; else await new Promise((z) => setTimeout(z, 1500)); } if (!r) throw new Error('not in a block yet: press it again in a minute, and nothing is sent twice'); const t = JSON.parse(await cast('rpc', 'eth_getTransactionByHash', hash, '--rpc-url', this.S.rpc));
    const s = low(t.from) === low(this.S.overlord) && asked.find((a) => low(t.to || '') === low(a.to || '') && low(t.input) === low(a.data) && BigInt(t.value) === BigInt(a.value)); if (!s) throw new Error('the chain shows a different transaction from the one asked for'); if (r.status !== '0x1') throw new Error('the transaction failed on chain: ' + hash);
    if (!s.to) this.st.at[id] = await cast('to-check-sum-address', r.contractAddress); if (id === 'verifier') this.st.fromBlock = Number(r.blockNumber); this.st.done[id] = hash; this.save(); return this.steps();
  }
  async credits() {
    const at = this.st.at.paiin, out = []; if (!at) return out; const sig = await cast('keccak', 'Credited(bytes32,address,uint256,uint256,uint256)'), last = Number(await cast('block-number', '--rpc-url', this.S.rpc)), hex = (n) => '0x' + n.toString(16);
    for (let b = this.st.fromBlock; b <= last; b += 9000) for (const l of JSON.parse(await cast('rpc', 'eth_getLogs', JSON.stringify({ address: at, topics: [sig], fromBlock: hex(b), toBlock: hex(Math.min(last, b + 8999)) }), '--rpc-url', this.S.rpc))) out.push({ tx: l.transactionHash, amount: BigInt('0x' + l.data.slice(-64)).toString() }); return out;
  }
  /** the watchers' settings: where to look, and the name of a keystore that the operator made. No key and no password */
  watchers() { const { S, st } = this, all = [...S.firstBench, ...S.secondBench]; return all.map((who, i) => ({ rpc: S.rpc, chain: S.chain, paiin: st.at.paiin, arAddress: S.arAddress, gateways: ['https://arweave.net', 'https://ardrive.net'], graphql: 'https://arweave.net/graphql', minConfirmations: S.minConfirmations, mailbox: join(dirname(this.file), 'mailbox'), propose: i === 0, send: i === S.firstBench.length, signer: ['--keystore', join(process.env.BANKON_VAULT || join(process.env.HOME, 'agenticplace/bankon-vault'), 'keystore', ['buyer-1', 'blox-relayer'][i])] })); }   // the password file is given on the command line, by with-password.sh
  page() { const { S, st } = this; return { what: 'The test network run.', open: !!(st.at.paiin && st.done.float && st.done.terms && st.done.benches), chain: S.chain, decimals: 18, contract: st.at.paiin || null, paimint: st.at.paimint || null, arAddress: S.arAddress, minAr: String(Number(S.terms.minWinston) / 1e12), maxAr: String(Number(S.terms.maxWinston) / 1e12), minConfirmations: S.minConfirmations }; }
}
