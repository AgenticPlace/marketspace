/* gasstation.js: the Drawbridge's gas.station. New work, 2026-12-04 (operator: "the amount of gas required is going to
 * change on the live chains the drawbridge will require dynamic adaptation from gas.station monitor this data should be on
 * the relevant scan page"). Concept from the estate's petrolstation (read a chain's gas every block, price each kind of
 * transaction); this code is new. Read-only; every number is read live, refreshed every 15 s.
 *
 * Per chain: gas price (Base: next block's base fee + tip percentiles from eth_feeHistory, block fullness, and Blockscout's
 * own slow / average / fast from its stats API, the numbers on its gas-tracker page; Hedera: the fixed gas price, and the
 * network's HBAR rate from the mirror node), measured block time, and USD (Hedera's network rate; ETH from DeFiLlama).
 * Per lane: the delivery gas the bridge enforces vs what recent deliveries actually used on the destination (Lowered events,
 * their receipts), the confirmations' gas vs ACK_GAS (150,000, a contract constant), the LayerZero fee for a crossing now,
 * the return fare, the moat's fares left, and a crossing's all-in cost in native and USD.
 *
 * Dynamic adaptation: `adaptiveExtraGas(srcKey, dstEid)` = how much delivery gas a crossing should add on top of the
 * enforced minimum so it covers the largest recent delivery × 1.25 (0 while the minimum already covers it). The Bridge card
 * uses it as a floor under every speed. If recent deliveries outgrow the enforced minimum, the panel says the owner should
 * raise it (setEnforcedOptions), with the value. TECHNICAL.md §14.
 */
import { createPublicClient, http, parseAbi, encodeAbiParameters, keccak256, toHex, formatEther } from 'https://esm.sh/viem@2.58.8';
import { baseSepolia, hederaTestnet } from 'https://esm.sh/viem@2.58.8/chains';
import { tierTip, expectedToll } from './gascost.js?v=1830cc0b8c';

const DRAW = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa';
const T = { Lowered: '0x5e6381ef8a9e7a477ee6e9415d5f9a1e3164e18729f6285d3dc9f4e8681f4eae', GateClosed: '0x6665f0eccd2fda18203547dc9644532c1f4308a42f60711e3f7c8899571b7556', GateOpened: '0xc35b11c0258ab307bb11648910029f44424423c271cf7686b465c29003b6d564' };
const TROLL = '0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0';
const ACK_GAS = 150000n, MARGIN_NUM = 5n, MARGIN_DEN = 4n; // recommended = largest observed × 1.25
export const CHAINS = {
  base: { key: 'base', name: 'Base Sepolia', eid: 40245, chain: baseSepolia, rpc: 'https://sepolia.base.org', native: 'ETH', toWire: 1n,
    endpoint: '0x6EDCE65403992e310A62460808c4b910D972f10f', scan: 'https://base-sepolia.blockscout.com', scanName: 'Blockscout', gasPage: 'https://base-sepolia.blockscout.com/gas-tracker', txPath: '/tx/' },
  hedera: { key: 'hedera', name: 'Hedera testnet', eid: 40285, chain: hederaTestnet, rpc: 'https://testnet.hashio.io/api', native: 'HBAR', toWire: 10n ** 10n,
    endpoint: '0xbD672D1562Dd32C23B563C989d8140122483631d', scan: 'https://hashscan.io/testnet', scanName: 'HashScan', gasPage: 'https://hashscan.io/testnet/contract/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa', txPath: '/transaction/',
    mirror: 'https://testnet.mirrornode.hedera.com' },
};
const ABI = parseAbi([
  'function enforcedOptions(uint32,uint16) view returns (bytes)',
  'function combineOptions(uint32 eid, uint16 msgType, bytes extraOptions) view returns (bytes)',
  'function peers(uint32) view returns (bytes32)',
  'function ackFee(uint32) view returns (uint256)',
  'function ackCapacity(uint32) view returns (uint256)',
  'function quote((uint32 dstEid, bytes32 receiver, bytes message, bytes options, bool payInLzToken) params, address sender) view returns ((uint256 nativeFee, uint256 lzTokenFee))',
]);
const pubs = Object.fromEntries(Object.values(CHAINS).map((c) => [c.key, createPublicClient({ chain: c.chain, transport: http(c.rpc) })]));
const other = (k) => (k === 'base' ? 'hedera' : 'base');
/** lzReceive gas inside a type-3 options string (sums every executor lzReceive option, as the executor does) */
export function lzGasOf(opts) {
  const hex = opts.replace(/^0x/, ''); let i = 4, gas = 0n;
  while (i + 6 <= hex.length) {
    const worker = parseInt(hex.slice(i, i + 2), 16), size = parseInt(hex.slice(i + 2, i + 6), 16), type = parseInt(hex.slice(i + 6, i + 8), 16);
    if (worker === 1 && type === 1) gas += BigInt('0x' + hex.slice(i + 8, i + 8 + 32));
    i += 6 + size * 2;
  }
  return gas;
}
export const GS = { at: 0, chains: {}, lanes: {}, usd: {} };

