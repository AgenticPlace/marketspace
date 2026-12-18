#!/usr/bin/env node
/* test_source_salt.mjs: the gated Source and Salt grinder pages in a real browser.
 *   node deploy/test_source_salt.mjs          GATED=1: the files as the gate sends them (private/*.php). SHOTS=folder: screenshots
 * Needs Brave or Chrome (BROWSER=path). Reads the factories on Ethereum through a public RPC; there is no wallet. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'deploy/docroot/overlord/src'), PRIV = join(ROOT, 'deploy/docroot/overlord/private'), GATED = !!process.env.GATED;
const BROWSER = process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync), J = JSON.parse(readFileSync(join(SRC, 'source.json')));
let pass = 0, fail = 0; const ok = (n, c, got) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c || got === undefined ? '' : ': ' + got)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const part = (f) => readFileSync(join(PRIV, f + '.php'), 'utf8').split('?>\n').slice(1).join('?>\n').replace(/https:\/\/agenticplace\.pythai\.net\/overlord\/viem-[^']+/g, () => base + '/overlord/viem.js');
const T = { bend: null };
const site = createServer((q, r) => { const u = new URL(q.url, 'http://x'), path = decodeURIComponent(u.pathname), name = path.replace(/^\/(overlord|gated)\//, ''), tool = u.searchParams.get('tool'); let body, type = TYPES[extname(path)];
  try {
    if (GATED && tool) { type = 'text/html'; body = '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/ap.css"><body>' + part(tool + '.html') + `<script>window.overlordGet=(n)=>fetch('/gated/'+n);window.overlordGet('${tool}.js').then(r=>r.text()).then(t=>{const s=document.createElement('script');s.type='module';s.src=URL.createObjectURL(new Blob([t],{type:'text/javascript'}));document.body.append(s)})</script>`; }
    else if (path.startsWith('/gated/')) body = part(name);
    else if (path.startsWith('/overlord/') && existsSync(join(SRC, name))) { body = readFileSync(join(SRC, name)); if (name.endsWith('.html')) body = String(body).replace('</head>', '<link rel="stylesheet" href="/ap.css"></head>'); }
    else body = readFileSync(join(ROOT, 'www', normalize(path)));
    if (T.bend && name === 'source.json') { const j = JSON.parse(body); T.bend(j); body = JSON.stringify(j); }
    r.writeHead(200, { 'content-type': type || 'text/plain', 'cache-control': 'no-store' }); r.end(body);
  } catch (e) { r.writeHead(404); r.end(); } });
await new Promise((r) => site.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + site.address().port, dir = mkdtempSync(join(tmpdir(), 'source-'));
const brave = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=9378', '--user-data-dir=' + dir, '--window-size=1280,1400', 'about:blank'], { stdio: 'ignore' });
let ws, seq = 0; const waits = new Map(), errors = [];
const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waits.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
const js = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const text = (id) => js(`document.getElementById('${id}').textContent`), until = async (f, ms = 60000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(200)) if (await f().catch(() => false)) return true; return false; };
const shot = async (n) => { if (!process.env.SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(process.env.SHOTS, n + '.png'), Buffer.from(r.data, 'base64')); };
const go = async (tool, h = '') => { await cdp('Page.navigate', { url: 'about:blank' }); await sleep(150); await cdp('Page.navigate', { url: base + (GATED ? '/overlord/?tool=' + tool : `/overlord/${tool}.html`) + h }); };
const wide = () => js('document.documentElement.scrollWidth - document.documentElement.clientWidth');
try {
  for (let i = 0; i < 100 && !ws; i++) { try { const t = (await (await fetch('http://127.0.0.1:9378/json')).json()).find((x) => x.type === 'page'); const w = new WebSocket(t.webSocketDebuggerUrl); await new Promise((a, b) => { w.onopen = a; w.onerror = b; }); ws = w; } catch (e) { await sleep(200); } }
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { const [a, b] = waits.get(d.id); waits.delete(d.id); d.error ? b(new Error(d.error.message)) : a(d.result); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  /* sources */
  await go('source'); ok('the list loads', await until(async () => /16 contracts/.test(await text('src-state'))), await text('src-note').catch(() => ''));
  ok('every contract links its .sol and its .md', JSON.stringify(await js(`[...document.querySelectorAll('#src-list tr')].slice().map(r => r.children[1]).filter(d => d && d.tagName === 'TD').map(d => [...d.querySelectorAll(':scope > a')].map(a => a.textContent.split('.').pop()).join())`)) === JSON.stringify(J.contracts.map(() => 'sol,md')));
  await shot('source-list');
  let opened = 0, dead = [];
  for (const c of J.contracts) { for (const p of [c.sol, c.md]) { await js(`[...document.querySelectorAll('#src-list a')].find(a => a.textContent === ${JSON.stringify(p.split('/').pop())}).click()`);
    if (await text('src-title') === p.split('/').pop() && (await text('src-meta')).includes(J.files[p].sha256)) opened++;
    const other = p === c.sol ? c.md : c.sol; if (await text('src-links') !== (p === c.sol ? 'Description: ' : 'Source: ') + other.split('/').pop()) dead.push(p); } }
  ok('each opens, and links the other', opened === 32 && !dead.length, opened + ' ' + dead);
  ok('a source is shown whole', await (async () => { await js(`[...document.querySelectorAll('#src-list a')].find(a => a.textContent === 'sovereign_names.sol').click()`); const t = await js(`document.querySelector('#src-body pre').textContent.split('\\n').map(l => l.replace(/^ *\\d+  /, '')).join('\\n')`); return t === J.files['ens/contracts/src/sovereign_names.sol'].text.replace(/\n$/, ''); })());
  await js(`[...document.querySelectorAll('#src-links a')][0].click()`);
  ok('the description links its source in the text', await js(`(() => { const a = [...document.querySelectorAll('#src-body a')].find(a => a.textContent === 'sovereign_names.sol'); a.click(); return document.getElementById('src-title').textContent; })()`) === 'sovereign_names.sol');
  await js('history.back()'); ok('Back returns to the description', await until(async () => await text('src-title') === 'sovereign_names.md', 5000)); await shot('source-description');
  await go('source', '#UserRegistry.md'); ok('a link from another page opens the file', await until(async () => await text('src-title') === 'UserRegistry.md'));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(300); ok('it fits a phone', await wide() <= 0, await wide()); await js('scrollTo(0,0)'); await shot('source-phone'); await cdp('Emulation.clearDeviceMetricsOverride');
  /* grinder */
  await go('salt', '#Agency'); ok('the grinder reproduces every address in the plan', await until(async () => await text('sg-state') === 'ready'), await text('sg-msg').catch(() => ''));
  ok('a link chooses the contract', await js(`document.getElementById('sg-target').value`) === 'Agency');
  ok('all ' + Object.keys(J.targets).length + ' are offered', await js(`document.getElementById('sg-target').options.length`) === Object.keys(J.targets).length);
  const set = (id, v, ev = 'input') => js(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('${ev}')); })()`);
  await set('sg-start', 'xyz'); ok('a pattern that cannot be in an address is refused', await js(`document.getElementById('sg-go').disabled`));
  for (const [t, s, e, hits] of [['minter', '0x11', '1', 3], ['registry', 'ee', '', 3]]) {
    await set('sg-target', t, 'change'); await set('sg-start', s); await set('sg-end', e); const had = await js(`document.querySelectorAll('#sg-found tr').length`);
    await js(`document.getElementById('sg-go').click()`); ok(t + ': finds addresses', await until(async () => await js(`document.querySelectorAll('#sg-found tr').length`) >= had + hits, 90000));
    if (await text('sg-go') === 'Stop') await js(`document.getElementById('sg-go').click()`);
    ok(t + ': the factory on Ethereum agrees with each', await until(async () => js(`[...document.querySelectorAll('#sg-found tr')].every(r => r.children[2].textContent === 'confirmed by the factory on Ethereum')`)), await js(`[...document.querySelectorAll('#sg-found tr')].map(r => r.children[2].textContent).join(' | ')`));
    const p = new RegExp('^0x' + s.replace('0x', '') + '.*' + e + '$', 'i'), got = await js(`[...document.querySelectorAll('#sg-found tr')].slice(0, ${hits}).map(r => r.children[0].textContent)`); ok(t + ': each one fits', got.every((a) => p.test(a)), got.join());
    ok(t + ': no salt twice', await js(`(() => { const s = [...document.querySelectorAll('#sg-found tr')].map(r => r.children[1].textContent); return new Set(s).size === s.length; })()`));
    await js(`document.querySelector('#sg-found button').click()`); ok(t + ': it gives the command to use it', /publish_mindx\.py --(salt mindx\.agent\.names\.|registry-version )\w+$/.test(await text('sg-use-cmd')), await text('sg-use-cmd'));
  }
  await set('sg-target', 'minter', 'change'); await set('sg-start', '1111111111'); await set('sg-end', ''); await js(`document.getElementById('sg-go').click()`); await sleep(6000); const said = await text('sg-msg'); console.log('     ' + said); ok('it reports its speed', /a second/.test(said), said); await js('scrollTo(0,0)'); await shot('salt'); await js(`document.getElementById('sg-go').click()`); const a = await text('sg-msg'); await sleep(1500); ok('Stop stops it', a === 'Stopped.' && await text('sg-msg') === a);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(300); ok('it fits a phone', await wide() <= 0, await js(`[...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > 391 && !e.closest('.table')).map(e => e.tagName + '#' + e.id).slice(0, 8).join()`)); await shot('salt-phone'); await cdp('Emulation.clearDeviceMetricsOverride');
  T.bend = (j) => { j.targets.minter.address = '0x000000000000000000000000000000000000dEaD'; }; await go('salt');
  ok('it refuses to start when the plan and its sums differ', await until(async () => await text('sg-state') === 'not ready') && await js(`document.getElementById('sg-go').disabled`), await text('sg-state')); T.bend = null;
  ok('no script errors', !errors.length, errors.join('\n'));
} catch (e) { ok('the test ran to its end', false, e.stack); }
console.log(`${pass} passed, ${fail} failed`); brave.kill(); site.close(); setTimeout(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); process.exit(fail ? 1 : 0); }, 800);
