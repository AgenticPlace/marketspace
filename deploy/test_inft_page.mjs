#!/usr/bin/env node
/* test_inft_page.mjs: drive the OVERLORD's iNFT deployer page (deploy/docroot/overlord/src/inft.js) against a local
 * copy of a live chain, with a stand-in wallet. New work, 2026-12-09.
 *
 *   anvil --fork-url https://mainnet.base.org --chain-id 8453 --auto-impersonate --port 8596 &
 *   node deploy/test_inft_page.mjs 8453 http://127.0.0.1:8596
 *
 * The page's own script runs unchanged, with the same local viem bundle it loads in the browser (src/viem.js);
 * the browser is a small stand-in: elements that hold text, a wallet that hands every
 * eth_sendTransaction to the copy's node (which signs for any address). It checks four things:
 *   1. a wallet that is not bankon.eth is refused the deployments;
 *   2. nothing can be armed before VERIFY passes;
 *   3. a list with one byte changed fails VERIFY and stays locked;
 *   4. bankon.eth signs every step from the page, and the page then reads the chain as finished.
 * Never point it at a real network: it only works where the node signs for any address. */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [chainId, rpc] = [Number(process.argv[2]), process.argv[3]];
if (!chainId || !rpc) { console.error('usage: test_inft_page.mjs <chainId> <local rpc>'); process.exit(2); }
const LIST = JSON.parse(readFileSync(join(HERE, 'docroot/overlord/src/inft.json'), 'utf8'));
const OUTSIDER = '0x7070707070707070707070707070707070707071';
let pass = 0, fail = 0;
const ok = (name, cond, got) => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (got !== undefined ? ': ' + got : '')); } };
const node = async (method, params) => { const r = await realFetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code }); return j.result; };
const realFetch = globalThis.fetch;
if (!(await node('anvil_nodeInfo', []).catch(() => null))) { console.error('this is not a local copy (anvil): refusing'); process.exit(2); }

/** one page, with its own stand-in browser; returns the handles the test presses */
async function page({ account, list, list_name = 'suite', knows = true }) {
  const added = [];
  const els = {};
  const make = () => {
    const e = { children: [], handlers: {}, dataset: {}, style: {}, checked: false, selectedOptions: [], setAttribute() {}, remove() {}, click() {}, scrollIntoView() {}, replaceChildren(...c) { this.children = c; }, className: '', hidden: false, disabled: false, title: '', _text: '', _value: undefined,
      append(...c) { this.children.push(...c); }, addEventListener(t, f) { this.handlers[t] = f; },
      querySelector() { return { disabled: false }; } };
    Object.defineProperty(e, 'textContent', { get() { return this._text + this.children.map((c) => c.textContent || '').join(' '); }, set(v) { this._text = v; this.children = []; } });
    Object.defineProperty(e, 'value', { get() { return this._value !== undefined ? this._value : this.children[0] ? this.children[0].value : ''; }, set(v) { this._value = v; } });
    return e;
  };
  const $ = (id) => (els[id] ||= make());
  globalThis.document = { getElementById: $, createElement: make, createTextNode: (t) => ({ textContent: t }) };
  globalThis.localStorage = { getItem: () => JSON.stringify({ rpc: { [chainId]: rpc } }) };
  globalThis.location = { search: '?chain=' + chainId + '&list=' + list_name };
  globalThis.Node = Object; // the page asks "instanceof Node" of a stand-in element
  const sent = [];
  globalThis.window = { ethereum: { on() {}, async request({ method, params }) {
    if (method === 'eth_requestAccounts') return [account];
    if (method === 'eth_chainId') return knows ? '0x' + chainId.toString(16) : '0x539';
    if (method === 'wallet_switchEthereumChain') { if (added.length) knows = true; if (!knows) throw Object.assign(new Error('Unrecognized chain'), { code: 4902 }); return null; }
    if (method === 'wallet_addEthereumChain') { added.push(params[0]); return null; }
    if (method === 'eth_sendTransaction') { await node('anvil_setBalance', [params[0].from, '0x21E19E0C9BAB2400000']); const h = await node('eth_sendTransaction', params); sent.push(h); return h; }
    throw new Error('the stand-in wallet does not know ' + method);
  } } };
  globalThis.fetch = async (url, init) => (url === 'inft.json' ? new Response(JSON.stringify(list)) : url === 'review.json' ? new Response(readFileSync(join(HERE, 'docroot/overlord/src/review.json'), 'utf8')) : realFetch(url, init));
  const dir = mkdtempSync(join(tmpdir(), 'inft-page-'));
  const src = readFileSync(join(HERE, 'docroot/overlord/src/inft.js'), 'utf8');
  const viem = pathToFileURL(join(HERE, 'docroot/overlord/src/viem.js')).href; // the same bundle the page loads
  if (!src.includes("from './viem.js'")) throw new Error('the page no longer imports ./viem.js: update this test');
  const meta = readFileSync(join(HERE, 'docroot/overlord/src/inft-meta.js'), 'utf8'); // the records module, loaded beside the page
  writeFileSync(join(dir, 'inft-meta.mjs'), meta.replace("'./viem.js'", JSON.stringify(viem)));
  const core = readFileSync(join(HERE, 'docroot/overlord/src/deploy-core.js'), 'utf8'); // the engine it shares with launch.js
  writeFileSync(join(dir, 'deploy-core.mjs'), core.replace("'./viem.js'", JSON.stringify(viem)));
  writeFileSync(join(dir, 'doc-view.mjs'), readFileSync(join(HERE, 'docroot/overlord/src/doc-view.js'), 'utf8')); // the file viewer it shares with source.js
  const file = join(dir, 'inft.mjs'); writeFileSync(file, src.replace("'./viem.js'", JSON.stringify(viem)).replace("import('./inft-meta.js')", "import('./inft-meta.mjs')").replace("import('./deploy-core.js')", "import('./deploy-core.mjs')").replace("import('./doc-view.js')", "import('./doc-view.mjs')"));
  await import(pathToFileURL(file).href + '?t=' + Date.now() + Math.random());
  for (let i = 0; i < 200 && !/^read /.test($('nd-chain-state').textContent); i++) await new Promise((r) => setTimeout(r, 100));
  if (!$('nd-go').handlers.click) throw new Error('the page did not start: ' + $('nd-msg').textContent + ' ' + $('nd-state').textContent);
  const press = (id) => $(id).handlers.click();
  return { $, press, sent, added, go: () => $('nd-go').textContent, state: () => $('nd-state').textContent, proof: () => $('nd-proof-state').textContent, msg: () => $('nd-msg').textContent, proofMsg: () => $('nd-proof-msg').textContent };
}
const snap = await node('evm_snapshot', []);

