#!/usr/bin/env node
/* server.mjs: the mindx.eth names deployer on this machine only, apart from every other deployer.
 *
 *   node deploy/mindx-local/server.mjs [port]      then open  http://127.0.0.1:7879/
 *
 * It serves one page: the steps of deploy/mindx-names.json (deploy/publish_mindx.py) with the same script the gated
 * page uses (deploy/docroot/overlord/src/mindx.js), plus step 0, the transfer of mindx.eth to the plan's holder
 * (transfer.js). The page reads Ethereum and opens your own wallet for each signature. This script holds no key,
 * sends nothing, answers 127.0.0.1 and localhost only, and reads its files again on every request. No dependencies. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const SRC = path.join(ROOT, 'deploy/docroot/overlord/src'), WWW = path.join(ROOT, 'www');
const PORT = Number(process.argv[2] || 7879), LIVE = 'https://agenticplace.pythai.net/marketspace/';
const read = (p) => fs.readFileSync(p, 'utf8');

function page() {
  let t = read(path.join(SRC, 'mindx.html'));
  const cut = (a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i); if (i < 0 || j < 0) throw new Error('mindx.html changed: ' + a); t = t.slice(0, i) + t.slice(j + b.length); };
  t = t.replace(/<title>[^<]*<\/title>/, '<title>mindX: open the mindx.eth names (this machine)</title>\n<link rel="stylesheet" href="ap.css">\n<style>.steps li{margin:.45rem 0}.bad{color:var(--bad)}code{overflow-wrap:anywhere}</style>');
  cut('  <p><a class="cta alt" href="source.html#sovereign_names.sol">', '\n');           // the other deployers' links
  t = t.replace('href="../mindx.html"', 'href="' + LIVE + 'mindx.html"').replace(/ \(<a href="source\.html[^)]*\)/g, '');
  t = t.replace('<main class="wrap">', `<main class="wrap">
<section class="card wide"><h2>0. Move mindx.eth to its new wallet <span id="mt-state" class="tag">reading</span></h2>
  <p class="muted">The plan names a wallet that holds mindx.eth and nothing else. Until the name is there, no step below can be signed. One transaction, from the wallet that holds mindx.eth today. mindx.eth's own address record does not change with it.</p>
  <div class="table"><table class="jd-kv"><tbody>
    <tr><th>Holds mindx.eth now</th><td><code id="mt-owner">reading</code></td></tr>
    <tr><th>New wallet (the plan's holder)</th><td><code id="mt-new">reading</code></td></tr>
    <tr><th>New wallet's ETH, for the gas of the steps</th><td id="mt-bal">reading</td></tr>
  </tbody></table></div>
  <div id="mt-form"><p><label><input type="checkbox" id="mt-sure"> The new wallet's key is imported, and a small payment to it and back has worked.</label></p>
  <p><button id="mt-go" class="cta" type="button" disabled>Transfer mindx.eth</button></p></div>
  <p id="mt-msg" class="muted" role="status" aria-live="polite"></p>
</section>`);
  return t.replace('<script type="module" src="mindx.js"></script>', '<script type="module" src="mindx.js"></script>\n<script type="module" src="transfer.js"></script>');
}
const script = () => read(path.join(SRC, 'mindx.js')).replace(new RegExp(LIVE.replace(/[.]/g, '\\.') + '(mindx-ledger|pai-oracle)\\.js(\\?v=[0-9a-f]+)?', 'g'), './$1.js');
const ROUTES = {
  '/': () => ['text/html; charset=utf-8', page()],
  '/mindx.js': () => ['text/javascript; charset=utf-8', script()],
  '/transfer.js': () => ['text/javascript; charset=utf-8', read(path.join(HERE, 'transfer.js'))],
  '/mindx.json': () => ['application/json', read(path.join(ROOT, 'deploy/mindx-names.json'))],
  '/mindx-ledger.js': () => ['text/javascript; charset=utf-8', read(path.join(WWW, 'mindx-ledger.js'))],
  '/pai-oracle.js': () => ['text/javascript; charset=utf-8', read(path.join(WWW, 'pai-oracle.js'))],
  '/ap.css': () => ['text/css; charset=utf-8', read(path.join(HERE, 'ap.css'))],
};
http.createServer((req, res) => {
  const host = String(req.headers.host || '').replace(/:\d+$/, ''), url = (req.url || '/').split('?')[0];
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
  if (host !== '127.0.0.1' && host !== 'localhost') return send(403, 'text/plain', 'this machine only\n');
  if (req.method !== 'GET' || !ROUTES[url]) return send(404, 'text/plain', 'not found\n');
  try { const [type, body] = ROUTES[url](); send(200, type, body); } catch (e) { send(500, 'text/plain', String(e.message || e) + '\n'); }
}).listen(PORT, '127.0.0.1', () => console.log('mindx.eth names deployer, this machine only: http://127.0.0.1:' + PORT + '/'));
