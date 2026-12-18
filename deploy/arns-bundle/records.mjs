#!/usr/bin/env node
// records.mjs: write www/arns-records.json, the list of a name's records, read from the ar.io registry on Solana.
// The page reads each typed name live, but listing every record needs a scan that the browser-friendly public
// endpoints refuse, so the list is read here (from a machine, where the public endpoint allows it) at deploy time.
//   node deploy/arns-bundle/records.mjs            # name from www/arns-mint.json
//   SOLANA_RPC=https://... node deploy/arns-bundle/records.mjs
import { readFileSync, writeFileSync } from 'node:fs';
globalThis.isSecureContext = true;   // the bundle is built for browsers; Node has Web Crypto all the same
const here = new URL('.', import.meta.url), www = new URL('../../www/', here);
const S = await import(new URL('vendor/ario-sdk.js', www).href);
const cfg = JSON.parse(readFileSync(new URL('arns-mint.json', www), 'utf8'));
const rpc = S.createSolanaRpc(process.env.SOLANA_RPC ?? 'https://api.mainnet-beta.solana.com');
// every name the page may be opened for; the first is the page's own and is also written at the top level
const all = [cfg.name, ...(cfg.names ?? []).filter((n) => n !== cfg.name)], names = {};
for (const n of all) {
  const rec = await S.ARIO.init({ rpc }).getArNSRecord({ name: n });
  const ant = await S.ANT.init({ rpc, processId: rec.processId });
  const records = await ant.getRecords();
  const one = { name: n, readAt: new Date().toISOString(), token: rec.processId, undernameLimit: Number(rec.undernameLimit), records: {} };
  for (const k of Object.keys(records).sort()) one.records[k] = { transactionId: records[k].transactionId, ttlSeconds: Number(records[k].ttlSeconds), ...(records[k].owner ? { owner: String(records[k].owner) } : {}) };
  names[n] = one;
  console.log(`${n}: ${Object.keys(one.records).length} record(s), limit ${one.undernameLimit}`);
  await new Promise((r) => setTimeout(r, 1500));   // the public endpoint limits how fast it is asked
}
writeFileSync(new URL('arns-records.json', www), JSON.stringify({ ...names[cfg.name], names }, null, 2) + '\n');
console.log('written to www/arns-records.json');
process.exit(0);
