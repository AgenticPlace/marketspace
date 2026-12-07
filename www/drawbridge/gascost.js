/* gascost.js: the cost of a Drawbridge crossing, hop by hop, computed from transaction receipts only.
 * New work, 2026-12-04 (operator: "calculate the amount of gas used in the bridge hops ... include the trollfee in the
 * overall calculation of the gas cost and display that cost in the UI"). Zero dependencies; plain BigInt. Used by
 * drawbridge-cross.js (the tracker and the quote) and by bridge/drawbridge/script/crossing-costs.mjs (the docs table).
 *
 * What a receipt tells us (checked against the live crossings, test/logs/2026-12-04/drawbridge-crossing-costs.log):
 *   gas cost   = gasUsed × effectiveGasPrice (+ l1Fee on Base, the OP-stack L1 data fee). On Hedera this equals the mirror
 *                node's charged_tx_fee to the tinybar (gasUsed × 173 tinybars on 2026-12-04).
 *   LayerZero  = ExecutorFeePaid.fee + Σ DVNFeePaid.fees (the send library's events); their sum is exactly the value the
 *                bridge forwards to the endpoint (treasury fee 0 on these pathways).
 *   Troll fee  = TollTaken(payer, callFee, toll, toMoat, tfee): toll = callFee × 1.1618…; callFee = (raise's gas +
 *                42,000) × gas price; toMoat = callFee + 61.8 % of the surcharge (pays the return hop); tfee = the rest.
 *   Return hop = AckFunded(id, fee) in the destination's delivery transaction: the moat pays the confirmation message.
 * Units: receipts' gas price and value are wire units (wei on Base, weibars on Hedera); amounts inside the EVM (the fee
 * events, TollTaken, AckFunded) are wei on Base and tinybars on Hedera, so they are multiplied by `evmToWire` (1 or 1e10).
 */
export const TOPIC = {
  ExecutorFeePaid: '0x61ed099e74a97a1d7f8bb0952a88ca8b7b8ebd00c126ea04671f92a81213318a',
  DVNFeePaid: '0x07ea52d82345d6e838192107d8fd7123d9c2ec8e916cd0aad13fd2b60db24644',
  TollTaken: '0xd84a42034b7db02e3e8cfc33d319b15c8265a2ee05e9443ffbdcca8ac95330e9',
  AckFunded: '0xf231df5c69d8ca27ddb8cf0eb9ee15a8bd903ee7a6d5f8d7f90f75c173cb5170',
};
export const GOLDEN_TOLL_WAD = 1161803398874989485n, WAD = 10n ** 18n, TOLL_EXTRA_GAS = 42000n;
// Gas a raise uses that its own toll does not count. The contract measures from its first line to just before it pays the
// Troll and adds 42,000; the transaction's gasUsed also holds the intrinsic gas and the Troll's own work. Measured on live
// receipts as gasUsed - callFee / gas price: 28,562 (Hedera) and 28,086 (Base) on 2026-12-07, 45,186 on 2026-12-05
// (test/logs/2026-12-07/drawbridge-quote-vs-receipt.log). The smallest is used, so the toll shown leans high, never low.
export const TOLL_OUTSIDE_GAS = 28000n;

const big = (h) => (h == null || h === '0x' || h === '' ? 0n : BigInt(h));
const word = (data, i) => BigInt('0x' + data.slice(2 + 64 * i, 2 + 64 * (i + 1)));

