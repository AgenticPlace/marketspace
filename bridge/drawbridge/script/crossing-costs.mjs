// crossing-costs.mjs: gas used and cost of every hop of the recorded live crossings, read from receipts.
// Uses the page's own calculator (www/drawbridge/gascost.js), so the docs and the UI compute the same numbers.
// Run: node bridge/drawbridge/script/crossing-costs.mjs [--write]   (--write stores the result in deployments/testnet.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fetchCost, senderTotal } from '../../../www/drawbridge/gascost.js';

const DEP = fileURLToPath(new URL('../deployments/testnet.json', import.meta.url));
const CH = {
  base: { name: 'Base Sepolia', rpc: 'https://sepolia.base.org', unit: 'ETH', evmToWire: 1n },
  hedera: { name: 'Hedera testnet', rpc: 'https://testnet.hashio.io/api', unit: 'HBAR', evmToWire: 10n ** 10n },
};
const f = (x, u) => `${(Number(x) / 1e18).toPrecision(5)} ${u}`;
const chainOf = (link) => (link.includes('hashscan') ? 'hedera' : 'base');
const dep = JSON.parse(readFileSync(DEP, 'utf8'));
const out = [];
for (const c of dep.crossings) {
  const src = chainOf(c.steps[0].link), dst = src === 'base' ? 'hedera' : 'base';
  console.log(`\n${c.direction}  (crossing ${c.id})`);
  const rows = [];
  for (const s of c.steps) {
    const ch = chainOf(s.link), k = CH[ch];
    const r = await fetchCost(k.rpc, s.tx, k.evmToWire);
    const hop = /native drop by/.test(s.step) ? 'hop: native drop (executor)' : /delivered/.test(s.step) ? 'hop 1: delivery' : /confirmed/.test(s.step) ? 'hop 2: confirmation' : /redeem/.test(s.step) ? 'after' : 'source';
    rows.push({ ...r, step: s.step, chain: ch, hop });
    let line = `  ${hop.padEnd(20)} ${k.name.padEnd(15)} ${s.step.slice(0, 44).padEnd(44)} gas ${String(r.gasUsed).padStart(9)} × ${r.gasPrice} = ${f(r.gasCost, k.unit)}`;
    if (r.l1Fee) line += ` (incl. L1 data ${f(r.l1Fee, k.unit)})`;
    if (!r.ok) line += '  REVERTED';
    console.log(line);
    if (r.toll) console.log(`  ${''.padEnd(20)} LayerZero fee ${f(r.lzFee, k.unit)} · Troll fee ${f(r.toll.toll, k.unit)} (callFee ${f(r.toll.callFee, k.unit)}; to moat ${f(r.toll.toMoat, k.unit)}, to RoyalT ${f(r.toll.toRoyalT, k.unit)}) · sent ${f(r.value, k.unit)}, refunded ${f(r.refund, k.unit)}`);
    if (r.ackFee != null) console.log(`  ${''.padEnd(20)} return message fee ${f(r.ackFee, k.unit)}, paid by the ${k.name} moat (gas above paid by the LayerZero executor)`);
    if (hop === 'hop 2: confirmation') console.log(`  ${''.padEnd(20)} (gas above paid by the LayerZero executor from the moat's return fee)`);
  }
  const mine = rows.filter((r) => r.hop === 'source');
  const t = senderTotal(mine);
  const u = CH[src].unit;
  const hops = rows.filter((r) => r.hop.startsWith('hop'));
  const allGas = [...mine, ...hops].reduce((a, r) => a + r.gasUsed, 0n);
  console.log(`  TOTAL paid by the sender on ${CH[src].name}: ${f(t.total, u)} = gas ${f(t.gasCost, u)} (${t.gasUsed} gas over ${mine.length} tx${mine.some((r) => !r.ok) ? ', incl. the reverted try' : ''}) + LayerZero ${f(t.lzFee, u)} + Troll fee ${f(t.toll, u)}`);
  console.log(`  gas used across the crossing: ${allGas} (source ${t.gasUsed} + delivery ${hops[0]?.gasUsed ?? '?'} on ${CH[dst].name} + confirmation ${hops[1]?.gasUsed ?? '?'} on ${CH[src].name})`);
  out.push({ direction: c.direction, id: c.id, sourceChain: src, unit: u,
    hops: rows.map((r) => ({ hop: r.hop, chain: r.chain, step: r.step, tx: r.hash, ok: r.ok, gasUsed: String(r.gasUsed), gasPrice: String(r.gasPrice), l1Fee: String(r.l1Fee), gasCost: String(r.gasCost),
      ...(r.toll ? { lzFee: String(r.lzFee), trollFee: String(r.toll.toll), callFee: String(r.toll.callFee), toMoat: String(r.toll.toMoat), toRoyalT: String(r.toll.toRoyalT), value: String(r.value), refund: String(r.refund) } : {}),
      ...(r.ackFee != null ? { returnFeeFromMoat: String(r.ackFee) } : {}) })),
    senderTotal: { gasUsed: String(t.gasUsed), gasCost: String(t.gasCost), lzFee: String(t.lzFee), trollFee: String(t.toll), total: String(t.total) },
    gasUsedAllHops: String(allGas) });
}
console.log('\nUnits: wei (Base) and weibars (Hedera; 1 HBAR = 1e18 weibars on the wire). Calculator: www/drawbridge/gascost.js.');
if (process.argv.includes('--write')) { dep.costs = { _about: 'Gas used and cost of every hop, from receipts (node bridge/drawbridge/script/crossing-costs.mjs --write)', crossings: out }; writeFileSync(DEP, JSON.stringify(dep, null, 1) + '\n'); console.log('written: deployments/testnet.json costs'); }