const only = process.env.ONLY; // ONLY=scien: that list alone
const suite = !only && LIST.chains.some((c) => c.chainId === chainId); // SCIEN·TIFIC also goes to chains the suite does not
if (suite) {
// 1 and 2: an outsider; and nothing before VERIFY
{
  const p = await page({ account: OUTSIDER, list: LIST });
  await p.press('nd-connect');
  ok('before VERIFY the button asks for it', /Verify the list first/.test(p.go()) && p.$('nd-go').disabled, p.go());
  await p.press('nd-go'); await p.press('nd-go');
  ok('pressing it sends nothing', p.sent.length === 0);
  await p.press('nd-verify');
  ok('VERIFY passes on the published list', p.proof() === 'verified', p.proofMsg());
  const next = LIST.chains.find((c) => c.chainId === chainId).steps.find((s, i) => !/done/.test(p.$('nd-steps').children[i]?.textContent || ''));
  if (next && next.signer === 'owner') ok('a wallet that is not bankon.eth is refused the deployment', /signed by bankon\.eth only/.test(p.go()) && p.$('nd-go').disabled, p.go());
  await p.press('nd-go'); await p.press('nd-go');
  ok('pressing anyway sends nothing bankon.eth must sign (the page refuses, not only the button)', p.sent.length === 0 || next.signer === 'anyone', p.msg());
}
await node('evm_revert', [snap]); const snap2 = await node('evm_snapshot', []);

// 3: one byte of one deployment changed
{
  const bad = JSON.parse(JSON.stringify(LIST)); const s = bad.chains.find((c) => c.chainId === chainId).steps.find((x) => x.id === 'deploy-Agency');
  const at = 10 + 192 + 4000; s.data = s.data.slice(0, at) + (s.data[at] === '0' ? '1' : '0') + s.data.slice(at + 1); // inside the creation code
  const p = await page({ account: LIST.deployer, list: bad });
  await p.press('nd-connect'); await p.press('nd-verify');
  ok('a list with one byte of code changed fails VERIFY', p.proof() === 'failed' && /deploy-Agency/.test(p.proofMsg()), p.proofMsg());
  await p.press('nd-go'); await p.press('nd-go');
  ok('and nothing can be signed from it', p.sent.length === 0 && /Verify the list first/.test(p.go()), p.go());
  const pad = JSON.parse(JSON.stringify(LIST)); const t = pad.chains.find((c) => c.chainId === chainId).steps.find((x) => x.id === 'deploy-THOT_v3');
  t.data = t.data + '00'.repeat(32); // bytes after the deployment: the same contract, a different call
  const q = await page({ account: LIST.deployer, list: pad });
  await q.press('nd-connect'); await q.press('nd-verify');
  ok('a call with bytes added after the deployment fails VERIFY', q.proof() === 'failed' && /deploy-THOT_v3/.test(q.proofMsg()), q.proofMsg());
}
await node('evm_revert', [snap2]);

}

