// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// The guided pages in a headless browser: node test/flow/flow.test.mjs <copy of the live site> <templates|layout|fill|keys>
// Each part uses its own ports, so the parts can run side by side. Nothing is signed: the pages only read public chains.
import { spawn } from 'node:child_process'; import { mkdirSync, readFileSync } from 'node:fs'; import { browser } from '../profile/browser/cdp.mjs'; import { tally } from '../profile/load.mjs';
const [,, site, part = 'fill', shots = ''] = process.argv, P = 18800 + 10 * ['templates', 'layout', 'fill', 'keys'].indexOf(part), ok = tally(), pages = new URL('../../deploy/main-pages/', import.meta.url).pathname, B = 'http://127.0.0.1:' + P + '/main/';
const s = spawn(process.execPath, [new URL('../profile/browser/server.mjs', import.meta.url).pathname, pages, site, String(P)], { stdio: 'ignore' }); process.on('exit', () => s.kill());
const b = await browser(P + 1), nap = (ms) => new Promise((r) => setTimeout(r, ms)), val = (id) => b.js(`document.getElementById('${id}').value`), S = JSON.stringify;
const seed = async (F) => { await b.goto(B + 'templates.json'); await b.js(`sessionStorage.setItem('apFlow',${S(JSON.stringify(F))})`); };
const type = async (id, text) => { await b.js(`(()=>{const e=document.getElementById('${id}');e.closest('details')&&(e.closest('details').open=true);e.focus();e.select()})()`); await b.cmd('Input.insertText', { text }); };
const load = async (u) => { await b.goto(u); await b.until(`document.readyState==='complete'`, 25000); };   // the pages wait for a library from another host: as long as it takes, not a guess
let own = Infinity; const NAME = 'ada-test-agent.mindx.eth';

