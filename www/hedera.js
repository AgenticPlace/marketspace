/* hedera.js: the Hedera judges' page. Reads the mirror node (account, ledger topic, token) and Hashio JSON-RPC
 * (iNFT, evolution, attributes) from the visitor's browser. Nothing is sent. Library: viem 2.58.8 on esm.sh. */
import { createPublicClient, http, parseAbi } from 'https://esm.sh/viem@2.58.8';

const MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';
const SCAN = 'https://hashscan.io/testnet';
const ACCOUNT = '0.0.11711769', TOPIC = '0.0.11711903', TOKEN = '0.0.11740529', AGENT_ID = 222, TOKEN_ID = 1n;
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const link = (href, text) => { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const row = (tb, k, v, href) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(href ? link(href, v) : v); tr.append(td); $(tb).append(tr); };
const state = (id, text, ok) => { $(id).textContent = text; $(id).className = 'tag ' + (ok ? 'ok' : 'warn'); };
const get = (path) => fetch(MIRROR + path).then((r) => { if (!r.ok) throw new Error('mirror node answered ' + r.status); return r.json(); });
const when = (ts) => new Date(Number(String(ts).split('.')[0]) * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

async function account() {
  try {
    const a = await get('/accounts/' + ACCOUNT);
    row('hd-acct', 'Account', ACCOUNT, SCAN + '/account/' + ACCOUNT);
    row('hd-acct', 'EVM address', a.evm_address);
    row('hd-acct', 'Balance', (a.balance.balance / 1e8).toLocaleString('en', { maximumFractionDigits: 4 }) + ' HBAR');
    row('hd-acct', 'Key type', a.key && a.key._type === 'ECDSA_SECP256K1' ? 'ECDSA: the same key signs on Hedera and on EVM chains' : (a.key ? a.key._type : 'unknown'));
    row('hd-acct', 'ERC-8004 identity', 'agentId ' + AGENT_ID + ' in the registry on Hedera testnet');
    state('hd-acct-state', 'live', true);
  } catch (e) { state('hd-acct-state', e.message); }
}

function describe(o) {
  const names = { test: 'test sale (our own buyer)', earn: 'earned', spend: 'spent', fee: 'fee paid', 'defi.swap': 'swap on SaucerSwap' };
  const kind = names[o.kind] || o.kind || 'entry';
  const parts = [];
  if (o.amount !== undefined && o.asset === '0.0.0') parts.push((Number(o.amount) / 1e8) + ' HBAR');
  else if (o.amount !== undefined) parts.push(o.amount + (o.asset ? ' of ' + o.asset : ''));
  if (o.resource) parts.push('for ' + o.resource);
  if (o.counterparty) parts.push('with ' + o.counterparty);
  if (o.reason) parts.push(o.reason);
  return { kind, text: (parts.length ? parts.join(' · ') : JSON.stringify(o)).slice(0, 260) };
}
async function ledger() {
  try {
    const d = await get('/topics/' + TOPIC + '/messages?order=desc&limit=8');
    const ul = $('hd-ledger');
    for (const m of d.messages) {
      const raw = new TextDecoder().decode(Uint8Array.from(atob(m.message), (c) => c.charCodeAt(0)));
      const li = el('li');
      let o = null; try { o = JSON.parse(raw); } catch (e) { /* shown as text */ }
      const s = o ? describe(o) : { kind: 'entry', text: raw };
      li.append(el('b', '#' + m.sequence_number + ' ' + s.kind), document.createTextNode(s.text + ' '), el('span', when(m.consensus_timestamp)));
      li.lastChild.className = 'muted';
      ul.append(li);
    }
    if (!d.messages.length) ul.append(el('li', 'No lines yet.'));
    const more = el('li'); more.append(link(SCAN + '/topic/' + TOPIC, 'See the whole ledger on HashScan (topic ' + TOPIC + ')')); ul.append(more);
    state('hd-ledger-state', d.messages.length ? 'live, latest is line ' + d.messages[0].sequence_number : 'live', true);
  } catch (e) { state('hd-ledger-state', e.message); }
}

async function token() {
  try {
    const t = await get('/tokens/' + TOKEN);
    row('hd-token', 'Token', t.name + ' (' + t.symbol + ')', SCAN + '/token/' + TOKEN);
    row('hd-token', 'In existence on Hedera', (Number(t.total_supply) / 10 ** Number(t.decimals)).toLocaleString('en', { maximumFractionDigits: 6 }) + ' ' + t.symbol);
    row('hd-token', 'Who can mint and burn', 'only the bridge contract (its supply key)', SCAN + '/contract/' + (t.treasury_account_id || ''));
    row('hd-token', 'Where it trades', 'SaucerSwap V2 pool 0.0.11740619, hbarPAI / HBAR', SCAN + '/contract/0.0.11740619');
    state('hd-token-state', 'live', true);
  } catch (e) { state('hd-token-state', e.message); }
}

async function identity() {
  try {
    const cfg = (await (await fetch('chains.json')).json()).inft['296'];
    const pub = createPublicClient({ transport: http(cfg.rpc) });
    const abi = parseAbi([
      'function ownerOf(uint256) view returns (address)', 'function versionCount(uint256) view returns (uint256)',
      'function tokenURI(uint256) view returns (string)', 'function keysOf(uint256) view returns (string[])',
      'function has(uint256, string) view returns (bool)', 'function accountOf(uint256) view returns (address)',
    ]);
    const read = (address, functionName, args) => pub.readContract({ address, abi, functionName, args });
    const [owner, acct, version, uri, keys] = await Promise.all([
      read(cfg.iNFT_7857, 'ownerOf', [TOKEN_ID]), read(cfg.iNFTAttributes, 'accountOf', [TOKEN_ID]), read(cfg.iNFTEvolution, 'versionCount', [TOKEN_ID]),
      read(cfg.dNFTEvolution, 'tokenURI', [TOKEN_ID]), read(cfg.iNFTAttributes, 'keysOf', [TOKEN_ID]),
    ]);
    const meta = JSON.parse(atob(uri.split(',')[1]));
    const held = await Promise.all(keys.map((k) => read(cfg.iNFTAttributes, 'has', [TOKEN_ID, k])));
    row('hd-inft', 'iNFT #1 is held by', owner + ' (the agent)', SCAN + '/contract/' + cfg.iNFT_7857);
    row('hd-inft', 'The iNFT\'s own account', acct, SCAN + '/address/' + acct);
    row('hd-inft', 'Current version', String(version) + (version === 0n ? ' (still its genesis)' : ''), SCAN + '/contract/' + cfg.iNFTEvolution);
    row('hd-inft', 'Its evolution token says', meta.name, SCAN + '/contract/' + cfg.dNFTEvolution);
    row('hd-inft', 'Named attributes', keys.map((k, i) => k + (held[i] ? '' : ' (no longer counts)')).join(', ') || 'none', SCAN + '/contract/' + cfg.iNFTAttributes);
    row('hd-inft', 'Audit', 'The evolution, dynamic NFT and attribute contracts are new this week and not audited.');
    state('hd-inft-state', 'live', true);
  } catch (e) { state('hd-inft-state', (e.shortMessage || e.message || String(e)).split('\n')[0]); }
}

account(); ledger(); token(); identity();
