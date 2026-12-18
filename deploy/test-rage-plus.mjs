#!/usr/bin/env node
/* test-rage-plus.mjs: the agenticplace RAGEbar's T terminal (www/ap-rage-plus.js) in a real headless browser, against
 * a static copy of www/ served on 127.0.0.1. New work, 2026-12-17.
 *
 *   node deploy/test-rage-plus.mjs          needs Brave or Chrome (BROWSER=path)
 *   SHOTS=folder node deploy/test-rage-plus.mjs     keep screenshots
 *   BASE=https://agenticplace.pythai.net/marketspace node deploy/test-rage-plus.mjs     the live site instead of a local copy
 *
 * It starts the server and the browser and stops them. Nothing is sent anywhere but what the page itself asks for. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), PORT = 8803, DBG = 9353, SHOTS = process.env.SHOTS;
const BROWSER = process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/brave-browser', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const prof = mkdtempSync(join(tmpdir(), 'rage-plus-'));
const BASE = process.env.BASE || `http://127.0.0.1:${PORT}`;
const srv = process.env.BASE ? { kill() {} } : spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '-d', join(ROOT, 'www')], { stdio: 'ignore', detached: true });
const br = spawn(BROWSER, ['--headless=new', '--remote-debugging-port=' + DBG, '--user-data-dir=' + prof, '--window-size=1280,860', 'about:blank'], { stdio: 'ignore', detached: true });
// the browser and the server are stopped with every process they started, so a failed run leaves nothing holding the ports
const stop = (p) => { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill(); } catch {} } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m, got) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || got === undefined ? '' : ': ' + got)); return c; };
try {
  for (let i = 0; i < 150; i++) { try { await fetch(`http://127.0.0.1:${DBG}/json/version`); break; } catch { await wait(200); } }
  const t = await (await fetch(`http://127.0.0.1:${DBG}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(), errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] || d.params.exceptionDetails.text); };
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const key = async (k, code, vk, mods = 0, text) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods, text }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); };
  const type = async (s) => { await cdp('Input.insertText', { text: s }); };
  const enter = () => key('Enter', 'Enter', 13, 0, '\r');
  const shot = async (n) => { if (!SHOTS) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SHOTS, n), Buffer.from(r.result.data, 'base64')); };
  const transcript = () => ev(`(document.querySelector('.ap-term-out')||{}).textContent||''`);
  await cdp('Runtime.enable'); await cdp('Page.enable');
  // the visitor's answer to the browser's prompt: let this site reach apps on this device (Local Network Access, loopback)
  await cdp('Browser.grantPermissions', { permissions: ['loopbackNetwork'], origin: new URL(BASE).origin });
  await cdp('Page.navigate', { url: BASE + '/index.html' }); await wait(2500);

  ok(await ev(`!!document.querySelector('.rage-open') && !!window.APCommands`), 'the page has the RAGE button and the shared commands (ap-commands.js)');
  await ev(`document.querySelector('.rage-open').click()`);
  for (let i = 0; i < 40 && !(await ev(`!!(window.APRagePlus&&APRagePlus.ready)`)); i++) await wait(150);
  ok(await ev(`!!(window.APRagePlus&&APRagePlus.ready)`), 'the field opens and ap-rage-plus.js attaches');
  ok(await ev(`(()=>{const b=document.querySelector('.ri-bar'); const t=b.querySelector('button.ap-t'), g=b.querySelector('button.ap-gear'), o=b.querySelector('button[aria-label="control panel"]'); return !!t&&t.textContent==='T'&&!!g&&g.textContent==='⚙'&&getComputedStyle(o).display==='none'})()`), 'T and ⚙ take the place of the old T, which is hidden');

  await ev(`document.querySelector('.ap-gear').click()`); await wait(200);
  ok(await ev(`document.querySelector('.ri-field').classList.contains('ri-panel-on') && document.querySelector('.ap-gear').getAttribute('aria-pressed')==='true'`), '⚙ opens the control panel, and shows it pressed');
  await ev(`document.querySelector('.ap-gear').click()`); await wait(200);
  ok(await ev(`!document.querySelector('.ri-field').classList.contains('ri-panel-on') && document.querySelector('.ap-gear').getAttribute('aria-pressed')==='false'`), '⚙ again closes it');
  ok(await ev(`/T terminal · ⚙ control panel/.test(document.querySelector('.ri-hint').textContent)`), 'the hint says T terminal · ⚙ control panel', await ev(`document.querySelector('.ri-hint').textContent`));

  await ev(`document.querySelector('.ap-t').click()`); await wait(200);
  ok(await ev(`document.querySelector('.ri').classList.contains('ap-term-on') && getComputedStyle(document.querySelector('.ap-term')).display==='block' && getComputedStyle(document.querySelector('.ri-q')).display==='none'`), 'T switches the field to the terminal: the search line gives way to it');
  ok(await ev(`document.activeElement===document.querySelector('.ap-term-in')`), 'the terminal line has the focus');
  await type('help'); await enter(); await wait(250);
  let tx = await transcript();
  ok(/\$ help/.test(tx) && /agent <name>/.test(tx) && /exit, t/.test(tx), 'help lists the terminal\'s own commands and the Marketspace commands');
  await type(':k 7'); await enter(); await wait(250); tx = await transcript();
  ok(/k → 7/.test(tx) && await ev(`RagebarImmersive.vars.k===7`), 'a field :command runs in the terminal (:k 7) and its answer is printed here', tx.slice(-120));
  await type(':k 5'); await enter(); await wait(150);
  await key('ArrowUp', 'ArrowUp', 38); ok(await ev(`document.querySelector('.ap-term-in').value`) === ':k 5', '↑ brings back the last command');
  await key('ArrowUp', 'ArrowUp', 38); ok(await ev(`document.querySelector('.ap-term-in').value`) === ':k 7', '↑ again, the one before');
  await ev(`document.querySelector('.ap-term-in').value=''`);
  await type('conn'); await key('Tab', 'Tab', 9); ok(await ev(`document.querySelector('.ap-term-in').value`) === 'connect ', 'Tab completes a command (conn → connect)');
  await ev(`document.querySelector('.ap-term-in').value=''`);
  await type('cl'); await key('Tab', 'Tab', 9); await wait(100); tx = await transcript();
  ok(/claim\s+clear|clear\s+claim/.test(tx), 'Tab with several matches lists them (cl → clear, claim)', tx.slice(-80));
  await ev(`document.querySelector('.ap-term-in').value=''`);
  await type('history'); await enter(); await wait(100); tx = await transcript();
  ok(/1 {2}help/.test(tx) && /:k 7/.test(tx), 'history lists what was typed');
  await type('panel'); await enter(); await wait(200);
  ok(await ev(`document.querySelector('.ri-field').classList.contains('ri-panel-on')`), 'panel opens the control panel from the terminal');
  await ev(`document.querySelector('.ap-gear').click()`);
  await type('frobnicate now'); await enter(); await wait(150);
  ok(/Not a command\. Type help\./.test(await transcript()), 'an unknown command says so, in the Command field\'s words');
  await shot('terminal.png');
  await type('clear'); await enter(); await wait(100);
  ok((await transcript()) === '', 'clear empties the transcript');

  await type('rage thot'); await enter(); await wait(300);
  ok(await ev(`!document.querySelector('.ri').classList.contains('ap-term-on') && document.querySelector('.ri-q').value==='thot'`), 'rage <words> goes back to RAGE search with the words in the search line');

  // the T key: only when you are not typing
  await ev(`document.activeElement.blur()`); await key('T', 'KeyT', 84, 8, 'T');
  ok(await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`), 'the T key opens the terminal when you are not typing');
  await type('t'); ok(await ev(`document.querySelector('.ap-term-in').value`) === 't' && await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`), 'typing t in the terminal types it, and does not switch');
  await ev(`document.querySelector('.ap-term-in').value=''`); await type('exit'); await enter(); await wait(150);
  ok(await ev(`!document.querySelector('.ri').classList.contains('ap-term-on') && document.activeElement===document.querySelector('.ri-q')`), 'exit goes back to RAGE search, with the focus in the search line');
  await ev(`document.querySelector('.ri-q').value=''`); await type(':t'); await enter(); await wait(150);
  ok(await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`), ':t in the search line opens the terminal');
  await ev(`APRagePlus.terminal(false)`);
  await shot('rage.png');

  // TTY: first with no helper, then with aptty.py running for this page's origin on a test port
  await ev(`APRagePlus.terminal(true)`); await ev(`document.querySelector('.ap-term-in').value=''`);
  await type('tty 7697'); await enter(); await wait(1500); tx = await transcript();
  ok(/did not answer on 127\.0\.0\.1:7697/.test(tx) && /python3 aptty\.py/.test(tx) && /tty\/aptty\.py/.test(tx), 'with no helper, tty says how to start one and where to download it', tx.slice(-260));
  const helper = spawn('python3', [join(ROOT, 'www/tty/aptty.py'), '--port', '7698', '--origin', new URL(BASE).origin, '--shell', '/bin/sh'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  let hlog = ''; helper.stderr.on('data', (d) => { hlog += d; });
  for (let i = 0; i < 50 && !/pairing word:/.test(hlog); i++) await wait(100);
  const word = (hlog.match(/pairing word:\s+(\S+)/) || [])[1];
  try {
    ok(!!word, 'aptty.py starts for this origin and prints its pairing word', hlog.slice(0, 200));
    await type('tty 7698'); await enter(); await wait(800);
    ok(await ev(`document.querySelector('.ap-term-in').type==='password'`), 'tty asks for the pairing word, in a hidden field');
    await type('wrong-word-here-12'); await enter(); await wait(1200); tx = await transcript();
    ok(/Wrong pairing word/.test(tx) && await ev(`APRagePlus.tty().state`) === 'off', 'a wrong word is refused, and the page says so', tx.slice(-160));
    await type('tty'); await enter(); await wait(800); await type(word); await enter();
    for (let i = 0; i < 30 && (await ev(`APRagePlus.tty().state`)) !== 'on'; i++) await wait(100);
    ok(await ev(`APRagePlus.tty().state==='on' && getComputedStyle(document.querySelector('.ap-tty-banner')).display==='flex'`), 'the right word pairs, and the red banner says this page can run commands on your computer', await ev(`document.querySelector('.ap-tty-banner').textContent`));
    ok(await ev(`sessionStorage.getItem('ap.tty.word')`) === word && !(await ev(`localStorage.getItem('ap.tty.word')`)), 'the word is kept for this tab only (sessionStorage, not localStorage)');
    await type('echo tty-$((6*7))'); await enter(); await wait(800); tx = await transcript();
    ok(/tty-42/.test(tx), 'a command runs in the real shell on this computer (echo tty-$((6*7)) → tty-42)', tx.slice(-160));
    await type("printf '\\033[31mred\\033[0m plain\\n'"); await enter(); await wait(800);
    ok(await ev(`[...document.querySelectorAll('.ap-tty-line span')].some(s=>s.textContent==='red'&&s.style.color)`) && !/\x1b/.test(await transcript()), 'its colours are kept and the escape codes are not shown');
    await type('sleep 30; echo SL$((1))EPT'); await enter(); await wait(500); await key('c', 'KeyC', 67, 2); await type('echo after-$((1+1))'); await enter(); await wait(900); tx = await transcript();
    ok(/after-2/.test(tx) && !/SL1EPT/.test(tx), 'Ctrl-C in the field stops sleep 30 in the shell', tx.slice(-160));
    await type('tty status'); await enter(); await wait(200);
    ok(/TTY open: .*\/bin\/sh/.test(await transcript()), 'tty status says who, which shell and the port');
    await shot('tty.png');
    await ev(`document.querySelector('.ap-tty-end').click()`); await wait(400);
    ok(await ev(`APRagePlus.tty().state==='off' && getComputedStyle(document.querySelector('.ap-tty-banner')).display==='none'`) && /The TTY is closed/.test(await transcript()), '⏻ end closes it, and the banner goes');
    await type('tty'); await enter(); for (let i = 0; i < 30 && (await ev(`APRagePlus.tty().state`)) !== 'on'; i++) await wait(100);
    ok(await ev(`APRagePlus.tty().state`) === 'on', 'tty again pairs at once with the word this tab kept');
    await type('exit'); await enter(); for (let i = 0; i < 30 && (await ev(`APRagePlus.tty().state`)) !== 'off'; i++) await wait(100);
    ok(await ev(`APRagePlus.tty().state`) === 'off' && /built-in terminal again/.test(await transcript()), 'exit in the shell ends it, and the built-in terminal is back');
    ok(/page → shell: echo tty-\$\(\(6\*7\)\)/.test(hlog) && /PAIRED/.test(hlog) && /WRONG pairing word/.test(hlog), "the helper's own terminal shows what the page sent, the pairing and the wrong word");
  } finally { try { process.kill(-helper.pid, 'SIGTERM'); } catch {} }
  await ev(`APRagePlus.terminal(false)`);

  // the Command field still runs the same commands
  await ev(`document.querySelector('.uif-open').click()`); await wait(600);
  await ev(`APCommand.run('help')`); await wait(200);
  ok(/agent <name>/.test(await ev(`(()=>{const f=document.querySelector('ultimate-input'); return f&&f.shadowRoot?f.shadowRoot.textContent:''})()`)), 'the Command field still runs help from the shared commands');

  // a short window, the panel undocked and Scope on: the field's input must still be in view and take a click
  // (the floating panel is no taller than the window and hides what overflows; 2026-12-18 the deck pushed the input off)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 597, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem('ap.rage.scope','1'); localStorage.setItem('ragebar.window:'+location.pathname.replace(/[^/]*$/,''), JSON.stringify({x:875,y:74,w:430,h:0,up:true}))`);
  await cdp('Page.reload'); await wait(2500);
  await ev(`document.querySelector('.rage-open').click()`);
  for (let i = 0; i < 40 && !(await ev(`!!(window.APRagePlus&&APRagePlus.ready&&document.querySelector('.ap-deck')&&!document.querySelector('.ap-deck').hidden)`)); i++) await wait(150);
  const reach = await ev(`(()=>{const q=document.querySelector('.ri-q'), r=q.getBoundingClientRect(), e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return {float:document.querySelector('.ri-stage').classList.contains('rbw-float'), deck:!document.querySelector('.ap-deck').hidden, inView:r.bottom<=innerHeight, top:e===q}})()`);
  ok(reach.float && reach.deck && reach.inView && reach.top, 'undocked, Scope on, a 597 px window: the input is in view and nothing covers it', JSON.stringify(reach));
  await shot('short-window-scope.png');
  await cdp('Emulation.clearDeviceMetricsOverride');

  ok(errors.length === 0, 'no errors on the page', errors.join(' | '));
} catch (e) { ok(false, 'the test ran to the end', e && e.stack); }
finally { stop(br); if (srv.pid) stop(srv); try { rmSync(prof, { recursive: true, force: true }); } catch {} }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
