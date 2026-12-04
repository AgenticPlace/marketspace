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
 *   Brake            DrawbridgeV2.lowerLimits(eid, out, in)         owner or guardian (bridge/drawbridge/src/drawbridge.sol:188)
 *                    DrawbridgeV2.freezeLane(eid)                   owner or guardian, ONE WAY (drawbridge.sol:152)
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
const DRAW = '0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39';
const WHO = {
  '0x10f7ee226b16bea7f365dc1edef159fc1957d169': 'bankon.eth',
  '0x80040c8c06b886654bcc48fff648514b7a2dc9f0': 'agent-8004',
  '0xb10cb75df2287a56a2811f7fdb196e7860463f80': 'relayer K',
  [ACCOUNT.toLowerCase()]: 'the governed account',
  [DRAW.toLowerCase()]: 'DrawbridgeV2',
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

const S = { out: {}, me: null, provider: null, abi: null, acct: {}, pending: [], pendingErr: '', bridge: {}, now: Date.now(), skew: 0 };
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
async function ensureChain(c) {
  if (!S.provider) { log('connect a wallet first (top right)', 'e'); return false; }
  const want = `0x${c.chain.id.toString(16)}`;
  try {
    if ((await S.provider.request({ method: 'eth_chainId' })) === want) return true;
    await S.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] });
    return true;
  } catch (e) {
    if (e?.code === 4902) {
      try {
        await S.provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: want, chainName: c.name, rpcUrls: [c.chain.rpcUrls.default.http[0]], nativeCurrency: c.chain.nativeCurrency, blockExplorerUrls: [c.addr.replace(/address\/$/, '')] }] });
        return true;
      } catch (e2) { log(`could not add ${c.name}: ${explain(e2)}`, 'e'); return false; }
    }
    log(`switch your wallet to ${c.name}: ${explain(e)}`, 'e'); return false;
  }
}
async function write(c, out, address, abi, functionName, args, label) {
  if (!S.me) return say(out, 'e', 'Connect a wallet first (top right).');
  say(out, '', `Checking ${label} with a dry run…`);
  let request;
  try { ({ request } = await c.pub.simulateContract({ address, abi, functionName, args, account: S.me })); }
  catch (e) { log(`${label} not sent: ${explain(e)}`, 'e'); return say(out, 'e', `✗ Not sent: ${explain(e)}. Nothing was spent.`); }
  if (!(await ensureChain(c))) return say(out, 'e', `✗ Not sent: switch your wallet to ${c.name}.`);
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
function countdown(release) {
  const ms = Number(release) * 1000 - (Date.now() + S.skew);
  if (ms <= 0) return 'released: it can be approved now';
  const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return `releases in ${h} h ${m} min (${new Date(Number(release) * 1000).toLocaleString()})`;
}

// ---------------------------------------------------------------- drawing
function draw() {
  const c = CHAINS.base, a = S.acct, abi = S.abi?.account;
  const iOwn = same(S.me, a.owner), iRecover = same(S.me, a.recovery);
  if ($('me')) {
    const roles = [iOwn && 'owner of the governed account', iRecover && 'its recovery address', ...Object.values(CHAINS).flatMap((x) => [same(S.me, S.bridge[x.key]?.guardian) && `guardian of the bridge on ${x.name}`, same(S.me, S.bridge[x.key]?.owner) && `owner of the bridge on ${x.name}`])].filter(Boolean);
    put($('me'), S.me ? el('span', {}, 'Connected as ', el('b', {}, WHO[S.me.toLowerCase()] || 'a wallet'), ' ', el('span', { class: 'mono' }, short(S.me)), roles.length ? `: ${roles.join(', ')}.` : ': this wallet holds no role here, so every button stays off. You can still read everything.')
      : 'Not connected. Anyone can read this page; connect the wallet that holds a role (top right) to act.');
  }
  // handoff step 6
  if ($('step6') && a.owner) {
    const done = same(a.owner, a.recovery), requested = S.pending.some((t) => t.params.operationType === OWNERSHIP_TRANSFER);
    put($('step6'), 
      done ? el('p', { class: 'ok' }, '✓ Done: bankon.eth owns the governed account.')
        : requested ? el('p', { class: 'ok' }, '✓ Requested. Step 7 is next: agent-8004 approves it at once through relayer K. It is listed under pending requests below.')
        : [el('p', {}, 'The account is owned by ', who(c, a.owner), ' until this is done. The request comes from the recovery address, ', who(c, a.recovery), '.'),
          el('div', { class: 'row' }, el('button', { class: 'primary', disabled: !iRecover, title: iRecover ? '' : 'Only the recovery address (bankon.eth) can request it', on: { click: () => write(c, 'step6out', ACCOUNT, abi, 'transferOwnershipRequest', [], 'ownership request') } }, 'Request the account\'s ownership'),
            !iRecover ? el('span', { class: 'muted small' }, 'Connect bankon.eth to enable this.') : null),
          el('output', { id: 'step6out' }),
          rawCall(c, ACCOUNT, abi, 'transferOwnershipRequest', [])]);
  }
  // pending governed requests
  if ($('pending')) {
    put($('pending'), S.pendingErr ? el('p', { class: 'bad' }, `Could not read the requests: ${S.pendingErr}`)
      : !S.pending.length ? el('p', { class: 'muted' }, 'Nothing is waiting. A rule change requested by agent-8004 appears here for 24 hours before it can be approved.')
      : S.pending.map((t) => {
        const p = t.params, id = t.txId, hand = p.operationType === OWNERSHIP_TRANSFER, out = `req${id}`;
        const released = Number(t.releaseTime) * 1000 <= Date.now() + S.skew;
        const mayApprove = hand ? (iOwn || iRecover) : iOwn, mayCancel = hand ? iRecover : iOwn;
        return el('div', { class: 'duty' },
          el('h3', {}, `Request ${id}: ${describe(p)}`),
          el('div', { class: 'who' }, 'Asked by ', who(c, p.requester), ' · on ', who(c, hand ? ACCOUNT : p.target), ` · ${STATUS[Number(t.status)] || t.status} · ${countdown(t.releaseTime)}`),
          el('div', { class: 'row' },
            el('button', { class: released ? 'primary' : '', disabled: !mayApprove || !released, title: !mayApprove ? `Only ${hand ? 'the owner or recovery' : 'the account\'s owner'} can approve` : released ? '' : 'Still inside the timelock', on: { click: () => write(c, out, ACCOUNT, abi, hand ? 'transferOwnershipDelayedApproval' : 'approveTimeLockExecution', [id], `approve request ${id}`) } }, released ? 'Approve' : 'Approve (after the timelock)'),
            el('button', { class: 'danger', disabled: !mayCancel, title: mayCancel ? '' : `Only ${hand ? 'the recovery address' : 'the account\'s owner'} can cancel`, on: { click: () => write(c, out, ACCOUNT, abi, hand ? 'transferOwnershipCancellation' : 'cancelTimeLockExecution', [id], `cancel request ${id}`) } }, 'Cancel'),
            !mayApprove && !mayCancel ? el('span', { class: 'muted small' }, hand ? 'Recovery (bankon.eth) can cancel; owner or recovery can approve after the timelock.' : ['Only the account\'s owner, ', who(c, a.owner), ', can decide this.']) : null),
          el('output', { id: out }),
          rawCall(c, ACCOUNT, abi, hand ? 'transferOwnershipDelayedApproval' : 'approveTimeLockExecution', [id]));
      }));
  }
  // the brake
  if ($('brake')) {
    put($('brake'), Object.values(CHAINS).map((x) => {
      const b = S.bridge[x.key] || {};
      if (b.err || !b.lanes) return el('p', { class: 'bad' }, `${x.name}: could not read the bridge${b.err ? ` (${b.err})` : ''}.`);
      const may = same(S.me, b.guardian) || same(S.me, b.owner);
      return el('div', {}, el('h3', {}, `The bridge on ${x.name}`),
        el('p', { class: 'muted small' }, 'Owner ', who(x, b.owner), ' · guardian ', who(x, b.guardian), may ? ' · your wallet may use the brake here.' : ' · the brake here is off for your wallet.'),
        b.lanes.map((l) => {
          const out = `brk-${x.key}-${l.eid}`, io = `brk-o-${x.key}-${l.eid}`, ii = `brk-i-${x.key}-${l.eid}`, fz = `brk-f-${x.key}-${l.eid}`;
          const state = !l.proposed ? 'not set up' : l.frozen ? 'frozen' : l.active ? 'active' : 'proposed, not active';
          const amounts = () => { try { return [parseUnits(($(io).value || '0').trim(), 18), parseUnits(($(ii).value || '0').trim(), 18)]; } catch { return null; } };
          return el('div', { class: 'duty' },
            el('h3', {}, `Lane to ${EID[l.eid]}: ${state}`),
            el('div', { class: 'who' }, l.proposed ? `Limits now: ${pai(l.out)} PAI out, ${pai(l.in)} PAI in, per ${l.window / 3600} h` : 'No lane to this chain has been proposed.'),
            l.active && !l.frozen ? [
              el('div', { class: 'row' },
                el('label', { class: 'small' }, 'Out ', el('input', { id: io, value: formatUnits(l.out, 18), inputmode: 'decimal', size: 9, 'aria-label': 'New outbound limit in PAI' })),
                el('label', { class: 'small' }, 'In ', el('input', { id: ii, value: formatUnits(l.in, 18), inputmode: 'decimal', size: 9, 'aria-label': 'New inbound limit in PAI' })),
                el('button', { disabled: !may, title: may ? '' : 'Only the bridge\'s owner or guardian', on: { click: () => {
                  const v = amounts(); if (!v) return say(out, 'e', '✗ Enter the two limits as numbers of PAI.');
                  if (v[0] > l.out || v[1] > l.in) return say(out, 'e', '✗ The brake can only lower limits. Raising them is a governed request with a delay.');
                  if (v[0] === l.out && v[1] === l.in) return say(out, 'e', '✗ These are the limits already in force.');
                  write(x, out, DRAW, DRAW_ABI, 'lowerLimits', [l.eid, v[0], v[1]], `lower limits to ${EID[l.eid]}`);
                } } }, 'Lower the limits')),
              el('div', { class: 'row' },
                el('label', { class: 'small' }, 'Type FREEZE ', el('input', { id: fz, size: 8, autocomplete: 'off', 'aria-label': 'Type FREEZE to confirm' })),
                el('button', { class: 'danger', disabled: !may, title: may ? '' : 'Only the bridge\'s owner or guardian', on: { click: () => {
                  if (($(fz).value || '').trim() !== 'FREEZE') return say(out, 'e', '✗ Type FREEZE in the box to confirm. A freeze cannot be undone.');
                  write(x, out, DRAW, DRAW_ABI, 'freezeLane', [l.eid], `freeze the lane to ${EID[l.eid]}`);
                } } }, 'Freeze this lane for good'),
                el('span', { class: 'muted small' }, 'One way: no new crossings, ever. Crossings already in flight still settle.')),
              el('output', { id: out })] : null);
        }));
    }));
  }
  Object.keys(S.out).forEach(showOut);
}

// ---------------------------------------------------------------- the operator's open items (built from the roadmap)
async function todo() {
  const box = $('todo'); if (!box) return;
  try {
    const j = await (await fetch('todo.json', { cache: 'no-cache' })).json();
    const groups = new Map();
    for (const it of j.items) { if (!groups.has(it.section)) groups.set(it.section, []); groups.get(it.section).push(it); }
    box.replaceChildren(...[...groups].map(([name, items]) => el('div', {}, el('h3', {}, name), el('ul', {}, items.map((it) => { const li = el('li', {}); li.innerHTML = it.html; if (it.yours) li.prepend(el('span', { class: 'tag lock' }, 'yours')); return li; })))));
  } catch (e) { box.textContent = 'Could not load the list. It is in the roadmap.'; }
}

// ---------------------------------------------------------------- start
function setMe(d) { S.me = d?.address ? getAddress(d.address) : null; S.provider = d?.provider || window.APLogin?.provider?.() || null; draw(); }
document.addEventListener('aplogin', (e) => setMe(e.detail));
(async () => {
  try { S.abi = await (await fetch('../hitl-abi.json')).json(); } catch (e) { return say('acct', 'e', `Could not load the account's ABI: ${explain(e)}`); }
  const st = window.APLogin?.state?.(); if (st?.address) { S.me = getAddress(st.address); S.provider = window.APLogin.provider?.() || null; }
  todo();
  await refresh();
  setInterval(refresh, 30000);
  setInterval(() => { if ($('pending') && S.pending.length && !$('pending').contains(document.activeElement)) draw(); }, 60000); // the countdowns
})();
