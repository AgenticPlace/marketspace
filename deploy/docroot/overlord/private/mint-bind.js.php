<?php http_response_code(404); __halt_compiler(); ?>
/* Bind a name to an agent: an ar.io undername ⇄ an iNFT (iNFT_7857) and its THOT.
 *
 * The binding follows contracts/inft4/THOT_ECONOMY.md §8:
 *   1. a binding record (JSON) on Arweave, tagged Type: named-nft-binding, that names the iNFT by its CAIP id,
 *      its token-bound account, its ERC-8004 agent id, its THOT root and the undername;
 *   2. on the iNFT's chain, two attributes on the token through iNFTAttributes, written by the token's holder:
 *      `arns` = "<label>_<name>" and `binding` = "ar://<binding id>" (UTF-8, Kind.Value), the same form as the
 *      `ens` attribute iNFT #1 already carries;
 *   3. optionally the token's URI set to https://<label>_<name>.ar.io/agent.json (one more signature, and it
 *      changes how the token shows everywhere, so it is its own choice).
 *
 * Chains and addresses come from chains.json `inft.<chainId>`: Hedera testnet (296) today; the mainnet chains appear
 * here when their entries are added after the OVERLORD's deploy. Nothing is hard-coded. Raw JSON-RPC, no library.
 * Every fact is read live and is one of: a value · none · unavailable (no contract) · unreachable (no answer).
 */

const SEL = {
  ownerOf: '0x6352211e', tokenURI: '0xc87b56dd', getAgentId: '0xebe45973', thotRootOf: '0x4216c160',
  accountOf: '0x8f4e4321', get: '0x805da4ad', set: '0x3ca1ca59', setTokenURI: '0x162094c4', tokenOfRoot: '0xed7b6b94',
};
const KIND_VALUE = 1;
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
const word = (n) => BigInt(n).toString(16).padStart(64, '0');
const pad = (h) => h + '0'.repeat((64 - (h.length % 64)) % 64);
const dyn = (bytes) => word(bytes.length) + pad(hex(bytes));
const ZERO32 = '0x' + '0'.repeat(64);

/* ---------- ABI: just what these calls need ---------- */
export function callUint(sel, id) { return sel + word(id); }
export function callUintString(sel, id, s) { return sel + word(id) + word(64) + dyn(enc.encode(s)); }
/** set(uint256 tokenId, string key, uint8 kind, address source, uint256 id, bytes value) with kind Value. */
export function callSet(tokenId, key, value) {
  const k = dyn(enc.encode(key)), v = dyn(enc.encode(value));
  return SEL.set + word(tokenId) + word(192) + word(KIND_VALUE) + word(0) + word(0) + word(192 + k.length / 2) + k + v;
}
function at(h, i) { return h.slice(2 + i * 64, 2 + (i + 1) * 64); }
export function decAddress(h) { return h && h.length >= 66 ? '0x' + at(h, 0).slice(24) : ''; }
export function decString(h, base) {   // a dynamic string/bytes whose offset is word `base`
  if (!h || h.length < 130) return '';
  const off = Number(BigInt('0x' + at(h, base || 0))) * 2, len = Number(BigInt('0x' + h.slice(2 + off, 2 + off + 64)));
  const body = h.slice(2 + off + 64, 2 + off + 64 + len * 2), u = new Uint8Array(len);
  for (let i = 0; i < len; i++) u[i] = parseInt(body.slice(i * 2, i * 2 + 2), 16);
  return dec.decode(u);
}
/** get(tokenId,key) returns (bool counts, Attribute, bytes current): the third, as text. */
export function decAttr(h) { return h && h.length > 2 + 64 * 3 ? decString(h, 2) : ''; }

/* ---------- reads ---------- */
async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'RPC error'); e.data = j.error.data; throw e; } return j.result;
}
const call = (url, to, data, from) => rpc(url, 'eth_call', [Object.assign({ to, data }, from ? { from } : {}), 'latest']);
async function fact(fn) { try { const v = await fn(); return v === '' || v == null ? { state: 'none' } : { state: 'value', value: v }; } catch (e) { return { state: /revert|execution/i.test(e.message || '') ? 'none' : 'unreachable', why: e.message }; } }

/** The deployments that carry iNFTAttributes, from chains.json. */
export async function chains(root) {
  const c = await (await fetch((root || '') + 'chains.json')).json(), out = [];
  Object.keys(c.inft || {}).forEach((id) => { const d = c.inft[id]; if (d.iNFT_7857 && d.iNFTAttributes) out.push(Object.assign({ chainId: Number(id) }, d)); });
  return out;
}

