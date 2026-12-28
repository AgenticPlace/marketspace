// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// Buying a name on the ar.io minter, against a practice desk already running on 127.0.0.1:8806 (test payments, simulated mints):
// node test/flow/buy.test.mjs buyer|owner|sizes <a free port> [folder for pictures]
import { browser } from '../profile/browser/cdp.mjs';
{ const t = await (await fetch('http://127.0.0.1:8806/main/bankon.html')).text().catch(() => ''); if (!t.includes('id="practice"')) { console.log('FAIL no practice desk on 8806: stopping, so nothing here touches a real one'); process.exit(1); } }
const [,, mode, port, pics] = process.argv, b = await browser(Number(port)), nap = (m) => new Promise((r) => setTimeout(r, m));
let bad = 0; const ok = (w, g, x) => { if (!g) bad++; console.log(`${mode}: ${g ? 'ok  ' : 'FAIL'} ${w}${g ? '' : ' | ' + JSON.stringify(x)}`); };
const until = async (js, ms = 20000) => { for (const e = Date.now() + ms; Date.now() < e; await nap(250)) { const v = await b.js(js).catch(() => 0); if (v) return v; } return false; };
const T = (id) => b.js(`document.getElementById('${id}').textContent`), vis = (id) => b.js(`!!document.getElementById('${id}').offsetParent`), set = (id, v) => b.js(`(()=>{const i=document.getElementById('${id}');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
const click = (id) => b.js(`document.getElementById('${id}').click()`), label = mode === 'sizes' ? 'w'.repeat(54) : 'u' + mode + Date.now().toString(36), OWNER = 'Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg';
await b.size(1366, 768); await b.goto('http://127.0.0.1:8806/main/names.html?desk=local&label=' + label);
if (mode === 'buyer') {
  await b.js(`window.__used=[];for(const n of ['First wallet','Second wallet']){let chain='0x1';const P={request:async(q)=>{if(/requestAccounts/.test(q.method))__used.push(n);if(/requestAccounts|eth_accounts/.test(q.method))return ['0x000000000000000000000000000000000000dEaD'];if(q.method==='eth_chainId')return chain;if(q.method==='wallet_switchEthereumChain'){chain=q.params[0].chainId;return null}if(q.method==='eth_signTypedData_v4'){window.__v=JSON.parse(q.params[1]).message.value;return '0x'+'11'.repeat(65)}return null},on(){}};const say=()=>dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{name:n},provider:P}}));addEventListener('eip6963:requestProvider',say);say()}`);
  ok('the buy card shows', await until("!document.getElementById('on-buy').hidden"));
  await until("/PUBLISH below/.test(document.getElementById('on-buyneed').textContent)"); ok('no page yet: BUY waits and says why', await b.js("document.getElementById('on-buygo').disabled") && /PUBLISH below/.test(await T('on-buyneed')), await T('on-buyneed'));
  ok('MINT is not offered', !(await vis('on-go')) && !/^MINT u/.test(await T('nf-go')), await T('nf-go'));
  await b.size(1366, 768); await set('on-target', '4DeKBASJgGNtOfiKUMYoafziLW5_W6fHgTpz2DC7Ze8'); await set('on-buyfor', 'nonsense'); await nap(300); ok('a bad address is refused', /not a Solana/.test(await T('on-buyto')) && await b.js("document.getElementById('on-buygo').disabled"));
  await set('on-buyfor', '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T'); await nap(300); ok('it asks for the paying wallet', /Ethereum wallet that pays/.test(await T('on-buyneed')), await T('on-buyneed'));
  await b.js("document.getElementById('on-buywal').value='1'"); await click('on-buyevm'); ok('BUY opens', await until("!document.getElementById('on-buygo').disabled", 8000), await T('on-buyneed')); ok('the wallet chosen is the one asked', (await b.js('__used.join()')) === 'Second wallet', await b.js('__used.join()'));
  ok('the large button says BUY too', (await T('nf-go')) === (await T('on-buygo')) && /^BUY .* 5\.00 USDC$/.test(await T('nf-go')), await T('nf-go'));
  await click('nf-go'); ok('bought from the large button', await until("/PRACTICE/.test(document.getElementById('on-buymsg').textContent)", 28000), await T('on-buymsg')); ok('exactly the price was signed', (await b.js('__v')) === '5000000');
  await nap(800); ok('it cannot be bought twice', await b.js("document.getElementById('on-buygo').disabled&&document.getElementById('nf-go').disabled") && (await T('on-buygo')) === 'BOUGHT', [await T('on-buygo'), await T('nf-go')]);
  ok('the tasks say paid and minted', /✓ Name paid for[^]*✓ Name minted by the desk/.test(await b.js("document.getElementById('nf-tasks').innerText")));
}
if (mode === 'sizes') {
  ok('the buy card shows', await until("!document.getElementById('on-buy').hidden"));
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1366, 768], [1920, 1080]]) { await b.size(w, h); await nap(500);
    const m = await b.js("(()=>{const r=(i)=>document.getElementById(i).getBoundingClientRect();return{side:document.documentElement.scrollWidth-innerWidth,buy:r('on-buygo').top+scrollY-r('practice').height,name:r('on-label').bottom+scrollY,card:r('on-buy').top+scrollY,out:[...document.querySelectorAll('#on-buy *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().right>r('on-buy').right+1).map(e=>e.id||e.tagName)}})()");
    ok(w + ' px: nothing off the side or out of the card, the card is right under the name, BUY at ' + Math.round(m.buy) + ' px', m.side <= 0 && !m.out.length && m.card > m.name && m.card - m.name < 200, m);
    if (pics) { await b.js("document.querySelector('#on-label').scrollIntoView({block:'start'})"); await nap(200); await b.shot(pics + '/buy' + w + '.png', false); await b.js('scrollTo(0,0)'); } }
}
if (mode === 'owner') {
  ok('before the wallet: BUY', await until("!document.getElementById('on-buy').hidden"));
  await b.js(`(()=>{const acc={address:'${OWNER}',publicKey:new Uint8Array(32),chains:['solana:mainnet'],features:['solana:signTransaction']};const w={version:'1.0.0',name:'Phantom',icon:'data:image/svg+xml,',chains:['solana:mainnet'],accounts:[],features:{'standard:connect':{version:'1.0.0',connect:async()=>{w.accounts=[acc];return{accounts:[acc]}}},'standard:events':{version:'1.0.0',on:()=>()=>{}},'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:[0,'legacy'],signTransaction:async()=>{throw new Error('declined')}}}};dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:(api)=>api.register(w)}))})()`);
  await nap(600); await click('on-connect'); await nap(500); await b.js("[...document.querySelectorAll('#on-choose-list button')][0]?.click()");
  ok('the owner connected: MINT is back, BUY is gone', await until("/owner of/.test(document.getElementById('on-role').textContent)&&document.getElementById('on-buy').hidden", 15000), [await T('on-role'), await T('on-wallet')]); ok('its bar shows', await vis('on-go')); await set('on-target', '4DeKBASJgGNtOfiKUMYoafziLW5_W6fHgTpz2DC7Ze8'); await nap(500); ok('the large button mints', /^MINT /.test(await T('nf-go')), await T('nf-go'));
}
const e = [...new Set(b.errors)].filter((x) => !/Failed to load|CORS|ERR_/.test(String(x))); ok('no script error', !e.length, e.slice(0, 3)); process.exit(bad ? 1 : 0);
