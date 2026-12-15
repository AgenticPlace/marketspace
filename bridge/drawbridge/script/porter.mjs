// porter.mjs: the Drawbridge's own LayerZero executor, the delivering half. New work, 2026-12-08.
//
// The Porter contract (src/porter.sol) on the sending chain is paid for each delivery. This service makes the
// delivery on the other chain. For every message our bridge sends through LayerZero it
//   1. reads the packet from the sending chain's endpoint (PacketSent) and checks the Porter was the paid executor,
//   2. waits until the verifiers the bridge pinned have attested it on the destination (the receive library's
//      verifiable()), then commits that verification (commitVerification): any account may,
//   3. sends the native drops the message asked for, then calls the endpoint's lzReceive with the gas it asked for.
// It cannot change a message: the endpoint delivers only the payload the verifiers attested. If it stops, messages
// wait; any account can deliver them with the same two calls.
//
//   node script/porter.mjs --config config/porter.mainnet.json --keystore <file> --password-file <file> [--once]
//   node script/porter.mjs --config <file> --unlocked 0x…    a node-held account (anvil forks: the rehearsal)
//   node script/porter.mjs --config <file> --list            print what is waiting, as JSON, and send nothing
//
// State (which packets are done, which drops were sent) is kept in the file the config names, so a restart never
// pays a drop twice. Library: ethers 5. No key is read from the environment.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { ethers } from 'ethers';

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const CFG = JSON.parse(readFileSync(arg('config') || 'config/porter.mainnet.json', 'utf8'));
const ONCE = !!arg('once'), LIST = !!arg('list');
const U = ethers.utils, BN = ethers.BigNumber;
const log = (...a) => console.log(new Date().toISOString().slice(0, 19) + 'Z', ...a);

const ENDPOINT = new U.Interface([
  'event PacketSent(bytes encodedPayload, bytes options, address sendLibrary)',
  'function inboundPayloadHash(address receiver, uint32 srcEid, bytes32 sender, uint64 nonce) view returns (bytes32)',
  'function lazyInboundNonce(address receiver, uint32 srcEid, bytes32 sender) view returns (uint64)',
  'function lzReceive((uint32 srcEid, bytes32 sender, uint64 nonce) origin, address receiver, bytes32 guid, bytes message, bytes extraData) payable',
]);
const ULN = 'tuple(uint64 confirmations, uint8 requiredDVNCount, uint8 optionalDVNCount, uint8 optionalDVNThreshold, address[] requiredDVNs, address[] optionalDVNs)';
const RECEIVE_LIB = new U.Interface([
  `function getUlnConfig(address oapp, uint32 remoteEid) view returns (${ULN})`,
  `function verifiable(${ULN} config, bytes32 headerHash, bytes32 payloadHash) view returns (bool)`,
  'function commitVerification(bytes packetHeader, bytes32 payloadHash)',
]);
const SEND_LIB = new U.Interface(['event ExecutorFeePaid(address executor, uint256 fee)']);

/** PacketV1Codec: version 1 · nonce 8 · srcEid 4 · sender 32 · dstEid 4 · receiver 32 (the 81-byte header) · guid 32 · message. */
export function decodePacket(hex) {
  const b = U.arrayify(hex), h = (a, z) => U.hexlify(b.slice(a, z));
  return { header: h(0, 81), nonce: BN.from(h(1, 9)).toString(), srcEid: Number(h(9, 13)), sender: h(13, 45), dstEid: Number(h(45, 49)), receiver: U.getAddress(h(61, 81)),
    guid: h(81, 113), message: h(113, b.length), payloadHash: U.keccak256(h(81, b.length)), headerHash: U.keccak256(h(0, 81)) };
}
/** Type-3 options: 0x0003, then [worker 1][size 2][type 1][data]. The executor's (worker 1): delivery gas (type 1) summed, native drops (type 2) listed. */
export function decodeOptions(hex) {
  const b = U.arrayify(hex), out = { gas: BN.from(0), drops: [] };
  if (b.length < 2 || b[0] !== 0 || b[1] !== 3) throw new Error('options are not type 3');
  for (let i = 2; i < b.length;) {
    const worker = b[i], size = (b[i + 1] << 8) | b[i + 2], kind = b[i + 3], d = b.slice(i + 4, i + 3 + size);
    if (size === 0 || i + 3 + size > b.length) throw new Error('broken options');
    if (worker === 1) {
      if (kind === 1 && d.length === 16) out.gas = out.gas.add(BN.from(d));
      else if (kind === 2 && d.length === 48) out.drops.push({ amount: BN.from(d.slice(0, 16)), to: U.getAddress(U.hexlify(d.slice(28, 48))) });
      else throw new Error('an executor option the Porter does not offer: type ' + kind);
    }
    i += 3 + size;
  }
  return out;
}