async function receiptsGas(k, hashes) { // gas used by these transactions, on chain k
  const out = [];
  for (const h of hashes.slice(0, 10)) {
    try {
      if (k === 'hedera') { const j = await fetch(`${CHAINS.hedera.mirror}/api/v1/contracts/results/${h}`).then((r) => r.json()); if (j.gas_used) out.push(BigInt(j.gas_used)); }
      else { const r = await pubs.base.getTransactionReceipt({ hash: h }); out.push(r.gasUsed); }
    } catch { /* skip */ }
  }
  return out;
}
async function eventTxs(k, topic) { // recent tx hashes of a Drawbridge event on chain k, newest first
  if (k === 'hedera') {
    // the mirror refuses a topic filter without a timestamp range, so read the newest 100 logs and filter here
    const j = await fetch(`${CHAINS.hedera.mirror}/api/v1/contracts/${DRAW}/results/logs?order=desc&limit=100`).then((r) => r.json()).catch(() => ({}));
    return [...new Set((j.logs || []).filter((l) => (l.topics || [])[0] === topic).map((l) => l.transaction_hash))];
  }
  const j = await fetch(`${CHAINS.base.scan}/api/v2/addresses/${DRAW}/logs`).then((r) => r.json()).catch(() => ({}));
  return [...new Set((j.items || []).filter((l) => (l.topics || [])[0] === topic).map((l) => l.transaction_hash))];
}
async function readChain(c) {
  const p = pubs[c.key], s = { key: c.key };
  const head = await p.getBlock();
  const back = await p.getBlock({ blockNumber: head.number - (c.key === 'base' ? 500n : 20n) });
  s.blockTime = Number(head.timestamp - back.timestamp) / Number(c.key === 'base' ? 500n : 20n);
  if (c.key === 'base') {
    const h = await p.request({ method: 'eth_feeHistory', params: ['0xa', 'latest', [25, 50, 90]] });
    const t = tierTip(h, 1, 4n);
    s.baseFee = t.base; s.fullness = t.ratio; s.busy = t.busy;
    s.tips = [0, 1, 2].map((i) => tierTip({ ...h, gasUsedRatio: [1] }, i, 4n).tip); // raw p25/p50/p90 (floored)
    s.gasPrice = t.base + tierTip(h, 0, 4n).tip;
    const st = await fetch(`${c.scan}/api/v2/stats`).then((r) => r.json()).catch(() => null);
    s.scanPrices = st?.gas_prices || null; s.scanBlockMs = st?.average_block_time ?? null;
  } else {
    // the price the network charges (mirror node); the relay's eth_gasPrice adds its own buffer (179 against 170 on 2026-12-07)
    const fee = await fetch(`${c.mirror}/api/v1/network/fees`).then((x) => x.json()).then((j) => (j.fees || []).find((f) => f.transaction_type === 'EthereumTransaction')?.gas).catch(() => null);
    s.gasPrice = fee ? BigInt(fee) * 10n ** 10n : await p.getGasPrice(); // weibars
    const r = await fetch(`${c.mirror}/api/v1/network/exchangerate`).then((x) => x.json()).catch(() => null);
    if (r?.current_rate) GS.usd.hedera = r.current_rate.cent_equivalent / r.current_rate.hbar_equivalent / 100;
  }
  return s;
}
async function readLane(src, dst) { // crossings from src to dst
  const s = CHAINS[src], d = CHAINS[dst], L = { src, dst };
  const [enf, peer, fare, fares] = await Promise.all([
    pubs[src].readContract({ address: DRAW, abi: ABI, functionName: 'enforcedOptions', args: [d.eid, 1] }),
    pubs[src].readContract({ address: DRAW, abi: ABI, functionName: 'peers', args: [d.eid] }),
    pubs[dst].readContract({ address: DRAW, abi: ABI, functionName: 'ackFee', args: [s.eid] }),
    pubs[dst].readContract({ address: DRAW, abi: ABI, functionName: 'ackCapacity', args: [s.eid] }),
  ]);
  L.enforcedGas = lzGasOf(enf); L.returnFare = fare * d.toWire; L.faresLeft = fares;
  // what deliveries on dst actually used (Lowered = a crossing from somewhere arrived; on these lanes, from src)
  const delivered = await receiptsGas(dst, await eventTxs(dst, T.Lowered));
  L.deliveries = delivered.length; L.deliveryMax = delivered.reduce((a, b) => (b > a ? b : a), 0n);
  L.recommendedGas = L.deliveryMax ? ((L.deliveryMax * MARGIN_NUM / MARGIN_DEN + 9999n) / 10000n) * 10000n : null;
  L.adaptiveExtra = L.recommendedGas && L.recommendedGas > L.enforcedGas ? L.recommendedGas - L.enforcedGas : 0n;
  L.raiseOwner = L.recommendedGas && L.recommendedGas > L.enforcedGas;
  // confirmations back on src (GateClosed) against the contract's fixed ACK_GAS
  const acks = await receiptsGas(src, await eventTxs(src, T.GateClosed));
  L.ackMax = acks.reduce((a, b) => (b > a ? b : a), 0n);
  // the LayerZero fee for a crossing now, at the enforced options (+ the adaptive extra)
  let extra = L.adaptiveExtra > 0n ? `0x0003010011${'01'}${L.adaptiveExtra.toString(16).padStart(32, '0')}` : '0x0003';
  // from Hedera the Bridge card prepays the return fare (fare + 10 %, dropped into the far Troll), so the fee here holds it too
  if (src === 'hedera') extra += `01003102${(fare + fare / 10n).toString(16).padStart(32, '0')}${TROLL.slice(2).toLowerCase().padStart(64, '0')}`;
  const opts = await pubs[src].readContract({ address: DRAW, abi: ABI, functionName: 'combineOptions', args: [d.eid, 1, extra] });
  const message = encodeAbiParameters([{ type: 'uint8' }, { type: 'bytes32' }, { type: 'address' }, { type: 'uint128' }, { type: 'uint64' }], [1, keccak256(toHex('gas.station')), DRAW, 10n ** 18n, 1796376000n]);
  const q = await pubs[src].readContract({ address: s.endpoint, abi: ABI, functionName: 'quote', args: [{ dstEid: d.eid, receiver: peer, message, options: opts, payInLzToken: false }, DRAW] });
  L.lzFee = q.nativeFee * s.toWire;
  // a crossing's all-in cost now (raise gas from recent raises on src; else 470,000)
  const raises = await receiptsGas(src, await eventTxs(src, T.GateOpened));
  L.raiseGas = raises.length ? raises.sort((a, b) => (a < b ? -1 : 1))[raises.length >> 1] : 470000n;
  const gp = GS.chains[src]?.gasPrice ?? 0n;
  L.gasCost = L.raiseGas * gp; L.toll = expectedToll(L.raiseGas, gp);
  L.total = L.gasCost + L.lzFee + L.toll;
  return L;
}
export async function refreshStation() {
  const [b, h] = await Promise.all([readChain(CHAINS.base).catch(() => null), readChain(CHAINS.hedera).catch(() => null)]);
  if (b) GS.chains.base = b; if (h) GS.chains.hedera = h;
  if (!GS.usd.base) GS.usd.base = await fetch('https://coins.llama.fi/prices/current/coingecko:ethereum').then((r) => r.json()).then((j) => j.coins['coingecko:ethereum'].price).catch(() => null);
  const [l1, l2] = await Promise.all([readLane('base', 'hedera').catch(() => null), readLane('hedera', 'base').catch(() => null)]);
  if (l1) GS.lanes['base>hedera'] = l1; if (l2) GS.lanes['hedera>base'] = l2;
  GS.at = Date.now();
  return GS;
}
/** Delivery gas a crossing from srcKey to dstEid should add over the enforced minimum (0n while it already covers). */
export function adaptiveExtraGas(srcKey, dstEid) {
  const dst = Object.values(CHAINS).find((c) => c.eid === dstEid);
  return (dst && GS.lanes[`${srcKey}>${dst.key}`]?.adaptiveExtra) || 0n;
}

