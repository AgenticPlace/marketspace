/* govern.js: the console for agent-8004's Bloxchain governed account (www/govern.html). New work, 2026-12-03.
 *
 * Reads the account live from Sepolia: owner, recovery, broadcasters, timelock, balance, the setText whitelist,
 * the agent's ENS "agent-status" record, and every held transfer. A connected wallet signs only plain transactions
 * the contract allows its role: the owner approves or cancels held transfers, and the recovery address requests
 * the ownership handover. Nothing here holds a key. The agent's own intents are signed in the vault and submitted
 * by relayer K, never from this page.
 *
 * Login is the shared widget (ap-login.js → login333): the server writes the EIP-4361 message, checks the signature
 * and reports holdings. It unlocks buttons and nothing more; the contract re-checks every call on chain. Each write is first simulated with eth_call, so a revert shows its
 * decoded Bloxchain error (BeforeReleaseTime, NoPermission, ...) without spending gas.
 *
 * Library: viem 2.58.8, pinned on esm.sh, for typed reads, simulation and the decoded Bloxchain errors. ABI subset: govern-abi.json, generated from @bloxchain/sdk 2.0.2.
 */
import {
  createPublicClient, createWalletClient, custom, http, formatEther, getAddress, isAddress, encodeFunctionData,
  decodeFunctionResult, namehash, parseAbi, toHex, keccak256, verifyMessage, BaseError, ContractFunctionRevertedError,
} from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';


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
const OWNERSHIP_TRANSFER = keccak256(toHex('OWNERSHIP_TRANSFER')); // SecureOwnableDefinitions
const SEL_HANDOVER_REQUEST = '0x538cdba8'; // transferOwnershipRequest()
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
const S = { recognition: null, minted: null, owner: null, recovery: null, broadcasters: [], timelock: null, balance: null, whitelist: [], status: null, agentHasRole: null, pending: [], me: null, provider: null, via: '', chainOk: false, session: null, isAgent: false };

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
  const isHandover = p.operationType === OWNERSHIP_TRANSFER;
  const op = p.operationType === NATIVE_TRANSFER ? 'ETH transfer' : isHandover ? 'Ownership handover' : p.executionSelector;
  const mine = rolesOf(S.me), owner = mine.includes('owner') && !!S.session;
  const cells = [
    el('td', { class: 'mono' }, `#${t.txId}`), el('td', {}, addrNode(p.requester)), el('td', {}, addrNode(p.target)),
    el('td', {}, `${formatEther(p.value)} ETH`), el('td', {}, op),
    el('td', { 'data-release': String(t.releaseTime) }, st === 1 ? when(t.releaseTime) : new Date(Number(t.releaseTime) * 1000).toLocaleString()),
    el('td', { class: st === 5 ? 'ok' : st === 4 || st === 6 ? 'bad' : 'warn' }, STATUS[st] || st),
  ];
  if (withActions && isHandover) {
    // SecureOwnable.sol:136-161: a delayed approval by the owner or recovery after the release time; a direct cancel by
    // recovery only. The owner's immediate approval is a meta-transaction (step 8), signed in the vault, sent by K.
    const released = Number(t.releaseTime) * 1000 <= chainNow();
    const recov = mine.includes('recovery') && !!S.session, ownOrRecov = (mine.includes('owner') || mine.includes('recovery')) && !!S.session;
    cells.push(el('td', {}, el('div', { class: 'row' },
      el('button', { class: 'danger', disabled: !recov || st !== 1, title: recov ? '' : 'recovery (bankon.eth), signed in', on: { click: () => write('transferOwnershipCancellation', [t.txId], `cancel handover #${t.txId}`) } }, 'Cancel'),
      el('button', { class: released ? 'primary' : '', disabled: !ownOrRecov || st !== 1, title: released ? '' : 'Before the release time: checked with eth_call first, no gas spent', on: { click: () => write('transferOwnershipDelayedApproval', [t.txId], `approve handover #${t.txId}`) } }, released ? 'Approve' : 'Approve early (check)'),
    )));
  } else if (withActions) {
    const released = Number(t.releaseTime) * 1000 <= chainNow();
    cells.push(el('td', {}, el('div', { class: 'row' },
      el('button', { class: 'danger', disabled: !owner || st !== 1, title: owner ? '' : 'owner, signed in', on: { click: () => write('cancelTimeLockExecution', [t.txId], `cancel #${t.txId}`) } }, 'Cancel'),
      el('button', { class: released ? 'primary' : '', disabled: !owner || st !== 1, title: released ? '' : 'Before the release time: checked with eth_call first, no gas spent', on: { click: () => write('approveTimeLockExecution', [t.txId], `approve #${t.txId}`) } }, released ? 'Approve' : 'Approve early (check)'),
    )));
  }
  return el('tr', {}, cells);
}
function txTable(rows, withActions) {
  const head = ['#', 'Requested by', 'To', 'Value', 'Operation', 'Release', 'Status'].concat(withActions ? ['Actions'] : []);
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
  $('net').replaceChildren(!S.provider ? el('span', { class: 'muted' }, 'no wallet attached (restored session)') : S.chainOk ? el('span', { class: 'ok' }, 'Sepolia') : el('span', { class: 'bad' }, 'wrong network'));
  $('switch').hidden = !S.provider || S.chainOk;
  const r = rolesOf(S.me);
  $('role').replaceChildren(...(r.length ? r.map((x) => el('span', { class: `pill ${x}` }, NAMES[x] + (S.minted ? '' : ' (once minted)'))) : [el('span', { class: 'muted' }, 'none: read only')]));
  const rk = S.recognition?.rung;
  $('siwe').replaceChildren(rk ? el('span', {}, el('span', { class: 'pill agent' }, `${rk.label} · ${rk.rank}`), el('span', { class: 'muted' }, ` ${(S.recognition.recognized || []).map((h) => h.label).join(' · ') || 'signed wallet'}`)) : el('span', { class: 'muted' }, 'signed in'));
}

