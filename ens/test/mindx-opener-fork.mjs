// mindx-opener-fork.mjs: the gated page that opens the mindx.eth names, run from its built private/*.php copies in jsdom
// against an anvil fork of Ethereum, with a stand-in wallet. Every step is pressed as the operator would press it.
//   node ens/test/mindx-opener-fork.mjs <jsdom folder>     needs anvil; FORK_PORT default 8579
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), O = path.join(ROOT, 'deploy/docroot/overlord');
const { JSDOM } = createRequire(import.meta.url)(path.resolve(process.argv[2])); const PORT = process.env.FORK_PORT || 8579, FORK = 'http://127.0.0.1:' + PORT;
const priv = (f) => readFileSync(path.join(O, 'private', f + '.php'), 'utf8').replace(/^.*\?>\n/, ''), M = JSON.parse(priv('mindx.json')), V = await import(path.join(O, 'src/viem.js'));
const BANKON = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169', NEWPAYEE = '0x54165AdA93FA752cfec95F3f3bAE2676D3752A99';
let pass = 0, fail = 0; const ok = (c, w) => { c ? pass++ : fail++; console.log((c ? 'ok   ' : 'FAIL ') + w); }; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method, params = []) => { const j = await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
const anvil = spawn('anvil', ['--fork-url', process.env.MAINNET_RPC || 'https://ethereum-rpc.publicnode.com', '--port', String(PORT), '--silent'], { stdio: 'ignore' }), tmp = mkdtempSync(path.join(os.tmpdir(), 'mn-'));
const W = { account: BANKON, chain: 8453, sent: 0, decline: false, on: {} };
const wallet = { on(e, f) { W.on[e] = f; }, async request({ method, params = [] }) {
  if (method === 'wallet_requestPermissions') return []; if (/eth_(request)?[aA]ccounts/.test(method)) return [W.account]; if (method === 'eth_chainId') return '0x' + W.chain.toString(16);
  if (method === 'wallet_switchEthereumChain') { W.chain = Number(params[0].chainId); return null; }
  if (method === 'eth_sendTransaction') { if (W.decline) throw Object.assign(new Error('no'), { code: 4001 }); W.sent++; return rpc(method, params); } throw new Error('unexpected ' + method); } };
try {
  for (let i = 0; i < 80; i++) { try { await rpc('eth_chainId'); break; } catch { await sleep(300); } }
  for (const a of [M.holder, BANKON]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
  const w = new JSDOM('<!doctype html><body>' + priv('mindx.html') + '</body>', { url: 'https://agenticplace.pythai.net/overlord/?tool=mindx' }).window; w.ethereum = wallet; w.localStorage.setItem('overlordMindx', JSON.stringify({ rpc: FORK }));
  w.overlordGet = async (f) => new Response(priv(f)); Object.assign(globalThis, { window: w, document: w.document, localStorage: w.localStorage });
  const js = priv('mindx.js'), at = /from 'https:\/\/agenticplace\.pythai\.net\/overlord\/viem-[\w.-]+\.js'/; ok(at.test(js) && !/esm\.sh/.test(js), "the gated script loads our own viem and no other site's code");
  Object.assign(globalThis, { CustomEvent: w.CustomEvent });
  writeFileSync(path.join(tmp, 'm.mjs'), js.replace(at, `from '${pathToFileURL(path.join(O, 'src/viem.js'))}'`).replace(/https:\/\/agenticplace\.pythai\.net\/marketspace\/(names-ledger|pai-oracle)\.js/g, (_, f) => String(pathToFileURL(path.join(ROOT, 'www', f + '.js'))))); await import(path.join(tmp, 'm.mjs'));
  const $ = (id) => w.document.getElementById(id), until = async (f, ms = 60000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (f()) return true; return false; };
  ok(await until(() => $('mn-state').textContent === '0 of 9 done'), 'nothing is done yet'); ok($('mn-go').disabled, 'no step can be signed before a wallet is connected');
  $('mn-connect').click(); ok(await until(() => $('mn-wallet-state').textContent === 'not the holder') && $('mn-go').disabled, 'bankon.eth cannot sign them: it does not hold mindx.eth');
  W.account = M.holder; W.on.accountsChanged([M.holder]); ok(await until(() => $('mn-wallet-state').textContent === 'the holder' && !$('mn-go').disabled), 'the holder can');
  W.decline = true; $('mn-go').click(); ok(await until(() => /declined/.test($('mn-msg').textContent)) && !W.sent, 'declined: nothing sent'); ok(W.chain === 1, 'the wallet was moved from Base to Ethereum'); W.decline = false;
  $('mn-p4').value = '0.005'; $('mn-payee').value = NEWPAYEE; $('mn-payee').dispatchEvent(new w.Event('change')); await sleep(1500);
  for (let i = 0; i < 9; i++) { await until(() => $('mn-go') && !$('mn-go').disabled); if (i === 3) { W.account = BANKON; $('mn-go').click(); ok(await until(() => /another account/.test($('mn-msg').textContent)) && W.sent === 3, 'the account changed under the page: refused, nothing sent'); W.account = M.holder; W.on.accountsChanged([M.holder]); await until(() => $('mn-go') && !$('mn-go').disabled); }
    $('mn-go').click(); ok(await until(() => $('mn-state').textContent === (i === 8 ? 'open' : i + 1 + ' of 9 done')), 'step ' + (i + 1) + ': ' + M.steps[i].what); }
  for (let i = 9; i < M.steps.length; i++) { await until(() => $('mn-go') && ($('mn-sure') || !$('mn-go').disabled));
    if (/permanent/.test(M.steps[i].what)) { ok($('mn-go').disabled && $('mn-sure'), 'step ' + (i + 1) + ' is permanent: the button waits for the tick'); $('mn-sure').click(); $('mn-sure').dispatchEvent(new w.Event('change')); ok(!$('mn-go').disabled, 'ticked, it can be signed'); }
    $('mn-go').click(); ok(await until(() => $('mn-state').textContent === 'open · ' + (i - 8) + ' of ' + (M.steps.length - 9) + ' optional'), 'optional step ' + (i + 1) + ': ' + M.steps[i].what); }
  { const an = V.parseAbi(['function guarded() view returns (bool)', 'function exclusiveFee() view returns (uint256)']), pc = V.createPublicClient({ transport: V.http(FORK) }), g = (f) => pc.readContract({ address: M.registrar, abi: an, functionName: f });
    ok(await g('guarded'), 'the registry is guarded: exclusive names can be sold'); ok(V.formatEther(await g('exclusiveFee')) === M.exclusiveFeeEth, 'at the fee from the page'); }
  ok(W.sent === M.steps.length, 'all ' + M.steps.length + ' transactions'); const abi = V.parseAbi(['function prices(uint256) view returns (uint256)', 'function payee() view returns (address)', 'function open() view returns (bool)']), pub = V.createPublicClient({ transport: V.http(FORK) }), get = (functionName, args) => pub.readContract({ address: M.registrar, abi, functionName, args });
  ok(V.formatEther(await get('prices', [4n])) === '0.005' && (await get('payee')) === NEWPAYEE, 'the edited price and payee are what the chain has'); ok(await get('open'), 'minting is open');
  const led = JSON.parse(w.localStorage.getItem('apNamesLedger.v1') || '[]'); ok(led.length === M.steps.length && led.every((r) => r.kind === 'setup' && /block \d+, gas used \d+/.test(r.note) && r.amount > 0), 'all of them are in the names ledger, with block and gas');
  ok(!$('mn-close').hidden, 'and can be closed'); $('mn-close').click(); ok(await until(() => $('mn-state').textContent === '8 of 9 done') && !(await get('open')), 'closed again from the page');
} catch (e) { fail++; console.log('FAIL stopped: ' + (e.stack || e)); }
console.log(`\nmindx-opener-fork: ${pass} passed, ${fail} failed (local fork; nothing was sent to a real network)`); anvil.kill(); rmSync(tmp, { recursive: true, force: true }); process.exit(fail ? 1 : 0);
