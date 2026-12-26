/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* builder-core.js: what a wallet built, read from the chains, and a record of it that its holder signs. No page code.
 *
 * Where each thing comes from:
 *   Ethereum   which transactions the wallet sent, and whether each went through, from Routescan's public index (it sees
 *              the address asked about), 100 at a time; the transactions themselves from a public node
 *   Base       no index: the public node says how many transactions the wallet had sent at any past block, so the block of
 *              each one is found by narrowing, and the transaction is read from that block. Newest first
 *   names      the contract's name and functions from its verified source on Sourcify; a function whose source is not
 *              verified is looked up by its four bytes, which can name the wrong one, so it is marked as a guess
 * What cannot be read: a signature that never became a transaction leaves no trace on a chain. Only records signed here
 * can carry one. Plain transfers of coins are counted and left out: they build nothing. */
import { parseAbi, encodeFunctionData, decodeFunctionResult, getContractAddress, keccak256, concat, stringToHex, toHex, getAddress, isAddress } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';

export const ZERO = '0x0000000000000000000000000000000000000000';
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const ENS = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function owner(bytes32 node) view returns (address)', 'function ownerOf(uint256 id) view returns (address)',
  'function reverse(bytes lookupAddress, uint256 coinType) view returns (string, address, address)', 'function resolve(bytes name, bytes data) view returns (bytes, address)', 'function addr(bytes32 node) view returns (address)', 'function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)']);
const DEPLOYED = '0xfa86dcef4390d6a0f7edde563410fc44e4c2d382b4c6699cce5ebc4071abcc95';   // Create3d: Deployed(address indexed deployer, bytes32 indexed salt, address deployed)
const PROXY = '0x0a2c575ff341b41da136c9ccae74ec230a927a024d18f0dccf46d123f28f5f54';      // ENS's VerifiableFactory: the wallet and the new proxy are its two indexed fields
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const unlisted = (e) => /revert|0x[0-9a-f]{8}|no data/i.test(String((e && e.message) || e));

