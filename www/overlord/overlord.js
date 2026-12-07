/* overlord.js: the OVERLORD's duties on the bridge, from the OVERLORD's own wallet. New work, 2026-12-04.
 *
 * Anyone can read this page. A button is enabled only for the wallet that holds the role, and the contracts enforce
 * the role regardless. Every action is simulated with eth_call first (no gas), then the wallet signs. No key is here.
 *
 *   Handoff step 6   account.transferOwnershipRequest()             recovery (bankon.eth), Base Sepolia
 *   Governed calls   account.approveTimeLockExecution(txId)         the account's owner, after the 24 h timelock
 *                    account.cancelTimeLockExecution(txId)          the account's owner
 *   Handover record  account.transferOwnershipDelayedApproval(id)   owner or recovery, after the timelock
 *                    account.transferOwnershipCancellation(id)      recovery
 *   Brake            Drawbridge.lowerLimits(eid, out, in)         owner or guardian (bridge/drawbridge/src/drawbridge.sol:188)
 *                    Drawbridge.freezeLane(eid)                   owner or guardian, ONE WAY (drawbridge.sol:152)
 *
 * The account's ABI is the one hitl.js uses (../hitl-abi.json, generated from @bloxchain/sdk 2.0.2).
 * getPendingTransactions and getTransaction are role-gated: they are read `from` the recovery address.
 * Not here: meta-transactions (handoff step 7 is signed by agent-8004 in the vault and sent by relayer K).
 * Local testing only: ?rpc=http://127.0.0.1:<port> repoints Base Sepolia at a fork.
 */
import {
  createPublicClient, createWalletClient, custom, http, parseAbi, getAddress, decodeFunctionData, encodeFunctionData,
  formatUnits, parseUnits, keccak256, toHex, concat, BaseError, ContractFunctionRevertedError,
} from 'https://esm.sh/viem@2.58.8';
import { baseSepolia, hederaTestnet } from 'https://esm.sh/viem@2.58.8/chains';

const ACCOUNT = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2';
const DRAW = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa';
const WHO = {
  '0x10f7ee226b16bea7f365dc1edef159fc1957d169': 'bankon.eth',
  '0x80040c8c06b886654bcc48fff648514b7a2dc9f0': 'agent-8004',
  '0xb10cb75df2287a56a2811f7fdb196e7860463f80': 'relayer K',
  [ACCOUNT.toLowerCase()]: 'the governed account',
  [DRAW.toLowerCase()]: 'Drawbridge',
};
const EID = { 40245: 'Base Sepolia', 40285: 'Hedera testnet', 40428: '0G Galileo' };
const qs = new URLSearchParams(location.search);
const localRpc = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(qs.get('rpc') || '') ? qs.get('rpc') : null;
const CHAINS = {
  base: { key: 'base', name: 'Base Sepolia', chain: baseSepolia, rpc: localRpc || 'https://sepolia.base.org', native: 'ETH', lanes: [40285, 40428],
    tx: 'https://base-sepolia.blockscout.com/tx/', addr: 'https://base-sepolia.blockscout.com/address/' },
  hedera: { key: 'hedera', name: 'Hedera testnet', chain: hederaTestnet, rpc: 'https://testnet.hashio.io/api', native: 'HBAR', lanes: [40245, 40428],
    tx: 'https://hashscan.io/testnet/transaction/', addr: 'https://hashscan.io/testnet/address/' },
};
for (const c of Object.values(CHAINS)) c.pub = createPublicClient({ chain: c.chain, transport: http(c.rpc) });

const DRAW_ABI = parseAbi([
  'function owner() view returns (address)', 'function guardian() view returns (address)',
  'function lanes(uint32) view returns (bytes32 peer, uint64 activatesAt, bool active, bool frozen)',
  'function outLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)',
  'function inLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)',
  'function freezeLane(uint32 eid)', 'function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit)',
]);
// the seven owner functions the account may call on the bridge (bridge/drawbridge/TECHNICAL.md §13)
const OWNER_FNS = parseAbi([
  'function proposeLane(uint32 eid, bytes32 peer)', 'function setLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window)',
  'function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit)', 'function setGuardian(address g)', 'function freezeLane(uint32 eid)',
  'function setEnforcedOptions((uint32 eid, uint16 msgType, bytes options)[] opts)', 'function transferOwnership(address newOwner)',
]);
const OWNERSHIP_TRANSFER = keccak256(toHex('OWNERSHIP_TRANSFER'));
const STATUS = ['undefined', 'pending', 'executing', 'processing payment', 'cancelled', 'completed', 'failed', 'rejected'];

const S = { armed: null, out: {}, me: null, provider: null, abi: null, acct: {}, pending: [], pendingErr: '', bridge: {}, now: Date.now(), skew: 0 };
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') n.className = v; else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}
const put = (node, ...kids) => node.replaceChildren(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false));
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const who = (c, a) => (a ? el('a', { href: c.addr + a, target: '_blank', rel: 'noopener', title: a }, WHO[a.toLowerCase()] ? `${WHO[a.toLowerCase()]} ` : '', el('span', { class: 'mono' }, short(a))) : el('span', { class: 'muted' }, 'not read'));
const txA = (c, h) => el('a', { href: c.tx + h, target: '_blank', rel: 'noopener', class: 'mono' }, short(h));
const pai = (x) => Number(formatUnits(x, 18)).toLocaleString('en-US', { maximumFractionDigits: 6 });
function log(msg, kind = '', extra = null) { $('log')?.prepend(el('div', { class: kind }, `${new Date().toLocaleTimeString()}  ${msg}`, extra ? ' ' : null, extra)); }
// A result stays on screen across the page's own refreshes: it is kept in S.out and put back after each redraw.
function say(id, kind, ...content) { S.out[id] = [kind, content]; showOut(id); }
function showOut(id) {
  const o = $(id), v = S.out[id]; if (!o || !v) return;
  o.className = v[0] === 'e' ? 'bad' : v[0] === 'o' ? 'ok' : 'muted';
  o.replaceChildren(...v[1].map((x) => (x instanceof Node ? x.cloneNode(true) : x)));
}

