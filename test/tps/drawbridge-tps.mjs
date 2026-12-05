// drawbridge-tps.mjs: hammer the deployed Drawbridge on an anvil fork of Base Sepolia (Foundry), then check the books.
// New work, 2026-12-04 (operator: "use foundry and anvil for hammering slams of 10000 transactions ... tests against tps";
// "save the tps tests as well for global reference"). Zero dependencies: anvil's dev accounts are unlocked, so anvil signs
// and this script only sends JSON-RPC batches. LOCAL ONLY: refuses any RPC that is not http://127.0.0.1:<port>.
//
//   node test/tps/drawbridge-tps.mjs --rpc http://127.0.0.1:8559 --mode automine|blocks --n 10000 [--senders 100] [--out f.json]
//
// Phases (each tx sent with explicit gas and fees, so anvil does no per-tx estimate):
//   setup   : PAI minted to every sender by impersonating the CreditWell (PAI's gate) on the fork; ETH by anvil_setBalance
//   raise   : n × raise(40285 Hedera, sender, 0.05 PAI, enforced options) round-robin over the senders
//   limit   : 150 × raise of 10 PAI: the lane's 1,000 PAI / 24 h limit must stop them once it is used up
//   slam    : 30 days later (evm_increaseTime), n × slam(id): the reclaim storm (on a fork nothing is ever delivered)
//   books   : inFlight rose by exactly the PAI burned; PAI supply fell by the same; GateOpened = successful raises;
//             ReclaimRequested = successful slams
// Modes: automine = anvil mines each tx as it arrives (anvil's own throughput); blocks = automine off, everything queued in
// the mempool, then evm_mine block by block at the fork's block gas limit (120M on Base Sepolia): txs per block, and the
// throughput a 200 ms Base block (docs.base.org, Denim) would give.
import { writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const WARM_ONLY = process.argv.includes('--warm-only');
const RPC = arg('rpc', 'http://127.0.0.1:8559'), MODE = arg('mode', 'automine'), N = Number(arg('n', '10000')), NS = Number(arg('senders', '100')), OUT = arg('out', '');
if (!/^http:\/\/127\.0\.0\.1:\d{2,5}\/?$/.test(RPC)) { console.error(`REFUSING: --rpc must be http://127.0.0.1:<port> (got ${RPC})`); process.exit(2); }

const DRAW = '0xa3c0b8d9d9f4f68f3b62739e47b282c5208cdfaa', PAI = '0xed02b6f99c2ba04edf4a5c947b3d468b47de59ae', WELL = '0xbd9d33b95f1998e2b6dabad873f9067ce85ab979';
const LZ_PAD = 3n * 10n ** 14n; // the LayerZero fee is 1.69e14 wei on Base → Hedera (gas.station, 2026-12-04); raise refunds the rest
const HEDERA = 40285, UNIT = 10n ** 18n, SMALL = 5n * 10n ** 16n, BIG = 10n * UNIT;
const T_OPENED = '0xc35b11c0258ab307bb11648910029f44424423c271cf7686b465c29003b6d564', T_RECLAIM = '0x590d530e49ea2e4cf51402be2dcdc95f5f4d87ef92b9fe066c1f93003809c26e';
const h = (n, w = 64) => BigInt(n).toString(16).padStart(w, '0');
const addr = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const lzOpt = (gas) => `0003010011${'01'}${h(gas, 32)}`; // type 3, executor lzReceive(gas)
const bytesArg = (hex) => h(hex.length / 2) + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
const raiseData = (to, amt) => '0x0208eaf4' + h(HEDERA) + addr(to) + h(amt) + h(0x80) + bytesArg('0003'); // '0x0003' = enforced options only
const slamData = (id) => '0xc39858ac' + id.slice(2) + h(0x40) + bytesArg(lzOpt(200000n)); // as the page's reclaim

let rid = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method, params }) }).then((x) => x.json());
  if (r.error) throw new Error(`${method}: ${r.error.message}`);
  return r.result;
}
async function batch(reqs) { // one HTTP request, many calls; returns results in order (errors as {error})
  const body = reqs.map((r, i) => ({ jsonrpc: '2.0', id: i, method: r[0], params: r[1] }));
  const out = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
  const by = new Map(out.map((o) => [o.id, o]));
  return body.map((b) => { const o = by.get(b.id); return o?.error ? { error: o.error.message } : o?.result; });
}
const call = async (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const now = () => performance.now();

const nonces = new Map(); // explicit nonces: batched sends from one account would otherwise race for the same nonce
async function nonceOf(a) { if (!nonces.has(a)) nonces.set(a, BigInt(await rpc('eth_getTransactionCount', [a, 'pending']))); const n = nonces.get(a); nonces.set(a, n + 1n); return n; }
async function sendAll(label, txs, chunk = NS) { // txs: [{from, to, data, value, gas}]; one tx per sender per batch:
  // anvil 0.3.0 loses a sender's later nonce when several of its txs arrive in one concurrent batch (seen 2026-12-04)
  for (const t of txs) t.nonce = await nonceOf(t.from);
  // a fee cap that survives a storm: back-to-back full blocks raise the base fee 12.5 % a block (EIP-1559), so a cap of a
  // few × today's base fee strands the tail of a 10,000-tx burst. A tx pays base + tip, never the cap.
  const capWei = 100n * 10n ** 9n, fee = '0x' + capWei.toString(16), tip = '0x' + (1000000n).toString(16);
  // raise: budget the Troll fee at the cap, as the page does (drawbridge-cross.js quote): (gas + 42,000) × maxFee × 1.2.
  // 2026-12-04, first 10,000 run: a fixed 0.001 ETH reverted TollUnpaid once the base fee had climbed (FINDINGS #32)
  for (const t of txs) if (t.toll) t.value = LZ_PAD + (t.gas + 42000n) * capWei * 12n / 10n;
  const t0 = now(); const hashes = []; let rejected = 0; const rejectWhy = {};
  for (let i = 0; i < txs.length; i += chunk) {
    if (MODE === 'automine' && hashes.length && label !== 'setup' && !label.startsWith('warm')) await settle(hashes.slice(-chunk));
    const res = await batch(txs.slice(i, i + chunk).map((t) => ['eth_sendTransaction', [{ from: t.from, to: t.to, data: t.data, value: '0x' + (t.value || 0n).toString(16), gas: '0x' + t.gas.toString(16), maxFeePerGas: fee, maxPriorityFeePerGas: tip, nonce: '0x' + t.nonce.toString(16) }]]));
    for (const r of res) { if (typeof r === 'string') hashes.push(r); else { rejected++; const k = String(r?.error || r).slice(0, 80); rejectWhy[k] = (rejectWhy[k] || 0) + 1; } }
  }
  const tSent = now();
  return { label, sent: hashes.length, rejected, rejectWhy, hashes, t0, tSent };
}
let nudges = 0; // automine mode: wait for the previous batch (one tx per sender) before sending the next. anvil 0.3.0's
// automine stalls under a sustained flood (2026-12-04: 8,856 valid txs left pending while it mined empty blocks); if a batch
// is not mined within 1 s, one evm_mine drains it, and the nudge is counted in the report
async function settle(hs) {
  for (let i = 0; i < 40; i++) { const rs = await receipts(hs); if (rs.every(Boolean)) return; if (i === 19) { await rpc('evm_mine'); nudges++; } await new Promise((r) => setTimeout(r, 50)); }
  await rpc('evm_mine'); nudges++;
}
async function waitReceipts(hashes, seconds = 120) { // until every receipt exists (a fork mines slowly: upstream reads)
  let rs = [];
  for (let i = 0; i < seconds * 2; i++) { rs = await receipts(hashes); if (rs.every(Boolean)) return rs; await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`receipts missing after ${seconds} s`);
}
async function receipts(hashes, chunk = 500) {
  const out = [];
  for (let i = 0; i < hashes.length; i += chunk) out.push(...(await batch(hashes.slice(i, i + chunk).map((x) => ['eth_getTransactionReceipt', [x]]))));
  return out;
}
async function mineAll(pendingCount) { // blocks mode: evm_mine until the mempool is empty; per-block counts and gas
  const blocks = []; const t0 = now();
  for (let k = 0; k < 100000; k++) {
    const st = await rpc('txpool_status').catch(() => null);
    const pending = st ? Number(BigInt(st.pending)) : pendingCount; // queued (nonce-gapped) entries can never be mined
    if (pending === 0) break;
    await rpc('evm_mine');
    const b = await rpc('eth_getBlockByNumber', ['latest', false]);
    blocks.push({ n: Number(BigInt(b.number)), txs: b.transactions.length, gasUsed: Number(BigInt(b.gasUsed)), gasLimit: Number(BigInt(b.gasLimit)), baseFee: Number(BigInt(b.baseFeePerGas || '0x0')) });
    if (b.transactions.length === 0) break; // nothing minable left
  }
  const st = await rpc('txpool_status').catch(() => null);
  return { blocks, ms: now() - t0, stuck: st ? Number(BigInt(st.pending)) + Number(BigInt(st.queued)) : null };
}
function stats(rs) {
  const ok = rs.filter((r) => r && r.status === '0x1'), bad = rs.filter((r) => r && r.status !== '0x1'), missing = rs.filter((r) => !r).length;
  const gas = ok.map((r) => Number(BigInt(r.gasUsed))).sort((a, b) => a - b);
  const blocks = new Set(rs.filter(Boolean).map((r) => r.blockNumber));
  return { ok: ok.length, reverted: bad.length, missing, blocks: blocks.size,
    gas: gas.length ? { min: gas[0], median: gas[gas.length >> 1], max: gas[gas.length - 1], avg: Math.round(gas.reduce((a, b) => a + b, 0) / gas.length) } : null };
}
async function phase(label, txs) {
  const n0 = nudges;
  const s = await sendAll(label, txs);
  let mined = null;
  if (MODE === 'automine' && s.hashes.length) await settle(s.hashes.slice(-NS));
  if (MODE === 'blocks') mined = await mineAll(s.sent);
  const tMined0 = now();
  let rs = await receipts(s.hashes);
  for (let tries = 0; rs.some((r) => !r) && tries < 120; tries++) { await new Promise((r) => setTimeout(r, 500)); rs = await receipts(s.hashes); }
  const tDone = now();
  const st = stats(rs);
  const wall = (tDone - s.t0) / 1000;
  const r = { label, n: txs.length, accepted: s.sent, rejected: s.rejected, rejectWhy: s.rejectWhy, ...st, submitSeconds: +((s.tSent - s.t0) / 1000).toFixed(3), wallSeconds: +wall.toFixed(3),
    tpsAll: +((st.ok + st.reverted) / wall).toFixed(1), tpsOk: +(st.ok / wall).toFixed(1), evmMineNudges: nudges - n0 };
  if (mined) {
    const full = mined.blocks.filter((b) => b.txs > 0);
    r.blocksMined = full.length; r.maxTxsPerBlock = Math.max(...full.map((b) => b.txs)); r.medianTxsPerBlock = full.map((b) => b.txs).sort((a, b) => a - b)[full.length >> 1];
    r.maxBlockGas = Math.max(...full.map((b) => b.gasUsed)); r.blockGasLimit = full[0]?.gasLimit;
    r.mineSeconds = +(mined.ms / 1000).toFixed(3);
    r.baseShapedTps = +(r.medianTxsPerBlock / 0.2).toFixed(0); // 200 ms Base blocks
    r.baseFeeFirst = full[0]?.baseFee; r.baseFeeLast = full[full.length - 1]?.baseFee; r.stuckInPool = mined.stuck;
  }
  if (s.rejected) console.log(`  rejected at submit: ${JSON.stringify(s.rejectWhy)}`);
  console.log(`${label.padEnd(8)} n=${txs.length} ok=${st.ok} reverted=${st.reverted} rejected=${s.rejected} blocks=${st.blocks} gas(med)=${st.gas?.median ?? '-'} wall=${r.wallSeconds}s tps(ok)=${r.tpsOk}${r.evmMineNudges ? ` nudges=${r.evmMineNudges}` : ''}` + (mined ? ` | ${r.blocksMined} blocks, ≤${r.maxTxsPerBlock}/block (median ${r.medianTxsPerBlock}), max block gas ${r.maxBlockGas.toLocaleString()} of ${r.blockGasLimit?.toLocaleString()} → ${r.baseShapedTps} tx/s at 200 ms blocks; base fee ${r.baseFeeFirst} → ${r.baseFeeLast} wei; stuck ${r.stuckInPool}` : ''));
  return { r, rs };
}

const report = { when: new Date().toISOString(), rpc: 'anvil fork of Base Sepolia (local)', mode: MODE, n: N, senders: NS, phases: [] };
const chainId = Number(BigInt(await rpc('eth_chainId')));
const forkBlock = Number(BigInt(await rpc('eth_blockNumber')));
report.chainId = chainId; report.forkBlock = forkBlock;
console.log(`anvil fork chain ${chainId} at block ${forkBlock}, mode ${MODE}, n ${N}, senders ${NS}`);
const accounts = (await rpc('eth_accounts')).slice(0, NS);
if (accounts.length < NS) throw new Error(`anvil has ${accounts.length} accounts; start it with -a ${NS}`);

// ---- setup: PAI and ETH for every sender (fork only)
await rpc('anvil_impersonateAccount', [WELL]); await rpc('anvil_setBalance', [WELL, '0x' + (10n ** 20n).toString(16)]);
if (MODE === 'blocks') await rpc('evm_setAutomine', [true]);
const perSender = (BigInt(Math.ceil(N / NS)) * SMALL) + 2n * BIG;
await batch(accounts.map((a) => ['anvil_setBalance', [a, '0x' + (10n ** 21n).toString(16)]]));
const setup = await sendAll('setup', accounts.map((a) => ({ from: WELL, to: PAI, data: '0x40c10f19' + addr(a) + h(perSender), gas: 200000n })));
if (setup.rejected) throw new Error('setup failed: ' + JSON.stringify(setup.rejectWhy));
if ((await waitReceipts(setup.hashes, 300)).some((r) => r.status !== '0x1')) throw new Error('setup mint reverted');
await rpc('anvil_stopImpersonatingAccount', [WELL]);
const inFlight0 = BigInt(await call(DRAW, '0x388b170b')), supply0 = BigInt(await call(PAI, '0x18160ddd'));
const out0 = await call(DRAW, '0xeec613cd' + h(HEDERA));
// outLimits(eid) returns (limit, window, used, at): drawbridge.sol, struct Limit
report.limitBefore = { limitPai: Number(BigInt('0x' + out0.slice(2, 66))) / 1e18, windowSeconds: Number(BigInt('0x' + out0.slice(66, 130))), usedPai: Number(BigInt('0x' + out0.slice(130, 194))) / 1e18 };
console.log(`setup: ${NS} senders × ${Number(perSender) / 1e18} PAI; lane limit ${report.limitBefore.limitPai} PAI per ${report.limitBefore.windowSeconds} s, used ${report.limitBefore.usedPai} at the last update`);
// warm the fork's state cache (remote reads) so the timed phases measure anvil, not the upstream RPC
const warm = await sendAll('warm', [{ from: accounts[0], to: DRAW, data: raiseData(accounts[0], SMALL), value: 10n ** 15n, gas: 700000n }]);
if (MODE !== 'blocks' || WARM_ONLY) await waitReceipts(warm.hashes);
if (WARM_ONLY) { // touch the slam path too (30 days on), so a dump of this fork holds every slot both storms read
  await waitReceipts(warm.hashes);
  const w = await waitReceipts([...(await sendAll('warm2', [{ from: accounts[1], to: DRAW, data: raiseData(accounts[1], BIG), value: 10n ** 15n, gas: 700000n }])).hashes]);
  const wid = w[0]?.logs?.find((l) => l.topics[0] === T_OPENED)?.topics[1];
  await rpc('evm_increaseTime', ['0x' + (31 * 86400).toString(16)]); await rpc('evm_mine');
  const sl = await sendAll('warm3', [{ from: accounts[2], to: DRAW, data: slamData(wid), value: 10n ** 15n, gas: 400000n }]);
  const sr = (await waitReceipts(sl.hashes))[0];
  console.log(`warm: raise ${w[0]?.status}, slam ${sr?.status}; dump this anvil's state now (anvil_dumpState)`);
  process.exit(w[0]?.status === '0x1' && sr?.status === '0x1' ? 0 : 1);
}
if (MODE === 'blocks') { await rpc('evm_mine'); await rpc('evm_setAutomine', [false]); }

// ---- raise storm
const raises = Array.from({ length: N }, (_, i) => { const a = accounts[i % NS]; return { from: a, to: DRAW, data: raiseData(a, SMALL), value: 10n ** 15n, gas: 700000n, toll: true }; });
const pr = await phase('raise', raises); report.phases.push(pr.r);
// ---- limiter under load
const pl = await phase('limit', Array.from({ length: 150 }, (_, i) => { const a = accounts[i % NS]; return { from: a, to: DRAW, data: raiseData(a, BIG), value: 10n ** 15n, gas: 700000n, toll: true }; })); report.phases.push(pl.r);
// ---- slam storm, 30 days later
const ids = [];
for (const r of [...pr.rs, ...pl.rs]) for (const lg of r?.logs || []) if (lg.address.toLowerCase() === DRAW && lg.topics[0] === T_OPENED) ids.push(lg.topics[1]);
if (MODE === 'blocks') await rpc('evm_setAutomine', [true]);
await rpc('evm_increaseTime', ['0x' + (31 * 86400).toString(16)]); await rpc('evm_mine');
if (MODE === 'blocks') await rpc('evm_setAutomine', [false]);
const slams = ids.slice(0, N).map((id, i) => ({ from: accounts[i % NS], to: DRAW, data: slamData(id), value: 10n ** 15n, gas: 400000n }));
const ps = await phase('slam', slams); report.phases.push(ps.r);
if (MODE === 'blocks') await rpc('evm_setAutomine', [true]);

// ---- books
const inFlight1 = BigInt(await call(DRAW, '0x388b170b')), supply1 = BigInt(await call(PAI, '0x18160ddd'));
const opened = ids.length, reclaimed = ps.rs.reduce((a, r) => a + (r?.logs || []).filter((l) => l.topics[0] === T_RECLAIM).length, 0);
const burned = BigInt(pr.r.ok) * SMALL + BigInt(pl.r.ok) * BIG + SMALL; // + the warm-up raise
const checks = {
  inFlightRoseByBurned: inFlight1 - inFlight0 === burned,
  supplyFellByBurned: supply0 - supply1 === burned,
  gateOpenedEqualsOkRaises: opened === pr.r.ok + pl.r.ok,
  reclaimRequestedEqualsOkSlams: reclaimed === ps.r.ok,
  limiterHeld: pl.r.reverted > 0 && (BigInt(pr.r.ok) * SMALL + BigInt(pl.r.ok) * BIG + SMALL) <= BigInt(report.limitBefore.limitPai * 1e6) * 10n ** 12n,
};
report.books = { burnedPai: Number(burned) / 1e18, inFlightDeltaPai: Number(inFlight1 - inFlight0) / 1e18, supplyDeltaPai: Number(supply0 - supply1) / 1e18, gateOpened: opened, reclaimRequested: reclaimed, checks };
console.log(`books: burned ${report.books.burnedPai} PAI; inFlight +${report.books.inFlightDeltaPai}; supply −${report.books.supplyDeltaPai}; GateOpened ${opened}; ReclaimRequested ${reclaimed}`);
console.log('checks:', Object.entries(checks).map(([k, v]) => `${k}=${v ? 'PASS' : 'FAIL'}`).join(' '));
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1) + '\n');
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