export function reader(C, fetcher = (...a) => fetch(...a)) {
  const queues = {};
  /** room for n questions to a chain whose node counts them by the second */
  async function room(id, n) {
    const per = C.chains[id].perSecond; if (!per) return;
    const q = queues[id] = queues[id] || { sent: [], turn: Promise.resolve() };
    const mine = q.turn.then(async () => { for (;;) { const now = Date.now(); q.sent = q.sent.filter(([t]) => now - t < 1100); const used = q.sent.reduce((s, x) => s + x[1], 0); if (used + n <= per) { q.sent.push([now, n]); return; } await wait(1105 - (now - q.sent[0][0])); } });
    q.turn = mine; return mine;
  }
  async function json(url, init) { const r = await fetcher(url, { ...init, signal: AbortSignal.timeout(20000) }); return r.json(); }
  /** several questions to a node at once: the answers in order. A question the node was too busy for is asked again */
  async function ask(id, list) {
    const out = new Array(list.length); let left = list.map((_, i) => i), err = null;
    for (let round = 0; left.length && round < 8; round++) {
      if (round) await wait(500 * round);
      const next = [];
      for (let i = 0; i < left.length; i += 20) {
        const part = left.slice(i, i + 20); await room(id, part.length);
        let j; try { j = await json(C.chains[id].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(part.map((k) => ({ jsonrpc: '2.0', id: k, method: list[k][0], params: list[k][1] }))) }); } catch (e) { err = e; next.push(...part); continue; }
        const got = new Map((Array.isArray(j) ? j : []).map((x) => [x.id, x]));
        for (const k of part) { const x = got.get(k); if (x && 'result' in x) out[k] = x.result; else if (x && x.error && (x.error.code === 3 || /revert/i.test(x.error.message || ''))) { const e = new Error('reverted: ' + x.error.message); e.data = x.error.data; out[k] = e; } else { err = new Error((x && x.error && x.error.message) || 'no answer'); next.push(k); } }
      }
      left = next;
    }
    if (left.length) throw new Error(C.chains[id].name + ' did not answer: ' + ((err && err.message) || 'no answer'));
    return out;
  }
  /** receipts, in order. A public node may keep only recent ones, so what it does not have is asked of the second node; null when neither has it */
  async function receipts(id, hashes) {
    const q = (h) => ['eth_getTransactionReceipt', [h]], out = hashes.length ? await ask(id, hashes.map(q)) : [], gone = out.flatMap((r, i) => (r ? [] : [i])), older = C.chains[id].older;
    if (!older) return out;
    for (let i = 0; i < gone.length; i += 3) { try { const j = await json(older, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(gone.slice(i, i + 3).map((k) => ({ jsonrpc: '2.0', id: k, method: q(hashes[k])[0], params: q(hashes[k])[1] }))) }); for (const x of Array.isArray(j) ? j : []) if (x.result && gone.includes(x.id) && same(x.result.transactionHash, hashes[x.id])) out[x.id] = x.result; } catch (e) { /* stays null: not read */ } }
    return out;
  }
  const must = (rc) => { if (!rc) throw new Error('The outcome of a transaction could not be read just now.'); return rc; };   // never shown as refused
  const view = async (to, functionName, args) => { const [r] = await ask(1, [['eth_call', [{ to, data: encodeFunctionData({ abi: ENS, functionName, args }) }, 'latest']]]); if (r instanceof Error) throw r; if (r === '0x') throw new Error('no data'); return decodeFunctionResult({ abi: ENS, functionName, data: r }); };
  const quiet = (p) => p.catch((e) => { if (unlisted(e)) return ZERO; throw e; });   // "no such name" is an answer; an unreachable node is not

  // ---- names ----
  const nameOk = (n) => /^(?=.{5,253}$)([a-z0-9_-]{1,63}\.)+eth$/.test(n);
  const labelhash = (l) => keccak256(stringToHex(l)), node = (n) => n.split('.').reverse().reduce((h, l) => keccak256(concat([h, labelhash(l)])), '0x' + '0'.repeat(64));
  /** who holds a .eth name now: ENS's second version first, then the first one. null when nobody does */
  async function holderOf(name) {
    if (!nameOk(name)) return null;
    const p = name.split('.').slice(0, -1).reverse(); let reg = C.ethRegistry, who = ZERO;   // mindx.eth → [mindx]; a.mindx.eth → [mindx, a]
    for (let i = 0; i < p.length && reg !== ZERO; i++) { if (i === p.length - 1) who = await quiet(view(reg, 'findOwner', [p[i]])); else reg = await quiet(view(reg, 'getSubregistry', [p[i]])); }
    if (who === ZERO) {
      who = p.length === 1 ? await quiet(view(C.v1.registrar, 'ownerOf', [BigInt(labelhash(p[0]))])) : await quiet(view(C.v1.registry, 'owner', [node(name)]));
      if (same(who, C.v1.wrapper)) who = await quiet(view(C.v1.wrapper, 'ownerOf', [BigInt(node(name))]));
    }
    return who === ZERO ? null : getAddress(who);
  }
  /** may this wallet speak as this name? It holds it, or it is the one wallet this site knows by that name (builder.json) */
  async function standing(name, wallet) { const holder = await holderOf(name); return { ok: same(holder, wallet) || Object.entries(C.known).some(([a, n]) => same(a, wallet) && n === name), holds: same(holder, wallet), holder }; }
  /** the names this office issued that the wallet holds now, and the office's own name. The whole mint list is read and sorted here, so no list keeper learns who asked */
  async function issued(wallet) {
    const O = C.office, topic = keccak256(stringToHex('Minted(string,address,address,address,uint256,uint256,uint64)')), labels = new Set(), word = (d, i) => d.slice(2 + i * 64, 66 + i * 64);
    const [h] = await ask(1, [['eth_blockNumber', []]]), head = Number(h), from = Math.max(O.since, head - 9000), lists = await Promise.allSettled([ask(1, [['eth_getLogs', [{ address: O.registrar, topics: [topic], fromBlock: '0x' + from.toString(16), toBlock: 'latest' }]]]).then(([x]) => x), from > O.since ? fetch(O.older + '&fromBlock=' + O.since + '&toBlock=' + from + '&address=' + O.registrar + '&topic0=' + topic, { signal: AbortSignal.timeout(12000) }).then((r) => r.json()).then((j) => j.result || []) : []]);
    for (const l of lists.flatMap((x) => (x.status === 'fulfilled' && Array.isArray(x.value) ? x.value : []))) { const o = parseInt(word(l.data, 0), 16) / 32, n = parseInt(word(l.data, o), 16), hex = l.data.slice(2 + (o + 1) * 64, 2 + (o + 1) * 64 + n * 2), label = (hex.match(/../g) || []).map((b) => String.fromCharCode(parseInt(b, 16))).join(''); if (/^[a-z0-9-]{1,63}$/.test(label)) labels.add(label); }
    const few = [...labels].slice(-300), who = (l, to) => view(to, 'findOwner', [l]).catch(() => ''), held = await Promise.all([who(O.parent.split('.')[0], C.ethRegistry), ...few.map((l) => who(l, O.registry))]); return [O.parent, ...few.map((l) => l + '.' + O.parent)].filter((n, i) => same(held[i], wallet));
  }
  /** the name a wallet shows as (ENS checks that it resolves to the wallet). That is a display, not a holding */
  const shownAs = async (wallet) => { try { return (await view(C.universalResolver, 'reverse', [wallet, 60n]))[0] || ''; } catch (e) { if (unlisted(e)) return ''; throw e; } };

  /** the wallet a name leads payments to, or '' */
  async function leadsTo(name) {
    const dns = concat([...name.split('.').map((l) => { const b = stringToHex(l); return concat([toHex((b.length - 2) / 2, { size: 1 }), b]); }), '0x00']);
    try { const [out] = await view(C.universalResolver, 'resolve', [dns, encodeFunctionData({ abi: ENS, functionName: 'addr', args: [node(name)] })]), a = decodeFunctionResult({ abi: ENS, functionName: 'addr', data: out }); return a === ZERO ? '' : getAddress(a); } catch (e) { if (unlisted(e)) return ''; throw e; }
  }

  // ---- one transaction, as something built ----
  const factory = (to) => C.factories.some((f) => same(f, to));
  /** a transaction and its receipt → { what, contract, ok }, or null when nothing was built: a transfer, or a call to a plain wallet */
  function classify(tx, rc) {
    const ok = !!rc && rc.status === '0x1', data = tx.input || '0x', to = tx.to || null;
    if (!to) return { what: 'deployed', contract: getContractAddress({ from: getAddress(tx.from), nonce: BigInt(tx.nonce) }), ok };
    if (same(to, C.create2) && data.length > 66) { const salt = data.slice(0, 66), code = '0x' + data.slice(66); return { what: 'deployed', contract: getAddress('0x' + keccak256(concat(['0xff', getAddress(to), salt, keccak256(code)])).slice(26)), ok }; }
    const l = factory(to) && ((rc && rc.logs) || []).find((x) => same(x.address, to) && (x.topics[0] === DEPLOYED || x.topics[0] === PROXY));
    if (l) return { what: 'deployed', contract: getAddress('0x' + (l.topics[0] === PROXY ? l.topics[2].slice(26) : l.data.slice(26, 66))), ok };
    return data === '0x' ? null : { what: 'called', contract: getAddress(to), ok };
  }
  const entry = (id, tx, rc, time) => { const c = classify(tx, rc); return c && { chain: Number(id), hash: tx.hash.toLowerCase(), block: Number(tx.blockNumber), time: new Date(Number(time) * 1000).toISOString().replace('.000Z', 'Z'), ...c, contractName: '', call: '', selector: c.what === 'called' ? tx.input.slice(0, 10) : '' }; };

  // ---- history: each call gives the next, older page ----
  function ethereum(wallet) {
    let page = 0, done = false; const id = 1;
    return { id, get done() { return done; }, async next(add) {
      const j = await json(C.chains[id].history + '?module=account&action=txlist&address=' + wallet + '&startblock=0&endblock=999999999&page=' + (page + 1) + '&offset=100&sort=desc');
      if (!Array.isArray(j.result)) { if (/no transactions/i.test(j.message || '')) { done = true; return { transfers: 0 }; } throw new Error('The index of Ethereum did not answer: ' + (j.message || 'no answer')); }
      const listed = j.result.filter((t) => same(t.from, wallet)); let transfers = 0;
      // the index only says which transactions there are: for a creation it names the new contract as the receiver. The transaction itself is the chain's
      const sent = (await ask(id, listed.map((t) => ['eth_getTransactionByHash', [t.hash]]))).map((tx, i) => { if (!tx || tx instanceof Error) throw new Error('A transaction could not be read just now.'); return { tx, t: listed[i] }; });
      const need = sent.filter(({ tx }) => tx.to && factory(tx.to)), logs = (await receipts(id, need.map(({ tx }) => tx.hash))).map(must);
      for (const x of sent) {
        const { tx, t } = x, k = need.indexOf(x), rc = { status: t.isError === '1' ? '0x0' : '0x1', logs: k >= 0 ? logs[k].logs : [] };
        const e = entry(id, tx, rc, t.timeStamp); if (e) add(e); else transfers++;
      }
      page++; done = j.result.length < 100; return { transfers };
    } };
  }
  function base(wallet, size = 15) {
    const id = 8453, known = new Map(); let top = -1, done = false;   // top: the number of the newest transaction not read yet
    const n = (h) => Number(BigInt(h));
    /** the block in which the wallet's transaction number k went in: the first whose count is above k */
    async function blockOf(k) {
      for (;;) {
        let lo = 0, hi = Infinity; for (const [b, c] of known) { if (c <= k) { if (b > lo) lo = b; } else if (b < hi) hi = b; }
        if (hi - lo <= 1) return hi;
        const at = [...new Set([1, 2, 3, 4].map((i) => lo + Math.floor((hi - lo) * i / 5)))].filter((b) => b > lo && b < hi); if (!at.length) at.push(lo + 1);
        (await ask(id, at.map((b) => ['eth_getTransactionCount', [wallet, toHex(b)]]))).forEach((c, i) => known.set(at[i], n(c)));
      }
    }
    return { id, get done() { return done; }, async next(add) {
      if (!known.size) { const head = n((await ask(id, [['eth_blockNumber', []]]))[0]) - 5, count = n((await ask(id, [['eth_getTransactionCount', [wallet, toHex(head)]]]))[0]); known.set(0, 0); known.set(head, count); top = count - 1; }
      const mine = []; for (let k = top; k >= 0 && mine.length < size; k--) mine.push(k);
      let transfers = 0; const queue = [...mine];
      const work = async () => { while (queue.length) {
        const k = queue.shift(), at = await blockOf(k), [b] = await ask(id, [['eth_getBlockByNumber', [toHex(at), true]]]);
        const tx = ((b && b.transactions) || []).find((t) => same(t.from, wallet) && n(t.nonce) === k); if (!tx) continue;   // an EIP-7702 authorisation also raises the count, with no transaction of the wallet's own
        const rc = must((await receipts(id, [tx.hash]))[0]), e = entry(id, tx, rc, b.timestamp); if (e) add(e); else transfers++;
      } };
      await Promise.all([work(), work(), work()]);
      top -= mine.length; done = top < 0; return { transfers };
    } };
  }

  // ---- what a contract and a call are named ----
  const sources = new Map(), guesses = new Map();
  const source = (chain, a) => { const k = chain + a.toLowerCase(); if (!sources.has(k)) sources.set(k, json(C.sourcify + chain + '/' + a + '?fields=compilation.name,abi').then((j) => ({ name: (j.compilation && j.compilation.name) || '', abi: Array.isArray(j.abi) ? j.abi : [] }), () => { sources.delete(k); return { name: '', abi: [] }; })); return sources.get(k); };
  const type = (i) => (i.type.startsWith('tuple') ? '(' + i.components.map(type).join(',') + ')' + i.type.slice(5) : i.type);
  async function label(e) {
    const s = await source(e.chain, e.contract); e.contractName = s.name;
    if (e.what !== 'called') return e;
    const f = s.abi.find((x) => x.type === 'function' && keccak256(stringToHex(x.name + '(' + (x.inputs || []).map(type).join(',') + ')')).slice(0, 10) === e.selector);
    if (f) { e.call = f.name; return e; }
    if (!guesses.has(e.selector)) guesses.set(e.selector, json(C.selectors + e.selector).then((j) => { const l = (((j.result || {}).function || {})[e.selector] || []); return l[0] ? l[0].name.split('(')[0] : ''; }, () => { guesses.delete(e.selector); return ''; }));
    const g = await guesses.get(e.selector); e.call = g ? g + ' (a guess)' : ''; return e;
  }

  // ---- the record: checked by anyone ----
  async function signer(record, sha, signature) {   // → the address a plain key's signature recovers to, asked of the chain's own ecrecover
    const h = hashMessage(messageOf(record, sha)), s = signature.slice(2); if (s.length !== 130) return null;
    let v = parseInt(s.slice(128), 16); if (v < 27) v += 27;
    const [r] = await ask(1, [['eth_call', [{ to: '0x0000000000000000000000000000000000000001', data: h + v.toString(16).padStart(64, '0') + s.slice(0, 128) }, 'latest']]]);
    return typeof r === 'string' && r.length === 66 ? getAddress('0x' + r.slice(26)) : null;
  }
  async function signedBy(record, sha, signature) {
    if (!/^0x([0-9a-f]{2}){64,4096}$/i.test(signature || '')) return false;
    if (same(await signer(record, sha, signature), record.wallet)) return true;
    try { return (await view(record.wallet, 'isValidSignature', [hashMessage(messageOf(record, sha)), signature])) === '0x1626ba7e'; } catch (e) { if (unlisted(e)) return false; throw e; }   // a contract wallet answers for itself (ERC-1271)
  }
  /** every step of a check, in order: [true | false | null (could not be read), what, detail] */
  async function check(doc) {
    const { record, signature } = doc, sha = await digest(record), out = [];
    out.push([doc.sha256 === sha, 'The record is as it was signed', doc.sha256 === sha ? 'sha256 ' + sha : 'Its contents do not give the hash written in it.']);
    const by = await signedBy(record, sha, signature); out.push([by, 'The signature is the wallet’s', by ? record.wallet : 'It is not a signature of this record by ' + record.wallet + '.']);
    const h = await standing(record.name, record.wallet);
    out.push(h.ok && !h.holds ? [true, 'This site knows the wallet as ' + record.name, 'The name itself is held by ' + h.holder + '.'] : [h.ok, 'The wallet holds ' + record.name + ' now', h.ok ? '' : h.holder ? record.name + ' is held by ' + h.holder + ' today. It may have been the signer’s when this was signed.' : 'Nobody holds that name today.']);
    const bad = [], unread = [];
    for (const id of new Set(record.entries.map((e) => String(e.chain)))) {
      const list = record.entries.filter((e) => String(e.chain) === id); if (!C.chains[id]) { unread.push(...list); continue; }
      const got = await ask(id, list.map((e) => ['eth_getTransactionByHash', [e.hash]])), rcs = await receipts(id, list.map((e) => e.hash)), blocks = await ask(id, list.map((e) => ['eth_getBlockByNumber', [toHex(e.block), false]]));
      list.forEach((e, i) => { const tx = got[i], rc = rcs[i], b = blocks[i]; if (tx && (!rc || !b)) { unread.push(e); return; } const c = tx && same(tx.from, record.wallet) && Number(tx.blockNumber) === e.block ? entry(id, tx, rc, b.timestamp) : null; if (!c || c.what !== e.what || c.ok !== e.ok || !same(c.contract, e.contract) || c.time !== e.time) bad.push(e); });
    }
    const n = record.entries.length; out.push([bad.length ? false : unread.length ? null : true, 'Every build in it is on the chain, sent by this wallet', bad.length ? bad.length + ' of ' + n + ' do not match: ' + bad.slice(0, 5).map((e) => e.hash).join(', ') : unread.length ? unread.length + ' of ' + n + ' could not be read from a public node, so they are not checked. The others match.' : n + (n === 1 ? ' transaction' : ' transactions') + ' read again, with the time, the contract and the outcome']);
    return { record, steps: out, ok: out[0][0] && out[1][0] ? out[3][0] : false };
  }
  return { issued, holderOf, standing, shownAs, leadsTo, ethereum, base, label, signedBy, check, ask };
}