function explain(e) {
  if (e?.code === 4001 || /User rejected|denied/i.test(e?.message || '')) return 'you declined it in the wallet';
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError);
    const n = rev?.data?.errorName, a = rev?.data?.args || [];
    if (n === 'BeforeReleaseTime') return `it is still inside the timelock: it releases ${new Date(Number(a[0]) * 1000).toLocaleString()}`;
    if (n === 'NoPermission') return 'this wallet does not hold the role for it (NoPermission)';
    if (n === 'Error' && a[0]) return ({ 'DB/not-brake': 'this wallet is neither the bridge\'s owner nor its guardian', 'DB/not-lower': 'the brake can only lower limits, never raise them', 'DB/not-active': 'that lane is not active' })[a[0]] || `the contract says "${a[0]}"`;
    if (n) return `the contract says ${n}(${a.map(String).join(', ')})`;
    return e.shortMessage;
  }
  return e?.message || String(e);
}

// ---------------------------------------------------------------- reads
async function readAccount() {
  const c = CHAINS.base, abi = S.abi.account, rd = (functionName, args = [], account) => c.pub.readContract({ address: ACCOUNT, abi, functionName, args, account });
  const [owner, recovery, timelock, block] = await Promise.all([rd('owner'), rd('getRecovery'), rd('getTimeLockPeriodSec'), c.pub.getBlock()]);
  S.acct = { owner, recovery, timelock: Number(timelock) };
  S.skew = Number(block.timestamp) * 1000 - Date.now(); // a fork's clock may run ahead
  try {
    const ids = await rd('getPendingTransactions', [], recovery);
    S.pending = await Promise.all(ids.map((id) => rd('getTransaction', [id], recovery)));
    S.pendingErr = '';
  } catch (e) { S.pending = []; S.pendingErr = explain(e); }
}
async function readBridge(c) {
  const rd = (functionName, args = []) => c.pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName, args });
  const [owner, guardian] = await Promise.all([rd('owner'), rd('guardian')]);
  const lanes = await Promise.all(c.lanes.map(async (eid) => {
    const [l, o, i] = await Promise.all([rd('lanes', [eid]), rd('outLimits', [eid]), rd('inLimits', [eid])]);
    return { eid, proposed: l[1] !== 0n, active: l[2], frozen: l[3], out: o[0], in: i[0], window: Number(o[1]) };
  }));
  S.bridge[c.key] = { owner, guardian, lanes };
}
async function refresh() {
  try { await readAccount(); } catch (e) { say('acct', 'e', `Could not read the governed account: ${explain(e)}`); }
  await Promise.all(Object.values(CHAINS).map((c) => readBridge(c).catch((e) => { S.bridge[c.key] = { err: explain(e) }; })));
  if (document.activeElement?.tagName === 'INPUT' && $('duties')?.contains(document.activeElement)) return; // never redraw under the cursor
  draw();
}

// ---------------------------------------------------------------- writes: check the chain, simulate, then the wallet signs
// The page never moves the wallet to another chain on its own. When an action needs a chain the wallet is not on, it asks
// first in a choice popup: Do you want to connect to "<chain>"? YES sends the wallet's own switch request and then reads
// the wallet's chain back, so "connected" is what the wallet says, not what was asked. NO (or Escape, or a click outside)
// closes the popup, puts the focus back where it was and leaves the wallet, the session and the page as they were.
let asking = null; // one popup at a time: a second ask while one is open gets the same answer
function askChain(name) {
  if (asking) return asking;
  const back = document.activeElement;
  const yes = el('button', { class: 'primary', type: 'button', value: 'yes' }, 'YES'), no = el('button', { type: 'button', value: 'no' }, 'NO');
  const d = el('dialog', { class: 'chain-ask', 'aria-labelledby': 'chain-ask-q' },
    el('p', { id: 'chain-ask-q' }, 'Do you want to connect to ', el('b', {}, `"${name}"`), '?'),
    el('p', { class: 'muted small' }, 'YES asks your wallet to switch network. NO changes nothing.'),
    el('div', { class: 'row' }, yes, no));
  asking = new Promise((resolve) => {
    const done = (v) => { if (!d.isConnected) return; d.close(); d.remove(); asking = null; try { back?.focus?.(); } catch { /* gone */ } resolve(v); };
    yes.addEventListener('click', () => done(true)); no.addEventListener('click', () => done(false));
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(false); }); // Escape
    d.addEventListener('click', (e) => { if (e.target === d) done(false); }); // the backdrop
    document.addEventListener('aplogout', () => done(false), { once: true }); // signed out meanwhile: nothing left to switch
    document.body.append(d); d.showModal(); no.focus(); // the safe answer holds the focus
  });
  return asking;
}
const chainOf = (c) => (c.chain ? { id: c.chain.id, name: c.name, rpc: c.chain.rpcUrls.default.http[0], native: c.chain.nativeCurrency, explorer: c.addr.replace(/address\/$/, '') } : c);
async function ensureChain(c0) { // true only when the wallet itself reports the wanted chain
  if (!S.provider) { log('connect a wallet first (top right)', 'e'); return false; }
  const c = chainOf(c0), want = `0x${Number(c.id).toString(16)}`, p = S.provider;
  const on = async () => { try { return Number(await p.request({ method: 'eth_chainId' })) === Number(c.id); } catch { return false; } };
  if (await on()) return true;
  if (!(await askChain(c.name))) { log(`not connected to ${c.name}: you chose NO. Nothing was changed`); return false; }
  if (p !== S.provider) return false; // the wallet was let go while the popup was open
  try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); }
  catch (e) {
    if (e?.code !== 4902 && e?.data?.originalError?.code !== 4902) { log(`not connected to ${c.name}: ${explain(e)}`, 'e'); return false; }
    try { await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: want, chainName: c.name, rpcUrls: [c.rpc], nativeCurrency: c.native, ...(c.explorer ? { blockExplorerUrls: [c.explorer] } : {}) }] }); }
    catch (e2) { log(`could not add ${c.name}: ${explain(e2)}`, 'e'); return false; }
  }
  if (await on()) { log(`wallet connected to ${c.name}`, 'o'); return true; }
  log(`the wallet did not move to ${c.name}`, 'e'); return false;
}
async function write(c, out, address, abi, functionName, args, label) {
  if (!S.me) return say(out, 'e', 'Connect a wallet first (top right).');
  say(out, '', `Checking ${label} with a dry run…`);
  let request;
  try { ({ request } = await c.pub.simulateContract({ address, abi, functionName, args, account: S.me })); }
  catch (e) { log(`${label} not sent: ${explain(e)}`, 'e'); return say(out, 'e', `✗ Not sent: ${explain(e)}. Nothing was spent.`); }
  if (!(await ensureChain(c))) return say(out, 'e', `✗ Not sent: the wallet is not on ${c.name}. Nothing was spent.`);
  try {
    say(out, '', 'The dry run passed. Confirm it in your wallet…');
    const wallet = createWalletClient({ account: S.me, chain: c.chain, transport: custom(S.provider) });
    const hash = await wallet.writeContract(request);
    say(out, '', 'Sent. Waiting for it to be mined… ', txA(c, hash));
    log(`${label} sent`, '', txA(c, hash));
    const r = await c.pub.waitForTransactionReceipt({ hash });
    const ok = r.status === 'success';
    log(`${label} ${ok ? 'confirmed' : 'reverted'} in block ${r.blockNumber}`, ok ? 'o' : 'e', txA(c, hash));
    say(out, ok ? 'o' : 'e', ok ? `✓ ${label}: confirmed in block ${r.blockNumber}. ` : `✗ ${label}: reverted on chain. `, txA(c, hash));
  } catch (e) { log(`${label}: ${explain(e)}`, 'e'); say(out, 'e', `✗ ${label}: ${explain(e)}.`); }
  setTimeout(refresh, 1500);
}
// for any other wallet or tool: the exact call
function rawCall(c, address, abi, functionName, args) {
  const data = encodeFunctionData({ abi, functionName, args });
  return el('details', {}, el('summary', {}, 'Send it from another wallet or tool'), el('div', {},
    el('dl', { class: 'kv' }, el('dt', {}, 'Network'), el('dd', {}, `${c.name} (chain ${c.chain.id})`), el('dt', {}, 'To'), el('dd', { class: 'mono' }, address),
      el('dt', {}, 'Value'), el('dd', {}, '0'), el('dt', {}, 'Data'), el('dd', { class: 'mono', style: 'word-break:break-all' }, data))));
}

