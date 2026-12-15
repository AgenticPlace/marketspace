// mindx-page-fork.mjs: www/mindx.html run in jsdom against an anvil fork of Ethereum, before and after the holder's
// steps, with a stand-in wallet that forwards to the fork. The agent side is configured for Ethereum (iNFT4 v4.4.0, not
// deployed yet), so the page must say so; its workflow is then read live from the Hedera testnet suite (testnet/minters),
// through a small proxy that adds one THOT whose parent is the live one and one ERC-8004 entry. Nothing is sent to a real network.
//   node ens/test/mindx-page-fork.mjs <jsdom folder>     needs anvil; FORK_PORT default 8578
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { readFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os';
import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), WWW = path.join(ROOT, 'www');
const { JSDOM } = createRequire(import.meta.url)(path.resolve(process.argv[2])); const PORT = process.env.FORK_PORT || 8578, FORK = 'http://127.0.0.1:' + PORT;
const M = JSON.parse(readFileSync(path.join(ROOT, 'deploy/mindx-names.json'))), C = JSON.parse(readFileSync(path.join(WWW, 'mindx-names.json')));
// the Hedera testnet suite stands in for the Ethereum one in the workflow section (addresses: testnet/minters/README.md)
const HEDERA = { chainId: 296, network: 'Hedera testnet', rpc: 'https://testnet.hashio.io/api', explorer: 'https://hashscan.io/testnet', suite: 'iNFT4 testnet',
  inft: '0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953', evolution: '0xe740A0f4869032096d2A7F11a6F5C7495b74bA27', dnft: '0xE261103BF53a5e7A8c35546D4Ae797a515ba93b9', thot: '0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6',
  identity: '0x8004A818BFB912233c491871b3d84c89A494BD9e', identity7930: '0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e' };
let CFG = C;
const V = await import(path.join(WWW, 'vendor/viem-2.58.8.js'));
const BANKON = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169', BUYER = '0x00000000000000000000000000000000000B0b01';
const THOT1 = BigInt('0xdcd3bafb80b38cb00f562479ab50da3d8ae2b8c4e272471727f534881efbdebc');
let pass = 0, fail = 0; const ok = (c, w) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + w); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method, params = [], url = FORK) => { const j = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data }); return j.result; };
const anvil = spawn('anvil', ['--fork-url', process.env.MAINNET_RPC || C.rpc, '--port', String(PORT), '--silent'], { stdio: 'ignore' });
const tabi = V.parseAbi(['function memories(uint256) view returns (bytes32,bytes32,address,bytes32,uint40,address,address)']), iabi = V.parseAbi(['function ownerOf(uint256) view returns (address)', 'function tokenURI(uint256) view returns (string)']);
let root1 = null;
const proxy = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', async () => {
  const j = JSON.parse(b), call = j.params && j.params[0] && j.params[0].data; let out;
  if (j.method === 'eth_call' && call === V.encodeFunctionData({ abi: tabi, functionName: 'memories', args: [777n] })) out = { jsonrpc: '2.0', id: j.id, result: V.encodeAbiParameters(['bytes32', 'bytes32', 'address', 'bytes32', 'uint40', 'address', 'address'].map((type) => ({ type })), ['0x' + '77'.repeat(32), '0x' + '11'.repeat(32), BANKON, root1, 1797000000, BANKON, BANKON]) };
  else if (j.method === 'eth_call' && V.getAddress(j.params[0].to || BANKON) === V.getAddress(HEDERA.identity) && call === V.encodeFunctionData({ abi: iabi, functionName: 'ownerOf', args: [7n] })) out = { jsonrpc: '2.0', id: j.id, result: V.encodeAbiParameters([{ type: 'address' }], [BANKON]) };
  else if (j.method === 'eth_call' && V.getAddress(j.params[0].to || BANKON) === V.getAddress(HEDERA.identity) && call === V.encodeFunctionData({ abi: iabi, functionName: 'tokenURI', args: [7n] })) out = { jsonrpc: '2.0', id: j.id, result: V.encodeAbiParameters([{ type: 'string' }], ['data:application/json,' + encodeURIComponent(JSON.stringify({ name: 'agent777', services: [{ name: 'ENS', endpoint: 'agent777.mindx.eth' }] }))]) };
  else out = await (await fetch(HEDERA.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: b })).json();
  r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(out)); }); }); await new Promise((r) => proxy.listen(0, '127.0.0.1', r)); const AGENT = 'http://127.0.0.1:' + proxy.address().port;
