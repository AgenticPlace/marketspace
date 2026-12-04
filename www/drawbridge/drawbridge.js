/* drawbridge.js: the Bridge page (www/drawbridge.html). New work, 2026-12-03. Zero dependencies.
 *
 * Reads live: eth_getCode on each chain's LayerZero EndpointV2, DrawbridgeV2 and CreditWell (bridge/DESIGN.md §2,
 * markets/config.json bridges[], agent/policy.json bridge._predicted); once DrawbridgeV2 has code, its crossing events
 * over the recent blocks (topics as markets/app.js: GateOpened / GateClosed / Slammed / ReclaimRequested); and the
 * agent's HCS ledger lines of kind "bridge" (agent/src/tools/bridge.ts). The caps are agent/policy.json's.
 * No transaction is offered until the contracts exist.
 */
(function () {
  'use strict';
  var DRAW = '0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39', WELL = '0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d';
  var CHAINS = [
    { key: 'base', name: 'Base Sepolia', id: 84532, eid: 40245, rpc: 'https://sepolia.base.org', endpoint: '0x6edce65403992e310a62460808c4b910d972f10f', explorer: 'https://base-sepolia.blockscout.com/address/', well: true },
    { key: 'hedera', name: 'Hedera testnet', id: 296, eid: 40285, rpc: 'https://testnet.hashio.io/api', endpoint: '0xbd672d1562dd32c23b563c989d8140122483631d', explorer: 'https://hashscan.io/testnet/contract/' },
    { key: 'zg', name: '0G Galileo', id: 16602, eid: 40428, rpc: 'https://evmrpc-testnet.0g.ai', endpoint: '0x3acaaf60502791d199a5a5f0b173d78229ebfe32', explorer: 'https://chainscan-galileo.0g.ai/address/' },
  ];
  var LANES = [
    ['Base Sepolia · 40245', 'Hedera · 40285', 'USDC → PAI → hbarPAI, then SaucerSwap to HBAR', 'the agent\'s Base x402 revenue, home as HBAR'],
    ['Hedera · 40285', 'Base Sepolia · 40245', 'the reverse adapter', 'refunds and rebalancing'],
    ['0G Galileo · 40428', 'Hedera · 40285', 'message only (amount 0)', 'the iNFT on 0G and its THOT commitments on Hedera stay in sync'],
  ];
  var CAPS = { 'Crossing starts at': '5 USDC on Base', 'Smallest crossing': '1 USDC', 'Largest crossing': '20 USDC', 'Per day': '50 USDC', 'LayerZero fee cap': '0.02 ETH', 'Destination': 'eid 40285 (Hedera), the agent\'s account', 'Status': 'off (policy.json bridge.enabled = false)' };
  var TOPIC = {
    '0xc35b11c0258ab307bb11648910029f44424423c271cf7686b465c29003b6d564': 'OPEN', // GateOpened(bytes32,address,uint32,address,uint256)
    '0x6665f0eccd2fda18203547dc9644532c1f4308a42f60711e3f7c8899571b7556': 'CLOSED', // GateClosed(bytes32,uint256)
    '0x82463cf400d56cc79a3ea1f6784e20d6e2bbd1800267386d1ac2da75dd7b65df': 'SLAMMED (refunded)', // Slammed(bytes32,address,uint256)
    '0x590d530e49ea2e4cf51402be2dcdc95f5f4d87ef92b9fe066c1f93003809c26e': 'RECLAIM requested', // ReclaimRequested(bytes32)
  };
  var MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1', TOPIC_ID = '0.0.11711903';
  // local testing only, as drawbridge-cross.js: ?rpc=http://127.0.0.1:<port> repoints Base Sepolia, and only then ?draw= / ?well=
  var Q = new URLSearchParams(location.search), LOC = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(Q.get('rpc') || ''), ADDR = /^0x[0-9a-fA-F]{40}$/;
  if (LOC) { CHAINS[0].rpc = Q.get('rpc'); if (ADDR.test(Q.get('draw') || '')) DRAW = Q.get('draw'); if (ADDR.test(Q.get('well') || '')) WELL = Q.get('well'); }
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs) {
    var n = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'class') n.className = attrs[k]; else n.setAttribute(k, attrs[k]); });
    [].concat.apply([], kids).forEach(function (c) { if (c !== null && c !== undefined) n.append(c instanceof Node ? c : String(c)); });
    return n;
  }
  function rpc(url, method, params) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(j.error.message); return j.result; });
  }
  var code = function (c, a) { return rpc(c.rpc, 'eth_getCode', [a, 'latest']).then(function (x) { return x && x !== '0x' ? (x.length - 2) / 2 : 0; }, function () { return -1; }); };
  var cell = function (n, c, a) { return n > 0 ? el('a', { href: c.explorer + a, target: '_blank', rel: 'noopener', class: 'ok' }, 'live · ' + n + ' B') : n === 0 ? el('span', { class: 'muted' }, 'not deployed') : el('span', { class: 'bad' }, 'RPC did not answer'); };

  LANES.forEach(function (l) {
    $('lanes').append(el('div', { class: 'lane' }, el('span', { class: 'node' }, l[0]), el('span', { class: 'arrow' }, '→'), el('span', { class: 'node' }, l[1]), el('span', { class: 'muted' }, ' ' + l[2] + ' · ' + l[3])));
  });
  Object.keys(CAPS).forEach(function (k) { $('caps').append(el('dt', {}, k), el('dd', {}, CAPS[k])); });

  var live = [];
  Promise.all(CHAINS.map(function (c) {
    return Promise.all([code(c, c.endpoint), code(c, DRAW), c.well ? code(c, WELL) : Promise.resolve(null)]).then(function (r) {
      c.row = (el('tr', {}, el('td', {}, c.name + ' (' + c.eid + ')'), el('td', {}, cell(r[0], c, c.endpoint)), el('td', {}, cell(r[1], c, DRAW)), el('td', {}, c.well ? cell(r[2], c, WELL) : el('span', { class: 'muted' }, '—'))));
      if (r[1] > 0) live.push(c);
    });
  })).then(function () { CHAINS.forEach(function (c) { if (c.row) $('status').querySelector('tbody').append(c.row); }); return Promise.all([readCrossings(), readLedger()]); }).then(function (r) {
    var rows = r[0].concat(r[1]), box = $('crossings');
    if (!rows.length) {
      box.textContent = live.length ? 'No crossings in the recent blocks yet.' : 'No crossings yet. DrawbridgeV2 is not deployed on any lane; its first crossing is on the roadmap behind the operator\'s OK. Crossings will show here from the chain events and from the agent\'s HCS ledger.';
      return;
    }
    box.className = '';
    box.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ['Where', 'Crossing', 'State', 'Tx'].map(function (h) { return el('th', {}, h); }))),
      el('tbody', {}, rows.map(function (x) { return el('tr', {}, el('td', {}, x.where), el('td', { class: 'mono' }, x.id), el('td', {}, x.state), el('td', { class: 'mono' }, x.tx)); }))));
  });
  function readCrossings() {
    return Promise.all(live.map(function (c) {
      return rpc(c.rpc, 'eth_blockNumber', []).then(function (h) {
        // public RPCs cap log ranges (sepolia.base.org: 200 blocks); read the last 10 x 200 blocks
        var to = parseInt(h, 16), chunks = [];
        for (var i = 0; i < 10 && to - i * 200 > 0; i++) chunks.push([Math.max(0, to - i * 200 - 199), to - i * 200]);
        return Promise.all(chunks.map(function (w) { return rpc(c.rpc, 'eth_getLogs', [{ address: DRAW, fromBlock: '0x' + w[0].toString(16), toBlock: '0x' + w[1].toString(16) }]).catch(function () { return []; }); }))
          .then(function (parts) { return [].concat.apply([], parts.reverse()); });
      }).then(function (logs) {
        return logs.filter(function (l) { return TOPIC[l.topics[0]]; }).reverse().map(function (l) { return { where: c.name, id: (l.topics[1] || '').slice(0, 14) + '…', state: TOPIC[l.topics[0]], tx: l.transactionHash.slice(0, 14) + '…' }; });
      }).catch(function () { return []; });
    })).then(function (a) { return [].concat.apply([], a); });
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
  function readLedger() {
    return topicMessages(MIRROR, TOPIC_ID, 10).then(function (j) {
      return (j.messages || []).map(function (m) { try { return JSON.parse(atob(m.message)); } catch (e) { return null; } })
        .filter(function (x) { return x && x.kind === 'bridge'; })
        .map(function (x) { return { where: 'HCS ledger', id: String(x.crossing || '').slice(0, 14) + '…', state: (Number(x.amount) / 1e6) + ' USDC → ' + (x.to || ''), tx: String(x.tx || '').slice(0, 14) + '…' }; });
    }).catch(function () { return []; });
  }
  document.addEventListener('aplogin', function (e) {
    var d = e.detail, box = $('mine');
    if (!d) return;
    box.replaceChildren('Signed in as ', el('span', { class: 'mono' }, d.address.slice(0, 6) + '…' + d.address.slice(-4)), '. ',
      live.some(function (c) { return c.key === 'base'; }) ? 'DrawbridgeV2 is live on Base Sepolia; user crossings are the next build step.' : 'DrawbridgeV2 is not deployed yet, so there is nothing to sign. The page shows its live state above.');
  });
})();
