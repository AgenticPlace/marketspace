#!/usr/bin/env node
/* live-records.mjs: the records of the overlord name, read from Solana and written as JSON for the Names minter.
 * A browser cannot list them (public endpoints refuse the scan to pages); this runs on the server every few minutes.
 *   node live-records.mjs <out.json>      SOLANA_RPC overrides the endpoint. Reads only: it holds no key. */
import { writeFileSync, renameSync } from 'node:fs';
globalThis.isSecureContext = true;
const S = await import(new URL('ario-sdk.js', import.meta.url).href);
const out = process.argv[2], NAMES = ['overlord'];
const rpc = S.createSolanaRpc(process.env.SOLANA_RPC ?? 'https://api.mainnet-beta.solana.com'), names = {};
for (const n of NAMES) {
  const rec = await S.ARIO.init({ rpc }).getArNSRecord({ name: n });
  const ant = await S.ANT.init({ rpc, processId: rec.processId });
  const records = await ant.getRecords();
  const one = { name: n, readAt: new Date().toISOString(), token: rec.processId, undernameLimit: Number(rec.undernameLimit), records: {} };
  for (const k of Object.keys(records).sort()) one.records[k] = { transactionId: records[k].transactionId, ttlSeconds: Number(records[k].ttlSeconds), ...(records[k].owner ? { owner: String(records[k].owner) } : {}) };
  names[n] = one;
}
writeFileSync(out + '.tmp', JSON.stringify({ ...names[NAMES[0]], names }, null, 1) + '\n'); renameSync(out + '.tmp', out);
console.log(NAMES.map((n) => n + ': ' + Object.keys(names[n].records).length + ' records of ' + names[n].undernameLimit).join('; '));
process.exit(0);
