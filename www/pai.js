/* pai.js: the four live figures on pai.html. Two public RPC reads on Base Sepolia and one Hedera mirror-node read.
 * No wallet, no dependencies. If a chain does not answer, its figure says so instead of showing a stale number. */
(function () {
  'use strict';
  var BASE = 'https://sepolia.base.org', MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1/tokens/0.0.11725983';
  var PAI = '0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3', WELL = '0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d', USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
  var $ = function (id) { return document.getElementById(id); };
  function call(to, data) {
    return fetch(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: to, data: data }, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error || !j.result || j.result === '0x') throw new Error('no answer'); return BigInt(j.result); });
  }
  // a whole-and-fraction string from an integer amount with d decimals, up to 6 places, no float rounding
  function fmt(v, d) {
    var s = v.toString().padStart(d + 1, '0'), whole = s.slice(0, s.length - d), frac = s.slice(s.length - d).slice(0, 6).replace(/0+$/, '');
    return Number(whole).toLocaleString('en-US') + (frac ? '.' + frac : '');
  }
  function put(id, t) { var n = $(id); if (n) n.textContent = t; }
  var ok = function (p) { return p.then(function (v) { return { v: v }; }, function () { return { err: true }; }); };
  Promise.all([
    ok(call(PAI, '0x18160ddd')),                                             // totalSupply()
    ok(call(USDC, '0x70a08231' + WELL.slice(2).toLowerCase().padStart(64, '0'))), // balanceOf(CreditWell)
    ok(fetch(MIRROR).then(function (r) { return r.json(); }).then(function (t) { if (t.total_supply == null) throw new Error('no answer'); return BigInt(t.total_supply); }))
  ]).then(function (r) {
    var base = r[0], usdc = r[1], hbar = r[2];
    put('k-base', base.err ? 'no answer' : fmt(base.v, 18));
    put('k-usdc', usdc.err ? 'no answer' : fmt(usdc.v, 6));
    put('k-hbar', hbar.err ? 'no answer' : fmt(hbar.v, 6));
    if (base.err || usdc.err || hbar.err) { put('k-price', 'not measured'); put('k-back', 'not checked'); put('k-back-l', 'a chain did not answer just now'); return; }
    // everything in PAI's 18 decimals: USDC and hbarPAI have 6
    var held = usdc.v * 10n ** 12n, out = base.v + hbar.v * 10n ** 12n;
    // the measured value of 1 PAI: USDC held ÷ PAI in existence, to 6 places (BigInt, no rounding up)
    var per = out === 0n ? null : held * 1000000n / out, perText = per === null ? '1.000000' : (per / 1000000n) + '.' + String(per % 1000000n).padStart(6, '0');
    put('k-price', perText + ' USDC'); put('k-price-l', out === 0n ? 'behind each PAI (none exists yet; the rate is fixed in the code)' : 'behind each PAI right now: USDC held ÷ PAI in existence');
    if (held === out) { put('k-back', '1 : 1'); put('k-back-l', 'USDC held equals PAI on both chains'); }
    else if (held > out) { put('k-back', '1 : 1'); put('k-back-l', fmt(held - out, 18) + ' PAI is crossing right now (USDC held covers it)'); }
    else { put('k-back', 'short'); put('k-back-l', 'PAI exceeds USDC held by ' + fmt(out - held, 18) + ': this should never happen'); $('k-back').className = 'bad'; }
  });
})();
