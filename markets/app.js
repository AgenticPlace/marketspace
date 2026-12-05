/*!
 * AgenticPlace markets: the live page for AgenticPlace agents.
 * (c) 2026 BANKON / PYTHAI. MIT.
 *
 * One agent = an ENS name + an iNFT_7857 token + an ERC-8004 agentId on Hedera testnet + an ERC-6551 account.
 * Every fact on this page is read now, in the visitor's browser:
 *   ENS:     Sepolia JSON-RPC, eth_call to the ENS Universal Resolver: resolve(dnsName, addr(node) | text(node, key))
 *   Hedera:  the public mirror node (account balance, HCS ledger topic messages) and the Hashio JSON-RPC relay
 *            (eth_getCode and the ERC-8004 / iNFT views)
 *   Bridge:  eth_getLogs and eth_call on Drawbridge, on each chain listed under bridges in config.json
 * config.json holds only names, ids and addresses. A value that begins with "TODO" is a placeholder and is shown as
 * not yet deployed. No number on this page comes from anywhere but the chain.
 *
 * Zero dependencies, no build step. A classic script (not type=module) so it also runs from file://.
 * Chain data is untrusted text: it is rendered with textContent, and only http(s)/ipfs URLs become links.
 */
(function (global) {
  'use strict';

  // ── keccak-256 (Keccak padding, as Ethereum uses it), for ENS namehash. BigInt lanes; names are short. ────────────
  var M64 = (1n << 64n) - 1n, RC = [], ROT = new Array(25).fill(0);
  (function init() {
    var x = 1, y = 0, t, j, r = 1;
    for (t = 0; t < 24; t++) { ROT[x + 5 * y] = ((t + 1) * (t + 2) / 2) % 64; var nx = y, ny = (2 * x + 3 * y) % 5; x = nx; y = ny; }
    for (t = 0; t < 24; t++) {                       // round constants from the LFSR x^8+x^6+x^5+x^4+1
      var rc = 0n;
      for (j = 0; j < 7; j++) {
        if (r & 1) rc |= 1n << BigInt((1 << j) - 1);
        r = (r & 0x80) ? ((r << 1) ^ 0x71) & 0xff : (r << 1) & 0xff;
      }
      RC.push(rc);
    }
  })();
  function rotl(v, n) { return n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & M64; }
  function keccakF(s) {
    var C = new Array(5), B = new Array(25), x, y, i;
    for (var round = 0; round < 24; round++) {
      for (x = 0; x < 5; x++) C[x] = s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20];
      for (x = 0; x < 5; x++) { var D = C[(x + 4) % 5] ^ rotl(C[(x + 1) % 5], 1); for (y = 0; y < 25; y += 5) s[x + y] ^= D; }
      for (x = 0; x < 5; x++) for (y = 0; y < 5; y++) B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[x + 5 * y], ROT[x + 5 * y]);
      for (i = 0; i < 25; i++) { x = i % 5; y = i - x; s[i] = B[i] ^ ((~B[y + (x + 1) % 5] & M64) & B[y + (x + 2) % 5]); }
      s[0] ^= RC[round];
    }
  }
  function keccak256(bytes) {                         // Uint8Array -> Uint8Array(32)
    var rate = 136, n = Math.floor(bytes.length / rate) + 1, p = new Uint8Array(n * rate), s = new Array(25).fill(0n), i, k;
    p.set(bytes); p[bytes.length] ^= 0x01; p[p.length - 1] ^= 0x80;
    for (var blk = 0; blk < n; blk++) {
      for (i = 0; i < rate / 8; i++) { var v = 0n; for (k = 7; k >= 0; k--) v = (v << 8n) | BigInt(p[blk * rate + i * 8 + k]); s[i] ^= v; }
      keccakF(s);
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 4; i++) for (k = 0; k < 8; k++) out[i * 8 + k] = Number((s[i] >> BigInt(8 * k)) & 0xffn);
    return out;
  }
  function hex(b) { return Array.prototype.map.call(b, function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  var enc = new TextEncoder();

  // ── ENS names: namehash and DNS wire encoding (ENSIP-1, ENSIP-10) ───────────────────────────────────────────────────
  // Full ENSIP-15 normalisation needs large tables; this page lower-cases, applies NFC, and flags anything non-ASCII.
  function normalize(name) { return String(name || '').trim().toLowerCase().normalize('NFC').replace(/\.$/, ''); }
  function isAsciiName(n) { return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(n); }
  function namehash(name) {
    var node = new Uint8Array(32), labels = name ? name.split('.') : [];
    for (var i = labels.length - 1; i >= 0; i--) {
      var buf = new Uint8Array(64); buf.set(node); buf.set(keccak256(enc.encode(labels[i])), 32); node = keccak256(buf);
    }
    return '0x' + hex(node);
  }
  function dnsEncode(name) {
    var out = '';
    name.split('.').forEach(function (l) {
      var b = enc.encode(l); if (b.length < 1 || b.length > 255) throw new Error('bad label: ' + l);
      out += b.length.toString(16).padStart(2, '0') + hex(b);
    });
    return '0x' + out + '00';
  }

  // ── ABI helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
  var SEL = {
    resolve: '9061b923',            // resolve(bytes,bytes)
    addr: '3b3b57de',               // addr(bytes32)
    text: '59d1d43c',               // text(bytes32,string)
    ownerOf: '6352211e',            // ownerOf(uint256)
    tokenURI: 'c87b56dd',           // tokenURI(uint256)
    getAgentWallet: '00339509',     // getAgentWallet(uint256)   (ERC-8004 IdentityRegistry)
    getAgentId: '00000000'          // filled in at boot: getAgentId(uint256) (iNFT_7857)
  };
  var ERR = {                       // UniversalResolverV2 custom errors (deployment ABI, ensdomains/contracts-v2)
    '77209fe8': 'not registered: the Universal Resolver found no resolver for this name',
    '1e9535f2': 'the resolver set for this name is not a contract',
    '95c0c752': 'the resolver reverted',
    '7b1c461b': 'the resolver does not support this record type',
    '556f1830': 'answered off-chain (CCIP-Read); this page does not follow gateways',
    '01800152': 'gateway HTTP error',
    '7e273289': 'no such token: ERC721NonexistentToken'   // OpenZeppelin 5 ERC-721 (8004 registry, iNFT_7857)
  };
  function strip(h) { return String(h || '').replace(/^0x/, ''); }
  function pad32(h) { return strip(h).padStart(64, '0'); }
  function u256(n) { return BigInt(n).toString(16).padStart(64, '0'); }
  function word(h, i) { return strip(h).slice(i * 64, (i + 1) * 64); }
  function abiBytesAt(h, off) {                       // dynamic bytes whose head sits at byte offset off
    h = strip(h); var o = off * 2, len = parseInt(h.slice(o, o + 64), 16);
    if (!isFinite(len) || o + 64 + len * 2 > h.length) return null;
    return h.slice(o + 64, o + 64 + len * 2);
  }
  function abiString(h) {                             // a single ABI-encoded string return value
    h = strip(h); if (h.length < 128) return null;
    var b = abiBytesAt(h, parseInt(word(h, 0), 16)); return b == null ? null : utf8(b);
  }
  function abiStringArg(s) {                          // tail encoding of one string argument
    var b = hex(enc.encode(s)), padded = b.padEnd(Math.ceil(b.length / 64) * 64 || 0, '0');
    return u256(b.length / 2) + padded;
  }
  function abiBytesArg(h) { h = strip(h); return u256(h.length / 2) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); }
  function utf8(h) { var m = h.match(/../g) || [], b = new Uint8Array(m.length); m.forEach(function (x, i) { b[i] = parseInt(x, 16); }); return new TextDecoder().decode(b); }
  function addrOf(w) { return w && w.length >= 40 ? '0x' + w.slice(-40) : null; }
  function isZeroAddr(a) { return !a || /^0x0{40}$/i.test(a); }
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(a || ''); }
  function isHederaId(a) { return /^\d+\.\d+\.\d+$/.test(a || ''); }
  function isTodo(v) { return v == null || v === '' || /^TODO/i.test(String(v)); }

  // ERC-7930 interoperable address for an EVM contract (ENSIP-25 key): version 0001, chain type 0000 (eip155),
  // chain-reference length + big-endian chain id, address length 0x14 + address.
  function erc7930(chainId, address) {
    var c = BigInt(chainId).toString(16); if (c.length % 2) c = '0' + c;
    return '0x0001' + '0000' + (c.length / 2).toString(16).padStart(2, '0') + c + '14' + strip(address).toLowerCase();
  }

  // ── JSON-RPC: one batched POST; every answer is kept separately (value, revert data, or unreachable) ────────────────
  function rpc(url, calls) {
    var body = calls.map(function (c, i) { return { jsonrpc: '2.0', id: i, method: c[0], params: c[1] }; });
    // A lone call goes as a plain request, not a batch of one: some relays refuse methods inside batches
    // (Hashio: "eth_getLogs is not permitted as part of batch requests", checked 2026-12-03).
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body.length === 1 ? body[0] : body) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rs) {
        var out = calls.map(function () { return { down: true }; });
        (Array.isArray(rs) ? rs : [rs]).forEach(function (x) {
          if (x && typeof x.id === 'number') out[x.id] = x.error ? { err: x.error, revert: revertData(x.error) } : { ok: x.result };
        });
        return out;
      })
      .catch(function (e) { return calls.map(function () { return { down: true, why: String(e && e.message || e) }; }); });
  }
  function revertData(e) {
    var d = e && (typeof e.data === 'string' ? e.data : e.data && e.data.data);
    return typeof d === 'string' && /^0x[0-9a-fA-F]*$/.test(d) ? d : null;
  }
  function ethCall(to, data) { return ['eth_call', [{ to: to, data: '0x' + data }, 'latest']]; }
  function errText(r) {
    if (!r || r.down) return 'unreachable: no answer from the node';
    var d = r.revert, s = d ? strip(d).slice(0, 8) : '';
    if (ERR[s]) return ERR[s];
    if (s === '08c379a0') { var m = abiString('0x' + strip(d).slice(8)); return 'reverted: ' + (m || '?'); }
    return 'reverted' + (s ? ' (0x' + s + ')' : '') + (r.err && r.err.message ? ': ' + r.err.message : '');
  }

  // ── ENS: everything about one name, through the Universal Resolver ──────────────────────────────────────────────────
  // Returns { name, normalized, ascii, block, resolver, addr:{state,v}, text:{key:{state,v}} }
  // state: value | none (the chain says it is unset) | error (with a reason) | down (unreachable)
  function readEns(net, name, keys) {
    var n = normalize(name), o = { name: name, normalized: n, ascii: isAsciiName(n), text: {} };
    var dns; try { dns = dnsEncode(n); } catch (e) { o.invalid = String(e.message); return Promise.resolve(o); }
    var node = pad32(namehash(n)), head = u256(64);          // resolve(bytes name, bytes data): two dynamic args
    function q(inner) { var a = abiBytesArg(dns), b = abiBytesArg(inner); return SEL.resolve + head + u256(64 + a.length / 2) + a + b; }
    var calls = [['eth_blockNumber', []], ethCall(net.universalResolver, q(SEL.addr + node))];
    keys.forEach(function (k) { calls.push(ethCall(net.universalResolver, q(SEL.text + node + u256(64) + abiStringArg(k)))); });
    return rpc(net.rpc, calls).then(function (r) {
      o.block = r[0].ok ? parseInt(r[0].ok, 16) : null;
      function decode(x, kind) {
        if (!x || x.down) return { state: 'down' };
        if (!x.ok) return { state: 'error', why: errText(x), notRegistered: x.revert && strip(x.revert).slice(0, 8) === '77209fe8' };
        var h = strip(x.ok); o.resolver = o.resolver || addrOf(word(h, 1));
        var inner = abiBytesAt(h, parseInt(word(h, 0), 16));
        if (inner == null) return { state: 'error', why: 'undecodable answer' };
        if (kind === 'addr') { var a = addrOf(inner.slice(0, 64)); return inner.length < 64 || isZeroAddr(a) ? { state: 'none' } : { state: 'value', v: a }; }
        var s = abiString(inner); return s == null ? { state: 'error', why: 'undecodable text' } : s === '' ? { state: 'none' } : { state: 'value', v: s };
      }
      o.addr = decode(r[1], 'addr');
      keys.forEach(function (k, i) { o.text[k] = decode(r[2 + i], 'text'); });
      o.notRegistered = !!o.addr.notRegistered;
      return o;
    });
  }

  // ── Hedera: mirror node REST (CORS *) ───────────────────────────────────────────────────────────────────────────────
  function getJson(url) {
    return fetch(url, { headers: { accept: 'application/json' } }).then(function (r) {
      if (r.status === 404) return { notFound: true };
      if (!r.ok) return { down: true, why: 'HTTP ' + r.status };
      return r.json().then(function (j) { return { ok: j }; });
    }).catch(function (e) { return { down: true, why: String(e && e.message || e) }; });
  }
  function readAccount(net, id) {
    return getJson(net.mirror + '/accounts/' + encodeURIComponent(id) + '?transactions=false').then(function (r) {
      if (!r.ok) return r;
      var a = r.ok; return { ok: true, account: a.account, evm: a.evm_address, tinybars: a.balance ? BigInt(a.balance.balance) : null, at: a.balance && a.balance.timestamp, deleted: a.deleted };
    });
  }
  // Up to max messages, newest first, following links.next
  function readTopic(net, topic, max) {
    var url = net.mirror + '/topics/' + encodeURIComponent(topic) + '/messages?order=desc&limit=100', all = [];
    var origin = net.mirror.replace(/\/api\/v1\/?$/, '');
    function page(u) {
      return getJson(u).then(function (r) {
        if (!r.ok) return all.length ? { ok: true, messages: all, partial: r } : r;
        all = all.concat(r.ok.messages || []);
        var next = r.ok.links && r.ok.links.next;
        if (next && all.length < max) return page(origin + next);
        return { ok: true, messages: all.slice(0, max), more: !!next };
      });
    }
    // /topics/{id} answers 404 for an id that is not a topic; the messages endpoint alone would return an empty list.
    return getJson(net.mirror + '/topics/' + encodeURIComponent(topic)).then(function (t) {
      if (!t.ok) return t;
      return page(url).then(function (r) { if (r.ok) { r.memo = t.ok.memo; r.deleted = t.ok.deleted; r.submitKey = !!t.ok.submit_key; } return r; });
    });
  }
  function b64utf8(s) { try { var bin = atob(s), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return null; } }

  // One ledger line from one HCS message. Canonical fields: kind, amount (smallest units of its asset), counterparty,
  // tx, thot. Accepted aliases: txId / thotCommitment. Anything else is reported as "not a ledger line", never coerced.
  function wholeOrNull(v) { return (typeof v === 'string' && /^\d+$/.test(v)) || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) ? BigInt(v) : null; }
  function ledgerLine(m) {
    var text = b64utf8(m.message), line = { seq: m.sequence_number, ts: m.consensus_timestamp, raw: text, msgTx: null };
    var it = m.chunk_info && m.chunk_info.initial_transaction_id;
    if (it && it.account_id && it.transaction_valid_start) line.msgTx = it.account_id + '-' + it.transaction_valid_start.replace('.', '-');
    var j = null; try { j = text != null ? JSON.parse(text) : null; } catch (e) { j = null; }
    if (!j || typeof j !== 'object') { line.bad = text == null ? 'not UTF-8' : 'not JSON'; return line; }
    var kind = j.kind, amt = j.amount;
    // A decision line (the agent's DeFi or payment verdict, allow or block) carries no money: shown, never totalled.
    if (kind === 'decision' || kind === 'defi.decision') { line.kind = 'decision'; line.amount = 0n; line.asset = '0.0.0'; line.unit = 'hbar'; line.rail = 'hedera';
      line.resource = [j.verdict, j.action, j.rule, j.resource].filter(function (x) { return x != null; }).join(' · ') || null; line.tx = j.tx != null ? String(j.tx) : null; line.counterparty = null; line.thot = null;
      line.action = j.action != null ? String(j.action) : j.verdict != null ? String(j.verdict) : null; line.note = j.reason != null ? String(j.reason) : null; return line; }
    // A DeFi line (kind "defi.swap", written by agent/src/tools/sweep.ts) is the agent changing its own hbarPAI into
    // HBAR on SaucerSwap. It is the agent's own money in another form: shown, never added to earned or spent.
    // amountIn is hbarPAI in 6-decimal units; minOut is the least HBAR the swap could pay, in tinybars.
    if (typeof kind === 'string' && /^defi\.[a-z]+$/.test(kind)) { line.kind = 'defi'; line.action = kind.slice(5); line.amount = 0n; line.asset = '0.0.0'; line.unit = 'hbar'; line.rail = 'hedera';
      line.swapIn = wholeOrNull(j.amountIn); line.swapMin = wholeOrNull(j.minOut); line.swapQuoted = wholeOrNull(j.quoted);
      line.note = j.reason != null ? String(j.reason) : null; line.resource = null; line.counterparty = null; line.thot = null;
      line.tx = j.transactionId != null ? String(j.transactionId) : j.tx != null ? String(j.tx) : null; return line; }
    if (kind !== 'earn' && kind !== 'test' && kind !== 'spend' && kind !== 'bridge' && kind !== 'fund') { line.bad = 'no kind earn|test|spend|bridge|fund|decision'; return line; }
    if (!(typeof amt === 'string' && /^\d+$/.test(amt)) && !(typeof amt === 'number' && Number.isSafeInteger(amt) && amt >= 0)) { line.bad = 'amount is not a whole number of smallest units'; return line; }
    line.kind = kind; line.amount = BigInt(amt);
    // The asset decides the unit: HBAR (asset "0.0.0" or absent) is tinybars; Base Sepolia USDC is 6-decimal units.
    // Anything else is shown raw with its asset and never added to a total.
    line.asset = j.asset != null ? String(j.asset) : '0.0.0';
    line.unit = line.asset === '0.0.0' ? 'hbar' : line.asset.toLowerCase() === USDC_BASE_SEPOLIA ? 'usdc' : 'raw';
    line.rail = j.rail === 'base' || /^eip155:/.test(line.asset) ? 'base' : 'hedera';
    line.resource = j.resource != null ? String(j.resource) : null;
    line.counterparty = j.counterparty != null ? String(j.counterparty) : null;
    line.tx = j.tx != null ? String(j.tx) : j.txId != null ? String(j.txId) : null;
    line.thot = j.thot != null ? String(j.thot) : j.thotCommitment != null ? String(j.thotCommitment) : null;
    // Revenue must come from other counterparties: a payment from one of the builder's own accounts (config.json
    // builderAccounts) is a test, whatever kind the line claims. The agent books it that way too (agent/src/books.ts).
    if (line.kind === 'earn' && line.counterparty && isBuilder(line.counterparty)) { line.kind = 'test'; line.reclassified = true; }
    return line;
  }
  function isBuilder(a) {
    var n = function (x) { x = String(x).trim(); return /^0x[0-9a-fA-F]{40}$/.test(x) ? x.toLowerCase() : x; };
    return ((CFG && CFG.builderAccounts) || []).some(function (b) { return n(b) === n(a); });
  }
  var USDC_BASE_SEPOLIA = 'eip155:84532/0x036cbd53842c5426634e7929541ec2318f3dcf7e';
  function fixed(v, dp, sym) {                       // BigInt smallest units -> "1,234.5 SYM"
    if (v == null) return '—';
    var neg = v < 0n, a = neg ? -v : v, s = a.toString().padStart(dp + 1, '0');
    var whole = s.slice(0, -dp), frac = s.slice(-dp).replace(/0+$/, '');
    return (neg ? '−' : '') + BigInt(whole).toLocaleString('en-US') + (frac ? '.' + frac : '') + ' ' + sym;
  }
  function amountOf(l) {
    if (l.kind === 'decision') return '—';
    if (l.kind === 'defi') return l.swapIn == null ? '—' : fixed(l.swapIn, 6, 'hbarPAI') + (l.swapMin != null ? ' for at least ' + hbar(l.swapMin) : '');
    return l.unit === 'hbar' ? hbar(l.amount) : l.unit === 'usdc' ? fixed(l.amount, 6, 'USDC') : l.amount.toString() + ' (' + short(l.asset) + ')';
  }
  // Totals per unit: earn and spend only. A bridge line moves the agent's own money between chains, a defi line
  // changes it from one coin into another, and a fund line is the owner topping the agent up from its allowance
  // (agent/src/allowance.ts): none of them is revenue or cost.
  function ledgerTotals(lines) {
    var t = { hbar: { earned: 0n, spent: 0n }, usdc: { earned: 0n, spent: 0n }, bridged: 0, funded: 0n, raw: 0, tests: 0, decisions: 0, defi: 0 };
    lines.forEach(function (l) {
      if (l.bad) return;
      if (l.kind === 'decision') { t.decisions++; return; }
      if (l.kind === 'defi') { t.defi++; return; }
      if (l.kind === 'test') { t.tests++; return; }
      if (l.kind === 'bridge') { t.bridged++; return; }
      if (l.kind === 'fund') { if (l.unit === 'hbar') t.funded += l.amount; else t.raw++; return; }
      if (l.unit === 'raw') { t.raw++; return; }
      t[l.unit][l.kind === 'earn' ? 'earned' : 'spent'] += l.amount;
    });
    return t;
  }
  // "0.0.5@1700000000.123456789" -> "0.0.5-1700000000-123456789" (the form HashScan and the mirror node use)
  function txPath(id) {
    var m = /^(\d+\.\d+\.\d+)[@-](\d+)[.-](\d+)$/.exec(id || ''); return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }
  // HashScan opens a transaction by its consensus timestamp or its hash, not by its id, so a payment's id is looked up
  // on the mirror node first. At most four lookups run at once; each id is asked once.
  var TXTS = {}, txQueue = [], txBusy = 0;
  function consensusOf(n, tp) {
    if (!TXTS[tp]) TXTS[tp] = new Promise(function (res) { txQueue.push([n, tp, res]); txPump(); });
    return TXTS[tp];
  }
  function txPump() {
    while (txBusy < 4 && txQueue.length) (function (job) {
      txBusy++;
      getJson(job[0].mirror + '/transactions/' + job[1]).then(function (r) {
        var list = (r.ok && r.ok.transactions) || [], t = list.filter(function (x) { return !x.nonce; })[0] || list[0];
        job[2](t && /^\d+\.\d+$/.test(t.consensus_timestamp || '') ? t.consensus_timestamp : null);
        txBusy--; txPump();
      });
    })(txQueue.shift());
  }
  function hbar(tinybars) {
    if (tinybars == null) return '—';
    var neg = tinybars < 0n, v = neg ? -tinybars : tinybars, s = v.toString().padStart(9, '0');
    var whole = s.slice(0, -8), frac = s.slice(-8).replace(/0+$/, '');
    return (neg ? '−' : '') + Number(whole).toLocaleString('en-US') + (frac ? '.' + frac : '') + ' ℏ';
  }
  function when(ts) { var s = Number(String(ts).split('.')[0]); return isFinite(s) && s > 0 ? new Date(s * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : '?'; }

  // ── Hedera EVM: code presence and contract views (Hashio relay) ─────────────────────────────────────────────────────
  function codeCheck(net, list) {                    // list of addresses -> [{state:'code'|'empty'|'down', bytes}]
    if (!list.length) return Promise.resolve([]);
    var calls = list.map(function (a) { return ['eth_getCode', [a, 'latest']]; });
    calls.push(['eth_blockNumber', []]);
    return rpc(net.rpc, calls).then(function (r) {
      var block = r[r.length - 1].ok ? parseInt(r[r.length - 1].ok, 16) : null;
      return list.map(function (a, i) {
        var x = r[i]; if (!x.ok) return { state: 'down', block: block };
        var n = (x.ok.length - 2) / 2; return { state: n > 0 ? 'code' : 'empty', bytes: n, block: block };
      });
    });
  }
  function readRegistry(net, registry, agentId) {    // ERC-8004 IdentityRegistry views
    var id = u256(agentId);
    return rpc(net.rpc, [ethCall(registry, SEL.ownerOf + id), ethCall(registry, SEL.tokenURI + id), ethCall(registry, SEL.getAgentWallet + id)])
      .then(function (r) {
        return {
          owner: r[0].ok ? { state: 'value', v: addrOf(word(r[0].ok, 0)) } : { state: r[0].down ? 'down' : 'error', why: errText(r[0]) },
          uri: r[1].ok ? { state: 'value', v: abiString(r[1].ok) } : { state: r[1].down ? 'down' : 'error', why: errText(r[1]) },
          wallet: r[2].ok ? (isZeroAddr(addrOf(word(r[2].ok, 0))) ? { state: 'none' } : { state: 'value', v: addrOf(word(r[2].ok, 0)) }) : { state: r[2].down ? 'down' : 'error', why: errText(r[2]) }
        };
      });
  }
  function readInft(net, inft, tokenId) {
    var id = u256(tokenId);
    return rpc(net.rpc, [ethCall(inft, SEL.ownerOf + id), ethCall(inft, SEL.getAgentId + id)]).then(function (r) {
      return {
        owner: r[0].ok ? { state: 'value', v: addrOf(word(r[0].ok, 0)) } : { state: r[0].down ? 'down' : 'error', why: errText(r[0]) },
        agentId: r[1].ok ? (abiString(r[1].ok) ? { state: 'value', v: abiString(r[1].ok) } : { state: 'none' }) : { state: r[1].down ? 'down' : 'error', why: errText(r[1]) }
      };
    });
  }

  // ── DOM (textContent only; chain data is untrusted) ─────────────────────────────────────────────────────────────────
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function link(href, text) { var a = el('a', null, text); a.href = href; a.rel = 'noopener'; a.target = '_blank'; return a; }
  function safeUrl(u) { return /^(https?:\/\/|ipfs:\/\/)/i.test(u || '') ? u : null; }
  function short(a) { return a && a.length > 18 ? a.slice(0, 10) + '…' + a.slice(-6) : a; }
  function row(dl, k, v, cls) {
    dl.appendChild(el('dt', null, k));
    var dd = el('dd', cls || null); if (v instanceof Node) dd.appendChild(v); else dd.textContent = v == null ? '—' : v; dl.appendChild(dd);
  }
  // A "reading…" row. Returns put(k, v, cls), which adds rows in its place (so late answers keep their order),
  // and put.done(), which removes the placeholder.
  function pending(dl, text) {
    var dt = el('dt', 'dim', '…'), dd = el('dd', 'dim', text); dl.append(dt, dd);
    function put(k, v, cls) {
      var t = el('dt', null, k), d = el('dd', cls || null);
      if (v instanceof Node) d.appendChild(v); else d.textContent = v == null ? '—' : v;
      dl.insertBefore(t, dt); dl.insertBefore(d, dt);
    }
    put.done = function () { dt.remove(); dd.remove(); };
    return put;
  }
  function todoNode(v) { var s = el('span', 'todo'); s.appendChild(el('strong', null, 'not yet deployed')); s.appendChild(document.createTextNode(' · ' + String(v).replace(/^TODO:?\s*/i, ''))); return s; }
  function stateNode(x, render) {
    if (!x || x.state === 'down') return el('span', 'warn', 'unreachable (not a verdict)');
    if (x.state === 'none') return el('span', 'dim', 'not set');
    if (x.state === 'error') return el('span', 'warn', x.why);
    return render ? render(x.v) : document.createTextNode(String(x.v));
  }

  var CFG = null, BYID = {};
  function net(k) { return CFG.networks[k]; }
  // HashScan names its pages contract, account, token and transaction; the EVM explorers use address and tx.
  function addrUrl(chain, addr) { var n = net(chain); return !n ? null : n.explorer + (chain === 'hedera' ? '/contract/' : '/address/') + addr; }
  function txUrl(chain, hash) { var n = net(chain); return !n ? null : n.explorer + (chain === 'hedera' ? '/transaction/' : '/tx/') + hash; }
  function contractUrl(c) { return c.chain === 'hedera' && isHederaId(c.hederaToken) ? net('hedera').explorer + '/token/' + c.hederaToken : addrUrl(c.chain, c.address); }

  // ── contracts table ─────────────────────────────────────────────────────────────────────────────────────────────────
  function renderContracts() {
    var body = document.getElementById('contracts-body'); body.replaceChildren();
    var byChain = {};
    (CFG.contracts || []).forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(el('th', null, c.name)).setAttribute('scope', 'row');
      tr.appendChild(el('td', null, net(c.chain) ? net(c.chain).name : c.chain));
      var tdA = el('td', 'mono'), tdS = el('td');
      if (isTodo(c.address) || !isAddr(c.address)) { tdA.appendChild(todoNode(c.address)); tdS.appendChild(el('span', 'dim', 'no address yet')); }
      else if (!net(c.chain)) { tdA.textContent = c.address; tdS.appendChild(el('span', 'warn', 'no network "' + c.chain + '" in config.json: not read')); }
      else { tdA.appendChild(link(contractUrl(c), c.address)); tdS.appendChild(el('span', 'dim', 'reading…')); (byChain[c.chain] = byChain[c.chain] || []).push({ a: c.address, td: tdS }); }
      tr.appendChild(tdA); tr.appendChild(tdS);
      var tdN = el('td', 'dim', c.note || ''); tr.appendChild(tdN);
      body.appendChild(tr);
    });
    Object.keys(byChain).forEach(function (k) {
      var items = byChain[k]; if (!items.length) return;
      codeCheck(net(k), items.map(function (i) { return i.a; })).then(function (res) {
        res.forEach(function (r, i) {
          var td = items[i].td; td.replaceChildren();
          if (r.state === 'code') td.appendChild(el('span', 'ok', 'code present · ' + r.bytes.toLocaleString('en-US') + ' B'));
          else if (r.state === 'empty') td.appendChild(el('span', 'warn', 'no code at this address: not yet deployed here'));
          else td.appendChild(el('span', 'warn', 'unreachable (not a verdict)'));
          if (r.block) td.appendChild(el('span', 'dim small', ' · block ' + r.block.toLocaleString('en-US')));
        });
      });
    });
  }

  // ── the ENS namespace line ──────────────────────────────────────────────────────────────────────────────────────────
  function renderNamespace() {
    var out = document.getElementById('namespace'), ns = CFG.ens.namespace, s = net('sepolia');
    out.replaceChildren(el('p', 'dim', 'resolving ' + ns + ' on ' + s.name + '…'));
    readEns(s, ns, []).then(function (o) {
      var p = el('p');
      p.appendChild(el('strong', 'mono', ns)); p.appendChild(document.createTextNode(' on ' + s.name + ': '));
      if (o.addr.state === 'down') p.appendChild(el('span', 'warn', 'unreachable (not a verdict)'));
      else if (o.notRegistered) p.appendChild(el('span', 'warn', 'not registered yet (the Universal Resolver finds no resolver)'));
      else if (o.addr.state === 'error') p.appendChild(el('span', 'warn', o.addr.why));
      else { p.appendChild(el('span', 'ok', 'registered')); p.appendChild(document.createTextNode(' · resolver ')); p.appendChild(link(s.explorer + '/address/' + o.resolver, short(o.resolver))); }
      if (o.block) p.appendChild(el('span', 'dim', ' · read at block ' + o.block.toLocaleString('en-US')));
      out.replaceChildren(p);
    });
  }

  // ── one agent card ──────────────────────────────────────────────────────────────────────────────────────────────────
  function agentCard(a, heading) {
    var box = el('article', 'card'), h = el('h3', null, heading || (isTodo(a.ens) ? 'Agent (not yet registered)' : a.ens));
    box.appendChild(h);
    if (isTodo(a.ens) && isTodo(a.agentId) && isTodo(a.hederaAccount) && isTodo(a.ledgerTopic))
      box.appendChild(el('p', 'notice', 'Nothing to read yet: this agent has no ENS name, ERC-8004 id, Hedera account or ledger topic in config.json. Each section below says what is missing.'));

    var grid = el('div', 'cols'); box.appendChild(grid);
    var ens = section(grid, 'ENS (Sepolia)'), id = section(grid, 'Identity (Hedera testnet)'), hed = section(grid, 'Treasury (Hedera testnet)');
    var led = el('section', 'ledger'); led.appendChild(el('h4', null, 'Books: HCS ledger')); box.appendChild(led);

    // ENS
    if (isTodo(a.ens)) row(ens, 'name', todoNode(a.ens));
    else {
      var keys = CFG.ens.textKeys.slice(), reg = BYID.identityRegistry;
      var ensip25 = null;
      if (reg && isAddr(reg.address) && !isTodo(a.agentId) && /^\d+$/.test(String(a.agentId))) {
        ensip25 = 'agent-registration[' + erc7930(net('hedera').chainId, reg.address) + '][' + a.agentId + ']'; keys.push(ensip25);
      }
      row(ens, 'name', el('span', 'mono', a.ens));
      var wait = pending(ens, 'resolving…');
      readEns(net('sepolia'), a.ens, keys).then(function (o) {
        if (o.invalid) { wait('error', o.invalid, 'warn'); wait.done(); return; }
        if (!o.ascii) wait('note', 'non-ASCII name: ENSIP-15 normalisation is not applied here', 'warn');
        if (o.notRegistered) { wait('status', 'not registered (no resolver found)', 'warn'); }
        else {
          wait('addr', stateNode(o.addr, function (v) { return link(net('sepolia').explorer + '/address/' + v, short(v)); }));
          CFG.ens.textKeys.forEach(function (k) {
            wait(k, stateNode(o.text[k], function (v) {
              if (k === 'agent-context') { var pre = el('pre', 'context'); pre.textContent = v; return pre; }
              var u = safeUrl(v); return u ? link(u, v) : el('span', 'mono', v);
            }));
          });
          if (ensip25) wait('ENSIP-25', stateNode(o.text[ensip25], function (v) { return el('span', v === '1' ? 'ok' : 'warn', v === '1' ? 'verified: points at ERC-8004 agentId ' + a.agentId : 'record is "' + v + '", expected "1"'); }));
          if (o.resolver) wait('resolver', link(net('sepolia').explorer + '/address/' + o.resolver, short(o.resolver)));
        }
        if (o.block) wait('block', o.block.toLocaleString('en-US'), 'dim');
        wait.done();
      });
    }

    // Identity: ERC-8004 + iNFT_7857
    var regC = BYID.identityRegistry, inftC = BYID.inft, H = net('hedera');
    if (isTodo(a.agentId)) row(id, 'ERC-8004 agentId', todoNode(a.agentId));
    else if (!regC || !isAddr(regC.address)) row(id, 'ERC-8004', todoNode('IdentityRegistry address'));
    else {
      row(id, 'ERC-8004 agentId', link(H.explorer + '/contract/' + regC.address, '#' + a.agentId));
      var w1 = pending(id, 'reading the registry…');
      readRegistry(H, regC.address, a.agentId).then(function (r) {
        w1('owner', stateNode(r.owner, function (v) { return link(H.explorer + '/account/' + v, short(v)); }));
        w1('agentURI', stateNode(r.uri, function (v) { var u = safeUrl(v); return u ? link(u, short(v)) : el('span', 'mono', short(v)); }));
        w1('agent wallet', stateNode(r.wallet, function (v) { return link(H.explorer + '/account/' + v, short(v)); }));
        w1.done();
      });
    }
    if (isTodo(a.tokenId)) row(id, 'iNFT_7857 token', todoNode(a.tokenId));
    else if (!inftC || isTodo(inftC.address) || !isAddr(inftC.address)) row(id, 'iNFT_7857 #' + a.tokenId, todoNode(inftC ? inftC.address : 'iNFT_7857 address'));
    else {
      row(id, 'iNFT_7857', link(H.explorer + '/contract/' + inftC.address, '#' + a.tokenId));
      var w2 = pending(id, 'reading the token…');
      readInft(H, inftC.address, a.tokenId).then(function (r) {
        w2('token owner', stateNode(r.owner, function (v) { return link(H.explorer + '/account/' + v, short(v)); }));
        w2('bound agentId', stateNode(r.agentId, function (v) { return el('span', !isTodo(a.agentId) && v === String(a.agentId) ? 'ok' : 'warn', v + (!isTodo(a.agentId) && v === String(a.agentId) ? ' (matches)' : ' (does not match config)')); }));
        w2.done();
      });
    }

    // Treasury: Hedera account + ERC-6551 account balances (mirror node)
    [['agent account', a.hederaAccount], ['ERC-6551 account', a.tba]].forEach(function (pair) {
      var label = pair[0], v = pair[1];
      if (isTodo(v)) { row(hed, label, todoNode(v)); return; }
      if (!isHederaId(v) && !isAddr(v)) { row(hed, label, 'not a Hedera id or EVM address: ' + v, 'warn'); return; }
      var dd = el('span', 'dim', 'reading…'); row(hed, label, dd);
      readAccount(H, v).then(function (r) {
        var s = el('span');
        if (r.notFound) { s.appendChild(el('span', 'warn', 'no such account on ' + H.name + ' (not yet created or funded)')); s.appendChild(document.createTextNode(' · ' + v)); }
        else if (!r.ok) s.appendChild(el('span', 'warn', 'mirror node unreachable (not a verdict)'));
        else {
          s.appendChild(link(H.explorer + '/account/' + r.account, r.account));
          s.appendChild(document.createTextNode(' · '));
          s.appendChild(el('strong', null, hbar(r.tinybars)));
          if (r.deleted) s.appendChild(el('span', 'warn', ' · deleted'));
          if (r.at) s.appendChild(el('span', 'dim small', ' · mirror balance timestamp ' + when(r.at)));
        }
        dd.replaceWith(s);
      });
    });

    // Ledger
    if (isTodo(a.ledgerTopic)) led.appendChild(el('p', null, '')).appendChild(todoNode(a.ledgerTopic));
    else if (!isHederaId(a.ledgerTopic)) led.appendChild(el('p', 'warn', 'not a topic id: ' + a.ledgerTopic));
    else ledger(led, a.ledgerTopic);
    return box;
  }
  function section(grid, title) { var s = el('section'); s.appendChild(el('h4', null, title)); var dl = el('dl', 'facts'); s.appendChild(dl); grid.appendChild(s); return dl; }

  function ledger(box, topic) {
    var H = net('hedera'), max = (CFG.ledger && CFG.ledger.maxMessages) || 200;
    var p = el('p', 'dim'); p.appendChild(document.createTextNode('topic ')); p.appendChild(link(H.explorer + '/topic/' + topic, topic)); p.appendChild(document.createTextNode(' · reading…'));
    box.appendChild(p);
    readTopic(H, topic, max).then(function (r) {
      p.lastChild.textContent = '';
      if (r.notFound) { box.appendChild(el('p', 'warn', 'no such topic on ' + H.name)); return; }
      if (!r.ok) { box.appendChild(el('p', 'warn', 'mirror node unreachable (not a verdict)')); return; }
      var lines = r.messages.map(ledgerLine), good = lines.filter(function (l) { return !l.bad; }), bad = lines.length - good.length;
      var tot = ledgerTotals(lines), earned = tot.hbar.earned, spent = tot.hbar.spent;
      p.lastChild.textContent = ' · ' + lines.length + ' message' + (lines.length === 1 ? '' : 's') + (r.more ? ' (newest ' + max + ' shown)' : '') + (r.partial ? ' (a later page did not load)' : '');
      if (r.memo) p.appendChild(el('span', 'dim', ' · memo "' + r.memo + '"'));
      if (r.deleted) p.appendChild(el('span', 'warn', ' · topic deleted'));
      if (!r.submitKey) p.appendChild(el('span', 'warn', ' · no submit key: anyone can write to this topic'));
      if (!lines.length) { box.appendChild(el('p', 'dim', 'the topic exists and has no messages yet')); return; }

      if (!good.length) box.appendChild(el('p', 'dim', 'no ledger lines on this topic yet, so there are no totals'));
      else {
        var sum = el('dl', 'totals');
        row(sum, 'earned', hbar(earned), 'ok'); row(sum, 'spent', hbar(spent)); row(sum, 'net', hbar(earned - spent), earned >= spent ? 'ok' : 'warn');
        var u = tot.usdc;
        if (u.earned || u.spent) { row(sum, 'earned (Base USDC)', fixed(u.earned, 6, 'USDC'), 'ok'); row(sum, 'spent (Base USDC)', fixed(u.spent, 6, 'USDC')); row(sum, 'net (Base USDC)', fixed(u.earned - u.spent, 6, 'USDC'), u.earned >= u.spent ? 'ok' : 'warn'); }
        if (tot.funded) row(sum, 'funded by the owner', hbar(tot.funded) + ' drawn from the owner\'s allowance (not revenue)');
        if (tot.tests) row(sum, 'test payments', tot.tests + ' from the builder\'s own accounts (not revenue)');
        if (tot.decisions) row(sum, 'decisions', tot.decisions + (tot.decisions === 1 ? ' verdict' : ' verdicts') + ' logged with the reason (no money moved by the line itself)');
        if (tot.defi) row(sum, 'DeFi lines', tot.defi + ' (the agent\'s own hbarPAI changed into HBAR on a pool: not revenue, not cost)');
        if (tot.bridged) row(sum, 'bridge lines', tot.bridged + ' (own money moved between chains: not revenue, not cost)');
        if (tot.raw) row(sum, 'other assets', tot.raw + ' line' + (tot.raw === 1 ? '' : 's') + ' in an asset this page does not total', 'warn');
        box.appendChild(sum);
      }
      if (bad) box.appendChild(el('p', 'warn', (bad === 1 ? '1 message is not a ledger line' : bad + ' messages are not ledger lines') + '; shown as such, not counted.'));

      var wrap = el('div', 'tablewrap'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'ledger lines for topic ' + topic);
      var t = el('table', 'ledger-t'), cap = el('caption', null, 'Every line on HCS topic ' + topic + ', newest first. HBAR amounts in ℏ (1 ℏ = 100,000,000 tinybars); Base amounts in USDC (6 decimals); hbarPAI in 6 decimals.');
      t.appendChild(cap);
      var thead = el('thead'), hr = el('tr');
      ['#', 'consensus time', 'kind', 'amount', 'counterparty', 'payment tx', 'THOT commitment', 'HCS message'].forEach(function (c) { var th = el('th', null, c); th.scope = 'col'; hr.appendChild(th); });
      thead.appendChild(hr); t.appendChild(thead);
      var tb = el('tbody');
      lines.forEach(function (l) {
        var tr = el('tr', l.bad ? 'bad' : l.kind);
        tr.appendChild(el('td', 'mono', String(l.seq)));
        tr.appendChild(el('td', 'mono small', when(l.ts)));
        if (l.bad) {
          var td = el('td', 'warn', 'not a ledger line (' + l.bad + ')'); td.colSpan = 5;
          if (l.raw) { td.appendChild(document.createElement('br')); td.appendChild(el('span', 'mono small dim', l.raw.length > 140 ? l.raw.slice(0, 140) + '…' : l.raw)); }
          tr.appendChild(td);
        } else {
          var kc = el('td', l.kind === 'earn' ? 'ok' : null, l.kind + (l.action ? ' · ' + l.action : '') + (l.rail === 'base' ? ' · Base' : '') + (l.resource === 'hedera:fees' ? ' · fees' : '') + (l.kind === 'fund' ? ' · owner allowance' : ''));
          if (l.note) { kc.appendChild(document.createElement('br')); var nt = el('span', 'small dim', l.note.length > 140 ? l.note.slice(0, 140) + '…' : l.note); nt.title = l.note; kc.appendChild(nt); }
          tr.appendChild(kc);
          var moves = l.kind === 'decision' || l.kind === 'defi';
          tr.appendChild(el('td', 'mono num', (moves ? '' : l.kind === 'spend' ? '−' : l.kind === 'bridge' ? '⇄ ' : l.kind === 'fund' ? '⇢ ' : '+') + amountOf(l)));
          var cp = el('td', 'mono'), B = net('base');
          if (l.counterparty == null) cp.textContent = '—';
          else if (l.rail === 'base' && isAddr(l.counterparty) && B) cp.appendChild(link(addrUrl('base', l.counterparty), short(l.counterparty)));
          else if (isHederaId(l.counterparty) || isAddr(l.counterparty)) cp.appendChild(link(H.explorer + '/account/' + l.counterparty, short(l.counterparty)));
          else cp.textContent = short(l.counterparty);
          tr.appendChild(cp);
          var tx = el('td', 'mono small'), tp = txPath(l.tx);
          if (tp) {
            var idText = el('span', null, short(tp)); idText.title = l.tx; tx.appendChild(idText);
            consensusOf(H, tp).then(function (ts) { if (ts) idText.replaceWith(link(H.explorer + '/transaction/' + ts, short(tp))); else idText.title = l.tx + ' (the mirror node did not return this transaction, so there is no link)'; });
          }
          else if (l.rail === 'base' && /^0x[0-9a-fA-F]{64}$/.test(l.tx || '') && B) tx.appendChild(link(txUrl('base', l.tx), short(l.tx)));
          else if (l.rail !== 'base' && /^0x[0-9a-fA-F]{64}$/.test(l.tx || '')) tx.appendChild(link(txUrl('hedera', l.tx), short(l.tx)));
          else tx.textContent = l.tx ? short(l.tx) + ' (unrecognised id)' : '—';
          tr.appendChild(tx);
          var th = el('td', 'mono small', l.thot ? short(l.thot) : '—'); if (l.thot) th.title = l.thot; tr.appendChild(th);
        }
        // The message's consensus timestamp is also its submit transaction's, which is how HashScan finds it.
        var mt = el('td', 'mono small'); if (/^\d+\.\d+$/.test(String(l.ts || ''))) mt.appendChild(link(H.explorer + '/transaction/' + l.ts, 'submit tx')); else mt.textContent = '—';
        tr.appendChild(mt);
        tb.appendChild(tr);
      });
      t.appendChild(tb); wrap.appendChild(t); box.appendChild(wrap);
    });
  }

  // ── crossings: Drawbridge on each configured chain, read live ──────────────────────────────────────────────────────
  // The source chain is the record of a crossing (bridge/drawbridge/src/drawbridge.sol):
  //   GateOpened(id)        crossings(id).gate = OPEN, the PAI is burnt and in flight
  //   GateClosed(id)        CLOSED: minted on the destination, confirmed back, the record deleted
  //   Slammed(id)           CLOSED: the destination refused or cancelled it (Bounced there), refunded at the source
  //   ReclaimRequested(id)  someone called slam() on a late crossing; the destination's answer closes it either way
  // The destination's landed(id) says 1 = minted, 2 = cancelled.
  var EV = {}, CSEL = {};
  function crossingAbi() {
    ['GateOpened(bytes32,address,uint32,address,uint256)', 'GateClosed(bytes32,uint256)', 'Slammed(bytes32,address,uint256)', 'ReclaimRequested(bytes32)']
      .forEach(function (sig) { EV[sig.split('(')[0]] = '0x' + hex(keccak256(enc.encode(sig))); });
    ['crossings(bytes32)', 'landed(bytes32)', 'RECLAIM_DELAY()'].forEach(function (sig) { CSEL[sig.split('(')[0]] = hex(keccak256(enc.encode(sig))).slice(0, 8); });
  }
  function num(h) { return h && h !== '0x' ? BigInt('0x' + strip(h)) : 0n; }
  function decodeCrossingLogs(logs) {               // eth_getLogs results -> crossings, newest first
    var by = {}, order = [];
    function get(id) { id = id.toLowerCase(); if (!by[id]) { by[id] = { id: id }; order.push(id); } return by[id]; }
    logs.slice().sort(function (a, b) { return Number(num(a.blockNumber) - num(b.blockNumber)) || Number(num(a.logIndex) - num(b.logIndex)); })
      .forEach(function (l) {
        var t = (l.topics || []).map(function (x) { return String(x).toLowerCase(); }), d = strip(l.data), c;
        if (t.length < 2) return;
        if (t[0] === EV.GateOpened) {
          c = get(t[1]); c.from = addrOf(word(d, 0)); c.dstEid = Number(num(word(d, 1))); c.to = addrOf(word(d, 2)); c.amt = num(word(d, 3));
          c.openBlock = Number(num(l.blockNumber)); c.openTx = l.transactionHash;
        } else if (t[0] === EV.GateClosed) { c = get(t[1]); c.end = 'landed'; c.endTx = l.transactionHash; }
        else if (t[0] === EV.Slammed) { c = get(t[1]); c.end = 'refunded'; c.endTx = l.transactionHash; }
        else if (t[0] === EV.ReclaimRequested) { c = get(t[1]); c.reclaimTx = l.transactionHash; }
      });
    return order.map(function (id) { return by[id]; }).reverse();
  }
  // OPEN or CLOSED, from the events and the source's crossings(id) record. oc: {gate, openedAt} | {down:true}
  function crossingState(c, oc, nowSec, delaySec) {
    if (c.end === 'landed') return { state: 'CLOSED', cls: 'ok', detail: 'minted on the destination and confirmed back' };
    if (c.end === 'refunded') return { state: 'CLOSED', cls: 'warn', detail: 'bounced: refunded to the sender on the source' };
    if (!oc || oc.down) return { state: '?', cls: 'dim', detail: 'the crossings(id) view did not answer (not a verdict)' };
    if (oc.gate === 1) {
      var due = oc.openedAt + delaySec, late = nowSec > due;
      return { state: 'OPEN', cls: late ? 'warn' : null, due: due,
               detail: c.reclaimTx ? 'reclaim requested: waiting for the destination to confirm or cancel' : late ? 'late: anyone may call slam() to settle it' : 'in flight' };
    }
    if (oc.gate === 2) return { state: 'CLOSED', cls: 'ok', detail: 'confirmed' };
    return { state: 'CLOSED', cls: 'dim', detail: 'no open record on chain; its closing event is before the scanned blocks' };
  }
  function readCrossings(n, b) {
    var chunk = Number(b.logChunk) || 20000, maxChunks = Number(b.maxChunks) || 10;
    return rpc(n.rpc, [['eth_blockNumber', []], ethCall(b.address, CSEL.RECLAIM_DELAY)]).then(function (r) {
      if (!r[0].ok) return { down: true, why: r[0].why || errText(r[0]) };
      var head = Number(num(r[0].ok)), floor = Math.max(0, head - chunk * maxChunks + 1);
      var from = isTodo(b.fromBlock) ? floor : Math.max(Number(b.fromBlock), floor);
      var delay = r[1].ok && r[1].ok !== '0x' ? Number(num(r[1].ok)) : 30 * 86400;
      var ranges = []; for (var s = from; s <= head; s += chunk) ranges.push([s, Math.min(head, s + chunk - 1)]);
      var topics = [[EV.GateOpened, EV.GateClosed, EV.Slammed, EV.ReclaimRequested]];
      // one request per range, never batched (Hashio refuses eth_getLogs in a batch)
      return Promise.all(ranges.map(function (g) {
        return rpc(n.rpc, [['eth_getLogs', [{ address: b.address, fromBlock: '0x' + g[0].toString(16), toBlock: '0x' + g[1].toString(16), topics: topics }]]]).then(function (x) { return x[0]; });
      }))
        .then(function (lr) {
          var logs = [], missed = 0;
          lr.forEach(function (x) { if (Array.isArray(x.ok)) logs = logs.concat(x.ok); else missed++; });
          var list = decodeCrossingLogs(logs), need = list.filter(function (c) { return !c.end; });
          var q = need.length ? rpc(n.rpc, need.map(function (c) { return ethCall(b.address, CSEL.crossings + strip(c.id)); })) : Promise.resolve([]);
          return q.then(function (cr) {
            need.forEach(function (c, i) {
              var x = cr[i]; c.onchain = x && x.ok && strip(x.ok).length >= 384 ? { gate: Number(num(word(x.ok, 5))), openedAt: Number(num(word(x.ok, 4))) } : { down: true };
            });
            return { ok: true, head: head, from: from, delay: delay, missed: missed, crossings: list };
          });
        });
    });
  }
  function readLanded(n, address, ids) {           // destination: 1 minted, 2 cancelled, 0 not (yet)
    if (!ids.length) return Promise.resolve([]);
    return rpc(n.rpc, ids.map(function (id) { return ethCall(address, CSEL.landed + strip(id)); })).then(function (r) {
      return r.map(function (x) { return x.ok ? Number(num(x.ok)) : null; });
    });
  }
  function renderCrossings() {
    var box = document.getElementById('crossings'); if (!box) return; box.replaceChildren();
    var bridges = CFG.bridges || [], byEid = {};
    if (!bridges.length) { box.appendChild(el('p', 'dim', 'No bridges in config.json yet.')); return; }
    bridges.forEach(function (b) { byEid[b.eid] = b; });
    bridges.forEach(function (b) {
      var n = net(b.chain), card = el('article', 'card crossings-card'), h = el('h3', null, b.name + ' · ' + (n ? n.name : b.chain) + ' (eid ' + b.eid + ')');
      card.appendChild(h); box.appendChild(card);
      var meta = el('p', 'dim'); card.appendChild(meta);
      if (!n) { meta.appendChild(el('span', 'warn', 'no network "' + b.chain + '" in config.json: not read')); return; }
      if (isTodo(b.address) || !isAddr(b.address)) { meta.appendChild(todoNode(b.address)); return; }
      meta.appendChild(link(addrUrl(b.chain, b.address), short(b.address))); meta.appendChild(document.createTextNode(' · checking code…'));
      codeCheck(n, [b.address]).then(function (cc) {
        var st = cc[0];
        if (st.state === 'down') { meta.lastChild.textContent = ' · node unreachable (not a verdict)'; return; }
        if (st.state !== 'code') { meta.lastChild.textContent = ''; meta.appendChild(el('span', 'todo', ' · not deployed yet: no code at this address' + (b.note ? ' (' + b.note + ')' : ''))); return; }
        meta.lastChild.textContent = ' · reading crossings…';
        readCrossings(n, b).then(function (r) {
          if (!r.ok) { meta.lastChild.textContent = ' · ' + (r.why || 'unreachable'); return; }
          var open = r.crossings.map(function (c) { c.st = crossingState(c, c.onchain, Date.now() / 1000, r.delay); return c; });
          var nOpen = open.filter(function (c) { return c.st.state === 'OPEN'; }).length;
          meta.lastChild.textContent = ' · blocks ' + r.from.toLocaleString('en-US') + '–' + r.head.toLocaleString('en-US') + ' scanned · ' + open.length + ' crossing' + (open.length === 1 ? '' : 's') + ' · ' + nOpen + ' open' + (r.missed ? ' · ' + r.missed + ' block range' + (r.missed === 1 ? '' : 's') + ' did not load' : '');
          if (!open.length) { card.appendChild(el('p', 'dim', 'no crossings from this chain in the scanned blocks')); return; }
          var wrap = el('div', 'tablewrap'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'crossings from ' + n.name);
          var t = el('table', 'crossings-t'); t.appendChild(el('caption', null, 'Crossings opened on ' + n.name + ', newest first. OPEN means the PAI is in flight; CLOSED means it landed or was refunded.'));
          var hr = el('tr'); ['crossing', 'state', 'amount', 'to', 'destination', 'opened', 'closed'].forEach(function (c) { var th = el('th', null, c); th.scope = 'col'; hr.appendChild(th); });
          var thead = el('thead'); thead.appendChild(hr); t.appendChild(thead);
          var tb = el('tbody'), destCells = {};
          open.forEach(function (c) {
            var tr = el('tr', c.st.state === 'OPEN' ? 'open' : 'closed');
            var idc = el('td', 'mono small', short(c.id)); idc.title = c.id; tr.appendChild(idc);
            var sc = el('td', c.st.cls); sc.appendChild(el('strong', null, c.st.state)); sc.appendChild(el('span', 'small', ' · ' + c.st.detail));
            if (c.st.due) sc.title = 'slam() allowed after ' + when(c.st.due);
            tr.appendChild(sc);
            tr.appendChild(el('td', 'mono num', c.amt != null ? fixed(c.amt, 18, 'PAI') : '—'));
            tr.appendChild(el('td', 'mono small', c.to ? short(c.to) : '—'));
            var dc = el('td', 'small', c.dstEid != null ? 'eid ' + c.dstEid : '—'); tr.appendChild(dc);
            if (c.dstEid != null) (destCells[c.dstEid] = destCells[c.dstEid] || []).push({ c: c, td: dc });
            var oc = el('td', 'mono small'); if (c.openTx) oc.appendChild(link(txUrl(b.chain, c.openTx), short(c.openTx))); else oc.textContent = 'before the scanned blocks'; tr.appendChild(oc);
            var ec = el('td', 'mono small'); if (c.endTx) ec.appendChild(link(txUrl(b.chain, c.endTx), short(c.endTx))); else ec.textContent = '—'; tr.appendChild(ec);
            tb.appendChild(tr);
          });
          t.appendChild(tb); wrap.appendChild(t); card.appendChild(wrap);
          Object.keys(destCells).forEach(function (eid) {             // the other side: did it land?
            var d = byEid[eid], cells = destCells[eid]; if (!d || !net(d.chain) || !isAddr(d.address)) return;
            readLanded(net(d.chain), d.address, cells.map(function (x) { return x.c.id; })).then(function (res) {
              cells.forEach(function (x, i) {
                var v = res[i], label = v === 1 ? 'minted' : v === 2 ? 'cancelled' : v === 0 ? 'not landed' : 'no answer';
                x.td.replaceChildren(document.createTextNode(net(d.chain).name + ' · '), el('span', v === 1 ? 'ok' : v === 2 ? 'warn' : 'dim', label));
              });
            });
          });
        });
      });
    });
  }

  // ── lookup form: read any name / account / topic now ────────────────────────────────────────────────────────────────
  function lookup(ev) {
    if (ev) ev.preventDefault();
    var f = document.getElementById('lookup'), out = document.getElementById('lookup-out');
    var a = { ens: f.ens.value.trim() || 'TODO: no name entered', agentId: f.agentId.value.trim() || 'TODO: no agentId entered', tokenId: 'TODO: not part of a lookup',
              hederaAccount: f.account.value.trim() || 'TODO: no account entered', ledgerTopic: f.topic.value.trim() || 'TODO: no topic entered', tba: 'TODO: not part of a lookup' };
    var q = new URLSearchParams();
    ['ens', 'agentId', 'account', 'topic'].forEach(function (k) { if (f[k].value.trim()) q.set(k, f[k].value.trim()); });
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + '#lookup-h');
    out.replaceChildren(agentCard(a, 'Lookup'));
  }

  // ── boot ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  function start(cfg) {
    CFG = cfg; BYID = {}; (cfg.contracts || []).forEach(function (c) { BYID[c.id] = c; });
    cfg.agents = cfg.agents || []; cfg.contracts = cfg.contracts || [];
    var todo = cfg.contracts.filter(function (c) { return isTodo(c.address); }).length;
    document.getElementById('cfg-state').replaceChildren(el('span', 'dim', 'config.json loaded · ' + cfg.agents.length + ' agent' + (cfg.agents.length === 1 ? '' : 's') + ' · ' + cfg.contracts.length + ' contracts' + (todo ? ' · ' + todo + ' not yet deployed' : '')));
    renderContracts();
    renderNamespace();
    renderCrossings();
    var list = document.getElementById('agents'); list.replaceChildren();
    if (!cfg.agents.length) list.appendChild(el('p', 'dim', 'No agents in config.json yet.'));
    cfg.agents.forEach(function (a) { list.appendChild(agentCard(a)); });
    var f = document.getElementById('lookup'); f.addEventListener('submit', lookup);
    var qs = new URLSearchParams(location.search), any = false;
    ['ens', 'agentId', 'account', 'topic'].forEach(function (k) { if (qs.get(k)) { f[k].value = qs.get(k); any = true; } });
    if (any) lookup();
  }
  function boot() {
    var cfgState = document.getElementById('cfg-state'); if (!cfgState) return;
    fetch('config.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(start)
      .catch(function (e) {
        // file:// pages cannot fetch() neighbours in most browsers: let the visitor hand config.json over instead.
        cfgState.replaceChildren();
        var p = el('p', 'warn', 'config.json did not load (' + (e && e.message || e) + ').' + (location.protocol === 'file:' ? ' Opened from file://, the browser will not let the page read it. Serve the folder (python3 -m http.server) or choose the file here:' : ''));
        cfgState.appendChild(p);
        if (location.protocol === 'file:') {
          var lab = el('label', null, 'config.json '), inp = el('input'); inp.type = 'file'; inp.accept = 'application/json,.json'; lab.appendChild(inp); cfgState.appendChild(lab);
          inp.addEventListener('change', function () {
            var file = inp.files && inp.files[0]; if (!file) return;
            file.text().then(function (t) { start(JSON.parse(t)); }).catch(function (err) { p.textContent = 'that file is not valid JSON: ' + err.message; });
          });
        }
      });
  }

  // getAgentId(uint256) selector, computed rather than typed
  SEL.getAgentId = hex(keccak256(enc.encode('getAgentId(uint256)'))).slice(0, 8);
  crossingAbi();

  global.Markets = { keccak256: keccak256, hex: hex, namehash: namehash, dnsEncode: dnsEncode, erc7930: erc7930, readEns: readEns,
                     readAccount: readAccount, readTopic: readTopic, ledgerLine: ledgerLine, codeCheck: codeCheck, readRegistry: readRegistry,
                     txPath: txPath, hbar: hbar, abiStringArg: abiStringArg, SEL: SEL,
                     fixed: fixed, ledgerTotals: ledgerTotals, amountOf: amountOf, consensusOf: consensusOf, isBuilder: isBuilder, setConfigForTest: function (c) { CFG = c; }, EV: EV, CSEL: CSEL, decodeCrossingLogs: decodeCrossingLogs, crossingState: crossingState,
                     readCrossings: readCrossings, readLanded: readLanded, start: start };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot(); }
})(typeof window !== 'undefined' ? window : globalThis);