// ---------------------------------------------------------------- what a governed call does, in words
function describe(p) {
  if (p.operationType === OWNERSHIP_TRANSFER) return 'Hand the account\'s ownership to its recovery address (bankon.eth)';
  try {
    const { functionName: f, args: a } = decodeFunctionData({ abi: OWNER_FNS, data: concat([p.executionSelector, p.executionParams]) });
    const lane = (e) => `the lane to ${EID[e] || `eid ${e}`}`;
    if (f === 'lowerLimits') return `Lower the limits of ${lane(a[0])}: ${pai(a[1])} PAI out and ${pai(a[2])} PAI in per window${a[1] === 0n && a[2] === 0n ? ' (closes it to new crossings)' : ''}`;
    if (f === 'setLimits') return `Set the limits of ${lane(a[0])}: ${pai(a[1])} PAI out, ${pai(a[2])} PAI in, per ${Number(a[3]) / 3600} h. A raise waits the bridge's own delay as well`;
    if (f === 'proposeLane') return `Propose ${lane(a[0])} with peer ${short(a[1])}. It becomes active only after the bridge's lane delay`;
    if (f === 'setGuardian') return `Change the bridge's guardian to ${WHO[a[0].toLowerCase()] || a[0]}`;
    if (f === 'freezeLane') return `Freeze ${lane(a[0])} for good: no new crossings; ones in flight still settle`;
    if (f === 'setEnforcedOptions') return `Set the minimum delivery gas on ${a[0].length} lane setting${a[0].length === 1 ? '' : 's'} (${a[0].map((o) => EID[o.eid] || o.eid).join(', ')})`;
    if (f === 'transferOwnership') return `Move the bridge's ownership (and LayerZero delegate) to ${WHO[a[0].toLowerCase()] || a[0]}`;
    return f;
  } catch { return `Call ${p.executionSelector} on ${WHO[p.target.toLowerCase()] || short(p.target)}`; }
}
// ---------------------------------------------------------------- drawing: data as tables, one line of words at most
const th = (...h) => el('thead', {}, el('tr', {}, h.map((x) => el('th', {}, x))));
const tile = (value, label, cls) => el('div', {}, el('b', { class: cls || '' }, value), el('span', {}, label));
function until(release) {
  const ms = Number(release) * 1000 - (Date.now() + S.skew);
  if (ms <= 0) return 'now';
  const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return h ? `${h} h ${m} min` : `${m} min`;
}
function draw() {
  const c = CHAINS.base, a = S.acct, abi = S.abi?.account;
  const iOwn = same(S.me, a.owner), iRecover = same(S.me, a.recovery);
  const handed = same(a.owner, a.recovery), requested = S.pending.some((t) => t.params.operationType === OWNERSHIP_TRANSFER);
  const bridgeIn = same(S.bridge.base?.owner, ACCOUNT); // steps 3 and 5: the bridge in use is whitelisted in the account and owned by it
  document.dispatchEvent(new CustomEvent('aphandoff', { detail: { requested } }));
  if ($('me')) {
    const roles = [iOwn && 'account owner', iRecover && 'account recovery', ...Object.values(CHAINS).flatMap((x) => [same(S.me, S.bridge[x.key]?.guardian) && `guardian (${x.name})`, same(S.me, S.bridge[x.key]?.owner) && `bridge owner (${x.name})`])].filter(Boolean);
    put($('me'), S.me ? [el('b', {}, WHO[S.me.toLowerCase()] || 'Wallet'), ' ', el('span', { class: 'mono' }, short(S.me)), ' · ', roles.length ? roles.join(' · ') : 'no role: read-only']
      : 'Read-only. Connect the wallet that holds a role (top right) to act.');
  }
  // the numbers that matter, first
  if ($('kpi') && a.owner) {
    const lanes = Object.values(S.bridge).flatMap((b) => b.lanes || []).filter((l) => l.proposed);
    const open = lanes.filter((l) => l.active && !l.frozen).length, frozen = lanes.filter((l) => l.frozen).length;
    const next = S.pending.length ? S.pending.reduce((m, t) => (t.releaseTime < m ? t.releaseTime : m), S.pending[0].releaseTime) : null;
    put($('kpi'),
      tile(WHO[a.owner.toLowerCase()] || short(a.owner), 'owns the governed account', handed ? 'ok' : 'warn'),
      tile(handed ? '7 / 7' : `${3 + (bridgeIn ? 2 : 0) + (requested ? 1 : 0)} / 7`, handed ? 'handoff steps done' : !bridgeIn ? 'handoff: steps 3 and 5 are open (the new bridge)' : requested ? 'handoff: step 7 is next' : 'handoff: step 6 is next (bankon.eth)', handed ? 'ok' : 'warn'),
      tile(String(S.pending.length), S.pending.length === 1 ? 'request waiting' : 'requests waiting', S.pending.length ? 'warn' : 'ok'),
      tile(next === null ? 'none' : until(next), next === null ? 'next release' : Number(next) * 1000 <= Date.now() + S.skew ? 'next release: can be approved' : 'until the next release'),
      tile(`${open} open`, frozen ? `lanes · ${frozen} frozen` : 'lanes · none frozen', frozen ? 'bad' : 'ok'),
      tile(`${a.timelock / 3600} h`, 'timelock on every request'));
  }
  // handoff step 6
  if ($('step6') && a.owner) {
    put($('step6'), handed ? el('span', { class: 'ok' }, '✓ Step 6 and 7 done')
      : requested ? [el('div', { class: 'ok' }, '✓ Step 6 is on chain: bankon.eth has asked for the account.'),
        el('div', {}, el('b', {}, 'Step 7 '), 'is not a wallet step, so there is no button for it here. agent-8004 signs the approval in the vault and relayer K sends it, from the operator\'s machine: ', el('code', {}, 'bloxchain/base-rebind.sh approve'), '. This page ticks it when the account\'s owner reads bankon.eth.'),
        bridgeIn ? null : el('div', { class: 'warn' }, 'Before step 7: the bridge in use (', el('span', { class: 'mono' }, short(DRAW)), ') is not yet whitelisted in the account or owned by it (steps 3 and 5). Done now, agent-8004 signs them. Done after step 7, each needs bankon.eth\'s signature. The request stays pending meanwhile.')]
      : [el('div', { class: 'row' }, el('button', { class: 'primary', disabled: !iRecover, title: iRecover ? '' : 'Only the recovery address (bankon.eth)', on: { click: () => write(c, 'step6out', ACCOUNT, abi, 'transferOwnershipRequest', [], 'ownership request') } }, 'Step 6: request ownership'),
          el('span', { class: 'muted small' }, iRecover ? 'Dry-run first, then your wallet.' : 'Needs bankon.eth.')),
        el('output', { id: 'step6out' }), rawCall(c, ACCOUNT, abi, 'transferOwnershipRequest', [])]);
  }
  // requests waiting for a decision
  if ($('pending')) {
    put($('pending'), S.pendingErr ? el('p', { class: 'bad' }, `Not read: ${S.pendingErr}`)
      : !S.pending.length ? el('p', { class: 'muted' }, 'None.')
      : [el('div', { class: 'table' }, el('table', { class: 'data' }, th('#', 'Call', 'Asked by', 'On', 'Status', 'Release', 'Decide'),
          el('tbody', {}, S.pending.map((t) => {
            const p = t.params, id = t.txId, hand = p.operationType === OWNERSHIP_TRANSFER, out = `req${id}`;
            const released = Number(t.releaseTime) * 1000 <= Date.now() + S.skew;
            const mayApprove = hand ? (iOwn || iRecover) : iOwn, mayCancel = hand ? iRecover : iOwn, need = hand ? 'owner or recovery' : 'account owner';
            return el('tr', {}, el('td', { class: 'num' }, String(id)), el('td', {}, describe(p)), el('td', {}, who(c, p.requester)), el('td', {}, who(c, hand ? ACCOUNT : p.target)),
              el('td', {}, STATUS[Number(t.status)] || String(t.status)),
              el('td', { class: released ? 'ok' : '', title: new Date(Number(t.releaseTime) * 1000).toLocaleString() }, released ? 'released' : `in ${until(t.releaseTime)}`),
              el('td', {}, el('div', { class: 'row' },
                el('button', { class: `mini${released ? ' primary' : ''}`, disabled: !mayApprove || !released, title: !mayApprove ? `Needs the ${need}` : released ? '' : 'Inside the timelock', on: { click: () => write(c, out, ACCOUNT, abi, hand ? 'transferOwnershipDelayedApproval' : 'approveTimeLockExecution', [id], `approve request ${id}`) } }, 'Approve'),
                el('button', { class: 'mini danger', disabled: !mayCancel, title: mayCancel ? '' : `Needs the ${hand ? 'recovery address' : need}`, on: { click: () => write(c, out, ACCOUNT, abi, hand ? 'transferOwnershipCancellation' : 'cancelTimeLockExecution', [id], `cancel request ${id}`) } }, 'Cancel'))));
          })))),
        S.pending.map((t) => el('output', { id: `req${t.txId}` })),
        el('p', { class: 'muted small' }, 'Decided by ', who(c, a.owner), ', the account\'s owner. A handover is approved by owner or recovery and cancelled by recovery.')]);
  }
  // the brake: one row per lane
  if ($('brake')) {
    const rows = [], outs = [];
    for (const x of Object.values(CHAINS)) {
      const b = S.bridge[x.key] || {};
      if (b.err || !b.lanes) { rows.push(el('tr', {}, el('td', {}, x.name), el('td', { colspan: '7', class: 'bad' }, `not read${b.err ? `: ${b.err}` : ''}`))); continue; }
      const may = same(S.me, b.guardian) || same(S.me, b.owner);
      for (const l of b.lanes) {
        const out = `brk-${x.key}-${l.eid}`, io = `brk-o-${x.key}-${l.eid}`, ii = `brk-i-${x.key}-${l.eid}`; outs.push(el('output', { id: out }));
        const state = !l.proposed ? ['not set up', 'muted'] : l.frozen ? ['frozen', 'bad'] : l.active ? ['open', 'ok'] : ['proposed', 'muted'];
        const live = l.active && !l.frozen;
        const amounts = () => { try { return [parseUnits(($(io).value || '0').trim(), 18), parseUnits(($(ii).value || '0').trim(), 18)]; } catch { return null; } };
        rows.push(el('tr', {}, el('td', {}, x.name), el('td', {}, `→ ${EID[l.eid]}`), el('td', { class: state[1] }, state[0]),
          el('td', { class: 'num' }, l.proposed ? pai(l.out) : '—'), el('td', { class: 'num' }, l.proposed ? pai(l.in) : '—'), el('td', { class: 'num' }, l.proposed && l.window ? `${l.window / 3600} h` : '—'),
          el('td', {}, live ? el('div', { class: 'row' },
            el('input', { id: io, value: formatUnits(l.out, 18), inputmode: 'decimal', size: 6, 'aria-label': `New outbound limit, ${x.name} to ${EID[l.eid]}, PAI` }),
            el('input', { id: ii, value: formatUnits(l.in, 18), inputmode: 'decimal', size: 6, 'aria-label': `New inbound limit, ${x.name} to ${EID[l.eid]}, PAI` }),
            el('button', { class: 'mini', disabled: !may, title: may ? 'New out and in limits, PAI. Lower only.' : 'Needs the bridge\'s owner or guardian', on: { click: () => {
              const v = amounts(); if (!v) return say(out, 'e', '✗ Enter both limits as numbers of PAI.');
              if (v[0] > l.out || v[1] > l.in) return say(out, 'e', '✗ The brake only lowers limits. A raise is a governed request.');
              if (v[0] === l.out && v[1] === l.in) return say(out, 'e', '✗ Those are the limits in force.');
              write(x, out, DRAW, DRAW_ABI, 'lowerLimits', [l.eid, v[0], v[1]], `lower limits, ${x.name} → ${EID[l.eid]}`);
            } } }, 'Lower')) : '—'),
          el('td', {}, live ? el('button', { class: 'mini danger', disabled: !may, title: may ? 'One way: it cannot be undone' : 'Needs the bridge\'s owner or guardian', on: { click: () => {
            if (S.armed !== out) { S.armed = out; draw(); return say(out, '', `Press "Confirm freeze" to freeze ${x.name} → ${EID[l.eid]} for good. No new crossings, ever; ones in flight still settle.`); }
            S.armed = null; write(x, out, DRAW, DRAW_ABI, 'freezeLane', [l.eid], `freeze ${x.name} → ${EID[l.eid]}`);
          } } }, S.armed === out ? 'Confirm freeze' : 'Freeze') : '—')));
      }
    }
    put($('brake'), el('div', { class: 'table' }, el('table', { class: 'data' }, th('Bridge on', 'Lane', 'State', 'Out, PAI', 'In, PAI', 'Per', 'New out / in', 'Freeze'), el('tbody', {}, rows))), outs,
      el('p', { class: 'muted small' }, 'Guardian or owner, at once, no timelock. Lower only; a freeze is one way.'));
  }
  Object.keys(S.out).forEach(showOut);
}