function renderActions() {
  const box = $('actions');
  if (!S.me) { box.replaceChildren('Connect a wallet to see what you may do.'); return; }
  const r = rolesOf(S.me), items = [];
  if (!S.session) items.push(el('p', {}, 'Sign in first; the buttons stay locked until then.'));
  if (r.includes('owner')) items.push(el('p', {}, 'You own the account. Approve or cancel held transfers in the table above. Policy changes (whitelist, roles) are meta-transactions you sign and relayer K submits; they are not offered here.'));
  if (r.includes('recovery') && S.minted) items.push(el('p', {}, 'You are the recovery address (bankon.eth). The handover is in the section above; held handover requests can be cancelled or, after the timelock, approved in the table.'));
  if (r.includes('agent')) items.push(el('p', {}, 'This is the agent. Its intents (the ENS record, transfer requests) are EIP-712 meta-transactions signed in the vault and submitted by relayer K, so they are not signed from this page.'));
  if (r.includes('relayer')) items.push(el('p', {}, 'This is relayer K. It submits signed meta-transactions and cannot authorise anything itself.'));
  if (!r.length) items.push(el('p', {}, 'This address has no role on the account. Everything above is public and read live from Sepolia.'));
  box.classList.toggle('muted', !r.length);
  box.replaceChildren(...items);
}
// ---------------------------------------------------------------- the handover (bloxchain/DESIGN.md steps 7-8)
// state: 'done' (recovery owns), 'pending' (a request is held), 'ready' (rules in place, nothing requested), 'early'.
function handoverState() {
  if (!S.minted || !S.owner || !S.recovery) return { state: 'none' };
  if (S.owner.toLowerCase() === S.recovery.toLowerCase()) return { state: 'done' };
  const t = S.pending.find((x) => x.params.operationType === OWNERSHIP_TRANSFER && Number(x.status) === 1);
  if (t) return { state: 'pending', t };
  return { state: S.whitelist.length > 0 && S.agentHasRole ? 'ready' : 'early' };
}
function copyBtn(text) {
  return el('button', { class: 'mini', on: { click: async (e) => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'copied'; } catch { e.target.textContent = 'copy failed'; } setTimeout(() => { e.target.textContent = 'copy'; }, 1500); } } }, 'copy');
}
function handoverPanel(isRecovery) {
  const h = handoverState(), out = [];
  if (h.state === 'none') return out;
  const step = (n, text, done) => el('li', { class: done ? 'ok' : '' }, done ? '✓ ' : '', el('strong', {}, `Step ${n}. `), text);
  const s7 = h.state === 'pending' || h.state === 'done', s8 = h.state === 'done';
  out.push(el('ol', { class: 'steps' },
    step('1–6', 'Account minted and configured: setText whitelist, AGENT_ROLE, resolver grant.', h.state !== 'early'),
    step(7, el('span', {}, 'bankon.eth (recovery) requests the handover. ', el('em', {}, 'You sign this one.')), s7),
    step(8, 'agent-8004 (owner until then) signs its approval in the vault; relayer K submits it. bankon.eth becomes owner at once and stays recovery.', s8),
  ));
  if (h.state === 'early') out.push(el('p', { class: 'muted' }, 'The request unlocks once the rules exist (steps 4–6); requesting earlier would hand over an account with no rules.'));
  if (h.state === 'done') out.push(el('p', { class: 'ok' }, 'Done: bankon.eth owns the account. agent-8004 keeps only AGENT_ROLE.'));
  if (h.state === 'pending') {
    const t = h.t, released = Number(t.releaseTime) * 1000 <= chainNow();
    out.push(el('p', {}, `Request #${t.txId} is held. Waiting for step 8 (agent-8004's approval, sent by relayer K). `,
      'If that does not come, bankon.eth may approve it itself once the timelock ends (', when(t.releaseTime), '), or cancel it at any time: both are in the table below.'));
  }
  if (h.state === 'ready' && isRecovery) {
    out.push(el('p', {}, 'Everything is in place. Requesting the handover is one plain transaction from bankon.eth. It is simulated first; your wallet shows the exact call.'),
      el('button', { class: 'primary', disabled: !S.session, on: { click: () => write('transferOwnershipRequest', [], 'handover request') } }, 'Request ownership handover'));
  }
  if (h.state === 'ready') {
    // the same transaction for any wallet or tool: nothing here is secret, and the contract checks the sender
    const rows = [['Network', 'Sepolia (chain 11155111)'], ['From', `${CFG.operator} (bankon.eth, recovery)`], ['To', ACCT], ['Value', '0'], ['Data', SEL_HANDOVER_REQUEST], ['Gas limit', '2,000,000 (a fork run used 416,092; estimates read ≈1.59M)']];
    const castCmd = `cast send ${ACCT} "transferOwnershipRequest()" --rpc-url ${CFG.rpc} --gas-limit 2000000 --ledger   # or --keystore <your keystore>`;
    out.push(el('details', {}, el('summary', {}, 'Sign it from another wallet or tool'),
      el('p', { class: 'muted' }, 'Any wallet that can send a transaction with data works. Only bankon.eth can make this call; from any other address the contract refuses it.'),
      el('dl', { class: 'kv' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'mono' }, v, ' ', /^0x[0-9a-fA-F]+/.test(v) ? copyBtn(v.match(/^0x[0-9a-fA-F]+/)[0]) : null)])),
      el('p', {}, 'Foundry:'), el('pre', { class: 'mono' }, castCmd), copyBtn(castCmd),
      el('p', { class: 'muted' }, 'Check first, free: ', el('code', {}, `cast call ${ACCT} "transferOwnershipRequest()(uint256)" --from ${CFG.operator} --rpc-url ${CFG.rpc}`), ' returns the new request id.')));
  }
  return out;
}
function renderHandover() { const box = $('handover'); if (box) box.replaceChildren(...(handoverPanel(rolesOf(S.me).includes('recovery')).length ? handoverPanel(rolesOf(S.me).includes('recovery')) : [el('p', { class: 'muted' }, 'No account yet.')])); }
function render() { renderAccount(); renderHandover(); renderPending(); renderWho(); renderActions(); }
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

// ---------------------------------------------------------------- login: the shared widget (ap-login.js → login333)
// Sign-in, wallet discovery and WalletConnect live in ap-login.js; the server (agent/src/login333.ts) checks the
// signature and reports what the wallet holds. This page only needs the address and, for writes, the provider.
document.addEventListener('aplogin', async (e) => {
  const d = e.detail;
  if (!d) { Object.assign(S, { me: null, provider: null, via: '', session: null, isAgent: false, chainOk: false, recognition: null }); render(); return; }
  S.me = getAddress(d.address); S.provider = d.provider || null; S.via = d.via || 'restored session';
  S.session = { address: S.me, exp: d.exp }; S.recognition = d;
  if (S.provider) await checkChain(); else S.chainOk = false;
  refresh();
});
async function checkChain() {
  try { S.chainOk = Number(await S.provider.request({ method: 'eth_chainId' })) === CFG.chainId; } catch { S.chainOk = false; }
  return S.chainOk;
}
async function ensureChain() {
  if (!S.provider) { log('reconnect your wallet (Sign in again) to send a transaction', 'e'); return false; }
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
