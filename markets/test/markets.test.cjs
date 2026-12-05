// Offline tests for the markets page (app.js and config.json). No dependencies: node's own test runner, a fetch
// that answers from fixtures, and a document small enough to hold what the page builds.
//   node --test markets/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const CFG = JSON.parse(read('config.json'));
const REPO = path.join(DIR, '..');

// ── a document that keeps a tree of nodes and their text ───────────────────────────────────────────────────────────
class Node_ {
  constructor(tag) { this.tagName = tag; this.children = []; this.parent = null; this.attrs = {}; this.className = ''; this._text = ''; this.listeners = {}; }
  set textContent(v) { this.children = []; this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  appendChild(c) { if (c.parent) c.remove(); c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  insertBefore(c, ref) { c.parent = this; this.children.splice(this.children.indexOf(ref), 0, c); return c; }
  replaceChildren(...cs) { this.children = []; this._text = ''; cs.forEach((c) => this.appendChild(c)); }
  replaceWith(c) { const p = this.parent, i = p.children.indexOf(this); c.parent = p; p.children[i] = c; this.parent = null; }
  remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(k, f) { this.listeners[k] = f; }
  all(pred, out = []) { this.children.forEach((c) => { if (pred(c)) out.push(c); c.all(pred, out); }); return out; }
  links() { return this.all((n) => n.tagName === 'a').map((a) => a.href); }
}
function makeDocument() {
  const byId = {};
  ['cfg-state', 'contracts-body', 'namespace', 'agents', 'crossings', 'lookup-out'].forEach((id) => { byId[id] = new Node_('div'); });
  const form = new Node_('form');
  ['ens', 'agentId', 'account', 'topic'].forEach((k) => { form[k] = { value: '' }; });
  byId.lookup = form;
  return { readyState: 'loading', addEventListener() {}, getElementById: (id) => byId[id] || null,
           createElement: (t) => new Node_(t), createTextNode: (t) => { const n = new Node_('#text'); n._text = String(t); return n; }, byId };
}

// ── fixtures: what the public endpoints answer ─────────────────────────────────────────────────────────────────────
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64');
const SWAP_ID = '0.0.11711769@1796450132.012454776', SWAP_TS = '1796450140.100673104';
const MESSAGES = [
  { sequence_number: 5, consensus_timestamp: '1796450999.000000001', message: b64({ kind: 'defi.decision', action: 'hold', reason: 'HBAR above the floor' }) },
  { sequence_number: 4, consensus_timestamp: '1796450900.000000001', message: b64({ kind: 'earn', rail: 'base', amount: '10000', asset: 'eip155:84532/0x036CbD53842c5426634e7929541eC2318f3dCF7e', counterparty: '0x00000000000000000000000000000000000000Aa', tx: '0x' + '11'.repeat(32) }) },
  { sequence_number: 3, consensus_timestamp: '1796450141.552871000', message: b64({ kind: 'defi.swap', action: 'swap', reason: 'HBAR below the floor', amountIn: '303303', quoted: '658513342', minOut: '651928208', transactionId: SWAP_ID }) },
  { sequence_number: 2, consensus_timestamp: '1796300000.000000001', message: b64('hello') },
  { sequence_number: 1, consensus_timestamp: '1796291047.000000001', message: b64({ v: 1, kind: 'spend', rail: 'hedera', amount: '40837993', asset: '0.0.0', resource: 'hedera:fees', tx: '0.0.11711769@1796290998.202343812' }) },
];
const requests = [];
function fakeFetch(url, init) {
  url = String(url); requests.push(url);
  const json = (o, status = 200) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(o) });
  if (init && init.method === 'POST') {
    const body = JSON.parse(init.body), batch = Array.isArray(body);
    const out = (batch ? body : [body]).map((c) => {
      const r = (result) => ({ jsonrpc: '2.0', id: c.id, result });
      if (c.method === 'eth_blockNumber') return r('0x64');
      if (c.method === 'eth_getCode') return r(url.indexOf('0g.ai') >= 0 ? '0x' : '0x6000');
      if (c.method === 'eth_getLogs') return r([]);
      return { jsonrpc: '2.0', id: c.id, error: { code: 3, message: 'execution reverted', data: '0x77209fe8' } };
    });
    return json(batch ? out : out[0]);
  }
  if (url === 'config.json') return json(CFG);
  if (/\/topics\/[^/]+\/messages/.test(url)) return json({ messages: MESSAGES, links: { next: null } });
  if (/\/topics\//.test(url)) return json({ memo: 'books', deleted: false, submit_key: { key: 'x' } });
  if (/\/transactions\/0\.0\.11711769-1796450132-012454776$/.test(url)) return json({ transactions: [{ consensus_timestamp: '1796450140.100673105', nonce: 1 }, { consensus_timestamp: SWAP_TS, nonce: 0 }] });
  if (/\/transactions\//.test(url)) return json({}, 404);
  if (/\/accounts\//.test(url)) return json({ account: '0.0.11711769', evm_address: '0x80040c8c06b886654bcc48fff648514b7a2dc9f0', balance: { balance: 19377982618, timestamp: '1796452212.795017182' }, deleted: false });
  return json({}, 404);
}

globalThis.fetch = fakeFetch;
globalThis.Node = Node_;
globalThis.document = makeDocument();
globalThis.location = { search: '', pathname: '/marketspace/markets/', protocol: 'https:' };
globalThis.history = { replaceState() {} };
require(path.join(DIR, 'app.js'));
const M = globalThis.Markets;
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };

test('config.json: the bridge and its stack are the recorded second deployment', () => {
  const dep = JSON.parse(fs.readFileSync(path.join(REPO, 'bridge/drawbridge/deployments/testnet.json'), 'utf8'));
  const chainOf = { base: '84532', hedera: '296' };
  CFG.bridges.filter((b) => chainOf[b.chain]).forEach((b) => {
    const d = dep.chains[chainOf[b.chain]];
    assert.equal(b.address, d.contracts.Drawbridge.address, b.chain + ' Drawbridge address');
    assert.equal(b.fromBlock, d.contracts.Drawbridge.block, b.chain + ' scan starts at the deploy block');
    assert.equal(b.eid, d.eid);
    assert.equal(CFG.networks[b.chain].chainId, Number(chainOf[b.chain]));
  });
  const recorded = {};
  Object.keys(dep.chains).forEach((id) => Object.values(dep.chains[id].contracts).forEach((c) => { recorded[id + ':' + c.address.toLowerCase()] = true; }));
  recorded['296:' + dep.chains['296'].hbarPAI.evm.toLowerCase()] = true;
  const stack = ['drawbridgeHedera', 'hbarPaiAdapter', 'hbarPaiToken', 'trollHedera', 'treasuryHedera', 'drawbridgeBase', 'basePai', 'creditWell', 'trollBase', 'treasuryBase', 'swapPai'];
  stack.forEach((id) => {
    const c = CFG.contracts.find((x) => x.id === id);
    assert.ok(c, id + ' is listed');
    assert.ok(recorded[chainOf[c.chain] + ':' + c.address.toLowerCase()], id + ' is in deployments/testnet.json');
  });
  assert.equal(CFG.contracts.find((x) => x.id === 'hbarPaiToken').hederaToken, dep.chains['296'].hbarPAI.id);
});

test('config.json: every address is recorded in testnet/proof.json; nothing superseded is listed', () => {
  const proof = JSON.parse(fs.readFileSync(path.join(REPO, 'testnet/proof.json'), 'utf8'));
  const netOf = { hedera: 'hedera-testnet', base: 'base-sepolia', sepolia: 'sepolia' };
  const known = {};
  proof.contracts.forEach((c) => { known[c.network + ':' + c.address.toLowerCase()] = c.name; });
  const outside = { hbarPaiToken: 'an HTS token, recorded in deployments/testnet.json', reputationRegistry: 'the official ERC-8004 registry', universalResolver: 'the ENS proxy' };
  CFG.contracts.forEach((c) => {
    if (/^TODO/.test(c.address)) return;
    assert.match(c.address, /^0x[0-9a-fA-F]{40}$/, c.id);
    assert.ok(CFG.networks[c.chain], c.id + ' names a configured network');
    if (outside[c.id]) return;
    const name = known[netOf[c.chain] + ':' + c.address.toLowerCase()];
    assert.ok(name, c.id + ' ' + c.address + ' is in testnet/proof.json');
    assert.doesNotMatch(name, /superseded/, c.id + ' is not a superseded contract');
  });
  const a = CFG.agents[0];
  assert.ok(proof.accounts.some((x) => x.id === a.hederaAccount && x.expect.evm === a.evm.toLowerCase()));
  assert.ok(proof.topics.some((x) => x.id === a.ledgerTopic));
  assert.ok(known['hedera-testnet:' + a.tba.toLowerCase()], 'the token-bound account is in the proof');
});

test('config.json and the page carry none of the retired names', () => {
  ['config.json', 'index.html', 'app.js', 'README.md'].forEach((f) => {
    assert.doesNotMatch(read(f), /PAIm|HPAI|hPAI|PAIZap|DrawbridgeV2|RoyalT/, f);
  });
});

test('index.html: every local link is relative, so the page works under any folder', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.includes('app.js') && refs.includes('style.css') && refs.includes('../'));
  refs.forEach((r) => {
    assert.ok(!r.startsWith('/'), r + ' is not root-absolute');
    if (/^https?:/.test(r)) assert.doesNotMatch(r, /agenticplace\.pythai\.net/, r + ' does not pin where the page is served');
  });
  assert.match(read('app.js'), /fetch\('config\.json'/);
});

test('ledger: a defi.swap line is a ledger line, shown with what was swapped, and never totalled', () => {
  const lines = MESSAGES.map((m) => M.ledgerLine(m));
  assert.deepEqual(lines.map((l) => l.bad || l.kind), ['decision', 'earn', 'defi', 'not JSON', 'spend']);
  const swap = lines[2];
  assert.equal(swap.action, 'swap');
  assert.equal(swap.tx, SWAP_ID);
  assert.equal(M.amountOf(swap), '0.303303 hbarPAI for at least 6.51928208 ℏ');
  assert.equal(M.amountOf(lines[0]), '—');
  assert.equal(lines[0].note, 'HBAR above the floor');
  const t = M.ledgerTotals(lines);
  assert.deepEqual([t.hbar.earned, t.hbar.spent, t.usdc.earned, t.defi, t.decisions], [0n, 40837993n, 10000n, 1, 1]);
  assert.equal(M.ledgerLine({ sequence_number: 9, consensus_timestamp: '1.0', message: b64({ kind: 'defi.swap' }) }).kind, 'defi');
  assert.equal(M.amountOf(M.ledgerLine({ sequence_number: 9, consensus_timestamp: '1.0', message: b64({ kind: 'defi.swap', amountIn: '1.5' }) })), '—');
  assert.match(M.ledgerLine({ sequence_number: 9, consensus_timestamp: '1.0', message: b64({ kind: 'mint', amount: '1' }) }).bad, /^no kind/);
});

test('a Hedera transaction id is turned into its consensus timestamp once, and an unknown id gives no link', async () => {
  const H = CFG.networks.hedera, before = requests.length;
  assert.equal(await M.consensusOf(H, '0.0.11711769-1796450132-012454776'), SWAP_TS, 'the nonce-0 transaction');
  assert.equal(await M.consensusOf(H, '0.0.11711769-1796450132-012454776'), SWAP_TS);
  assert.equal(requests.length - before, 1, 'asked once');
  assert.equal(await M.consensusOf(H, '0.0.5-1-1'), null);
});

test('the whole page renders from config.json with links each explorer resolves', async () => {
  const doc = globalThis.document;
  // The test document never fires DOMContentLoaded, so the page is started by hand with the real config.
  const cfg = JSON.parse(read('config.json'));
  M.setConfigForTest(cfg);
  M.start(cfg);
  await settle();
  const state = doc.byId['cfg-state'].textContent;
  assert.match(state, /1 agent · 23 contracts · 1 not yet deployed/);

  const rows = doc.byId['contracts-body'].children;
  assert.equal(rows.length, cfg.contracts.length);
  const text = doc.byId['contracts-body'].textContent;
  assert.match(text, /code present/);
  assert.match(text, /not yet deployed · tested in uniswap\/hook/);
  const cl = doc.byId['contracts-body'].links();
  assert.ok(cl.includes('https://hashscan.io/testnet/contract/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa'));
  assert.ok(cl.includes('https://hashscan.io/testnet/token/0.0.11740529'));
  assert.ok(cl.includes('https://base-sepolia.blockscout.com/address/0x88695F29e3A56F38411C27b1a9b03eC9C6854797'), 'a Base contract links to the Base explorer');
  assert.ok(cl.includes('https://sepolia.etherscan.io/address/0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe'));

  const ag = doc.byId.agents, al = ag.links(), at = ag.textContent;
  assert.match(at, /not registered \(no resolver found\)/, 'the fixture reverts with ResolverNotFound');
  assert.match(at, /5 messages/);
  assert.match(at, /defi · swap/);
  assert.match(at, /decision · hold/);
  assert.match(at, /1 message is not a ledger line/);
  assert.ok(al.includes('https://hashscan.io/testnet/transaction/' + SWAP_TS), 'the swap links by consensus timestamp');
  assert.ok(al.includes('https://hashscan.io/testnet/transaction/1796450141.552871000'), 'each HCS message links by its own consensus timestamp');
  assert.ok(al.includes('https://base-sepolia.blockscout.com/tx/0x' + '11'.repeat(32)));
  assert.ok(al.includes('https://base-sepolia.blockscout.com/address/0x00000000000000000000000000000000000000Aa'), 'a Base counterparty links to the Base explorer');
  assert.ok(!al.some((h) => /hashscan\.io\/testnet\/transaction\/0\.0\./.test(h)), 'no HashScan link is built from a transaction id');
  assert.ok(!al.some((h) => /undefined|null/.test(h)), 'no broken link');

  const cr = doc.byId.crossings, ct = cr.textContent;
  assert.equal(cr.children.length, cfg.bridges.length);
  assert.match(ct, /Drawbridge · Base Sepolia \(eid 40245\)/);
  assert.match(ct, /no crossings from this chain in the scanned blocks/);
  assert.match(ct, /0G Galileo[^]*not deployed yet: no code at this address/);
  assert.ok(cr.links().includes('https://hashscan.io/testnet/contract/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa'));
  assert.ok(!doc.byId.agents.textContent.includes('undefined'));
});

test('a config that names an unknown network is reported, not thrown', async () => {
  const doc = globalThis.document;
  const cfg = JSON.parse(read('config.json'));
  cfg.contracts = [{ id: 'x', chain: 'nowhere', name: 'X', address: '0x' + '22'.repeat(20) }];
  cfg.bridges = [{ chain: 'nowhere', name: 'Drawbridge', eid: 1, address: '0x' + '22'.repeat(20) }];
  cfg.agents = [];
  M.setConfigForTest(cfg);
  M.start(cfg);
  await settle();
  assert.match(doc.byId['contracts-body'].textContent, /no network "nowhere" in config\.json/);
  assert.match(doc.byId.crossings.textContent, /no network "nowhere" in config\.json/);
});