// ---------------------------------------------------------------- the operator's open items (built from the roadmap)
// The OVERLORD protocol: the list is not on the site. After a login333 sign-in the page asks the sign-in server for it
// with the session token; the server recognises the wallet again, there, and answers only at the OVERLORD rung (7) or
// above (agent/src/login-wire.ts, GET /login333/overlord/todo). The check on this page only decides what to show.
const isOverlord = () => { const r = window.APLogin?.state?.()?.rung; return !!r && (Number(r.rank) >= 7 || /OVERLORD|MASTERMIND/i.test(r.label || '')); };
let todoLoaded = false;
async function todo() {
  const box = $('todo'); if (!box) return;
  if (!isOverlord()) {
    todoLoaded = false;
    return put(box, el('span', { class: 'tag lock' }, 'OVERLORD only'), ' ', window.APLogin?.state?.() ? 'This sign-in is not recognised as OVERLORD.' : 'Sign in as OVERLORD (top right) to open the list here.');
  }
  if (todoLoaded) return;
  try {
    const st = window.APLogin.state();
    const res = await fetch(window.APLogin.base + '/overlord/todo', { headers: { authorization: 'Bearer ' + st.token }, cache: 'no-store' });
    if (res.status === 401 || res.status === 403) { todoLoaded = false; return put(box, el('span', { class: 'tag lock' }, 'OVERLORD only'), ' The sign-in server did not recognise this session as OVERLORD. Sign in again.'); }
    if (!res.ok) throw new Error('status ' + res.status);
    const j = await res.json();
    const mine = j.items.filter((it) => it.yours).length, groups = new Map();
    for (const it of j.items) { if (!groups.has(it.section)) groups.set(it.section, []); groups.get(it.section).push(it); }
    todoLoaded = true;
    put(box, el('details', {}, el('summary', {}, `Open items: ${j.items.length}, ${mine} yours`), el('div', {},
      [...groups].map(([name, items]) => el('div', {}, el('h3', {}, name), el('ul', {}, items.map((it) => { const li = el('li', {}); li.innerHTML = it.html; if (it.yours) li.prepend(el('span', { class: 'tag lock' }, 'yours'), ' '); return li; })))))));
  } catch (e) { box.textContent = 'Not loaded: the sign-in server did not answer.'; }
}

