// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// The list of names under mindx.eth, on Ethereum as it is now. Read only.
//   node test/profile/list.test.mjs <path to viem-2.58.8.js> [--write]     --write renews names.json, the dated copy, when the list is whole
import { writeFileSync, existsSync } from 'node:fs'; import { load, tally, at } from './load.mjs';
const ok = tally(), L = await load(process.argv[2]), { names } = await L.from('names-core.js'), C = L.json('profile.json'), N = names(C), G = await N.minted();
ok('the list is whole: as many mints as the registrar counted', G.whole, G.got + ' of ' + G.count);
const rows = await Promise.all(G.rows.map(N.state)); for (const r of rows) ok(r.name, r.owner !== null && r.pays !== null && r.time > 0, [r.owner, 'pays ' + r.pays, r.sovereign ? 'sovereign' : 'ordinary', L.V.formatEther(r.price) + ' ETH', new Date(r.time * 1000).toISOString(), N.word(r)].join(', '));
const M = await N.parent(); ok('mindx.eth', M.open !== null && M.locked && M.expiry > Date.now() / 1000, JSON.stringify(M));
const half = names({ ...C, index: 'http://127.0.0.1:9/' }); const H = await half.minted(); ok('without the index the list says it is not whole, or the node still had it all', H.whole === (H.got === H.count), H.got + ' of ' + H.count);
if (process.argv.includes('--write') && G.whole) { writeFileSync(at + 'names.json', JSON.stringify({ $license: 'Apache-2.0. Copyright (c) 2026 BANKON. All rights preserved.', $what: 'Every registration and mint under mindx.eth up to a block, as events. The page reads the chain first; this stands in when the index of Ethereum does not answer. Written by test/profile/list.test.mjs --write.', read: new Date().toISOString().slice(0, 19) + 'Z', block: G.head, logs: G.logs }, null, 1) + '\n'); console.log('wrote names.json'); }
if (existsSync(at + 'names.json')) { const K = await names({ ...C, index: 'http://127.0.0.1:9/' }, L.json('names.json')).minted(); ok('with the dated copy it is whole again', K.whole, K.got + ' of ' + K.count); }
const B = await L.from('builder-core.js'), got = await B.reader(L.json('builder.json')).issued('0x92d7795EF1e654543b15a3945ABe9a6B620b4871'); ok('the sign-in finds every name the wallet holds', got.length === rows.filter((r) => r.owner.toLowerCase() === '0x92d7795ef1e654543b15a3945abe9a6b620b4871').length, got.join(', '));
ok.end();