const chains = {};
for (const [key, c] of Object.entries(CFG.chains)) chains[key] = { key, ...c, provider: new ethers.providers.StaticJsonRpcProvider(c.rpc, c.chainId) };
const STATE_FILE = CFG.state || 'porter-state.json';
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : { cursor: {}, packets: {} };
const save = () => { if (!LIST) writeFileSync(STATE_FILE, JSON.stringify(state, null, 1)); };

async function signerFor(c) {
  if (arg('unlocked')) return c.provider.getSigner(String(arg('unlocked')));
  const ks = arg('keystore'), pf = arg('password-file');
  if (!ks || !pf) throw new Error('give --keystore and --password-file, or --unlocked for a node-held account');
  if (!signerFor.wallet) signerFor.wallet = await ethers.Wallet.fromEncryptedJson(readFileSync(String(ks), 'utf8'), readFileSync(String(pf), 'utf8').trim());
  return signerFor.wallet.connect(c.provider);
}

/** New packets from our bridge on `src`, for which our Porter was the paid executor. */
async function scan(src) {
  const head = await src.provider.getBlockNumber(), chunk = src.logChunk || 2000;
  let from = state.cursor[src.key] ?? src.startBlock ?? head;
  const topic = ENDPOINT.getEventTopic('PacketSent'), paid = SEND_LIB.getEventTopic('ExecutorFeePaid');
  while (from <= head) {
    const to = Math.min(head, from + chunk - 1);
    const logs = await src.provider.getLogs({ address: src.endpoint, topics: [topic], fromBlock: from, toBlock: to });
    for (const l of logs) {
      const ev = ENDPOINT.parseLog(l), p = decodePacket(ev.args.encodedPayload);
      if (U.getAddress(U.hexDataSlice(p.sender, 12)) !== U.getAddress(src.bridge) || state.packets[p.guid]) continue;
      const rc = await src.provider.getTransactionReceipt(l.transactionHash);
      const fee = rc.logs.filter((x) => x.topics[0] === paid && U.getAddress(x.address) === U.getAddress(src.sendLib)).map((x) => SEND_LIB.parseLog(x).args)
        .find((a) => U.getAddress(a.executor) === U.getAddress(src.porter));
      if (!fee) { log(src.key, 'packet', p.guid.slice(0, 10), 'was given to another executor: left alone'); state.packets[p.guid] = { skip: 'another executor' }; continue; }
      const dst = Object.values(chains).find((c) => c.eid === p.dstEid);
      if (!dst) { state.packets[p.guid] = { skip: 'unknown destination ' + p.dstEid }; continue; }
      state.packets[p.guid] = { src: src.key, dst: dst.key, tx: l.transactionHash, block: l.blockNumber, packet: ev.args.encodedPayload, options: ev.args.options, fee: fee.fee.toString(), status: 'sent', drops: {} };
      log(src.key, 'packet', p.guid.slice(0, 10), 'nonce', p.nonce, 'to', dst.key, 'paid', fee.fee.toString());
    }
    from = to + 1; state.cursor[src.key] = from; save();
  }
}

