/* drawbridge-cross.js: the crossing desk on the Drawbridge page (www/drawbridge.html). New work, 2026-12-04.
 *
 * A signed-in wallet on Base Sepolia crosses USDC to a Hedera (or 0G) account, the same three calls the agent's signer
 * builds (agent/src/bridge.ts buildBridgeTxs), each simulated with eth_call before the wallet is asked:
 *   1. USDC.approve(CreditWell, amount)         exactly the amount, never unlimited; skipped if the allowance covers it
 *   2. CreditWell.deposit(amount, you)          USDC in, PAI out 1:1 (PAI has 18 decimals: × 1e12)
 *   3. DrawbridgeV2.raise(dstEid, to, pai, opt) burns your PAI (no PAI approval: the bridge is PAI's minter), sends the
 *                                               LayerZero message; value = LayerZero fee + toll, and raise refunds the excess
 * Quote: the LayerZero fee comes from EndpointV2.quote with a payload of the exact shape raise sends (the id does not
 * change its length, so the fee is exact). The toll is the Troll's: (raise's gas + 42,000) × gas price × φ
 * (troll.sol:43, drawbridge.sol:172), estimated and padded; whatever is not used comes back in the same transaction.
 * Also: PAI → USDC (CreditWell.redeem), your recent crossings (GateOpened events), and any crossing by id with the
 * reclaim (slam) once it is 30 days old and still open (drawbridge.sol:258-268).
 *
 * No key here: the wallet signs. Local testing only: ?rpc=http://127.0.0.1:<port>&draw=0x…&well=0x… (the overrides are
 * accepted only with a local RPC, so a link can't point the page at someone else's contracts).
 * Library: viem 2.58.8, pinned on esm.sh (as www/hitl.js).
 */
import {
  createPublicClient, createWalletClient, custom, http, parseAbi, parseUnits, formatUnits, formatEther, getAddress, isAddress,
  encodeAbiParameters, encodeFunctionData, decodeEventLog, keccak256, toHex, pad, BaseError, ContractFunctionRevertedError,
} from 'https://esm.sh/viem@2.58.8';
import { baseSepolia } from 'https://esm.sh/viem@2.58.8/chains';

// ---------------------------------------------------------------- config (bridge/drawbridge/config/testnet.json, agent/policy.json)
const CFG = {
  chainId: 84532,
  rpc: 'https://sepolia.base.org',
  explorer: 'https://sepolia.basescan.org',
  lzscan: 'https://testnet.layerzeroscan.com',
  usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  well: '0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d', // predicted (Create3d), agent/policy.json bridge._predicted
  draw: '0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39',
  endpoint: '0x6EDCE65403992e310A62460808c4b910D972f10f',
  mirror: 'https://testnet.mirrornode.hedera.com/api/v1',
  lzReceiveGas: 1000000n, // agent/policy.json bridge.lzReceiveGas; FINDINGS.md 24: calibrate on Hedera
  dests: [{ eid: 40285, name: 'Hedera testnet', asset: 'hPAI', hedera: true }, { eid: 40428, name: '0G Galileo', asset: 'gPAI' }],
};
const qs = new URLSearchParams(location.search);
const LOCAL = qs.get('rpc') && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(qs.get('rpc'));
if (LOCAL) {
  CFG.rpc = qs.get('rpc');
  if (isAddress(qs.get('draw') || '')) CFG.draw = qs.get('draw');
  if (isAddress(qs.get('well') || '')) CFG.well = qs.get('well');
}
const SCALE = 10n ** 12n, DUST = 10n ** 12n, RECLAIM_DELAY = 30n * 24n * 3600n, PHI_PAD = 2n; // toll ≈ 1.618 × fee: pad to 2×, refunded
const ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function deposit(uint256 usdcIn, address to) returns (uint256)',
  'function redeem(uint256 paiIn, address to) returns (uint256)',
  'function pai() view returns (address)',
  'function raise(uint32 dstEid, address to, uint128 amt, bytes options) payable returns (bytes32)',
  'function slam(bytes32 id, bytes options) payable',
  'function lanes(uint32) view returns (bytes32 peer, uint64 activatesAt, bool active, bool frozen)',
  'function peers(uint32) view returns (bytes32)',
  'function available(uint32) view returns (uint256 out_, uint256 in_)',
  'function crossings(bytes32) view returns (address from, address to, uint32 dstEid, uint128 amt, uint64 openedAt, uint8 gate)',
  'function quote((uint32 dstEid, bytes32 receiver, bytes message, bytes options, bool payInLzToken) params, address sender) view returns ((uint256 nativeFee, uint256 lzTokenFee))',
  'event GateOpened(bytes32 indexed id, address from, uint32 dstEid, address to, uint256 amt)',
  'event GateClosed(bytes32 indexed id, uint256 inFlightAfter)',
  'event Slammed(bytes32 indexed id, address to, uint256 amt)',
  'error NotEnoughNative(uint256)',
]);
const pub = createPublicClient({ chain: baseSepolia, transport: http(CFG.rpc) });

