/*!
 * DeltaVerse engine — solana-login (DVSolanaLogin: sign in with a Solana wallet, read what it holds).
 *
 * Zero-dependency: no @solana/web3.js. It talks to the wallet the browser already has (Phantom, Solflare,
 * Backpack, or any injected window.solana), to the Parsec desktop wallet through Parsec Connect
 * (engine/parsec-connect.js, ws://127.0.0.1:9876 — load it first; found by DVSolanaLogin.probe()),
 * and to the site's own /solana/ service (server/solana-read.mjs),
 * which does the chain reads the browser is not allowed to make (the public RPC refuses web-page origins).
 *
 * Sign-in is proof of control, nothing more: connect → ask the server for a one-time message → the wallet
 * signs it → the server checks the ed25519 signature → a twelve-hour token is kept in this browser. Nothing
 * is sent on-chain, nothing is spent, and the wallet's keys never leave the wallet.
 *
 *   DVSolanaLogin.wallets()                    → [{ id, label }] detected in this browser
 *   DVSolanaLogin.probe()                      → Promise<wallets()> — also looks for the Parsec desktop wallet
 *   DVSolanaLogin.signIn(id)                   → Promise<{ address, token, exp, wallet }>
 *   DVSolanaLogin.session()                    → the current sign-in or null
 *   DVSolanaLogin.signOut()
 *   DVSolanaLogin.holdings(address)            → Promise<{ sol, tokens[], names[], assets[], readAt }>
 *   DVSolanaLogin.on('change', fn)             → fn(session|null)
 *   DVSolanaLogin.base = 'https://…'           → where /solana/ lives (default: this origin)
 *
 * Prototype lane (.js, UMD). Handles no funds and no keys; a session token is a read credential only.
 */
