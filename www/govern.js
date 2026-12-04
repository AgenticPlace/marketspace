/* govern.js: the console for agent-8004's Bloxchain governed account (www/govern.html). New work, 2026-12-03.
 *
 * Reads the account live from Sepolia: owner, recovery, broadcasters, timelock, balance, the setText whitelist,
 * the agent's ENS "agent-status" record, and every held transfer. A connected wallet signs only plain transactions
 * the contract allows its role: the owner approves or cancels held transfers, and the recovery address requests
 * the ownership handover. Nothing here holds a key. The agent's own intents are signed in the vault and submitted
 * by relayer K, never from this page.
 *
 * Login is Sign-In with Ethereum (EIP-4361), verified in the browser. It unlocks buttons and nothing more; the
 * contract re-checks every call on chain. Each write is first simulated with eth_call, so a revert shows its
 * decoded Bloxchain error (BeforeReleaseTime, NoPermission, ...) without spending gas.
 *
 * Libraries: viem 2.58.8 (always) and @walletconnect/ethereum-provider 2.26.1 (only when WalletConnect is picked),
 * both pinned on esm.sh. ABI subset: govern-abi.json, generated from @bloxchain/sdk 2.0.2.
 */
import {
  createPublicClient, createWalletClient, custom, http, formatEther, getAddress, isAddress, encodeFunctionData,
  decodeFunctionResult, namehash, parseAbi, toHex, keccak256, verifyMessage, BaseError, ContractFunctionRevertedError,
} from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';

const WC_MODULE = 'https://esm.sh/@walletconnect/ethereum-provider@2.26.1';

// ---------------------------------------------------------------- config
const CFG = {
  chainId: 11155111,
  rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
  explorer: 'https://sepolia.etherscan.io',
  account: '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2', // predictClone(agent-8004, agent-8004, 0, 0), bloxchain/DESIGN.md
  factory: '0xd0b7fb73518a6f02a06213c909ecb9f410c48da8',
  agent: '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0',
  operator: '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169',
  relayer: '0xB10cB75dF2287a56a2811F7fDB196e7860463F80',
  resolver: '0xadfF8632E1632E985C42488881caa235DB88D9eF',
  parentResolver: '0xd8b71bf47E5CFf148b6aD20bCA45838046b6bE31',
  ensName: 'agent-8004.agenticplace.eth',
  textKey: 'agent-status',
  walletConnectProjectId: '',
};
try { // optional govern.config.json beside the page (e.g. the WalletConnect project ID); absent is fine
  const r = await fetch('govern.config.json', { cache: 'no-store' });
  if (r.ok) Object.assign(CFG, await r.json());
} catch { /* no config file */ }
const qs = new URLSearchParams(location.search);
// ?rpc= is accepted only for a local fork, so a link can't point the page at someone else's node.
if (qs.get('rpc') && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(qs.get('rpc'))) CFG.rpc = qs.get('rpc');
if (qs.get('account') && isAddress(qs.get('account'))) CFG.account = qs.get('account');

const ABI = await (await fetch('govern-abi.json')).json();
const resolverAbi = parseAbi([
  'function resolve(bytes name, bytes data) view returns (bytes)',
  'function text(bytes32 node, string key) view returns (string)',
]);
const ACCT = getAddress(CFG.account);
const AGENT_ROLE = keccak256(toHex('AGENT_ROLE'));
const NATIVE_TRANSFER = keccak256(toHex('NATIVE_TRANSFER'));
const SEL_SET_TEXT = '0xc7279f88';
const STATUS = ['UNDEFINED', 'PENDING', 'EXECUTING', 'PROCESSING_PAYMENT', 'CANCELLED', 'COMPLETED', 'FAILED'];
const LABEL = {
  [CFG.agent.toLowerCase()]: 'agent-8004',
  [CFG.operator.toLowerCase()]: 'bankon.eth',
  [CFG.relayer.toLowerCase()]: 'relayer K',
  [CFG.resolver.toLowerCase()]: 'agent resolver',
  [CFG.parentResolver.toLowerCase()]: 'parent resolver',
  [ACCT.toLowerCase()]: 'this account',
};

const pub = createPublicClient({ chain: sepolia, transport: http(CFG.rpc) });