const W = { account: BUYER, chain: 1, asks: [], sent: 0, decline: false, refuseSwitch: false, flip: null };
const wallet = { on() {}, async request({ method, params = [] }) { W.asks.push(method);
  if (method === 'eth_requestAccounts' || method === 'eth_accounts') return W.account ? [W.account] : [];
  if (method === 'eth_chainId') return '0x' + W.chain.toString(16);
  if (method === 'wallet_switchEthereumChain') { if (W.refuseSwitch) throw Object.assign(new Error('no'), { code: 4001 }); W.chain = Number(params[0].chainId); return null; }
  if (method === 'eth_sendTransaction') { if (W.decline) throw Object.assign(new Error('User rejected'), { code: 4001 }); W.sent++; return rpc(method, params); }
  throw new Error('unexpected ' + method); } };
// the request routes (agent/src/mindx-requests.ts) on a local port; a session token is the wallet address (test only)
const REQ = await new Promise((res, rej) => { const c = spawn('npx', ['tsx', 'test/serve-mindx-requests.ts'], { cwd: path.join(ROOT, 'agent'), env: { ...process.env, RPC: FORK, HOLDER: M.holder, BOOK: path.join(mkdtempSync(path.join(tmpdir(), 'mxr-')), 'book.json') }, detached: true });
  c.stdout.once('data', (d) => res({ c, base: 'http://127.0.0.1:' + String(d).trim() })); c.once('error', rej); setTimeout(() => rej(new Error('no request server')), 30000); });
