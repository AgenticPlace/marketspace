/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 BANKON. All rights preserved. */
/* names-core.js: every name under mindx.eth, read from the registry's and the registrar's own events. No page code; it sends nothing.
 *
 * ENS keeps no list of names for its second version, and one public node gives only the newest day of events. So the list has
 * three sources, put together: Routescan (an index of Ethereum), the node, and names.json (a dated copy kept beside this file).
 * The registrar counts what it minted, and the list is called whole only when the count agrees. */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, stringToHex, toHex, concat, getAddress } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';

const ZERO = '0x0000000000000000000000000000000000000000', same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const topic = (s) => keccak256(stringToHex(s)), who = (t) => getAddress('0x' + t.slice(-40));
export const TOPIC = { registered: topic('LabelRegistered(uint256,bytes32,string,address,uint64,address)'), minted: topic('Minted(string,address,address,address,uint256,uint256,uint64)') };
const EV = parseAbi(['function registered() view returns (string label, address owner, uint64 expiry)', 'function minted() view returns (string label, address resolver, uint256 tokenId, uint256 price, uint64 expiry)']);   // an event's body, read as a call's answer
const body = (functionName, l) => decodeFunctionResult({ abi: EV, functionName, data: l.data });
export const labelIn = (l) => body('minted', l)[0];
const NEAR = 9000;   // blocks the node still answers for: about a day

/** events of one contract, oldest first: { logs, whole }. whole is false when the index did not answer and only the newest blocks were read */
export function chainlog(C, client) {
  const kept = new Map();   // the index's part, kept for the visit: the node's part is always read anew
  const key = (l) => l.transactionHash.toLowerCase() + ':' + Number(l.logIndex), n = (x) => Number(x || 0);
  const tidy = (l) => ({ address: l.address.toLowerCase(), topics: l.topics.filter(Boolean), data: l.data, transactionHash: l.transactionHash, blockNumber: n(l.blockNumber), logIndex: l.logIndex === '0x' ? 0 : n(l.logIndex), time: n(l.timeStamp || l.blockTimestamp) });
  async function index(address, topics, since, to) {
    const q = topics.map((t, i) => (t ? '&topic' + i + '=' + t + (i ? '&topic0_' + i + '_opr=and' : '') : '')).join(''), out = [];
    for (let page = 1; page <= 20; page++) {
      const u = C.index + '?module=logs&action=getLogs&fromBlock=' + since + '&toBlock=' + to + '&address=' + address + q + '&page=' + page + '&offset=1000'; let j;
      for (let i = 0; ; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); j = await r.json(); if (r.status !== 429 && (Array.isArray(j.result) ? j.result.length || /^(OK|No records)/i.test(j.message || '') : false)) break; throw new Error('The index of Ethereum did not answer.'); } catch (e) { if (i > 1) throw e; await new Promise((ok) => setTimeout(ok, 1200 * (i + 1))); } }
      out.push(...j.result); if (j.result.length < 1000) return out;
    } throw new Error('There are more events than this page reads.');
  }
  function older(address, topics, since, to) {
    if (!C.index) return Promise.reject(new Error('no index')); const k = address + topics.join() + since, was = kept.get(k); if (was && Date.now() - was.at < 36e5) return was.p;
    const p = index(address, topics, since, to); kept.set(k, { p, at: Date.now() }); p.catch(() => kept.delete(k)); return p;
  }
  return async function logs(address, topics = [], since = 0) {
    const head = Number(await client.getBlockNumber()), from = Math.max(since, head - NEAR), ask = { address, fromBlock: toHex(from), toBlock: 'latest' }; if (topics.length) ask.topics = topics;
    const [near, old] = await Promise.allSettled([client.request({ method: 'eth_getLogs', params: [ask] }), from > since ? older(address, topics, since, head) : []]);
    if (near.status === 'rejected' && old.status === 'rejected') throw near.reason;
    const all = [...(old.value || []), ...(near.value || [])].map(tidy), seen = new Map(); for (const l of all) { const k = key(l), was = seen.get(k); if (!was || (!was.time && l.time)) seen.set(k, l); }
    return { logs: [...seen.values()].sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex), whole: old.status === 'fulfilled' && near.status === 'fulfilled', head };
  };
}