(function (global) {
  'use strict';
  var KEY = 'dv_solana_v1';
  var B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  var listeners = [];
  var cache = {};

  function b58(bytes) {
    var digits = [0];
    for (var i = 0; i < bytes.length; i++) {
      var carry = bytes[i];
      for (var j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; }
      while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
    }
    var out = '';
    for (var k = 0; k < bytes.length && bytes[k] === 0; k++) out += '1';
    if (k === bytes.length) return out;                          // all zero bytes: only the leading 1s
    for (var d = digits.length - 1; d >= 0; d--) out += B58[digits[d]];
    return out;
  }

  // Parsec, through Parsec Connect: a desktop wallet, not an injected one, so it is found by probe() (a socket
  // ping) and dressed as a provider. Its active account may be Algorand; only a Solana (base58, 32-byte) address counts.
  var parsecUp = false;
  var SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  function parsecProvider() {
    var PC = global.DVParsecConnect; if (!PC) return null;
    var p = { isParsec: true, publicKey: null,
      connect: function () {
        return PC.rpc('parsec_accounts', {}).then(function (r) {
          var list = (r && r.accounts) || (Array.isArray(r) ? r : [r]);
          var a = list.map(function (x) { return x && (x.address || x); }).filter(function (x) { return typeof x === 'string' && SOL_ADDR.test(x); })[0];
          if (!a) throw new Error('Parsec is unlocked, but its active account is not a Solana account. Switch Parsec to a Solana account and try again.');
          p.publicKey = { toBase58: function () { return a; }, toString: function () { return a; } };
          return { publicKey: p.publicKey };
        });
      },
      signMessage: function (bytes) {
        var a = p.publicKey && p.publicKey.toBase58(), text = new TextDecoder().decode(bytes);
        var bin = ''; for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return PC.rpc('parsec_signMessage', { chain: 'solana', address: a, message: text, message_b64: btoa(bin), origin: global.location ? global.location.origin : '' }, 120000)
          .then(function (r) {
            var b64 = r && (r.signature_b64 || r.signature);
            var raw = atob(String(b64 || '')), out = new Uint8Array(raw.length);
            for (var k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k);
            return out;
          }, function (e) {
            if (/unknown method/i.test(e.message || '')) throw new Error('This version of Parsec cannot sign in to websites yet (it has no parsec_signMessage). Use another Solana wallet for now.');
            throw e;
          });
      },
      disconnect: function () { p.publicKey = null; } };
    return p;
  }
  function probe() {
    var PC = global.DVParsecConnect;
    // Parsec is a desktop wallet: a phone never runs it, and asking a phone's browser to open a socket to
    // 127.0.0.1 only buys a local-network permission prompt for nothing
    var touch = global.matchMedia && global.matchMedia('(pointer: coarse)').matches && !global.matchMedia('(any-pointer: fine)').matches;
    if (!PC || touch) return Promise.resolve(DV.wallets());
    return PC.detect().then(function (up) { parsecUp = !!up; return DV.wallets(); });
  }

  // the wallets an ordinary browser may have injected, best-known first
  function detect() {
    var w = [], seen = [];
    function add(id, label, p) { if (p && seen.indexOf(p) < 0 && typeof p.connect === 'function') { seen.push(p); w.push({ id: id, label: label, provider: p }); } }
    add('phantom', 'Phantom', global.phantom && global.phantom.solana);
    add('solflare', 'Solflare', global.solflare);
    add('backpack', 'Backpack', global.backpack && (global.backpack.solana || global.backpack));
    if (global.solana && seen.indexOf(global.solana) < 0) add('solana', global.solana.isPhantom ? 'Phantom' : 'Solana wallet', global.solana);
    if (parsecUp) add('parsec', 'Parsec', parsecProvider());
    return w;
  }
  function pubkeyOf(p, r) {
    var k = (r && r.publicKey) || p.publicKey;
    if (!k) return null;
    return typeof k === 'string' ? k : (k.toBase58 ? k.toBase58() : String(k));
  }

  function store(s) { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) {} }
  function session() {
    var s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (s && s.exp && s.exp > Date.now() && s.address && s.token) return s;
    if (s) store(null);
    return null;
  }
  function emit() { var s = session(); listeners.forEach(function (fn) { try { fn(s); } catch (e) {} }); }

  function api(path, opts) {
    return fetch((DV.base || '') + '/solana' + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ('The DeltaVerse server answered ' + r.status + '.'));
        return j;
      });
    });
  }

  function signIn(id) {
    var found = detect().filter(function (x) { return x.id === id; })[0] || detect()[0];
    if (!found) return Promise.reject(new Error('No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, then reload.'));
    var p = found.provider, address;
    return Promise.resolve(p.connect()).then(function (r) {
      address = pubkeyOf(p, r);
      if (!address) throw new Error('The wallet connected but did not share an address.');
      return api('/nonce?address=' + encodeURIComponent(address));
    }).then(function (n) {
      if (typeof p.signMessage !== 'function') throw new Error(found.label + ' cannot sign messages here.');
      var bytes = new TextEncoder().encode(n.message);
      return Promise.resolve(p.signMessage(bytes, 'utf8')).then(function (res) {
        var sig = res && res.signature ? res.signature : res;
        if (!sig || sig.length !== 64) throw new Error('The wallet did not return a signature.');
        return api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ address: address, nonce: n.nonce, signature: b58(sig) }) });
      });
    }).then(function (v) {
      var s = { address: v.address, token: v.token, exp: v.exp, wallet: found.label };
      store(s); emit(); return s;
    });
  }

  function signOut() {
    var s = session(); store(null);
    detect().forEach(function (w) { try { if (w.provider.disconnect) w.provider.disconnect(); } catch (e) {} });
    if (s) delete cache[s.address];
    emit();
  }

  function holdings(address, fresh) {
    var c = cache[address];
    if (!fresh && c && c.at > Date.now() - 60000) return Promise.resolve(c.data);
    return api('/holdings?address=' + encodeURIComponent(address)).then(function (d) { cache[address] = { at: Date.now(), data: d }; return d; });
  }

  var DV = {
    base: '',
    wallets: function () { return detect().map(function (w) { return { id: w.id, label: w.label }; }); },
    probe: probe,
    signIn: signIn, signOut: signOut, session: session, holdings: holdings,
    cached: function (address) { var c = cache[address]; return c ? c.data : null; },
    on: function (ev, fn) { if (ev === 'change') listeners.push(fn); return this; },
    b58: b58, version: '1.1.0'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = DV;
  global.DVSolanaLogin = DV;
})(typeof window !== 'undefined' ? window : this);
