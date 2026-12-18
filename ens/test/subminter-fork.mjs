/* subminter-fork.mjs: the importable ENS subminter (ens/subminter/) on a local copy of Ethereum mainnet. mindx.eth's
 * launch steps (deploy/mindx-names.json) are sent from their impersonated signers, then the built files are used as other
 * projects use them: the module, the agent tools over MCP, and the element in its iframe page in a real browser.
 * Nothing is sent to a real network and no key is used.
 *   node ens/test/subminter-fork.mjs      MAINNET_RPC, BROWSER, SHOT=file.png */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), LIB = join(HERE, '../subminter'), FORK = 'http://127.0.0.1:8581', WEB = 8582, CDP = 9392;
const PLAN = JSON.parse(readFileSync(join(HERE, '../../deploy/mindx-names.json'))), HOLDER = PLAN.holder;
const BUYER = '0x00000000000000000000000000000000000B0B01', FRIEND = '0x00000000000000000000000000000000000F41e4', AGENTPAYER = '0x0000000000000000000000000000000000A6E47A';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (what, good, got) => { good ? pass++ : fail++; console.log((good ? 'ok   ' : 'FAIL ') + what + (good ? '' : ' | got ' + JSON.stringify(got))); };
const says = async (what, p, re) => { try { const v = await p; ok(what, false, v); } catch (e) { ok(what, re.test(e.message), e.message); } };
const rpc = async (method, params = []) => { const j = await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw Object.assign(new Error(j.error.message), { data: j.error.data }); return j.result; };
const sendAs = (from) => async (tx) => rpc('eth_sendTransaction', [{ from, to: tx.to, data: tx.data, value: '0x' + BigInt(tx.value ?? 0).toString(16), gas: '0x' + (tx.gas ?? 8000000n).toString(16) }]);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const site = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  if (p === '/host.html') { r.setHeader('content-type', 'text/html'); return r.end('<!DOCTYPE html><script>window.got=[];addEventListener("message",e=>got.push(e.data))</script><iframe src="/embed.html?label=framed77" width=700 height=420></iframe>'); }
  const f = join(LIB, p.slice(1)); if (p.includes('..') || !existsSync(f)) { r.statusCode = 404; return r.end(); }
  // the strictest useful policy: no inline script or style anywhere
  r.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src *"); r.setHeader('content-type', types[extname(f)] ?? 'text/plain'); r.end(readFileSync(f));
}).listen(WEB, '127.0.0.1');
const anvil = spawn('anvil', ['--fork-url', process.env.MAINNET_RPC || 'https://ethereum-rpc.publicnode.com', '--auto-impersonate', '--port', '8581', '--silent', '--retries', '8', '--timeout', '60000'], { stdio: 'ignore' });
const dir = mkdtempSync(join(tmpdir(), 'subminter-'));
const browser = spawn(process.env.BROWSER || ['/opt/brave.com/brave/brave', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync), ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=' + CDP, '--user-data-dir=' + dir, '--window-size=760,620', 'about:blank'], { stdio: 'ignore' });

try {
  for (let i = 0; i < 80; i++) { try { await rpc('eth_chainId'); break; } catch (e) { await sleep(500); } }
  const L = await import(join(LIB, 'ens-subminter.js')), m = L.createSubminter({ ...L.MINDX, rpc: FORK });
  for (const a of [HOLDER, PLAN.deployer, BUYER, FRIEND, AGENTPAYER]) { await rpc('anvil_setCode', [a, '0x']); await rpc('anvil_setBalance', [a, '0x56bc75e2d63100000']); }
  const S = (a) => ({ address: a, send: sendAs(a) });

  console.log('\n## before mindx.eth is opened');
  ok('the configuration is the launch plan', [['registry', PLAN.registry], ['registrar', PLAN.registrar], ['ethRegistry', PLAN.ethRegistry]].every(([k, v]) => L.MINDX[k].toLowerCase() === v.toLowerCase()), L.MINDX);
  ok('the reserved list is the launch plan\'s', JSON.stringify([...L.MINDX.reserved].sort()) === JSON.stringify([...PLAN.reserved].sort()), L.MINDX.reserved);
  ok('it says the registrar is not there', JSON.stringify(await m.status()) === '{"deployed":false,"attached":false,"open":false}', await m.status());
  ok('no name exists', await m.get('trader7') === null); ok('a name is not offered', (await m.check('trader7')).state === 'not-live');
  await says('nothing can be planned', m.planMint('trader7', BUYER), /not open yet/);

  console.log('\n## the launch steps, then a mint through the module');
  for (const s of PLAN.steps.filter((x) => x.id !== 'open' && x.id !== 'lock')) await m.confirm(await sendAs(s.from)({ to: s.to, data: s.data }));
  const c0 = await m.check('trader7'); ok('before the last step: closed', c0.state === 'closed', c0);
  await m.confirm(await sendAs(PLAN.deployer)(PLAN.steps.find((x) => x.id === 'open')));
  ok('open', (await m.status()).open === true, await m.status());
  const c = await m.check('Trader7.mindx.eth'); ok('free, with the price', c.state === 'free' && BigInt(c.price) > 0n, c);
  ok('reserved', (await m.check('overlord')).state === 'reserved'); ok('invalid', (await m.check('a_b')).state === 'invalid'); ok('another parent is refused', (await m.check('a.bankon.eth')).state === 'invalid');
  const plan = await m.planMint('trader7', BUYER); ok('the plan is plain JSON', JSON.stringify(JSON.parse(JSON.stringify(plan))) === JSON.stringify(plan), plan);
  await says('a wrong payment is refused in words, before signing', m.simulate({ ...plan, value: '1' }, BUYER), /price has just changed/);
  const steps = []; const out = await m.execute(plan, S(BUYER), (t) => steps.push(t)); ok('minted', out.state === 'confirmed' && steps.length === 3, out);
  const r = await m.get('trader7'); ok('the buyer holds it, and it points at the buyer', r.owner.toLowerCase() === BUYER.toLowerCase() && r.address.toLowerCase() === BUYER.toLowerCase() && r.expiry > 4e9, r);
  ok('then it is taken', (await m.check('trader7')).state === 'taken'); await says('and cannot be planned again', m.planMint('trader7', BUYER), /taken/);

  console.log('\n## running the name');
  await m.execute(await m.planRecords('trader7', BUYER, { texts: { description: 'one', 'agenticplace.inft': 'eip155:8453/erc721:0x1/7' }, address: FRIEND }), S(BUYER));
  const r2 = await m.get('trader7', ['description', 'agenticplace.inft']); ok('two texts and the address in one transaction', r2.texts.description === 'one' && r2.texts['agenticplace.inft'].endsWith('/7') && r2.address.toLowerCase() === FRIEND.toLowerCase(), r2);
  await says('a primary name must point back', m.planPrimary('trader7', BUYER), /does not point back/);
  await m.execute(await m.planRecords('trader7', BUYER, { address: BUYER }), S(BUYER)); await m.execute(await m.planPrimary('trader7', BUYER), S(BUYER));
  ok('primary name, checked by ENS', await m.primaryName(BUYER) === 'trader7.mindx.eth', await m.primaryName(BUYER));
  await m.execute(await m.planRecords('bot.trader7', BUYER, { address: FRIEND }), S(BUYER));
  ok('a name below it', (await m.get('bot.trader7')).address.toLowerCase() === FRIEND.toLowerCase());
  const dns = '0x03626f74077472616465723705' + '6d696e6478' + '0365746800', node = m.parse('bot.trader7').node;
  const ur = await rpc('eth_call', [{ to: L.MINDX.universalResolver, data: '0x9061b923' + [64n, 128n, BigInt(dns.length / 2 - 1)].map((n) => n.toString(16).padStart(64, '0')).join('') + dns.slice(2).padEnd(64, '0') + (36n).toString(16).padStart(64, '0') + ('3b3b57de' + node.slice(2)).padEnd(128, '0') }, 'latest']);
  ok('and ENS itself resolves it', ur.toLowerCase().includes(FRIEND.slice(2).toLowerCase()), ur.slice(0, 200));
  await m.execute(await m.planRecords('bot.trader7', BUYER, { address: null }), S(BUYER)); ok('removed again', await m.get('bot.trader7') === null);
  await says('a stranger cannot plan a change', m.planRecords('trader7', FRIEND, { address: FRIEND }), /held by/);
  const t = await m.planTransfer('trader7', BUYER, FRIEND); ok('a transfer says who can still edit the records', /previous holder/.test(t.note)); await m.execute(t, S(BUYER));
  ok('transferred', (await m.get('trader7')).owner.toLowerCase() === FRIEND.toLowerCase());

  console.log('\n## an agent, over MCP');
  const mcp = spawn(process.execPath, [join(LIB, 'ens-subminter-mcp.mjs')], { env: { ...process.env, ENS_RPC: FORK }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waits = new Map(); let buf = '', id = 0; mcp.stdout.on('data', (d) => { buf += d; const ls = buf.split('\n'); buf = ls.pop(); for (const l of ls) { const j = JSON.parse(l); waits.get(j.id)?.(j); } });
  const ask = (method, params) => new Promise((res) => { waits.set(++id, res); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const tool = async (name, args) => { const x = (await ask('tools/call', { name, arguments: args })).result; return x.isError ? { error: x.content[0].text } : JSON.parse(x.content[0].text); };
  await ask('initialize', { protocolVersion: '2025-06-18' }); const list = (await ask('tools/list')).result.tools; ok('seven tools, each with a schema', list.length === 7 && list.every((x) => x.inputSchema.type === 'object'), list.map((x) => x.name));
  const p = await tool('ens_plan_mint', { name: 'agent77', owner: AGENTPAYER }); ok('the agent gets an unsigned, dry-run plan', p.signed === false && BigInt(p.gas) > 0n && !('raw' in p), p);
  ok('planning sent nothing', (await tool('ens_check_name', { name: 'agent77' })).state === 'free');
  const h = await sendAs(AGENTPAYER)({ ...p.transaction, gas: BigInt(p.gas) * 6n / 5n }); await m.confirm(h); ok('the key holder sends it, the agent sees it land', (await tool('ens_confirm', { hash: h })).state === 'confirmed');
  ok('a refusal comes back in words', /taken/.test((await tool('ens_plan_mint', { name: 'agent77', owner: BUYER })).error)); ok('a bad call too', /required/.test((await tool('ens_check_name', {})).error));
  mcp.kill();

  console.log('\n## the element, in an iframe, under a strict content policy');
  let tab; for (let i = 0; i < 60 && !tab; i++) { await sleep(300); try { tab = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((x) => x.type === 'page'); } catch (e) {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r2_) => { ws.onopen = r2_; }); const cw = new Map(), bad = []; let ci = 0;
  ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id) cw.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown' || (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !/favicon/.test(d.params.entry.url ?? ''))) bad.push(JSON.stringify(d.params).slice(0, 300)); };
  const cdp = (method, params = {}) => new Promise((res) => { cw.set(++ci, res); ws.send(JSON.stringify({ id: ci, method, params })); });
  const ev = async (x) => { const o = await cdp('Runtime.evaluate', { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true }); if (o.result.exceptionDetails) throw new Error(o.result.exceptionDetails.exception?.description); return o.result.result.value; };
  const until = async (x, n = 60) => { for (let i = 0; i < n; i++) { const v = await ev(x); if (v) return v; await sleep(500); } return null; };
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable');
  // a wallet that forwards to the fork, and the fork behind the public node's address
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const f=fetch,N='${FORK}';window.fetch=(u,o)=>f(u==='${L.MINDX.rpc}'?N:u,o);let who='${BUYER}';window.sent=[];window.swap=(a)=>{who=a};
    const call=async(method,params=[])=>{const j=await(await f(N,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();if(j.error)throw new Error(j.error.message);return j.result};
    window.ethereum={request:({method,params})=>{if(/Accounts|accounts/.test(method))return Promise.resolve([who]);if(method==='eth_sendTransaction'){if(window.decline)return Promise.reject(Object.assign(new Error('no'),{code:4001}));window.sent.push(params[0])}return call(method,params)}}}` });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${WEB}/host.html` });
  const R = "const w=document.querySelector('iframe')?.contentWindow,R=w?.document?.querySelector('ens-subminter')?.shadowRoot;if(!R)return null;const T=()=>[...R.querySelectorAll('p')].map(x=>x.textContent).join(' / '),B=R.querySelector('button');";
  ok('the name is read and priced', /framed77\.mindx\.eth is free/.test(await until(R + "return /is free/.test(T())?T():null") ?? ''), await ev(R + 'return T()').catch((e) => e.message));
  await ev(R + 'B.click()'); await until(R + "return /belong to/.test(T())"); const seen = await ev(R + "return {t:T(),b:B.textContent,s:w.sent.length}");
  ok('the first press only connects, and says who it is for', seen.s === 0 && seen.t.includes(BUYER) && /^Mint for 0\.\d+ ETH$/.test(seen.b), seen);
  await ev(R + 'w.decline=true;B.click()'); ok('a declined signature says so', !!(await until(R + "return /You declined/.test(T())"))); ok('and sends nothing', await ev(R + 'return w.sent.length') === 0);
  await ev(R + `w.decline=false;w.swap('${FRIEND}');B.click()`); ok('a changed account stops the mint', !!(await until(R + "return /changed account/.test(T())")) && await ev(R + 'return w.sent.length') === 0);
  await ev(R + `w.swap('${BUYER}');B.click()`); await until(R + "return !B.disabled&&!/changed account/.test(T())||T().includes('" + BUYER + "')&&!B.disabled"); await ev(R + "if(!/is yours/.test(T())&&!B.disabled)B.click();return 1");
  ok('minted from the frame', !!(await until(R + "return /framed77\\.mindx\\.eth is yours/.test(T())")), await ev(R + 'return T()'));
  if (process.env.SHOT) writeFileSync(process.env.SHOT, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  const after = await ev(R + 'return {t:T(),off:B.disabled}'); ok('then it stops offering that name', after.off && !/is free|will belong/.test(after.t), after);
  const told = await until("return got.find(x=>x.type==='ens-minted')"); ok('the page around it is told', told?.source === 'ens-subminter' && told.detail.name === 'framed77.mindx.eth' && told.detail.state === 'confirmed', told);
  ok('the chain agrees', (await m.get('framed77')).owner.toLowerCase() === BUYER.toLowerCase());
  ok('an agent on the page has the same tools', await ev(R + "return w.document.querySelector('ens-subminter').tools.length") === 7);
  await ev(R + "const e=w.document.querySelector('ens-subminter');return 1"); ok('no errors and no policy violations', bad.length === 0, bad);
} catch (e) { fail++; console.log('FAIL stopped: ' + (e.stack ?? e)); }
console.log(`\n${pass} passed, ${fail} failed`);
anvil.kill(); browser.kill(); site.close(); await sleep(800); try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* still closing */ }
process.exit(fail ? 1 : 0);