// ---- the record itself ----
const FIELDS = ['chain', 'hash', 'block', 'time', 'what', 'contract', 'ok', 'contractName', 'call', 'moment', 'note'];
const line = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n);
/** a record with only the known fields, each of its own kind; throws a sentence when it is not one */
export function makeRecord(r) {
  if (!r || typeof r !== 'object') throw new Error('That is not a builder’s record.');
  if (!isAddress(r.wallet || '')) throw new Error('The record names no wallet.');
  if (!Array.isArray(r.entries) || !r.entries.length) throw new Error('The record has no builds in it.');
  if (r.entries.length > 500) throw new Error('A record holds at most 500 builds.');
  const seen = new Set();
  const entries = r.entries.map((e) => {
    if (!e || !/^0x[0-9a-f]{64}$/.test(e.hash || '') || !isAddress(e.contract || '') || !Number.isSafeInteger(e.chain) || !Number.isSafeInteger(e.block) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(e.time || '') || !['deployed', 'called'].includes(e.what)) throw new Error('One of the builds in the record cannot be read.');
    if (seen.has(e.chain + e.hash)) throw new Error('A transaction is in the record twice.'); seen.add(e.chain + e.hash);
    const x = { ...e, contract: getAddress(e.contract), ok: e.ok === true, contractName: line(e.contractName, 80), call: line(e.call, 80), moment: e.moment === true, note: line(e.note, 500) };
    return Object.fromEntries(FIELDS.map((k) => [k, x[k]]));
  }).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.chain - b.chain || (a.hash < b.hash ? -1 : 1)));
  return { kind: 'builder-record', v: 1, name: line(r.name, 253).toLowerCase(), wallet: getAddress(r.wallet), made: line(r.made, 24), title: line(r.title, 120), statement: String(r.statement == null ? '' : r.statement).replace(/\r\n?/g, '\n').split('\n').map((l) => line(l, 2000)).join('\n').trim().slice(0, 4000), entries };
}
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** sha256 of the record's JSON, its fields in the order makeRecord gives them */
export const digest = async (record) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(record))));
/** the words the wallet signs: sha is digest(r) */
export function messageOf(r, sha) {
  const n = r.entries.filter((e) => e.what === 'deployed').length, m = r.entries.length - n;
  return r.name + ' signs a record of what this wallet built.\n\n' + (r.title ? 'Title: ' + r.title + '\n' : '') + 'Wallet: ' + r.wallet + '\nContracts deployed: ' + n + '\nContract calls: ' + m + '\nMade: ' + r.made + '\nRecord sha256: ' + sha + '\n\nThis signature is free. It sends nothing and allows nothing.';
}
/** EIP-191: what personal_sign puts under the key */
export function hashMessage(text) { const b = new TextEncoder().encode(text); return keccak256(concat([stringToHex('\x19Ethereum Signed Message:\n' + b.length), toHex(b)])); }
export const hexText = (text) => toHex(new TextEncoder().encode(text));
/** the file as text (the document, or its JSON alone) → { record, sha256, signature } ready for check() */
export function readDoc(text) {
  const t = String(text || '').trim(), m = /<script type="application\/json" id="builder-record">([\s\S]*?)<\/script>/.exec(t); let j;
  try { j = JSON.parse(m ? m[1] : t); } catch (e) { throw new Error('That is not a builder’s record: it could not be read.'); }
  return { record: makeRecord(j && j.record), sha256: String((j && j.sha256) || ''), signature: String((j && j.signature) || '') };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** the record as one page that needs nothing else: it prints, and it carries its own JSON for checking */
export function documentOf(record, sha256, signature, C, where) {
  const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), X = (e) => (C.chains[e.chain] || { explorer: '', name: 'chain ' + e.chain });
  const item = (e) => `<li${e.moment ? ' class="m"' : ''}><time datetime="${esc(e.time)}">${esc(day(e.time))}, ${esc(e.time.slice(11, 16))} UTC</time><h3>${e.what === 'deployed' ? 'Deployed ' + esc(e.contractName || 'a contract') : 'Called ' + esc(e.call || 'a function') + ' on ' + esc(e.contractName || 'a contract')}${e.ok ? '' : ' <i>refused by the chain</i>'}</h3>${e.note ? `<p>${esc(e.note)}</p>` : ''}<p class="s">${esc(X(e).name)} · contract <a href="${esc(X(e).explorer)}/address/${e.contract}">${e.contract}</a><br>transaction <a href="${esc(X(e).explorer)}/tx/${e.hash}">${e.hash}</a></p></li>`;
  const json = JSON.stringify({ record, sha256, signature }).replace(/</g, '\\u003c'), n = record.entries.filter((e) => e.what === 'deployed').length, c = record.entries.length - n;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(record.title || 'What ' + record.name + ' built')}</title>
