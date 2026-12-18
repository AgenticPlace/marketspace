#!/usr/bin/env node
// publish_logos.mjs: put the four name logos on Arweave through ar.io's upload service (mainnet: permanent, public).
// Each image is one item, signed with a key made here and not kept, under the free size, so nothing is paid.
// A name's logo is then set to its id by the name's owner (console.ar.io, or ANT.setLogo). Writes logos/logos.json.
//   node deploy/arns-sites/publish_logos.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const P = await import(new URL('../../www/overlord-publish.js', import.meta.url).href);
const cfg = JSON.parse(readFileSync(new URL('../../www/arns-mint.json', import.meta.url))).turbo;
const dir = new URL('./logos/', import.meta.url), signer = await P.browserSigner(), out = {};
for (const name of ['deltaverse', 'bankon', 'overlord', 'dreamodus']) {
  const data = new Uint8Array(readFileSync(new URL(name + '.jpg', dir)));
  const tags = [{ name: 'Content-Type', value: 'image/jpeg' }, { name: 'App-Name', value: 'OVERLORD-Names' }, { name: 'Title', value: name + ' logo' }];
  const item = await P.dataItem(data, tags, signer);
  const res = await fetch(cfg.upload + '/v1/tx/solana', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: item.raw });
  const text = await res.text(); if (!res.ok) throw new Error(name + ': Turbo answered ' + res.status + ' ' + text.slice(0, 200));
  const j = JSON.parse(text); if (j.id !== item.id) throw new Error(name + ': stored under another id');
  out[name] = { id: item.id, bytes: data.length, winc: j.winc || '0' }; console.log(name, item.id, data.length, 'B', 'winc', j.winc);
}
writeFileSync(new URL('logos.json', dir), JSON.stringify({ at: new Date().toISOString(), gateway: cfg.gateway, logos: out }, null, 2) + '\n');