process.on('exit', () => { try { process.kill(-REQ.c.pid); } catch (e) { /* gone */ } try { anvil.kill(); } catch (e) { /* gone */ } });   // also when a page throws
const signed = (a, recognized = []) => ({ address: a, evm: a, token: a, rung: {}, recognized });
let n = 0; const TIMERS = [], every = globalThis.setInterval;
globalThis.setInterval = (...a) => { const t = every(...a); TIMERS.push(t); return t; };   // an old page's refresh must not draw into the next page
async function page(query = '', session = null) {
  for (const t of TIMERS.splice(0)) clearInterval(t);
  const html = readFileSync(path.join(WWW, 'mindx.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const d = new JSDOM(html, { url: 'https://agenticplace.pythai.net/marketspace/mindx.html' + query, pretendToBeVisual: true }), w = d.window;
  w.localStorage.setItem('mindxNames', JSON.stringify({ rpc: FORK, agentRpc: AGENT })); w.ethereum = wallet;
  if (session) w.APLogin = { state: () => session, provider: () => wallet, base: REQ.base, open() { w.opened = true; }, close() {} };
  const net = globalThis.fetch.real || globalThis.fetch;
  globalThis.fetch = Object.assign((u, o) => String(u).startsWith('mindx-names.json') ? Promise.resolve(new Response(JSON.stringify(CFG))) : net(u, o), { real: net });
  Object.assign(globalThis, { window: w, document: w.document, localStorage: w.localStorage, location: w.location, CustomEvent: w.CustomEvent, Node: w.Node });
  await import(path.join(WWW, 'mindx-names.js') + '?t=' + ++n);
  const $ = (id) => w.document.getElementById(id);
  const until = async (f, ms = 40000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (f()) return true; return false; };
  await until(() => !/reading/.test($('mx-state').textContent));
  return { w, $, until, type: async (id, v) => { $(id).value = v; $(id).dispatchEvent(new w.Event('input')); await sleep(600); } };
}
try {
  for (let i = 0; i < 80; i++) { try { await rpc('eth_chainId'); break; } catch { await sleep(300); } }
  for (const a of [M.holder, BUYER, BANKON]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
  console.log('\n## before the holder signs');
  let p = await page();
  ok(p.$('mx-state').textContent === 'not open yet', 'the page says it is not open'); await p.type('mx-label', 'trader7');
  ok(/not open yet/.test(p.$('mx-line').textContent) && p.$('mx-go').disabled, 'nothing can be minted or paid'); ok(W.sent === 0, 'no transaction was asked for');
  ok(/2032/.test(p.$('mx-until').textContent), "mindx.eth's end date is read: " + p.$('mx-until').textContent);
  console.log('\n## asking mindX, before mindx.eth has its registry');
  p = await page('', null); await p.type('mx-label', 'client-req'); p.$('mx-ask').click(); ok(await p.until(() => /Sign in with your wallet first/.test(p.$('mx-msg').textContent)), 'asking needs a signature first');
  W.account = BANKON; p = await page('', signed(BANKON, [{ id: 'bankon-primary', rung: 'overlord' }])); await p.type('mx-label', 'client-req'); ok(!p.$('mx-ask').disabled && p.$('mx-go').hidden, 'bankon.eth can ask; there is no paid mint yet');
  p.$('mx-ask').click(); ok(await p.until(() => /is asked for/.test(p.$('mx-msg').textContent)), p.$('mx-msg').textContent); ok(W.sent === 0, 'nothing was sent to the chain');
  const req = () => p.$('mx-req-rows').textContent;
  ok(await p.until(() => /client-req.mindx.ethyouwaiting for mindX/.test(req())), 'the request waits: ' + req()); ok(/Withdraw/.test(req()) && !/Confirm/.test(req()), 'bankon.eth may withdraw it, not confirm it');
  await p.type('mx-label', 'client-req'); ok(/asked for already/.test(p.$('mx-line').textContent) && p.$('mx-ask').disabled, 'the same name cannot be asked for twice');
  await p.type('mx-label', 'mastermind'); p.$('mx-ask').click(); ok(await p.until(() => /reserved/.test(p.$('mx-msg').textContent)), 'a reserved label is refused by the server');
  W.account = BUYER; p = await page('', signed(BUYER, [{ id: 'mindx-owner' }]));   // claims the rule; the server decides
  ok(await p.until(() => /Confirm/.test(req())), 'a page that believes it is mindX draws the buttons'); [...p.$('mx-req-rows').querySelectorAll('button')].find((b) => b.textContent === 'Confirm').click();
  ok(await p.until(() => /Only the holder of mindx.eth/.test(p.$('mx-req-msg').textContent)), 'the server refuses it: ' + p.$('mx-req-msg').textContent);
  W.account = M.holder; p = await page('', signed(M.holder, [{ id: 'mindx-owner' }])); ok(await p.until(() => p.$('mx-you').textContent === 'mindX'), 'mindx.eth signed in is mindX');
  [...p.$('mx-req-rows').querySelectorAll('button')].find((b) => b.textContent === 'Confirm').click();
  ok(await p.until(() => /confirmed by mindX, to be issued/.test(req())), 'mindx.eth confirms it: ' + req()); ok([...p.$('mx-req-rows').querySelectorAll('button')].find((b) => b.textContent === 'Issue').disabled, 'it cannot be issued before the registry exists'); ok(W.sent === 0, 'still nothing on chain'); W.account = BUYER;
  console.log("\n## after the holder's steps, no file changed");
  for (const s of M.steps) { const h = await rpc('eth_sendTransaction', [{ from: M.holder, to: s.to, data: s.data }]); let r; while (!(r = await rpc('eth_getTransactionReceipt', [h]))) await sleep(100); if (r.status !== '0x1') throw new Error('step ' + s.id + ' failed'); }
  p = await page(); ok(p.$('mx-state').textContent === 'open', 'the same page is open');
  await p.type('mx-label', 'Bad_Name'); ok(/Use 1 to 63/.test(p.$('mx-line').textContent) && p.$('mx-go').disabled, 'a bad label is refused');
  await p.type('mx-label', 'mastermind'); await p.until(() => /reserved/.test(p.$('mx-line').textContent)); ok(p.$('mx-go').disabled, 'a reserved label is refused');
  await p.type('mx-label', 'trader7.mindx.eth'); ok(await p.until(() => !p.$('mx-go').disabled), 'trader7 is free, for ' + p.$('mx-price').textContent);
  W.chain = 8453; W.refuseSwitch = true; p.$('mx-go').click(); ok(await p.until(() => /declined the switch/.test(p.$('mx-msg').textContent)) && !W.sent, 'on Base, switch declined: nothing sent');
  await p.until(() => !p.$('mx-go').disabled); W.refuseSwitch = false; W.decline = true; p.$('mx-go').click(); ok(await p.until(() => /Nothing was sent/.test(p.$('mx-msg').textContent) && /declined in the wallet/.test(p.$('mx-msg').textContent)), 'mint declined in the wallet: nothing sent'); ok(W.chain === 1, 'the wallet was moved to Ethereum');
  await p.until(() => !p.$('mx-go').disabled); W.decline = false; p.$('mx-go').click(); ok(await p.until(() => /is yours/.test(p.$('mx-msg').textContent)), 'minted: ' + p.$('mx-msg').textContent);
  ok(W.sent === 1, 'one transaction'); ok(await p.until(() => /held by/.test(p.$('mx-name-line').textContent)), 'the agent section opens on the new name');
  await p.type('mx-label', 'trader7'); ok(await p.until(() => /taken/.test(p.$('mx-line').textContent)), 'it is taken now');
  const rows = () => JSON.parse(p.w.localStorage.getItem('apNamesLedger.v1') || '[]'), feed = () => p.$('mx-feed').textContent, trace = () => p.$('mx-trace').textContent;
  ok(rows().length === 1 && rows()[0].kind === 'mint' && rows()[0].trace.length >= 4 && /paid to 0x92d7.*price 0.002 ETH.*block/.test(rows()[0].note), 'the ledger has the mint: payee, price, block, gas, and its steps');
  ok(/declined the switch/.test(trace()) && /declined in the wallet/.test(trace()) && /ENS: trader7.mindx.eth resolves to/.test(trace()), 'the trace has the refusals and what ENS says at the end');
  ok(p.$('mx-issue').hidden, 'a buyer is not offered to issue names');
  console.log('\n## the operator\'s test: bankon.eth buys a name as a client, mindx.eth issues one itself');
  W.account = BANKON; p = await page(); await p.until(() => /trader7/.test(feed())); ok(/Minted for 0.002 ETH/.test(feed()), 'bankon.eth sees the first mint in the feed'); ok(p.$('mx-issue').hidden, 'bankon.eth, the OVERLORD, cannot issue names as mindX');
  const before = BigInt(await rpc('eth_getBalance', [M.payee, 'latest'])); await p.type('mx-label', 'client-one'); await p.until(() => !p.$('mx-go').disabled); p.$('mx-go').click(); ok(await p.until(() => /is yours/.test(p.$('mx-msg').textContent)), 'bankon.eth minted client-one.mindx.eth');
  ok(BigInt(await rpc('eth_getBalance', [M.payee, 'latest'])) - before === V.parseEther(M.pricesEth[7]), 'the payee received exactly the price, ' + M.pricesEth[7] + ' ETH');
  W.account = M.holder; p = await page(); ok(await p.until(() => /client-one/.test(feed())), 'mindx.eth sees it arrive: ' + p.$('mx-feed').rows[0].textContent); ok(!p.$('mx-issue').hidden, 'and is offered to issue names');
  await p.type('mx-i-label', 'client-one'); await p.type('mx-i-owner', 'bankon.eth'); ok(await p.until(() => /is taken/.test(p.$('mx-i-line').textContent)) && p.$('mx-i-go').disabled, 'a taken name cannot be issued again');
  await p.type('mx-i-owner', 'no-such-name-zzzz.eth'); await p.type('mx-i-label', 'mastermind'); ok(await p.until(() => /0x address, or an ENS/.test(p.$('mx-i-line').textContent) || /could not be read/.test(p.$('mx-i-line').textContent)) && p.$('mx-i-go').disabled, 'an unknown owner is refused');
  await p.type('mx-i-owner', 'bankon.eth'); ok(await p.until(() => !p.$('mx-i-go').disabled) && p.$('mx-i-line').textContent.includes(BANKON), 'bankon.eth is turned into its address, shown before signing');
  let n2 = W.sent; const real = wallet.request; wallet.request = async (q) => { if (q.method === 'eth_sendTransaction' && W.sent === n2 + 1) throw Object.assign(new Error('User rejected'), { code: 4001 }); return real(q); };
  p.$('mx-i-go').click(); ok(await p.until(() => /declined/.test(p.$('mx-i-msg').textContent)), 'the second signature declined: the name is not registered'); wallet.request = real;
  await p.until(() => !p.$('mx-i-go').disabled); p.$('mx-i-go').click(); ok(await p.until(() => /now belongs to/.test(p.$('mx-i-msg').textContent)), p.$('mx-i-msg').textContent); ok(W.sent === n2 + 2, 'tried again with the same resolver: two transactions in all');
  ok(/ENS: mastermind.mindx.eth resolves to 0x10f7/.test(trace()), 'a reserved label, given by hand, and ENS resolves it'); ok(await p.until(() => /Issued by mindX/.test(feed())), 'the feed tells issued from minted'); ok(rows().map((r) => r.kind).join() === 'issue,resolver', 'both transactions are in the ledger');
  W.account = BANKON; p = await page('?name=mastermind'); ok(await p.until(() => /held by 0x10f7/.test(p.$('mx-name-line').textContent)), 'bankon.eth holds it'); const set = V.encodeFunctionData({ abi: V.parseAbi(['function setText(bytes,string,string)']), functionName: 'setText', args: ['0x0a' + Buffer.from('mastermind').toString('hex') + '056d696e6478' + '0365746800', 'url', 'https://mindx.pythai.net'] }); const resv = await V.createPublicClient({ transport: V.http(FORK) }).readContract({ address: M.registry, abi: V.parseAbi(['function getResolver(string) view returns (address)']), functionName: 'getResolver', args: ['mastermind'] });
  ok(await rpc('eth_call', [{ from: BANKON, to: resv, data: set }, 'latest']).then(() => true, () => false) && !(await rpc('eth_call', [{ from: M.holder, to: resv, data: set }, 'latest']).then(() => true, () => false)), 'its new owner can write its records, mindx.eth cannot');
  for (let i = 0; i < 1; i++) { const late = wallet.request; await p.type('mx-label', 'reverts-now'); await p.until(() => !p.$('mx-go').disabled); wallet.request = async (q) => { if (q.method === 'eth_sendTransaction') { const t = { ...q.params[0], gas: '0x249f0' }; W.sent++; return rpc('eth_sendTransaction', [t]); } return late(q); }; p.$('mx-go').click(); ok(await p.until(() => /reverted/.test(p.$('mx-msg').textContent)), 'a transaction that fails on chain says so'); wallet.request = late; }
  ok(rows()[0] && /^paid to|FAILED/.test(rows()[0].note) && /FAILED/.test(rows()[0].note) && rows()[0].amount > 0 && rows()[0].amount < 0.001, 'and is booked as failed, with its gas only'); ok(p.$('nl-rows').rows.length === 1, 'the list on the page shows it');
  console.log('\n## mindx.eth issues the confirmed request');
  W.account = M.holder; p = await page('', signed(M.holder, [{ id: 'mindx-owner' }])); const issueBtn = () => [...p.$('mx-req-rows').querySelectorAll('button')].find((b) => b.textContent === 'Issue');
  ok(await p.until(() => issueBtn() && !issueBtn().disabled), 'now Issue is offered'); const n3 = W.sent; issueBtn().click();
  ok(await p.until(() => /marked issued/.test(p.$('mx-req-msg').textContent), 60000), p.$('mx-req-msg').textContent); ok(W.sent === n3 + 2, 'two transactions from mindx.eth');
  ok(await p.until(() => /client-req.mindx.eth0x10f7…D169issued 0x/.test(req())), 'the request shows issued, with its transaction: ' + req());
  ok(V.getAddress(await V.createPublicClient({ transport: V.http(FORK) }).readContract({ address: M.registry, abi: V.parseAbi(['function findOwner(string) view returns (address)']), functionName: 'findOwner', args: ['client-req'] })) === BANKON, 'the registry shows bankon.eth as the owner');
  console.log('\n## asking prices, offers and exclusive names');
  const R = V.createPublicClient({ transport: V.http(FORK) }), AN2 = V.parseAbi(['function terms(string) view returns (uint256,address,bool,uint256,bool)', 'function guarded() view returns (bool)']), owner = (l) => R.readContract({ address: M.registry, abi: V.parseAbi(['function findOwner(string) view returns (address)']), functionName: 'findOwner', args: [l] });
  ok(await R.readContract({ address: M.registrar, abi: AN2, functionName: 'guarded' }), 'the holder ran the optional steps: the registry is guarded');
  W.account = BUYER; p = await page('', signed(BUYER)); ok(/Exclusive names are on sale/.test(p.$('mx-guard-line').textContent) && /given up detaching/.test(p.$('mx-guard-line').textContent), 'the tab says what exclusive covers today: ' + p.$('mx-guard-line').textContent);
  await p.type('mx-label', 'solo77'); await p.until(() => !p.$('mx-go').disabled); ok(!p.$('mx-excl-row').hidden, 'a free name offers the exclusive option');
  p.$('mx-excl').checked = true; p.$('mx-excl').dispatchEvent(new p.w.Event('change')); ok(/exclusive/.test(p.$('mx-price').textContent), 'the price shown includes the fee: ' + p.$('mx-price').textContent);
  p.$('mx-go').click(); ok(await p.until(() => /is yours/.test(p.$('mx-msg').textContent), 60000), p.$('mx-msg').textContent); ok((await R.readContract({ address: M.registrar, abi: AN2, functionName: 'terms', args: ['solo77'] }))[2], 'solo77 is exclusive on chain');
  p.$('mx-excl').checked = false; await p.type('mx-label', 'deal77'); await p.until(() => !p.$('mx-offer-row').hidden); await p.type('mx-offer-amt', 'x'); p.$('mx-offer').click(); ok(await p.until(() => /above 0/.test(p.$('mx-offer-line').textContent)), 'a bad amount is refused before the wallet');
  const s0 = W.sent; await p.type('mx-offer-amt', '0.004'); p.$('mx-offer').click(); ok(await p.until(() => /Your offer: 0.004 ETH/.test(p.$('mx-offer-line').textContent), 60000) && W.sent === s0 + 1, 'the offer stands: ' + p.$('mx-offer-line').textContent);
  ok(!p.$('mx-withdraw').hidden, 'and can be taken back'); p.$('mx-withdraw').click(); ok(await p.until(() => /back in your wallet/.test(p.$('mx-offer-line').textContent), 60000), 'taken back');
  await p.until(() => p.$('mx-withdraw').hidden); await p.type('mx-offer-amt', '0.005'); p.$('mx-excl').checked = true; p.$('mx-offer').click(); ok(await p.until(() => /Your offer: 0.005 ETH, exclusive/.test(p.$('mx-offer-line').textContent), 60000), 'offered again, as exclusive');
  W.account = M.holder; p = await page('', signed(M.holder, [{ id: 'mindx-owner' }])); const acc = () => [...p.$('mx-offers').querySelectorAll('button')].find((b) => /^Accept/.test(b.textContent));
  ok(await p.until(() => acc() && !acc().disabled), 'the holder sees the offer: ' + p.$('mx-offers').textContent); acc().click();
  ok(await p.until(() => /went to/.test(p.$('mx-offers-msg').textContent), 60000), p.$('mx-offers-msg').textContent); ok((await owner('deal77')) === BUYER && (await R.readContract({ address: M.registrar, abi: AN2, functionName: 'terms', args: ['deal77'] }))[2], 'deal77 is the buyer\'s, and exclusive');
  ok(await p.until(() => /No offer is waiting/.test(p.$('mx-offers-msg').textContent)), 'and the list is empty again');
  console.log('\n## the agent on Ethereum: not there yet, and no fallback');
  W.account = BANKON; p = await page('?name=client-req', signed(BANKON)); ok(await p.until(() => /not on Ethereum yet/.test(p.$('mx-t1').textContent) && /bankon.eth deploys them/.test(p.$('mx-m1').textContent)), 'the steps say the suite is not on Ethereum yet: ' + p.$('mx-m1').textContent);
  await p.type('mx-inft', '4'); ok(p.$('mx-t1').textContent !== 'done' && /not on Ethereum yet/.test(p.$('mx-t1').textContent), 'a testnet id is not read from anywhere else');
  CFG = { ...C, agent: HEDERA };
  console.log('\n## the agent, read from Hedera testnet');
  W.account = BANKON; const st = { address: BANKON, evm: BANKON, token: 't', rung: {}, recognized: [{ id: 'bankon-owner', rung: 'overlord' }] };
  p = await page('', st); await p.type('mx-label', 'agent777'); await p.until(() => !p.$('mx-go').disabled); p.$('mx-go').click(); await p.until(() => /is yours/.test(p.$('mx-msg').textContent));
  ok(await p.until(() => p.$('mx-you').textContent === 'OVERLORD · VIP'), 'signed in as bankon.eth, holding a name: ' + p.$('mx-you').textContent);
  await p.type('mx-inft', '4'); ok(await p.until(() => p.$('mx-t1').textContent === 'done' && p.$('mx-t3').textContent === 'done'), 'iNFT #4 and its dNFT are found on chain: ' + p.$('mx-m3').textContent);
  await p.type('mx-thot1', String(THOT1)); ok(await p.until(() => p.$('mx-t2').textContent === 'done'), 'the live THOT counts: ' + p.$('mx-m2').textContent); root1 = p.$('mx-parent').textContent; ok(/^0x[0-9a-f]{64}$/.test(root1), 'its root is offered as the parent');
  await p.type('mx-thot2', String(THOT1)); ok(await p.until(() => p.$('mx-t4').textContent === 'not linked'), 'a THOT with another parent is not accepted as the second');
  ok(/^3 |^2 /.test(p.$('mx-save-msg').textContent), 'only what the chain confirmed is offered: ' + p.$('mx-save-msg').textContent);
  await p.type('mx-thot2', '777'); ok(await p.until(() => p.$('mx-t4').textContent === 'done'), 'a THOT whose parent is the first one closes the chain'); ok(await p.until(() => /^3 records/.test(p.$('mx-save-msg').textContent)), 'three records to write');
  await p.type('mx-reg', '7'); ok(await p.until(() => p.$('mx-t5').textContent === 'done' && /link holds both ways/.test(p.$('mx-m5').textContent)), 'ERC-8004 agent #7 is the holder\'s and names the name back: ' + p.$('mx-m5').textContent);
  ok(await p.until(() => /^4 records/.test(p.$('mx-save-msg').textContent)), 'four records to write, the ENSIP-25 one included');
  const was = W.sent; p.$('mx-save').click(); ok(await p.until(() => /^Saved/.test(p.$('mx-save-msg').textContent)), p.$('mx-save-msg').textContent); ok(W.sent === was + 1, 'in one transaction');
  console.log('\n## someone else opens the same name');
  W.account = BUYER; p = await page('?name=agent777', { address: BUYER, evm: BUYER, token: 't', rung: {}, recognized: [] });
  ok(await p.until(() => [1, 2, 3, 4].every((i) => p.$('mx-t' + i).textContent === 'done')), 'all four steps are read back from the name alone'); ok(p.$('mx-inft').value === '4' && p.$('mx-thot2').value === '777', 'with the recorded ids');
  ok(p.$('mx-save').disabled && p.$('mx-you').hidden, 'a stranger cannot write, and is neither VIP, mindX nor OVERLORD');
  await p.type('mx-name', 'trader7'); await p.until(() => /trader7.mindx.eth is held/.test(p.$('mx-name-line').textContent)); await p.type('mx-inft', '4'); ok(await p.until(() => p.$('mx-t1').textContent === 'another holder') && p.$('mx-save').disabled, "another wallet's iNFT cannot be claimed under a name");
  ok(p.$('mx-you').textContent === 'VIP', "the holder of trader7 is VIP on it"); W.account = M.holder; p = await page('', { address: M.holder, evm: M.holder, token: 't', rung: {}, recognized: [] }); ok(await p.until(() => p.$('mx-you').textContent === 'mindX'), "mindx.eth's holder is shown as mindX");
} catch (e) { fail++; console.log('FAIL stopped: ' + (e.stack || e)); }
console.log(`\nmindx-page-fork: ${pass} passed, ${fail} failed (local fork; nothing was sent to a real network)`); anvil.kill(); proxy.close(); process.exit(fail ? 1 : 0);
