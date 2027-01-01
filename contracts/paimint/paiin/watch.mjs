#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// watch.mjs: one watcher of PAIin.   node watch.mjs <config.json> [--once] [--password-file <file>]
// Each pass: look for AR payments to us; check each one here; price it; sign it if this watcher's own reading agrees;
// and, when both benches have signed, deliver it to the contract. Watchers meet in a shared folder (the mailbox), which
// needs no trust: what is in it is checked by every watcher and again by the contract.
//
// config: { rpc, chain, paiin, arAddress, gateways: [two or more], graphql, minConfirmations, mailbox,
//           propose: true on one watcher, send: true on one watcher, tolerancePpm, every: seconds,
//           signer: ["--account", "watcher-1", "--password-file", "/path"] }
// The key stays in Foundry's encrypted keystore: `signer` is handed to `cast`, and this program never reads a key.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, renameSync } from 'node:fs'; import { join } from 'node:path'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util';
import { payment, find } from './arweave.mjs'; import { price } from './price.mjs';
const run = promisify(execFile), cast = async (...a) => (await run('cast', a, { timeout: 60000 })).stdout.trim();
const C = JSON.parse(readFileSync(process.argv[2], 'utf8')); if (process.argv.includes('--password-file')) C.signer.push('--password-file', process.argv[process.argv.indexOf('--password-file') + 1]); C.to = `eip155:${C.chain}:${C.paiin}`.toLowerCase(); const AGE = 3600, FRESH = 2400, tol = BigInt(C.tolerancePpm ?? 10000);
const read = async (to, sig, ...a) => (await cast('call', to, sig, ...a.map(String), '--rpc-url', C.rpc)).split('\n').map((s) => s.replace(/ \[.*\]$/, '')), say = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);
const put = (f, o) => { writeFileSync(f + '.tmp' + process.pid, typeof o === 'string' ? o : JSON.stringify(o)); renameSync(f + '.tmp' + process.pid, f); };
let me, verifier, bench, decimals;
async function start() {
  if (Number(await cast('chain-id', '--rpc-url', C.rpc)) !== C.chain) throw new Error('the node is on another chain');
  const [v, t, ar] = await Promise.all([read(C.paiin, 'verifier()(address)'), read(C.paiin, 'token()(address)'), read(C.paiin, 'arAddress()(bytes32)')]); verifier = v[0];
  if (Buffer.from(ar[0].slice(2), 'hex').toString('base64url') !== C.arAddress) throw new Error('the contract names another Arweave address'); decimals = Number((await read(t[0], 'decimals()(uint8)'))[0]);
  me = await cast('wallet', 'address', ...C.signer); bench = Number((await read(verifier, 'benchOf(address)(uint8)', me))[0]); if (!bench && !C.send) throw new Error(me + ' sits on no bench'); mkdirSync(C.mailbox, { recursive: true }); say('watching as', me, 'bench', bench);
}
const statement = (p) => read(C.paiin, 'statement(bytes32,address,uint256,uint256,uint64)(bytes32)', p.arTx, p.payer, p.winston, p.price, p.quotedAt).then((r) => r[0]);
async function one(id, now, mine) {
  const p = await payment(id, C); if ((await read(C.paiin, 'credited(bytes32)(uint256)', p.arTx))[0] !== '0') return 'credited';
  const dir = join(C.mailbox, p.arTx); mkdirSync(dir, { recursive: true }); const newest = () => readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => Number(f.slice(0, -5))).filter((q) => q <= now && now - q < AGE).sort((a, b) => b - a)[0]; let q = newest();
  if (C.propose && (!q || now - q > FRESH)) { q = now; put(join(dir, q + '.json'), { arTx: p.arTx, payer: p.payer, winston: p.winston, price: (await mine()).toString(), quotedAt: q }); } if (!q) return 'waiting for a proposal';
  const o = JSON.parse(readFileSync(join(dir, q + '.json'), 'utf8')); if (o.arTx !== p.arTx || o.payer !== p.payer || o.winston !== p.winston || o.quotedAt !== q || !/^[1-9]\d{0,30}$/.test(o.price)) throw new Error('the proposal is not this payment');
  const sigAt = join(dir, `${q}.${me.toLowerCase()}.sig`); if (bench && !existsSync(sigAt)) { const m = await mine(), d = BigInt(o.price) > m ? BigInt(o.price) - m : m - BigInt(o.price); if (d * 1000000n > m * tol) throw new Error(`price ${o.price} is too far from mine, ${m}`);
    const digest = (await read(verifier, 'digest(address,bytes32)(bytes32)', C.paiin, await statement(o)))[0]; put(sigAt, await cast('wallet', 'sign', digest, ...C.signer)); }
  if (!C.send) return 'signed'; const both = [[], []];
  for (const f of readdirSync(dir).filter((x) => x.startsWith(q + '.0x') && x.endsWith('.sig')).sort()) { const who = f.split('.')[1], b = Number((await read(verifier, 'benchOf(address)(uint8)', who))[0]), g = readFileSync(join(dir, f), 'utf8').trim(); if (b && /^0x[0-9a-f]{130}$/.test(g)) both[b - 1].push(g); }
  const need = await Promise.all([1, 2].map(async (b) => Number((await read(verifier, 'benchAt(uint8)(address[],uint256)', b))[1]))); if (both[0].length < need[0] || both[1].length < need[1]) return `signatures ${both[0].length}/${need[0]} and ${both[1].length}/${need[1]}`;
  const args = [C.paiin, 'credit(bytes32,address,uint256,uint256,uint64,bytes[],bytes[])(uint256)', o.arTx, o.payer, o.winston, o.price, String(q), ...both.map((s) => `[${s.join(',')}]`), '--rpc-url', C.rpc];
  await cast('call', ...args); const r = JSON.parse(await cast('send', ...args, ...C.signer, '--json')); if (r.status !== '0x1') throw new Error('the delivery failed: ' + r.transactionHash); return 'credited now, in ' + r.transactionHash;
}
const told = new Map();
async function pass() { let m = null; const mine = () => (m ||= C.fixedPriceForTests && C.chain === 31337 ? Promise.resolve(BigInt(C.fixedPriceForTests)) : price(decimals)); const now = Number((await cast('block', 'latest', '--field', 'timestamp', '--rpc-url', C.rpc)).split(' ')[0]);
  for (const id of await find(C)) { let s; if (told.get(id) === 'credited') continue; try { s = await one(id, now, mine); } catch (e) { s = 'no: ' + String(e.stderr || e.message).trim().split('\n')[0].slice(0, 200); } if (told.get(id) !== s) say(id, s); told.set(id, s); } }
await start(); do { try { await pass(); } catch (e) { say('this pass failed:', String(e.message).split('\n')[0].slice(0, 200)); if (process.argv.includes('--once')) process.exitCode = 1; } if (process.argv.includes('--once')) break; await new Promise((r) => setTimeout(r, (C.every ?? 60) * 1000)); } while (true);
