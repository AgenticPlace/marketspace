/* landing.js: the drawbridge on the landing page is drawn down or up from the bridge's own gate() on each chain.
 * Read-only, no dependencies: two eth_calls. gate(uint32 eid) returns (bool down, bytes32 reason, uint256 canSend, …)
 * (bridge/drawbridge/src/drawbridge.sol:254). */
(function () {
  'use strict';
  var DRAW = '0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39', GATE = '0xcfda799d';
  var SIDES = [
    { name: 'Base', rpc: 'https://sepolia.base.org', toEid: 40285 },
    { name: 'Hedera', rpc: 'https://testnet.hashio.io/api', toEid: 40245 }
  ];
  var scene = document.getElementById('scene'), line = document.getElementById('gate-state');
  if (!scene || !line) return;
  function call(s) {
    var data = GATE + s.toEid.toString(16).padStart(64, '0');
    return fetch(s.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: DRAW, data: data }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (j.error || !j.result || j.result.length < 194) throw new Error('no answer');
        var h = j.result.slice(2), reason = '';
        for (var i = 64; i < 128; i += 2) { var c = parseInt(h.slice(i, i + 2), 16); if (c) reason += String.fromCharCode(c); }
        return { name: s.name, down: parseInt(h.slice(0, 64), 16) === 1, reason: reason, canSend: Number(BigInt('0x' + h.slice(128, 192)) / 1000000000000000n) / 1000 };
      });
  }
  function words(reason) {
    return ({ 'UP:FROZEN': 'the lane is frozen', 'UP:NO_LANE': 'the lane is not open yet', 'UP:NO_LIMIT': 'no limit is set yet', 'UP:WINDOW_FULL': 'the current limit is used up and is refilling', 'UP:MOAT_DRY': 'the moat cannot pay for the confirmation' })[reason] || reason.replace(/^UP:/, '').replace(/_/g, ' ').toLowerCase();
  }
  Promise.all(SIDES.map(function (s) { return call(s).catch(function () { return { name: s.name, unread: true }; }); })).then(function (r) {
    var read = r.filter(function (x) { return !x.unread; }), up = read.filter(function (x) { return !x.down; });
    if (!read.length) { line.textContent = 'The chains did not answer just now, so the bridge\'s state is not shown.'; return; }
    scene.classList.toggle('up', up.length > 0);
    line.replaceChildren();
    var b = document.createElement('b'); b.textContent = up.length ? 'The drawbridge is up.' : 'The drawbridge is down.'; line.append(b, ' ');
    line.append(up.length ? 'No new crossings from ' + up.map(function (x) { return x.name + ' (' + words(x.reason) + ')'; }).join(' or ') + '. Crossings already on their way still settle.'
      : 'Crossings are open both ways' + (read.length === 2 ? ': up to ' + read.map(function (x) { return x.canSend.toLocaleString('en-US') + ' PAI from ' + x.name; }).join(' and ') + ' right now.' : '.'));
  });
})();
