<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/deploy-core.js: the engine under the OVERLORD's deployers (inft.js, launch.js). New work, 2026-12-15, taken
 * out of inft.js so both pages prove, check and send in the same way.
 * It holds no list and builds no deployment: a step is {id, n, to, data, value, gas, check, source?, signer} from a file
 * written by deploy/publish_inft.py or deploy/publish_mindx.py, which is what was rehearsed on copies of the live chains.
 * A "list" here is {deployer, factory, factoryCodeHash, create2, create2CodeHash}: who signs, and through what. */
import { concat, getAddress, keccak256, pad, size, slice, toHex } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';

export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
export const why = (e) => (e && (e.shortMessage || e.details || e.message) || String(e)).split('\n')[0].slice(0, 220);
const PROXY_HASH = keccak256('0x67363d3d37363d34f03d5260086018f3');
const word = (hex, i) => { const w = hex.slice(2 + 64 * i, 66 + 64 * i); return w.length === 64 ? BigInt('0x' + w) : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Create3d.addressOf(deployer, salt), computed here */
export function landsAt(L, salt) {
  const ns = keccak256(concat([L.deployer, salt]));
  const proxy = slice(keccak256(concat(['0xff', L.factory, ns, PROXY_HASH])), 12);
  return getAddress(slice(keccak256(concat(['0xd694', proxy, '0x01'])), 12));
}
/** a CREATE2 proxy's address for a salt and creation bytes, computed here: one different byte is another address */
export const landsAt2 = (L, salt, init) => getAddress(slice(keccak256(concat(['0xff', L.create2, salt, keccak256(init)])), 12));
/** the salt and creation bytes inside a deployment: Create3d's deploy(bytes32,bytes), or the CREATE2 proxy's salt and bytes */
export function unpack(data, via) {
  if (via === 'create2') return { salt: slice(data, 0, 32), init: slice(data, 32) };
  const salt = slice(data, 4, 36), len = Number(BigInt(slice(data, 68, 100)));
  return { salt, init: slice(data, 100, 100 + len) };
}

/** true = done, false = not done, null = could not be read */
export async function check(pub, c) {
  try {
    if (c.any) { const r = await Promise.all(c.any.map((x) => check(pub, x))); return r.some((x) => x === true) ? true : r.some((x) => x === null) ? null : false; }
    if (c.all) { const r = await Promise.all(c.all.map((x) => check(pub, x))); return r.some((x) => x === false) ? false : r.some((x) => x === null) ? null : true; }
    if (c.kind === 'code') { const code = await pub.getCode({ address: c.at }); return !!code && code.length > 2; }
    // a call that reverts, or an address with no code yet, is "not done"; a node that does not answer is "could not be read"
    let out; try { out = (await pub.call({ to: c.to, data: c.data })).data || '0x'; } catch (e) { if (!reverted(e)) return null; out = '0x'; }
    if (c.kind === 'equals') return out.toLowerCase() === c.expect.toLowerCase();
    const w = word(out, c.word); if (w === null) return false;
    return c.expect === 'nonzero' ? w !== 0n : w === BigInt(c.expect);
  } catch (e) { return null; }
}
/** did the contract refuse, as opposed to the node not answering? */
export function reverted(e) {
  for (let x = e, i = 0; x && i < 8; x = x.cause, i++) {
    if (/Timeout|HttpRequest|WebSocket|RpcRequest.*Limit/.test(x.name || '')) return false;
    if (x.code === 3 || /revert/i.test((x.name || '') + ' ' + (x.details || '') + ' ' + (x.shortMessage || ''))) return true;
  }
  return false;
}

/** the faults of one deployment step, checked against itself: bytes, build, arguments, salt, address, receiver, value */
export function faultsOf(L, s) {
  const src = s.source, two = src.via === 'create2', u = unpack(s.data, src.via), bad = [];
  if (keccak256(u.init) !== src.initHash) bad.push('the bytes do not hash to the recorded value');
  if (keccak256(slice(u.init, 0, src.bytes)) !== src.creationHash) bad.push('the creation code is not the recorded build');
  const tail = size(u.init) > src.bytes ? slice(u.init, src.bytes) : '0x'; // slice() refuses an empty tail
  if (tail !== src.args.toLowerCase()) bad.push('the constructor arguments differ');
  if (u.salt !== keccak256(new TextEncoder().encode(src.salt))) bad.push('the salt is not the label shown');
  if (!same(two ? landsAt2(L, u.salt, u.init) : landsAt(L, u.salt), s.at)) bad.push('it would not land at the address shown');
  if (!same(s.to, two ? L.create2 : L.factory)) bad.push('it is not sent to the ' + (two ? 'CREATE2 proxy' : 'factory'));
  // the whole call, rebuilt: deploy(bytes32,bytes) with this salt and these bytes, and not one byte more
  const whole = two ? concat([u.salt, u.init]) : concat(['0xcdcb760a', u.salt, pad('0x40'), pad(toHex(size(u.init))), u.init, toHex(new Uint8Array((32 - (size(u.init) % 32)) % 32))]);
  if (whole !== s.data.toLowerCase()) bad.push('the call is not exactly the salt and these bytes');
  if (BigInt(s.value) !== 0n) bad.push('it sends value');
  return bad;
}
/** the faults of a chain: is it the chain, and is the factory its deployments go through the canonical one? */
export async function chainFaults(L, c, pub) {
  const faults = [], notes = [], id = await pub.getChainId().catch(() => null);
  if (id !== c.chainId) faults.push('the RPC did not answer as chain ' + c.chainId);
  if (c.steps.some((s) => s.source && s.source.via === 'create2')) { // this list never touches Create3d: its factory is the CREATE2 proxy
    const px = await pub.getCode({ address: L.create2 }).catch(() => null);
    if (!px || keccak256(px) !== L.create2CodeHash) faults.push('the CREATE2 proxy on this chain is absent, unread or not the canonical one');
    else notes.push('The CREATE2 proxy on ' + c.name + ' is the canonical one.');
    return { faults, notes };
  }
  let code = null, read = true; try { code = await pub.getCode({ address: L.factory }); } catch (e) { read = false; }
  const there = !!code && code.length > 2, places = c.steps[0].id === 'create3d';
  if (!read) faults.push('the factory could not be read');
  else if (there && keccak256(code) !== L.factoryCodeHash) faults.push('the code at the factory address is not the canonical Create3d');
  else if (!there && !places) faults.push('the factory is absent and the list does not place it');
  else if (!there && !same(c.steps[0].check.at, L.factory)) faults.push('the first step does not place the factory');
  else notes.push(there ? 'The factory on ' + c.name + ' is the canonical Create3d.' : 'The factory is not on ' + c.name + ' yet: step 1 places it, and it is checked again before every deployment.');
  return { faults, notes };
}
/** read again at the moment of signing: a deployment only goes through the canonical factory */
export async function guardFactory(L, c, s, pub) {
  const two = s.source && s.source.via === 'create2'; if (!two && !same(s.to, L.factory)) return;
  const code = await pub.getCode({ address: two ? L.create2 : L.factory });
  if (!code || keccak256(code) !== (two ? L.create2CodeHash : L.factoryCodeHash)) throw new Error('The ' + (two ? 'CREATE2 proxy on ' + c.name + ' is not the canonical one' : 'factory on ' + c.name + ' is not the canonical Create3d') + '. Nothing was sent.');
}

/** put the wallet on this chain, offering the chain to a wallet that does not know it (0G, Hedera, Injective) */
export async function onChain(eth, c) {
  const id = '0x' + c.chainId.toString(16), to = () => eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
  if (Number(await eth.request({ method: 'eth_chainId' })) !== c.chainId) {
    try { await to(); } catch (e) {
      if (!e || (e.code !== 4902 && !(e.data && e.data.originalError && e.data.originalError.code === 4902))) throw e;
      await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: c.name, rpcUrls: [c.rpc], blockExplorerUrls: [c.explorer], nativeCurrency: { name: c.coin, symbol: c.coin, decimals: 18 } }] });
      await to();
    }
  }
  return Number(await eth.request({ method: 'eth_chainId' }));
}

