/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* control-core.js: everything a resolver and a registry can say or do about one name. No page code.
 *
 * Finding    ENS keeps no list of a name's records, but its resolver writes an event for each one. discover() reads them all
 * Access     who may change what: every account ever given a role, asked again now with roles()
 * Writing    call data only, as in profile-core.js. The wallet tries it for free first, and signs it
 * The scope of a role is worked out by ENS's own open source (ens-roles.js, ens-roles.txt) */
import { parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, stringToHex, toHex, getAddress, isAddress } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';
import { scopeCall, resourceOf, RESOLVER_ALL_ROLES } from './ens-roles.js?v=d0517860a2';

const ZERO = '0x0000000000000000000000000000000000000000', same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const topic = (s) => keccak256(stringToHex(s)), who = (t) => getAddress('0x' + t.slice(-40));
const T = Object.fromEntries(Object.entries({ text: 'TextUpdated(uint256,string,string,string)', address: 'AddressUpdated(uint256,uint256,bytes)', data: 'DataUpdated(uint256,string,string,bytes)', contenthash: 'ContenthashUpdated(uint256,bytes)', abi: 'ABIUpdated(uint256,uint256)', interface: 'InterfaceUpdated(uint256,bytes4,address)', name: 'NameUpdated(uint256,string)', cleared: 'Cleared(uint256)', linked: 'Linked(uint256,bytes32,bytes)', roles: 'EACRolesChanged(uint256,address,uint256,uint256)', arg: 'ResourceArgument(uint256,bytes)', upgraded: 'Upgraded(address)', subregistry: 'SubregistryUpdated(uint256,address,address)', resolver: 'ResolverUpdated(uint256,address,address)' }).map(([k, v]) => [k, topic(v)]));
const KIND = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));
const EV = parseAbi(['function text() view returns (string key, string value)', 'function address() view returns (uint256 coinType, bytes value)', 'function data() view returns (string key, bytes value)', 'function contenthash() view returns (bytes value)', 'function interface() view returns (address value)', 'function name() view returns (string value)', 'function linked() view returns (bytes name)', 'function roles() view returns (uint256 was, uint256 now)', 'function arg() view returns (bytes value)']);
const un = (functionName, data) => decodeFunctionResult({ abi: EV, functionName, data });
const RES = parseAbi(['function getRecordId(bytes32 node) view returns (uint256)', 'function getRecordCount() view returns (uint256)', 'function roles(uint256 resource, address account) view returns (uint256)', 'function resolve(bytes name, bytes data) view returns (bytes)',
  'function grantRootRoles(uint256 roleBitmap, address account) returns (bool)', 'function grantSetterRoles(bytes setter, address account) returns (bool)', 'function revokeRoles(uint256 resource, uint256 roleBitmap, address account) returns (bool)', 'function revokeRootRoles(uint256 roleBitmap, address account) returns (bool)',
  'function setText(bytes name, string key, string value)', 'function setAddress(bytes name, uint256 coinType, bytes value)', 'function setContenthash(bytes name, bytes hash)', 'function setABI(bytes name, uint256 contentType, bytes data)', 'function setInterface(bytes name, bytes4 interfaceId, address implementer)', 'function setData(bytes name, string key, bytes value)', 'function setName(bytes name, string primaryName)',
  'function linkToNode(bytes sourceName, bytes32 targetNode)', 'function linkToRecord(bytes sourceName, uint256 recordId)', 'function multicall(bytes[] data) returns (bytes[])', 'function upgradeToAndCall(address newImplementation, bytes data) payable']);
