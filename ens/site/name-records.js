/* name-records.js: agenticrecords. The owner of yourname.bankon.eth writes its records to the name's own resolver, on
 * Sepolia, and can send the name to someone else or put it up for sale through NameMarket (name-mint.json "market").
 * The records are the ones the ENS page reads: description, url, avatar, agent-endpoint[web|mcp|a2a] (ENSIP-26) and the
 * tie to an ERC-8004 entry (ENSIP-25). One wallet step: multicall(setText…) on the resolver, dry-run first.
 * Addresses: www/name-mint.json (the registrar) and its REGISTRY(); the resolver comes from getResolver(label).
 * Library: viem 2.58.8 on esm.sh, as ens.js. Test override: localStorage.nameRecords = {"rpc": "..."}. */
import { createPublicClient, http, encodeFunctionData, parseAbi, toHex, parseEther, formatEther, isAddress, getAddress } from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize, packetToBytes } from 'https://esm.sh/viem@2.58.8/ens';

const PARENT = 'bankon.eth', CHAIN = 11155111;
// The ERC-8004 IdentityRegistry on Hedera testnet (chain 296) as an ERC-7930 address: the same constant ens.js reads.
const REGISTRY_7930 = '0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e';
const regKey = (id) => `agent-registration[${REGISTRY_7930}][${id}]`;
const FIELDS = [
  ['description', 'nr-description'], ['url', 'nr-url'], ['avatar', 'nr-avatar'],
  ['agent-endpoint[web]', 'nr-web'], ['agent-endpoint[mcp]', 'nr-mcp'], ['agent-endpoint[a2a]', 'nr-a2a'],
];
const ABI = parseAbi([
  'function REGISTRY() view returns (address)',
  'function getResolver(string label) view returns (address)',
  'function setText(bytes name, string key, string value)',
  'function multicall(bytes[] data) returns (bytes[])',
  'function findOwner(string label) view returns (address)',
  'function isApprovedForAll(address owner, address operator) view returns (bool)',
  'function setApprovalForAll(address operator, bool approved)',
  'function quote(string label) view returns (address owner, address seller, uint256 price, bool canBuy)',
  'function send(string label, address to) returns (address)',
  'function list(string label, uint256 price)',
  'function unlist(string label)',
  'function buy(string label, address to) payable returns (address)',
]);
const $ = (id) => document.getElementById(id);
const S = { label: '', resolver: null, was: {}, account: null, registry: null, seq: 0 };
let pub, cfg;

const say = (text, bad) => { const m = $('nr-msg'); m.textContent = text; m.className = bad ? 'bad' : 'muted'; };
const state = (text, cls) => { const s = $('nr-state'); s.textContent = text; s.className = 'tag ' + (cls || ''); };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const wallet = (method, params) => window.ethereum.request({ method, params });

function labelOf(raw) {
  let v = raw.trim().toLowerCase();
  if (v.endsWith('.' + PARENT)) v = v.slice(0, -PARENT.length - 1);
  if (!v || v.includes('.')) return null;
  try { return normalize(v) === v ? v : null; } catch { return null; }
}

async function read(afterSave) {
  const mine = ++S.seq, label = labelOf($('nr-name').value);
  S.resolver = null; S.was = {}; $('nr-form').hidden = true; if ($('nx')) $('nx').hidden = true; if (afterSave !== true) $('nr-out').textContent = '';
  if (!label) { state('type a name', ''); say($('nr-name').value.trim() ? 'Type one name under ' + PARENT + ', such as trader7.' : ''); return; }
  S.label = label; state('reading…', ''); say('');
  try {
    S.registry ??= await pub.readContract({ address: cfg.address, abi: ABI, functionName: 'REGISTRY' });
    const resolver = await pub.readContract({ address: S.registry, abi: ABI, functionName: 'getResolver', args: [label] });
    if (mine !== S.seq) return;
    if (/^0x0{40}$/.test(resolver)) { state('not minted', 'warn'); say(`${label}.${PARENT} is not minted yet. Mint it on the names page first.`); return; }
    const name = `${label}.${PARENT}`;
    const vals = await Promise.all(FIELDS.map(([key]) => pub.getEnsText({ name, key }).catch(() => null)));
    if (mine !== S.seq) return;
    FIELDS.forEach(([key, id], i) => { S.was[key] = vals[i] || ''; $(id).value = vals[i] || ''; });
    S.resolver = resolver; $('nr-form').hidden = false; $('nr-agent').value = '';
    state('minted', 'ok'); say('');
    draw(); market();
  } catch (e) { if (mine === S.seq) { state('could not read', 'warn'); say('Sepolia did not answer: ' + (e.shortMessage || e.message), true); } }
}

