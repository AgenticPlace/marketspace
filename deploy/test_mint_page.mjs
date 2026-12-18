#!/usr/bin/env node
/* test_mint_page.mjs: mint an agent on www/mint.html in a real browser, through to its ERC-8004 entry, on a local copy of
 * Base Sepolia, where the whole suite and the standard's own IdentityRegistry are. New work, 2026-12-16.
 *
 *   node deploy/test_mint_page.mjs          needs anvil and Brave or Chrome (BROWSER=path); SHOTS=folder keeps screenshots
 *
 * The site's chain list is changed only in what this test serves, not on disk. The wallet is a stand-in that knows the
 * copy alone, so nothing can reach a real network. */
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), CID = 84532, FORK = 'http://127.0.0.1:8596', WHO = '0x7070707070707070707070707070707070707071', NEXT = '0x7171717171717171717171717171717171717172';
const D = JSON.parse(readFileSync(join(ROOT, 'contracts/inft4/deployments/84532/base-sepolia.json'))), REG = '0x8004A818BFB912233c491871b3d84c89A494BD9e';
const BROWSER = process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
let pass = 0, fail = 0, identity = true; const ok = (name, cond, got) => { cond ? pass++ : fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond || got === undefined ? '' : ': ' + got)); return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const rpc = async (method, params = []) => { const j = await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
const cast = (to, sig, ...a) => execFileSync('cast', ['call', to, sig, ...a.map(String), '--rpc-url', FORK], { encoding: 'utf8' }).trim().replace(/ \[.*\]$/, '').replace(/^"|"$/g, '');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const site = createServer((q, r) => { const path = decodeURIComponent(q.url.split('?')[0]); try {
  let body = readFileSync(join(ROOT, 'www', normalize(path)));
  if (path === '/chains.json') { const d = JSON.parse(body); d.home = CID; d.feed = {};
    d.inft[CID] = { network: 'Base Sepolia', rpc: FORK, explorer: 'https://sepolia.basescan.org', valueScale: '1', feeUnit: 'wei', audited: false, ...Object.fromEntries(['Agency', 'iNFT_7857', 'ERC6551Registry', 'iNFTAccount', 'iNFTEvolution', 'dNFTEvolution', 'iNFTAttributes', 'THOT_v3'].map((k) => [k, D[k]])), ...(identity ? { identity: REG } : {}) };
    d.builtin = d.builtin.filter((b) => b.chainId !== CID).concat({ chainId: CID, name: 'Base Sepolia', shortName: 'basesep', testnet: true, nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, rpc: [FORK], explorers: [{ url: 'https://sepolia.basescan.org' }] }); body = JSON.stringify(d); }
  r.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/plain', 'cache-control': 'no-store' }); r.end(body); } catch (e) { r.writeHead(404); r.end(); } });
await new Promise((r) => site.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + site.address().port;
const dir = mkdtempSync(join(tmpdir(), 'mint-'));
const anvil = spawn('anvil', ['--fork-url', process.env.UPSTREAM || 'https://sepolia.base.org', '--chain-id', String(CID), '--auto-impersonate', '--port', '8596', '--silent', '--retries', '8', '--timeout', '60000'], { stdio: 'ignore' });
const brave = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9378', '--user-data-dir=' + dir, '--window-size=1100,1400', 'about:blank'], { stdio: 'ignore' });
const stop = () => { for (const p of [anvil, brave]) try { p.kill(); } catch (e) { /* gone */ } site.close(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* still closing */ } process.exit(fail ? 1 : 0); }, 800); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
let ws, seq = 0; const waits = new Map(), errors = [];
const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waits.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const text = (id) => js(`document.getElementById('${id}').textContent`), sent = () => js('window.__w.sent.length');
const until = async (f, ms = 90000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) if (await f().catch(() => false)) return true; return false; };
const shot = async (name) => { if (!process.env.SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
async function page(path) { await cdp('Page.navigate', { url: base + path }); await sleep(1200); }
async function fill(name) { // the form, then the dry run
  await page('/mint.html'); await until(async () => /Base Sepolia/.test(await text('mt-chain-name')) && await js(`document.querySelectorAll('#mt-facts tr').length > 2`));
  await js(`for (const [i, v] of [['mt-label', ${JSON.stringify(name)}], ['mt-content', ${JSON.stringify(name + ' is an agent made by a test, ' + Date.now())}], ['mt-desc', 'Café, tested']]) { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('input')); }`);
  await js(`document.getElementById('mt-connect').click()`); await until(async () => /holds/.test(await text('mt-who'))); await sleep(900);
}
const dry = async () => { await js(`document.getElementById('mt-check').click()`); await until(async () => (await js(`document.getElementById('mt-check').disabled`)) === false && (await text('mt-sim')).length > 60); return text('mt-sim'); };
const go = async () => { await js(`document.getElementById('mt-go').click()`); await sleep(500); await until(async () => /^Done|stopped|ERC-8004 registration on the card|closed the wallet|refused/.test(await text('mt-msg')), 120000); await sleep(1500); return text('mt-msg'); };
const card = () => js(`[...document.querySelectorAll('#mt-result-facts tr')].map(x => x.textContent).join('\\n')`);
const last = () => cast(D.iNFT_7857, 'totalMinted()(uint256)'), tbaOf = (id) => cast(D.ERC6551Registry, 'account(address,bytes32,uint256,address,uint256)(address)', D.iNFTAccount, '0x' + '00'.repeat(32), CID, D.iNFT_7857, id);
const agentOf = (id) => cast(D.iNFT_7857, 'getAgentId(uint256)(string)', id), press = () => js(`[...document.querySelectorAll('#mt-result-facts button')].find(b => b.textContent === 'Register it').click()`);

try {
  if (!ok('the copy of Base Sepolia is up', await until(async () => Number(await rpc('eth_chainId')) === CID, 60000))) throw new Error('no copy');
  await rpc('anvil_setBalance', [WHO, '0x3635c9adc5dea00000']);
  let tabs; await until(async () => (tabs = await (await fetch('http://127.0.0.1:9378/json')).json()).some((t) => t.type === 'page'), 30000);
  ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const [res, rej] = waits.get(d.id); waits.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__w = { sent: [], asks: 0, declineAt: 0 };
    window.ethereum = { on() {}, async request({ method, params }) { const w = window.__w;
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return ['${WHO}'];
      if (method === 'eth_chainId') return '0x${CID.toString(16)}';
      if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') return null;
      if (method === 'eth_sendTransaction' && ++w.asks === w.declineAt) throw Object.assign(new Error('User rejected the request'), { code: 4001 });
      const j = await (await fetch('${FORK}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
      if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code }); if (method === 'eth_sendTransaction') w.sent.push(j.result); return j.result; } };` });

  // the whole way
  await fill('whole-way'); ok('the ERC-8004 box is there and ticked', await js(`!document.getElementById('mt-8004-f').hidden && document.getElementById('mt-8004').checked`));
  let m = await dry(); ok('a small gas cost is not shown as 0', !/about 0 /.test(m), m); ok('the dry run says five confirmations', /five times/.test(m), m); await shot('mint-1-form');
  m = await go(); const a = last(), ta = tbaOf(a), na = agentOf(a);
  ok('it finishes, with five transactions', /^Done/.test(m) && (await sent()) === 5, m + ' / ' + await sent()); await shot('mint-2-done');
  const steps = await js(`[...document.querySelectorAll('#mt-steps li')].map(x => x.textContent)`); ok('each of the five has its line and its link', steps.length === 5 && steps.every((x) => /view the transaction/.test(x)), steps.join(' | '));
  const gas = []; for (const h of await js('window.__w.sent')) gas.push(Number((await rpc('eth_getTransactionReceipt', [h])).gasUsed)); console.log('     gas: mint, release, account, register, link = ' + gas.join(', '));
  ok('the token names a registry number', /^\d+$/.test(na), na);
  ok('the registry gives that number to the agent\'s own account', same(cast(REG, 'ownerOf(uint256)(address)', na), ta)); ok('and names that account as the agent\'s wallet', same(cast(REG, 'getAgentWallet(uint256)(address)', na), ta));
  ok('the registry names the token', Buffer.from(cast(REG, 'getMetadata(uint256,string)(bytes)', na, 'inft').slice(2), 'hex').toString() === `eip155:${CID}/erc721:${D.iNFT_7857}/${a}`);
  const file = JSON.parse(Buffer.from(cast(REG, 'tokenURI(uint256)(string)', na).split('base64,')[1], 'base64').toString()); ok('its file carries the agent\'s name and text, accents and all', file.name === 'whole-way' && file.description === 'Café, tested' && file.services.some((s) => s.endpoint === `eip155:${CID}:${ta}`), JSON.stringify(file));
  m = await card(); ok('the card shows the entry, owned by the agent\'s account', m.includes('agent #' + na) && /owned by the agent's own account/.test(m), m);

  // stopped between registering and linking
  await fill('stopped'); await dry(); await js('window.__w.declineAt = 5'); m = await go(); const b = last(), held = () => Number(cast(REG, 'balanceOf(address)(uint256)', tbaOf(b)));
  ok('declining the link says what is left', /Finish its ERC-8004 registration/.test(m) && held() === 1 && agentOf(b) === '', m);
  let n = await sent(); await press(); await until(async () => agentOf(b) !== ''); await sleep(800);
  ok('the card\'s button links the same entry, and does not register twice', (await sent()) === n + 1 && held() === 1 && same(cast(REG, 'ownerOf(uint256)(address)', agentOf(b)), tbaOf(b)), agentOf(b));

  // the same stop, in a browser that forgot the number
  await fill('forgot'); await dry(); await js('window.__w.declineAt = 5'); await go(); const c = last(), key = `ap8004:${CID}:${D.iNFT_7857.toLowerCase()}:${c}`, num = await js(`localStorage.getItem('${key}')`); await js(`localStorage.removeItem('${key}')`);
  n = await sent(); await press(); await until(async () => /Enter the number/.test(await card())); ok('without the number it asks, and sends nothing', /Enter the number/.test(await card()) && (await sent()) === n);
  const give = async (v) => { await js(`document.querySelector('#mt-result-facts input').value = '${v}'`); await press(); await sleep(2500); };
  await give(na); ok('another agent\'s number is refused', (await sent()) === n && agentOf(c) === '' && /does not give agent/.test(await card()), await card());
  await give(num); await until(async () => agentOf(c) !== ''); ok('its own number is linked', agentOf(c) === num, agentOf(c));

  // an agent's card opened by its address, with the wallet found after it: how the founding agents are registered
  await fill('by-address'); await js(`document.getElementById('mt-8004').click()`); await dry(); await go(); const e = last(); await page('/mint.html?chain=' + CID + '&id=' + e);
  ok('a card opened by address offers its holder the button, once', await until(() => js(`[...document.querySelectorAll('#mt-result-facts button')].filter(b => b.textContent === 'Register it').length === 1 && document.querySelectorAll('#mt-result-facts tr').length === 5`), 30000), await card());
  await press(); await until(async () => agentOf(e) !== ''); ok('and it registers from there', /^\d+$/.test(agentOf(e)) && same(cast(REG, 'ownerOf(uint256)(address)', agentOf(e)), tbaOf(e)));

  // left out, then done later
  await fill('later'); await js(`document.getElementById('mt-8004').click()`); m = await dry(); ok('with the box cleared it is three confirmations', /three times/.test(m), m); m = await go(); const d = last(); ok('and the mint is complete without it', /^Done/.test(m) && (await sent()) === 3 && agentOf(d) === '', m);
  await press(); await until(async () => agentOf(d) !== ''); ok('the card registers it afterwards', /^\d+$/.test(agentOf(d)) && same(cast(REG, 'ownerOf(uint256)(address)', agentOf(d)), tbaOf(d)));

  // the token page, and a sale
  await page('/inft.html?id=' + a); await until(async () => /linked|claimed|not/.test(await text('in-8004-state')), 60000); ok('the token page calls it linked, held by the token\'s account', (await text('in-8004-state')) === 'linked' && /token's own account/.test(await text('in-8004-note')), await text('in-8004-state') + ': ' + await text('in-8004-note')); await shot('mint-3-token');
  await rpc('eth_sendTransaction', [{ from: WHO, to: D.iNFT_7857, data: execFileSync('cast', ['calldata', 'transferFrom(address,address,uint256)', WHO, NEXT, a], { encoding: 'utf8' }).trim() }]); await sleep(500);
  ok('after a sale the new holder controls the entry through the same account', same(cast(D.iNFT_7857, 'ownerOf(uint256)(address)', a), NEXT) && same(cast(ta, 'owner()(address)'), NEXT) && same(cast(REG, 'ownerOf(uint256)(address)', na), ta) && same(cast(REG, 'getAgentWallet(uint256)(address)', na), ta));

  // a chain without the registry, as Hedera mainnet is today
  identity = false; await fill('no-registry'); ok('without a registry the box is not shown', await js(`document.getElementById('mt-8004-f').hidden`)); m = await dry(); ok('and the mint is three confirmations', /three times/.test(m), m); m = await go(); ok('and it finishes', /^Done/.test(m) && (await sent()) === 3, m);
  ok('no script error on the pages', errors.length === 0, errors[0]);
} catch (e) { ok('the test ran to the end', false, e.message); }
console.log(`\nmint page on a copy of Base Sepolia: ${pass} passed, ${fail} failed (nothing was sent to a real network)`);
stop();
