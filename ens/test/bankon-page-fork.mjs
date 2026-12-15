// bankon-page-fork.mjs: drives the owner's mint page (deploy/docroot/overlord/src/bankon.html) in a headless browser
// against a local fork of Ethereum, with a stand-in wallet that forwards to the fork. Run by bankon-page-fork.sh.
//   node bankon-page-fork.mjs <devtools http address> <page address> <fork rpc>
const [, , DEVTOOLS, PAGE, FORK] = process.argv;
const HOLDER = process.env.HOLDER, OVERLORD = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169';
const OUTSIDER = '0x000000000000000000000000000000000000dEaD', BUYER = '0x00000000000000000000000000000000000B0B01';
let pass = 0, fail = 0;
const ok = (t) => { console.log('ok   ' + t); pass++; }, bad = (t) => { console.log('FAIL ' + t); fail++; };
const expect = (t, got, want) => String(got).toLowerCase() === String(want).toLowerCase() ? ok(t) : bad(t + ": got '" + got + "', expected '" + want + "'");
const has = (t, got, part) => String(got).includes(part) ? ok(t) : bad(t + ": '" + got + "' does not contain '" + part + "'");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const target = (await (await fetch(DEVTOOLS + '/json/new?about:blank', { method: 'PUT' })).json());
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const waiting = new Map(), errors = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value || a.description).join(' ')); };
const cdp = (method, params) => new Promise((res) => { waiting.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error'); return r.result.result.value; };
const until = async (what, expression, ms = 180000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(expression)) return true; await sleep(400); } bad('timed out waiting: ' + what + ' | msg: ' + await js("document.getElementById('bk-msg').textContent+' | '+document.getElementById('bk-move-msg').textContent")); return false; };
const text = (i) => js(`document.getElementById('${i}').textContent`);
const type = (i, v) => js(`(()=>{const e=document.getElementById('${i}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
const click = (i) => js(`document.getElementById('${i}').click()`);
const disabled = (i) => js(`document.getElementById('${i}').disabled`);
const settle = (state) => until('the name state to be ' + state, `document.getElementById('bk-state').textContent===${JSON.stringify(state)}`, 60000);

// The stand-in wallet: one account at a time, every request forwarded to the fork, where the account is impersonated.
const WALLET = `(()=>{let acct=null;const hs={};const rpc=(method,params)=>fetch(${JSON.stringify(FORK)},{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}).then(r=>r.json()).then(j=>{if(j.error){const e=new Error(j.error.message);e.code=j.error.code;throw e}return j.result});
window.__sent=[];window.ethereum={request:async({method,params})=>{if(method==='eth_requestAccounts'||method==='eth_accounts')return acct?[acct]:[];if(method==='eth_chainId')return '0x1';if(method==='wallet_switchEthereumChain')return null;if(method==='eth_sendTransaction'){window.__sent.push(params[0]);return rpc(method,params)}return rpc(method,params||[])},on:(e,h)=>{(hs[e]=hs[e]||[]).push(h)}};
window.__as=(a)=>{acct=a;(hs.accountsChanged||[]).forEach(h=>h(a?[a]:[]))}})()`;
await cdp('Runtime.enable'); await cdp('Page.enable');
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: WALLET });
await cdp('Page.navigate', { url: PAGE + '?rpc=' + encodeURIComponent(FORK) });
const as = async (a) => { await js(`window.__as(${JSON.stringify(a)})`); await until('the page to recognise ' + a, `window.__bankon.S.account&&window.__bankon.S.account.toLowerCase()===${JSON.stringify(a.toLowerCase())}&&window.__bankon.S.s.account&&window.__bankon.S.s.account.toLowerCase()===${JSON.stringify(a.toLowerCase())}`, 60000); await sleep(600); };
const core = (expr) => js(`(async()=>{const {core,S}=window.__bankon;const s=await core.state(S.account);return JSON.stringify(await (${expr}),(k,v)=>typeof v==='bigint'?v.toString():v)})()`).then(JSON.parse);

console.log('\n## 1. the page opens and reads Ethereum without a wallet');
await until('the page to load', "window.__bankon&&window.__bankon.S.s", 90000);
has('it says how bankon.eth is held', await text('bk-facts'), 'an ENSv1 name, in the Name Wrapper');
has('it shows the copy-of-Ethereum tag on a fork', await text('bk-net'), 'copy');
await type('bk-label', 'oldway01'); await settle('free');
expect('with no wallet the Mint button is off', await disabled('bk-go'), true);
await type('bk-label', 'Bad_Name'); await settle('not a valid name'); ok('an invalid name is said to be invalid');

console.log('\n## 2. a wallet that does not hold the name');
await click('bk-connect'); await as(OUTSIDER);
has('it is told the Name Wrapper takes no orders from it', await text('bk-who'), 'takes no orders');
has('the Mint button itself says which wallet to switch to', await js("(async()=>{document.getElementById('bk-label').value='oldway01';document.getElementById('bk-label').dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,2500));return document.getElementById('bk-go').textContent})()"), 'Switch your wallet to');
await as(OVERLORD);
has("bankon.eth's own address is told that pointing is not holding", await text('bk-who'), 'pointing is not holding');
expect('it is not offered the approval button itself', await js("document.getElementById('bk-approve-f').hidden"), true);
await as(OUTSIDER);
await type('bk-label', 'oldway01'); await settle('free');
expect('its Mint button stays off', await disabled('bk-go'), true);
expect('its move button stays off', await disabled('bk-move-go'), true);

console.log('\n## 3. the wallet where bankon.eth sits mints a name the ENSv1 way');
await as(HOLDER);
has('it is recognised', await text('bk-who'), 'It can mint names');
expect("it is offered the approval for bankon.eth's address", await js("document.getElementById('bk-approve-f').hidden"), false);
await click('bk-approve'); await until('the approval to go through', "document.getElementById('bk-approve-f').hidden&&!window.__bankon.S.busy", 120000);
await as(OVERLORD); has("after one approval bankon.eth's own address can mint", await text('bk-who'), 'It can mint names');
await as(HOLDER);
await type('bk-owner', BUYER); await type('bk-label', 'oldway01');
expect('typing turns the Mint button off at once, until the new name is checked', await disabled('bk-go'), true);
await until('three wallet steps for a name given to someone else', "!document.getElementById('bk-go').disabled&&document.getElementById('bk-steps').children.length===3", 60000); ok('three wallet steps are listed for a name given to someone else');
await click('bk-go'); await until('minted', "document.getElementById('bk-state').textContent==='minted'");
let l = await core("core.lookup('oldway01',s)");
expect('oldway01.bankon.eth is held by the owner that was typed', l.owner, BUYER); expect('and points to it', l.address, BUYER);
expect('four transactions so far: the approval and the three of the mint', await js('window.__sent.length'), 4);

console.log('\n## 4. the same wallet moves bankon.eth to ENSv2');
expect('the move panel is shown', await js("document.getElementById('bk-move').hidden"), false);
await until('the four steps to be listed', "document.getElementById('bk-move-steps').children.length===4", 60000); ok('four steps are listed');
has('the records to be written again are named', await text('bk-move-facts'), 'avatar');
expect('the button is off until the box is ticked', await disabled('bk-move-go'), true);
await js("(()=>{const c=document.getElementById('bk-move-ok');c.checked=true;c.dispatchEvent(new Event('change'))})()");
expect('ticking the box turns it on', await disabled('bk-move-go'), false);
await click('bk-move-go');
await until('the move to finish', "window.__bankon.S.s.mode==='v2'&&document.getElementById('bk-move').hidden&&!window.__bankon.S.busy", 300000);
expect('the move took four transactions', await js('window.__sent.length'), 8);
has('the page now says ENSv2', await text('bk-facts'), 'an ENSv2 name');
let s = await core('s');
expect('bankon.eth is owned on ENSv2 by the wallet that moved it', s.owner, HOLDER); expect('it still resolves to its address', s.self, OVERLORD);
expect('it has a registry', !!s.registry, true); expect('that wallet can mint', s.can.mint, true); expect('nothing is left to finish', s.can.finish, false);
expect('the avatar record was written again', (await core("core.resolve('bankon.eth','text',['avatar'])")), 'https://euc.li/bankon.eth');
expect('the name minted the old way no longer resolves', await core("core.addressOf('oldway01.bankon.eth')"), null);

console.log('\n## 5. names minted the ENSv2 way');
expect('the term field is shown', await js("document.getElementById('bk-term-f').hidden"), false);
await type('bk-owner', ''); await type('bk-label', 'alice01');
await until('the Mint button to come on', "!document.getElementById('bk-go').disabled&&document.getElementById('bk-go').textContent.includes('alice01')&&document.getElementById('bk-steps').children.length===2", 60000); ok('two wallet steps are listed');
await click('bk-go'); await until('minted', "document.getElementById('bk-state').textContent==='minted'");
l = await core("core.lookup('alice01',s)");
expect('alice01.bankon.eth belongs to the wallet', l.owner, HOLDER); expect('and resolves to it through the Universal Resolver', l.address, HOLDER);
await type('bk-owner', BUYER); await js("(()=>{const e=document.getElementById('bk-term');e.value='31536000';e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await type('bk-label', 'gift01');
await until('the Mint button to come on', "!document.getElementById('bk-go').disabled&&document.getElementById('bk-go').textContent.includes('gift01')", 60000);
await click('bk-go'); await until('minted', "document.getElementById('bk-state').textContent==='minted'");
l = await core("core.lookup('gift01',s)");
expect('gift01.bankon.eth belongs to the owner that was typed', l.owner, BUYER); expect('and resolves to it', l.address, BUYER);
const now = Number(await js("window.__bankon.core.C&&fetch(" + JSON.stringify(FORK) + ",{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_getBlockByNumber',params:['latest',false]})}).then(r=>r.json()).then(j=>parseInt(j.result.timestamp,16))"));
(Math.abs(l.expiry - now - 31536000) < 600) ? ok('it is registered for the one year that was chosen') : bad('expiry ' + l.expiry + ' is not one year from ' + now);
expect('twelve transactions in all', await js('window.__sent.length'), 12);
await type('bk-label', 'alice01'); await settle('taken'); has('a taken name says who holds it', await text('bk-msg'), 'held by');
expect('and cannot be minted again', await disabled('bk-go'), true);

console.log("\n## 6. after the move, bankon.eth's own address and an outsider");
await as(OVERLORD);
has("bankon.eth's address is told it holds no registrar role", await text('bk-who'), 'no registrar role');
await type('bk-label', 'carol01'); await settle('free'); expect('its Mint button stays off', await disabled('bk-go'), true);
await as(OUTSIDER); await type('bk-label', 'carol02'); await settle('free'); expect("an outsider's Mint button stays off", await disabled('bk-go'), true);
expect('no further transaction was sent', await js('window.__sent.length'), 12);

const real = errors.filter((e) => !/favicon|ERR_|Failed to load resource/.test(e));
real.length ? bad('page errors: ' + real.slice(0, 3).join(' | ')) : ok('the page raised no script error');
console.log(`\nbankon-page-fork: ${pass} passed, ${fail} failed (a local fork and a stand-in wallet; nothing was sent to a real network)`);
await fetch(DEVTOOLS + '/json/close/' + target.id).catch(() => {}); ws.close(); process.exit(fail ? 1 : 0);