// What would change: only fields that differ from the chain are sent.
function changes() {
  const out = [];
  for (const [key, id] of FIELDS) { const v = $(id).value.trim(); if (v !== S.was[key]) out.push([key, v]); }
  const id = $('nr-agent').value.trim();
  if (/^[0-9]{1,20}$/.test(id)) out.push([regKey(id), '1']);
  return out;
}
function problem() {
  for (const [key, id] of FIELDS.slice(1)) { const v = $(id).value.trim(); if (v && !/^(https:\/\/|ipfs:\/\/|eip155:)/.test(v)) return `${key} should start with https:// (an avatar can also be ipfs:// or eip155:).`; }
  const id = $('nr-agent').value.trim(); if (id && !/^[0-9]{1,20}$/.test(id)) return 'The agent id is a whole number, such as 222.';
  return '';
}
function draw() {
  const n = changes().length, bad = problem(), b = $('nr-save');
  b.disabled = !S.resolver || !n || !!bad || !window.ethereum;
  b.textContent = !window.ethereum ? 'No wallet in this browser' : !S.account ? 'Connect wallet to save' : n ? `Save ${n} record${n === 1 ? '' : 's'} (1 wallet step)` : 'Nothing changed';
  if (!S.account && window.ethereum) b.disabled = !S.resolver || !!bad;
  if (bad) say(bad, true);
}

async function save() {
  try {
    if (!S.account) { [S.account] = await wallet('eth_requestAccounts'); draw(); if (!changes().length) return; }
    const list = changes(), bad = problem(); if (bad || !list.length) return draw();
    if (Number(await wallet('eth_chainId')) !== CHAIN) await wallet('wallet_switchEthereumChain', [{ chainId: toHex(CHAIN) }]);
    const dns = toHex(packetToBytes(`${S.label}.${PARENT}`));
    const calls = list.map(([key, value]) => encodeFunctionData({ abi: ABI, functionName: 'setText', args: [dns, key, value] }));
    const data = encodeFunctionData({ abi: ABI, functionName: 'multicall', args: [calls] });
    say('Checking with a dry run…');
    try { await pub.call({ account: S.account, to: S.resolver, data }); }
    catch (e) { say(`Not sent. The dry run failed: ${short(S.account)} cannot write to this name's resolver. Connect the wallet that owns ${S.label}.${PARENT}.`, true); return; }
    say('Confirm in your wallet.');
    const hash = await wallet('eth_sendTransaction', [{ from: S.account, to: S.resolver, data }]);
    say('Sent. Waiting for Sepolia…');
    const r = await pub.waitForTransactionReceipt({ hash, timeout: 120000 });
    if (r.status !== 'success') { say('The transaction was mined but failed. Nothing changed.', true); return; }
    const out = $('nr-out'); out.textContent = `${list.length} record${list.length === 1 ? '' : 's'} saved. `;
    const a = (text, href) => { const x = document.createElement('a'); x.textContent = text; x.href = href; x.rel = 'noopener'; out.append(x, ' · '); };
    a('Transaction', `${cfg.explorer}/tx/${hash}`); a('Read the name back', `ens.html?name=${S.label}.${PARENT}`); out.lastChild.remove();
    await read(true);
  } catch (e) { say(e.code === 4001 ? 'You closed the wallet. Nothing was sent.' : 'Not sent: ' + (e.shortMessage || e.message), true); }
}

