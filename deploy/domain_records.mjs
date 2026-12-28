#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// domain_records.mjs <folder with a node_modules holding @ar.io/sdk and @solana/kit>: read the list of names under each
// ar.io name in domains.json from the chain and write it back there. The page's own endpoint refuses this scan. Reads only.
import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const from = createRequire(resolve(process.argv[2] || '.', 'x.js')), use = (n) => import(pathToFileURL(from.resolve(n)));
const { ARIO, ANT } = await use('@ar.io/sdk'), { createSolanaRpc } = await use('@solana/kit'), rpc = createSolanaRpc(process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com');
const at = new URL('main-pages/domains.json', import.meta.url), cfg = JSON.parse(readFileSync(at, 'utf8')), out = {};
for (const n of cfg.order) {
  const rec = await ARIO.init({ rpc }).getArNSRecord({ name: n }), all = await (await ANT.init({ rpc, processId: rec.processId })).getRecords();
  out[n] = { readAt: new Date().toISOString(), undernameLimit: Number(rec.undernameLimit), records: Object.fromEntries(Object.keys(all).sort().map((k) => [k, { transactionId: all[k].transactionId, ttlSeconds: Number(all[k].ttlSeconds), ...(all[k].owner ? { owner: String(all[k].owner) } : {}) }])) };
  console.log(n + ': ' + (Object.keys(all).length - ('@' in all)) + ' of ' + rec.undernameLimit + ' slots used'); await new Promise((r) => setTimeout(r, 1200));
}
writeFileSync(at, JSON.stringify({ ...cfg, records: out }, null, 2) + '\n'); process.exit(0);