const GET = parseAbi(['function text(bytes32 node, string key) view returns (string)', 'function addr(bytes32 node, uint256 coinType) view returns (bytes)', 'function contenthash(bytes32 node) view returns (bytes)', 'function ABI(bytes32 node, uint256 contentTypes) view returns (uint256, bytes)', 'function interfaceImplementer(bytes32 node, bytes4 interfaceId) view returns (address)', 'function data(bytes32 node, string key) view returns (bytes)', 'function name(bytes32 node) view returns (string)']);
const REG = parseAbi(['function getResource(uint256 anyId) view returns (uint256)', 'function getSubregistry(string label) view returns (address)', 'function roles(uint256 resource, address account) view returns (uint256)', 'function setResolver(uint256 anyId, address resolver)', 'function setSubregistry(uint256 anyId, address registry)', 'function grantRoles(uint256 anyId, uint256 roleBitmap, address account) returns (bool)', 'function revokeRoles(uint256 anyId, uint256 roleBitmap, address account) returns (bool)']);
const SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';   // ERC-1967: where a proxy keeps the address of its code

/** the roles of a resolver and of a registry, by bit: [bit, what it allows]. The same role 128 bits up allows passing it on */
export const RESOLVER_ROLES = [[0, 'set addresses'], [4, 'set text records'], [8, 'set the page'], [12, 'set ABIs'], [16, 'set interfaces'], [20, 'set the reverse name'], [24, 'set data records'], [28, 'link names to records'], [120, 'name the resolver'], [124, 'replace the resolver’s code']];
export const REGISTRY_ROLES = [[0, 'issue names'], [4, 'issue reserved names'], [8, 'set the parent'], [12, 'remove it'], [16, 'renew it'], [20, 'set the names below it'], [24, 'set its resolver'], [28, 'move it', true], [36, 'set its token’s page'], [120, 'name the registry'], [124, 'replace the registry’s code']];
/** what a role bitmap allows, in words: { may, pass }. Moving a token asks for the upper half of its role only (the third entry) */
export const rolesIn = (bits, list) => ({ may: list.filter(([b, , passed]) => bits >> BigInt(passed ? b + 128 : b) & 1n).map(([, w]) => w), pass: list.filter(([b]) => bits >> BigInt(b + 128) & 1n).map(([, w]) => w) });
/** every kind of record, without the right to pass it on, link names or replace the code */
export const RECORDS = [0, 4, 8, 12, 16, 20, 24].reduce((s, b) => s | 1n << BigInt(b), 0n);
/** the name of a call, from the first four bytes of its data; '' when this file does not know it */
export const callName = (data) => { const x = [...RES, ...REG].find((f) => f.type === 'function' && topic(f.name + '(' + f.inputs.map((i) => i.type).join() + ')').slice(0, 10) === (data || '').slice(0, 10)); return x ? x.name + '(' + x.inputs.map((i) => i.name).join(', ') + ')' : ''; };
export const FULL = BigInt(RESOLVER_ALL_ROLES);

const bytes = (v, what) => { const t = (v || '').trim(); if (!t) return '0x'; if (/^0x([0-9a-fA-F]{2})*$/.test(t)) return t.toLowerCase(); if (/^0x/i.test(t)) throw new Error(what + ' is not whole bytes: 0x and pairs of 0 to 9, a to f.'); return stringToHex(v); };
/** the kinds of record the raw editor writes: [kind, label, what its key is] */
export const RAW = [['text', 'Text', 'Key'], ['address', 'Address', 'Coin type'], ['contenthash', 'Content hash', ''], ['data', 'Data', 'Key'], ['abi', 'ABI', 'Content type'], ['interface', 'Interface', 'Interface id'], ['name', 'Reverse name', '']];
/** a kind and what was typed as its key → the key as ENS keeps it; throws a sentence */
export function keyIn(kind, key) {
  const k = (key || '').trim();
  if (kind === 'text' || kind === 'data') { if (!k || k.length > 200 || /[\u0000-\u001f]/.test(k)) throw new Error('Write the key of the record.'); return k; }
  if (kind === 'address') { if (!/^\d{1,20}$/.test(k)) throw new Error('A coin type is a whole number: 60 is Ethereum, 0 is Bitcoin (SLIP-44, ENSIP-11).'); return String(BigInt(k)); }
  if (kind === 'abi') { if (!['1', '2', '4', '8'].includes(k)) throw new Error('The content type is 1 (JSON), 2 (zlib JSON), 4 (CBOR) or 8 (a link).'); return k; }
  if (kind === 'interface') { if (!/^0x[0-9a-fA-F]{8}$/.test(k)) throw new Error('An interface id is 0x and 8 characters.'); return k.toLowerCase(); }
  return '';
}

