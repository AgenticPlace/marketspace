/* name-extras.js: what a new name gets beside its mint. mindx-names.js draws it and sends it.
 *
 * Storage: a small page that says which name it is, who minted it and where it is paid, put on Arweave. The page is
 *   under Turbo's free size and is signed by a key made for that one upload (overlord-publish.js), so no wallet is asked.
 * Payments: the minter contract itself points a new name at its owner's wallet, for ETH and for every EVM chain, in the
 *   transaction that pays for it. It takes no other address. So another receiving address, or none, is written to the
 *   name's own resolver by its owner, in the one transaction that also writes the page's address.
 * Nothing here reads or keeps a private key: text that looks like one is refused before it is used. */
import { encodeFunctionData, parseAbi, keccak256, concat, stringToHex, toHex, isAddress, getAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
export const TURBO = { upload: 'https://upload.ardrive.io', gateway: 'turbo-gateway.com' };
export const COIN = { eth: 60n, evm: 1n << 31n };   // SLIP-44 for ETH; ENSIP-19's default for every EVM chain
const RES = parseAbi(['function setAddress(bytes name, uint256 coinType, bytes value)', 'function setContenthash(bytes name, bytes hash)', 'function multicall(bytes[] data) returns (bytes[])']);
const dns = (name) => concat([...name.split('.').map((l) => concat([toHex(l.length, { size: 1 }), stringToHex(l)])), '0x00']);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** What was typed as the receiving key: { empty } | { secret } | { address } | { ens } | { bad }. */
export function payee(raw) {
  const v = String(raw || '').trim();
  if (!v) return { empty: true };
  if (/^(0x)?[0-9a-f]{64}$/i.test(v) || v.split(/\s+/).length >= 11 || /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(v)) return { secret: true };
  if (/^0x[0-9a-f]{40}$/i.test(v)) {
    if (/^0x0{40}$/i.test(v)) return { bad: 'That is the empty address: whatever is sent there is lost.' };
    return isAddress(v) ? { address: getAddress(v) } : { bad: 'One character of that address is wrong: its capital letters do not match. Copy it again.' };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v)) return { ens: v.toLowerCase() };
  return { bad: 'Give a public address: 0x and 40 characters, or an ENS name that has one.' };
}

/** The page that is stored. It holds only what the chain already shows, and loads nothing. */
export function page({ name, owner, pay, network, registry, at }) {
  const rows = [['Name', name], ['Owner', owner], ...(pay ? [['Payments go to', pay]] : []), ['Registry', network + ', ' + registry], ['Written', at]];
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(name) + '</title>\n'
    + '<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:1rem/1.5 system-ui,sans-serif}main{padding:2rem 1.2rem;max-width:44rem}h1{font-size:clamp(1.6rem,6vw,3rem);margin:0 0 1rem;overflow-wrap:anywhere}dt{opacity:.65;font-size:.85rem}dd{margin:0 0 .8rem;overflow-wrap:anywhere;font-family:ui-monospace,monospace}</style></head>\n'
    + '<body><main><h1>' + esc(name) + '</h1><dl>' + rows.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl><p>This is how it stood when the name was registered. The name itself, on Ethereum, says how it stands now.</p></main></body></html>\n';
}
/** Puts the page on Arweave and gives back its id. */
export async function store(html, name) {
  const P = await import('../overlord-publish.js?v=77c342e96a');
  const item = await P.dataItem(new TextEncoder().encode(html), [{ name: 'Content-Type', value: 'text/html' }, { name: 'App-Name', value: 'mindX-names' }, { name: 'Title', value: name }], await P.browserSigner());
  await P.postItem(TURBO, item); return item.id;
}
/** An Arweave id as the bytes of an ENS content hash (ENSIP-7, arweave-ns). */
export function hashOf(id) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) throw new Error('That is not an Arweave id.');
  const b = Uint8Array.from(atob(id.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); return '0x90b2ca05' + toHex(b).slice(2);
}
/** The one transaction after the mint, or null when the mint already did everything.
 *  want: { page: id | '', pay: 'owner' | 'none' | address }; contract: the receiver is a contract on Ethereum, which may
 *  not exist on another chain, so only ETH on Ethereum is pointed at it. */
export function records(name, want, contract) {
  const n = dns(name), calls = [], set = (coin, value) => calls.push(encodeFunctionData({ abi: RES, functionName: 'setAddress', args: [n, coin, value] }));
  if (want.page) calls.push(encodeFunctionData({ abi: RES, functionName: 'setContenthash', args: [n, hashOf(want.page)] }));
  if (want.pay === 'none') { set(COIN.eth, '0x'); set(COIN.evm, '0x'); }
  else if (want.pay !== 'owner') { set(COIN.eth, want.pay); set(COIN.evm, contract ? '0x' : want.pay); }
  return calls.length ? encodeFunctionData({ abi: RES, functionName: 'multicall', args: [calls] }) : null;
}
export const isContract = (code) => !!code && code !== '0x' && !/^0xef0100/i.test(code);   // an ordinary wallet that has lent itself code (EIP-7702) is still a wallet