// ---------------------------------------------------------------- tiny DOM helpers
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
function addrNode(a) {
  if (!a) return '—';
  const lab = LABEL[a.toLowerCase()];
  return el('span', {}, el('a', { href: `${CFG.explorer}/address/${a}`, target: '_blank', rel: 'noopener', class: 'mono', title: a }, short(a)), lab ? el('span', { class: 'muted' }, ` ${lab}`) : null);
}
const txLink = (h) => el('a', { href: `${CFG.explorer}/tx/${h}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(h));
function log(msg, kind = '', link = null) {
  const line = el('div', { class: kind }, `${new Date().toLocaleTimeString()}  ${msg}`, link ? ' ' : null, link);
  $('log').prepend(line);
}
const chainNow = () => Date.now() + (S.skew || 0); // release times are judged by block time, not this computer's clock
function when(sec) {
  const d = Number(sec) * 1000 - chainNow();
  if (d <= 0) return el('span', { class: 'ok' }, 'released');
  const h = Math.floor(d / 3.6e6), m = Math.floor(d % 3.6e6 / 6e4), s = Math.floor(d % 6e4 / 1e3);
  return el('span', { class: 'warn', title: new Date(Number(sec) * 1000).toString() }, `in ${h}h ${m}m ${s}s`);
}

// ---------------------------------------------------------------- live state
const S = { minted: null, owner: null, recovery: null, broadcasters: [], timelock: null, balance: null, whitelist: [], status: null, agentHasRole: null, pending: [], me: null, provider: null, via: '', chainOk: false, session: null, isAgent: false };

async function read(fn, args = [], abi = ABI.account, address = ACCT) {
  return pub.readContract({ address, abi, functionName: fn, args });
}
/* getPendingTransactions, getTransaction and getFunctionWhitelistTargets revert NoPermission for a caller with no
 * role (checked on a fork, 2026-12-03). That gate binds eth_call only: the records sit in public storage. So these
 * reads are eth_calls "from" the owner. Nothing is signed or sent. */
async function readAs(fn, args = []) {
  return pub.readContract({ address: ACCT, abi: ABI.account, functionName: fn, args, account: S.owner || CFG.operator });
}
function dnsEncode(name) {
  const bytes = [];
  for (const l of name.split('.')) { const b = new TextEncoder().encode(l); bytes.push(b.length, ...b); }
  bytes.push(0);
  return toHex(new Uint8Array(bytes));
}
async function readStatusText() {
  const data = encodeFunctionData({ abi: resolverAbi, functionName: 'text', args: [namehash(CFG.ensName), CFG.textKey] });
  const raw = await pub.readContract({ address: CFG.resolver, abi: resolverAbi, functionName: 'resolve', args: [dnsEncode(CFG.ensName), data] });
  return decodeFunctionResult({ abi: resolverAbi, functionName: 'text', data: raw });
}

async function refresh() {
  try {
    const head = await pub.getBlock();
    S.skew = Number(head.timestamp) * 1000 - Date.now();
    const code = await pub.getCode({ address: ACCT });
    S.minted = !!code && code !== '0x';
    S.balance = await pub.getBalance({ address: ACCT });
    S.status = await readStatusText().catch(() => null);
    if (S.minted) {
      const [owner, recovery, broadcasters, timelock, agentHasRole] = await Promise.all([
        read('owner'), read('getRecovery'), read('getBroadcasters'), read('getTimeLockPeriodSec'),
        read('hasRole', [AGENT_ROLE, CFG.agent]).catch(() => false),
      ]);
      Object.assign(S, { owner, recovery, broadcasters, timelock, agentHasRole });
      S.whitelist = await readAs('getFunctionWhitelistTargets', [SEL_SET_TEXT]).catch(() => []);
      const ids = await readAs('getPendingTransactions');
      S.pending = await Promise.all(ids.map((id) => readAs('getTransaction', [id])));
      if (S.me) S.isAgent = await read('hasRole', [AGENT_ROLE, S.me]).catch(() => false);
    } else {
      S.isClone = await read('isClone', [ACCT], ABI.factory, CFG.factory).catch(() => null);
    }
  } catch (e) { log(`read failed: ${e.shortMessage || e.message}`, 'e'); }
  render();
}

// ---------------------------------------------------------------- rendering
function rolesOf(a) {
  if (!a) return [];
  const x = a.toLowerCase(), r = [];
  if (S.minted) {
    if (S.owner && S.owner.toLowerCase() === x) r.push('owner');
    if (S.recovery && S.recovery.toLowerCase() === x) r.push('recovery');
    if (S.broadcasters.some((b) => b.toLowerCase() === x)) r.push('relayer');
    if (S.isAgent) r.push('agent');
  } else {
    if (x === CFG.operator.toLowerCase()) r.push('recovery');
    if (x === CFG.agent.toLowerCase()) r.push('agent');
    if (x === CFG.relayer.toLowerCase()) r.push('relayer');
  }
  return r;
}
const NAMES = { owner: 'Owner', recovery: 'Recovery', agent: 'Agent', relayer: 'Relayer (broadcaster)' };

function renderAccount() {
  const dl = $('acct'); dl.replaceChildren();
  const add = (k, v) => dl.append(el('dt', {}, k), el('dd', {}, v));
  add('Address', el('span', {}, addrNode(ACCT), ' ', S.minted ? el('span', { class: 'pill owner' }, 'live') : el('span', { class: 'pill' }, 'not minted yet')));
  add('Balance', S.balance === null ? '—' : `${formatEther(S.balance)} ETH`);
  add(`ENS ${CFG.textKey}`, S.status ? el('span', {}, `"${S.status}" `, el('span', { class: 'muted' }, CFG.ensName)) : el('span', { class: 'muted' }, `not set on ${CFG.ensName}`));
  if (!S.minted) {
    add('Factory', el('span', {}, addrNode(CFG.factory), el('span', { class: 'muted' }, ` isClone = ${S.isClone === null ? '?' : S.isClone}`)));
    add('After the mint', el('ol', { class: 'steps' },
      el('li', {}, 'agent-8004 mints it through the BasicFactory, as owner'),
      el('li', {}, 'guard and role batches: the agent may only set its ENS text record and request transfers'),
      el('li', {}, 'bankon.eth requests the handover; it becomes owner at once'),
    ));
    return;
  }
  add('Owner', addrNode(S.owner));
  add('Recovery', addrNode(S.recovery));
  add('Broadcaster', S.broadcasters.length ? el('span', {}, ...S.broadcasters.map(addrNode)) : '—');
  add('Timelock', S.timelock === null ? '—' : `${Number(S.timelock) / 3600} h`);
  add('setText whitelist', S.whitelist.length ? el('span', {}, ...S.whitelist.map(addrNode)) : el('span', { class: 'muted' }, 'empty'));
  add('AGENT_ROLE', S.agentHasRole ? el('span', {}, addrNode(CFG.agent)) : el('span', { class: 'muted' }, 'not granted yet'));
}

function txRow(t, withActions) {
  const p = t.params, st = Number(t.status);
  const op = p.operationType === NATIVE_TRANSFER ? 'ETH transfer' : p.executionSelector;
  const mine = rolesOf(S.me), owner = mine.includes('owner') && !!S.session;
  const cells = [
    el('td', { class: 'mono' }, `#${t.txId}`), el('td', {}, addrNode(p.requester)), el('td', {}, addrNode(p.target)),
    el('td', {}, `${formatEther(p.value)} ETH`), el('td', {}, op),
    el('td', { 'data-release': String(t.releaseTime) }, st === 1 ? when(t.releaseTime) : new Date(Number(t.releaseTime) * 1000).toLocaleString()),
    el('td', { class: st === 5 ? 'ok' : st === 4 || st === 6 ? 'bad' : 'warn' }, STATUS[st] || st),
  ];
  if (withActions) {
    const released = Number(t.releaseTime) * 1000 <= chainNow();
    cells.push(el('td', {}, el('div', { class: 'row' },
      el('button', { class: 'danger', disabled: !owner || st !== 1, title: owner ? '' : 'owner, signed in', on: { click: () => write('cancelTimeLockExecution', [t.txId], `cancel #${t.txId}`) } }, 'Cancel'),
      el('button', { class: released ? 'primary' : '', disabled: !owner || st !== 1, title: released ? '' : 'Before the release time: checked with eth_call first, no gas spent', on: { click: () => write('approveTimeLockExecution', [t.txId], `approve #${t.txId}`) } }, released ? 'Approve' : 'Approve early (check)'),
    )));
  }
  return el('tr', {}, cells);
}
function txTable(rows, withActions) {
  const head = ['#', 'Requested by', 'To', 'Value', 'Operation', 'Release', 'Status'].concat(withActions ? ['Owner'] : []);
  return el('table', {}, el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))), el('tbody', {}, rows.map((t) => txRow(t, withActions))));
}
function renderPending() {
  const box = $('pending');
  if (!S.minted) { box.replaceChildren('No account yet, so nothing is held.'); return; }
  if (!S.pending.length) { box.replaceChildren('Nothing is held right now.'); return; }
  box.classList.remove('muted');
  box.replaceChildren(txTable(S.pending, true));
}