// ---- send, sell, buy: NameMarket. Every step is dry-run from the connected address before the wallet opens.
const M = { owner: null, seller: null, price: 0n, canBuy: false, to: null, seq: 0 };
const xsay = (text, bad) => { const m = $('nx-msg'); m.textContent = text; m.className = bad ? 'bad' : 'muted'; };
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const WHY = { '0x30cd7471': 'only the holder of the name can do that', '0xc19f17a9': 'the market contract is not approved', '0x665c1c57': 'the name is not for sale', '0xe290486f': 'that receiver cannot be used', '0xc149905d': 'the price cannot be zero', '0x788a686f': 'the payment must equal the price' };
const why = (e) => { const d = String(e?.data || e?.cause?.data || e?.cause?.cause?.data || '').slice(0, 10); return WHY[d] || (e.shortMessage || e.message || String(e)).split('\n')[0]; };

async function market() {
  if (!$('nx') || !cfg.market || !S.resolver) return;
  const mine = ++M.seq, label = S.label;
  try {
    const [owner, seller, price, canBuy] = await pub.readContract({ address: cfg.market, abi: ABI, functionName: 'quote', args: [label] });
    if (mine !== M.seq || label !== S.label) return;
    Object.assign(M, { owner, seller, price, canBuy });
    const listed = !/^0x0{40}$/.test(seller), own = same(S.account, owner);
    $('nx').hidden = false; $('nx-owner').textContent = own ? 'you, ' + short(owner) : owner;
    $('nx-sale').textContent = listed ? formatEther(price) + ' ETH' + (canBuy ? '' : ' (the seller withdrew the approval, so it cannot be bought now)') : 'no';
    $('nx-mine').style.display = S.account && !own ? 'none' : 'grid';
    $('nx-buy').hidden = !listed || !canBuy || own; $('nx-buy').textContent = `Buy ${label}.${PARENT} for ${formatEther(price)} ETH`;
    $('nx-list').textContent = listed ? 'Change price' : 'List'; $('nx-unlist').hidden = !listed;
    if (!S.account) xsay('Connect the wallet that holds this name to send or sell it.');
  } catch (e) { if (mine === M.seq) { $('nx').hidden = false; xsay('The market contract could not be read: ' + why(e), true); } }
}

