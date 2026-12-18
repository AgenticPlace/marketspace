// watch.mjs: the Drawbridge's own LayerZero verifier, the watching half. New work, 2026-12-08.
//
// The Watch contract (src/watch.sol) is one of the verifiers the bridge requires. This service is a watcher: for
// every message our bridge sends, it
//   1. reads the packet from the sending chain's endpoint, from EVERY node listed for that chain ("rpcs"): they
//      must all show the same packet in the same block, in a transaction that succeeded,
//   2. waits until that block is as deep as the bridge's own setting on the destination asks (confirmations) and
//      is still the block those nodes hold at that height,
//   3. signs the Watch's digest for the packet and, when it holds enough signatures (quorum), sends attest().
// A watcher signs only what it read itself. With a quorum above one, run one watcher per key with --sign-only and
// collect the signatures (they are printed and kept in the state file); any account may then send them.
//
//   node script/watch.mjs --config config/porter.mainnet.json --keystore <file> --password-file <file> [--once]
//
// Library: ethers 5. The key is a keystore file; nothing is read from the environment.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { ethers } from 'ethers';
import { decodePacket } from './porter.mjs';

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const CFG = JSON.parse(readFileSync(arg('config') || 'config/porter.mainnet.json', 'utf8'));
const ONCE = !!arg('once'), SIGN_ONLY = !!arg('sign-only');
const U = ethers.utils;
const log = (...a) => console.log(new Date().toISOString().slice(0, 19) + 'Z', 'watch', ...a);
const ENDPOINT = new U.Interface(['event PacketSent(bytes encodedPayload, bytes options, address sendLibrary)']);
const ULN = 'tuple(uint64 confirmations, uint8 requiredDVNCount, uint8 optionalDVNCount, uint8 optionalDVNThreshold, address[] requiredDVNs, address[] optionalDVNs)';
const LIB = new U.Interface([`function getUlnConfig(address oapp, uint32 remoteEid) view returns (${ULN})`,
  'function hashLookup(bytes32 headerHash, bytes32 payloadHash, address dvn) view returns (bool submitted, uint64 confirmations)']);
const WATCH = new U.Interface(['function digest(bytes packetHeader, bytes32 payloadHash, uint64 confirmations) view returns (bytes32)',
  'function attest(bytes packetHeader, bytes32 payloadHash, uint64 confirmations, bytes[] signatures)', 'function quorum() view returns (uint256)', 'function isWatcher(address) view returns (bool)']);

const chains = {};
for (const [key, c] of Object.entries(CFG.chains)) {
  const rpcs = c.rpcs || [c.rpc];
  chains[key] = { key, ...c, providers: rpcs.map((r) => new ethers.providers.StaticJsonRpcProvider(r, c.chainId)) };
  chains[key].provider = chains[key].providers[0];
}
const STATE_FILE = arg('state') || CFG.watchState || 'watch-state.json';
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : { cursor: {}, packets: {} };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
const wallet = await ethers.Wallet.fromEncryptedJson(readFileSync(String(arg('keystore')), 'utf8'), readFileSync(String(arg('password-file')), 'utf8').trim());

async function scan(src) {
  const head = await src.provider.getBlockNumber(), chunk = src.logChunk || 2000, topic = ENDPOINT.getEventTopic('PacketSent');
  let from = state.cursor[src.key] ?? src.startBlock ?? head;
  while (from <= head) {
    const to = Math.min(head, from + chunk - 1);
    for (const l of await src.provider.getLogs({ address: src.endpoint, topics: [topic], fromBlock: from, toBlock: to })) {
      const packet = ENDPOINT.parseLog(l).args.encodedPayload, p = decodePacket(packet);
      if (U.getAddress(U.hexDataSlice(p.sender, 12)) !== U.getAddress(src.bridge) || state.packets[p.guid]) continue;
      const dst = Object.values(chains).find((c) => c.eid === p.dstEid);
      if (!dst || p.receiver !== U.getAddress(dst.bridge)) continue;
      state.packets[p.guid] = { src: src.key, dst: dst.key, tx: l.transactionHash, block: l.blockNumber, blockHash: l.blockHash, logIndex: l.logIndex, packet, status: 'seen' };
      log(src.key, 'packet', p.guid.slice(0, 10), 'nonce', p.nonce, 'in block', l.blockNumber);
    }
    from = to + 1; state.cursor[src.key] = from; save();
  }
}

