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
        var calls = (j.results || []).filter(function (x) { return String(x.function_parameters || '').indexOf(C.sel.register) === 0 && !x.error_message && x.result !== 'CONTRACT_REVERT_EXECUTED'; });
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

  var API = { labelOf: function (n) { return String(n).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63); }, C: C, registrationFile: registrationFile, ownFile: ownFile, toDataUri: toDataUri, fromDataUri: fromDataUri, encodeRegister: encodeRegister, encodeSetAgentURI: encodeSetAgentURI, decodeString: decodeString, agentIdFromLogs: agentIdFromLogs, lookup: lookup, rpc: rpc, call: call };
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
    if (!touched && !$('f-name').value.trim()) { $('w-json').textContent = '(type a name to see the file)'; $('w-size').textContent = 'nothing yet'; return; }
    try { var f = formFile(); if (editing !== null) f.registrations = [{ agentId: Number(editing), agentRegistry: 'eip155:296:' + C.registry }]; var uri = toDataUri(f); $('w-json').textContent = JSON.stringify(f, null, 2); $('w-size').textContent = utf8(uri).length + ' bytes as a data: URI'; $('w-err').textContent = ''; }
    catch (e) { $('w-err').textContent = e.message; }
  }
  function connect() {
    if (!eth()) { setWalletState('no browser wallet found (MetaMask or another EIP-1193 wallet, with an ECDSA Hedera testnet account)', 'lock'); return; }
    eth().request({ method: 'eth_requestAccounts' }).then(function (a) { account = a[0]; return ensure296(); }).then(function () {
      setWalletState('connected ' + short(account) + ' on Hedera testnet', 'ok'); $('w-register').disabled = false;
      if (account.toLowerCase() === C.agent.evm.toLowerCase()) $('w-note').textContent = 'This is agent-8004\'s address. Its key is meant to stay in the vault: use the command above instead.';
      mine();
      return call(C.sel.balanceOf + addrWord(account)).then(function (r) { if (BigInt(r) > 0n) $('w-note').textContent = 'This account already owns ' + BigInt(r) + ' agentId(s), listed above. Registering again creates another one; to change one, press Edit on it.'; });
    }).then(preview).catch(function (e) { setWalletState(e.message || String(e), 'lock'); });
  }
  // ---- what this wallet has registered, and editing it
  var editing = null; // the agentId being edited, or null when the form registers a new agent
  function waitReceipt(hash) {
    var tries = 0;
    return (function poll() {
      return rpc('eth_getTransactionReceipt', [hash]).then(function (rc) {
        if (rc) return rc;
        if (++tries > 40) throw new Error('no receipt after 2 minutes: check HashScan for ' + hash);
        return new Promise(function (ok) { setTimeout(ok, 3000); }).then(poll);
      });
    })();
  }
  /** Every agentId this wallet registered: its register() calls on the mirror node, then each entry read from the registry. */
  function listMine(evm) {
    return mirror('/contracts/' + C.registry + '/results?from=' + evm + '&order=desc&limit=50').then(function (j) {
      var calls = (j.results || []).filter(function (x) { return String(x.function_parameters || '').indexOf(C.sel.register) === 0 && !x.error_message && x.result !== 'CONTRACT_REVERT_EXECUTED'; });
      return Promise.all(calls.map(function (c) {
        return mirror('/contracts/results/' + c.hash).then(function (d) {
          var id = agentIdFromLogs(d.logs || [], evm); if (id === null) return null;
          return Promise.all([call(C.sel.ownerOf + word(id)), call(C.sel.tokenURI + word(id))]).then(function (v) {
            var uri = decodeString(v[1]);
            return { id: id, owner: '0x' + v[0].slice(-40), uri: uri, file: fromDataUri(uri), hash: c.hash, ts: c.timestamp };
          });
        }).catch(function () { return null; });
      }));
    }).then(function (a) { return a.filter(Boolean); });
  }
  function mine() {
    if (!account) return;
    $('w-mine-wrap').hidden = false; $('w-mine-state').textContent = 'reading…'; $('w-mine-state').className = 'tag';
    listMine(account).then(function (list) {
      var box = $('w-mine'); box.textContent = '';
      myAgents = list; flow();
      $('w-mine-state').textContent = list.length ? list.length + ' found, read just now' : 'none yet'; $('w-mine-state').className = 'tag ' + (list.length ? 'ok' : '');
      if (!list.length) { box.appendChild(el('p', 'mute', 'This wallet has not registered an agent here. Type a name above.')); return; }
      list.forEach(function (a) {
        var f = a.file || {}, card = el('div', 'card'), own = a.owner.toLowerCase() === account.toLowerCase();
        card.appendChild(el('h3', null, (f.name || 'unnamed') + ' · agentId ' + a.id));
        card.appendChild(el('p', null, f.description || (a.file ? 'No description.' : 'Its file is not stored on chain as a data: link, so this page cannot edit it.')));
        var when = new Date(Number(String(a.ts).split('.')[0]) * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
        var p = el('p', 'mute'); p.appendChild(document.createTextNode('Registered ' + when + ' · ')); p.appendChild(link(C.hashscan + '/transaction/' + a.hash, 'the transaction on HashScan'));
        var named = (f.registrations || []).some(function (r) { return String(r.agentId) === String(a.id); });
        p.appendChild(document.createTextNode(named ? ' · the file names its own agentId' : ' · the file does not name its agentId yet: Edit and save to add it'));
        card.appendChild(p);
        var acts = el('p');
        if (own && a.file) { var b = el('button', 'cta', 'Edit'); b.type = 'button'; b.onclick = function () { startEdit(a); }; acts.appendChild(b); acts.appendChild(document.createTextNode(' ')); }
        else if (!own) acts.appendChild(el('span', 'tag warn', 'now held by ' + short(a.owner)));
        [['Mint its iNFT', 'mint.html?name=' + encodeURIComponent(f.name || '')], ['Get it a name', 'names.html?parent=bankon.eth&label=' + encodeURIComponent(labelOf(f.name || ''))], ['Read the registry', 'registry.html']].forEach(function (x) {
          var l = el('a', 'cta alt', x[0]); l.href = x[1]; acts.appendChild(l); acts.appendChild(document.createTextNode(' '));
        });
        card.appendChild(acts); box.appendChild(card);
      });
    }).catch(function (e) { $('w-mine-state').textContent = 'could not read: ' + (e.message || e); $('w-mine-state').className = 'tag warn'; });
  }
  function svc(f, name) { var s = (f.services || []).filter(function (x) { return x.name === name; })[0]; return s ? s.endpoint : ''; }
  function startEdit(a) {
    editing = a.id; var f = a.file;
    $('f-name').value = f.name || ''; $('f-desc').value = f.description || ''; $('f-image').value = f.image || '';
    $('f-endpoint').value = svc(f, 'web'); $('f-ens').value = svc(f, 'ENS'); $('f-x402').checked = !!f.x402Support;
    $('w-editing').hidden = false; $('w-editing').textContent = 'Editing agentId ' + a.id + '. Change any field, then save: the page checks the change with a dry run, then your wallet signs setAgentURI. The agentId, its owner and its history stay the same; only the file changes.';
    $('w-register').textContent = 'Save changes to agentId ' + a.id; $('w-cancel').style.display = ''; $('w-result').textContent = ''; touched = true; preview(); flow(); document.querySelector('#fs-1 details.opts').open = true;
    $('w-editing').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function stopEdit() { editing = null; $('w-editing').hidden = true; $('w-register').textContent = 'Register on Hedera testnet'; $('w-cancel').style.display = 'none'; }
  function save(f) {
    var id = editing; f.registrations = [{ agentId: Number(id), agentRegistry: 'eip155:296:' + C.registry }];
    var uri = toDataUri(f); if (utf8(uri).length > C.maxUriBytes) { $('w-err').textContent = 'the file is over ' + C.maxUriBytes + ' bytes'; return; }
    var data = encodeSetAgentURI(id, uri);
    $('w-register').disabled = true; setWalletState('checking the change with a dry run…');
    rpc('eth_call', [{ from: account, to: C.registry, data: data }, 'latest'])
      .catch(function (e) { throw new Error('The registry would refuse this change (' + (e.message || e) + '). Nothing was sent.'); })
      .then(function () { setWalletState('confirm in your wallet…'); return ensure296(); })
      .then(function () { return eth().request({ method: 'eth_sendTransaction', params: [{ from: account, to: C.registry, data: data, value: '0x0' }] }); })
      .then(function (hash) { if (!hash) throw new Error('the wallet returned no transaction: nothing was sent'); setWalletState('sent ' + hash.slice(0, 12) + '… waiting for the receipt'); return waitReceipt(hash).then(function (rc) { if (rc.status !== '0x1') throw new Error('the transaction reverted: ' + hash); return hash; }); })
      .then(function (hash) {
        var out = $('w-result'); out.textContent = '';
        out.appendChild(el('strong', null, 'Saved: agentId ' + id + ' now carries the new file · ')); out.appendChild(link(C.hashscan + '/tx/' + hash, 'view on HashScan'));
        setWalletState('saved · agentId ' + id, 'ok'); $('w-register').disabled = false; stopEdit(); setTimeout(mine, 6000);
      })
      .catch(function (e) { setWalletState(e.message || String(e), 'lock'); $('w-register').disabled = false; });
  }
  function register() {
    var f; try { f = formFile(); } catch (e) { $('w-err').textContent = e.message; return; }
    var uri = toDataUri(f); if (utf8(uri).length > C.maxUriBytes) { $('w-err').textContent = 'the file is over ' + C.maxUriBytes + ' bytes'; return; }
    if (editing !== null) return save(f);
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
          out.appendChild(el('p', 'mute', 'Registered. Steps 2 to 5 below now carry this name. Optional: add {"agentId": ' + id + ', "agentRegistry": "eip155:296:' + C.registry + '"} to the file\'s registrations and call setAgentURI(' + id + ', <new data: URI>).'));
          setWalletState('registered · agentId ' + id, 'ok'); $('w-register').disabled = false;
          setTimeout(mine, 6000); // the mirror node needs a few seconds before it lists the new agent
        });
      }).catch(function (e) { setWalletState(e.message || String(e), 'lock'); $('w-register').disabled = false; });
  }

  // ---- the flow: one name carried through every tool (register, name, iNFT, THOT, bridge)
  var myAgents = [], nameMints = null, flowSeq = 0, flowTimer = 0;
  var DESK = 'https://agents.agenticplace.pythai.net', SEL_QUOTE = '0x088f0dc2';
  /** A name as an ENS label: lower case, a to z, 0 to 9 and hyphens, none first or last. */
  function labelOf(name) { return String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63); }
  function parentChosen() { var r = document.querySelector('input[name="fl-parent"]:checked'); return r ? r.value : 'bankon.eth'; }
  function setSub(key, text, cls) { var i = $('fl-s-' + key); i.textContent = text; i.className = cls || ''; }
  function eth18(units) { var s = (Number(units) / 1e18).toFixed(6).replace(/0+$/, '').replace(/\.$/, ''); return s + ' ETH'; }
  /** agenticplace.eth: the mint contract's own quote(label) on Sepolia. */
  function checkMint(label) {
    var ready = nameMints ? Promise.resolve(nameMints) : fetch('name-mint.json').then(function (r) { return r.json(); }).then(function (j) { nameMints = j.mints || []; return nameMints; });
    return ready.then(function (ms) {
      var m = ms.filter(function (x) { return x.parent === 'agenticplace.eth' && x.address; })[0]; if (!m) return { text: 'not open yet', cls: 'warn' };
      return fetch(m.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: m.address, data: SEL_QUOTE + word(32) + encString(label) }, 'latest'] }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (j.error || !j.result || j.result.length < 2 + 64 * 6) throw new Error('unreadable');
          var h = j.result.slice(2), w = function (i) { return BigInt('0x' + h.slice(i * 64, i * 64 + 64)); };
          if (w(0) === 1n) return { text: 'available · ' + eth18(w(1)) + ' on ' + m.network + ', minted at once, for one year', cls: 'ok', free: true };
          return { text: w(2) !== 1n ? 'not a valid label' : w(3) !== 1n ? 'taken' : w(4) === 1n ? 'reserved' : w(5) !== 1n ? 'minting is closed for now' : 'no price set for this length', cls: 'warn' };
        });
    }).catch(function () { return { text: 'could not be checked just now', cls: '' }; });
  }
  /** bankon.eth: the name desk's search. */
  function checkDesk(label) {
    return fetch(DESK + '/names/search?parent=bankon.eth&q=' + encodeURIComponent(label)).then(function (r) { return r.json(); }).then(function (j) {
      var all = j.results || [], x = all.filter(function (r) { return r.label === label; })[0];
      var alts = all.filter(function (r) { return r.label !== label && r.status === 'available'; }).slice(0, 4);
      if (!x) return { text: 'could not be checked', cls: '', alts: alts };
      if (x.status === 'available') return { text: 'available · ' + (x.price ? x.price + ' or the same in USDC, ' : '') + 'a request on Base Sepolia, held in escrow until accepted', cls: 'ok', free: true, alts: alts };
      return { alts: alts, text: ({ registered: 'already registered', ordered: 'already ordered', reserved: 'kept back, not sold', 'not valid': 'not a valid name here' })[x.status] || 'could not be checked', cls: 'warn' };
    }).catch(function () { return { text: 'could not be checked just now (the name desk is not answering)', cls: '' }; });
  }
  function chip(box, text, fn) { var b = el('button', null, text); b.type = 'button'; b.onclick = fn; box.appendChild(b); }
  function optsSummary() {
    var on = []; if ($('f-endpoint').value.trim()) on.push('endpoint'); if ($('f-image').value.trim()) on.push('image'); if ($('f-ens').value.trim()) on.push('ENS name'); if ($('f-x402').checked) on.push('x402');
    $('fl-opts-sum').textContent = on.length ? on.join(', ') + ' set' : 'none set: no endpoint, no image, no ENS name, x402 off';
  }
  /** Everything the name decides: the suggestions, each step's link, and the two name checks. */
  function flow() {
    var name = $('f-name').value.trim(), label = labelOf(name), par = parentChosen();
    // suggestions: the agents this wallet already registered, and the label the name becomes
    var box = $('fl-suggest'); box.textContent = '';
    myAgents.forEach(function (a) { var n = (a.file && a.file.name) || ''; if (n && n !== name) chip(box, n + ' · agentId ' + a.id, function () { $('f-name').value = n; touched = true; preview(); flow(); }); });
    if (label && label !== name) chip(box, 'use ' + label, function () { $('f-name').value = label; touched = true; preview(); flow(); });
    // step 1: already registered under this name by this wallet?
    var same = myAgents.filter(function (a) { return a.file && String(a.file.name).toLowerCase() === name.toLowerCase() && name; })[0];
    $('fs-1').classList.toggle('done', !!same);
    $('fs-1-state').textContent = same ? 'registered · agentId ' + same.id : ''; $('fs-1-state').className = 'tag' + (same ? ' ok' : ''); $('fs-1-state').hidden = !same;
    // the ENS field's suggestions (step 1's options) and the endpoint's
    var dl = $('fl-ens-list'); dl.textContent = '';
    if (label) ['bankon.eth', 'agenticplace.eth'].forEach(function (p) { var o = document.createElement('option'); o.value = label + '.' + p; dl.appendChild(o); });
    // steps 2, 3 and 5: links that carry the name and the choices
    var show = label || 'yourname';
    $('fl-n-bankon').textContent = show + '.bankon.eth'; $('fl-n-agenticplace').textContent = show + '.agenticplace.eth';
    $('fl-go-name').textContent = label ? 'Get ' + label + '.' + par : 'Get the name';
    $('fl-go-name').href = 'names.html' + (label ? '?parent=' + encodeURIComponent(par) + '&label=' + encodeURIComponent(label) : '');
    $('fl-go-inft').href = 'mint.html' + (name ? '?name=' + encodeURIComponent(name) : '');
    var dir = document.querySelector('input[name="fl-dir"]:checked'); $('fl-go-bridge').href = 'drawbridge/index.html' + (dir && dir.value ? '?from=' + dir.value : '');
    optsSummary();
    // the two name checks, a moment after the typing stops
    clearTimeout(flowTimer); var mine = ++flowSeq, st = $('fs-2-state'); st.hidden = true;
    if (!label) { setSub('bankon', 'a request, paid on Base Sepolia, held in escrow until accepted'); setSub('agenticplace', 'minted at once on Sepolia, for one year'); return; }
    setSub('bankon', 'checking…'); setSub('agenticplace', 'checking…');
    flowTimer = setTimeout(function () {
      Promise.all([checkDesk(label), checkMint(label)]).then(function (v) {
        if (mine !== flowSeq) return;
        setSub('bankon', v[0].text, v[0].cls); setSub('agenticplace', v[1].text, v[1].cls);
        // the desk's own nearby names that are free, as suggestions
        (v[0].alts || []).forEach(function (a) { chip($('fl-suggest'), a.label + (a.price ? ' · ' + a.price : ''), function () { $('f-name').value = a.label; touched = true; preview(); flow(); }); });
        var n = (v[0].free ? 1 : 0) + (v[1].free ? 1 : 0);
        st.hidden = false; st.textContent = n ? n + ' of 2 available' : 'neither is available: try another name'; st.className = 'tag ' + (n ? 'ok' : 'warn');
        // the common choice stays chosen unless it cannot be had and the other can
        var cur = parentChosen(), other = cur === 'bankon.eth' ? 1 : 0, me = 1 - other;
        if (!flowChose && v[me].cls === 'warn' && v[other].free) { document.querySelectorAll('input[name="fl-parent"]')[other].checked = true; flowLinks(); }
      });
    }, 450);
  }
  var flowChose = false; // true once the visitor picks a parent by hand
  function flowLinks() { // a choice changed, the name did not: rewrite the links and keep the checks already shown
    var name = $('f-name').value.trim(), label = labelOf(name), par = parentChosen();
    $('fl-go-name').textContent = label ? 'Get ' + label + '.' + par : 'Get the name';
    $('fl-go-name').href = 'names.html' + (label ? '?parent=' + encodeURIComponent(par) + '&label=' + encodeURIComponent(label) : '');
    var dir = document.querySelector('input[name="fl-dir"]:checked'); $('fl-go-bridge').href = 'drawbridge/index.html' + (dir && dir.value ? '?from=' + dir.value : '');
  }

  function copy(id) { var t = $(id).textContent; if (navigator.clipboard) navigator.clipboard.writeText(t); }

  document.addEventListener('DOMContentLoaded', function () {
    renderStatus(); renderFile(); preview(); flow();
    $('f-name').addEventListener('input', flow);
    ['f-endpoint', 'f-image', 'f-ens', 'f-x402'].forEach(function (id) { $(id).addEventListener('input', optsSummary); });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="fl-parent"]'), function (r) { r.addEventListener('change', function () { flowChose = true; flowLinks(); }); });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="fl-dir"]'), function (r) { r.addEventListener('change', flowLinks); });
    // register.html?name=my-agent opens with the name typed
    var qn = (new URLSearchParams(location.search).get('name') || '').trim().slice(0, 64); if (qn) { $('f-name').value = qn; touched = true; preview(); flow(); }
    $('refresh').addEventListener('click', renderStatus);
    $('copy-cmd').addEventListener('click', function () { copy('cmd'); });
    $('w-connect').addEventListener('click', connect);
    $('w-register').addEventListener('click', register);
    $('w-cancel').addEventListener('click', function () { stopEdit(); preview(); });
    // A wallet that is already connected to this site shows its agents without a click. Nothing is asked of the wallet.
    if (eth()) eth().request({ method: 'eth_accounts' }).then(function (a) { if (a && a[0] && !account) { account = a[0]; setWalletState('connected ' + short(account), 'ok'); $('w-register').disabled = false; mine(); } }).catch(function () {});
    ['f-name', 'f-desc', 'f-endpoint', 'f-image', 'f-ens', 'f-x402'].forEach(function (id) { $(id).addEventListener('input', preview); });
  });
})(typeof window !== 'undefined' ? window : globalThis);