// ---------------------------------------------------------------- DOM helpers (same shape as hitl.js)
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
const link = (path, text) => el('a', { href: `${CFG.explorer}${path}`, target: '_blank', rel: 'noopener', class: 'mono' }, text);
function log(msg, kind = '', extra = null) { $('xlog').prepend(el('div', { class: kind }, `${new Date().toLocaleTimeString()}  ${msg}`, extra ? ' ' : null, extra)); }
const usd = (x) => formatUnits(x, 6), pai = (x) => formatUnits(x, 18);

// ---------------------------------------------------------------- state
const S = { form: { xdest: '', xamt: '', xto: '', ramt: '' }, me: null, provider: null, live: false, usdcBal: 0n, paiBal: 0n, allowance: 0n, eth: 0n, lanes: {}, paiAddr: null, quote: null, busy: false, mine: [] };

async function readChain() {
  const code = await pub.getCode({ address: CFG.draw }).catch(() => null);
  S.live = !!code && code !== '0x';
  if (!S.live) return;
  for (const d of CFG.dests) { // viem returns several outputs as an array: [peer, activatesAt, active, frozen]
    const l = await pub.readContract({ address: CFG.draw, abi: ABI, functionName: 'lanes', args: [d.eid] }).catch(() => null);
    S.lanes[d.eid] = l && { peer: l[0], activatesAt: l[1], active: l[2], frozen: l[3] };
    const av = await pub.readContract({ address: CFG.draw, abi: ABI, functionName: 'available', args: [d.eid] }).catch(() => null);
    if (S.lanes[d.eid]) S.lanes[d.eid].canSend = av ? av[0] : null; // the lane's outbound limit left this window (FINDINGS.md 27)
  }
  S.paiAddr = S.paiAddr || await pub.readContract({ address: CFG.well, abi: ABI, functionName: 'pai' }).catch(() => null);
  if (!S.me) return;
  [S.usdcBal, S.allowance, S.eth] = await Promise.all([
    pub.readContract({ address: CFG.usdc, abi: ABI, functionName: 'balanceOf', args: [S.me] }),
    pub.readContract({ address: CFG.usdc, abi: ABI, functionName: 'allowance', args: [S.me, CFG.well] }),
    pub.getBalance({ address: S.me }),
  ]);
  S.paiBal = S.paiAddr ? await pub.readContract({ address: S.paiAddr, abi: ABI, functionName: 'balanceOf', args: [S.me] }) : 0n;
}

// ---------------------------------------------------------------- recipient: 0x… or a Hedera account 0.0.N
async function resolveTo(raw, dest) {
  const v = (raw || '').trim();
  if (!v) return { to: S.me, note: 'your own address' };
  if (isAddress(v)) return { to: getAddress(v), note: '' };
  const m = v.match(/^0\.0\.(\d+)(-[a-z]{5})?$/);
  if (m && dest.hedera) {
    // the mirror node gives the account's EVM address (its ECDSA alias) when it has one; otherwise its long-zero form
    const r = await fetch(`${CFG.mirror}/accounts/${v.split('-')[0]}`);
    if (!r.ok) throw new Error(`Hedera account ${v} not found on testnet`);
    const j = await r.json();
    const alias = j.evm_address && !/^0x0{24}/.test(j.evm_address) ? getAddress(j.evm_address) : null;
    const longZero = getAddress(pad(toHex(BigInt(m[1])), { size: 20 }));
    const assoc = j.max_automatic_token_associations;
    return { to: alias || longZero, note: `${v} → ${alias ? 'its EVM address' : 'its long-zero address'}${assoc === 0 ? '; it has no free auto-association slots, so it must associate hPAI first or the crossing bounces back to you' : ''}` };
  }
  throw new Error('recipient: a 0x address' + (dest.hedera ? ' or a Hedera account 0.0.N' : ''));
}