// ---------------------------------------------------------------- the panel
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (v != null) n.setAttribute(k, v); }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}
const num = (x) => Number(x).toLocaleString('en-US');
const nat = (k, x) => `${Number(formatEther(x)).toPrecision(4)} ${CHAINS[k].native}`;
const usd = (k, x) => (GS.usd[k] ? ` ($${(Number(formatEther(x)) * GS.usd[k]).toFixed(Number(formatEther(x)) * GS.usd[k] < 0.01 ? 5 : 3)})` : '');
const price = (k, p) => (k === 'hedera' ? `${num(p / 10n ** 10n)} tinybar` : `${(Number(p) / 1e9).toPrecision(3)} gwei`);
function drawStation() {
  const box = $('gasstation'); if (!box) return;
  const cards = Object.values(CHAINS).map((c) => {
    const s = GS.chains[c.key]; if (!s) return el('div', { class: 'gs-card muted' }, `${c.name}: reading…`);
    return el('div', { class: 'gs-card' }, el('h3', {}, c.name),
      el('dl', { class: 'kv' },
        el('dt', {}, 'Gas price'), el('dd', {}, c.key === 'base' ? `${price('base', s.gasPrice)} (base ${price('base', s.baseFee)} + tip)` : `${price('hedera', s.gasPrice)} (fixed by the network)`),
        c.key === 'base' ? [el('dt', {}, 'Traffic'), el('dd', {}, `blocks ${(s.fullness * 100).toFixed(1)} % full: ${s.busy ? 'busy, speeds bid for position' : 'low, every speed goes in the next block'}`)] : null,
        c.key === 'base' && s.scanPrices ? [el('dt', {}, `${c.scanName} gas tracker`), el('dd', {}, `slow ${s.scanPrices.slow} · average ${s.scanPrices.average} · fast ${s.scanPrices.fast} gwei`)] : null,
        el('dt', {}, 'Block time'), el('dd', {}, `${s.blockTime.toFixed(2)} s measured${s.scanBlockMs ? ` (${c.scanName}: ${s.scanBlockMs} ms)` : ''}`),
        GS.usd[c.key] ? [el('dt', {}, `${c.native} price`), el('dd', {}, `$${GS.usd[c.key].toFixed(c.key === 'hedera' ? 4 : 2)}${c.key === 'hedera' ? ' (the network\'s rate, mirror node)' : ' (mainnet ETH, DeFiLlama; testnet ETH has no value)'}`)] : null),
      el('p', { class: 'small' }, el('a', { href: c.gasPage, target: '_blank', rel: 'noopener' }, c.key === 'base' ? `${c.scanName} gas tracker →` : `The Drawbridge on ${c.scanName} →`)));
  });
  const lanes = Object.values(GS.lanes).map((L) => {
    const s = CHAINS[L.src], d = CHAINS[L.dst];
    return el('tr', {}, el('td', {}, `${s.name} → ${d.name}`),
      el('td', {}, `${num(L.enforcedGas)}`), el('td', {}, L.deliveries ? `${num(L.deliveryMax)} (of ${L.deliveries})` : 'none yet'),
      el('td', { class: L.raiseOwner ? 'warn' : 'ok' }, L.recommendedGas ? (L.raiseOwner ? `${num(L.recommendedGas)}: the page adds ${num(L.adaptiveExtra)}; owner should raise the minimum` : 'covered') : '—'),
      el('td', {}, L.ackMax ? `${num(L.ackMax)} / ${num(ACK_GAS)}` : '—'),
      el('td', {}, nat(L.src, L.lzFee)), el('td', {}, `${nat(L.dst, L.returnFare)} · ${String(L.faresLeft)} fares left`),
      el('td', {}, el('b', {}, nat(L.src, L.total)), usd(L.src, L.total)));
  });
  box.replaceChildren(el('div', { class: 'gs-grid' }, cards),
    el('table', {}, el('thead', {}, el('tr', {}, ['Lane', 'Enforced delivery gas', 'Largest recent delivery', 'Recommended', 'Confirmation gas / ACK_GAS', 'LayerZero fee now', 'Return fare · moat', 'A crossing now (all-in)'].map((x) => el('th', {}, x)))), el('tbody', {}, lanes)),
    el('p', { class: 'muted small' }, `Read ${new Date(GS.at).toLocaleTimeString()}; refreshed every 15 s. A crossing now = the raise's gas (median of recent raises) × the gas price + the LayerZero fee (from Hedera it holds the prepaid return fare) + the Troll fee. The Bridge card adds the recommended extra delivery gas automatically.`));
}
if ($('gasstation')) { const go = () => refreshStation().then(drawStation).catch(() => {}); go(); setInterval(go, 15000); }