/** One transaction. Dry run, wallet, receipt. `on(stage, detail)` reports: dry, sign, sent, mined.
 * retry: dry-run again for so many ms, because a public node can be a block behind the step before. */
export async function send({ L, c, s, pub, eth, account, on = () => {}, before = async () => {}, retry = 0 }) {
  await guardFactory(L, c, s, pub);
  const call = { account, to: s.to, data: s.data, value: BigInt(s.value) };
  on('dry'); const until = Date.now() + retry;
  for (;;) {
    try { await pub.call(call); break; } catch (e) { if (Date.now() >= until) throw new Error('The dry run failed, so nothing was sent: ' + why(e)); await sleep(2000); }
  }
  let gas = null; try { gas = await pub.estimateGas(call); } catch (e) { /* the wallet estimates */ }
  await before();   // the wallet, asked again at the last moment
  on('sign', gas);
  const tx = { from: account, to: s.to, data: s.data }; if (gas) tx.gas = '0x' + (gas * 12n / 10n).toString(16);
  const hash = await eth.request({ method: 'eth_sendTransaction', params: [tx] });
  on('sent', hash);
  return mined(pub, hash, on);
}
export async function mined(pub, hash, on = () => {}) {
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
  on('mined', rc);
  if (rc.status !== 'success') throw new Error('The transaction ' + hash + ' was reverted by the chain.');
  return rc;
}
/** after a receipt: wait until the chain we read from shows the step as done */
export async function settled(pub, c, ms = 45000) {
  for (const until = Date.now() + ms; ;) { if (await check(pub, c) === true) return true; if (Date.now() >= until) return false; await sleep(2000); }
}
