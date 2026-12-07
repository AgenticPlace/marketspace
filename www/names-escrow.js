/* names-escrow.js: names paid through the NameEscrow contract (ens/contracts/src/name_escrow.sol).
 *   - a buyer pays in PAI with two wallet transactions (allow, then request); the request is then pending;
 *   - anyone can read the pending requests, straight from the chain;
 *   - the approver's wallet (the parent name's wallet) accepts a request or rejects it; a rejection refunds in full;
 *   - a requester takes the payment back when nothing was decided for 7 days.
 * No dependencies. Reads go to a public RPC of the escrow's chain; writes go through the browser wallet. */
(function (root) {
  'use strict';
  var RPCS = { 84532: 'https://sepolia.base.org', 8453: 'https://mainnet.base.org' };
  var SEL = { approve: '0x095ea7b3', request: '0x029f5029', pending: '0xe20ccec3', get: '0x9507d39a', approver: '0x141a8dd8', accept: '0x19b05f49', reject: '0xb8adaa11', withdraw: '0x2e1a7d4d' };
  var WAIT = 7 * 24 * 3600;
  var $ = function (id) { return document.getElementById(id); };

  function pad(hex) { hex = String(hex).replace(/^0x/, ''); return ('0'.repeat(64) + hex).slice(-64); }
  function num(n) { return pad(BigInt(n).toString(16)); }
  function str(s) { var h = Array.prototype.map.call(new TextEncoder().encode(s), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); return num(s.length) + h + '0'.repeat((64 - (h.length % 64)) % 64); }
  function word(hex, i) { return hex.substr(2 + 64 * i, 64); }
  function addr(w) { return '0x' + w.slice(24); }
  function chainHex(id) { return '0x' + Number(id).toString(16); }

  function read(e, data) {
    var url = RPCS[e.chainId];
    if (!url) return Promise.reject(new Error('No public RPC is set for chain ' + e.chainId + '.'));
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: e.address, data: data }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.result) throw new Error((j.error && j.error.message) || 'The chain did not answer.'); return j.result; });
  }
  function wallet(method, params) { return root.ethereum.request({ method: method, params: params || [] }); }
  function send(e, from, to, data) { return sendTx(e, from, to, data); }
  /* Before the wallet opens, the transaction is run as a dry run on the public RPC, from the sender's address.
   *   - A transaction that would fail is not sent, and the reason is said in words. Left to itself, a wallet whose
   *     own estimate fails sends with a gas limit taken from the block's (120,000,000 on Base Sepolia), and the chain
   *     refuses any transaction over 16,777,216 with "exceeds max transaction gas limit".
   *   - A transaction that would pass is sent with the measured gas plus half again, never over GAS_CAP.
   * A step that follows another (request after allow) is asked up to three times: the public RPC may answer a moment
   * behind the wallet's. When the RPC cannot be reached, the wallet decides as before. */
  var GAS_CAP = 16000000;
  var WHY = {
    '0x8e20b1f9': 'this wallet does not hold enough of the coin this way to pay needs. Choose another coin, or get the coin first',
    '0x49b204ce': 'a request for this name is already pending',
    '0xda17dbf8': 'this name is already sold',
    '0x6fc70753': 'the escrow does not accept this label',
    '0x73cb018f': 'the owner address is not accepted',
    '0x65f84cc0': 'this wallet is not the approver',
    '0xe39da59e': 'this wallet did not make the request',
    '0x7dc6505a': 'the request is no longer pending',
  };
  function estimate(e, tx) {
    return fetch(RPCS[e.chainId], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_estimateGas', params: [tx] }) }).then(function (r) { return r.json(); });
  }
  function preflight(e, tx) {
    if (!RPCS[e.chainId]) return Promise.resolve();
    var tries = 0;
    return (function once() {
      return estimate(e, tx).then(function (j) {
        if (j.result) { var g = BigInt(j.result) * 3n / 2n; tx.gas = '0x' + (g > BigInt(GAS_CAP) ? BigInt(GAS_CAP) : g).toString(16); return; }
        var er = j.error || {}, data = typeof er.data === 'string' ? er.data.slice(0, 10) : '';
        if (er.code !== 3 && !/revert/i.test(er.message || '')) return; // the RPC did not answer the question: the wallet decides
        if (++tries < 3) return new Promise(function (ok) { setTimeout(ok, 2000); }).then(once);
        var stop = new Error('This step would fail, so it was not sent: ' + (WHY[data] || ('the contract refuses it' + (data ? ' (' + data + ')' : ''))) + '.');
        stop.refused = true; throw stop;
      }, function () { /* the public RPC could not be reached: the wallet decides */ });
    })();
  }
  /* Before step 1: a way to pay that starts by allowing a token needs the wallet to hold that much of it. The first
   * step says which token (its address) and how much (the allowance), so both are read from it and the balance is
   * asked of the chain. Short of it, nothing is sent: an allowance paid for and a request refused helps nobody. */
  function call(e, to, data) {
    return fetch(RPCS[e.chainId], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: to, data: data }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (typeof j.result !== 'string' || j.result.length < 66) throw new Error('no answer'); return j.result; });
  }
  function units(v, d) { var s = v.toString().padStart(d + 1, '0'), w = s.slice(0, s.length - d), f = d ? s.slice(-d).replace(/0+$/, '') : ''; return f ? w + '.' + f.slice(0, 6) : w; }
  function holds(e, from, steps) {
    var st = steps[0];
    if (!RPCS[e.chainId] || steps.length < 2 || !st || String(st.data).slice(0, 10) !== SEL.approve || st.data.length < 138) return Promise.resolve();
    var needs = BigInt('0x' + st.data.slice(74, 138)), token = st.to; // approve(spender, amount): the second word
    return Promise.all([
      call(e, token, '0x70a08231' + pad(from)),
      call(e, token, '0x313ce567').then(function (h) { return Number(BigInt(h)); }, function () { return 18; }),
      call(e, token, '0x95d89b41').then(function (h) { var n = Number(BigInt('0x' + word(h, 1))), s = ''; for (var i = 0; i < n && i < 32; i++) s += String.fromCharCode(parseInt(h.substr(2 + 128 + 2 * i, 2), 16)); return s || 'the token'; }, function () { return 'the token'; }),
    ]).then(function (r) {
      var has = BigInt(r[0]); if (has >= needs) return;
      var stop = new Error('This wallet holds ' + units(has, r[1]) + ' ' + r[2] + ' on this chain, and this way to pay needs ' + units(needs, r[1]) + '. Nothing was sent. Choose another coin, or get ' + r[2] + ' first.');
      stop.refused = true; throw stop;
    }, function () { /* the balance could not be read: the dry run of each step still stands guard */ });
  }
  function sendTx(e, from, to, data, value) {
    var tx = { from: from, to: to, data: data }; if (value && value !== '0x0') tx.value = value;
    return wallet('wallet_switchEthereumChain', [{ chainId: chainHex(e.chainId) }]).then(function () { return preflight(e, tx); }).then(function () { return wallet('eth_sendTransaction', [tx]); }).then(function (hash) {
      return new Promise(function (ok, fail) {
        var tries = 0;
        (function poll() {
          wallet('eth_getTransactionReceipt', [hash]).then(function (rc) {
            if (rc) return rc.status === '0x1' ? ok(hash) : fail(new Error('The transaction was mined but failed; nothing changed.'));
            if (++tries > 90) return fail(new Error('The transaction is not confirmed yet: ' + hash));
            setTimeout(poll, 2000);
          }, fail);
        })();
      });
    });
  }

  /* The buyer: send, in order, the transactions the desk listed for the chosen way to pay. Each is shown by the
   * wallet before it is sent; `say` tells the buyer what each one is. */
  function request(chainId, steps, say) {
    if (!root.ethereum) return Promise.reject(new Error('No browser wallet found.'));
    var esc = { chainId: chainId }, from, last = null;
    return wallet('eth_requestAccounts').then(function (a) {
      from = a[0];
      return holds(esc, from, steps);
    }).then(function () {
      return steps.reduce(function (p, st, i) {
        return p.then(function () {
          if (!/^0x[0-9a-fA-F]*$/.test(st.data)) throw new Error('The desk did not give a transaction for this step.');
          say('Step ' + (i + 1) + ' of ' + steps.length + ': your wallet asks to ' + st.what + '.');
          return wallet('wallet_switchEthereumChain', [{ chainId: chainHex(chainId) }]).then(function () { return sendTx(esc, from, st.to, st.data, st.value); }).then(function (h) { last = h; });
        });
      }, Promise.resolve());
    }).then(function () { return { hash: last, from: from }; });
  }

  function getRequest(e, id) {
    return read(e, SEL.get + num(id)).then(function (r) {
      var t = 1; /* the tuple starts one word in */
      var so = Number(BigInt('0x' + word(r, t + 5))) / 32, len = Number(BigInt('0x' + word(r, t + so)));
      var hex = r.substr(2 + 64 * (t + so + 1), len * 2), label = '';
      for (var i = 0; i < hex.length; i += 2) label += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
      return { id: id, requester: addr(word(r, t)), owner: addr(word(r, t + 1)), amount: BigInt('0x' + word(r, t + 2)), at: Number(BigInt('0x' + word(r, t + 3))), label: label };
    });
  }
  function pending(e) {
    return read(e, SEL.pending).then(function (r) {
      var n = Number(BigInt('0x' + word(r, 1))), ids = [];
      for (var i = 0; i < n; i++) ids.push(Number(BigInt('0x' + word(r, 2 + i))));
      return Promise.all(ids.map(function (id) { return getRequest(e, id); }));
    });
  }

  /* The panel: pending requests, with Accept and Reject for the approver and Take back for a requester after the wait. */
  function panel(offer, opts) {
    var e = offer.escrow, box = $(opts.table), msg = $(opts.msg), me = null, approver = null;
    function say(t, bad) { msg.textContent = t; msg.className = bad ? 'bad' : ''; }
    function cell(tr, text) { var td = document.createElement('td'); td.textContent = text; tr.appendChild(td); return td; }
    function act(label, data, done) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.addEventListener('click', function () {
        b.disabled = true; say('Your wallet asks to confirm: ' + label.toLowerCase() + '.');
        send(e, me, e.address, data).then(function () { say(done); return draw(); }).catch(function (err) { say(err && err.code === 4001 ? 'You declined in the wallet. Nothing changed.' : (err && err.message) || 'It did not go through; nothing changed.', true); b.disabled = false; });
      });
      return b;
    }
    function draw() {
      var tb = box.tBodies[0];
      if (!e || !e.address) { tb.innerHTML = ''; var tr0 = document.createElement('tr'); cell(tr0, 'The escrow for ' + offer.parent + ' is not deployed yet, so there are no requests.'); tb.appendChild(tr0); return Promise.resolve(); }
      return Promise.all([pending(e), read(e, SEL.approver)]).then(function (r) {
        approver = addr(word(r[1], 0)).toLowerCase(); tb.innerHTML = '';
        var isApprover = me && me.toLowerCase() === approver, now = Math.floor(Date.now() / 1000);
        $(opts.who).textContent = 'Requests are decided by ' + approver + (isApprover ? ' (the connected wallet).' : me ? '. The connected wallet is ' + me + ', which can only read.' : '. Connect that wallet to decide.');
        if (!r[0].length) { var tr1 = document.createElement('tr'); cell(tr1, 'No request is pending.'); tb.appendChild(tr1); return; }
        r[0].forEach(function (q) {
          var tr = document.createElement('tr'), name = q.label + '.' + offer.parent;
          cell(tr, name); cell(tr, 'owner ' + q.owner); cell(tr, 'paid by ' + q.requester);
          cell(tr, (Number(q.amount / 10n ** BigInt(e.decimals - 2)) / 100) + ' ' + e.symbol);
          cell(tr, new Date(q.at * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
          var avail = cell(tr, '…'), td = document.createElement('td');
          if (opts.available) opts.available(q.label).then(function (s) { avail.textContent = s; }, function () { avail.textContent = 'availability unknown: check before accepting'; });
          if (isApprover) {
            td.appendChild(act('Accept', SEL.accept + num(q.id), 'Accepted: ' + name + '. The payment went to the payee. The name is registered next.'));
            td.appendChild(document.createTextNode(' '));
            td.appendChild(act('Reject and refund', SEL.reject + num(q.id), 'Rejected: ' + name + '. The whole payment went back to ' + q.requester + '.'));
          } else if (me && me.toLowerCase() === q.requester.toLowerCase() && now >= q.at + WAIT) {
            td.appendChild(act('Take the payment back', SEL.withdraw + num(q.id), 'The payment for ' + name + ' is back in your wallet.'));
          } else if (me && me.toLowerCase() === q.requester.toLowerCase()) td.textContent = 'yours; refundable by you from ' + new Date((q.at + WAIT) * 1000).toISOString().slice(0, 10) + ' if undecided';
          tr.appendChild(td); tb.appendChild(tr);
        });
      }).catch(function (err) { say('The pending requests could not be read: ' + ((err && err.message) || err), true); });
    }
    $(opts.connect).addEventListener('click', function () {
      if (!root.ethereum) { say('No browser wallet found.', true); return; }
      wallet('eth_requestAccounts').then(function (a) { me = a[0]; return draw(); }).catch(function () { say('The wallet was not connected.', true); });
    });
    return { draw: draw };
  }

  root.NameEscrowUI = { request: request, panel: panel, pending: pending };
})(window);
