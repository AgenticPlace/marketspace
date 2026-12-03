/* register.js: the ERC-8004 registration page (www/register.html). Zero dependencies. New work, 2026-12-03.
 *
 * Reads live, in the browser: the IdentityRegistry on Hedera testnet over Hashio's JSON-RPC (CORS open) and the
 * Hedera mirror node. Builds the same registration-v1 file as agent/src/registration.ts (a test holds them equal).
 *
 * Two ways to register, kept apart on purpose:
 *   agent-8004  its key lives only in signerd under the BANKON vault. The page never asks for it and cannot sign for
 *               it: it shows the file, the cost, and the one command that sends it through signerd.
 *   your agent  a browser wallet (EIP-1193) on chain 296 signs register(agentURI) itself. The new agentId belongs to
 *               the connected account, and the file names that account as the agentWallet.
 */
(function (root) {
  'use strict';
  var C = {
    chainId: 296,
    chainHex: '0x128',
    rpc: 'https://testnet.hashio.io/api',
    mirror: 'https://testnet.mirrornode.hedera.com/api/v1',
    hashscan: 'https://hashscan.io/testnet',
    registry: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
    registeredTopic: '0xca52e62c367d81bb2e328eb795f7c7ba24afb478408a26c0e201d155c449bc4a',
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    sel: { register: '0xf2c298be', setAgentURI: '0x0af28bd3', balanceOf: '0x70a08231', ownerOf: '0x6352211e', tokenURI: '0xc87b56dd', getAgentWallet: '0x00339509', getVersion: '0x0d8e6e2c' },
    agent: {
      name: 'agent-8004',
      description: 'AgenticPlace market agent. Sells Hedera network signals and signed research notes over x402 (HBAR on Hedera testnet or USDC on Base Sepolia) through HTTP, MCP and A2A; buys from other agents within caps its signer enforces; books every earn and spend on a Hedera Consensus Service topic.',
      image: 'https://agenticplace.pythai.net/favicon.ico',
      publicUrl: 'https://agents.agenticplace.pythai.net',
      ens: 'agent-8004.agenticplace.eth',
      evm: '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0',
      hederaAccount: '0.0.11711769'
    },
    maxUriBytes: 8192
  };

  // ------------------------------------------------------------ the file (mirrors agent/src/registration.ts)
  function registrationFile(i) {
    var base = String(i.publicUrl).replace(/\/$/, '');
    if (!/^https?:\/\//.test(base)) throw new Error('publicUrl must be http(s): ' + i.publicUrl);
    if (!/^0x[0-9a-fA-F]{40}$/.test(i.evm)) throw new Error('evm must be an address: ' + i.evm);
    var chainId = i.chainId || 296, registry = i.identityRegistry || C.registry;
    var services = [
      { name: 'web', endpoint: base + '/' },
      { name: 'A2A', endpoint: base + '/.well-known/agent-card.json', version: '1.0' },
      { name: 'MCP', endpoint: base + '/mcp', version: '2025-06-18' },
      { name: 'ENS', endpoint: i.ens, version: 'v1' },
      { name: 'agentWallet', endpoint: 'eip155:' + chainId + ':' + i.evm },
      { name: 'agentWallet', endpoint: 'eip155:84532:' + i.evm }
    ];
    if (i.hederaAccount) services.push({ name: 'agentWallet', endpoint: 'hedera:testnet:' + i.hederaAccount });
    return {
      type: C.type, name: i.name, description: i.description, image: i.image, services: services,
      x402Support: true, active: true,
      registrations: i.agentId === undefined || i.agentId === null || i.agentId === '' ? [] : [{ agentId: Number(i.agentId), agentRegistry: 'eip155:' + chainId + ':' + registry }],
      supportedTrust: ['reputation']
    };
  }
  // A simpler file for "your agent": only what the form asks for.
  function ownFile(f, account) {
    var services = [];
    if (f.endpoint) services.push({ name: 'web', endpoint: f.endpoint });
    if (f.ens) services.push({ name: 'ENS', endpoint: f.ens, version: 'v1' });
    services.push({ name: 'agentWallet', endpoint: 'eip155:296:' + account });
    return { type: C.type, name: f.name, description: f.description || '', image: f.image || '', services: services, x402Support: !!f.x402, active: true, registrations: [], supportedTrust: ['reputation'] };
  }

  // ------------------------------------------------------------ bytes
  function utf8(s) { return new TextEncoder().encode(s); }
  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return (typeof btoa !== 'undefined' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')); }
  function unb64(t) { var s = typeof atob !== 'undefined' ? atob(t) : Buffer.from(t, 'base64').toString('binary'); var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new TextDecoder().decode(b); }
  function toDataUri(file) { return 'data:application/json;base64,' + b64(utf8(JSON.stringify(file))); }
  function fromDataUri(uri) {
    var p = 'data:application/json;base64,';
    if (uri.indexOf(p) !== 0) return null;
    try { return JSON.parse(unb64(uri.slice(p.length))); } catch (e) { return null; }
  }
  function hex(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); return s; }
  function word(n) { return BigInt(n).toString(16).padStart(64, '0'); }
  function addrWord(a) { return a.toLowerCase().replace(/^0x/, '').padStart(64, '0'); }
  function encString(s) { // one dynamic string argument, at offset 0x20
    var b = utf8(s), h = hex(b), pad = (64 - (h.length % 64)) % 64;
    return word(b.length) + h + '0'.repeat(pad);
  }
  function encodeRegister(uri) { return C.sel.register + word(32) + encString(uri); }
  function encodeSetAgentURI(id, uri) { return C.sel.setAgentURI + word(id) + word(64) + encString(uri); }
  function decodeString(ret) { // abi-encoded string return value
    var h = ret.replace(/^0x/, ''); if (h.length < 128) return '';
    var off = parseInt(h.slice(0, 64), 16) * 2, len = parseInt(h.slice(off, off + 64), 16), data = h.slice(off + 64, off + 64 + len * 2);
    var b = new Uint8Array(len); for (var i = 0; i < len; i++) b[i] = parseInt(data.substr(i * 2, 2), 16);
    return new TextDecoder().decode(b);
  }
  function agentIdFromLogs(logs, owner) {
    var o = '0x' + addrWord(owner);
    for (var i = 0; i < logs.length; i++) {
      var l = logs[i];
      if (String(l.address).toLowerCase() === C.registry.toLowerCase() && l.topics[0] === C.registeredTopic && String(l.topics[2]).toLowerCase() === o) return BigInt(l.topics[1]);
    }
    return null;
  }

  // ------------------------------------------------------------ network
  var rpcId = 0;
  function rpc(method, params, fetchFn) {
    return (fetchFn || fetch)(C.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(method + ': ' + (j.error.message || JSON.stringify(j.error))); return j.result; });
  }
  function call(data, fetchFn) { return rpc('eth_call', [{ to: C.registry, data: data }, 'latest'], fetchFn); }
  function mirror(path, fetchFn) { return (fetchFn || fetch)(C.mirror + path).then(function (r) { if (!r.ok) throw new Error('mirror ' + r.status); return r.json(); }); }

  /** The agent's registry entry: {held, agentId, owner, wallet, uri, file} (agentId found from its register() call). */
  function lookup(evm, hederaAccount, fetchFn) {
    var out = { held: 0n };
    return call(C.sel.balanceOf + addrWord(evm), fetchFn).then(function (r) {
      out.held = BigInt(r);
      if (out.held === 0n) return out;
      var who = hederaAccount || evm;
      return mirror('/contracts/' + C.registry + '/results?from=' + who + '&order=asc&limit=25', fetchFn).then(function (j) {
        var calls = (j.results || []).filter(function (x) { return String(x.function_parameters || '').indexOf(C.sel.register) === 0 && x.result === 'SUCCESS'; });
        if (!calls.length) return out;
        return mirror('/contracts/results/' + calls[0].hash, fetchFn).then(function (d) {
          var id = agentIdFromLogs(d.logs || [], evm);
          if (id === null) return out;
          out.agentId = id; out.registerTx = calls[0].hash; out.registerTs = calls[0].timestamp;
          return Promise.all([call(C.sel.ownerOf + word(id), fetchFn), call(C.sel.getAgentWallet + word(id), fetchFn), call(C.sel.tokenURI + word(id), fetchFn)]).then(function (v) {
            out.owner = '0x' + v[0].slice(-40); out.wallet = '0x' + v[1].slice(-40); out.uri = decodeString(v[2]); out.file = fromDataUri(out.uri);
            return out;
          });
        });
      });
    });
  }

  var API = { C: C, registrationFile: registrationFile, ownFile: ownFile, toDataUri: toDataUri, fromDataUri: fromDataUri, encodeRegister: encodeRegister, encodeSetAgentURI: encodeSetAgentURI, decodeString: decodeString, agentIdFromLogs: agentIdFromLogs, lookup: lookup, rpc: rpc, call: call };
  root.Register = API;
  if (typeof document === 'undefined') return;

  // ------------------------------------------------------------ page
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function link(href, text) { var a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }
  function row(tbody, k, v) { var tr = el('tr'); tr.appendChild(el('th', null, k)); var td = el('td'); if (typeof v === 'string') td.textContent = v; else td.appendChild(v); tr.appendChild(td); tbody.appendChild(tr); }
  function hbar(gas, price) { return (Number(gas * price) / 1e18).toFixed(4); }

  function renderStatus() {
    var t = $('status-rows'); t.textContent = ''; $('status-state').textContent = 'reading the chain…';
    var A = C.agent;
    Promise.all([call(C.sel.getVersion).then(decodeString), lookup(A.evm, A.hederaAccount)]).then(function (v) {
      var s = v[1];
      row(t, 'Registry', (function () { var f = document.createDocumentFragment(); f.appendChild(link(C.hashscan + '/contract/' + C.registry, C.registry)); f.appendChild(document.createTextNode(' · IdentityRegistry ' + v[0] + ' · Hedera testnet (296)')); return f; })());
      row(t, 'Agent', (function () { var f = document.createDocumentFragment(); f.appendChild(document.createTextNode(A.name + ' · ')); f.appendChild(link(C.hashscan + '/account/' + A.hederaAccount, A.hederaAccount)); f.appendChild(document.createTextNode(' · ' + A.evm)); return f; })());
      if (s.held === 0n) {
        $('status-state').className = 'tag warn'; $('status-state').textContent = 'not registered yet';
        row(t, 'agentId', 'none: agent-8004 owns no identity in this registry');
        return;
      }
      $('status-state').className = 'tag ok'; $('status-state').textContent = s.agentId !== undefined ? 'registered · agentId ' + s.agentId : 'registered';
      if (s.agentId === undefined) { row(t, 'agentId', 'owns ' + s.held + ' identity; its register() call was not found on the mirror'); return; }
      row(t, 'agentId', String(s.agentId));
      row(t, 'Owner', s.owner);
      row(t, 'agentWallet', s.wallet + (s.wallet.toLowerCase() === A.evm.toLowerCase() ? ' ✓ the agent itself' : ' ✗ not the agent'));
      row(t, 'Registered', link(C.hashscan + '/transaction/' + s.registerTs, s.registerTx.slice(0, 18) + '…'));
      var named = s.file && (s.file.registrations || []).some(function (r) { return BigInt(r.agentId) === s.agentId; });
      row(t, 'On-chain file', s.file ? (s.file.name + ' · ' + (s.file.services || []).length + ' services · ' + (named ? 'names its own registration ✓' : 'does not name its registration yet (run step 2)')) : (s.uri ? 'not a data: URI: ' + s.uri.slice(0, 80) : 'empty'));
      if (s.file) { $('onchain-file').textContent = JSON.stringify(s.file, null, 2); $('onchain-wrap').hidden = false; }
    }).catch(function (e) { $('status-state').className = 'tag lock'; $('status-state').textContent = 'could not read: ' + e.message; });
  }

  function renderFile() {
    var f = registrationFile(C.agent), uri = toDataUri(f), data = encodeRegister(uri);
    $('file-json').textContent = JSON.stringify(f, null, 2);
    $('file-size').textContent = utf8(uri).length + ' bytes as a data: URI (cap ' + C.maxUriBytes + '); calldata ' + (data.length - 2) / 2 + ' bytes';
    Promise.all([rpc('eth_estimateGas', [{ from: C.agent.evm, to: C.registry, data: data }]), rpc('eth_gasPrice', [])]).then(function (v) {
      var gas = BigInt(v[0]), price = BigInt(v[1]);
      $('file-cost').textContent = gas.toLocaleString() + ' gas · at most ' + hbar(gas, price) + ' HBAR, paid by agent-8004 (Hedera charges gas used, so usually less)';
    }).catch(function (e) { $('file-cost').textContent = 'estimate unavailable: ' + e.message; });
  }

  // ---- your agent, with a browser wallet
  var account = null;
  function eth() { return root.ethereum; }
  function setWalletState(t, cls) { $('w-state').textContent = t; $('w-state').className = 'tag ' + (cls || ''); }
  function ensure296() {
    return eth().request({ method: 'eth_chainId' }).then(function (id) {
      if (id === C.chainHex) return;
      return eth().request({ method: 'wallet_switchEthereumChain', params: [{ chainId: C.chainHex }] }).catch(function (e) {
        if (e && e.code === 4902) return eth().request({ method: 'wallet_addEthereumChain', params: [{ chainId: C.chainHex, chainName: 'Hedera Testnet', nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 }, rpcUrls: [C.rpc], blockExplorerUrls: [C.hashscan] }] });
        throw e;
      });
    });
  }
  function formFile() {
    var f = { name: $('f-name').value.trim(), description: $('f-desc').value.trim(), endpoint: $('f-endpoint').value.trim(), image: $('f-image').value.trim(), ens: $('f-ens').value.trim(), x402: $('f-x402').checked };
    if (!f.name) throw new Error('give the agent a name');
    if (f.endpoint && !/^https?:\/\//.test(f.endpoint)) throw new Error('the endpoint must start with http(s)://');
    return ownFile(f, account || '0x0000000000000000000000000000000000000000');
  }
  var touched = false;
  function preview(ev) {
    if (ev) touched = true;
    if (!touched && !$('f-name').value.trim()) { $('w-json').textContent = '(fill in a name to see the file)'; $('w-size').textContent = 'Nothing yet'; return; }
    try { var f = formFile(), uri = toDataUri(f); $('w-json').textContent = JSON.stringify(f, null, 2); $('w-size').textContent = utf8(uri).length + ' bytes as a data: URI'; $('w-err').textContent = ''; }
    catch (e) { $('w-err').textContent = e.message; }
  }
  function connect() {
    if (!eth()) { setWalletState('no browser wallet found (MetaMask or another EIP-1193 wallet, with an ECDSA Hedera testnet account)', 'lock'); return; }
    eth().request({ method: 'eth_requestAccounts' }).then(function (a) { account = a[0]; return ensure296(); }).then(function () {
      setWalletState('connected ' + short(account) + ' on Hedera testnet', 'ok'); $('w-register').disabled = false;
      if (account.toLowerCase() === C.agent.evm.toLowerCase()) $('w-note').textContent = 'This is agent-8004\'s address. Its key is meant to stay in the vault: use the command above instead.';
      return call(C.sel.balanceOf + addrWord(account)).then(function (r) { if (BigInt(r) > 0n) $('w-note').textContent = 'This account already owns ' + BigInt(r) + ' agentId(s). Registering again creates another one.'; });
    }).then(preview).catch(function (e) { setWalletState(e.message || String(e), 'lock'); });
  }
  function register() {
    var f; try { f = formFile(); } catch (e) { $('w-err').textContent = e.message; return; }
    var uri = toDataUri(f); if (utf8(uri).length > C.maxUriBytes) { $('w-err').textContent = 'the file is over ' + C.maxUriBytes + ' bytes'; return; }
    $('w-register').disabled = true; setWalletState('confirm in your wallet…');
    ensure296().then(function () { return eth().request({ method: 'eth_sendTransaction', params: [{ from: account, to: C.registry, data: encodeRegister(uri), value: '0x0' }] }); })
      .then(function (hash) {
        setWalletState('sent ' + hash.slice(0, 12) + '… waiting for the receipt');
        var tries = 0;
        return (function poll() {
          return rpc('eth_getTransactionReceipt', [hash]).then(function (rc) {
            if (rc) return rc;
            if (++tries > 40) throw new Error('no receipt after 2 minutes: check HashScan for ' + hash);
            return new Promise(function (ok) { setTimeout(ok, 3000); }).then(poll);
          });
        })().then(function (rc) {
          if (rc.status !== '0x1') throw new Error('the transaction reverted: ' + hash);
          var id = agentIdFromLogs(rc.logs || [], account);
          var out = $('w-result'); out.textContent = '';
          out.appendChild(el('strong', null, 'Registered: agentId ' + id + ' · '));
          out.appendChild(link(C.hashscan + '/tx/' + hash, 'view on HashScan'));
          out.appendChild(el('p', 'mute', 'Next, optional: add {"agentId": ' + id + ', "agentRegistry": "eip155:296:' + C.registry + '"} to the file\'s registrations and call setAgentURI(' + id + ', <new data: URI>).'));
          setWalletState('registered · agentId ' + id, 'ok');
        });
      }).catch(function (e) { setWalletState(e.message || String(e), 'lock'); $('w-register').disabled = false; });
  }

  function copy(id) { var t = $(id).textContent; if (navigator.clipboard) navigator.clipboard.writeText(t); }

  document.addEventListener('DOMContentLoaded', function () {
    renderStatus(); renderFile(); preview();
    $('refresh').addEventListener('click', renderStatus);
    $('copy-cmd').addEventListener('click', function () { copy('cmd'); });
    $('w-connect').addEventListener('click', connect);
    $('w-register').addEventListener('click', register);
    ['f-name', 'f-desc', 'f-endpoint', 'f-image', 'f-ens', 'f-x402'].forEach(function (id) { $(id).addEventListener('input', preview); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