/** R: a profiler (profile-core.js). logs: a chainlog (names-core.js) */
export function control(C, R, logs) {
  const view = (address, abi, functionName, args = []) => R.client.readContract({ address, abi, functionName, args }), no = (e) => /revert|returned no data/i.test(String(e && e.message));
  const label = (P) => P.name.split('.')[0], tx = (P, functionName, args) => ({ to: P.resolver, data: encodeFunctionData({ abi: RES, functionName, args }) }), reg = (P, functionName, args) => ({ to: P.registry, data: encodeFunctionData({ abi: REG, functionName, args }) });
  const nameOf = (hex) => { try { const b = hex.slice(2).match(/../g).map((x) => parseInt(x, 16)), out = []; for (let i = 0; b[i]; i += b[i] + 1) out.push(new TextDecoder().decode(Uint8Array.from(b.slice(i + 1, i + 1 + b[i])))); return out.join('.'); } catch (e) { return hex; } };

  /** the code behind a proxy, or '' when the address is not one */
  async function codeOf(address) { const w = await R.client.request({ method: 'eth_getStorageAt', params: [address, SLOT, 'latest'] }); return !w || /^0x0*$/.test(w) ? '' : getAddress('0x' + w.slice(-40)); }
  /** is this ENS's own resolver for the second version? Only that one answers the rest of this file */
  const ours = async (P) => P.version === 2 && P.resolver && P.resolver !== ZERO && same(await codeOf(P.resolver), C.resolverImpl);

  /** what every resolver of this kind can tell about a name:
   *  { whole, records, changes, names, access, shares, recordId }. whole is false when some events could not be read */
  async function discover(P) {
    const [E, id, count] = await Promise.all([logs(P.resolver, [], 0), view(P.resolver, RES, 'getRecordId', [P.node]), view(P.resolver, RES, 'getRecordCount')]), mine = toHex(id, { size: 32 });
    const now = new Map(), changes = [], seen = new Map(), args = new Map(), held = new Map();
    for (const l of E.logs) {
      const k = KIND[l.topics[0]], at = { time: l.time, tx: l.transactionHash, block: l.blockNumber }; if (!k) continue;
      if (k === 'roles') { const [was, bits] = un('roles', l.data), a = who(l.topics[2]); held.set(l.topics[1] + a, { resource: BigInt(l.topics[1]), account: a }); changes.push({ kind: 'access', account: a, resource: BigInt(l.topics[1]), was, now: bits, ...at }); continue; }
      if (k === 'arg') { args.set(l.topics[1], un('arg', l.data)); continue; }
      if (k === 'linked') { const n = nameOf(un('linked', l.data)); seen.set(l.topics[2].toLowerCase(), n); changes.push({ kind: 'linked', key: n, ...at }); continue; }
      if (k === 'upgraded') { changes.push({ kind: 'code', value: who(l.topics[1]), ...at }); continue; }
      if (l.topics[1] !== mine) continue;
      if (k === 'cleared') { now.clear(); changes.push({ kind: 'cleared', ...at }); continue; }
      let key = '', value = ''; if (k === 'text' || k === 'data') [key, value] = un(k, l.data); else if (k === 'address') { [key, value] = un(k, l.data); key = String(key); } else if (k === 'abi') key = String(BigInt(l.topics[2])); else if (k === 'interface') { key = l.topics[2].slice(0, 10); value = un(k, l.data); } else value = un(k, l.data);
      now.set(k + ':' + key, { kind: k, key, value, ...at }); changes.push({ kind: k, key, value, ...at });
    }
    const records = await Promise.all([...now.values()].map(async (r) => ({ ...r, value: await ask(P, r.kind, r.key) })));   // what it says now, asked again
    const access = (await Promise.all([...held.values()].map(async (h) => ({ ...h, bits: await view(P.resolver, RES, 'roles', [h.resource, h.account]), scope: scopeOf(h.resource, args) })))).filter((h) => h.bits);
    const nodes = [...seen], ids = await Promise.all(nodes.map(([n]) => view(P.resolver, RES, 'getRecordId', [n]))), names = nodes.map(([, n], i) => ({ name: n, id: ids[i] })).filter((n) => n.id);
    return { whole: E.whole, recordId: id, records: records.filter((r) => !empty(r)), gone: records.filter(empty), changes: changes.reverse(), access, names, shares: names.filter((n) => n.name !== P.name).map((n) => n.name), count: Number(count) };
  }
  const empty = (r) => !r.value || r.value === '0x' || r.value === ZERO;
  /** the part of a resolver a role covers: '' for all of it, otherwise the one key, coin or id */
  function scopeOf(resource, args) { if (!resource) return { all: true, hex: '' }; const hex = args.get(toHex(resource, { size: 32 })); if (!hex) return { all: false, hex: '' }; return { all: false, hex, text: (() => { try { const t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(hex.slice(2).match(/../g).map((x) => parseInt(x, 16)))); return /[\u0000-\u001f]/.test(t) ? '' : t; } catch (e) { return ''; } })(), number: hex.length === 66 ? BigInt(hex) : null }; }

  const READ = { text: (h, k) => ['text', [h, k]], address: (h, k) => ['addr', [h, BigInt(k)]], contenthash: (h) => ['contenthash', [h]], abi: (h, k) => ['ABI', [h, BigInt(k)]], interface: (h, k) => ['interfaceImplementer', [h, k]], data: (h, k) => ['data', [h, k]], name: (h) => ['name', [h]] };
  /** one record of any kind, straight from the resolver. '' or 0x when there is none */
  async function ask(P, kind, key) {
    const [functionName, args] = READ[kind](P.node, key); let out; try { out = await view(P.resolver, RES, 'resolve', [R.dns(P.name), encodeFunctionData({ abi: GET, functionName, args })]); } catch (e) { if (no(e)) return ''; throw e; }
    if (out === '0x') return ''; const v = decodeFunctionResult({ abi: GET, functionName, data: out }); return kind === 'abi' ? v[1] : v;
  }
  /** the call that writes one record of any kind. value '' empties it */
  function write(P, kind, key, value) {
    const d = R.dns(P.name), k = keyIn(kind, key), v = value || '';
    switch (kind) {
      case 'text': return tx(P, 'setText', [d, k, v]);
      case 'address': { const b = bytes(v, 'The address'); if (v && !/^0x/i.test(v.trim())) throw new Error('Here an address is written as bytes, starting with 0x. Under Admin you can write it the usual way.'); if ((k === '60' || BigInt(k) >= 1n << 31n) && ![2, 42].includes(b.length)) throw new Error('An address on an EVM chain is 20 bytes: 0x and 40 characters.'); return tx(P, 'setAddress', [d, BigInt(k), b]); }
      case 'contenthash': if (v && !/^0x/i.test(v.trim())) throw new Error('Here a content hash is written as bytes, starting with 0x.'); return tx(P, 'setContenthash', [d, bytes(v, 'The content hash')]);
      case 'data': return tx(P, 'setData', [d, k, bytes(v, 'The data')]);
      case 'abi': return tx(P, 'setABI', [d, BigInt(k), bytes(v, 'The ABI')]);
      case 'interface': if (v && !isAddress(v.trim())) throw new Error('Write the address of the contract that implements it.'); return tx(P, 'setInterface', [d, k, v ? v.trim() : ZERO]);
      case 'name': return tx(P, 'setName', [d, v]);
    } throw new Error('This page does not know that kind of record.');
  }

  // ---- shared editing ----
  /** scope: { kind: 'all' | 'full' | 'text' | 'address' | 'data', key } → the call that lets an account change that much */
  function grant(P, scope, account) {
    if (!isAddress(account || '') || same(account, ZERO)) throw new Error('Write the wallet to share with: 0x and 40 characters.'); const a = getAddress(account);
    if (scope.kind === 'all') return tx(P, 'grantRootRoles', [RECORDS, a]); if (scope.kind === 'full') return tx(P, 'grantRootRoles', [FULL, a]);
    const k = keyIn(scope.kind, scope.key), s = scope.kind === 'address' ? { kind: 'address', coinType: BigInt(k) } : scope.kind === 'abi' ? { kind: 'abi', contentType: BigInt(k) } : scope.kind === 'interface' ? { kind: 'interface', interfaceId: k } : { kind: scope.kind, key: k };
    return { ...tx(P, 'grantSetterRoles', [scopeCall(s), a]), resource: resourceOf(s) };
  }
  /** take back everything an entry of discover().access holds */
  const revoke = (P, h) => (h.resource ? tx(P, 'revokeRoles', [h.resource, h.bits, h.account]) : tx(P, 'revokeRootRoles', [h.bits, h.account]));

  // ---- the name itself, in its registry ----
  /** who holds a role on the name's token, or on its whole registry: [{ account, bits, root }] and whether all could be read */
  async function tokenAccess(P) {
    const res = await view(P.registry, REG, 'getResource', [P.tokenId]), [a, b, moves] = await Promise.all([logs(P.registry, [T.roles, toHex(res, { size: 32 })], 0), logs(P.registry, [T.roles, toHex(0n, { size: 32 })], 0), res]), list = new Map();
    for (const [E, root] of [[a, false], [b, true]]) for (const l of E.logs) list.set(root + l.topics[2], { account: who(l.topics[2]), root });
    const got = await Promise.all([...list.values()].map(async (x) => ({ ...x, bits: await view(P.registry, REG, 'roles', [x.root ? 0n : moves, x.account]) }))); return { whole: a.whole && b.whole, list: got.filter((x) => x.bits) };
  }
  const space = (P) => view(P.registry, REG, 'getSubregistry', [label(P)]).then((a) => (a === ZERO ? '' : getAddress(a)));
  const setSpace = (P, registry) => { if (registry && !isAddress(registry)) throw new Error('Write the address of a registry.'); return reg(P, 'setSubregistry', [P.tokenId, registry || ZERO]); };
  const setResolver = (P, resolver) => { if (resolver && !isAddress(resolver)) throw new Error('Write the address of a resolver.'); return reg(P, 'setResolver', [P.tokenId, resolver || ZERO]); };
  /** make this name say what another name on the same resolver says; '' gives it an empty record of its own again */
  const link = (P, other) => (other ? tx(P, 'linkToNode', [R.dns(P.name), R.node(other)]) : tx(P, 'linkToRecord', [R.dns(P.name), 0n]));
  const upgrade = (P, code) => { if (!isAddress(code || '')) throw new Error('Write the address of the new code.'); return tx(P, 'upgradeToAndCall', [code, '0x']); };
  /** any call at all, to the resolver or the registry */
  const raw = (to, data) => { if (!isAddress(to || '')) throw new Error('Write the contract to call.'); if (!/^0x([0-9a-fA-F]{2}){4,}$/.test((data || '').trim())) throw new Error('Call data is 0x and at least 8 characters, in pairs.'); return { to: getAddress(to), data: data.trim().toLowerCase() }; };
  const several = (P, list) => (list.length === 1 ? list[0] : tx(P, 'multicall', [list.map((x) => x.data)]));
  return { ours, codeOf, discover, ask, write, grant, revoke, tokenAccess, space, setSpace, setResolver, link, upgrade, raw, several };
}
