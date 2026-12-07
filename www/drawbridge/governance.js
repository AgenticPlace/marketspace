/* governance.js: who controls the Drawbridge, the handoff to the HITL governed account, and the bridge's events.
 * New work, 2026-12-04 (operator: "complete explanation and handoff including obvious from UI with feedback from events").
 * Zero dependencies, read-only. Every line is read from chain or an explorer API when the page loads:
 *   - roles: Drawbridge.owner(), guardian(), and the LayerZero EndpointV2.delegates(bridge) on both chains;
 *   - the governed account (Bloxchain BasicAccount clone, Base Sepolia): BasicFactory.isClone, owner(), getRecovery(),
 *     getBroadcasters(), getTimeLockPeriodSec();
 *   - handoff progress: each step is ticked only when the chain shows it (or, for the configuration batches that have no
 *     simple read, when its transaction is recorded below);
 *   - events: Blockscout's decoded logs for Base Sepolia (the contracts are verified there), and the Hedera mirror node's
 *     logs decoded with the topic table below. Explained in bridge/drawbridge/TECHNICAL.md §13.
 */
(function () {
  'use strict';
  var DRAW = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa';
  var ACCOUNT = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2', FACTORY = '0xd0b7fb73518a6f02a06213c909ecb9f410c48da8';
  var NAMES = {
    '0x80040c8c06b886654bcc48fff648514b7a2dc9f0': 'agent-8004',
    '0x10f7ee226b16bea7f365dc1edef159fc1957d169': 'bankon.eth',
    '0x2b18f33eca6c6ca7c7871309debeff689ea9cba2': 'HITL governed account',
    '0xb10cb75df2287a56a2811f7fdb196e7860463f80': 'relayer K (broadcaster)',
    '0xa3c0b8d9d9f4f68f3b62739e47b282c5208cdfaa': 'Drawbridge',
  };
  var CHAINS = [
    { key: 'base', name: 'Base Sepolia', rpc: 'https://sepolia.base.org', endpoint: '0x6EDCE65403992e310A62460808c4b910D972f10f',
      tx: 'https://base-sepolia.blockscout.com/tx/', addr: 'https://base-sepolia.blockscout.com/address/',
      decided: ACCOUNT, decidedNote: 'the HITL governed account (operator, 2026-12-04)' },
    { key: 'hedera', name: 'Hedera testnet', rpc: 'https://testnet.hashio.io/api', endpoint: '0xbD672D1562Dd32C23B563C989d8140122483631d',
      tx: 'https://hashscan.io/testnet/transaction/', addr: 'https://hashscan.io/testnet/address/',
      decided: '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169', decidedNote: 'bankon.eth (no Bloxchain factory on Hedera)' },
  ];
  // the Base handoff, in order (bridge/drawbridge/TECHNICAL.md §13). check(): read from chain; tx: recorded transaction
  var HANDOFF = [
    { n: 1, name: 'Mint the governed account', what: 'Mint the governed account (agent-8004 mints: the factory requires minter = first owner)', tx: '0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad', check: function (s) { return s.isClone; } },
    { n: 2, name: 'Fund relayer K', what: 'Fund relayer K with gas on Base Sepolia (K submits the signed meta-transactions)', tx: '0x906602893d33f4f430d5f78c93f8427d367d72230b57a2424a6dd5342d99464c', check: function (s) { return s.kBalance > 0n; } },
    { n: 3, name: 'Guard batch: the seven owner functions, one target', what: 'Guard batch: register the seven Drawbridge owner functions and whitelist the Drawbridge as their only target. The first three transactions did it for the first bridge, 0xEA9a…cA39; the last two (2026-12-07) whitelist the bridge in use, redeployed on 2026-12-05', txs: ['0xb01bdcdd65651a9109269760ab027bfbd0baaff05dca38e3d191e3c6c4d734d9', '0x74e85fb398f18a3129f1cb0109ec8579ccdaa6cf9c1025ea8933750d604e4fc8', '0x0ed700c41af2fdecb19321b09ccb0e18b5ae275fd2d9efe3a61b77207435c664', '0x98646c128ee9be59bc1f21d6dc564c47c114d1c01acf7cff24a8ad2cd12e9c6b', '0x780ab7e9ea4408aa30ed1f6f8f3ee5ebae958bb55a03a960995fdcd9721acdf5'],
      // the recorded transactions are the first bridge's. For the bridge in use the step is done once the account owns it: the transfer is refused until the whitelist is complete
      check: function (s) { return !!(s.base && s.base.owner === ACCOUNT.toLowerCase()); }, wait: 'waiting: whitelist the new bridge' },
    { n: 4, name: 'Role batch: agent requests, owner decides', what: 'Role batch (5 transactions): agent-8004 may request those calls; the owner approves or cancels after the 24 h timelock; K executes signed approvals', txs: ['0x675947696b1f7e4938bea2197f0eac8f701a14e85b4a0818389dfed945aa98e2', '0xbed920cfa53dec71ce0edb786fab01b4e5d9ccf3f3bb1379a628d6f681585c3e', '0x69b48afa8825ec421a973545272fa82d563092d0b3db77a8ac7d6c881b87c37a', '0x6274559fa9eea7ddbac7b4bf4fdd0dcfc20cd4d26a4a13bb4eb6df3e960914b2', '0x68304019caefb0f880cab7d3496e8796a3c6bf72b1ae218a616c6c97547ec350'] },
    { n: 5, name: 'Bridge handed to the account', what: 'Hand the bridge to the account: Drawbridge.transferOwnership(account) by agent-8004 (also moves the LayerZero delegate)', tx: '0x607c3c05441f38dcbe421ca1034b59ff1928c5e76aef5c106421137f512e0597', check: function (s) { return s.base && s.base.owner === ACCOUNT.toLowerCase(); } },
    { n: 6, name: 'bankon.eth requests ownership', what: 'bankon.eth requests the account\'s ownership: from bankon.eth on Base Sepolia, send to 0x2B18…cBa2 with data 0x538cdba8 (transferOwnershipRequest(), any wallet)', tx: '0x6b75881ebccaa547efb5f10014812279c3da99dec4e3f298d7ce96b4f4c49ad6',
      check: function (s) { return !!s.requested || s.accountOwner === '0x10f7ee226b16bea7f365dc1edef159fc1957d169'; } }, // a pending ownership request on the account, read by the OVERLORD page
    { n: 7, name: 'agent-8004 approves; bankon.eth owns the account', what: 'agent-8004 approves at once (meta-tx via K, sent from the operator\'s machine: bloxchain/base-rebind.sh approve): bankon.eth owns the account, agent-8004 keeps only its role', tx: '0x451131d6b8e5943113f7fd0095e18e232162daf9f33316565011f3cc77219d63', check: function (s) { return s.accountOwner === '0x10f7ee226b16bea7f365dc1edef159fc1957d169'; } },
  ];
  var TOPICS = {
    '0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0': ['OwnershipTransferred', 'gov'],
    '0xe6c09ffe4572dc9ceaa5ddde4ae41befa655d6fdfe8052077af0970f700e942e': ['GuardianSet', 'gov'],
    '0x74855f0d1ab24f10af7db13494f05f5c08a1a578663f9bd714b6d4a7069bb7c7': ['LaneProposed', 'gov'],
    '0xdde6a17a780b78fff515d0b48bb6295309b66c7406c516cd615bb952802b0d32': ['LaneActivated', 'gov'],
    '0xeffaff2ead530c32ec8e1fb3cd758ca5f479d1276cf2b0935702a27278e59cb9': ['LaneFrozen', 'gov'],
    '0x45e3a36a7084a93102ec78054ec2e94c879d7dc2c8d40d2308216d7b348b019c': ['LimitsSet', 'gov'],
    '0xf51d1e4e5baaeed4dbcba85ea703d44b72662c6d7c5019ea173538e825f2b945': ['LimitsPending', 'gov'],
    '0xbe4864a8e820971c0247f5992e2da559595f7bf076a21cb5928d443d2a13b674': ['EnforcedOptionSet', 'gov'],
    '0x238399d427b947898edb290f5ff0f9109849b1c3ba196a42e35f00c50a54b98b': ['PeerSet', 'gov'],
    '0xc35b11c0258ab307bb11648910029f44424423c271cf7686b465c29003b6d564': ['GateOpened', 'x'],
    '0xc7c1d44f3368e16596a9f52268d9282187b6041294dd721190f3d6ce928cab0e': ['GateConfirmed', 'x'],
    '0x6665f0eccd2fda18203547dc9644532c1f4308a42f60711e3f7c8899571b7556': ['GateClosed', 'x'],
    '0x82463cf400d56cc79a3ea1f6784e20d6e2bbd1800267386d1ac2da75dd7b65df': ['Slammed', 'x'],
    '0x946e320fec6ea8f213adbdc010a04c43e3d449b4e24cd5890757c805e46b21e4': ['Bounced', 'x'],
    '0x5e6381ef8a9e7a477ee6e9415d5f9a1e3164e18729f6285d3dc9f4e8681f4eae': ['Lowered', 'x'],
    '0x590d530e49ea2e4cf51402be2dcdc95f5f4d87ef92b9fe066c1f93003809c26e': ['ReclaimRequested', 'x'],
    '0x26e9df94bb49402d5b4c7ccda070f4414b164d9ac62cb428046732bda822ddb4': ['InboundLimited', 'x'],
    '0xc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d2': ['Initialized', 'gov'],
  };
  var MEANING = {
    OwnershipTransferred: 'owner changed', GuardianSet: 'guardian set', LaneProposed: 'lane proposed', LaneActivated: 'lane switched on',
    LaneFrozen: 'lane frozen (one-way)', LimitsSet: 'value limits set', LimitsPending: 'looser limits queued (delay)', EnforcedOptionSet: 'minimum delivery gas set',
    PeerSet: 'peer set', GateOpened: 'crossing opened (burned here)', GateConfirmed: 'confirmation received', GateClosed: 'crossing closed',
    Slammed: 'bounced: refunded to sender', Bounced: 'refused here: bounce sent', Lowered: 'arrived: minted to recipient', ReclaimRequested: 'reclaim requested',
    InboundLimited: 'over the inbound limit: bounced', Initialized: 'account initialised',
  };

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs) {
    var n = document.createElement(tag), k;
    for (k in attrs || {}) { if (k === 'class') n.className = attrs[k]; else if (k === 'on') Object.keys(attrs.on).forEach(function (e) { n.addEventListener(e, attrs.on[e]); }); else if (attrs[k] != null) n.setAttribute(k, attrs[k]); }
    for (var i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function (c) { if (c != null && c !== false) n.append(c instanceof Node ? c : String(c)); });
    return n;
  }
  function rpc(url, method, params) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(j.error.message); return j.result; });
  }
  var call = function (c, to, data) { return rpc(c.rpc, 'eth_call', [{ to: to, data: data }, 'latest']); };
  var word = function (a) { return a.toLowerCase().replace(/^0x/, '').padStart(64, '0'); };
  var asAddr = function (h) { return h && h.length >= 66 ? '0x' + h.slice(-40).toLowerCase() : null; };
  var short = function (a) { return a.slice(0, 6) + '…' + a.slice(-4); };
  function who(c, a) {
    if (!a) return el('span', { class: 'muted' }, 'n/a');
    var name = NAMES[a.toLowerCase()];
    return el('span', {}, el('a', { href: c.addr + a, target: '_blank', rel: 'noopener', class: 'mono' }, short(a)), name ? ' ' + name : '');
  }

  var S = { events: [], filter: 'all' };
  function readRoles(c) {
    return Promise.all([call(c, DRAW, '0x8da5cb5b'), call(c, DRAW, '0x452a9320'), call(c, c.endpoint, '0x587cde1e' + word(DRAW))])
      .then(function (r) { return { owner: asAddr(r[0]), guardian: asAddr(r[1]), delegate: asAddr(r[2]) }; });
  }
  function readAccount() {
    var b = CHAINS[0];
    return Promise.all([
      call(b, FACTORY, '0x00ae3676' + word(ACCOUNT)), call(b, ACCOUNT, '0x8da5cb5b'), call(b, ACCOUNT, '0x706f7658'),
      call(b, ACCOUNT, '0x7343fd51'), rpc(b.rpc, 'eth_getBalance', ['0xB10cB75dF2287a56a2811F7fDB196e7860463F80', 'latest']),
    ]).then(function (r) {
      return { isClone: /1$/.test(r[0] || ''), accountOwner: asAddr(r[1]), recovery: asAddr(r[2]), timelock: r[3] ? Number(BigInt(r[3])) : null, kBalance: BigInt(r[4] || '0x0') };
    });
  }
  function readEvents() {
    var base = Promise.all([DRAW, ACCOUNT].map(function (a) {
      return fetch('https://base-sepolia.blockscout.com/api/v2/addresses/' + a + '/logs').then(function (r) { return r.ok ? r.json() : { items: [] }; }).then(function (j) {
        return (j.items || []).map(function (x) {
          var t = TOPICS[(x.topics || [])[0]] || [((x.decoded || {}).method_call || 'event').split('(')[0], 'x'];
          return { chain: CHAINS[0], at: Date.parse(x.block_timestamp), name: t[0], kind: t[1], tx: x.transaction_hash, from: a };
        });
      }).catch(function () { return []; });
    }));
    var hed = fetch('https://testnet.mirrornode.hedera.com/api/v1/contracts/' + DRAW + '/results/logs?order=desc&limit=50').then(function (r) { return r.ok ? r.json() : { logs: [] }; })
      .then(function (j) {
        return (j.logs || []).map(function (x) {
          var t = TOPICS[(x.topics || [])[0]] || ['event', 'x'];
          return { chain: CHAINS[1], at: Math.round(parseFloat(x.timestamp) * 1000), name: t[0], kind: t[1], tx: x.transaction_hash, from: DRAW };
        });
      }).catch(function () { return []; });
    return Promise.all([base, hed]).then(function (r) { return [].concat(r[0][0], r[0][1], r[1]).sort(function (a, b) { return b.at - a.at; }); });
  }

  function mark(ok) { return el('span', { class: ok ? 'ok' : 'muted', style: 'display:inline-block;width:1.2rem' }, ok ? '●' : '○'); }
  function drawRoles(roles, acct) {
    var box = $('gov-roles');
    box.replaceChildren(el('div', { class: 'table' }, el('table', {},
      el('thead', {}, el('tr', {}, ['', 'Owner (rules, lanes, loosening)', 'Guardian (brake only)', 'LayerZero delegate', 'Decided owner'].map(function (h) { return el('th', {}, h); }))),
      el('tbody', {}, CHAINS.map(function (c, i) {
        var r = roles[i] || {};
        var final = r.owner && r.owner === c.decided.toLowerCase();
        return el('tr', {}, el('td', {}, c.name), el('td', {}, who(c, r.owner), final ? el('span', { class: 'ok' }, ' ✓ final') : el('span', { class: 'warn' }, ' interim')),
          el('td', {}, who(c, r.guardian)), el('td', {}, who(c, r.delegate)), el('td', {}, who(c, c.decided), el('div', { class: 'muted', style: 'font-size:.8rem' }, c.decidedNote)));
      })))),
      el('h3', {}, 'The governed account (Base Sepolia)'),
      el('dl', { class: 'kv' },
        el('dt', {}, 'Account'), el('dd', {}, who(CHAINS[0], ACCOUNT), acct.isClone ? el('span', { class: 'ok' }, ' minted (BasicFactory.isClone = true)') : el('span', { class: 'bad' }, ' not minted')),
        el('dt', {}, 'Owner'), el('dd', {}, who(CHAINS[0], acct.accountOwner), acct.accountOwner === '0x10f7ee226b16bea7f365dc1edef159fc1957d169' ? ' (final)' : el('span', { class: 'muted' }, ' (until step 7)')),
        el('dt', {}, 'Recovery'), el('dd', {}, who(CHAINS[0], acct.recovery)),
        el('dt', {}, 'Timelock'), el('dd', {}, acct.timelock != null ? (acct.timelock / 3600) + ' h' : 'n/a'),
        el('dt', {}, 'Relayer K gas'), el('dd', {}, (Number(acct.kBalance) / 1e18).toFixed(4) + ' ETH on Base Sepolia')));
  }
  var lastSt = null, extra = {}; // extra: what the OVERLORD page reads with the account's full ABI (a pending ownership request)
  document.addEventListener('aphandoff', function (e) { extra = e.detail || {}; if (lastSt) drawHandoff(lastSt); });
  function drawHandoff(st) { // a table: step, done or waiting, the transactions; the long description is the row's tooltip
    if (!$('gov-handoff')) return;
    lastSt = st; st = Object.assign({}, st, extra);
    $('gov-handoff').replaceChildren(el('div', { class: 'table' }, el('table', { class: 'data' },
      el('thead', {}, el('tr', {}, ['#', 'Step', 'State', 'Tx'].map(function (h) { return el('th', {}, h); }))),
      el('tbody', {}, HANDOFF.map(function (h) {
        var ok = h.check ? !!h.check(st) : !!(h.tx || h.txs), txs = h.txs || (h.tx ? [h.tx] : []);
        return el('tr', { title: h.what }, el('td', { class: 'num' }, String(h.n)), el('td', {}, h.name),
          el('td', { class: ok ? 'ok' : 'warn' }, ok ? '✓ done' : h.wait ? h.wait : h.n === 6 ? 'waiting: bankon.eth' : h.n === 7 ? (!HANDOFF[5].check(st) ? 'waiting: step 6' : HANDOFF[4].check(st) ? 'ready: agent-8004 approves' : 'requested; steps 3 and 5 come first') : 'waiting'),
          el('td', {}, txs.length ? el('span', {}, txs.reduce(function (acc, t, i) { return acc.concat([i ? ' ' : '', el('a', { href: CHAINS[0].tx + t, target: '_blank', rel: 'noopener', class: 'mono' }, short(t))]); }, [])) : '—'));
      })))));
  }
  function drawEvents() {
    var list = S.events.filter(function (e) { return S.filter === 'all' || (S.filter === 'gov' ? e.kind === 'gov' : e.kind === 'x'); }).slice(0, 40);
    $('gov-events').replaceChildren(
      el('div', { class: 'form', style: 'margin-bottom:.4rem' }, [['all', 'All'], ['gov', 'Governance'], ['x', 'Crossings']].map(function (f) {
        return el('button', { class: S.filter === f[0] ? 'primary' : '', on: { click: function () { S.filter = f[0]; drawEvents(); } } }, f[1]);
      })),
      list.length ? el('div', { class: 'table' }, el('table', {}, el('thead', {}, el('tr', {}, ['When', 'Chain', 'Contract', 'Event', 'Meaning', 'Tx'].map(function (h) { return el('th', {}, h); }))),
        el('tbody', {}, list.map(function (e) {
          return el('tr', {}, el('td', {}, new Date(e.at).toLocaleString()), el('td', {}, e.chain.name), el('td', {}, NAMES[e.from.toLowerCase()] || short(e.from)),
            el('td', {}, el('b', {}, e.name)), el('td', { class: 'muted' }, MEANING[e.name] || ''),
            el('td', {}, el('a', { href: e.chain.tx + e.tx, target: '_blank', rel: 'noopener', class: 'mono' }, short(e.tx))));
        })))) : el('p', { class: 'muted' }, 'No events read yet.'));
  }
  // The panels live on two pages: roles and the handoff on OVERLORD, the event feed on Diagnostics. Each is optional.
  function refresh() {
    if ($('gov-roles')) Promise.all([Promise.all(CHAINS.map(function (c) { return readRoles(c).catch(function () { return {}; }); })), readAccount().catch(function () { return {}; })])
      .then(function (r) { drawRoles(r[0], r[1]); drawHandoff({ base: r[0][0], isClone: r[1].isClone, accountOwner: r[1].accountOwner, kBalance: r[1].kBalance || 0n }); })
      .catch(function (e) { $('gov-roles').textContent = 'read failed: ' + e.message; });
    if ($('gov-events')) readEvents().then(function (ev) { S.events = ev; drawEvents(); }).catch(function (e) { $('gov-events').textContent = 'read failed: ' + e.message; });
  }
  if ($('gov-roles') || $('gov-events')) { refresh(); setInterval(refresh, 60000); }
})();
