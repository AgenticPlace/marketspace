#!/usr/bin/env node
// publish-test.mjs: publish a two-file folder with www/overlord-publish.js to ar.io's TEST service and read it back.
// Files there are deleted after a few days; nothing goes to Arweave mainnet and nothing is paid.
//   node deploy/arns-bundle/publish-test.mjs
const P = await import(new URL('../../www/overlord-publish.js', import.meta.url).href);
const cfg = { upload: 'https://upload.services.ar-io.dev', payment: 'https://payment.services.ar-io.dev' };
const enc = new TextEncoder();
const files = [['site/index.html', '<!doctype html><title>test</title><link rel=stylesheet href=css/a.css><p>publish test ' + Date.now()], ['site/css/a.css', 'p{color:green}'], ['site/.DS_Store', 'x']]
  .map(([path, s]) => ({ path, bytes: enc.encode(s), size: enc.encode(s).length }));
const info = await P.turboInfo(cfg); console.log('info', JSON.stringify(info));
const pl = P.plan(files, info.limit, 'OVERLORD-Names');
console.log('plan', pl.items.map((i) => i.path + ' ' + i.itemBytes + (i.free ? ' free' : ' paid')).join(' | '), 'index', pl.index, 'problem', JSON.stringify(pl.problem));
const out = await P.publish(pl, { cfg, appName: 'OVERLORD-Names', progress: (d, t, p) => console.log('  ', d + '/' + t, p) });
console.log('result', JSON.stringify(out));
await new Promise((r) => setTimeout(r, 4000));
for (const u of ['https://ar-io.dev/raw/' + out.id, 'https://ar-io.dev/' + out.id + '/', 'https://ar-io.dev/' + out.id + '/css/a.css']) { const r = await fetch(u); console.log(r.status, r.headers.get('content-type'), (await r.text()).slice(0, 150).replace(/\n/g, ' ')); }
console.log('big plan', P.plan([{ path: 'index.html', size: 10, bytes: new Uint8Array(10) }, { path: 'big.png', size: 200000, bytes: new Uint8Array(1) }], 107520, 'x').paid.map((i) => i.path));
console.log('no index', P.plan([{ path: 'a/x.png', size: 1 }, { path: 'a/y.png', size: 1 }], 107520, 'x').problem);