// ---------------------------------------------------------------- the quote
const lzOptions = (gas) => `0x0003010011${'01'}${gas.toString(16).padStart(32, '0')}`; // = agent/src/bridge.ts lzReceiveOptions
async function quote(dest, to, amtPai) {
  const peer = await pub.readContract({ address: CFG.draw, abi: ABI, functionName: 'peers', args: [dest.eid] });
  const message = encodeAbiParameters([{ type: 'uint8' }, { type: 'bytes32' }, { type: 'address' }, { type: 'uint128' }, { type: 'uint64' }],
    [1, keccak256(toHex('quote')), to, amtPai, BigInt(Math.floor(Date.now() / 1000))]); // MSG_TRANSIT, same length as raise's
  const options = lzOptions(CFG.lzReceiveGas);
  const fee = await pub.readContract({ address: CFG.endpoint, abi: ABI, functionName: 'quote', args: [{ dstEid: dest.eid, receiver: peer, message, options, payInLzToken: false }, CFG.draw] });
  const gasPrice = await pub.getGasPrice();
  let gas = 750000n; // raise measured 623k–725k on the mocks (test/logs/2026-12-03/hedera-docs-review.log)
  if (S.paiBal >= amtPai) gas = await pub.estimateGas({ account: S.me, to: CFG.draw, value: fee.nativeFee * 3n + 10n ** 15n, data: encodeRaise(dest.eid, to, amtPai, options) }).catch(() => gas);
  const toll = (gas + 42000n) * gasPrice * PHI_PAD;
  return { lzFee: fee.nativeFee, toll, value: fee.nativeFee + toll, gas, options, gasPrice };
}
const encodeRaise = (eid, to, amt, options) => encodeFunctionData({ abi: ABI, functionName: 'raise', args: [eid, to, amt, options] });

// ---------------------------------------------------------------- writes: simulate, then the wallet
function explain(e) {
  if (e?.code === 4001 || /User rejected|denied/i.test(e?.message || '')) return 'you declined it in the wallet';
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (rev?.data?.errorName) return `the contract says ${rev.data.errorName}(${(rev.data.args || []).map(String).join(', ')})`;
    if (rev?.reason) return `the contract says "${rev.reason}"`;
    return e.shortMessage;
  }
  return e?.message || String(e);
}
async function ensureChain() {
  if (!S.provider) { log('reconnect your wallet (Sign in again) to send a transaction', 'e'); return false; }
  const id = Number(await S.provider.request({ method: 'eth_chainId' }).catch(() => 0));
  if (id === CFG.chainId) return true;
  try { await S.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: toHex(CFG.chainId) }] }); }
  catch (e) {
    if (e?.code === 4902) {
      try { await S.provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: toHex(CFG.chainId), chainName: 'Base Sepolia', nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 }, rpcUrls: [CFG.rpc], blockExplorerUrls: [CFG.explorer] }] }); }
      catch (e2) { log(`add Base Sepolia: ${explain(e2)}`, 'e'); return false; }
    } else { log(`switch to Base Sepolia: ${explain(e)}`, 'e'); return false; }
  }
  return Number(await S.provider.request({ method: 'eth_chainId' })) === CFG.chainId;
}
async function send(label, address, functionName, args, value = 0n) {
  const wallet = createWalletClient({ account: S.me, chain: baseSepolia, transport: custom(S.provider) });
  let request;
  try { ({ request } = await pub.simulateContract({ address, abi: ABI, functionName, args, value, account: S.me })); }
  catch (e) { log(`${label} not sent: ${explain(e)}`, 'e'); return null; }
  try {
    // estimate AT the live gas price (a default estimate runs at price 0, where the Troll's toll and its RoyalT transfer
    // vanish, so raise() would run out of gas in Troll.collect); +30% and +50,000, as agent/src/bridge.ts bridgeGas
    const gasPrice = await pub.getGasPrice();
    const est = await pub.estimateGas({ account: S.me, to: address, data: encodeFunctionData({ abi: ABI, functionName, args }), value, gasPrice });
    request.gas = (est * 13n) / 10n + 50000n;
    const hash = await wallet.writeContract(request);
    log(`${label} sent, waiting`, '', link(`/tx/${hash}`, short(hash)));
    const r = await pub.waitForTransactionReceipt({ hash });
    log(`${label} ${r.status === 'success' ? 'confirmed' : 'reverted'} in block ${r.blockNumber}`, r.status === 'success' ? 'o' : 'e', link(`/tx/${hash}`, short(hash)));
    return r.status === 'success' ? r : null;
  } catch (e) { log(`${label}: ${explain(e)}`, 'e'); return null; }
}