<style>:root{color-scheme:light dark;--i:#16202b;--s:#5a6875;--p:#fbfaf7;--l:#d5d2c8;--a:#8a5a00}@media(prefers-color-scheme:dark){:root{--i:#e8edf2;--s:#9aa8b5;--p:#10161d;--l:#2d3946;--a:#e0b050}}body{margin:0 auto;padding:3rem 1.4rem;max-width:46rem;background:var(--p);color:var(--i);font:1.02rem/1.6 Georgia,"Times New Roman",serif}h1{font-size:2.1rem;line-height:1.15;margin:0 0 .4rem}header p,.s{color:var(--s)}ol{list-style:none;margin:2rem 0;padding:0 0 0 1.4rem;border-left:2px solid var(--l)}li{position:relative;margin:0 0 1.8rem;break-inside:avoid}li:before{content:"";position:absolute;left:-1.82rem;top:.45rem;width:.7rem;height:.7rem;border-radius:50%;background:var(--p);border:2px solid var(--s);box-sizing:border-box}li.m:before{background:var(--a);border-color:var(--a)}time{color:var(--s);font-size:.9rem}h3{margin:.1rem 0 .3rem;font-size:1.15rem}li.m h3{color:var(--a)}li p{margin:.2rem 0}.s{font:.78rem/1.5 ui-monospace,monospace;overflow-wrap:anywhere}a{color:inherit}i{font-weight:400;color:var(--s)}footer{border-top:2px solid var(--l);padding-top:1rem}@media print{body{padding:0;max-width:none}}</style></head>
<body><header><h1>${esc(record.title || 'What ' + record.name + ' built')}</h1><p>${esc(record.name)} · ${n} ${n === 1 ? 'contract' : 'contracts'} deployed · ${c} contract ${c === 1 ? 'call' : 'calls'}</p></header>
${record.statement.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('\n')}
<ol>
${record.entries.map(item).join('\n')}
</ol>
<footer><p>Signed by ${esc(record.name)} on ${esc(day(record.made))}.</p><p class="s">Wallet ${record.wallet}<br>Record sha256 ${esc(sha256)}<br>Signature ${esc(signature)}</p><p class="s">Check it: <a href="${esc(where)}">${esc(where)}</a></p></footer>
<script type="application/json" id="builder-record">${json}</script></body></html>
`;
}