/** Everything a binding needs about one token, read live. */
export async function read(d, tokenId) {
  const rpcUrl = d.rpc, code = await rpc(rpcUrl, 'eth_getCode', [d.iNFT_7857, 'latest']).catch(() => null);
  if (code == null) return { state: 'unreachable' };
  if (code === '0x') return { state: 'unavailable' };
  const [owner, uri, agentId, thotRoot, account, arns, binding, ens] = await Promise.all([
    fact(async () => decAddress(await call(rpcUrl, d.iNFT_7857, callUint(SEL.ownerOf, tokenId)))),
    fact(async () => decString(await call(rpcUrl, d.iNFT_7857, callUint(SEL.tokenURI, tokenId)))),
    fact(async () => decString(await call(rpcUrl, d.iNFT_7857, callUint(SEL.getAgentId, tokenId)))),
    fact(async () => { const h = await call(rpcUrl, d.iNFT_7857, callUint(SEL.thotRootOf, tokenId)); return h === ZERO32 ? '' : h; }),
    fact(async () => decAddress(await call(rpcUrl, d.iNFTAttributes, callUint(SEL.accountOf, tokenId)))),
    fact(async () => decAttr(await call(rpcUrl, d.iNFTAttributes, callUintString(SEL.get, tokenId, 'arns')))),
    fact(async () => decAttr(await call(rpcUrl, d.iNFTAttributes, callUintString(SEL.get, tokenId, 'binding')))),
    fact(async () => decAttr(await call(rpcUrl, d.iNFTAttributes, callUintString(SEL.get, tokenId, 'ens')))),
  ]);
  let thot = { state: 'none' };
  if (thotRoot.state === 'value' && d.THOT_v1) thot = await fact(async () => { const h = await call(rpcUrl, d.THOT_v1, SEL.tokenOfRoot + thotRoot.value.slice(2)); return BigInt(h) ? String(BigInt(h)) : ''; });
  return { state: owner.state === 'value' ? 'value' : owner.state, owner, uri, agentId, thotRoot, account, arns, binding, ens, thot };
}

/** The binding record, as THOT_ECONOMY §8 step 8 describes it. */
export function record(d, tokenId, facts, arns, target) {
  const v = (f) => (f && f.state === 'value' ? f.value : null);
  return {
    type: 'named-nft-binding', version: 1, standard: 'iNFT', namespace: 'arns',
    inft: 'eip155:' + d.chainId + '/erc721:' + d.iNFT_7857 + '/' + tokenId, chain: d.network,
    account: v(facts.account), agentId: v(facts.agentId), thot: v(facts.thotRoot) ? 'thot:' + v(facts.thotRoot).slice(2) : null,
    thotToken: v(facts.thot) && d.THOT_v1 ? 'eip155:' + d.chainId + '/erc721:' + d.THOT_v1 + '/' + v(facts.thot) : null,
    arns, url: 'https://' + arns + '.ar.io/', target: target || null, ens: v(facts.ens), issued: new Date().toISOString(),
  };
}
/** Put a binding record on Arweave (free size). `PUB` is overlord-publish.js. */
export async function publish(PUB, turbo, appName, rec, signer) {
  const tags = [
    { name: 'Content-Type', value: 'application/json' }, { name: 'App-Name', value: appName || 'OVERLORD-Names' },
    { name: 'Type', value: 'named-nft-binding' }, { name: 'Namespace', value: 'arns' }, { name: 'Standard', value: rec.thot ? 'iNFT|THOT' : 'iNFT' },
    { name: 'ArNS', value: rec.arns }, { name: 'iNFT', value: rec.inft },
  ];
  const item = await PUB.dataItem(enc.encode(JSON.stringify(rec)), tags, signer);
  await PUB.postItem(turbo, item);
  return item.id;
}

/* ---------- writes: the holder's Ethereum wallet, a dry run first ---------- */
export function evmWallets(onFound) {
  window.addEventListener('eip6963:announceProvider', (e) => { if (e.detail && e.detail.provider) onFound({ name: e.detail.info.name, provider: e.detail.provider }); });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}
export async function connect(provider, d) {
  const [from] = await provider.request({ method: 'eth_requestAccounts' });
  await onChain(provider, d);
  return from.toLowerCase();
}
/** Moves the wallet to the chain the iNFT is on, if it is not there, and reads the chain again to be sure. */
export async function onChain(provider, d) {
  const want = '0x' + d.chainId.toString(16);
  if ((await provider.request({ method: 'eth_chainId' })) !== want) {
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: want }] }); }
    catch (e) {
      if (e.code !== 4902) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: want, chainName: d.network, rpcUrls: [d.rpc], blockExplorerUrls: d.explorer ? [d.explorer] : [], nativeCurrency: { name: d.chainId === 296 || d.chainId === 295 ? 'HBAR' : 'Ether', symbol: d.chainId === 296 || d.chainId === 295 ? 'HBAR' : 'ETH', decimals: 18 } }] });
    }
    if (Number(await provider.request({ method: 'eth_chainId' })) !== d.chainId) throw new Error('The wallet is not on ' + d.network + ' yet. Switch it there and press again. Nothing was sent.');
  }
}
/** Dry run (eth_call from the holder), then the wallet. Returns the transaction hash. */
export async function write(provider, d, from, to, data, dryOnly) {
  try { await call(d.rpc, to, data, from); }
  catch (e) { throw new Error('The dry run failed: ' + (/NotAuthorized|0x[0-9a-f]{8}/i.test(String(e.data || e.message)) ? 'only the holder of the token (or its approved operator) can write it.' : e.message)); }
  if (dryOnly) return '';
  await onChain(provider, d);   // the wallet may have been moved since it connected
  return provider.request({ method: 'eth_sendTransaction', params: [{ from, to, data }] });
}
export const setAttr = (tokenId, key, value) => callSet(tokenId, key, value);
export const setURI = (tokenId, uri) => callUintString(SEL.setTokenURI, tokenId, uri);