/** Cost of one transaction. receipt and tx are raw JSON-RPC objects (hex strings). */
export function costOf(receipt, tx, evmToWire = 1n) {
  const gasUsed = big(receipt.gasUsed), gasPrice = big(receipt.effectiveGasPrice) || big(tx?.gasPrice);
  const l1Fee = big(receipt.l1Fee);
  const out = { hash: receipt.transactionHash, ok: big(receipt.status) === 1n, from: receipt.from, gasUsed, gasPrice, l1Fee,
    gasCost: gasUsed * gasPrice + l1Fee, value: big(tx?.value), lzFee: 0n, toll: null, ackFee: null };
  for (const l of receipt.logs || []) {
    const t = l.topics?.[0];
    if (t === TOPIC.ExecutorFeePaid) out.lzFee += word(l.data, 1) * evmToWire;
    else if (t === TOPIC.DVNFeePaid) { const off = Number(word(l.data, 2) / 32n), n = Number(word(l.data, off)); for (let k = 1; k <= n; k++) out.lzFee += word(l.data, off + k) * evmToWire; }
    else if (t === TOPIC.TollTaken) { out.payer = l.topics[1] ? '0x' + l.topics[1].slice(-40).toLowerCase() : null; out.toll = { callFee: word(l.data, 0) * evmToWire, toll: word(l.data, 1) * evmToWire, toMoat: word(l.data, 2) * evmToWire, tfee: word(l.data, 3) * evmToWire }; }
    else if (t === TOPIC.AckFunded) out.ackFee = word(l.data, 0) * evmToWire;
  }
  // a raise: the sender's value = LayerZero fee + toll + refund; the refund comes straight back in the same transaction.
  // A smart account's raise arrives inside a relayer's transaction (EIP-7702, ERC-4337): the outer value is not the
  // sender's, so the refund cannot be read from it and is left null; `relayed` says the gas was fronted by the relayer.
  if (out.toll) {
    out.relayed = !!out.payer && !!receipt.from && out.payer !== receipt.from.toLowerCase();
    const refund = out.value - out.lzFee - out.toll.toll;
    out.refund = out.relayed || refund < 0n ? null : refund;
  }
  return out;
}

/** What the person paid for a crossing on its source chain: gas of every step + LayerZero fee + Troll fee. */
export function senderTotal(steps) {
  const t = { gasUsed: 0n, gasCost: 0n, lzFee: 0n, toll: 0n, total: 0n };
  for (const s of steps.filter(Boolean)) {
    t.gasUsed += s.gasUsed; t.gasCost += s.gasCost;
    if (s.toll) { t.lzFee += s.lzFee; t.toll += s.toll.toll; }
  }
  t.total = t.gasCost + t.lzFee + t.toll;
  return t;
}

/** The expected Troll fee before sending. raiseGas is the whole transaction's expected gasUsed; the contract's callFee
 *  counts (gasUsed - TOLL_OUTSIDE_GAS) of it, the 42,000 already inside. Until 2026-12-07 this was (raiseGas + 42,000),
 *  which showed a toll 19 % (Base) to 30 % (Hedera) above the one charged. gasPrice is the price the chain charges. */
export const expectedToll = (raiseGas, gasPrice) => ((raiseGas > TOLL_OUTSIDE_GAS ? raiseGas - TOLL_OUTSIDE_GAS : TOLL_EXTRA_GAS) * gasPrice * GOLDEN_TOLL_WAD) / WAD;

/** Fetch a receipt and its transaction over JSON-RPC (raw hex, so the same objects work in the page and in Node). */
export async function fetchCost(rpcUrl, hash, evmToWire = 1n) {
  const rpc = (method, params) => fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    .then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error.message); return j.result; });
  const [receipt, tx] = await Promise.all([rpc('eth_getTransactionReceipt', [hash]), rpc('eth_getTransactionByHash', [hash])]);
  if (!receipt) return null;
  return costOf(receipt, tx, evmToWire);
}

/** Queue position by tip (gas settings, 2026-12-04). h = eth_feeHistory(10 blocks, [25, 50, 90]). Low traffic (blocks under
 *  the EIP-1559 50 % target): the floor tip for every speed, since the next block has room. Busy: pct 0/1/2 = the 25th/50th/
 *  90th percentile of recent tips (median across the blocks), times mul/4; clamped to [floor, ceil]. Never derived from
 *  eth_maxPriorityFeePerGas, which on a quiet chain echoes our own last tip and compounds under a multiplier. */
export function tierTip(h, pct, mul, floor = 1000000n, ceil = 500000000n, busyRatio = 0.5) {
  const base = BigInt(h.baseFeePerGas[h.baseFeePerGas.length - 1]);
  const ratios = (h.gasUsedRatio || []).map(Number), ratio = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 0;
  const busy = ratio >= busyRatio;
  let tip = floor;
  if (busy) {
    const v = (h.reward || []).map((r) => BigInt(r[pct] || '0x0')).filter((x) => x > 0n).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const p = v.length ? v[v.length >> 1] : 0n;
    tip = ((p > floor ? p : floor) * mul) / 4n;
  }
  if (tip > ceil) tip = ceil;
  return { base, tip, busy, ratio, maxFee: base * 2n + tip, eff: base + tip };
}

