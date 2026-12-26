// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 BANKON. All rights preserved.
// Reads every transaction of ens/proof/submint-editor/proof.json back from Ethereum, and what the names say now. Read only: it holds no key and sends nothing.
//   node test/profile/proof.test.mjs <path to viem-2.58.8.js> [--write]     --write fills in block, time, gas and fee from the chain
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const root = new URL('../../', import.meta.url).pathname, at = root + 'deploy/main-pages/registrar/', file = root + 'ens/proof/submint-editor/proof.json', dir = mkdtempSync(join(tmpdir(), 'proof-')); process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, 'vendor')); mkdirSync(join(dir, 'main/registrar'), { recursive: true }); writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); copyFileSync(process.argv[2], join(dir, 'vendor/viem-2.58.8.js')); for (const f of ['profile-core.js', 'ens-kit.js']) copyFileSync(at + f, join(dir, 'main/registrar', f));
const K = await import(join(dir, 'main/registrar/profile-core.js')), V = await import(join(dir, 'vendor/viem-2.58.8.js')), R = K.profiler(JSON.parse(readFileSync(at + 'profile.json'))), D = JSON.parse(readFileSync(file)), write = process.argv.includes('--write'), same = K.same;
let n = 0, bad = 0; const ok = (w, v, m) => { n++; if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + w + (m ? ': ' + m : '')); };
for (const s of D.steps) {
  const [r, t] = await Promise.all([R.client.getTransactionReceipt({ hash: s.tx }), R.client.getTransaction({ hash: s.tx })]), b = await R.client.getBlock({ blockNumber: r.blockNumber }), got = { block: Number(r.blockNumber), time: new Date(Number(b.timestamp) * 1000).toISOString(), gas: Number(r.gasUsed), feeEth: V.formatEther(r.gasUsed * r.effectiveGasPrice), paidEth: V.formatEther(t.value) };
  if (write) Object.assign(s, got); const all = t.input.toLowerCase();
  ok(s.n + ' ' + s.what, r.status === 'success' && same(t.to, s.to) && (!s.from || same(t.from, s.from)) && all.startsWith(V.keccak256(V.stringToHex(s.call)).slice(0, 10)) && (s.holds || []).every((x) => all.includes((/^0x/.test(x) ? x.slice(2) : V.stringToHex(x).slice(2)).toLowerCase())) && s.block === got.block && s.gas === got.gas && s.time === got.time, 'block ' + got.block + ', ' + got.time);
}
for (const x of D.now) { // what Ethereum says today; a later change by the holder is said, not failed
  const P = await R.read(x.name), y = { holder: P.owner, pays: K.addrOut('eth', P.addrs.eth), sovereign: await R.sovereign(P), holderEdits: !!(await R.may(P, P.owner)), holderShowsAs: await R.shownAs(P.owner) }; const diff = Object.keys(y).filter((k) => String(y[k]).toLowerCase() !== String(x[k]).toLowerCase());
  if (write) Object.assign(x, y); if (diff.length && !write) console.log('NOTE ' + x.name + ' has changed since: ' + diff.map((k) => k + ' is ' + y[k]).join(', ')); else ok(x.name, true, JSON.stringify(y)); }
if (write) { D.read = new Date().toISOString().slice(0, 19) + 'Z'; writeFileSync(file, JSON.stringify(D, null, 1) + '\n'); } console.log(n - bad + ' of ' + n + ' ok'); process.exit(bad ? 1 : 0);