// One wallet step: dry run, send, wait. Returns the hash, or null when the user closed the wallet.
async function step(what, tx) {
  if (Number(await wallet('eth_chainId')) !== CHAIN) await wallet('wallet_switchEthereumChain', [{ chainId: toHex(CHAIN) }]);
  xsay(what + ': checking with a dry run…');
  await pub.call({ account: S.account, to: tx.to, data: tx.data, value: tx.value });
  xsay(what + ': confirm in your wallet.');
  const hash = await wallet('eth_sendTransaction', [{ from: S.account, to: tx.to, data: tx.data, ...(tx.value ? { value: toHex(tx.value) } : {}) }]);
  xsay(what + ': sent. Waiting for Sepolia…');
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120000 });
  if (r.status !== 'success') throw new Error('the transaction was mined but failed; nothing changed');
  return hash;
}
const enc = (functionName, args) => encodeFunctionData({ abi: ABI, functionName, args });
async function connect() { if (!S.account) { [S.account] = await wallet('eth_requestAccounts'); draw(); await market(); } return S.account; }
async function approved() {
  if (await pub.readContract({ address: S.registry, abi: ABI, functionName: 'isApprovedForAll', args: [S.account, cfg.market] })) return;
  await step('Step 1 of 2, approve the market contract for your names under ' + PARENT, { to: S.registry, data: enc('setApprovalForAll', [cfg.market, true]) });
}
async function receiver() {
  const raw = $('nx-to').value.trim(), v = $('nx-to-v'); M.to = null; v.textContent = '';
  if (!raw) return null;
  if (isAddress(raw)) M.to = getAddress(raw);
  else if (raw.includes('.')) { v.textContent = 'Looking up ' + raw + ' on Sepolia…'; try { M.to = await pub.getEnsAddress({ name: normalize(raw) }); } catch { M.to = null; } }
  v.className = 'tool-msg ' + (M.to ? 'muted' : 'bad');
  v.textContent = M.to ? (isAddress(raw) ? '' : raw + ' is ' + M.to + ' on Sepolia. The name goes to that address.') : 'That is not an address, and not a name with an address on Sepolia.';
  return M.to;
}
async function act(kind) {
  if (!window.ethereum) return xsay('No wallet in this browser.', true);
  const label = S.label, name = `${label}.${PARENT}`, out = $('nx-out'); out.textContent = '';
  try {
    await connect();
    let hash, done;
    if (kind === 'buy') {
      hash = await step('Buying ' + name, { to: cfg.market, data: enc('buy', [label, S.account]), value: M.price }); done = `You hold ${name}. It has a fresh resolver with your address in it.`;
    } else {
      if (!same(S.account, M.owner)) return xsay(`${short(S.account)} does not hold ${name}. Connect the wallet that does.`, true);
      if (kind === 'send') {
        const to = await receiver(); if (!to) return xsay('Type who receives it: an address, or a name that resolves on Sepolia.', true);
        if (same(to, S.account)) return xsay('That is your own address.', true);
        await approved(); hash = await step(`Sending ${name} to ${short(to)}`, { to: cfg.market, data: enc('send', [label, to]) }); done = `${name} now belongs to ${to}.`;
      } else if (kind === 'list') {
        let price; try { price = parseEther($('nx-price').value.trim()); } catch { price = 0n; }
        if (price <= 0n) return xsay('Type a price in ETH, such as 0.01.', true);
        await approved(); hash = await step(`Listing ${name} for ${formatEther(price)} ETH`, { to: cfg.market, data: enc('list', [label, price]) }); done = `${name} is for sale at ${formatEther(price)} ETH. You hold it until it sells.`;
      } else { hash = await step('Taking the listing down', { to: cfg.market, data: enc('unlist', [label]) }); done = `${name} is no longer for sale.`; }
    }
    xsay(''); out.textContent = done + ' ';
    const a = document.createElement('a'); a.textContent = 'Transaction'; a.href = `${cfg.explorer}/tx/${hash}`; a.rel = 'noopener'; out.append(a);
    await read(true);
  } catch (e) { xsay(e.code === 4001 ? 'You closed the wallet. Nothing was sent.' : 'Not sent: ' + why(e), true); }
}
function wire() {
  if (!$('nx')) return;
  $('nx-send').addEventListener('click', () => act('send')); $('nx-list').addEventListener('click', () => act('list'));
  $('nx-unlist').addEventListener('click', () => act('unlist')); $('nx-buy').addEventListener('click', () => act('buy'));
  let t; $('nx-to').addEventListener('input', () => { clearTimeout(t); t = setTimeout(receiver, 500); });
}

async function start() {
  if (!$('nr')) return;
  const all = await (await fetch('name-mint.json')).json();
  cfg = all.mints.find((m) => m.parent === PARENT);
  let over = {}; try { over = JSON.parse(localStorage.getItem('nameRecords') || '{}'); } catch {}
  if (!cfg?.address) { state('not open', 'warn'); return; }
  pub = createPublicClient({ chain: sepolia, transport: http(over.rpc || cfg.rpc, { timeout: 20000 }) });
  let t; $('nr-name').addEventListener('input', () => { clearTimeout(t); t = setTimeout(read, 450); });
  [...FIELDS.map((f) => f[1]), 'nr-agent'].forEach((id) => $(id).addEventListener('input', () => { say(''); draw(); }));
  $('nr-save').addEventListener('click', save);
  window.ethereum?.on?.('accountsChanged', (a) => { S.account = a[0] || null; draw(); market(); });
  wire();
  const q = new URLSearchParams(location.search).get('records');
  if (q) { $('nr-name').value = q; read(); } else state('type a name', '');
}
start();