/** Move one packet as far as it can go now. Returns its status. */
async function work(guid, rec) {
  const dst = chains[rec.dst], p = decodePacket(rec.packet), o = decodeOptions(rec.options);
  const ep = new ethers.Contract(dst.endpoint, ENDPOINT, dst.provider), lib = new ethers.Contract(dst.receiveLib, RECEIVE_LIB, dst.provider);
  const stored = await ep.inboundPayloadHash(p.receiver, p.srcEid, p.sender, p.nonce);
  if (stored === ethers.constants.HashZero) {
    if ((await ep.lazyInboundNonce(p.receiver, p.srcEid, p.sender)).gte(p.nonce)) { rec.status = 'delivered'; return rec.status; } // someone delivered it
    const cfg = await lib.getUlnConfig(p.receiver, p.srcEid);
    if (!(await lib.verifiable(cfg, p.headerHash, p.payloadHash))) { rec.status = 'waiting for the verifiers'; return rec.status; }
    if (LIST) { rec.status = 'verified: ready to commit'; return rec.status; }
    const tx = await lib.connect(await signerFor(dst)).commitVerification(p.header, p.payloadHash); await tx.wait();
    rec.commit = tx.hash; log(dst.key, 'committed', guid.slice(0, 10), tx.hash); save();
  } else if (stored !== p.payloadHash) { rec.status = 'the destination holds another payload for this nonce'; return rec.status; }
  if (LIST) { rec.status = 'committed: ready to deliver'; return rec.status; }
  const signer = await signerFor(dst);
  for (let i = 0; i < o.drops.length; i++) { // drops first, each once: the moat must hold the return fare before the answer is sent
    if (rec.drops[i]) continue;
    const tx = await signer.sendTransaction({ to: o.drops[i].to, value: o.drops[i].amount.mul(dst.toWire || 1), gasLimit: dst.dropGas || 100000 }); rec.drops[i] = tx.hash; save(); await tx.wait();
    log(dst.key, 'drop', o.drops[i].amount.toString(), 'to', o.drops[i].to, tx.hash);
  }
  const call = [{ srcEid: p.srcEid, sender: p.sender, nonce: p.nonce }, p.receiver, p.guid, p.message, '0x'];
  const gasLimit = o.gas.add(dst.callOverhead || 150000);
  try { await ep.connect(signer).callStatic.lzReceive(...call, { gasLimit }); } catch (e) { rec.status = 'delivery would fail: ' + String(e.reason || e.message).slice(0, 120); return rec.status; }
  const tx = await ep.connect(signer).lzReceive(...call, { gasLimit }); const rc = await tx.wait();
  rec.deliver = tx.hash; rec.gasUsed = rc.gasUsed.toString(); rec.status = 'delivered'; log(dst.key, 'delivered', guid.slice(0, 10), tx.hash, 'gas', rec.gasUsed);
  return rec.status;
}

async function round() {
  for (const c of Object.values(chains)) await scan(c).catch((e) => log(c.key, 'scan failed:', String(e.message).slice(0, 160)));
  for (const [guid, rec] of Object.entries(state.packets)) {
    if (rec.skip || rec.status === 'delivered') continue;
    const before = rec.status;
    try { await work(guid, rec); } catch (e) { rec.status = 'error: ' + String(e.reason || e.message).slice(0, 160); }
    if (rec.status !== before) log(rec.dst, guid.slice(0, 10), rec.status);
    save();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  if (LIST) {
    await round();
    console.log(JSON.stringify(Object.entries(state.packets).filter(([, r]) => !r.skip).map(([guid, r]) => { const p = decodePacket(r.packet); return { guid, src: r.src, dst: r.dst, status: r.status, header: p.header, payloadHash: p.payloadHash, nonce: p.nonce }; }), null, 1));
  } else if (ONCE) { await round(); } else {
    log('porter: watching', Object.keys(chains).join(' and '));
    for (;;) { await round(); await new Promise((r) => setTimeout(r, (CFG.pollSeconds || 15) * 1000)); }
  }
}