function renderWho() {
  if (!S.me) { $('pick').hidden = false; $('who').hidden = true; return; }
  $('pick').hidden = true; $('who').hidden = false;
  $('addr').replaceChildren(addrNode(S.me)); $('via').textContent = `via ${S.via}`;
  $('net').replaceChildren(S.chainOk ? el('span', { class: 'ok' }, 'Sepolia') : el('span', { class: 'bad' }, 'wrong network'));
  $('switch').hidden = S.chainOk;
  const r = rolesOf(S.me);
  $('role').replaceChildren(...(r.length ? r.map((x) => el('span', { class: `pill ${x}` }, NAMES[x] + (S.minted ? '' : ' (once minted)'))) : [el('span', { class: 'muted' }, 'Visitor: read only')]));
  $('siwe').replaceChildren(S.session ? el('span', { class: 'ok' }, `yes, until ${new Date(S.session.exp).toLocaleTimeString()}`) : el('span', { class: 'muted' }, 'no'));
  $('signin').hidden = !!S.session;
}

function renderActions() {
  const box = $('actions');
  if (!S.me) { box.replaceChildren('Connect a wallet to see what you may do.'); return; }
  const r = rolesOf(S.me), items = [];
  if (!S.session) items.push(el('p', {}, 'Sign in first; the buttons stay locked until then.'));
  if (r.includes('owner')) items.push(el('p', {}, 'You own the account. Approve or cancel held transfers in the table above. Policy changes (whitelist, roles) are meta-transactions you sign and relayer K submits; they are not offered here.'));
  if (r.includes('recovery') && S.minted && S.owner && S.recovery && S.owner.toLowerCase() !== S.recovery.toLowerCase()) {
    items.push(el('p', {}, 'You are the recovery address and not yet the owner. Requesting the handover starts the ownership transfer; the agent then signs its approval and relayer K submits it.'),
      el('button', { class: 'primary', disabled: !S.session, on: { click: () => write('transferOwnershipRequest', [], 'handover request') } }, 'Request ownership handover'));
  }
  if (r.includes('agent')) items.push(el('p', {}, 'This is the agent. Its intents (the ENS record, transfer requests) are EIP-712 meta-transactions signed in the vault and submitted by relayer K, so they are not signed from this page.'));
  if (r.includes('relayer')) items.push(el('p', {}, 'This is relayer K. It submits signed meta-transactions and cannot authorise anything itself.'));
  if (!r.length) items.push(el('p', {}, 'This address has no role on the account. Everything above is public and read live from Sepolia.'));
  box.classList.toggle('muted', !r.length);
  box.replaceChildren(...items);
}
function render() { renderAccount(); renderPending(); renderWho(); renderActions(); }
setInterval(() => document.querySelectorAll('td[data-release]').forEach((td) => {
  const t = S.pending.find((x) => String(x.releaseTime) === td.dataset.release);
  if (t && Number(t.status) === 1) td.replaceChildren(when(td.dataset.release));
}), 1000);
setInterval(refresh, 20000);