/** the dated copy kept beside this file, or null */
export const snapshot = () => fetch(new URL('names.json', import.meta.url), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export function names(C, snapshot = null) {
  const O = C.registrar, client = C.client || createPublicClient({ transport: http(C.rpc, { batch: true, retryCount: 2 }) }), logs = chainlog(C, client);
  const RR = parseAbi(['function minted() view returns (uint256)', 'function open() view returns (bool)', 'function locked() view returns (bool)', 'function holder() view returns (address)', 'function isSovereign(string) view returns (bool)']);
  const REG = parseAbi(['function findOwner(string) view returns (address)', 'function getExpiry(uint256) view returns (uint64)', 'function getSubregistry(string) view returns (address)', 'function getResolver(string) view returns (address)']);
  const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']), RES = parseAbi(['function addr(bytes32 node) view returns (address)', 'function text(bytes32 node, string key) view returns (string)', 'function multicall(bytes[] data) view returns (bytes[])']);
  const rd = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args }), lh = (l) => keccak256(stringToHex(l)), no = (e) => /revert|returned no data/i.test(String(e && e.message));
  const node = (n) => n.split('.').reverse().reduce((h, l) => keccak256(concat([h, lh(l)])), '0x' + '0'.repeat(64)), dns = (n) => concat([...n.split('.').map((l) => { const b = stringToHex(l); return concat([toHex((b.length - 2) / 2, { size: 1 }), b]); }), '0x00']);

  /** the raw events of every registration and every mint, and whether that is all of them */
  async function events() {
    const [a, b, count] = await Promise.all([logs(O.registry, [TOPIC.registered], O.since), logs(O.address, [TOPIC.minted], O.since), rd(O.address, RR, 'minted').catch(() => null)]), all = new Map();
    for (const l of [...(((await snapshot) || {}).logs || []), ...a.logs, ...b.logs]) { const k = l.transactionHash.toLowerCase() + ':' + l.logIndex; if (!all.has(k) || l.time) all.set(k, l); }
    const list = [...all.values()].sort((x, y) => x.blockNumber - y.blockNumber || x.logIndex - y.logIndex), got = list.filter((l) => l.topics[0] === TOPIC.minted).length;
    return { logs: list, count: count === null ? null : Number(count), got, whole: count !== null && got === Number(count), head: Math.max(a.head, b.head) };
  }
  /** one entry for each name ever minted, with its first mint: no state yet */
  async function minted() {
    const E = await events(), rows = new Map();
    for (const l of E.logs.filter((x) => x.topics[0] === TOPIC.minted)) { const [label, , , price] = body('minted', l); rows.set(label, { label, name: label + '.' + O.parent, price, to: who(l.topics[1]), payer: who(l.topics[2]), tx: l.transactionHash, block: l.blockNumber, time: l.time, times: (rows.get(label) ? rows.get(label).times : 0) + 1 }); }
    return { ...E, rows: [...rows.values()] };
  }
  /** what a name says now. A part the node did not answer is null, never a guess */
  async function state(row) {
    const soft = (p, none) => p.catch((e) => (no(e) ? none : null)), n = row.name, h = node(n), T = ['agenticplace.inft', 'agenticplace.erc8004', 'description', 'avatar'], calls = [encodeFunctionData({ abi: RES, functionName: 'addr', args: [h] }), ...T.map((k) => encodeFunctionData({ abi: RES, functionName: 'text', args: [h, k] }))];
    const [owner, expiry, sub, sov, said] = await Promise.all([soft(rd(O.registry, REG, 'findOwner', [row.label]), ZERO), soft(rd(O.registry, REG, 'getExpiry', [BigInt(lh(row.label))]), 0n), soft(rd(O.registry, REG, 'getSubregistry', [row.label]), ZERO), soft(rd(O.address, RR, 'isSovereign', [row.label]), false),
      soft(rd(C.universalResolver, UR, 'resolve', [dns(n), encodeFunctionData({ abi: RES, functionName: 'multicall', args: [calls] })]).then(([o]) => decodeFunctionResult({ abi: RES, functionName: 'multicall', data: o })), [])]);
    const un = (i, functionName, none) => { try { return said[i] && said[i] !== '0x' ? decodeFunctionResult({ abi: RES, functionName, data: said[i] }) : none; } catch (e) { return none; } };
    return { ...row, owner: owner === null ? null : owner === ZERO ? '' : getAddress(owner), expiry: expiry === null ? null : Number(expiry), space: sub === null ? null : sub === ZERO ? '' : getAddress(sub), sovereign: sov, pays: said === null ? null : ((a) => (a === ZERO ? '' : getAddress(a)))(un(0, 'addr', ZERO)), texts: said === null ? null : Object.fromEntries(T.map((k, i) => [k, un(i + 1, 'text', '')])) };
  }
  /** in one word, for a list: good, attention, problem, gone, or unread */
  function word(r) { if (r.owner === null || r.pays === null || r.expiry === null) return 'unread'; if (!r.owner) return 'gone'; if (!r.pays || !same(r.pays, r.owner)) return 'attention'; return r.expiry * 1000 - Date.now() < 90 * 864e5 ? 'attention' : 'good'; }
  /** mindx.eth itself, on which every name depends */
  async function parent() { const [expiry, open, locked, holder] = await Promise.all([rd(C.ethRegistry, REG, 'getExpiry', [BigInt(lh(O.parent.split('.')[0]))]), rd(O.address, RR, 'open'), rd(O.address, RR, 'locked'), rd(O.address, RR, 'holder')].map((p) => p.catch(() => null))); return { name: O.parent, expiry: expiry === null ? null : Number(expiry), open, locked, holder }; }
  return { client, logs, events, minted, state, word, parent, body };
}