// 3b: SCIEN·TIFIC goes through the CREATE2 proxy: its own proof, its own faults
const scien = LIST.scien && LIST.scien.chains.some((c) => c.chainId === chainId);
if (scien) {
  const s0 = await node('evm_snapshot', []);
  const p = await page({ account: OUTSIDER, list: LIST, list_name: 'scien' });
  await p.press('nd-connect'); await p.press('nd-go'); await p.press('nd-go');
  ok('scien: nothing can be sent before VERIFY', p.sent.length === 0 && /Verify the list first/.test(p.go()), p.go());
  await p.press('nd-verify'); await p.press('nd-go'); await p.press('nd-go');
  ok('scien: VERIFY passes, and a wallet that is not bankon.eth is refused', p.proof() === 'verified' && p.sent.length === 0 && /signed by bankon\.eth only/.test(p.go()), p.proofMsg() + p.go());
  const step = (l) => l.scien.chains.find((c) => c.chainId === chainId).steps[0], faults = {
    'one byte of code changed': (t) => { t.data = t.data.slice(0, 4000) + (t.data[4000] === '0' ? '1' : '0') + t.data.slice(4001); },
    'bytes added after the deployment': (t) => { t.data += '00'; },
    'another salt': (t) => { t.data = '0x' + '11'.repeat(32) + t.data.slice(66); },
    'another receiver': (t) => { t.to = LIST.factory; },
    'value attached': (t) => { t.value = '0x1'; } };
  for (const [name, f] of Object.entries(faults)) { const bad = JSON.parse(JSON.stringify(LIST)); f(step(bad));
    const q = await page({ account: LIST.deployer, list: bad, list_name: 'scien' }); await q.press('nd-connect'); await q.press('nd-verify'); await q.press('nd-go'); await q.press('nd-go');
    ok('scien: ' + name + ' fails VERIFY and cannot be signed', q.proof() === 'failed' && q.sent.length === 0, q.proofMsg()); }
  const w = await page({ account: LIST.deployer, list: LIST, list_name: 'scien', knows: false });
  await w.press('nd-connect'); await w.press('nd-verify'); await w.press('nd-go');
  ok('scien: a wallet that does not know this chain is offered it, then switched; nothing is signed by that press', w.added.length === 1 && Number(w.added[0].chainId) === chainId && w.added[0].nativeCurrency.decimals === 18 && w.sent.length === 0 && !/[Ss]witch/.test(w.go()), w.go() + w.msg());
  await node('anvil_setCode', [LIST.create2, '0x00']);
  const q = await page({ account: LIST.deployer, list: LIST, list_name: 'scien' }); await q.press('nd-connect'); await q.press('nd-verify');
  ok('scien: a different CREATE2 proxy fails VERIFY', q.proof() === 'failed' && /CREATE2 proxy/.test(q.proofMsg()), q.proofMsg());
  await node('evm_revert', [s0]);
}

// 4: bankon.eth, every step
for (const list_name of [...(suite ? ['suite'] : []), ...['token', 'mind', 'scien'].filter((t) => (!only || t === only) && LIST[t] && LIST[t].chains.some((c) => c.chainId === chainId))]) {
  const p = await page({ account: LIST.deployer, list: LIST, list_name });
  const steps = (list_name === 'suite' ? LIST.chains : LIST[list_name].chains).find((c) => c.chainId === chainId).steps;
  await p.press('nd-connect'); await p.press('nd-verify');
  ok(list_name + ': VERIFY passes for bankon.eth', p.proof() === 'verified', p.proofMsg());
  let armedSeen = false;
  for (let i = 0; i < steps.length + 2 && !/^Nothing left/.test(p.go()); i++) {
    await p.press('nd-go'); if (/^Armed: step/.test(p.msg())) armedSeen = true; else { ok(list_name + ': first press arms, it does not sign', false, p.msg()); break; }
    const before = p.sent.length; await p.press('nd-go');
    if (p.sent.length !== before + 1 || !/is on /.test(p.msg())) { ok(list_name + ': a step signed from the page', false, p.msg()); break; }
  }
  ok(list_name + ': every step was armed first, then signed', armedSeen);
  ok(list_name + ': the page reads the chain as finished after ' + p.sent.length + ' signatures', /^Nothing left/.test(p.go()) && /^all \d+ signed/.test(p.state()), p.go() + ' / ' + p.state());
}
console.log(`\ninft deployer page on a copy of chain ${chainId}: ${pass} passed, ${fail} failed (nothing was sent to a real network)`);
process.exit(fail ? 1 : 0);
