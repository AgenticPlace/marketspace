/* registry.js: the Registry page (www/registry.html). New work, 2026-12-03. Zero dependencies.
 *
 * Reads live from Hedera testnet (Hashio JSON-RPC, CORS open) and the mirror node:
 *   ERC-8004 IdentityRegistry   ownerOf(agentId) · tokenURI(agentId) · getAgentWallet(agentId)
 *   iNFT_7857                   ownerOf · getAgentId · getPayload (IntelligencePayload) · thotRootOf · locked · totalMinted
 *   ERC6551Registry             account(impl, salt 0, 296, iNFT, tokenId) → the token-bound account; then owner() · token()
 *   THOT_v1                     name() · ownerOf(1) · memories(1); and the THOT sha256 commitments on the agent's HCS ledger
 * Addresses: hedera/deployments/296.json and testnet/proof.json (all verified live in docs/status/TESTNET_PROOF.md).
 */
(function () {
  'use strict';
  var C = {
    rpc: 'https://testnet.hashio.io/api',
    mirror: 'https://testnet.mirrornode.hedera.com/api/v1',
    hashscan: 'https://hashscan.io/testnet',
    identity: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
    inft: '0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953',
    thot: '0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6',
    erc6551: '0xB326b72FCC6C241A80DB92B67DBe361E4858b788',
    tbaImpl: '0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678',
    ledgerTopic: '0.0.11711903',
    known: { '0x80040c8c06b886654bcc48fff648514b7a2dc9f0': 'agent-8004', '0x10f7ee226b16bea7f365dc1edef159fc1957d169': 'bankon.eth', '0x023e0cab9a34afec3e43569dbd31fc6d18231459': 'agent-8004 TBA' },
    sel: { ownerOf: '0x6352211e', tokenURI: '0xc87b56dd', getAgentWallet: '0x00339509', getAgentId: '0xebe45973', getPayload: '0x1d2db6c8', thotRootOf: '0x4216c160',
      locked: '0xb45a3c0e', totalMinted: '0xa2309ff8', memories: '0x4971ff00', account: '0x246a0021', owner: '0x8da5cb5b', token: '0xfc0c546a', name: '0x06fdde03' },
  };
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs) {
    var n = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'class') n.className = attrs[k]; else n.setAttribute(k, attrs[k]); });
    [].concat.apply([], kids).forEach(function (c) { if (c !== null && c !== undefined) n.append(c instanceof Node ? c : String(c)); });
    return n;
  }
  // ---- JSON-RPC + ABI, by hand
  var pad = function (h) { return String(h).replace(/^0x/, '').toLowerCase().padStart(64, '0'); };
  var u = function (n) { return BigInt(n).toString(16).padStart(64, '0'); };
  function rpc(method, params) {
    return fetch(C.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(j.error.message || 'reverted'); return j.result; });
  }
  var call = function (to, data) { return rpc('eth_call', [{ to: to, data: data }, 'latest']); };
  var word = function (hex, i) { return hex.replace(/^0x/, '').slice(64 * i, 64 * i + 64); };
  var addrAt = function (hex, i) { return '0x' + word(hex, i).slice(24); };
  var uintAt = function (hex, i) { return BigInt('0x' + (word(hex, i) || '0')); };
  function strAt(hex, byteOff) { // ABI string at a byte offset: length word, then bytes
    var h = hex.replace(/^0x/, ''), len = parseInt(h.slice(byteOff * 2, byteOff * 2 + 64), 16);
    var bytes = h.slice(byteOff * 2 + 64, byteOff * 2 + 64 + len * 2), out = new Uint8Array(len);
    for (var i = 0; i < len; i++) out[i] = parseInt(bytes.slice(2 * i, 2 * i + 2), 16);
    return new TextDecoder().decode(out);
  }
  var abiString = function (hex) { return strAt(hex, Number(uintAt(hex, 0))); };
  var ZERO = '0x' + '0'.repeat(64);

  // ---- rendering
  function addr(a) {
    if (!a || /^0x0{40}$/.test(a)) return el('span', { class: 'state-none' }, 'none');
    var lab = C.known[a.toLowerCase()];
    return el('span', {}, el('a', { href: C.hashscan + '/account/' + a, target: '_blank', rel: 'noopener', class: 'mono', title: a }, a.slice(0, 6) + '…' + a.slice(-4)), lab ? el('span', { class: 'muted' }, ' ' + lab) : null);
  }
  function link(href, text) { return el('a', { href: href, target: '_blank', rel: 'noopener', class: 'mono' }, text); }
  function fill(id, rows) {
    var dl = $(id); dl.replaceChildren();
    rows.forEach(function (r) { dl.append(el('dt', {}, r[0]), el('dd', {}, r[1] === undefined || r[1] === null ? el('span', { class: 'state-none' }, '—') : r[1])); });
  }
  function fail(id, e) { fill(id, [['Error', el('span', { class: 'state-err' }, (e && e.message) || String(e))]]); }
  var try_ = function (p) { return p.then(function (v) { return { ok: v }; }, function (e) { return { err: e }; }); };

  // ---- ERC-8004
  function loadIdentity(id) {
    var arg = u(id);
    return Promise.all([try_(call(C.identity, C.sel.ownerOf + arg)), try_(call(C.identity, C.sel.tokenURI + arg)), try_(call(C.identity, C.sel.getAgentWallet + arg))]).then(function (r) {
      if (r[0].err) return fill('id8004', [['agentId', '#' + id], ['Status', el('span', { class: 'state-none' }, 'not registered (' + r[0].err.message + ')')]]);
      var uri = r[1].ok ? abiString(r[1].ok) : null;
      fill('id8004', [
        ['agentId', el('span', {}, '#' + id, ' ', link(C.hashscan + '/contract/' + C.identity, 'IdentityRegistry'))],
        ['Owner', addr(addrAt(r[0].ok, 0))],
        ['Agent wallet', r[2].ok ? addr(addrAt(r[2].ok, 0)) : null],
        ['Registration', uri ? (/^https?:\/\//.test(uri) ? link(uri, uri.length > 60 ? uri.slice(0, 57) + '…' : uri) : el('span', { class: 'mono' }, uri.slice(0, 60) + (uri.length > 60 ? '…' : ''))) : null],
      ]);
    }).catch(function (e) { fail('id8004', e); });
  }
  // ---- iNFT + TBA
  function loadInft(t) {
    var arg = u(t);
    return Promise.all([try_(call(C.inft, C.sel.ownerOf + arg)), try_(call(C.inft, C.sel.getAgentId + arg)), try_(call(C.inft, C.sel.getPayload + arg)),
      try_(call(C.inft, C.sel.thotRootOf + arg)), try_(call(C.inft, C.sel.locked + arg)), try_(call(C.inft, C.sel.totalMinted))]).then(function (r) {
      var total = r[5].ok ? uintAt(r[5].ok, 0).toString() : '?';
      if (r[0].err) { fill('inft', [['Token', '#' + t + ' of ' + total], ['Status', el('span', { class: 'state-none' }, 'not minted')]]); fill('tba', [['Account', el('span', { class: 'state-none' }, 'no token')]]); return; }
      var rows = [['Token', el('span', {}, '#' + t + ' of ' + total + ' ', link(C.hashscan + '/contract/' + C.inft, 'iNFT_7857'))], ['Owner', addr(addrAt(r[0].ok, 0))],
        ['Bound agentId', r[1].ok ? '#' + abiString(r[1].ok) : null]];
      if (r[2].ok) { // getPayload: offset to the tuple, then contentRoot, storageURI offset, metadataRoot, dimensions, parallelUnits, mintedAt, sealedKeyHash, verified
        var p = r[2].ok, base = Number(uintAt(p, 0)) / 32, at = function (i) { return word(p, base + i); };
        var uri = strAt(p, (base + Number(BigInt('0x' + at(1))) / 32) * 32);
        var minted = Number(BigInt('0x' + at(5)));
        var sealed = '0x' + at(6);
        rows.push(['Content root', el('span', { class: 'mono', title: '0x' + at(0) }, '0x' + at(0).slice(0, 10) + '…' + at(0).slice(-6))],
          ['Storage', uri || null], ['Dimensions', BigInt('0x' + at(3)).toString()], ['Minted', minted ? new Date(minted * 1000).toUTCString() : null],
          ['Sealed', sealed === ZERO ? 'open (no sealed key)' : 'sealed key hash ' + sealed.slice(0, 10) + '…'], ['Verified', /1$/.test(at(7)) ? 'yes' : 'no']);
      }
      var root = r[3].ok || ZERO;
      rows.push(['THOT root', root === ZERO ? el('span', { class: 'state-none' }, 'none attached yet') : el('span', { class: 'mono' }, root.slice(0, 18) + '…')]);
      rows.push(['Locked', r[4].ok ? (uintAt(r[4].ok, 0) ? 'yes (soulbound)' : 'no') : null]);
      fill('inft', rows);
      return loadTba(t);
    }).catch(function (e) { fail('inft', e); });
  }
  function loadTba(t) {
    var data = C.sel.account + pad(C.tbaImpl) + ZERO.slice(2) + u(296) + pad(C.inft) + u(t);
    return call(C.erc6551, data).then(function (res) {
      var a = addrAt(res, 0);
      return Promise.all([rpc('eth_getCode', [a, 'latest']), try_(call(a, C.sel.owner)), try_(call(a, C.sel.token)), rpc('eth_getBalance', [a, 'latest'])]).then(function (r) {
        var deployed = r[0] && r[0] !== '0x';
        fill('tba', [['Account', addr(a)], ['Deployed', deployed ? 'yes' : el('span', { class: 'state-none' }, 'not yet (address is counterfactual)')],
          ['Controlled by', r[1].ok ? addr(addrAt(r[1].ok, 0)) : null], ['Bound to', r[2].ok ? 'chain ' + uintAt(r[2].ok, 0) + ' · iNFT #' + uintAt(r[2].ok, 2) : null],
          ['Balance', (Number(BigInt(r[3])) / 1e18).toFixed(4) + ' HBAR']]);
      });
    }).catch(function (e) { fail('tba', e); });
  }
  // the mirror node pages at 100 messages; follow links.next (a path on the same host) up to `pages` pages, newest first
  // (docs.hedera.com mirror REST: limit max 100, pagination through links.next; drafts/hederaapi.md)
  function topicMessages(base, topic, pages) {
    var origin = base.replace(/\/api\/v1\/?$/, ''), out = [];
    function step(url, n) {
      return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
        out = out.concat(j.messages || []);
        var next = j.links && j.links.next;
        return next && n > 1 ? step(origin + next, n - 1) : { messages: out };
      });
    }
    return step(base + '/topics/' + topic + '/messages?order=desc&limit=100', pages || 10).catch(function () { return { messages: out }; });
  }
  // ---- THOT
  function loadThot() {
    return Promise.all([try_(call(C.thot, C.sel.name)), try_(call(C.thot, C.sel.ownerOf + u(1))),
      topicMessages(C.mirror, C.ledgerTopic, 10)]).then(function (r) {
      var lines = (r[2].messages || []).map(function (m) { try { return JSON.parse(atob(m.message)); } catch (e) { return null; } }).filter(function (j) { return j && j.thot; });
      fill('thot', [
        ['Contract', el('span', {}, r[0].ok ? abiString(r[0].ok) + ' ' : '', link(C.hashscan + '/contract/' + C.thot, 'THOT_v1'))],
        ['On-chain memories', r[1].ok ? 'memory #1 held by ' + addrAt(r[1].ok, 0) : el('span', { class: 'state-none' }, 'none committed yet')],
        ['Ledger commitments', lines.length ? el('div', {}, lines.slice(0, 5).map(function (j) { return el('div', { class: 'mono' }, j.thot.slice(0, 14) + '… ' + (j.resource || '')); })) : el('span', { class: 'state-none' }, 'none yet: each paid research note writes its sha256 here')],
        ['Ledger', link(C.hashscan + '/topic/' + C.ledgerTopic, 'HCS ' + C.ledgerTopic)],
      ]);
    }).catch(function (e) { fail('thot', e); });
  }
  // ---- the signed-in wallet
  document.addEventListener('aplogin', function (e) {
    var d = e.detail, box = $('mine');
    if (!d) { box.className = 'muted'; box.textContent = 'Sign in (top right) to see which of these your wallet holds.'; return; }
    var mine = (d.recognized || []).filter(function (h) { return h.chain === 296 || /governed|bankon/.test(h.id); });
    box.className = '';
    box.replaceChildren(el('div', {}, 'Signed in as ', addr(d.address), d.rung ? el('span', { class: 'pill agent', style: 'margin-left:.4rem' }, d.rung.label + ' · ' + d.rung.rank) : null),
      mine.length ? el('ul', {}, mine.map(function (h) { return el('li', {}, h.label, el('span', { class: 'muted' }, ' · ' + h.detail)); }))
        : el('p', { class: 'muted' }, 'This wallet holds no AgenticPlace iNFT or ERC-8004 identity on Hedera testnet. Register one on the Register page.'));
  });
  $('agentBtn').addEventListener('click', function () { var v = $('agentId').value; if (v > 0) loadIdentity(v); });
  $('tokenBtn').addEventListener('click', function () { var v = $('tokenId').value; if (v > 0) loadInft(v); });
  loadIdentity(222); loadInft(1); loadThot();
})();