// ---------------------------------------------------------------- live deployments waiting for bankon.eth
// The handoff (deploy/OVERLORD_HANDOFF.md) as requests waiting: one per prepared deployment, one row per step. Like the
// open items it is operator-only, so it is not in the site's files: the page asks the server gate for it with the
// session token (/overlord/gate.php?f=handoff.json; the gate asks the sign-in server and answers only at the OVERLORD
// rung). Each step's state is then read here from the chains named in the file. Nothing in this section sends a
// transaction: a step's button only moves the wallet to the step's chain, after the choice popup, and the signature
// itself is given in the deployer.
const H = { state: 'idle', data: null, checks: {}, readAt: 0 };
const rpcCall = (url, method, params) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  .then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error.message); return j.result; });
/** One step's check against the chains. true = done, false = not done, null = could not be read. Exported for the tests. */
export async function checkStep(check, target, rpc, call = rpcCall) {
  if (!check) return null;
  const url = (id) => rpc[id]?.[1];
  try {
    if (check.kind === 'code') {
      const ids = check.all || check.any, got = await Promise.all(ids.map((id) => call(url(id), 'eth_getCode', [target, 'latest']).then((x) => x.length > 2, () => null)));
      if (check.any) return got.some((x) => x === true) ? true : got.some((x) => x === null) ? null : false;
      return got.every((x) => x === true) ? true : got.some((x) => x === null) ? null : false;
    }
    if (check.kind === 'call') {
      const out = await call(url(check.chain), 'eth_call', [{ to: check.to || target, data: check.data }, 'latest']);
      if (!out || out === '0x') return false; // no contract there yet
      if (check.expect === 'nonzero') return BigInt(out) !== 0n;
      if (check.expect === 'target') return BigInt(out) === BigInt(target);
      return out.toLowerCase() === check.expect.toLowerCase();
    }
  } catch { return null; }
  return null;
}
/** done | next | waits | manual, per step, in order: the first step that is not done is the next one. Exported for the tests. */
export function stepStates(steps, results) {
  let open = null;
  return steps.map((st, i) => {
    const done = !!st.done || results[i] === true;
    if (done) return 'done';
    if (open === null) { open = st.n; return 'next'; }
    return 'waits';
  });
}
async function readHandoff() {
  if (!H.data) return;
  for (const r of H.data.requests) H.checks[r.id] = await Promise.all(r.steps.map((st) => (st.done ? true : checkStep(st.check, r.target, H.data.rpc))));
  H.readAt = Date.now(); drawHandoff();
}
async function handoff() {
  const box = $('handoff-req'); if (!box) return;
  if (!isOverlord()) { H.state = 'idle'; H.data = null; return put(box); }
  if (H.state === 'loading' || H.state === 'ok') return;
  H.state = 'loading'; drawHandoff();
  try {
    const res = await fetch('/overlord/gate.php?f=handoff.json', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(window.APLogin.state().token), cache: 'no-store' });
    const isJson = (res.headers.get('content-type') || '').includes('json');
    if (res.status === 200 && isJson) { H.data = await res.json(); H.state = 'ok'; drawHandoff(); return readHandoff(); }
    H.state = (res.status === 401 || res.status === 403) && isJson ? 'refused' : 'absent';
  } catch { H.state = 'absent'; }
  drawHandoff();
}
function drawHandoff() {
  const box = $('handoff-req'); if (!box) return;
  const head = el('h3', {}, 'Live deployments waiting for bankon.eth');
  if (H.state === 'loading') return put(box, head, el('p', { class: 'muted' }, 'Asking the server gate…'));
  if (H.state === 'refused') return put(box, head, el('p', {}, el('span', { class: 'tag lock' }, 'OVERLORD only'), ' The server gate did not recognise this session as OVERLORD. Sign in again.'));
  if (H.state === 'absent') return put(box, head, el('p', { class: 'muted' }, 'Not loaded: the handoff is served by the server gate on this host (/overlord/), and it did not answer with it. It is not kept in the site\'s public files.'));
  if (H.state !== 'ok' || !H.data) return put(box);
  const D = H.data, name = (id) => D.rpc[id]?.[0] || `chain ${id}`;
  const signer = (st) => (/^0x[0-9a-fA-F]{40}$/.test(st.signer) ? [WHO[st.signer.toLowerCase()] || 'wallet', ' ', el('span', { class: 'mono' }, short(st.signer))] : st.signerNote || st.signer);
  const blocks = D.requests.map((r) => {
    const res = H.checks[r.id] || [], states = stepStates(r.steps, res), left = states.filter((x) => x !== 'done').length;
    const rows = r.steps.map((st, i) => {
      const s = states[i], unread = !st.done && st.check && res[i] === null, mine = /^0x[0-9a-fA-F]{40}$/.test(st.signer) && same(S.me, st.signer);
      const status = s === 'done' ? ['ok', st.done ? ['✓ done ', st.done.link ? el('a', { href: st.done.link, target: '_blank', rel: 'noopener' }, 'transaction') : null, st.done.note ? el('div', { class: 'muted small' }, st.done.note) : null] : '✓ read on chain']
        : unread ? ['muted', H.readAt ? 'not read' : 'reading…'] : s === 'next' ? ['warn', st.check ? 'waiting: next' : 'waiting: next (not readable from a chain)'] : ['muted', 'waits on the steps before it'];
      const out = `ho-${r.id}-${st.n}`;
      const act = s !== 'next' ? null
        : st.where === 'deployer' && st.chain ? el('div', { class: 'row' },
          el('button', { class: 'mini primary', type: 'button', disabled: !mine, title: mine ? '' : `Needs ${typeof signer(st) === 'string' ? signer(st) : 'bankon.eth'}`,
            on: { click: async () => { const c = D.rpc[st.chain]; const ok = await ensureChain({ id: Number(st.chain), name: c[0], rpc: c[1], native: { name: c[2], symbol: c[2], decimals: 18 } });
              say(out, ok ? 'o' : '', ...(ok ? [`✓ Wallet on ${c[0]}. `, el('a', { class: 'cta', href: '/overlord/' }, 'Open the deployer'), ' to confirm and sign this step.'] : [`Not connected to ${c[0]}. Nothing was changed.`])); } } }, `Connect to ${name(st.chain)}`))
          : el('span', { class: 'muted small' }, st.where === 'deployer' ? ['One chain at a time, in ', el('a', { href: '/overlord/' }, 'the deployer')] : `Signed in ${st.where}`);
      return [el('tr', {}, el('td', { class: 'num' }, String(st.n)), el('td', {}, st.what, el('div', { class: 'muted small' }, `Undo: ${st.undo}`)), el('td', {}, signer(st)),
        el('td', {}, st.chain ? name(st.chain) : st.check?.all ? st.check.all.map(name).join(', ') : '—'), el('td', { class: status[0] }, status[1]), el('td', {}, act)),
        s === 'next' ? el('tr', {}, el('td', { colspan: '6' }, el('output', { id: out }))) : null];
    });
    return [el('p', {}, el('b', {}, r.title), ' ', el('span', { class: left ? 'warn' : 'ok' }, left ? `${left} of ${r.steps.length} steps waiting` : 'all steps done'),
      el('div', { class: 'muted small' }, `Asks ${r.asks} · goes to `, el('span', { class: 'mono' }, r.target), ` · ${r.ready}`)),
      el('div', { class: 'table' }, el('table', { class: 'data' }, th('#', 'Step', 'Who signs', 'On', 'Status', 'Decide'), el('tbody', {}, rows)))];
  });
  put(box, head, blocks,
    D.notPrepared?.length ? el('p', { class: 'muted small' }, 'Not prepared, so not waiting on a signature yet: ', D.notPrepared.map((x) => `${x.title} (${x.why})`).join(' · '), '.') : null,
    el('p', { class: 'muted small' }, `A live deployment is bankon.eth's signature, given in the deployer after its own confirmation. This list sends nothing. States read from the chains${H.readAt ? ` at ${new Date(H.readAt).toLocaleTimeString()}` : ''}; record of ${D.updated}.`));
  Object.keys(S.out).filter((k) => k.startsWith('ho-')).forEach(showOut);
}

