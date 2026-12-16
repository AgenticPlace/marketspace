#!/usr/bin/env node
/* test_launch_page.mjs: press 1, 2, 3 on the OVERLORD's launch page (deploy/docroot/overlord/src/launch.html) in a real
 * browser, against a local copy of a live chain, with a stand-in wallet. New work, 2026-12-15.
 *
 *   node deploy/test_launch_page.mjs suite:8453                          needs anvil and Brave or Chrome (BROWSER=path)
 *   node deploy/test_launch_page.mjs names:1 token:1 mind:1 suite:1      several, one after another, on one copy
 *   GATED=1 ...    the files as the gate sends them (private/*.php, from build.py) instead of src/
 *   SHOTS=folder   keep screenshots
 *
 * It starts the copy, the site, a stand-in Sourcify and the browser itself, and stops them. The signers are given coins
 * on the copy, whose gas price is not the live one. Nothing is sent to a real network: the wallet only knows the copy, which signs for any address. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'deploy/docroot/overlord/src'), PRIV = join(ROOT, 'deploy/docroot/overlord/private');
const want = process.argv.slice(2); if (!want.length) { console.error('usage: test_launch_page.mjs <launch> [<launch>…], e.g. suite:8453'); process.exit(2); }
const I = JSON.parse(readFileSync(join(SRC, 'inft.json'))), N = JSON.parse(readFileSync(join(SRC, 'mindx.json')));
const OF = (id) => { const [k, c] = id.split(':'); return k === 'suite' ? I.chains.find((x) => x.chainId === +c) : k === 'names' ? N : I[k].chains[0]; };
const cid = OF(want[0]).chainId; if (want.some((w) => OF(w).chainId !== cid)) { console.error('one chain at a time'); process.exit(2); }
const BROWSER = process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const FORK = 'http://127.0.0.1:8597', OUTSIDER = '0x7070707070707070707070707070707070707071', GATED = !!process.env.GATED;
const { keccak256 } = await import(join(SRC, 'viem.js')), KECCAK = (x) => keccak256(new TextEncoder().encode(x));
let pass = 0, fail = 0; const ok = (name, cond, got) => { cond ? pass++ : fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond || got === undefined ? '' : ': ' + got)); return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method, params = []) => { const j = await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };

/* the site and the stand-in Sourcify */
const T = { sources: false, bend: null }, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const part = (f) => readFileSync(join(PRIV, f + '.php'), 'utf8').split('?>\n').slice(1).join('?>\n').replace(/https:\/\/agenticplace\.pythai\.net\/overlord\/viem-[^']+/g, () => base + '/overlord/viem.js');
const site = createServer((q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]); const send = (code, body, type) => { r.writeHead(code, { 'content-type': type || 'text/plain', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); r.end(body); };
  if (path.startsWith('/sourcify/v2/contract/')) return T.sources ? send(200, JSON.stringify({ match: 'exact_match' }), TYPES['.json']) : send(404, '{"match":null}', TYPES['.json']);
  let name = path.replace('/overlord/', '').replace('/gated/', ''), body;
  try {
    if (path === '/overlord/launch.html' && GATED) body = '<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="/ap.css"><body>' + part('launch.html') + `<script>window.overlordGet=(n)=>fetch('/gated/'+n);window.overlordGet('launch.js').then(r=>r.text()).then(js=>{const s=document.createElement('script');s.type='module';s.src=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));document.body.append(s)})</script>`;
    else if (path.startsWith('/gated/')) body = part(name);
    else if (path.startsWith('/overlord/') && existsSync(join(SRC, name))) body = readFileSync(join(SRC, name));
    else body = readFileSync(join(ROOT, 'www', normalize(path)));
    if (T.bend && name === T.bend.file) body = T.bend.f(JSON.parse(body));
    send(200, body, TYPES[extname(name)]);
  } catch (e) { send(404, 'not found'); }
}); await new Promise((r) => site.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + site.address().port;

/* the copy of the chain, and the browser */
const UP = process.env.UPSTREAM || OF(want[0]).rpc, dir = mkdtempSync(join(tmpdir(), 'launch-'));
const anvil = spawn('anvil', ['--fork-url', UP, '--chain-id', String(cid), '--auto-impersonate', '--port', '8597', '--silent', '--retries', '8', '--timeout', '60000', ...(process.env.ANVIL || '').split(' ').filter(Boolean)], { stdio: 'ignore' });
const brave = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9377', '--user-data-dir=' + dir, '--window-size=1280,1500', 'about:blank'], { stdio: 'ignore' });
const stop = () => { for (const p of [anvil, brave]) try { p.kill(); } catch (e) { /* gone */ } site.close(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* the browser is still closing */ } process.exit(fail ? 1 : 0); }, 800); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
let ws, seq = 0; const waits = new Map(), errors = [];
const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waits.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const text = (id) => js(`document.getElementById('${id}').textContent`), off = (n) => js(`document.getElementById('ln-${n}').disabled`);
const until = async (f, ms = 240000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) if (await f().catch(() => false)) return true; return false; };
const idle = () => until(async () => !(await off(1)) && !/reading/.test(await text('ln-state')));
const press = async (n) => { await js(`document.getElementById('ln-${n}').click()`); await sleep(400); await idle(); return text('ln-msg'); };
const tick = () => js(`document.querySelectorAll('#ln-accept input').forEach(i => { if (!i.checked) i.click(); })`);
const sent = () => js('window.__w.sent.length'), wallet = (o) => js(`Object.assign(window.__w, ${JSON.stringify(o)})`);
const shot = async (name) => { if (!process.env.SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(join(process.env.SHOTS, name.replace(':', '-') + '.png'), Buffer.from(r.data, 'base64')); };
let script = null;
async function page(id, account) { // a fresh load; what the page kept in the browser stays
  if (script) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('overlordDeploy', JSON.stringify({rpc:{${[8453, 1, 16661, 295].map((c) => `"${c}":"${FORK}"`)}},sourcify:'${base}/sourcify'}));
    window.__w = { account: '${account}', chain: 0x539, sent: [], asks: 0, declineAt: 0, starveAt: 0 };
    window.ethereum = { on() {}, async request({ method, params }) { const w = window.__w;
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [w.account];
      if (method === 'eth_chainId') return '0x' + w.chain.toString(16);
      if (method === 'wallet_switchEthereumChain') { if (!w.knows) throw Object.assign(new Error('unknown chain'), { code: 4902 }); w.chain = Number(params[0].chainId); return null; }
      if (method === 'wallet_addEthereumChain') { w.knows = true; return null; }
      if (method !== 'eth_sendTransaction') throw new Error('unexpected ' + method);
      w.asks++; if (w.asks === w.declineAt) throw Object.assign(new Error('User rejected'), { code: 4001 });
      const tx = { ...params[0] }; if (w.asks === w.starveAt) tx.gas = '0x' + Math.floor(Number(tx.gas) * 0.7).toString(16);
      const j = await (await fetch('${FORK}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [tx] }) })).json();
      if (j.error) throw new Error(j.error.message); w.sent.push({ ...params[0], hash: j.result }); return j.result; } };` })).identifier;
  await cdp('Page.navigate', { url: base + '/overlord/launch.html?launch=' + id }); await sleep(800); await until(async () => /launch lists could not/.test(await text('ln-msg')) || !(await off(1))); await idle();
}
const runtime = async (a) => (await rpc('eth_getCode', [a, 'latest'])).length > 2;

try {
  if (!ok('the copy of chain ' + cid + ' is up', await until(async () => Number(await rpc('eth_chainId')) === cid, 60000))) throw new Error('no copy');
  let tabs; await until(async () => (tabs = await (await fetch('http://127.0.0.1:9377/json')).json()).some((t) => t.type === 'page'), 30000);
  ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const [res, rej] = waits.get(d.id); waits.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  await cdp('Page.enable'); await cdp('Runtime.enable');

  for (const id of want) {
    const c = OF(id), kind = id.split(':')[0], signer = kind === 'names' ? N.deployer : I.deployer, openId = { suite: 'open-agency', names: 'open' }[kind];
    const file = kind === 'names' ? 'mindx.json' : 'inft.json', say = (t) => id + ': ' + t; T.sources = false; console.log('\n## ' + id);
    // a stranger, and a press out of order
    await rpc('anvil_setBalance', [signer, '0x1']); await page(id, OUTSIDER);
    ok(say('opens on this launch, with Deploy and Open locked'), (await off(2)) && (await off(3)) && /^1/.test(await text('ln-1')), await text('ln-title'));
    let m = await press(1); ok(say('a signer without enough coins fails the check'), /^Not passed: the signer holds/.test(m), m);
    await rpc('anvil_setBalance', [signer, '0x3635c9adc5dea00000']);
    m = await press(1); ok(say('1 Check passes, and says the wallet is not the signer'), /^Passed\./.test(m) && /Switch to/.test(m), m);
    ok(say('Deploy stays locked until each line is ticked'), (await off(2)) && /Tick/.test(await text('ln-2-what')), await text('ln-2-what'));
    await shot(id + '-1-checked'); await tick(); ok(say('ticking them unlocks it'), !(await off(2)));
    m = await press(2); ok(say('a wallet that is not the signer signs nothing'), (await sent()) === 0 && /Nothing was sent/.test(m), m);
    // one byte of one deployment changed
    T.bend = { file, f: (l) => { const s = (kind === 'suite' ? l.chains.find((x) => x.chainId === cid) : kind === 'names' ? l : l[kind].chains[0]).steps.filter((x) => x.source).pop(), at = 3000; s.data = s.data.slice(0, at) + (s.data[at] === '0' ? '1' : '0') + s.data.slice(at + 1); return JSON.stringify(l); } };
    await page(id, signer); m = await press(1); ok(say('one changed byte fails the check and locks Deploy'), /^Not passed/.test(m) && (await off(2)), m); T.bend = null;
    if (kind === 'names') { T.bend = { file, f: (l) => { l.steps[0].data = l.steps[0].data.slice(0, 140) + (l.steps[0].data[140] === '0' ? '1' : '0') + l.steps[0].data.slice(141); return JSON.stringify(l); } };
      await page(id, signer); m = await press(1); ok(say('a changed registry call fails the check'), /registry: its factory does not answer/.test(m), m); T.bend = null; }
    // the signer
    await page(id, signer); await press(1); const before = c.steps.filter((s) => s.id !== openId && s.id !== 'lock').length - (await js(`document.querySelectorAll('#ln-steps .tag.ok').length`)); let signed = 0;
    ok(say('what was ticked is remembered'), !(await off(2)), await text('ln-2-what'));
    if (before > 4) {
      await wallet({ declineAt: 2 }); m = await press(2); signed += await sent();
      ok(say('declining in the wallet stops it, with the first one kept'), /declined/.test(m) && signed === 1 && /left/.test(await text('ln-2')), m);
      await wallet({ declineAt: 0, starveAt: 4, sent: [] }); m = await press(2); signed += (await sent()) - 1;
      ok(say('a transaction the chain reverts stops it'), /reverted/.test(m), m);
      // the tab closes after sending, before the chain answers
      await wallet({ sent: [] }); await rpc('evm_setAutomine', [false]); await js(`document.getElementById('ln-2').click()`); await until(async () => (await sent()) === 1, 60000); await sleep(1200); signed += await sent();
      await page(id, signer); m = await press(1); ok(say('after a reload the launch shows where the chain is'), /of \d+ deployed/.test(await text('ln-state')), await text('ln-state'));
      const p = press(2); await sleep(2500); ok(say('it waits for the earlier transaction instead of signing it twice'), (await sent()) === 0, await text('ln-msg'));
      await rpc('evm_setAutomine', [true]); await rpc('evm_mine'); m = await p; signed += await sent();
    } else { m = await press(2); signed += await sent(); }
    if (kind === 'names') ok(say('every step of it is signed by mindx.eth'), c.steps.every((x) => x.from === N.holder));
    ok(say('2 Deploy finishes, one confirmation each: ' + signed), /^Deployed on/.test(m) && signed === before, m + ' / ' + signed + ' of ' + before);
    for (const s of c.steps.filter((x) => x.at)) if (!await runtime(s.at)) ok(say('code at ' + s.at), false);
    if (openId) {
      const open = async () => BigInt(await rpc('eth_call', [{ to: c.steps.find((s) => s.id === openId).check.to, data: c.steps.find((s) => s.id === openId).check.data }, 'latest'])) === 1n;
      ok(say('public minting is still closed on the chain'), !(await open())); await shot(id + '-2-deployed');
      const list = () => js(`[...document.querySelectorAll('#ln-ready tr')].map(r => r.lastChild.textContent + ' ' + r.firstChild.textContent)`);
      if (kind === 'names') { // mindx.eth mints first
        ok(say('Open waits for mindx.eth\'s own first mint'), (await list()).some((r) => /^not yet mindx\.eth has minted/.test(r)), (await list()).join(' | '));
        const W = (n) => BigInt(n).toString(16).padStart(64, '0');
        const data = KECCAK('issue(string,address)').slice(0, 10) + W(64) + W(N.holder) + W(5) + Buffer.from('first').toString('hex').padEnd(64, '0');
        const h = await rpc('eth_sendTransaction', [{ from: N.holder, to: N.registrar, data }]); await until(async () => (await rpc('eth_getTransactionReceipt', [h]))?.status === '0x1', 20000); await js(`document.getElementById('ln-again').click()`); await sleep(400); await idle(); }
      const rows = await list(); ok(say('Open is locked only because the sources are not published'), (await off(3)) && rows.every((r) => /^yes/.test(r) || /Source of/.test(r)) && rows.some((r) => /^not yet Source/.test(r)), rows.join(' | '));
      await js(`document.getElementById('ln-3').click()`); await sleep(300); const n0 = await sent(); ok(say('pressing Open anyway signs nothing'), n0 === (await sent()) && !(await open()));
      T.sources = true; await js(`document.getElementById('ln-again').click()`); await sleep(400); await idle();
      ok(say('with the sources published, Open unlocks'), !(await off(3)), (await list()).join(' | '));
      if (kind === 'names') { await wallet({ account: I.deployer }); const n1 = await sent(); m = await press(3); ok(say('bankon.eth cannot open it'), n1 === (await sent()) && /\(mindx\.eth\)\. Nothing was sent/.test(m), m); await wallet({ account: signer }); }
      m = await press(3); ok(say('3 Open signs one transaction, and the chain shows it open'), (await sent()) === n0 + 1 && /^Open on/.test(m) && await open(), m); await shot(id + '-3-open');
      if (kind === 'names') { // the lock: last, and only from mindx.eth's wallet
        const k = c.steps.find((s) => s.id === 'lock').check, locked = async () => BigInt(await rpc('eth_call', [{ to: k.to, data: k.data }, 'latest'])) === 1n;
        ok(say('once open, the button offers the lock and says it is permanent'), /Lock mindx\.eth/.test(await text('ln-3')) && /cannot be undone/.test(await text('ln-3-what')) && !(await locked()), await text('ln-3-what'));
        await wallet({ account: I.deployer }); const n2 = await sent(); m = await press(3); ok(say('bankon.eth cannot lock it'), n2 === (await sent()) && /\(mindx\.eth\)\. Nothing was sent/.test(m), m);
        await wallet({ account: N.holder }); m = await press(3); ok(say('the mindx.eth holder locks it with one transaction'), (await sent()) === n2 + 1 && /^Locked/.test(m) && await locked(), m);
        ok(say('then nothing is left to sign'), await off(3), await text('ln-3-what')); await wallet({ account: signer }); }
    } else { ok(say('there is no third button for a token'), await js(`document.getElementById('ln-a3').hidden`)); await shot(id + '-2-deployed'); }
    // the deployment record, read back from the chain
    const K = `overlordLaunch:test:${id}`, cells = (tb, l) => js(`[...document.querySelectorAll('#${tb} td[data-l="${l}"]')].map(x => x.textContent)`), every = async (tb, l, w) => { const v = await cells(tb, l); return v.length > 0 && v.every((x) => x === w); };
    const total = signed + (openId ? 1 : 0) + (kind === 'names' ? 1 : 0), whole = () => until(async () => (await cells('ln-history', 'Confirmed')).length === total && await every('ln-history', 'Confirmed', 'yes') && await every('ln-contracts', 'On chain', 'yes'), 60000);
    ok(say('the record confirms every transaction and contract on the chain'), await whole(), await text('ln-sum'));
    const at = await js(`[...document.querySelectorAll('#ln-contracts td[data-l=Address] a')].map(x => x.textContent)`), hs = await js(`[...document.querySelectorAll('#ln-history a')].map(x => x.textContent)`);
    ok(say('it shows whole addresses and whole hashes, with times'), at.every((x) => /^0x[0-9a-fA-F]{40}$/.test(x)) && hs.every((x) => /^0x[0-9a-f]{64}$/.test(x)) && (await cells('ln-history', 'Time, UTC')).every((x) => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x)), hs[0]);
    const lines = await js(`[...document.querySelectorAll('#ln-log li')].map(x => x.value + x.textContent)`); ok(say('each transaction of this visit has its line under the buttons, with its link'), lines.length > 0 && lines.every((x) => /view the transaction/.test(x)), lines.length);
    await shot(id + '-4-record');
    const saved = async (b) => { await js(`window.__b = null; window.__c ||= URL.createObjectURL.bind(URL); URL.createObjectURL = (x) => { x.text().then((y) => { window.__b = y; }); return window.__c(x); }; document.getElementById('${b}').click()`); await until(() => js('window.__b !== null'), 30000); await idle(); return js('window.__b'); };
    const sv = JSON.parse(await saved('ln-save')), md = await saved('ln-text');
    ok(say('the saved record holds them, confirmed, with each address and code hash'), sv.kind === 'overlord-launch-receipt' && sv.transactions.length === total && sv.transactions.every((x) => x.confirmed && x.timeUTC && BigInt(x.paidWei) > 0n) && sv.contracts.every((x) => /^0x[0-9a-f]{64}$/.test(x.runtimeHash)), JSON.stringify(sv.transactions[0]));
    ok(say('the same record saves as text'), sv.transactions.every((x) => md.includes(x.hash)) && sv.contracts.every((x) => md.includes(x.address)) && !/undefined|not read/.test(md), md.slice(0, 200));
    if (process.env.RECEIPTS) { writeFileSync(join(process.env.RECEIPTS, id.replace(':', '-') + '.page.json'), JSON.stringify(sv, null, 1)); writeFileSync(join(process.env.RECEIPTS, id.replace(':', '-') + '.md'), md); }
    // a browser that lost it
    const was = await js(`localStorage.getItem('${K}')`); await js(`localStorage.removeItem('${K}')`); await page(id, signer);
    ok(say('a browser without the hashes says which are missing'), !(await js(`document.getElementById('ln-lost').hidden`)) && /done, but this browser/.test(await text('ln-lost-what')), await text('ln-lost-what'));
    const add = async (h) => { await js(`document.getElementById('ln-hash').value = '${h}'; document.getElementById('ln-add').click()`); await sleep(400); await idle(); return text('ln-msg'); };
    await rpc('anvil_setBalance', [OUTSIDER, '0x3635c9adc5dea00000']); const other = await rpc('eth_sendTransaction', [{ from: OUTSIDER, to: OUTSIDER, value: '0x0' }]); await sleep(600);
    m = await add(other); ok(say('a hash from some other transaction is refused'), /is not one of the transactions/.test(m) && (await cells('ln-history', '#')).length === 0, m);
    m = await add(sv.transactions[0].hash); ok(say('one of its own is taken in by its hash'), /^1 transaction found/.test(m) && (await cells('ln-history', '#')).length === 1, m);
    await js(`(() => { const d = new DataTransfer(), i = document.getElementById('ln-file'); d.items.add(new File([${JSON.stringify(JSON.stringify(sv))}], 'r.json')); i.files = d.files; i.dispatchEvent(new Event('change')); })()`); await sleep(400); await idle();
    ok(say('a saved record brings back the rest'), await whole() && await js(`document.getElementById('ln-lost').hidden`), await text('ln-msg')); await js(`localStorage.setItem('${K}', ${JSON.stringify(was)})`);
    const b = JSON.parse(await js(`localStorage.getItem('overlordLaunch:test:${id}')`)); ok(say('the receipt holds every transaction it signed'), b.txs.length === total && b.pending === null && b.txs.every((x) => /^0x[0-9a-f]{64}$/.test(x.hash)) && Object.keys(b.accepted).length > 1, b.txs.length);
    if (process.env.RECEIPTS) writeFileSync(join(process.env.RECEIPTS, id.replace(':', '-') + '.json'), JSON.stringify(b, null, 1));
  }
  const mine = errors.filter((e) => /launch|deploy-core|blob:/.test(e)); ok('no script error on the page', mine.length === 0, mine[0]);
} catch (e) { ok('the test ran to the end', false, e.message); }
console.log(`\nlaunch page on a copy of chain ${cid}${GATED ? ' (as the gate sends it)' : ''}: ${pass} passed, ${fail} failed (nothing was sent to a real network)`);
stop();
