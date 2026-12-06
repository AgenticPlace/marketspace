/* name-mint.js: the direct mint on the Names page. For the parent named in name-mint.json (bankon.eth) the visitor
 * pays the price and receives the subname in one transaction, from their own wallet, through the NameMint contract
 * (ens/contracts/src/name_mint.sol). The page reads the contract's own quote, dry-runs the mint from the connected
 * address, and only then opens the wallet. No server takes part. Nothing is sent while the config has no address. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var box = $('nm'); if (!box) return;
  var SEL = { quote: '0x088f0dc2', mint: '0x1c351a9d', allowance: '0xdd62ed3e', approve: '0x095ea7b3', balanceOf: '0x70a08231' };
  var ERR = { '0x1cdde67b': 'minting is closed', '0x7b2002ce': 'that name is taken', '0x6fc70753': 'that label is not allowed', '0x73cb018f': 'that owner address cannot be used', '0x0a858f85': 'that label is reserved', '0xc149905d': 'no price is set for that length', '0x788a686f': 'the payment does not equal the price', '0xf499da20': 'the payment did not go through' };
  var J = null, C = null, seq = 0, account = null, last = null, busy = false;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function word(n) { return BigInt(n).toString(16).padStart(64, '0'); }
  function addrWord(a) { return a.toLowerCase().replace(/^0x/, '').padStart(64, '0'); }
  function strTail(s) { var b = new TextEncoder().encode(s), h = ''; for (var i = 0; i < b.length; i++) h += (b[i] < 16 ? '0' : '') + b[i].toString(16); return word(b.length) + h + '0'.repeat((64 - (h.length % 64)) % 64); }
  function encQuote(label) { return SEL.quote + word(32) + strTail(label); }
  function encMint(label, owner) { return SEL.mint + word(64) + addrWord(owner) + strTail(label); }
  var rid = 0;
  function rpc(method, params) {
    return fetch(C.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) { var e = new Error(j.error.message || 'the network refused the call'); e.data = j.error.data; throw e; } return j.result; });
  }
  function amount(units) {
    var d = BigInt(C.decimals), u = BigInt(units), whole = u / (10n ** d), frac = (u % (10n ** d)).toString().padStart(Number(d), '0').replace(/0+$/, '');
    return whole + (frac ? '.' + frac.slice(0, 6) : '') + ' ' + C.symbol;
  }
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }
  function label() { return ($('nd-label').value || '').trim().toLowerCase(); }
  function isParent() { C = null; var p = $('nd-parent').value; (J ? J.mints : []).forEach(function (m) { if (m.parent === p) C = m; }); if (C) $('nm-title').textContent = 'Mint on ' + C.network + ', straight to your wallet'; return !!C; }
  // The desk lists a parent as "not on sale" when its own server cannot sell it. A parent with a live mint contract is
  // on sale here regardless: enable it in the chooser, and open on it unless the link or the visitor chose another.
  var chose = /[?&]parent=/.test(location.search);
  function chooser() {
    var sel = $('nd-parent'), first = null;
    (J ? J.mints : []).forEach(function (m) { if (!m.address) return; for (var i = 0; i < sel.options.length; i++) { var o = sel.options[i]; if (o.value === m.parent) { o.disabled = false; o.textContent = '.' + m.parent + ' (mint now, ' + m.network + ')'; first = first || m.parent; } } });
    if (first && !chose && sel.value !== first) { var live = false; (J.mints).forEach(function (m) { if (m.parent === sel.value && m.address) live = true; }); if (!live) { sel.value = first; sel.dispatchEvent(new Event('change')); } }
  }
  function state(text, cls) { var s = $('nm-state'); s.textContent = text; s.className = 'tag ' + (cls || ''); }
  function say(text, bad) { var m = $('nm-msg'); m.textContent = text; m.className = bad ? 'bad' : 'muted'; }
  function btn(text, on) { var b = $('nm-go'); b.textContent = text; b.disabled = !on; }
  function why(e) { var d = typeof e.data === 'string' ? e.data.slice(0, 10) : ''; return ERR[d] || (e.shortMessage || e.message || String(e)).split('\n')[0]; }

  function draw() {
    box.hidden = !isParent(); var desk = $('desk'); if (desk) desk.classList.toggle('nm-live', !box.hidden && !!C.address); if (box.hidden) return;
    var l = label(), mine = ++seq; last = null; $('nm-out').textContent = '';
    if (!C.address) {
      state('not open yet', 'warn'); btn('Mint on ' + C.network, false);
      say('Minting ' + (l || 'yourname') + '.' + C.parent + ' straight to your wallet on ' + C.network + ' is built and rehearsed on a copy of the chain. It opens when the holder of ' + C.parent + ' deploys the mint contract and approves it. Until then, use the request below: it is held in escrow on Base Sepolia.');
      return;
    }
    if (!l) { state('ready'); btn('Type a name', false); say('Type a name above. The price is read from the contract on ' + C.network + '.'); return; }
    state('reading…'); btn('Checking…', false);
    rpc('eth_call', [{ to: C.address, data: encQuote(l) }, 'latest']).then(function (r) {
      if (mine !== seq) return;
      var h = r.slice(2), w = function (i) { return BigInt('0x' + h.slice(i * 64, i * 64 + 64)); };
      var q = { can: w(0) === 1n, price: w(1), valid: w(2) === 1n, free: w(3) === 1n, reserved: w(4) === 1n, open: w(5) === 1n }; last = { label: l, q: q };
      if (q.can) { state('free · ' + amount(q.price), 'ok'); btn('Mint ' + l + '.' + C.parent + ' for ' + amount(q.price), !busy); say('One payment in ' + C.symbol + ' on ' + C.network + (C.token ? ', after one approval of the exact amount' : '') + '. ' + (C.gets ? C.gets + ' ' : '') + 'The name goes to the owner address above, or to your wallet if that is empty. The page dry-runs the mint before your wallet opens.'); return; }
      state(!q.valid ? 'not a valid label' : !q.free ? 'taken' : q.reserved ? 'reserved' : !q.open ? 'closed' : 'no price set', 'warn'); btn('Mint on ' + C.network, false);
      say(!q.valid ? 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.' : !q.free ? l + '.' + C.parent + ' already exists.' : q.reserved ? 'That label is reserved by the holder of ' + C.parent + '.' : !q.open ? 'The holder of ' + C.parent + ' has closed minting for now.' : 'No price is set for names of this length.', true);
    }).catch(function (e) { if (mine !== seq) return; state('could not read', 'warn'); btn('Mint on ' + C.network, false); say('The contract could not be read on ' + C.network + ' (' + why(e) + '). Try again in a moment.', true); });
  }

  function wallet(method, params) { return window.ethereum.request({ method: method, params: params || [] }); }
  function waitFor(hash) {
    var tries = 0;
    return (function poll() { return rpc('eth_getTransactionReceipt', [hash]).then(function (rc) {
      if (rc) { if (rc.status !== '0x1') throw new Error('the transaction reverted: ' + hash); return rc; }
      if (++tries > 100) throw new Error('no receipt after 5 minutes: look up ' + hash + ' on the explorer');
      return new Promise(function (ok) { setTimeout(ok, 3000); }).then(poll);
    }); })();
  }
  function go() {
    if (!last || !last.q.can || busy) return;
    if (!window.ethereum) { say('No browser wallet was found. Install one, or open this page inside a wallet\'s browser.', true); return; }
    var l = last.label, price = last.q.price, hex = '0x' + C.chainId.toString(16), ownerIn = ($('nd-owner').value || '').trim(), owner;
    if (ownerIn && !/^0x[0-9a-fA-F]{40}$/.test(ownerIn)) { say('For a direct mint the owner must be a 0x address, or leave it empty to use your wallet.', true); return; }
    busy = true; btn('Connecting…', false);
    wallet('eth_requestAccounts').then(function (a) {
      account = a[0]; owner = ownerIn || account;
      return wallet('eth_chainId').then(function (id) { if (id !== hex) return wallet('wallet_switchEthereumChain', [{ chainId: hex }]).catch(function (e) { throw new Error(e && e.code === 4001 ? 'You declined the switch to ' + C.network + '.' : 'Switch your wallet to ' + C.network + ' and press the button again.'); }); });
    }).then(function () {
      if (!C.token) return rpc('eth_getBalance', [account, 'latest']).then(function (b) { if (BigInt(b) < price) throw new Error('This wallet holds ' + amount(BigInt(b)) + ' on ' + C.network + '; the name costs ' + amount(price) + ' plus gas.'); });
      return rpc('eth_call', [{ to: C.token, data: SEL.balanceOf + addrWord(account) }, 'latest']).then(function (b) {
        if (BigInt(b) < price) throw new Error('This wallet holds ' + amount(BigInt(b)) + ' on ' + C.network + '; the name costs ' + amount(price) + '.');
        return rpc('eth_call', [{ to: C.token, data: SEL.allowance + addrWord(account) + addrWord(C.address) }, 'latest']);
      }).then(function (al) {
        if (BigInt(al) >= price) return;
        say('Step 1 of 2: approve exactly ' + amount(price) + ' in your wallet.'); btn('Approve in your wallet…', false);
        return wallet('eth_sendTransaction', [{ from: account, to: C.token, data: SEL.approve + addrWord(C.address) + word(price) }]).then(waitFor);
      });
    }).then(function () {
      var tx = { from: account, to: C.address, data: encMint(l, owner) }; if (!C.token) tx.value = '0x' + price.toString(16);
      say('Dry run from ' + short(account) + '…'); btn('Checking…', false);
      return rpc('eth_call', [tx, 'latest']).catch(function (e) { throw new Error('The dry run failed: ' + why(e) + '. Nothing was sent.'); }).then(function () {
        say('Confirm the mint of ' + l + '.' + C.parent + ' for ' + amount(price) + ' in your wallet.'); btn('Confirm in your wallet…', false);
        return wallet('eth_sendTransaction', [tx]);
      });
    }).then(function (hash) {
      if (!hash) throw new Error('the wallet returned no transaction: nothing was sent');
      say('Sent. Waiting for ' + C.network + ' to include it…'); state('minting…');
      return waitFor(hash).then(function () { return hash; });
    }).then(function (hash) {
      busy = false; state('minted', 'ok'); btn('Minted', false); say('');
      var out = $('nm-out'); out.textContent = '';
      out.appendChild(el('strong', null, l + '.' + C.parent + ' is yours. '));
      [['The transaction', C.explorer + '/tx/' + hash], ['Open it in the ENS app', C.ensApp + l + '.' + C.parent], ['Look it up here', 'ens.html?name=' + l + '.' + C.parent + '&net=' + C.net]].forEach(function (x) { var a = el('a', null, x[0]); a.href = x[1]; if (/^https/.test(x[1])) { a.target = '_blank'; a.rel = 'noopener'; } out.appendChild(a); out.appendChild(document.createTextNode(' · ')); });
      out.removeChild(out.lastChild);
    }).catch(function (e) { busy = false; var m = e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : (e.message || String(e)); draw(); setTimeout(function () { say(m, true); }, 50); });
  }

  var t = null;
  fetch((document.currentScript && document.currentScript.getAttribute('data-config')) || 'name-mint.json').then(function (r) { return r.json(); }).then(function (j) {
    J = j; try { var o = JSON.parse(localStorage.getItem('nameMint') || 'null'); if (o) J.mints.forEach(function (m) { if (m.parent === o.parent) for (var k in o) m[k] = o[k]; }); } catch (e) {}
    new MutationObserver(chooser).observe($('nd-parent'), { childList: true }); chooser();
    $('nd-parent').addEventListener('input', function () { chose = true; });
    $('nd-label').addEventListener('input', function () { clearTimeout(t); t = setTimeout(draw, 450); });
    $('nd-parent').addEventListener('change', draw);
    $('nm-go').addEventListener('click', go);
    draw(); setTimeout(draw, 1500); // the parent select is filled by the desk a moment later
  }).catch(function () { box.hidden = true; });
})();
