/*! DeltaVerse — DVParsecConnect (engine/parsec-connect.js) (PROTOTYPE · .js lane · zero-dep UMD)
 *
 * Parsec Connect — the JSON-RPC 2.0 WebSocket the Parsec wallet exposes on 127.0.0.1:9876
 * (methods: ping · parsec_accounts · parsec_network · parsec_signTransactions; see ~/parsec/parsec-wallet
 * src-tauri/src/parsec_connect/server.rs). Extracted from pages/deployer.html so every caller that used to
 * `invoke('parsec_*')` a Tauri command that never existed can speak to the wallet directly, in the browser
 * AND inside the Tauri shell (no Rust WebSocket dependency: the page owns the socket).
 *
 *   DVParsecConnect.detect() -> Promise<boolean>
 *   DVParsecConnect.rpc(method, params) -> Promise<result>     (one socket per call, 5 s timeout)
 *   DVParsecConnect.accounts() -> Promise<[{address, chain?}]>
 *   DVParsecConnect.signChallenge(address, message) -> Promise<signature>   (parsec_signMessage when the wallet offers it)
 *   DVParsecConnect.URL  = ws://127.0.0.1:9876
 */
(function (global) {
  'use strict';
  var URL = global.PARSEC_WS || 'ws://127.0.0.1:9876';
  var _id = 0;
  function rpc(method, params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var ws; try { ws = new WebSocket(URL); } catch (e) { reject(new Error('Parsec not reachable on 127.0.0.1:9876')); return; }
      var id = ++_id, done = false;
      var t = setTimeout(function () { if (done) return; done = true; try { ws.close(); } catch (_) {} reject(new Error('Parsec wallet not running — unlock the desktop app')); }, timeoutMs || 5000);
      ws.onerror = function () { if (done) return; done = true; clearTimeout(t); reject(new Error('Parsec not reachable — is the wallet unlocked?')); };
      ws.onmessage = function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.id !== id) return;
        done = true; clearTimeout(t); try { ws.close(); } catch (_) {}
        if (m.error) reject(new Error(m.error.message || String(m.error))); else resolve(m.result);
      };
      ws.onopen = function () { ws.send(JSON.stringify({ jsonrpc: '2.0', id: id, method: method, params: params || {} })); };
    });
  }
  function detect() { return rpc('ping', {}, 1500).then(function () { return true; }, function () { return false; }); }
  function accounts() { return rpc('parsec_accounts', {}).then(function (r) { return Array.isArray(r) ? r : [r]; }); }
  function signChallenge(address, message) { return rpc('parsec_signMessage', { address: address, message: message }); }
  var DVParsecConnect = { URL: URL, rpc: rpc, detect: detect, accounts: accounts, signChallenge: signChallenge, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = DVParsecConnect;
  global.DVParsecConnect = DVParsecConnect;
})(typeof window !== 'undefined' ? window : this);