// ---------------------------------------------------------------- errors, in words
function explain(e) {
  if (e?.code === 4001 || /User rejected|denied/i.test(e?.message || '')) return 'you declined it in the wallet';
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (rev?.data?.errorName) {
      const n = rev.data.errorName, a = rev.data.args || [];
      if (n === 'BeforeReleaseTime') return `the contract says BeforeReleaseTime: releases ${new Date(Number(a[0]) * 1000).toLocaleString()}, now ${new Date(Number(a[1]) * 1000).toLocaleString()} (checked with eth_call, no gas spent)`;
      return `the contract says ${n}(${a.map(String).join(', ')})`;
    }
    return e.shortMessage;
  }
  return e?.message || String(e);
}

// ---------------------------------------------------------------- writes: simulate, then the wallet signs
async function write(functionName, args, label) {
  if (!S.session) return log('sign in first', 'e');
  if (!(await ensureChain())) return;
  const wallet = createWalletClient({ account: S.me, chain: sepolia, transport: custom(S.provider) });
  let request;
  try {
    ({ request } = await pub.simulateContract({ address: ACCT, abi: ABI.account, functionName, args, account: S.me }));
  } catch (e) { return log(`${label} not sent: ${explain(e)}`, 'e'); }
  try {
    const hash = await wallet.writeContract(request);
    log(`${label} sent, waiting`, '', txLink(hash));
    const r = await pub.waitForTransactionReceipt({ hash });
    log(`${label} ${r.status === 'success' ? 'confirmed' : 'reverted'} in block ${r.blockNumber}`, r.status === 'success' ? 'o' : 'e', txLink(hash));
  } catch (e) { log(`${label}: ${explain(e)}`, 'e'); }
  refresh();
}

