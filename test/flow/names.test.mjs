// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// The ar.io minter, its two landings, and who is offered mindX: node test/flow/names.test.mjs <copy of the live site> wide|landing|mindx [tv landing's index.html]
// Reads the real registries; signs and sends nothing.
import { spawn } from 'node:child_process'; import { existsSync, readFileSync } from 'node:fs'; import { browser } from '../profile/browser/cdp.mjs';
const [,, site, part, tv] = process.argv, root = new URL('../../', import.meta.url).pathname, P = { wide: 18810, landing: 18820, mindx: 18830 }[part], at = 'http://127.0.0.1:' + P + '/main/';
let pass = 0, fail = 0; const ok = (w, g, got) => { g ? pass++ : fail++; console.log((g ? 'ok   ' : 'FAIL ') + w + (g || got === undefined ? '' : ' | ' + JSON.stringify(got))); };
const s = spawn(process.execPath, [root + 'test/profile/browser/server.mjs', root + 'deploy/main-pages', site, String(P)], { stdio: 'ignore' }); process.on('exit', () => s.kill());
const b = await browser(P + 1), nap = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 25000) => { for (const end = Date.now() + ms; Date.now() < end; await nap(250)) { const v = await b.js(js).catch(() => false); if (v) return v; } return false; };
if (part === 'wide') {
  await b.size(1366, 650); await b.goto(at + 'names.html?label=ada-test-agent');
  ok('the name from the link is in the field, and is free', await until("/is free/.test(document.getElementById('on-full').textContent)"), await b.js("document.getElementById('on-full').textContent"));
  ok('its page is ready to publish, with no wallet', await until("!document.getElementById('nf-go').disabled&&document.getElementById('nf-go').textContent==='PUBLISH'"));
  const ids = [...new Set([...readFileSync(root + 'deploy/main-pages/names.js', 'utf8').matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]))], gone = await b.js(`${JSON.stringify(ids)}.filter(i=>!document.getElementById(i))`), had = ids.filter((i) => gone.includes(i) && i !== 'on-rootid');
  ok(ids.length + ' parts the script uses are on the page', had.length === 0, had);
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1366, 650], [1920, 1080], [3840, 2160]]) {
    await b.size(w, h); await nap(500);
    const m = await b.js(`(()=>{const r=(q)=>document.querySelector(q).getBoundingClientRect(),v=[...document.querySelectorAll('.on-wide>form>*')].filter(e=>e.offsetParent),f=r('.on-wide>form');scrollTo(0,0);return {side:document.documentElement.scrollWidth-innerWidth,form:f.width,field:r('.on-find .tool-pair').bottom,inner:document.documentElement.clientWidth,column:v.every(e=>e.getBoundingClientRect().width>f.width*.85)}})()`);
    ok(w + ' px: nothing off the side, one column, each row the full width', m.side <= 0 && m.column, m);
    ok(w + ' px: the page is used', m.form >= Math.min(m.inner - 60, 1200), m.form); ok(w + ' px: the name field is in the first view', m.field <= h, m.field);
  }
  await b.size(1366, 650); await b.js("(()=>{const i=document.getElementById('on-label');i.value='tv';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  ok('a name that is taken says so', await until("/exists: it cannot be minted/.test(document.getElementById('on-full').textContent)"));
}
if (part === 'landing') for (const [name, file, id] of [['overlord', root + 'deploy/arns-sites/overlord/index.html', 'n'], ['tv_overlord', tv, 'tv-label']]) {
  if (!file || !existsSync(file)) { ok(name + ': its page was given', false); continue; }
  for (const [w, h] of [[360, 740], [768, 1024], [1366, 650], [1920, 1080]]) { await b.size(w, h); await b.goto('file://' + file); await nap(700); ok(name + ' at ' + w + ' px: nothing off the side', await b.js('document.documentElement.scrollWidth-innerWidth') <= 0); }
  const f = await b.js(`(()=>{const i=document.getElementById('${id}'),f=i.form;i.value='-bad';const bad=!i.checkValidity();i.value='';const none=!i.checkValidity();i.value='Ada-Test';return {bad,none,good:i.checkValidity(),to:f.action,how:f.method,send:new URLSearchParams(new FormData(f)).toString()}})()`);
  ok(name + ': a bad or empty name does not leave the page', f.bad && f.none && f.good, f); ok(name + ': it opens the minter with the name', f.to === 'https://agenticplace.pythai.net/marketspace/main/names.html' && f.how === 'get' && f.send === 'label=Ada-Test', f);
  await b.goto(at + 'names.html?' + f.send); ok(name + ': the minter has it filled in', await until("document.getElementById('on-label').value==='ada-test'"), await b.js("document.getElementById('on-label').value"));
}
if (part === 'mindx') {
  const H = JSON.parse(readFileSync(root + 'deploy/main-pages/mindx-names.json')).holder || '0x66604f48ef245f60C5E0cF8f94446cd6832f0666', said = "/sign in as mindx/i.test(document.body.innerText)", card = "!document.getElementById('mx-issue').hidden";
  const as = (evm, rec) => b.js(`(()=>{const st=${evm ? `{token:'t',evm:'${evm}',recognized:${JSON.stringify(rec)}}` : 'null'};APLogin.state=()=>st;document.dispatchEvent(new CustomEvent('aplogin',{detail:st}))})()`);
  await b.size(1366, 800); await b.goto(at + 'index.html'); ok('the chain is read', await until("!/reading/.test(document.getElementById('mx-mindx-line').textContent)"), await b.js("document.getElementById('mx-mindx-line').textContent")); await nap(1500);
  ok('a visitor is not offered mindX', !(await b.js(card)) && !(await b.js(said)));
  await as('0x000000000000000000000000000000000000dEaD', []); await nap(400); ok('nor is another wallet that signed in', !(await b.js(card)) && !(await b.js(said)));
  await as(H, []); await nap(400); ok('nor the mindx.eth wallet before the server recognises it', !(await b.js(card)) && !(await b.js(said)));
  await as(H, [{ id: 'mindx-owner' }]); ok('recognised as mindx.eth: the panel appears', await until(card, 5000)); ok('and says it is recognised', /recognised as mindx|signed in as mindx/i.test(await b.js("document.getElementById('mx-i-who').textContent")));
  await as('', []); await nap(400); ok('signed out: it goes', !(await b.js(card)));
}
const bad = [...new Set(b.errors)].filter((e) => !/Failed to load resource|CORS policy|ERR_/.test(String(e))); ok('no script error', bad.length === 0, bad.slice(0, 4));
console.log(`${part}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