/** True when every node for the source shows this packet, in this block, in a transaction that succeeded, `depth` blocks deep. */
async function sawIt(src, rec, depth) {
  for (const pr of src.providers) {
    const [rc, head] = await Promise.all([pr.getTransactionReceipt(rec.tx), pr.getBlockNumber()]);
    if (!rc || rc.status !== 1 || rc.blockHash !== rec.blockHash) return 'a node does not show the transaction in that block';
    if (head - rc.blockNumber < depth) return `waiting for ${depth} confirmations (${head - rc.blockNumber} so far)`;
    if ((await pr.getBlock(rc.blockNumber)).hash !== rec.blockHash) return 'the block was replaced';
    const l = rc.logs.find((x) => x.logIndex === rec.logIndex && U.getAddress(x.address) === U.getAddress(src.endpoint));
    if (!l || ENDPOINT.parseLog(l).args.encodedPayload !== rec.packet) return 'a node shows another packet';
  }
  return null;
}

async function work(guid, rec) {
  const src = chains[rec.src], dst = chains[rec.dst], p = decodePacket(rec.packet);
  const lib = new ethers.Contract(dst.receiveLib, LIB, dst.provider), watch = new ethers.Contract(dst.watch, WATCH, dst.provider);
  const cfg = await lib.getUlnConfig(p.receiver, p.srcEid), conf = cfg.confirmations;
  if (![...cfg.requiredDVNs, ...cfg.optionalDVNs].some((d) => U.getAddress(d) === U.getAddress(dst.watch))) return (rec.status = 'the bridge does not name the Watch here');
  if ((await lib.hashLookup(p.headerHash, p.payloadHash, dst.watch)).submitted) return (rec.status = 'attested');
  const no = await sawIt(src, rec, conf.toNumber());
  if (no) return (rec.status = no);
  if (!(await watch.isWatcher(wallet.address))) return (rec.status = 'this key is not a watcher');
  const digest = await watch.digest(p.header, p.payloadHash, conf);
  rec.signatures = { ...(rec.signatures || {}), [wallet.address]: await wallet.signMessage(U.arrayify(digest)) }; rec.confirmations = conf.toString(); save();
  const sigs = Object.entries(rec.signatures).filter(([a]) => U.isAddress(a)).sort((x, y) => (BigInt(x[0]) < BigInt(y[0]) ? -1 : 1)).map(([, s]) => s);
  const quorum = (await watch.quorum()).toNumber();
  if (SIGN_ONLY || sigs.length < quorum) return (rec.status = `signed (${sigs.length} of ${quorum})`);
  const tx = await watch.connect(wallet.connect(dst.provider)).attest(p.header, p.payloadHash, conf, sigs); await tx.wait();
  rec.attest = tx.hash; log(dst.key, 'attested', guid.slice(0, 10), tx.hash);
  return (rec.status = 'attested');
}

async function round() {
  for (const c of Object.values(chains)) await scan(c).catch((e) => log(c.key, 'scan failed:', String(e.message).slice(0, 160)));
  for (const [guid, rec] of Object.entries(state.packets)) {
    if (rec.status === 'attested') continue;
    const before = rec.status;
    try { await work(guid, rec); } catch (e) { rec.status = 'error: ' + String(e.reason || e.message).slice(0, 160); }
    if (rec.status !== before) log(rec.dst, guid.slice(0, 10), rec.status);
    save();
  }
}
if (ONCE) await round(); else { log('watching', Object.keys(chains).join(' and '), 'as', wallet.address); for (;;) { await round(); await new Promise((r) => setTimeout(r, (CFG.pollSeconds || 15) * 1000)); } }