// ---------------------------------------------------------------- wallets: EIP-6963 + WalletConnect
const found = new Map();
function renderWallets() {
  const box = $('wallets'); box.replaceChildren();
  for (const { info, provider } of found.values()) {
    const icon = typeof info.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg);/.test(info.icon) ? el('img', { src: info.icon, alt: '' }) : null;
    box.append(el('button', { on: { click: () => connect(provider, info.name) } }, icon, info.name));
  }
  if (!found.size) box.append(el('span', { class: 'muted' }, 'No browser wallet found. Use WalletConnect.'));
}
window.addEventListener('eip6963:announceProvider', (e) => {
  const d = e.detail; if (!d?.info?.uuid || !d.provider) return;
  found.set(d.info.uuid, d); renderWallets();
});
window.dispatchEvent(new Event('eip6963:requestProvider'));
setTimeout(() => { if (!found.size && window.ethereum) found.set('legacy', { info: { uuid: 'legacy', name: 'Browser wallet' }, provider: window.ethereum }); renderWallets(); }, 500);

async function connect(provider, via) {
  try {
    const accts = await provider.request({ method: 'eth_requestAccounts' });
    if (!accts?.length) return log('the wallet returned no account', 'e');
    S.provider = provider; S.via = via; S.me = getAddress(accts[0]);
    S.session = loadSession(S.me);
    provider.on?.('accountsChanged', (a) => { if (!a.length) return disconnect(); S.me = getAddress(a[0]); S.session = loadSession(S.me); refresh(); });
    provider.on?.('chainChanged', () => checkChain().then(render));
    provider.on?.('disconnect', () => disconnect());
    await checkChain();
    log(`connected ${short(S.me)} via ${via}`, 'o');
    refresh();
  } catch (e) { log(`connect: ${explain(e)}`, 'e'); }
}
async function checkChain() {
  try { S.chainOk = Number(await S.provider.request({ method: 'eth_chainId' })) === CFG.chainId; } catch { S.chainOk = false; }
  return S.chainOk;
}
async function ensureChain() {
  if (await checkChain()) return true;
  const hex = toHex(CFG.chainId);
  try { await S.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
  catch (e) {
    if (e?.code === 4902) {
      try { await S.provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: 'Sepolia', nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 }, rpcUrls: [CFG.rpc], blockExplorerUrls: [CFG.explorer] }] }); }
      catch (e2) { log(`add Sepolia: ${explain(e2)}`, 'e'); return false; }
    } else { log(`switch to Sepolia: ${explain(e)}`, 'e'); return false; }
  }
  const ok = await checkChain(); render(); return ok;
}
async function disconnect() {
  try { await S.provider?.disconnect?.(); } catch { /* injected wallets have no disconnect */ }
  Object.assign(S, { me: null, provider: null, via: '', session: null, isAgent: false, chainOk: false });
  log('disconnected'); render();
}

