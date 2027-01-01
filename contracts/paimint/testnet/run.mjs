#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// run.mjs: the page that signs the test network run, on this machine only.   node testnet/run.mjs [--port 8812]
//   --record   when the run is complete, writes its addresses and transactions into ready.json
// Needs `forge build` here, and PAIVerifier's build from PAIbridge (env PAIVERIFIER). The wallet signs; no key comes here.
import { createServer } from 'node:http'; import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'; import { join, dirname, extname, normalize } from 'node:path'; import { homedir } from 'node:os'; import { fileURLToPath } from 'node:url';
import { Run, problems } from './plan.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), SITE = join(HERE, '../../../deploy/main-pages'), i = process.argv.indexOf('--port'), PORT = i > 0 ? Number(process.argv[i + 1]) : 8812, S = JSON.parse(readFileSync(join(HERE, 'settings.json'), 'utf8')), missing = problems(S);
const R = new Run({ settings: S, file: join(HERE, 'state/run.json'), out: process.env.FORGE_OUT || join(HERE, '../out'), verifierOut: process.env.PAIVERIFIER || join(homedir(), 'PAIbridge/out/verifier.sol/PAIVerifier.json') });
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
if (process.argv.includes('--record')) {
  const c = await R.credits(), d = R.st.done; if (!c.length || !d.withdraw) { console.log('Not complete yet:', c.length ? 'the withdrawal is missing' : 'nothing was credited'); process.exit(1); }
  const f = join(HERE, '../ready.json'), j = JSON.parse(readFileSync(f, 'utf8')); Object.assign(j.testnet, { chain: S.chain, rpc: S.rpc, PaiMint: R.st.at.paimint, PAIin: R.st.at.paiin, creditedTx: c[0].tx, withdrawTx: d.withdraw }); writeFileSync(f, JSON.stringify(j, null, 2) + '\n'); console.log('Written into ready.json. Run ready.mjs to have it checked on chain.'); process.exit(0);
}
for (const f of Object.values(R.art)) if (!existsSync(f)) { console.log('Not built:', f); process.exit(1); }
let busy = Promise.resolve(); const turn = (f) => (busy = busy.then(f, f));
const view = async () => { if (missing.length) return { missing, settings: join(HERE, 'settings.json') }; const steps = await R.steps(); if (R.st.at.paiin) { mkdirSync(join(HERE, 'state'), { recursive: true }); R.watchers().forEach((w, k) => writeFileSync(join(HERE, `state/watcher-${k + 1}.json`), JSON.stringify(w, null, 2) + '\n')); } return { missing: [], chain: S.chain, rpc: S.rpc, overlord: S.overlord, steps, credits: await R.credits(), watchers: R.st.at.paiin ? R.watchers().map((w, k) => `~/agenticplace/keycreator/with-password.sh ${['buyer-1', 'blox-relayer'][k]} -- node paiin/watch.mjs testnet/state/watcher-${k + 1}.json --password-file {PW}`) : [], pay: R.page().open }; };
createServer(async (q, r) => {
  const end = (c, b, t = 'application/json') => { r.writeHead(c, { 'content-type': t, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' }); r.end(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b)); };
  try {
    if (q.headers.host !== `127.0.0.1:${PORT}`) return end(403, 'only 127.0.0.1', 'text/plain'); const p = new URL(q.url, 'http://x').pathname;
    if (q.method === 'POST') { if (q.headers.origin !== `http://127.0.0.1:${PORT}` || q.headers['content-type'] !== 'application/json') return end(403, { error: 'refused' }); let b = ''; for await (const c of q) { b += c; if (b.length > 2000) return end(413, { error: 'too long' }); } const j = JSON.parse(b); if (p !== '/api/sent') return end(404, { error: 'no such call' }); await turn(() => R.sent(String(j.id), String(j.hash))); return end(200, await turn(view)); }
    if (p === '/') return end(200, readFileSync(join(HERE, 'run.html')), TYPE['.html']); if (p === '/api/state') return end(200, await turn(view));
    if (p === '/pay/paiin.json') return end(200, R.page());   // the site's own payment page, with this run's settings
    if (p === '/pay/paimint.js') return end(200, readFileSync(join(SITE, 'paimint.js'), 'utf8').replace('export const CHAINS = {', `export const CHAINS = { 84532: { name: 'Base Sepolia, a test network', rpc: ${JSON.stringify(S.rpc)} },`), TYPE['.js']);
    if (p.startsWith('/pay/')) { const f = normalize(join(SITE, decodeURIComponent(p.slice(5)))); if (f.startsWith(SITE + '/') && TYPE[extname(f)] && existsSync(f)) return end(200, readFileSync(f), TYPE[extname(f)]); } return end(404, 'not here', 'text/plain');
  } catch (e) { end(400, { error: String(e.stderr || e.message).trim().split('\n')[0].slice(0, 300) }); }
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/`, missing.length ? '· still to fill in settings.json: ' + missing.join('; ') : ''));
