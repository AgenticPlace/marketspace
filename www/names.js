/* names.js: the name desk's page. Talks to the agent's desk (agent/src/server.ts: /names, /names/quote, /names/claim/<product>,
 * /names/orders) and pays a claim over x402 with a browser wallet: one EIP-3009 USDC authorisation on Base Sepolia, which the
 * desk's facilitator settles. No dependencies, nothing loaded from another site. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var meta = document.querySelector('meta[name="name-desk"]');
  // the page on this machine talks to the desk on this machine; the published page talks to the hosted desk (the meta tag)
  var LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  var DESK = ((function () { try { return localStorage.getItem('nameDesk'); } catch (e) { return null; } })() || (LOCAL ? 'http://127.0.0.1:8402' : (meta && meta.content)) || '').replace(/\/$/, '');
  var BASE = 'eip155:84532', BASE_HEX = '0x14a34';
  var quote = null, busy = false, offers = [], escrowPanel = null;
  function parent() { return $('nd-parent').value; }
  function offerNote() {
    var lines = offers.map(function (o) { return o.parent + ': names are on ' + o.network + (o.onSale ? '' : '. ' + (o.note || 'Not on sale yet.')); });
    $('nd-offer-note').textContent = lines.join(' · ');
  }

  function say(text, bad) { var m = $('nd-msg'); m.textContent = text; m.className = bad ? 'bad' : ''; }
  function button(label, on) { var b = $('nd-pay'); b.textContent = label; b.disabled = !on; }
  function usdc(units) { return (Number(units) / 1e6).toFixed(2) + ' USDC'; }
  function hbar(tiny) { return (Number(tiny) / 1e8).toString() + ' HBAR'; }
  function priceOn(prices, net) { for (var i = 0; i < prices.length; i++) if (prices[i].network.indexOf(net) === 0) return prices[i]; return null; }
  function get(path) { return fetch(DESK + path).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; }); }); }
  function cell(row, text) { var td = document.createElement('td'); td.textContent = text; row.appendChild(td); return td; }

  function deskDown() {
    say('The name desk is not answering at ' + DESK + '. It runs with the agent (see "For an agent" below); nothing can be bought until it is up.', true);
    button('Desk unavailable', false);
    $('nd-prices').tBodies[0].innerHTML = '<tr><td colspan="3">The desk is not answering, so there are no prices to show.</td></tr>';
    $('nd-orders').tBodies[0].innerHTML = '<tr><td>The desk is not answering.</td></tr>';
  }

  function loadPrices() {
    return get('/names').then(function (r) {
      if (!r.ok) throw new Error('closed');
      var sel = $('nd-parent'); sel.innerHTML = ''; offers = r.body.offers || [];
      offers.forEach(function (o) { var op = document.createElement('option'); op.value = o.parent; op.textContent = '.' + o.parent + (o.onSale ? '' : ' (not on sale yet)'); op.disabled = !o.onSale; sel.appendChild(op); });
      offerNote();
      var eo = offers.filter(function (o) { return o.escrow; })[0], et = $('nd-escrow-prices').tBodies[0];
      if (eo) {
        et.innerHTML = ''; var from = eo.minLength || 1;
        eo.escrow.prices.forEach(function (p) { var tr2 = document.createElement('tr'); cell(tr2, p.maxLength ? (from === p.maxLength ? from + ' characters' : from + ' to ' + p.maxLength + ' characters') : from + ' or more characters'); cell(tr2, p.amount + ' ' + eo.escrow.symbol + ' (' + p.amount + ' USD)'); tr2.firstChild.textContent = tr2.firstChild.textContent.replace(/^1 characters/, '1 character'); et.appendChild(tr2); from = (p.maxLength || from) + 1; });
        $('nd-escrow-title').textContent = 'yourname.' + eo.parent + ': ' + (eo.term || 'paid once');
        if (window.NameEscrowUI && !escrowPanel) {
          escrowPanel = window.NameEscrowUI.panel(eo, { table: 'nd-pending', msg: 'nd-pending-msg', who: 'nd-pending-who', connect: 'nd-connect',
            available: function (label) { return get('/names/search?parent=' + encodeURIComponent(eo.parent) + '&q=' + encodeURIComponent(label)).then(function (r) { var x = (r.body.results || [])[0]; return x && x.label === label ? 'on ' + eo.network + ': ' + (WORDS[x.status] || x.status) : 'availability unknown: check before accepting'; }); } });
          escrowPanel.draw();
        }
      }
      var tb = $('nd-prices').tBodies[0]; tb.innerHTML = '';
      var prev = r.body.minLength;
      r.body.tiers.forEach(function (t) {
        var tr = document.createElement('tr');
        cell(tr, t.maxLength ? (prev === t.maxLength ? prev + ' characters' : prev + ' to ' + t.maxLength + ' characters') : prev + ' or more characters');
        var u = priceOn(t.prices, 'eip155'), h = priceOn(t.prices, 'hedera');
        cell(tr, u ? usdc(u.amount) : 'not offered'); cell(tr, h ? hbar(h.amount) : 'not offered');
        tb.appendChild(tr); prev = (t.maxLength || prev) + 1;
      });
      drawFree(r.body.free); drawPicks(r.body.live || []);
      $('nd-desk-note').textContent = 'Desk: ' + DESK + (r.body.mode && r.body.mode !== 'normal' ? ' · prices are currently ' + r.body.mode : '');
    });
  }

  function loadOrders() {
    return get('/names/orders').then(function (r) {
      var tb = $('nd-orders').tBodies[0]; tb.innerHTML = '';
      var list = (r.body.orders || []).slice().reverse();
      if (!list.length) { var tr = document.createElement('tr'); cell(tr, 'No name has been paid for yet.'); tb.appendChild(tr); return; }
      list.forEach(function (o) { var tr = document.createElement('tr'); cell(tr, o.name); cell(tr, 'owner ' + o.owner); cell(tr, new Date(o.ts).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'); cell(tr, o.tx ? 'payment ' + o.tx : ''); tb.appendChild(tr); });
    });
  }

  // The answer under the field: one row per fact, so one typed word gives the whole picture before any button.
  function answer(rows, steps) {
    var box = $('nd-answer'); if (!box) return; box.innerHTML = '';
    if (!rows) return;
    var dl = document.createElement('dl'); dl.className = 'nd-facts';
    rows.forEach(function (r) { if (!r[1]) return; var dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = r[0]; dd.textContent = r[1]; dl.append(dt, dd); });
    box.append(dl);
    if (steps && steps.length) { var ol = document.createElement('ol'); ol.className = 'nd-next'; steps.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ol.append(li); }); box.append(ol); }
  }
  var checkSeq = 0, typing = null;
  function check() {
    var mine = ++checkSeq;
    quote = null; $('nd-coin').hidden = true;
    var label = $('nd-label').value.trim().toLowerCase(); $('nd-label').value = label;
    if (!label) { say('Type the name you want.', true); button('Check a name first', false); answer(null); $('nd-results').tBodies[0].innerHTML = ''; return; }
    say('Checking ' + label + '…');
    search(label);
    get('/names/quote?parent=' + encodeURIComponent(parent()) + '&label=' + encodeURIComponent(label)).then(function (r) {
      if (mine !== checkSeq) return; // a newer keystroke has asked again
      if (!r.ok) { say(r.body.error || 'The desk refused this name.', true); button('Check a name first', false); answer([['Name', label + '.' + parent()], ['Answer', r.body.error || 'The desk refused this name.']]); return; }
      quote = r.body;
      var opts = (quote.pay && quote.pay.options) || [];
      answer([
        ['Name', quote.name], ['Status', quote.available === false ? 'not available' : 'available'],
        ['Price', quote.price ? quote.price.amount + ' ' + quote.price.token + ' on ' + quote.price.network : (quote.prices || []).map(function (x) { return pretty(x.amount + ' ' + x.network); }).join(' or ')],
        ['Term', quote.term || 'paid once'],
        ['Pay with', opts.length ? opts.map(function (o) { return o.unavailable ? o.coin + ' (not built)' : o.amount + ' ' + o.coin + ' in ' + (o.steps || []).length + ' wallet step' + ((o.steps || []).length === 1 ? '' : 's'); }).join(' · ') : 'USDC on Base Sepolia or HBAR on Hedera testnet, over x402'],
        ['Owner', $('nd-owner').value.trim() || 'your connected wallet']
      ], quote.pay && quote.pay.how === 'escrow'
        ? ['Press "Pay and request". Your wallet opens on Base Sepolia and shows each step before you approve it.', 'The payment is held by the escrow contract, not by us.', "bankon.eth's wallet accepts or rejects the request. Rejected, or not answered in 7 days, you take the payment back.", 'Accepted names are not registered on Ethereum yet: that last step is not live.']
        : ['Press the pay button and sign one USDC authorisation. No transaction is sent from your wallet.', 'The desk registers the name on Sepolia and it appears under "Names sold" below.']);
      if (quote.pay && quote.pay.how === 'escrow') {
        say(quote.name + ' is available. It costs ' + quote.price.amount + ' ' + quote.price.token + ', ' + (quote.term || 'paid once') + '. The payment waits in the escrow until ' + offerOf(parent()).parent + "'s wallet accepts or rejects the request.");
        var sel = $('nd-coin'); sel.innerHTML = '';
        (quote.pay.options || []).forEach(function (o) { var op = document.createElement('option'); op.value = o.coin; op.disabled = !!o.unavailable; op.textContent = o.unavailable ? o.coin + ' (' + o.unavailable + ')' : 'Pay ' + o.amount + ' ' + o.coin + (o.note ? ' · ' + o.note : ''); sel.appendChild(op); });
        sel.hidden = false;
        button(window.ethereum ? 'Pay and request ' + quote.name : 'No browser wallet found: pay as an agent, below', !!window.ethereum);
        curl(label); return;
      }
      var u = priceOn(quote.prices, 'eip155'), h = priceOn(quote.prices, 'hedera');
      say(quote.name + ' is available. It costs ' + [u && usdc(u.amount), h && hbar(h.amount)].filter(Boolean).join(' or ') + '.');
      if (!window.ethereum) button('No browser wallet found: pay as an agent, below', false);
      else if (!u) button('This desk takes HBAR only: pay as an agent, below', false);
      else button('Pay ' + usdc(u.amount) + ' and order ' + quote.name, true);
      curl(label);
    }).catch(deskDown);
  }

  function offerOf(p) { for (var i = 0; i < offers.length; i++) if (offers[i].parent === p) return offers[i]; return {}; }
  var WORDS = { available: 'available', registered: 'already registered', ordered: 'already ordered', reserved: 'kept back, not sold', 'not valid': 'not a valid name here', unknown: 'could not be checked' };
  function search(q) {
    var tb = $('nd-results').tBodies[0];
    get('/names/search?parent=' + encodeURIComponent(parent()) + '&q=' + encodeURIComponent(q)).then(function (r) {
      tb.innerHTML = '';
      (r.body.results || []).forEach(function (x) {
        var tr = document.createElement('tr'); cell(tr, x.name); cell(tr, WORDS[x.status] || x.status); cell(tr, x.status === 'available' ? pretty(x.price) : '');
        var td = document.createElement('td');
        if (x.status === 'available' && x.label !== $('nd-label').value) { var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Choose'; b.addEventListener('click', function () { $('nd-label').value = x.label; check(); }); td.appendChild(b); }
        tr.appendChild(td); tb.appendChild(tr);
      });
    }).catch(function () { tb.innerHTML = ''; });
  }
  function pretty(p) { return String(p || '').replace(/(\d+) eip155:\d+/, function (m, n) { return usdc(n); }).replace(/(\d+) hedera:\w+/, function (m, n) { return hbar(n); }); }

  function payEscrow() {
    busy = true; button('Working…', false);
    var q = quote;
    var coin = $('nd-coin').value, owner = $('nd-owner').value.trim(), label = q.name.split('.')[0];
    rpc('eth_requestAccounts').then(function (a) {
      if (!owner) { owner = a[0]; $('nd-owner').value = owner; }
      // The desk builds the transactions for this owner and this way to pay; an ENS name as owner is resolved there.
      return get('/names/quote?parent=' + encodeURIComponent(parent()) + '&label=' + encodeURIComponent(label) + '&owner=' + encodeURIComponent(owner));
    }).then(function (r) {
      if (!r.ok) throw new Error(r.body.error || 'The desk refused this request.');
      var opt = (r.body.pay.options || []).filter(function (o) { return o.coin === coin && !o.unavailable; })[0];
      if (!opt) throw new Error('Paying in ' + coin + ' is not available right now.');
      return window.NameEscrowUI.request(r.body.price.chainId, opt.steps, say);
    }).then(function (r) {
      r.owner = owner;
      say('Requested. ' + q.name + ' for ' + r.owner + ' is pending: ' + q.price.amount + ' ' + q.price.token + ' is held by the escrow until the request is accepted or rejected. A rejection returns all of it.');
      quote = null; button('Check a name first', false); if (escrowPanel) escrowPanel.draw();
    }).catch(function (e) {
      say(e && e.code === 4001 ? 'You declined in the wallet. Nothing more was paid.' : (e && e.message) || 'Something went wrong.', true);
      if (quote) button('Pay and request ' + q.name, true);
    }).then(function () { busy = false; });
  }

  function curl(label) {
    var o = $('nd-owner').value.trim() || '0xYOUR_ADDRESS', p = quote ? quote.product : 'name5';
    $('nd-curl').textContent =
      '# what is sold, and one name\ncurl ' + DESK + '/names\ncurl "' + DESK + '/names/quote?parent=' + parent() + '&label=' + (label || 'yourname') + '"\n\n' +
      '# the claim: 402 with the price in the payment-required header until it is paid\ncurl -i "' + DESK + '/names/claim/' + p + '?parent=' + parent() + '&label=' + (label || 'yourname') + '&owner=' + o + '"\n\n' +
      '# from this repository, with no key\ncd agent && node --import tsx src/tools/names.ts quote ' + (label || 'yourname') + ' ' + o;
  }

  function b64(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
  function unb64(s) { return JSON.parse(decodeURIComponent(escape(atob(s)))); }
  function rpc(method, params) { return window.ethereum.request({ method: method, params: params || [] }); }

  function pay() {
    if (busy || !quote) return;
    if (quote.pay && quote.pay.how === 'escrow') return payEscrow();
    var owner = $('nd-owner').value.trim(), account, req, url;
    busy = true; button('Working…', false);
    rpc('eth_requestAccounts').then(function (a) {
      account = a[0];
      if (!owner) { owner = account; $('nd-owner').value = owner; }
      return owner.indexOf('.') < 0 ? null : get('/ens/resolve?name=' + encodeURIComponent(owner));
    }).then(function (r) {
      if (r) { if (!r.ok || !r.body.address) throw new Error((r.body && r.body.error) || owner + ' has no address record.'); owner = r.body.address; }
      if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) throw new Error('The owner must be a 0x address or an ENS name.');
      url = DESK + '/names/claim/' + quote.product + '?parent=' + encodeURIComponent(parent()) + '&label=' + encodeURIComponent(quote.name.split('.')[0]) + '&owner=' + owner;
      say('Asking the desk for the price…');
      return fetch(url);
    }).then(function (r) {
      if (r.status !== 402) return r.json().then(function (j) { throw new Error(j.error || 'The desk did not ask for payment (HTTP ' + r.status + ').'); });
      var h = r.headers.get('payment-required');
      if (!h) throw new Error('The desk asked for payment but the price could not be read.');
      req = unb64(h);
      var acc = null; req.accepts.forEach(function (a) { if (a.network === BASE && a.scheme === 'exact') acc = a; });
      if (!acc || !acc.extra || !acc.extra.name) throw new Error('This desk does not take USDC on Base Sepolia. Pay as an agent, below.');
      req.acc = acc;
      return rpc('wallet_switchEthereumChain', [{ chainId: BASE_HEX }]);
    }).then(function () {
      var a = req.acc, nonce = '0x' + Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(32)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      var auth = { from: account, to: a.payTo, value: String(a.amount), validAfter: '0', validBefore: String(Math.floor(Date.now() / 1000) + (a.maxTimeoutSeconds || 300)), nonce: nonce };
      req.auth = auth;
      say('Your wallet shows one USDC authorisation: ' + usdc(a.amount) + ' to ' + a.payTo + ' for ' + quote.name + ', owner ' + owner + '.');
      return rpc('eth_signTypedData_v4', [account, JSON.stringify({
        types: {
          EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
          TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }]
        },
        primaryType: 'TransferWithAuthorization',
        domain: { name: a.extra.name, version: a.extra.version, chainId: 84532, verifyingContract: a.asset },
        message: auth
      })]);
    }).then(function (signature) {
      say('Paying and recording the order…');
      return fetch(url, { headers: { 'payment-signature': b64({ x402Version: 2, resource: req.resource, accepted: req.acc, payload: { authorization: req.auth, signature: signature } }) } });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 200) { say('Paid. ' + (j.ordered || quote.name) + ' is ordered for ' + owner + '. The desk registers it next; it is listed under Paid orders.'); quote = null; button('Check a name first', false); return loadOrders(); }
        if (r.status === 402) throw new Error('The payment was not accepted. Check that this wallet holds enough test USDC on Base Sepolia; nothing was taken.');
        throw new Error(j.error || 'The desk refused the order (HTTP ' + r.status + ').');
      });
    }).catch(function (e) {
      say(e && e.code === 4001 ? 'You declined in the wallet. Nothing was paid.' : (e && e.message) || 'Something went wrong; nothing was paid.', true);
      if (quote) check();
    }).then(function () { busy = false; });
  }

  // ── the free tier ─────────────────────────────────────────────────────────────────────────────────────────
  var free = null;
  function freeSay(text, bad) { var m = $('nd-free-msg'); m.textContent = text; m.className = bad ? 'bad' : ''; }
  function drawFree(f) {
    free = f || null; var b = $('nd-free-go');
    if (!free) { b.textContent = 'Not offered by this desk'; b.disabled = true; return; }
    $('nd-free-parent').textContent = '.' + free.parent;
    $('nd-free-label').placeholder = new Array(free.minLength + 1).join('a').replace(/a/g, function (c, i) { return 'yourname01xyzabcdefgh'.charAt(i) || 'a'; });
    if (!free.open) { b.textContent = 'Not open yet'; b.disabled = true; freeSay('Free names are built and rehearsed, and not switched on at this desk yet.'); return; }
    b.textContent = 'Claim free name'; b.disabled = false;
  }
  function claimFree() {
    if (!free || !free.open) return;
    var label = $('nd-free-label').value.trim().toLowerCase(), owner = $('nd-free-owner').value.trim(); $('nd-free-label').value = label;
    if (!/^[a-z0-9]+$/.test(label) || label.length < free.minLength) { freeSay('A free name has ' + free.minLength + ' or more characters: letters a to z and digits only. Shorter names are paid.', true); return; }
    if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) { freeSay('Give the 0x address the name should point at.', true); return; }
    freeSay('Claiming ' + label + '.' + free.parent + '…');
    fetch(DESK + '/names/free/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: label, owner: owner }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
      .then(function (r) {
        if (!r.ok) { freeSay(r.body.error || 'The desk refused this name.', true); return; }
        freeSay(r.body.name + ' is yours and points at ' + r.body.owner + '. It resolves now.');
        $('nd-look').value = r.body.name; lookUp();
      }).catch(function () { freeSay('The desk is not answering.', true); });
  }
  $('nd-free-go').addEventListener('click', claimFree);

  // ── look up a name ────────────────────────────────────────────────────────────────────────────────────────
  function lookSay(text, bad) { var m = $('nd-look-msg'); m.textContent = text; m.className = bad ? 'bad' : ''; }
  function drawPicks(list) {
    var box = $('nd-picks'); box.innerHTML = '';
    list.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = x.name;
      b.addEventListener('click', function () { $('nd-look').value = x.name; $('nd-look-net').value = x.network || 'sepolia'; lookUp(); });
      box.appendChild(b);
    });
  }
  function row(tb, k, v, href) {
    if (!v) return; var tr = document.createElement('tr'); cell(tr, k); var td = document.createElement('td');
    if (href && /^https:\/\//.test(v)) { var a = document.createElement('a'); a.href = v; a.rel = 'noopener noreferrer'; a.target = '_blank'; a.textContent = v; td.appendChild(a); } else td.textContent = v;
    tr.appendChild(td); tb.appendChild(tr);
  }
  // The agent-context record is Markdown written for other agents; a person gets its first paragraph, unmarked.
  function summary(md) {
    var paras = String(md || '').split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x && x.charAt(0) !== '#'; });
    var t = (paras[0] || '').replace(/[`*_]/g, '').replace(/\s+/g, ' ');
    return t.length > 320 ? t.slice(0, 320) + '…' : t;
  }
  function lookUp() {
    var name = $('nd-look').value.trim().toLowerCase(), net = $('nd-look-net').value;
    if (!name) { lookSay('Type a name, or pick one below.', true); return; }
    if (name.indexOf('.') < 0) { name += '.bankon.eth'; $('nd-look').value = name; }
    lookSay('Reading ' + name + ' on ' + (net === 'mainnet' ? 'Ethereum' : 'Sepolia') + '…'); $('nd-card').hidden = true;
    get('/ens/profile?network=' + net + '&name=' + encodeURIComponent(name)).then(function (r) {
      if (!r.ok) { lookSay(r.body.error || 'That name could not be read.', true); return; }
      var p = r.body, any = p.address || p.alias || p.description || p.avatar || p.context;
      if (!any) { lookSay(p.name + ' has no address and no records on ' + (net === 'mainnet' ? 'Ethereum' : 'Sepolia') + '. It may not be registered.', true); return; }
      lookSay('');
      $('nd-card-alias').textContent = p.alias || p.name; $('nd-card-name').textContent = p.alias ? p.name : '';
      $('nd-card-desc').textContent = p.description || '';
      var img = $('nd-card-img');
      if (p.avatar && /^https:\/\//.test(p.avatar)) { img.src = p.avatar; img.alt = 'Avatar of ' + p.name; img.hidden = false; img.onerror = function () { img.hidden = true; }; } else { img.hidden = true; img.removeAttribute('src'); }
      var tb = $('nd-card-rows').tBodies[0]; tb.innerHTML = '';
      row(tb, 'Address', p.address || 'none set');
      row(tb, 'Website', p.url, true);
      row(tb, 'Web', p.endpoints && p.endpoints.web, true); row(tb, 'MCP', p.endpoints && p.endpoints.mcp, true); row(tb, 'A2A', p.endpoints && p.endpoints.a2a, true);
      row(tb, 'What it does', summary(p.context));
      $('nd-card').hidden = false;
    }).catch(function () { lookSay('The desk is not answering, so names cannot be looked up here.', true); });
  }
  $('nd-look-go').addEventListener('click', lookUp);
  $('nd-look').addEventListener('keydown', function (e) { if (e.key === 'Enter') lookUp(); });

  $('nd-check').addEventListener('click', check);
  // typing answers by itself: no button needed
  $('nd-label').addEventListener('input', function () { clearTimeout(typing); typing = setTimeout(check, 500); });
  $('nd-label').addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
  $('nd-label').addEventListener('input', function () { quote = null; button('Check a name first', false); });
  $('nd-parent').addEventListener('change', function () { quote = null; button('Check a name first', false); curl($('nd-label').value.trim()); });
  $('nd-owner').addEventListener('input', function () { curl($('nd-label').value.trim()); $('nd-owner-note').textContent = ''; });
  // An ENS name typed as the owner is resolved (on Ethereum mainnet) and shown, so the buyer sees who will own the name.
  $('nd-owner').addEventListener('change', function () {
    var v = $('nd-owner').value.trim(), note = $('nd-owner-note');
    if (v.indexOf('.') < 0) { note.textContent = ''; return; }
    note.textContent = 'Looking up ' + v + '…';
    get('/ens/resolve?name=' + encodeURIComponent(v)).then(function (r) {
      if ($('nd-owner').value.trim() !== v) return;
      note.textContent = r.ok && r.body.address ? r.body.name + ' is ' + r.body.address + ' (Ethereum mainnet). The name will be registered to that address.' : (r.body.error || v + ' has no address record, so it cannot be an owner.');
    }).catch(function () { note.textContent = 'The name could not be looked up: the desk is not answering.'; });
  });
  $('nd-pay').addEventListener('click', pay);
  curl('');
  loadPrices().then(loadOrders).catch(deskDown).then(function () {
    // names.html?parent=bankon.eth&label=word (the search bar's link) opens checked, with the pay button ready
    var q = new URLSearchParams(location.search), label = q.get('label'), par = q.get('parent');
    if (!label) { // no name given: start on the offer this desk can sell today
      var sel0 = $('nd-parent'), cur = offerOf(sel0.value), live = offers.filter(function (o) { return o.onSale; })[0];
      var so = sel0.options[sel0.selectedIndex]; // a parent the mint panel enabled (name-mint.js) stays chosen
      if (live && !cur.onSale && live.parent !== sel0.value && (!so || so.disabled)) { sel0.value = live.parent; sel0.dispatchEvent(new Event('change')); }
      return;
    }
    if (par && Array.prototype.some.call($('nd-parent').options, function (o) { return o.value === par; })) { $('nd-parent').value = par; $('nd-parent').dispatchEvent(new Event('change')); }
    $('nd-label').value = label; $('nd-check').click(); $('nd-label').scrollIntoView({ block: 'center' });
    setTimeout(function () { if ($('nd-pay').disabled && $('nd-label').value === label) $('nd-check').click(); }, 8000); // one more try if the registry was slow
  });
})();
