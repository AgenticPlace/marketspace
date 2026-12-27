/* mindx-login-fork.mjs: mindx.eth signs in, is recognised, and mints names, while public minting is closed. Everything is
 * the real thing except the chain and the keys: the sign-in server (agent/src/login-server.ts) with its recognition rules,
 * real signatures, the real page in a real browser, and a local copy of Ethereum mainnet.
 * Nobody has mindx.eth's key, so on the copy mindx.eth is handed to a key made here, and the launch steps
 * (deploy/mindx-names.json) name that key where they name the holder. Nothing is sent to a real network.
 *   node ens/test/mindx-login-fork.mjs        MAINNET_RPC, BROWSER, SHOTS=folder */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), req = createRequire(join(ROOT, 'agent/package.json'));
const V = req('viem'), { generatePrivateKey, privateKeyToAccount } = req('viem/accounts'), { mainnet } = req('viem/chains');
const UP = process.env.MAINNET_RPC || 'https://ethereum-rpc.publicnode.com', NODE = 'https://ethereum-rpc.publicnode.com';
const FORK = 'http://127.0.0.1:8583', WEB = 8584, LOGIN = 8585, CDP = 9393, M = JSON.parse(readFileSync(join(ROOT, 'deploy/mindx-names.json')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), low = (a) => String(a).toLowerCase(); let pass = 0, fail = 0;
const ok = (what, good, got) => { good ? pass++ : fail++; console.log((good ? 'ok   ' : 'FAIL ') + what + (good || got === undefined ? '' : ' | ' + JSON.stringify(got))); };
const rpc = async (method, params = []) => { const j = await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
const mindx = privateKeyToAccount(generatePrivateKey()), client = privateKeyToAccount(generatePrivateKey());
const tmp = mkdtempSync(join(tmpdir(), 'mxl-')), kids = [], errors = [];

/* the wallet: it lives here, holds the two keys, and signs for the one selected */
const W = { who: client, signed: 0, sent: [] }, pub = V.createPublicClient({ chain: mainnet, transport: V.http(FORK) });
async function wallet(method, params) {
  if (/^eth_(requestA|a)ccounts$/.test(method)) return [W.who.address];
  if (method === 'eth_chainId') return '0x1';
  if (method === 'personal_sign') { W.signed++; W.message = Buffer.from(params[0].slice(2), 'hex').toString(); return W.who.signMessage({ message: { raw: params[0] } }); }
  if (method === 'eth_sendTransaction') { const t = params[0], c = V.createWalletClient({ account: W.who, chain: mainnet, transport: V.http(FORK) }); if (low(t.from) !== low(W.who.address)) throw new Error('not this account');
    const h = await c.sendTransaction({ to: t.to, data: t.data, value: BigInt(t.value ?? 0), gas: BigInt(t.gas ?? 3000000) }); W.sent.push(h); return h; }
  throw new Error('unexpected ' + method);
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const site = createServer((q, r) => {
  if (q.url === '/wallet') { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => { const { method, params } = JSON.parse(b); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(await wallet(method, params).then((result) => ({ result }), (e) => ({ error: e.message })))); }); return; }
  const f = join(ROOT, 'www', normalize(decodeURIComponent(q.url.split('?')[0]))); if (!existsSync(f) || !extname(f)) { r.statusCode = 404; return r.end(); }
  let body = readFileSync(f); if (f.endsWith('mindx.html')) body = String(body).replace('<head>', `<head><meta name="login333" content="http://127.0.0.1:${LOGIN}/login333">`);
  r.setHeader('content-type', types[extname(f)] ?? 'text/plain'); r.end(body);
});

try {
  await new Promise((r) => site.listen(WEB, '127.0.0.1', r));
  kids.push(spawn('anvil', ['--fork-url', UP, '--auto-impersonate', '--port', '8583', '--silent', '--retries', '8', '--timeout', '60000'], { stdio: 'ignore' }));
  for (let i = 0; i < 80; i++) { try { await rpc('eth_chainId'); break; } catch (e) { await sleep(400); } }
  const mined = async (h, what) => { for (let i = 0; i < 100; i++) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) { if (r.status !== '0x1') throw new Error(what + ' was reverted'); return; } await sleep(100); } throw new Error(what + ': no receipt'); };
  const as = async (from, to, data, what) => mined(await rpc('eth_sendTransaction', [{ from, to, data, gas: '0x7a1200' }]), what);
  for (const a of [M.holder, M.deployer, mindx.address, client.address]) await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']);
  const abi = V.parseAbi(['function findOwner(string) view returns (address)', 'function findTokenId(string) view returns (uint256)', 'function getResolver(string) view returns (address)', 'function unsafeTransfer(address,uint256,bytes)', 'function safeTransferFrom(address,address,uint256,uint256,bytes)', 'function open() view returns (bool)', 'function minted() view returns (uint256)']);
  const read = (address, functionName, args = []) => pub.readContract({ address, abi, functionName, args });
  const hand = async (from, to) => { const id = await read(M.ethRegistry, 'findTokenId', ['mindx']); await as(from, M.ethRegistry, V.encodeFunctionData({ abi, functionName: 'safeTransferFrom', args: [from, to, id, 1n, '0x'] }), 'handing mindx.eth over'); };
  await hand(M.holder, mindx.address);
  ok('on the copy, mindx.eth is held by a key made for this test', low(await read(M.ethRegistry, 'findOwner', ['mindx'])) === low(mindx.address));
  const swap = (d) => d.replaceAll(low(M.holder).slice(2), low(mindx.address).slice(2));
  // the two deployments come from the planned account, as their addresses follow from it; the rest from the new holder
  for (const s of M.steps.filter((x) => x.id !== 'open' && x.id !== 'lock')) await as(['registry', 'registrar'].includes(s.id) ? M.deployer : mindx.address, s.to, s.id === 'payee' ? s.data : swap(s.data), s.id);
  ok('the first seven steps are done; public minting was never opened', await read(M.registrar, 'open') === false);

  // the real sign-in server, its rules unchanged: only the Ethereum node is the copy
  for (const f of ['recognition', 'login333-chains']) writeFileSync(join(tmp, f + '.json'), readFileSync(join(ROOT, 'agent', f + '.json'), 'utf8').replaceAll(NODE, FORK));
  const srv = spawn(join(ROOT, 'agent/node_modules/.bin/tsx'), ['src/login-server.ts'], { cwd: join(ROOT, 'agent'), detached: true, stdio: ['ignore', 'ignore', 'pipe'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, LOGIN_PORT: String(LOGIN), LOGIN333_DOMAIN: '127.0.0.1:' + WEB, RECOGNITION_FILE: join(tmp, 'recognition.json'), LOGIN333_CHAINS: join(tmp, 'login333-chains.json'), MINDX_REQUESTS: join(tmp, 'requests.json') } });
  srv.stderr.on('data', (d) => errors.push('server: ' + String(d).slice(0, 300))); const L = `http://127.0.0.1:${LOGIN}/login333`;
  let up = false; for (let i = 0; i < 60 && !up; i++) { await sleep(500); up = await fetch(L + '/health').then((r) => r.ok, () => false); } ok('the sign-in server is up', up);
  kids.push({ kill() { try { process.kill(-srv.pid); } catch (e) { /* gone */ } } });

  kids.push(spawn(process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync), ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + CDP, '--user-data-dir=' + join(tmp, 'b'), '--window-size=1000,1500', 'about:blank'], { stdio: 'ignore' }));
  let tab; for (let i = 0; i < 60 && !tab; i++) { await sleep(300); tab = await fetch(`http://127.0.0.1:${CDP}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page'), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); const wait = new Map(); let n = 0;
  ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id) wait.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') errors.push('page: ' + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).slice(0, 300)); };
  const cdp = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (x) => { const o = await cdp('Runtime.evaluate', { expression: `(async()=>{const $=(i)=>document.getElementById(i),btn=(t)=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===t&&b.offsetParent);${x}})()`, awaitPromise: true, returnByValue: true }); if (o.result.exceptionDetails) throw new Error(o.result.exceptionDetails.exception?.description); return o.result.result.value; };
  const until = async (x, ms = 45000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) { const v = await ev(x).catch(() => null); if (v) return v; } return null; };
  const shot = async (f) => { if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, f + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('mindxNames', JSON.stringify({rpc:'${FORK}'}));
    { const p = { isTest: true, on(){}, removeListener(){}, request: async ({method,params}) => { const j = await (await fetch('/wallet',{method:'POST',body:JSON.stringify({method,params:params||[]})})).json(); if (j.error) throw new Error(j.error); return j.result; } };
      window.ethereum = p; const say = () => dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: { uuid: '1', name: 'Test Wallet', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>', rdns: 'test.wallet' }, provider: p }) })); addEventListener('eip6963:requestProvider', say); say(); }` });
  const visit = async (who, clean = true) => { W.who = who; if (clean) await ev(`localStorage.removeItem('aplogin.session.v1');localStorage.removeItem('aplogin.out.v1');return 1`).catch(() => 0); await cdp('Page.navigate', { url: `http://127.0.0.1:${WEB}/mindx.html` }); await sleep(1200); return until(`return /mindX mints|^open$/.test($('mx-state').textContent)&&$('mx-state').textContent`); };
  const type = async (id, v) => { await ev(`$('${id}').value='${v}';$('${id}').dispatchEvent(new Event('input'));return 1`); await sleep(1500); };
  const pick = async () => { const b = await until(`const b=[...document.querySelectorAll('button')].find(b=>/Test Wallet/.test(b.textContent)&&b.offsetParent);if(!b)return 0;b.click();return 1`); if (!b) throw new Error('the wallet list did not open: ' + await ev(`return $('mx-signin').innerText+' / '+$('mx-msg').textContent`)); };
  const text = (id) => ev(`return $('${id}').textContent`), free = (id) => until(`return !$('${id}').disabled`);

  console.log('\n## a client signs in'); await visit(client);
  ok('the page says mindX mints, and offers no public mint', /mindX mints the names itself/.test(await text('mx-mindx-line')) && await ev(`return $('mx-go').hidden`), await text('mx-mindx-line'));
  await type('mx-label', 'client-one'); await free('mx-ask'); await ev(`$('mx-ask').click();return 1`); await pick();
  ok('a real signature, over a message naming this page and account', !!(await until(`return /is asked for/.test($('mx-msg').textContent)`)) && W.signed === 1 && W.message.includes(client.address) && W.message.startsWith('127.0.0.1:' + WEB), await text('mx-msg'));
  ok('the client is not recognised as mindx.eth, and gets no mint panel', await ev(`const s=APLogin.state();return !!s.token&&!s.recognized.some(h=>h.id==='mindx-owner')&&$('mx-issue').hidden`)); ok('nothing was sent', W.sent.length === 0);
  // a page can be made to claim anything; the server is asked again
  const forged = await ev(`const s=APLogin.state();const r=await fetch(APLogin.base+'/mindx/decide',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+s.token},body:JSON.stringify({label:'client-one',decision:'confirm'})});return r.status`); ok('the client cannot confirm its own request', forged === 403, forged);

  console.log('\n## mindx.eth, before and after signing in'); await visit(mindx); await ev(`$('mx-connect').click();return 1`);
  await sleep(3000); ok('connected but not signed in: nothing on the page offers mindX', await ev(`return $('mx-issue').hidden&&!/sign in as mindx/i.test(document.body.innerText)`)); await shot('mindx-1-connected');
  const s0 = W.signed; await ev(`APLogin.open($('mx-signin'),$('mx-ask'));return 1`); await pick();   // the ordinary sign-in, the same for everyone
  ok('signed in with a real signature', !!(await until(`const s=APLogin.state();return s&&s.token`)) && W.signed === s0 + 1);
  ok('the server recognises it: holds mindx.eth', await until(`return APLogin.state().recognized.some(h=>h.id==='mindx-owner')`), await ev('return APLogin.state()'));
  ok('the panel says so', await until(`return /recognised as mindx.eth/.test($('mx-i-who').textContent)`), await text('mx-i-who'));

  console.log('\n## mindx.eth mints'); await type('mx-i-label', 'firstlight');
  ok('for itself, with no price', await until(`return $('mx-i-go').textContent==='Mint firstlight.mindx.eth'&&!$('mx-i-go').disabled&&$('mx-i-line').textContent.includes('${mindx.address}')`), await text('mx-i-line'));
  await ev(`$('mx-i-go').click();return 1`); ok('minted', await until(`return /now belongs to/.test($('mx-i-msg').textContent)`, 90000), await text('mx-i-msg')); await shot('mindx-2-minted');
  ok('the registry shows mindx.eth holding firstlight.mindx.eth', low(await read(M.registry, 'findOwner', ['firstlight'])) === low(mindx.address)); ok('in one transaction it signed itself', W.sent.length === 1);
  ok('ENS resolves it to mindx.eth', low(await pub.getEnsAddress({ name: 'firstlight.mindx.eth', universalResolverAddress: V.getAddress('0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe') }) ?? '') === low(mindx.address));
  ok('the visit\'s record has the recognition', /recognised by the server as the holder of mindx\.eth/.test(await text('mx-trace')));

  console.log('\n## mindx.eth mints for the client who asked');
  const row = (t) => `const b=[...$('mx-req-rows').querySelectorAll('button')].find(b=>b.textContent==='${t}');if(!b||b.disabled)return 0;b.click();return 1`;
  ok('confirms the request', await until(row('Confirm')) && await until(`return /to be issued/.test($('mx-req-rows').textContent)`)); ok('and mints it', await until(row('Issue')) && await until(`return /marked issued/.test($('mx-req-msg').textContent)`, 90000), await text('mx-req-msg')); await shot('mindx-3-client');
  ok('the client holds client-one.mindx.eth', low(await read(M.registry, 'findOwner', ['client-one'])) === low(client.address)); ok('the client paid and sent nothing', (await rpc('eth_getTransactionCount', [client.address, 'latest'])) === '0x0');
  ok('public minting is still closed, and only mindx.eth\'s two names were made', await read(M.registrar, 'open') === false && await read(M.registrar, 'minted') === 2n);

  console.log('\n## recognition is read when it matters'); await type('mx-i-label', 'toolate'); await free('mx-i-go'); await hand(mindx.address, M.holder); const k = W.sent.length; await ev(`$('mx-i-go').click();return 1`);
  ok('once mindx.eth is held by another wallet, the same sign-in mints nothing', await until(`return /does not recognise/.test($('mx-i-msg').textContent)`, 60000) && W.sent.length === k, await text('mx-i-msg'));
  ok('no script error, and none on the server', errors.length === 0, errors);
} catch (e) { fail++; console.log('FAIL stopped: ' + (e.stack ?? e)); }
console.log(`\nmindx-login-fork: ${pass} passed, ${fail} failed (a local copy; nothing was sent to a real network)`);
for (const k of kids) k.kill(); site.close(); await sleep(800); try { rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* closing */ } process.exit(fail ? 1 : 0);