// ---------------------------------------------------------------- the crossing
async function cross() {
  if (S.busy) return;
  keepForm(); // read the form before the re-render below
  const f = { ...S.form };
  S.busy = true; render();
  try {
    if (!(await ensureChain())) return;
    const dest = CFG.dests.find((d) => String(d.eid) === f.xdest) || CFG.dests.find((d) => S.lanes[d.eid]?.active);
    const amt = parseUnits((f.xamt || '0').trim(), 6);
    if (amt <= 0n) return log('enter an amount', 'e');
    const { to, note } = await resolveTo(f.xto, dest);
    if (note) log(`recipient: ${note}`);
    const amtPai = amt * SCALE;
    if (amtPai % DUST) return log('amount has more than 6 decimals', 'e');
    await readChain();
    if (S.paiBal < amtPai) { // steps 1 and 2: only the PAI still missing
      const need = (amtPai - S.paiBal + SCALE - 1n) / SCALE;
      if (S.usdcBal < need) return log(`not enough USDC: need ${usd(need)}, have ${usd(S.usdcBal)}`, 'e');
      if (S.allowance < need && !(await send(`1/3 approve ${usd(need)} USDC to the CreditWell`, CFG.usdc, 'approve', [CFG.well, need]))) return;
      if (!(await send(`2/3 deposit ${usd(need)} USDC → PAI`, CFG.well, 'deposit', [need, S.me]))) return;
      await readChain();
    }
    const q = await quote(dest, to, amtPai);
    if (S.eth < q.value) return log(`not enough ETH for the fee: need ≈${formatEther(q.value)}, have ${formatEther(S.eth)}`, 'e');
    log(`quote: LayerZero ${formatEther(q.lzFee)} ETH + toll budget ${formatEther(q.toll)} ETH (unused toll is refunded)`);
    const r = await send(`3/3 raise ${usd(amt)} → ${dest.asset} on ${dest.name}`, CFG.draw, 'raise', [dest.eid, to, amtPai, q.options], q.value);
    if (!r) return;
    for (const lg of r.logs) {
      if (lg.address.toLowerCase() !== CFG.draw.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: ABI, data: lg.data, topics: lg.topics });
        if (ev.eventName === 'GateOpened') remember({ id: ev.args.id, to: ev.args.to, dstEid: Number(ev.args.dstEid), amt: ev.args.amt.toString(), tx: r.transactionHash });
        if (ev.eventName === 'GateOpened') log(`crossing ${short(ev.args.id)} OPEN: ${pai(ev.args.amt)} PAI → ${short(ev.args.to)} on ${dest.name}. Follow the message on`, 'o',
          el('a', { href: `${CFG.lzscan}/tx/${r.transactionHash}`, target: '_blank', rel: 'noopener' }, 'LayerZero Scan'));
      } catch { /* other events */ }
    }
  } catch (e) { log(explain(e), 'e'); }
  finally { S.busy = false; await refresh(); }
}
async function redeem() {
  keepForm();
  if (S.busy || !(await ensureChain())) return;
  const amt = parseUnits((S.form.ramt || '0').trim(), 6);
  if (amt <= 0n) return log('enter an amount to redeem', 'e');
  S.busy = true; render();
  await send(`redeem ${usd(amt)} PAI → USDC`, CFG.well, 'redeem', [amt * SCALE, S.me]);
  S.busy = false; refresh();
}
async function lookup(idRaw, out) {
  const id = (idRaw || '').trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(id)) return log('a crossing id is 0x + 64 hex characters', 'e');
  const c = await pub.readContract({ address: CFG.draw, abi: ABI, functionName: 'crossings', args: [id] });
  const [from, to, dstEid, amt, openedAt, gate] = c;
  if (Number(gate) === 0) { out.replaceChildren(el('p', {}, `Crossing ${short(id)}: no open record. A crossing's record is deleted when it closes (delivered and confirmed, or bounced and refunded), so "none" for a real id means it is settled.`)); return; }
  const now = BigInt(Math.floor(Date.now() / 1000)), due = openedAt + RECLAIM_DELAY, dest = CFG.dests.find((d) => d.eid === Number(dstEid));
  const rows = [['From', from], ['To', to], ['Destination', dest ? dest.name : String(dstEid)], ['Amount', `${pai(amt)} PAI`], ['Opened', new Date(Number(openedAt) * 1000).toLocaleString()], ['Gate', ['NONE', 'OPEN', 'CONFIRMED'][Number(gate)]]];
  const slamOk = Number(gate) === 1 && now > due && S.me;
  out.replaceChildren(el('dl', { class: 'kv' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'mono' }, v)])),
    Number(gate) === 1 ? el('p', { class: 'muted' }, now > due ? 'Open for over 30 days: anyone may ask the destination to settle it (reclaim). If it never landed, the PAI comes back to the sender.' : `Still in flight. If it has not landed by ${new Date(Number(due) * 1000).toLocaleString()}, it can be reclaimed here.`) : null,
    slamOk ? el('button', { on: { click: () => slam(id, dest) } }, 'Reclaim (slam)') : null);
}
async function slam(id, dest) {
  if (!(await ensureChain())) return;
  const peer = await pub.readContract({ address: CFG.draw, abi: ABI, functionName: 'peers', args: [dest.eid] });
  const message = encodeAbiParameters([{ type: 'uint8' }, { type: 'bytes32' }], [4, id]); // MSG_RECLAIM
  const options = lzOptions(200000n);
  const fee = await pub.readContract({ address: CFG.endpoint, abi: ABI, functionName: 'quote', args: [{ dstEid: dest.eid, receiver: peer, message, options, payInLzToken: false }, CFG.draw] });
  await send(`reclaim ${short(id)}`, CFG.draw, 'slam', [id, options], fee.nativeFee + fee.nativeFee / 5n);
  refresh();
}
const STORE = 'drawbridge.crossings';
function remembered() { try { return (JSON.parse(localStorage.getItem(STORE) || '{}')[`${CFG.draw}:${S.me}`.toLowerCase()] || []); } catch { return []; } }
function remember(x) {
  try { const all = JSON.parse(localStorage.getItem(STORE) || '{}'), k = `${CFG.draw}:${S.me}`.toLowerCase(); all[k] = [x, ...(all[k] || []).filter((y) => y.id !== x.id)].slice(0, 50); localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* private mode */ }
}
async function readMine() {
  if (!S.live || !S.me) return;
  // sepolia.base.org answers eth_getLogs for at most 200 blocks ("limited to a 200 range", read 2026-12-04), so the scan
  // covers the last ~50 min in 200-block chunks; crossings this browser opened are also remembered locally, and any
  // crossing can be looked up by id below
  const head = await pub.getBlockNumber(), event = ABI.find((x) => x.name === 'GateOpened'), logs = [];
  for (let i = 0n; i < 15n; i++) {
    const to = head - i * 200n; if (to <= 0n) break;
    const from = to > 199n ? to - 199n : 0n;
    try { logs.unshift(...await pub.getLogs({ address: CFG.draw, event, fromBlock: from, toBlock: to })); } catch { break; }
  }
  const seen = new Set(), me = S.me.toLowerCase();
  const fromChain = logs.filter((l) => l.args.from.toLowerCase() === me).map((l) => ({ id: l.args.id, to: l.args.to, dstEid: Number(l.args.dstEid), amt: l.args.amt.toString(), tx: l.transactionHash }));
  S.mine = [...fromChain.reverse(), ...remembered()].filter((x) => !seen.has(x.id) && seen.add(x.id));
}

