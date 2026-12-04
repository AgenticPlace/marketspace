// lz-evidence.mjs: the LayerZero messages of the live testnet crossings, read from their receipts: who was paid (executor,
// each DVN), how much, the send library and the PacketSent, per message. New work, 2026-12-04 (operator: "include in docs
// how layer0 is being used and the cost including evidence from testnet transactions"). Read-only.
//   node bridge/drawbridge/script/lz-evidence.mjs
const RPC = { base: 'https://sepolia.base.org', hedera: 'https://testnet.hashio.io/api' };
const TOWIRE = { base: 1n, hedera: 10n ** 10n }, UNIT = { base: 'ETH', hedera: 'HBAR' };
const T = { ExecutorFeePaid: '0x61ed099e74a97a1d7f8bb0952a88ca8b7b8ebd00c126ea04671f92a81213318a', DVNFeePaid: '0x07ea52d82345d6e838192107d8fd7123d9c2ec8e916cd0aad13fd2b60db24644',
  PacketSent: '0x1ab700d4ced0c005b164c0f789fd09fcbb0156d4c2041b8a3bfbcd961cd1567f', AckFunded: '0xf231df5c69d8ca27ddb8cf0eb9ee15a8bd903ee7a6d5f8d7f90f75c173cb5170' };
const MSGS = [ // [label, chain, tx]: every transaction that SENT a LayerZero message
  ['Base → Hedera, TRANSIT (raise)', 'base', '0x211cb4ff394bed6bcf6fe71e5a16efc28776bc7456f4ce7e09c4493ad51ced97'],
  ['Base → Hedera, CONFIRM back (sent inside the Hedera delivery)', 'hedera', '0x0f0ccd708721d36b965a45cf28d3b7ae6bbb8b459fe0d63e5fd993b80a9c9830'],
  ['Hedera → Base, TRANSIT (raise)', 'hedera', '0xf7f318258973ae889af29934cbe40af78a6c30ec6f1b1f6d6b04280cb15ac494'],
  ['Hedera → Base, CONFIRM back (sent inside the Base delivery)', 'base', '0x4d861c6a2661d4bc3232583067bd5323d59f364ad3a7764f64576517d69365d0'],
];
const rpc = (c, m, p) => fetch(RPC[c], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: p }) }).then((r) => r.json()).then((j) => j.result);
const word = (d, i) => BigInt('0x' + d.slice(2 + 64 * i, 2 + 64 * (i + 1)));
const fmt = (c, w) => `${(Number(w) / 1e18).toPrecision(5)} ${UNIT[c]}`;
const out = [];
for (const [label, c, tx] of MSGS) {
  const r = await rpc(c, 'eth_getTransactionReceipt', [tx]);
  const m = { label, chain: c, tx, executor: null, executorFee: 0n, dvns: [], sendLibrary: null, ackFunded: null };
  for (const l of r.logs) {
    const t = l.topics[0];
    if (t === T.ExecutorFeePaid) { m.executor = '0x' + l.data.slice(26, 66); m.executorFee = word(l.data, 1) * TOWIRE[c]; m.sendLibrary = l.address; }
    if (t === T.DVNFeePaid) { // (address[] required, address[] optional, uint256[] fees)
      const offReq = Number(word(l.data, 0) / 32n), nReq = Number(word(l.data, offReq)), offFee = Number(word(l.data, 2) / 32n);
      for (let k = 0; k < nReq; k++) m.dvns.push({ dvn: '0x' + l.data.slice(2 + 64 * (offReq + 1 + k) + 24, 2 + 64 * (offReq + 2 + k)), fee: word(l.data, offFee + 1 + k) * TOWIRE[c] });
    }
    if (t === T.AckFunded) m.ackFunded = word(l.data, 0) * TOWIRE[c];
    if (t === T.PacketSent) m.packetSent = true;
  }
  m.total = m.executorFee + m.dvns.reduce((a, d) => a + d.fee, 0n);
  out.push(m);
  console.log(`${label}\n  tx ${tx} (${c})\n  send library ${m.sendLibrary}; PacketSent ${m.packetSent ? 'yes' : 'no'}\n  executor ${m.executor}: ${fmt(c, m.executorFee)}`);
  for (const d of m.dvns) console.log(`  DVN ${d.dvn}: ${fmt(c, d.fee)}`);
  console.log(`  LayerZero total ${fmt(c, m.total)}${m.ackFunded != null ? `; paid from the moat (AckFunded) ${fmt(c, m.ackFunded)}` : ''}`);
}
