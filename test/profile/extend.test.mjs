// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BANKON. All rights preserved.
// Real transactions on a private copy of Ethereum, made by anvil on this machine: nothing reaches the real one.
//   node test/profile/extend.test.mjs <path to viem-2.58.8.js>
// A stranger pays ENS for more years of mindx.eth, in USDC and in DAI; what the money does and does not do.
import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'; import { tmpdir, homedir } from 'node:os'; import { join } from 'node:path';
const at = new URL('../../deploy/main-pages/registrar/', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'extend-')), PORT = 18561;
mkdirSync(join(dir, 'vendor')); mkdirSync(join(dir, 'main/registrar'), { recursive: true }); writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); copyFileSync(process.argv[2], join(dir, 'vendor/viem-2.58.8.js')); copyFileSync(at + 'extend-core.js', join(dir, 'main/registrar/extend-core.js'));
const C = JSON.parse(readFileSync(at + 'extend.json')), anvil = spawn(join(homedir(), '.foundry/bin/anvil'), ['--fork-url', C.rpc, '--port', String(PORT), '--auto-impersonate', '--silent', '--no-rate-limit'], { stdio: 'ignore' });
process.on('exit', () => { anvil.kill(); rmSync(dir, { recursive: true, force: true }); }); C.rpc = 'http://127.0.0.1:' + PORT;
const K = await import(join(dir, 'main/registrar/extend-core.js')), V = await import(join(dir, 'vendor/viem-2.58.8.js')), X = K.extender(C);
const rpc = async (method, ...params) => { const j = await (await fetch(C.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
for (let i = 0; ; i++) { try { await rpc('eth_chainId'); break; } catch (e) { if (i > 80) throw new Error('anvil did not start'); await new Promise((r) => setTimeout(r, 250)); } }
let n = 0, bad = 0; const ok = (w, v, m) => { n++; if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + w + (m ? ': ' + m : '')); };
const send = async (from, tx) => { const h = await rpc('eth_sendTransaction', { from, to: tx.to, data: tx.data, gas: '0x4c4b40' }); for (let i = 0; i < 200; i++) { const r = await rpc('eth_getTransactionReceipt', h); if (r) return r.status === '0x1'; await new Promise((s) => setTimeout(s, 50)); } return false; };
const pad = (v) => BigInt(v).toString(16).padStart(64, '0'), slot = { USDC: 9, DAI: 2 }, give = (who, t, amount) => rpc('anvil_setStorageAt', C.tokens[t].address, V.keccak256('0x' + pad(who) + pad(slot[t])), '0x' + pad(amount));
const REG = V.parseAbi(['function findOwner(string) view returns (address)', 'function getResolver(string) view returns (address)', 'function getSubregistry(string) view returns (address)']), rd = (f, l = 'mindx', a = C.ethRegistry) => X.client.readContract({ address: a, abi: REG, functionName: f, args: [l] }), state = async () => JSON.stringify(await Promise.all([rd('findOwner'), rd('getResolver'), rd('getSubregistry')]));
const A = '0x3333333333333333333333333333333333333333'; await rpc('anvil_setBalance', A, '0x8ac7230489e80000'); process.on('uncaughtException', (e) => { console.log('FAIL stopped: ' + String(e.shortMessage || e.message).slice(0, 300)); process.exit(1); });
ok('ENS takes a renewal for mindx.eth', await X.open()); const six = await X.price(6, 'USDC'), five = await X.price(5, 'USDC'); ok('six years cost less than five, as the page says', six < five, X.money(six, 'USDC') + ' and ' + X.money(five, 'USDC'));
const was = await state(); ok('without money it is refused', await X.trial(A, X.renew(6, 'USDC')).then(() => false, () => true));
for (const [t, y] of [['USDC', 6], ['DAI', 1]]) {
  const due = await X.price(y, t), start = await X.until(), extra = 10n ** BigInt(C.tokens[t].decimals); await give(A, t, due + extra); ok(t + ': the balance is read', (await X.purse(A, t)).has === due + extra);
  ok(t + ': without permission it is refused', await X.trial(A, X.renew(y, t)).then(() => false, () => true)); ok(t + ': the permission is sent', await send(A, X.allow(t, due))); await X.trial(A, X.renew(y, t));
  ok(t + ': a stranger pays for ' + y + ' year(s)', await send(A, X.renew(y, t))); ok(t + ': the name lives exactly that much longer', (await X.until()) - start === BigInt(y) * K.YEAR, new Date(Number(await X.until()) * 1000).toISOString().slice(0, 10));
  const P = await X.purse(A, t); ok(t + ': exactly the price was taken and no permission is left', P.has === extra && P.allowed === 0n);
}
ok('holder, records and names of mindx.eth are as before', (await state()) === was);
console.log(n - bad + ' of ' + n + ' ok'); process.exit(bad ? 1 : 0);