$('wc').addEventListener('click', async () => {
  let pid = CFG.walletConnectProjectId || localStorage.getItem('wcProjectId') || '';
  if (!pid) {
    $('wcnote').replaceChildren(el('span', {}, 'Needs a free Reown project ID (public, not a secret): ',
      el('input', { id: 'pid', placeholder: 'project ID', size: 20 }), ' ',
      el('button', { on: { click: () => { const v = $('pid').value.trim(); if (/^[0-9a-f]{32}$/i.test(v)) { localStorage.setItem('wcProjectId', v); $('wcnote').textContent = 'saved; click WalletConnect again'; } else $('wcnote').append(el('span', { class: 'bad' }, ' 32 hex characters expected')); } } }, 'Save')));
    return;
  }
  $('wcnote').textContent = 'loading WalletConnect…';
  try {
    const mod = await import(WC_MODULE);
    const EthereumProvider = mod.EthereumProvider || mod.default;
    const p = await EthereumProvider.init({
      projectId: pid, optionalChains: [CFG.chainId], showQrModal: true, rpcMap: { [CFG.chainId]: CFG.rpc },
      metadata: { name: 'AgenticPlace governed account', description: "agent-8004's Bloxchain account on Sepolia", url: location.origin, icons: [] },
    });
    $('wcnote').textContent = 'scan the QR code with your wallet';
    await p.connect();
    $('wcnote').textContent = '';
    await connect(p, 'WalletConnect');
  } catch (e) { $('wcnote').textContent = ''; log(`WalletConnect: ${explain(e)}`, 'e'); }
});

// ---------------------------------------------------------------- Sign-In with Ethereum (EIP-4361), checked in the browser
const SKEY = 'governSession';
function loadSession(addr) {
  try {
    const s = JSON.parse(sessionStorage.getItem(SKEY) || 'null');
    return s && s.address === addr && s.exp > Date.now() ? s : null;
  } catch { return null; }
}
$('signin').addEventListener('click', async () => {
  const nonce = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const issued = new Date(), exp = new Date(issued.getTime() + 3600e3);
  const message = `${location.host || 'localhost'} wants you to sign in with your Ethereum account:\n${S.me}\n\n` +
    `Sign in to agent-8004's governed account console. Free: this sends no transaction.\n\n` +
    `URI: ${location.origin && location.origin !== 'null' ? location.origin : 'http://localhost'}\nVersion: 1\nChain ID: ${CFG.chainId}\n` +
    `Nonce: ${nonce}\nIssued At: ${issued.toISOString()}\nExpiration Time: ${exp.toISOString()}`;
  try {
    const signature = await S.provider.request({ method: 'personal_sign', params: [toHex(message), S.me] });
    // EOAs recover locally; smart-contract wallets go through ERC-1271/6492 with an eth_call.
    const ok = (await verifyMessage({ address: S.me, message, signature }).catch(() => false)) ||
      (await pub.verifyMessage({ address: S.me, message, signature }).catch(() => false));
    if (!ok) return log('sign-in signature did not verify for this address', 'e');
    S.session = { address: S.me, exp: exp.getTime(), nonce };
    sessionStorage.setItem(SKEY, JSON.stringify(S.session));
    log(`signed in as ${short(S.me)}`, 'o');
    render();
  } catch (e) { log(`sign-in: ${explain(e)}`, 'e'); }
});
$('logout').addEventListener('click', () => { sessionStorage.removeItem(SKEY); disconnect(); });
$('switch').addEventListener('click', () => ensureChain());

$('lookupBtn').addEventListener('click', async () => {
  const id = BigInt($('lookup').value || 0);
  const box = $('pending');
  if (!S.minted || id < 1n) return;
  try {
    const t = await readAs('getTransaction', [id]);
    if (Number(t.status) === 0) return log(`#${id}: no such request`, 'e');
    box.querySelector('.lookup')?.remove();
    box.append(el('div', { class: 'lookup', style: 'margin-top:.8rem' }, el('div', { class: 'muted' }, `Request #${id}`), txTable([t], false)));
  } catch (e) { log(`lookup #${id}: ${explain(e)}`, 'e'); }
});

render();
refresh();
