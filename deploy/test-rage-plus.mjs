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
  await ev(`APRage.button({ id: 'early', label: 'E', run: () => {} })`);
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

  // ── buttons: hold to move, drag off to hide, the + menu, new buttons, Reset, the keyboard, the API ──
  const mouse = (type, x, y, mods = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers: mods });
  const at = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}})()`);
  const drag = async (from, to, { hold = 0, mods = 0, steps = 8 } = {}) => {
    await mouse('mousePressed', from.x, from.y, mods); if (hold) await wait(hold);
    for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps, mods); await wait(30); }
    await mouse('mouseReleased', to.x, to.y, mods); await wait(150);
  };
  const order = () => ev(`[...document.querySelector('.ri-bar').children].filter(b=>b.dataset&&b.dataset.apId&&!b.classList.contains('ap-hid')).map(b=>b.dataset.apId).join(' ')`);
  await ev(`APRagePlus.terminal(false); localStorage.removeItem('ap.rage.buttons')`);
  ok(await ev(`(()=>{const b=document.querySelector('.ri-bar'), p=b.querySelector('.ap-plus'); return !!p && p.nextElementSibling===b.querySelector('[aria-label="close RAGE search"]')})()`), 'a + button sits before esc ×');
  ok(/^terminal panel camera microphone network spawn home dock/.test(await order()), 'the row has its standard order, every button named', await order());
  ok(await ev(`!!document.querySelector('.ri-bar [data-ap-id="x:early"]')`), 'APRage.button called before the field opened: the button is there once it is');
  const net = await at('.ri-bar [data-ap-id="network"]'); await drag(await at('.ri-bar [data-ap-id="terminal"]'), { x: net.r - 2, y: net.y }, { hold: 520 });
  ok(/^panel camera microphone network terminal/.test(await order()), 'hold T 400 ms and drag it past ⇄: it moves there', await order());
  ok(!(await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`)), 'that drag was not a click: the terminal stayed shut');
  ok(/"order":\["panel","camera","microphone","network","terminal"/.test(await ev(`localStorage.getItem('ap.rage.buttons')`)), 'the order is kept (ap.rage.buttons)');
  const tq = await at('.ri-bar [data-ap-id="terminal"]'); await mouse('mousePressed', tq.x, tq.y); await mouse('mouseReleased', tq.x, tq.y); await wait(200);
  ok(await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`), 'a quick press on T is still a click: the terminal opens');
  await ev(`APRagePlus.terminal(false)`);
  const home = await at('.ri-bar [data-ap-id="home"]');
  await drag(home, { x: home.x, y: home.y + 170 }, { hold: 520 });
  ok(await ev(`document.querySelector('.ri-bar [data-ap-id="home"]').classList.contains('ap-hid') && JSON.parse(localStorage.getItem('ap.rage.buttons')).hidden.includes('home')`), 'drag ⌂ off the row: it is hidden, and stays hidden');
  ok(/\+ brings it back/.test(await ev(`document.querySelector('.ap-plus-note').textContent`)), 'the field says + brings it back');
  await ev(`document.querySelector('.ap-plus').click()`); await wait(100);
  ok(await ev(`!document.querySelector('.ap-plus-menu').hidden && [...document.querySelectorAll('.ap-plus-back')].some(b=>/⌂/.test(b.textContent))`), '+ opens the menu, which lists ⌂ as hidden');
  await shot('plus-menu.png');
  await ev(`[...document.querySelectorAll('.ap-plus-back')].find(b=>/⌂/.test(b.textContent)).click()`); await wait(100);
  ok(await ev(`!document.querySelector('.ri-bar [data-ap-id="home"]').classList.contains('ap-hid')`), '↺ ⌂ brings it back');
  await ev(`(()=>{const m=document.querySelector('.ap-plus-menu'); m.querySelector('.ap-plus-label').value='bal'; m.querySelector('.ap-plus-kind').value='run'; m.querySelector('.ap-plus-text').value='help; history'; m.querySelector('.ap-plus-add').click()})()`); await wait(100);
  ok(await ev(`!!document.querySelector('.ri-bar button.ap-own[data-ap-id^="c:"]') && document.querySelector('.ri-bar button.ap-own[data-ap-id^="c:"]').textContent==='bal'`), 'a new button: label bal, runs help; history');
  await ev(`document.querySelector('.ri-bar button.ap-own[data-ap-id^="c:"]').click()`); await wait(300); tx = await transcript();
  ok(await ev(`document.querySelector('.ri').classList.contains('ap-term-on')`) && /\$ help[\s\S]*\$ history/.test(tx), 'pressing it opens the terminal and runs both commands');
  await ev(`(()=>{const m=document.querySelector('.ap-plus-menu'); m.querySelector('.ap-plus-label').value='find'; m.querySelector('.ap-plus-kind').value='search'; m.querySelector('.ap-plus-text').value='thot agents'; m.querySelector('.ap-plus-add').click()})()`); await wait(100);
  await ev(`[...document.querySelectorAll('.ri-bar button.ap-own')].find(b=>b.textContent==='find').click()`); await wait(200);
  ok(await ev(`!document.querySelector('.ri').classList.contains('ap-term-on') && document.querySelector('.ri-q').value==='thot agents'`), 'a search button puts its words in RAGE search');
  await ev(`[...document.querySelectorAll('.ap-plus-reset')][0].click()`); await wait(100);
  ok(/^terminal panel camera microphone network spawn home dock/.test(await order()) && await ev(`document.querySelectorAll('.ri-bar button.ap-own[data-ap-id^="c:"]').length`) === 2, 'Reset: the standard row is back, your own buttons stay', await order());
  await ev(`document.querySelector('.ap-plus-arrange').click()`); await wait(100);
  ok(await ev(`document.querySelector('.ri-bar').classList.contains('ap-arranging') && document.activeElement.dataset.apId==='terminal'`), 'Arrange: the row is in arrange mode, the first button has the focus');
  await key('ArrowRight', 'ArrowRight', 39); ok(/^panel terminal camera/.test(await order()) && await ev(`document.activeElement.dataset.apId`) === 'terminal', '→ moves the focused button right', await order());
  await key('Delete', 'Delete', 46); ok(await ev(`document.querySelector('.ri-bar [data-ap-id="terminal"]').classList.contains('ap-hid')`), 'Delete hides it');
  await key('Home', 'Home', 36); ok(/^terminal panel camera/.test(await order()), 'Home brings the standard row', await order());
  await key('Escape', 'Escape', 27); ok(!(await ev(`document.querySelector('.ri-bar').classList.contains('ap-arranging')`)) && await ev(`document.querySelector('.ri').classList.contains('ri-open')`), 'Esc ends arranging, and the field stays open');
  await ev(`APRage.button({ id: 'demo', label: 'Demo', title: 'a demo', run: () => { window.__demo = (window.__demo || 0) + 1; } })`); await wait(50);
  await ev(`document.querySelector('.ri-bar [data-ap-id="x:demo"]').click()`);
  ok(await ev(`window.__demo`) === 1, 'APRage.button adds a button that runs its own code');
  ok(await ev(`APRage.unbutton('demo') && !document.querySelector('.ri-bar [data-ap-id="x:demo"]')`), 'APRage.unbutton removes it');

  // ── docking: nine stations, a drag that snaps, Shift for free, four corners, Alt+arrows, drop ──
  await ev(`document.querySelector('.ri-q').value=''; document.querySelector('.ri-q').dispatchEvent(new Event('input',{bubbles:true}))`);
  await ev(`RageWindows.find().panel.undock()`); await wait(150);
  const near = (a, b) => Math.abs(a - b) <= 3;
  const W = await ev(`innerWidth`), H = await ev(`innerHeight`);
  const expect = (n, r) => { const c = /left/.test(n) ? 0 : /right/.test(n) ? 2 : 1, w = /^top/.test(n) ? 0 : /^bottom/.test(n) ? 2 : 1;
    return [near(r.l, 8), near(r.x, W / 2), near(r.r, W - 8)][c] && [near(r.t, 8), near(r.y, H / 2), near(r.b, H - 8)][w]; };
  let all9 = [];
  for (const [k, n] of [['7', 'top-left'], ['8', 'top'], ['9', 'top-right'], ['4', 'left'], ['5', 'center'], ['6', 'right'], ['1', 'bottom-left'], ['2', 'bottom'], ['3', 'bottom-right']]) {
    await ev(`document.querySelector('.ri-bar').focus()`); await key(k, 'Digit' + k, k.charCodeAt(0), 0, k); await wait(120);
    const r = await at('.ri-stage'); const st = await ev(`document.querySelector('.ri-stage').dataset.apStation`);
    if (!(expect(n, r) && st === n)) all9.push(`${k}→${n}: got ${st} [${Math.round(r.l)},${Math.round(r.t)},${Math.round(r.r)},${Math.round(r.b)}]`);
  }
  ok(all9.length === 0, 'the keys 1–9 on the panel\'s bar put it at each of the nine stations', all9.join('; '));
  ok(await ev(`localStorage.getItem('ap.rage.station')`) === 'bottom-right', 'the station is remembered');
  await ev(`document.querySelector('.ri-bar').focus()`); await key('5', 'Digit5', 53, 0, '5'); await wait(120);
  let grip = await at('.ri-bar > b'), snapSeen = null;
  await mouse('mousePressed', grip.x, grip.y);
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', grip.x + (W - grip.x) * i / 10, grip.y); await wait(30); }
  snapSeen = await ev(`(()=>{const s=document.querySelector('.ap-snap'); return getComputedStyle(s).display==='block' ? s.dataset.station : null})()`);
  await shot('snap-preview.png');
  await mouse('mouseReleased', W - 2, grip.y); await wait(200);
  ok(snapSeen === 'right', 'dragging the panel to the right edge shows the outline of the station it will take', snapSeen);
  ok(await ev(`document.querySelector('.ri-stage').dataset.apStation`) === 'right' && expect('right', await at('.ri-stage')) && await ev(`getComputedStyle(document.querySelector('.ap-snap')).display`) === 'none', 'let go: it takes that station, and the outline goes', JSON.stringify([await ev(`document.querySelector('.ri-stage').dataset.apStation`), await at('.ri-stage'), W, H, await ev(`getComputedStyle(document.querySelector('.ap-snap')).display`)]));
  await ev(`document.querySelector('.ri-bar').focus()`); await key('5', 'Digit5', 53, 0, '5'); await wait(120);
  grip = await at('.ri-bar > b');
  await drag(grip, { x: grip.x + 600, y: grip.y - 120 }, { mods: 8 });
  ok(!(await ev(`document.querySelector('.ri-stage').dataset.apStation`)), 'with Shift the panel stays where it is put: no station');
  await ev(`document.querySelector('.ri-bar').focus()`); await key('5', 'Digit5', 53, 0, '5'); await wait(120);
  const sizes = [];
  for (const [c, dx, dy] of [['nw', -30, -20], ['ne', 30, -20], ['sw', -30, 20], ['se', 30, 20]]) {
    const r0 = await at('.ri-stage'), g = await at('.ap-c-' + c);
    await drag(g, { x: g.x + dx, y: g.y + dy }, { steps: 5 }); const r1 = await at('.ri-stage');
    const okW = near(r1.w, r0.w + 30), okH = near(r1.h, r0.h + 20), okX = c[1] === 'w' ? near(r1.l, r0.l - 30) : near(r1.r, r0.r + 30), okY = c[0] === 'n' ? near(r1.t, r0.t - 20) : near(r1.b, r0.b + 20);
    if (!(okW && okH && okX && okY)) sizes.push(`${c}: ${Math.round(r0.w)}x${Math.round(r0.h)} → ${Math.round(r1.w)}x${Math.round(r1.h)} at ${Math.round(r1.l)},${Math.round(r1.t)}`);
  }
  await shot('resized.png');
  ok(sizes.length === 0, 'each of the four corners resizes the panel from its own side', sizes.join('; '));
  ok(!(await ev(`document.querySelector('.ri-stage').dataset.apStation`)), 'a resized panel has left its station');
  const w0 = (await at('.ri-stage')).w; await ev(`document.querySelector('.ri-bar').focus()`); await key('ArrowRight', 'ArrowRight', 39, 1); await wait(120);
  ok(near((await at('.ri-stage')).w, w0 + 16), 'Alt+→ on the bar widens it by 16 px', `${w0} → ${(await at('.ri-stage')).w}`);
  const drop = (t, type = 'text/plain') => ev(`(()=>{const d=new DataTransfer(); d.setData(${JSON.stringify(type)}, ${JSON.stringify(t)}); document.querySelector('.ri-field').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true})); return true})()`);
  await drop('ens names for agents'); await wait(150);
  ok(await ev(`document.querySelector('.ri-q').value`) === 'ens names for agents', 'text dropped on the field: RAGE searches it');
  await drop('https://agenticplace.pythai.net/marketspace/thot.html', 'text/uri-list'); await wait(150);
  ok(await ev(`document.querySelector('.ri-q').value`) === 'https://agenticplace.pythai.net/marketspace/thot.html', 'a link dropped on the field: RAGE searches it');
  await ev(`APRagePlus.terminal(true)`); const nh = (await transcript()).split('$ history').length; await drop('history'); await wait(200);
  ok((await transcript()).split('$ history').length === nh + 1, 'in the terminal a dropped line runs');
  await drop('help\nhistory'); await wait(150);
  ok(await ev(`document.querySelector('.ap-term-in').value`) === 'help' && /2 lines dropped/.test(await transcript()), 'several lines are not run: the first waits in the line');
  await ev(`document.querySelector('.ap-term-in').value=''; APRagePlus.terminal(false)`);
  await ev(`RageWindows.find().panel.dock()`); await wait(150);
  ok(!(await ev(`localStorage.getItem('ap.rage.station')`)) && !(await ev(`document.querySelector('.ri-stage').dataset.apStation`)), 'docked again: no station is kept');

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
  ok(await ev(`[...document.querySelectorAll('.ri-bar button.ap-own')].map(b=>b.textContent).join(' ')`) === 'bal find', 'after a reload your own buttons are still on the row', await ev(`[...document.querySelectorAll('.ri-bar button.ap-own')].map(b=>b.textContent).join(' ')`));
  await cdp('Emulation.clearDeviceMetricsOverride');

  ok(errors.length === 0, 'no errors on the page', errors.join(' | '));
} catch (e) { ok(false, 'the test ran to the end', e && e.stack); }
finally { stop(br); if (srv.pid) stop(srv); try { rmSync(prof, { recursive: true, force: true }); } catch {} }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
