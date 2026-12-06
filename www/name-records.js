/* name-records.js: the owner of yourname.agenticplace.eth writes its agent records to the name's own resolver, on Sepolia.
 * The records are the ones the ENS page reads: description, url, avatar, agent-endpoint[web|mcp|a2a] (ENSIP-26) and the
 * tie to an ERC-8004 entry (ENSIP-25). One wallet step: multicall(setText…) on the resolver, dry-run first.
 * Addresses: www/name-mint.json (the registrar) and its REGISTRY(); the resolver comes from getResolver(label).
 * Library: viem 2.58.8 on esm.sh, as ens.js. Test override: localStorage.nameRecords = {"rpc": "..."}. */
import { createPublicClient, http, encodeFunctionData, parseAbi, toHex } from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize, packetToBytes } from 'https://esm.sh/viem@2.58.8/ens';

const PARENT = 'agenticplace.eth', CHAIN = 11155111;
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
  S.resolver = null; S.was = {}; $('nr-form').hidden = true; if (afterSave !== true) $('nr-out').textContent = '';
  if (!label) { state('type a name', ''); say($('nr-name').value.trim() ? 'Type one name under ' + PARENT + ', such as trader7.' : ''); return; }
  S.label = label; state('reading…', ''); say('');
  try {
    S.registry ??= await pub.readContract({ address: cfg.address, abi: ABI, functionName: 'REGISTRY' });
    const resolver = await pub.readContract({ address: S.registry, abi: ABI, functionName: 'getResolver', args: [label] });
    if (mine !== S.seq) return;
    if (/^0x0{40}$/.test(resolver)) { state('not minted', 'warn'); say(`${label}.${PARENT} is not minted yet. Mint it above first.`); return; }
    const name = `${label}.${PARENT}`;
    const vals = await Promise.all(FIELDS.map(([key]) => pub.getEnsText({ name, key }).catch(() => null)));
    if (mine !== S.seq) return;
    FIELDS.forEach(([key, id], i) => { S.was[key] = vals[i] || ''; $(id).value = vals[i] || ''; });
    S.resolver = resolver; $('nr-form').hidden = false; $('nr-agent').value = '';
    state('minted', 'ok'); say(`Records are written to the name's own resolver, ${short(resolver)}. Only the name's owner can write there.`);
    draw();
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
  window.ethereum?.on?.('accountsChanged', (a) => { S.account = a[0] || null; draw(); });
  const q = new URLSearchParams(location.search).get('records');
  if (q) { $('nr-name').value = q; read(); $('nr').scrollIntoView(); } else state('type a name', '');
}
start();