if (part === 'templates') {
  await b.goto(B + 'templates.json');
  const r = await b.js(`(async()=>{const T=await import('./templates.js'),V=await import('../vendor/viem-2.58.8.js'),all=await T.templates();const out=[];
    for(const role of all.roles){const a=role.answers.does?{}:{does:'Sorts mail.',never:'Sends it.',checked:'A log.',motto:'Neat.'};const x=T.persona(role,'one.mindx.eth',a,all.format),y=T.persona(role,'two.mindx.eth',a,all.format);
    let valid=true;try{JSON.parse(x)}catch(e){valid=false}out.push({id:role.id,valid,left:/<[^<>]+>/.test(x),differ:V.keccak256(V.toHex(x))!==V.keccak256(V.toHex(y)),same:x===T.persona(role,'one.mindx.eth',a,all.format),len:T.describe(role,'one.mindx.eth',a).length})}return out})()`);
  ok('four roles', r.length === 4); for (const x of r) { ok(x.id + ' is valid JSON with nothing left blank', x.valid && !x.left); ok(x.id + ' two names, two roots; one name, one text', x.differ && x.same); ok(x.id + ' description fits', x.len > 0 && x.len <= 400, String(x.len)); }
  await b.goto(B + 'mint.html?name=' + NAME); ok('the persona is written', await b.until(`document.getElementById('mt-content').value.length>500`));
  await b.js(`(()=>{window.__got='';const o=URL.createObjectURL;URL.createObjectURL=(x)=>{x.text().then(t=>window.__got=t);return o.call(URL,x)};HTMLAnchorElement.prototype.click=function(){window.__file=this.download};document.getElementById('tp-save').click()})()`); await nap(500);
  ok('the downloaded file is the text to be hashed, byte for byte', await b.js(`window.__got===document.getElementById('mt-content').value&&window.__got.length>500`), await b.js('window.__file'));
  await type('mt-content', '{"persona":"x","does":"<what it does>"}'); await nap(600); // the form's script comes with viem from esm.sh, so the button is pressed until it answers
  ok('a blank left in the text is refused', await b.until(`(document.getElementById('mt-check').click(),/Still blank/.test(document.body.innerText))`));
}
if (part === 'layout') {
  if (shots) mkdirSync(shots, { recursive: true });
  const main = { 'index.html': '#mx-go,#mx-ask', 'mint.html': '.mt-acts button', 'thot.html': '.tool-acts button', 'dnft.html': '#fl-next a' };
  for (const [p, sel] of Object.entries(main)) {
    await b.size(1366, 768); await b.goto(B + p + (p === 'dnft.html' ? '?id=1' : '?name=' + NAME)); if (p === 'dnft.html') await b.until(`document.querySelector('#fl-next a')`, 8000); await b.until(`document.querySelectorAll('#fl-steps a').length===6`); await nap(2500);
    for (const w of [360, 390, 768, 1024, 1366, 1920, 3840]) { const h = w < 600 ? 800 : w === 768 ? 1024 : w > 3000 ? 2160 : w > 1800 ? 1080 : 768; await b.size(w, h); await b.js('scrollTo(0,0)'); await nap(350);
      const m = await b.js(`(()=>{const e=[...document.querySelectorAll('${sel}')].find(x=>x.offsetParent),r=e&&e.getBoundingClientRect(),c=document.querySelector('.flow').getBoundingClientRect();return{side:document.documentElement.scrollWidth-document.documentElement.clientWidth,seen:!!r&&r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth,wide:Math.round(c.width),tall:r&&Math.round(r.height)}})()`);
      ok(`${p} at ${w}`, m.side <= 0 && m.seen && (w < 1100 || m.wide > 1100), S(m));
      if (w === 3840) { const small = await b.js(`[...document.querySelectorAll('.flow *')].filter(e=>e.offsetParent&&!e.closest('[popover]')&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<20).map(e=>(e.id||e.className||e.tagName)+' '+getComputedStyle(e).fontSize).slice(0,8)`); ok(p + ' no small print on a television', !small.length, small.join(', ')); }
      if (shots && [360, 1024, 3840].includes(w)) await b.shot(`${shots}/${p}-${w}.png`, false); }
    if (shots) { await b.size(1366, 768); await b.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await nap(300); await b.shot(`${shots}/${p}-dark.png`, false); await b.cmd('Emulation.setEmulatedMedia', { features: [] }); }
  }
}
if (part === 'fill') {
  await load(B + 'index.html'); await b.until(`document.querySelectorAll('.tp-card').length===4`); await type('mx-label', 'ada-test-agent'); await b.js(`document.querySelectorAll('.tp-card input')[1].click()`);
  ok('the name typed on the front page is learned', await b.until(`JSON.parse(sessionStorage.apFlow||'{}').name==='${NAME}'`, 8000)); await nap(500);
  await load(B + 'mint.html'); await b.until(`document.getElementById('mt-content').value.length>500`, 9000);
  ok('iNFT: name', (await val('mt-label')) === NAME); ok('iNFT: persona of the chosen role', /[Cc]ompanion/.test(await val('mt-content'))); ok('iNFT: description', (await val('mt-desc')).includes('ada-test-agent')); ok('iNFT: image left empty', (await val('mt-image').catch(() => '')) === ''); ok('iNFT: bond stays transferable', await b.js(`!document.getElementById('mt-soul').checked`));
  const before = await val('mt-content'); await type('tp-does', 'Reads poems aloud.'); await nap(700); ok('an answer changes the file', (await val('mt-content')) !== before && (await val('mt-content')).includes('Reads poems aloud.'));
  await type('mt-content', 'my own words'); await type('mt-desc', 'my own line'); await nap(600); await type('tp-motto', 'Other.'); await nap(5000); ok('typed text survives', (await val('mt-content')) === 'my own words' && (await val('mt-desc')) === 'my own line');
  await load(B + 'mint.html'); ok('the form is there after a reload', await b.until(`document.readyState==='complete'&&document.getElementById('mt-content')`, 20000)); await nap(3000); ok('and survives a reload', (await val('mt-content')) === 'my own words'); await b.js(`document.getElementById('tp-again').click()`); await nap(600); ok('"Write it again" brings the file back', (await val('mt-content')).includes('Reads poems aloud.'));
  await b.js('sessionStorage.clear()'); await load(B + 'mint.html?name=' + NAME + '&content=' + encodeURIComponent('given by a link')); await nap(3500); ok('text a link carried is kept', (await val('mt-content')) === 'given by a link');
  await b.js('sessionStorage.clear()'); await b.cmd('Network.enable'); await b.cmd('Network.setBlockedURLs', { urls: ['https://esm.sh/*'] }); await b.goto(B + 'mint.html?name=' + NAME); await nap(2500); ok('filled in even while the outside library has not arrived', (await val('mt-label')) === NAME && (await val('mt-content')).length > 500); await b.cmd('Network.setBlockedURLs', { urls: [] });
  const root = '0x' + 'ab'.repeat(32); await seed({ name: NAME, inft: '3' }); await load(B + 'thot.html'); await nap(2500); ok('THOT: first line', (await val('th-text')) === NAME + ' begins. iNFT #3 on Base.', await val('th-text'));
  await seed({ name: NAME, inft: '3', agent: '7', root, thot1: '5', ver: 1 }); await load(B + 'thot.html'); await nap(2500); ok('second THOT: text and parent', (await val('th-text')) === NAME + ', its state now.' && (await val('th-parent')) === root);
  await seed({ name: NAME, inft: '3' }); await load(B + 'dnft.html'); await nap(4500); ok('dNFT: opens the own token', (await val('dn-id')) === '3'); await b.js(`['dn-text','dn-uri','dn-key','dn-val'].forEach(i=>document.getElementById(i).disabled=false)`); await nap(1200);   // as the page does once its holder's wallet is connected
  ok('dNFT: text, address and attribute', (await val('dn-text')).startsWith(NAME) && decodeURIComponent(await val('dn-uri')).endsWith(await val('dn-text')) && (await val('dn-val')) === NAME);
  await load(B + 'dnft.html?id=1'); await nap(4500); ok("another agent's token is not filled in, and not taken over", (await val('dn-text')) === '' && await b.js(`JSON.parse(sessionStorage.apFlow).inft==='3'`));
  await load(B + 'index.html'); await nap(4000); ok('front page: name, iNFT number and listing text', (await val('mx-name')) === 'ada-test-agent' && (await val('mx-inft')) === '3' && (await val('mx-about')).length > 10, S([await val('mx-name'), await val('mx-inft')]));
  await type('mx-label', 'bob-test-agent'); await b.until(`JSON.parse(sessionStorage.apFlow).name==='bob-test-agent.mindx.eth'`, 8000); ok('another name drops the old token', await b.js(`!JSON.parse(sessionStorage.apFlow).inft`));
  await b.js(`[...document.querySelectorAll('#fl-you button')].find(x=>/Start over/.test(x.textContent)).click()`); await nap(3000); ok('"Start over" clears everything', await b.js(`!(JSON.parse(sessionStorage.apFlow||'{}').name)&&document.getElementById('mx-label').value===''`));
}
if (part === 'keys') {
  const tab = async () => { for (const t of ['rawKeyDown', 'keyUp']) await b.cmd('Input.dispatchKeyEvent', { type: t, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); };
  await b.size(1920, 1080);
  for (const [p, want] of [['index.html', ['mx-connect', 'mx-label', 'mx-go']], ['mint.html', ['mt-label', 'tp-does', 'tp-save']], ['thot.html', ['th-text', 'th-root']]]) {
    await b.goto(B + p + '?name=' + NAME); await nap(4500); const seen = new Set(); let dim = 0; for (let i = 0; i < 70; i++) { await tab(); const x = await b.js(`(()=>{const e=document.activeElement,c=getComputedStyle(e),o=e.closest('.tp-card,.mx-tab,.ms-pills label,.tool-pair'),k=o&&getComputedStyle(o);return{id:e.id,flow:!!e.closest('.flow'),ring:c.outlineStyle!=='none'&&parseFloat(c.outlineWidth)>=2||c.boxShadow!=='none'||!!k&&k.outlineStyle!=='none'}})()`); seen.add(x.id); if (x.flow && !x.ring) dim++; }
    ok(p + ' reached with the keyboard alone', want.every((w) => seen.has(w)), want.filter((w) => !seen.has(w)).join(' ')); ok(p + ' focus is always visible', !dim, String(dim)); }
  own = b.errors.length;   // files another page may miss in the copy are not this test's concern; its script errors are
  for (const p of ['register.html', 'agents.html', 'manage.html?name=' + NAME, 'names.html', 'thot-lookup.html?id=1', 'inft.html?id=1']) { await b.goto(B + p); await nap(1500); ok(p + ' still opens', await b.js(`!!document.querySelector('main,body')&&document.body.innerText.length>80`)); }
}
const errs = [...new Set(b.errors.filter((e, i) => i < own || !/Failed to load resource/.test(e)))].filter((e) => !/icon-192|favicon|Failed to load resource.*(429|50\d)/.test(e)); ok('no script errors', !errs.length, errs.slice(0, 4).join(' | ')); ok.end();