// ---------------------------------------------------------------- rendering
function keepForm() { for (const k of Object.keys(S.form)) { const n = $(k); if (n) S.form[k] = n.value; } }
function restoreForm() { for (const [k, v] of Object.entries(S.form)) { const n = $(k); if (n && v) n.value = v; } }
function render() { keepForm(); draw(); restoreForm(); }
function draw() {
  const box = $('mine');
  if (!S.live) {
    box.replaceChildren(el('p', {}, 'DrawbridgeV2 is not deployed on Base Sepolia yet, so there is nothing to sign. The desk below switches on by itself once code appears at ', link(`/address/${CFG.draw}`, short(CFG.draw)), '.'),
      el('p', { class: 'muted' }, 'What it will do: approve exactly the USDC you cross, deposit it into the CreditWell for PAI 1:1, and raise the PAI to your account on Hedera, with the LayerZero fee quoted first. The same three calls the agent\'s signer makes.'));
    return;
  }
  if (!S.me) { box.replaceChildren(el('p', {}, 'Sign in (top right) with a wallet on Base Sepolia to cross.')); return; }
  const lanesOpen = CFG.dests.filter((d) => S.lanes[d.eid]?.active && !S.lanes[d.eid]?.frozen);
  box.classList.remove('muted');
  box.replaceChildren(
    el('dl', { class: 'kv' }, el('dt', {}, 'You'), el('dd', {}, link(`/address/${S.me}`, short(S.me))),
      el('dt', {}, 'USDC'), el('dd', {}, usd(S.usdcBal)), el('dt', {}, 'PAI'), el('dd', {}, pai(S.paiBal)), el('dt', {}, 'ETH (fees)'), el('dd', {}, formatEther(S.eth))),
    el('h3', {}, 'Cross'),
    lanesOpen.length ? el('div', { class: 'form' },
      el('label', {}, 'To chain ', el('select', { id: 'xdest' }, lanesOpen.map((d) => el('option', { value: String(d.eid) }, `${d.name} (eid ${d.eid}) as ${d.asset}${S.lanes[d.eid].canSend != null ? ` · ${pai(S.lanes[d.eid].canSend)} PAI can cross now` : ''}`)))),
      el('label', {}, 'Amount (USDC) ', el('input', { id: 'xamt', inputmode: 'decimal', placeholder: '1.00', size: 10 })),
      el('label', {}, 'Recipient ', el('input', { id: 'xto', placeholder: 'empty = you · 0x… · or Hedera 0.0.N', size: 36 })),
      el('button', { class: 'primary', disabled: S.busy, on: { click: cross } }, S.busy ? 'Working…' : 'Quote and cross'),
      el('p', { class: 'muted' }, 'Up to three wallet prompts: approve (only if needed), deposit (only for PAI you don\'t hold yet), raise. Each is checked with eth_call first, so a refusal shows here without costing gas. On Hedera the recipient needs hPAI associated or a free auto-association slot; otherwise the crossing bounces and the PAI comes back.'))
      : el('p', { class: 'muted' }, 'No lane is active on Base yet (lanes are proposed, then activated after a delay).'),
    el('h3', {}, 'PAI → USDC'),
    el('div', { class: 'form' }, el('label', {}, 'Amount ', el('input', { id: 'ramt', inputmode: 'decimal', placeholder: '1.00', size: 10 })),
      el('button', { disabled: S.busy || S.paiBal === 0n, on: { click: redeem } }, 'Redeem'), el('span', { class: 'muted' }, ' 1 PAI = 1 USDC from the CreditWell')),
    el('h3', {}, 'Your recent crossings'),
    S.mine.length ? el('table', {}, el('thead', {}, el('tr', {}, ['Crossing', 'To', 'Chain', 'Amount', 'Tx'].map((h) => el('th', {}, h)))),
      el('tbody', {}, S.mine.map((x) => el('tr', {}, el('td', { class: 'mono', title: x.id }, el('a', { href: '#', on: { click: (e) => { e.preventDefault(); $('xlookup').value = x.id; lookup(x.id, $('xlookupOut')).catch((er) => log(explain(er), 'e')); } } }, short(x.id))), el('td', { class: 'mono' }, short(x.to)),
        el('td', {}, (CFG.dests.find((d) => d.eid === x.dstEid) || {}).name || x.dstEid), el('td', {}, `${pai(BigInt(x.amt))} PAI`),
        el('td', {}, el('a', { href: `${CFG.lzscan}/tx/${x.tx}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(x.tx)))))))
      : el('p', { class: 'muted' }, 'None in the last ~50 minutes, and none opened from this browser. Older ones: look up by id below.'));
}
async function refresh() { try { await readChain(); await readMine(); } catch (e) { log(`read failed: ${explain(e)}`, 'e'); } render(); }

$('xlookupBtn')?.addEventListener('click', () => lookup($('xlookup').value, $('xlookupOut')).catch((e) => log(explain(e), 'e')));
document.addEventListener('aplogin', (e) => {
  const d = e.detail;
  if (!d) { Object.assign(S, { me: null, provider: null }); render(); return; }
  S.me = getAddress(d.address); S.provider = d.provider || null;
  refresh();
});
refresh();
setInterval(() => { if (!S.busy) refresh(); }, 30000);