// ---------------------------------------------------------------- start
function setMe(d) { S.me = d?.address ? getAddress(d.address) : null; S.provider = d?.provider || window.APLogin?.provider?.() || null; draw(); }
// ── after the testnet handoff: the move to mainnet, one row per tool ─────────────────────────────────────────────────
// Each row says what a live chain shows today (read here) and what the repository's own records say is still missing
// (deploy/OVERLORD_HANDOFF.md, bridge/drawbridge/AUDIT.md, contracts/inft4/audit.json). A row opens the deployer only
// when its contract has an artifact, a salt and a rehearsal. A live deployment is bankon.eth's signature, in the
// deployer, after its confirmation there; nothing on this page sends one.
const CREATE3D = '0xa5A2581d564248801cc5e06DbB764c99c170320A', NAME_REGISTRY = '0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888';
const MAINNETS = { eth: ['Ethereum', 'https://ethereum-rpc.publicnode.com'], base: ['Base', 'https://mainnet.base.org'], hedera: ['Hedera', 'https://mainnet.hashio.io/api'] };
const M = { read: false, code: {} };
const hasCode = (rpc, a) => fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [a, 'latest'] }) }).then((r) => r.json()).then((j) => (j.result ? j.result.length > 2 : null)).catch(() => null);
async function readMainnet() {
  const jobs = Object.entries(MAINNETS).map(([k, v]) => hasCode(v[1], CREATE3D).then((x) => { M.code['f:' + k] = x; }));
  jobs.push(hasCode(MAINNETS.eth[1], NAME_REGISTRY).then((x) => { M.code.names = x; }));
  // is the gated deployer on this host, and does it open for this session? Asked of the server; it decides
  const tok = window.APLogin?.state?.().token;
  if (tok) jobs.push(fetch('/overlord/gate.php?f=deploy.html', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'token=' + encodeURIComponent(tok) })
    .then((r) => { M.deployer = r.status === 200 ? 'open' : r.status === 401 || r.status === 403 && (r.headers.get('content-type') || '').includes('json') ? 'refused' : 'absent'; }).catch(() => { M.deployer = 'absent'; }));
  await Promise.all(jobs); M.read = true; drawMainnet();
}
function drawMainnet() {
  const box = $('mainnet'); if (!box) return;
  const yn = (x) => (x === null || x === undefined ? 'not read' : x ? 'yes' : 'no');
  const rail = Object.entries(MAINNETS).map(([k, v]) => `${v[0]}: ${yn(M.code['f:' + k])}`).join(' · ');
  const doc = (href, text) => el('a', { href }, text);
  const rows = [
    { n: 8, tool: 'Names', what: 'NameRegistry for bankon.eth names, on Ethereum', state: M.code.names ? ['ok', 'LIVE on Ethereum'] : ['warn', 'prepared: awaits bankon.eth in the deployer'],
      left: M.code.names ? 'Set prices and payee, open the sale, point bankon.eth at it, then put the address on the Names page.' : 'Artifact, salt and a 135-check fork rehearsal exist. bankon.eth is renewed to 2030-01-20. Before it: deploy a testnet copy first.',
      act: M.deployer === 'open' ? el('a', { class: 'cta', href: '/overlord/' }, 'Open the deployer') : el('span', { class: 'muted small' }, !M.read ? 'checking…' : M.deployer === 'refused' ? 'The deployer did not recognise this session as OVERLORD.' : 'The deployer is built and gated on the server, but not uploaded to this host yet.'), ref: el('span', { class: 'muted' }, 'Its steps are under Requests waiting, above.') },
    { n: 9, tool: 'Bridge', what: 'Drawbridge, Troll, Treasury and PAI, on Base and Hedera', state: ['bad', 'not prepared'],
      left: 'Its own review says an independent audit is still needed before mainnet, and that the LayerZero libraries and verifiers must be pinned (finding 2, open). No mainnet salts, artifact or fork rehearsal yet.' + (M.code['f:hedera'] === false ? ' Create3d is not on Hedera mainnet: it is placed first.' : ''),
      act: null, ref: doc('../docs/bridge/drawbridge/AUDIT.html', 'bridge review') },
    { n: 10, tool: 'iNFT', what: 'the iNFT4 suite (iNFT_7857, Fee, Agency)', state: ['bad', 'not cleared'],
      left: 'contracts/inft4/audit.json reads cleared: false, with blockers B1 to B5 listed. The vanity salts are valid for bankon.eth as deployer only.',
      act: null, ref: doc('../docs/contracts/inft4/AUDIT.html', 'iNFT4 audit') },
    { n: 11, tool: 'THOT', what: 'THOT_v1, deployed with the iNFT4 suite', state: ['bad', 'not cleared'],
      left: 'Same suite, same blockers as step 10. The pillar role is granted by bankon.eth after the deploy.',
      act: null, ref: doc('../docs/contracts/inft4/AUDIT.html', 'iNFT4 audit') },
    { n: 12, tool: 'The site', what: 'each tool\'s page says LIVE and uses its mainnet address', state: ['muted', 'after each row above'],
      left: 'One tool at a time, when its row is done: the address goes into the page\'s configuration, the Testnet label goes, and one real use is read back from the chain.',
      act: null, ref: null },
  ];
  put(box,
    el('p', { class: 'muted small' }, 'Steps 8 to 12 follow the testnet handoff. Each deployment is one confirmation and one signature by bankon.eth in the deployer; nothing on this page sends a transaction. The deployment rail (Create3d) is present on: ', M.read ? rail : 'reading…'),
    el('div', { class: 'table' }, el('table', { class: 'data' }, th('#', 'Tool', 'State', 'What is left', ''),
      el('tbody', {}, rows.map((r) => el('tr', {}, el('td', { class: 'num' }, String(r.n)), el('td', {}, el('b', {}, r.tool), el('div', { class: 'muted small' }, r.what)),
        el('td', { class: r.state[0] }, r.state[1]), el('td', { class: 'small' }, r.left, r.ref ? [' ', r.ref] : null), el('td', {}, r.act)))))));
}
// ── the doorway ──────────────────────────────────────────────────────────────────────────────────────────────────
// Until the sign-in is recognised as OVERLORD the page is the site's header and footer and one door: a CONNECT button.
// Nothing of the console is drawn or read before that. The button has two states: up (not connected) and down (held
// down while a wallet is connected; pressing it again lets go, which is the clean exit of ap-login.js).
let started = false, timers = [];
async function start() {
  if (started) return; started = true;
  if (!S.abi) { try { S.abi = await (await fetch('../hitl-abi.json')).json(); } catch (e) { return say('acct', 'e', `Could not load the account's ABI: ${explain(e)}`); } }
  todo(); handoff(); drawMainnet(); readMainnet();
  await refresh();
  timers = [setInterval(refresh, 30000), setInterval(readHandoff, 120000),
    setInterval(() => { if ($('pending') && S.pending.length && !$('pending').contains(document.activeElement)) draw(); }, 60000)]; // the countdowns
}
function stop() { timers.forEach(clearInterval); timers = []; started = false; }
function door(note, bad) {
  const st = window.APLogin?.state?.(), inside = isOverlord(), b = $('ov-connect');
  $('ov-door').hidden = inside; $('ov-in').hidden = !inside;
  if (inside) return start();
  stop();
  b.setAttribute('aria-pressed', String(!!st)); b.removeAttribute('aria-busy');
  $('ov-connect-t').textContent = st ? short(st.address) : 'CONNECT';
  b.title = st ? 'Connected. Press to let go: sign out and disconnect.' : 'Connect a wallet and sign a free message';
  const say0 = note || (st ? (st.unverified ? 'Connected with the address only, so no rung is given. Press the button to let go, then connect and sign.' : 'This wallet is not recognised as OVERLORD. Press the button to let go and try another.') : 'Sign a free message. Nothing is sent.');
  $('ov-say').textContent = say0; $('ov-say').className = 'door-say' + (bad || (st && !note) ? ' bad' : '');
}
$('ov-connect').addEventListener('click', async () => {
  const L = window.APLogin, b = $('ov-connect');
  if (!L) return door('The sign-in did not load. Reload the page.', true);
  if (b.getAttribute('aria-busy') === 'true') return;
  if (L.state()) { b.setAttribute('aria-busy', 'true'); await L.cleanExit({ reload: false }).catch(() => {}); return door(); }
  if (!window.ethereum) { document.querySelector('#ap-login button')?.click(); return door('No wallet in this browser. Choose a way to connect at the top right.'); }
  b.setAttribute('aria-busy', 'true'); b.setAttribute('aria-pressed', 'true'); $('ov-connect-t').textContent = 'SIGN…';
  $('ov-say').textContent = 'Approve the connection, then sign the message in your wallet.'; $('ov-say').className = 'door-say';
  try { await L.signIn(window.ethereum, 'your wallet'); door(); }
  catch (e) { door(`Not connected: ${explain(e)}`, true); }
});
document.addEventListener('aplogin', (e) => { setMe(e.detail); door(); if (started) { todo(); handoff(); drawHandoff(); } });
{ const st = window.APLogin?.state?.(); if (st?.address) { S.me = getAddress(st.address); S.provider = window.APLogin.provider?.() || null; } door(); }
