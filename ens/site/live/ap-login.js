/* ap-login.js: the AgenticPlace sign-in widget, shared by every page in www/. New work, 2026-12-03.
 *
 * The browser half of login333 (agent/src/login333.ts, ported from BANKON's ~/login333): the server writes the
 * EIP-4361 message and keeps it, the wallet signs it with personal_sign (free, nothing sent on chain), the server
 * checks the signature and answers with a session and what the wallet is RECOGNISED as from its holdings
 * (agent/recognition.json: bankon.eth from ENS, SCIEN·TIFIC and LUV grants, the iNFT / ERC-8004 / THOT on Hedera,
 * the governed account's roles, the MASTERMIND lineage) on AgenticPlace's ladder (privilege-tiers.json).
 *
 * Zero dependencies, in-house. Ways in, all ending in the same server-written message:
 *   - browser wallets, found through EIP-6963 (personal_sign);
 *   - "any wallet or tool": pick one of the chains AgenticPlace services (GET /chains: EVM chains, and native Hedera
 *     accounts 0.0.N), copy the message, sign it anywhere (a wallet's Sign Message screen, a hardware wallet, Parsec,
 *     cast), paste the signature. The server's module checks it (agent/src/login333-modules/);
 *   - WalletConnect only if a Reown project ID is set (<meta name="walletconnect-project-id">); hidden otherwise.
 *
 *   <meta name="login333" content="https://…/login333">   the server; default: the agent server for the live site
 *                                                          (HOSTED), http://127.0.0.1:8333/login333 when the page is
 *                                                          local, same-origin /login333 anywhere else
 *   <div id="ap-login"></div>  <script src="ap-login.js"></script>
 *   document.addEventListener('aplogin', (e) => e.detail)  → { address, rung, recognized, errors, destination, token, provider, fresh } | null
 *   (destination: where the server would send this wallet next; fresh: true only right after a new signature)
 *   APLogin.state()  APLogin.provider()  APLogin.signOut()  APLogin.cleanExit()
 *   APLogin.open(slot, button)  APLogin.close()   the same wallet panel, under a page's own button instead of the header's
 *   (a third argument { title, note } gives the page's own words for the top of the wallet list)
 */
(function (root) {
  'use strict';
  var KEY = 'aplogin.session.v1';
  var WC_MODULE = 'https://esm.sh/@walletconnect/ethereum-provider@2.26.1';
  var meta = function (n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content.trim() : ''; };
  var local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  var HOSTED = { 'agenticplace.pythai.net': 'https://agents.agenticplace.pythai.net/login333' }; // the static site has no server of its own
  var BASE = (meta('login333') || (local ? 'http://127.0.0.1:8333/login333' : HOSTED[location.hostname] || location.origin + '/login333')).replace(/\/+$/, '');
  var HERE = (document.currentScript && document.currentScript.src || location.href).replace(/[^\/]*([?#].*)?$/, ''), HOLDINGS = 'ap-holdings.js?v=6bc6860dd2'; // the holdings viewer, loaded when a card is opened
  var wallets = new Map(), current = null, provider = null, ui = null;

  function el(tag, attrs) {
    var n = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') n.className = v; else if (k === 'on') Object.keys(v).forEach(function (e) { n.addEventListener(e, v[e]); });
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v);
    });
    kids.flat(Infinity).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : String(c)); });
    return n;
  }
  var short = function (a) { return a.slice(0, 6) + '…' + a.slice(-4); };
  function hexUtf8(s) { return '0x' + Array.prototype.map.call(new TextEncoder().encode(s), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function api(path, init) {
    var stop = new AbortController(), late = setTimeout(function () { stop.abort(); }, 25000); // a server that never answers is a server that did not answer
    return fetch(BASE + path, Object.assign({ signal: stop.signal }, init)).finally(function () { clearTimeout(late); }).catch(function () {
      // the browser gives no reason: the server is down, or it does not allow this page to call it
      var e = new Error('the sign-in server (' + BASE.replace(/^https?:\/\//, '') + ') did not answer this page. Signing in is optional; a wallet can still connect on the page');
      e.noServer = true; throw e;
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        var e = new Error(j.error || ('the sign-in server answered ' + r.status)); e.status = r.status;
        if (!j.error) e.noServer = true;   // no JSON error: this host has no sign-in server (a plain 404 page)
        throw e;
      });
    });
  }
  // The sign-in is kept for this tab only (sessionStorage): it goes when the tab or the browser is closed. What an
  // earlier version kept for good (localStorage) is removed.
  try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
  function save(s) { try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function emit(fresh) { document.dispatchEvent(new CustomEvent('aplogin', { detail: current ? Object.assign({ provider: provider, fresh: !!fresh }, current) : null })); render(); }

  // ---- EIP-6963 discovery
  root.addEventListener('eip6963:announceProvider', function (e) {
    var d = e.detail; if (!d || !d.info || !d.info.uuid || !d.provider) return;
    wallets.set(d.info.uuid, d); render();
  });
  root.dispatchEvent(new Event('eip6963:requestProvider'));
  setTimeout(function () { if (!wallets.size && root.ethereum) { wallets.set('legacy', { info: { uuid: 'legacy', name: 'Browser wallet' }, provider: root.ethereum }); render(); } }, 500);

  // ---- sign in: challenge from the server → personal_sign → verify
  // 4100: the wallet has not let this site use the account (another account is selected, or the site was never
  // connected to it). The fix is the wallet's own account chooser, then the account it gives back.
  function unauthorized(e) { return !!e && (e.code === 4100 || /not been authorized|unauthori[sz]ed/i.test(e.message || '')); }
  function signIn(p, via) {
    status('waiting for ' + via + '…');
    var accounts = function () {
      return p.request({ method: 'eth_requestAccounts' }).then(function (a) {
        if (!a || !a.length) throw new Error('the wallet gave no account');
        return a[0];
      });
    };
    var once = function (address) {
      return p.request({ method: 'eth_chainId' }).catch(function () { return '0x1'; }).then(function (hex) {
        var id = parseInt(hex, 16);
        status('getting the message to sign…');
        // the message names the wallet's chain when login333 knows it; Ethereum otherwise (EOA signatures are chain-free)
        return api('/health').catch(function (e) {
          // No sign-in server on this host: connect with the address alone. Nothing is signed, no session is made,
          // and no rung is given, so every gated control stays closed.
          if (e && e.noServer) return null;
          throw e;
        }).then(function (h) {
          if (!h) return { offline: true, address: address, chain: 'eip155:' + id };
          var known = h.chains.filter(function (c) { return c.module === 'evm'; }).map(function (c) { return Number(c.id.split(':')[1]); });
          return api('/challenge?chain=' + (known.indexOf(id) >= 0 ? id : 1) + '&address=' + address);
        });
      }).then(function (ch) {
        if (ch.offline) return { address: ch.address, chain: ch.chain, token: null, unverified: true };
        status('sign the message in ' + via);
        // sign with the address exactly as the wallet gave it: some wallets compare it letter for letter
        return p.request({ method: 'personal_sign', params: [hexUtf8(ch.message), address] }).then(function (sig) {
          status('reading what your wallet holds…');
          return api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: ch.nonce, signature: sig }) });
        });
      });
    };
    return accounts().then(once).catch(function (e) {
      if (!unauthorized(e)) throw e;
      status('choose the account to sign in with in ' + via + '…');
      return p.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] }).then(accounts).then(once);
    }).then(function (v) { return finish(v, via, p); }).catch(function (e) {
      status(e && e.code === 4001 ? 'you declined in the wallet. Choose it again to retry'
        : unauthorized(e) ? 'your wallet has not allowed this site to use that account. Open the wallet, connect this site to the account you want, select it, and press CONNECT again'
        : ('sign-in failed: ' + (e && e.message || e)), true);
      throw e;
    });
  }
  // the server names the EVM address apart only when it differs from the account (Hedera); on an EVM chain the account is it
  function evmOf(v) { return v.evm || (/^eip155:/.test(v.chain || '') ? v.address : null); }
  function finish(v, via, p) {
    provider = p || null; if (p) attach(p);
    var rec = v.recognition || {};
    current = { address: v.address, chain: v.chain, evm: evmOf(v), token: v.token, exp: v.exp, via: via, unverified: !!v.unverified, rung: rec.rung || null, recognized: rec.recognized || [], errors: rec.errors || [], destination: rec.destination || null };
    if (slot) open = false; // a page's own button says what happens next; the header's panel stays and shows the card
    save(current); manual = null; status(''); emit(true);
    return current;
  }
  // ---- any wallet or tool: the same message, signed wherever the user likes, pasted back
  var manual = null; // null | { step: 'pick' | 'sign', chains, chain, address, ch }
  function manualOpen() {
    manual = { step: 'pick', chains: [], chain: '', address: '' }; status('');
    api('/chains').then(function (c) { manual.chains = c; manual.chain = (c.find(function (x) { return x.id === 'eip155:1'; }) || c[0] || {}).id; render(); })
      .catch(function (e) { status('sign-in: ' + e.message, true); });
  }
  function manualChallenge() {
    var a = host().querySelector('#apl-addr'), c = host().querySelector('#apl-chain');
    manual.address = a ? a.value.trim() : ''; manual.chain = c ? c.value : manual.chain;
    api('/challenge?chain=' + encodeURIComponent(manual.chain) + '&address=' + encodeURIComponent(manual.address))
      .then(function (ch) { manual.ch = ch; manual.step = 'sign'; status(''); }).catch(function (e) { status(e.message, true); });
  }
  function manualVerify() {
    var t = host().querySelector('#apl-sig'), sig = t ? t.value.trim() : '';
    if (!sig) { status('paste the signature first', true); return; }
    status('checking…');
    api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: manual.ch.nonce, signature: sig }) })
      .then(function (v) { finish(v, 'pasted signature', null); }).catch(function (e) { status(e.message, true); });
  }
  function manualPanel() {
    var hed = function (id) { return /^hedera:/.test(id || ''); };
    var back = function (t, f) { return el('button', { class: 'lk', type: 'button', on: { click: f } }, '← ' + t); };
    if (manual.step === 'pick') {
      return [head('Another wallet'), el('div', { class: 'm' }, 'Step 1 of 2. Say which account will sign.'), note(),
        el('label', { class: 'lb', for: 'apl-chain' }, 'Chain'),
        el('select', { id: 'apl-chain', class: 'in', on: { change: function (e) { manual.chain = e.target.value; render(); } } },
          manual.chains.map(function (c) { return el('option', { value: c.id, selected: c.id === manual.chain ? 'selected' : null }, c.name + (c.testnet ? ' · testnet' : '')); })),
        el('label', { class: 'lb', for: 'apl-addr' }, 'Your account'),
        el('input', { id: 'apl-addr', class: 'in', value: manual.address, placeholder: hed(manual.chain) ? '0.0.12345' : '0x…', autocomplete: 'off', spellcheck: 'false' }),
        el('button', { class: 'b pri', type: 'button', on: { click: manualChallenge } }, 'Get the message'),
        back('All wallets', function () { manual = null; status(''); })];
    }
    var ch = manual.ch;
    return [head('Sign this message'), el('div', { class: 'm' }, 'Step 2 of 2. Sign this exact text as ' + short(ch.address) + ' on ' + ch.chain.name + '. It works once, for 10 minutes.'), note(),
      el('pre', { class: 'msg', tabindex: '0' }, ch.message),
      el('button', { class: 'b', type: 'button', on: { click: function () { navigator.clipboard && navigator.clipboard.writeText(ch.message).then(function () { status('copied'); }, function () { status('copy it by hand', true); }); } } }, 'Copy the message'),
      el('label', { class: 'lb', for: 'apl-sig' }, 'Signature'),
      el('textarea', { id: 'apl-sig', class: 'in', rows: '3', placeholder: 'Paste it here', spellcheck: 'false' }),
      el('button', { class: 'b pri', type: 'button', on: { click: manualVerify } }, 'Sign in'),
      el('details', {}, el('summary', {}, 'How to sign it'), el('p', {}, hed(ch.chain.id)
        ? 'Use your wallet\'s Sign Message (the result is a base64 signature map), or any tool that signs the text with the account\'s key (a 64-byte signature, hex or base64). ED25519 and ECDSA accounts both work.'
        : 'Use personal_sign or "Sign message" in your wallet, or cast wallet sign. Smart-contract wallets (ERC-1271) work too.')),
      back('Start again', function () { manual.step = 'pick'; status(''); })];
  }
  // ---- phones without an injected wallet: reopen this page inside a wallet's own browser, where EIP-6963 works.
  // No relay, no project ID. Formats checked against each wallet's own source (drafts/rainbowkit.md §5):
  // MetaMask app.link/dapp/<host/path>, Trust open_url (coin_id 60), Rainbow rainbow://dapp. Coinbase's is unverified, so absent.
  function openInWallet() {
    var here = location.href, bare = here.replace(/^https?:\/\//, ''), enc = encodeURIComponent(here);
    if (/^(127\.|localhost|\[::1\])/.test(location.host)) return null; // a wallet's browser cannot reach this machine
    var links = [['MetaMask', 'https://metamask.app.link/dapp/' + bare], ['Trust', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + enc], ['Rainbow', 'rainbow://dapp?url=' + enc]];
    return el('div', { class: 'ws' }, links.map(function (l) { return el('a', { class: 'w', href: l[1], rel: 'noopener' }, el('span', { class: 'i', 'aria-hidden': 'true' }, l[0].charAt(0)), el('span', { class: 't' }, el('b', {}, l[0]), el('small', {}, 'On a phone: open this page in the app')), el('span', { class: 'go', 'aria-hidden': 'true' })); }));
  }
  function attach(p) {
    if (!p || !p.on || p.__aplogin) return; p.__aplogin = true;
    p.on('accountsChanged', function (a) { if (current && (!a.length || a[0].toLowerCase() !== current.address.toLowerCase())) signOut(); });
  }
  function signOut() { if (provider && provider.disconnect) { try { provider.disconnect(); } catch (e) { /* injected wallets */ } } current = null; provider = null; save(null); emit(); }
  // The clean exit: what the header's Sign out does, on every page. Ending the sign-in alone leaves the wallet granted
  // to this site, so pages that read the wallet quietly would show the address again at once. This also asks the
  // wallet to take the site's permission back (wallets that cannot are simply disconnected), removes what this
  // browser kept about the address (its list of bridge crossings; the crossings stay on chain), and leaves a mark so
  // that no page reads the wallet's address quietly until the visitor connects again by hand.
  var OUT = 'aplogin.out';
  function quiet() { // while the mark is set, a silent eth_accounts answers "none"; asking for accounts by hand clears it
    var eth = root.ethereum; if (!eth || !eth.request || eth.__apquiet) return;
    try {
      var ask = eth.request.bind(eth);
      eth.request = function (a) {
        var m = a && a.method, out = false; try { out = localStorage.getItem(OUT) === '1'; } catch (e) {}
        if (m === 'eth_requestAccounts' || m === 'wallet_requestPermissions') { try { localStorage.removeItem(OUT); } catch (e) {} }
        else if (out && m === 'eth_accounts') return Promise.resolve([]);
        return ask(a);
      };
      eth.__apquiet = true;
    } catch (e) { /* a wallet that does not allow this is left as it is */ }
  }
  try { if (localStorage.getItem(OUT) === '1') quiet(); } catch (e) {}
  function forget(address) {
    try { localStorage.removeItem('apholdings.v1'); } catch (e) {} // the order the holdings were put in
    if (!address) return;
    try {
      var all = JSON.parse(localStorage.getItem('drawbridge.crossings') || '{}'), end = (':' + address).toLowerCase();
      Object.keys(all).forEach(function (k) { if (k.slice(-end.length) === end) delete all[k]; });
      if (Object.keys(all).length) localStorage.setItem('drawbridge.crossings', JSON.stringify(all)); else localStorage.removeItem('drawbridge.crossings');
    } catch (e) {}
  }
  /** cleanExit({ address, provider, reload }): resolves when everything is ended. reload (default true) loads the page afresh. */
  function cleanExit(o) {
    o = o || {};
    var p = o.provider || provider || root.ethereum, address = o.address || (current && current.address);
    try { localStorage.setItem(OUT, '1'); } catch (e) {}
    var revoke = p && p.request ? p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(function () {}) : Promise.resolve();
    return Promise.race([revoke, new Promise(function (ok) { setTimeout(ok, 2500); })]).then(function () {
      forget(address); quiet(); signOut();
      try { document.dispatchEvent(new CustomEvent('aplogout', { detail: { address: address || null } })); } catch (e) {}
      if (o.reload !== false) location.reload();
    });
  }
  // A saved sign-in ends when it runs out or the server says it is over (401). A server that does not answer ends nothing:
  // the address stays, no rung is shown, and the server is asked again.
  var tries = 0;
  function held(s, e) {
    if (e && e.status === 401) { current = null; save(null); emit(); return; }
    current = Object.assign({}, s, { evm: evmOf(s), rung: null, recognized: [], errors: [], waiting: true }); emit();
    setTimeout(function () {
      var now; try { now = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (x) { now = null; }
      if (current && current.waiting && now && now.token === s.token) restore();
    }, [3000, 10000, 30000][tries] || 60000); tries++;
  }
  function restore() {
    var s; try { s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || !(s.exp > Date.now())) { save(null); if (current && current.waiting) { current = null; emit(); } return; }
    api('/session', { headers: { authorization: 'Bearer ' + s.token } }).then(function () {
      current = Object.assign({}, s, { evm: evmOf(s) }); emit();
      return api('/recognize', { headers: { authorization: 'Bearer ' + s.token } }).then(function (r) { current.rung = r.rung; current.recognized = r.recognized; current.errors = r.errors; current.destination = r.destination || null; save(current); emit(); });
    }).catch(function (e) { held(s, e); });
  }
  function walletConnect() {
    var pid = meta('walletconnect-project-id') || (function () { try { return localStorage.getItem('wcProjectId') || ''; } catch (e) { return ''; } })();
    if (!/^[0-9a-f]{32}$/i.test(pid)) { status('WalletConnect needs a Reown project ID (public, not a secret) in <meta name="walletconnect-project-id">', true); return; }
    status('loading WalletConnect…');
    import(WC_MODULE).then(function (m) {
      var EP = m.EthereumProvider || m.default;
      // telemetryEnabled false: the 2.26.1 core defaults it on (posts to pulse.walletconnect.org); rpcMap keeps reads off
      // Reown's RPC, which may not serve Hedera 296. See drafts/reown.md.
      return EP.init({ projectId: pid, optionalChains: [1, 11155111, 296, 1301], showQrModal: true, telemetryEnabled: false,
        rpcMap: { 1: 'https://ethereum-rpc.publicnode.com', 11155111: 'https://ethereum-sepolia-rpc.publicnode.com', 296: 'https://testnet.hashio.io/api', 1301: 'https://sepolia.unichain.org' },
        metadata: { name: 'AgenticPlace', description: 'Sign in to AgenticPlace', url: location.origin, icons: ['https://agenticplace.pythai.net/gfx/fav/favicon-96x96.png'] } });
    }).then(function (p) { status('scan the QR code with your wallet'); return p.connect().then(function () { return signIn(p, 'WalletConnect'); }); })
      .catch(function (e) { status('WalletConnect: ' + (e && e.message || e), true); });
  }

  // ---- UI: a button; a panel with wallets, or the signed-in card
  // The colours are the page's own tokens (ap.css: --acc, --panel, --sunk, --line, --ink, --mute, --bad), so the card
  // follows its light and dark schemes. Each has the live front end's dark value behind it for a page without ap.css.
  var CSS = '.apl{position:relative;font:14px/1.45 var(--sans,Inter,system-ui,sans-serif);--apg:var(--acc,#00cc00);--apgi:var(--acc-ink,#031a06);--apb:var(--line,#30363d);--apbg:var(--sunk,#14181d);--apgl:var(--panel,#1b1f23);--apt:var(--ink,#fff);--apt2:var(--mute,#9aa3ad);--apr:var(--bad,#ef4444);--apw:var(--warn,#f0b90b);--apgd:color-mix(in srgb,var(--apg) 13%,transparent)}' +
    '.apl>button{font:600 13px/1 "Fira Code",ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;padding:.55rem 1rem;border-radius:6px;border:1px solid var(--apg);background:var(--apgd);color:var(--apg);cursor:pointer}.apl>button.on{text-transform:none;letter-spacing:0}' +
    '.apl .p{position:absolute;right:0;top:calc(100% + .6rem);z-index:50;box-sizing:border-box;width:min(23.5rem,calc(100vw - 1.5rem));max-height:calc(100vh - 6rem);overflow:auto;text-align:left;background:var(--apgl);color:var(--apt);border:1px solid var(--apb);border-radius:16px;padding:1.1rem;box-shadow:0 18px 50px rgba(0,0,0,.38)}' +
    '.apl .p.new{animation:apl-drop .18s ease-out}@keyframes apl-drop{from{opacity:0;transform:translateY(-.5rem)}}' +
    '.apl .h{display:flex;justify-content:space-between;align-items:center;gap:.6rem;margin:0 0 .2rem;font:700 1.08rem/1.25 var(--sans,Inter,system-ui,sans-serif)}' +
    '.apl .m{color:var(--apt2);font-size:.86rem}.apl .p>.m{margin:0 0 .85rem}' +
    '.apl .p button{font:inherit;color:inherit;cursor:pointer}.apl .p button:focus-visible,.apl .p a:focus-visible,.apl .p summary:focus-visible{outline:2px solid var(--apg);outline-offset:2px}' +
    '.apl .p button.x{flex:none;display:grid;place-items:center;width:2rem;height:2rem;margin:-.3rem -.35rem -.3rem 0;padding:0;border:0;border-radius:50%;background:none;color:var(--apt2);font-size:1.25rem;line-height:1}.apl .p button.x:hover{background:var(--apbg);color:var(--apt)}' +
    '.apl .ws{display:grid;gap:.5rem;margin:0 0 .85rem}' +
    '.apl .p .w{display:flex;gap:.8rem;align-items:center;width:100%;box-sizing:border-box;min-height:3.6rem;padding:.6rem .8rem;border-radius:12px;border:1px solid var(--apb);background:var(--apbg);color:var(--apt);text-align:left;text-decoration:none;transition:border-color .15s,background .15s}' +
    '.apl .p .w:hover:not([disabled]){border-color:var(--apg);background:color-mix(in srgb,var(--apg) 8%,var(--apbg));text-decoration:none}.apl .p .w[disabled],.apl .p .w.busy{cursor:default}.apl .p .w[disabled]:not(.busy){opacity:.45}.apl .p .w.busy{border-color:var(--apg)}' +
    '.apl .w .i{flex:none;display:grid;place-items:center;width:2.3rem;height:2.3rem;border-radius:9px;overflow:hidden;background:color-mix(in srgb,var(--apt2) 18%,transparent);color:var(--apt);font-weight:700;font-size:1.15rem}.apl .w .i img{width:100%;height:100%;display:block;object-fit:cover}' +
    '.apl .w .t{flex:1;min-width:0}.apl .w b{display:block;font-weight:650;font-size:.98rem;line-height:1.3;overflow-wrap:anywhere}.apl .w small{display:block;color:var(--apt2);font-size:.8rem;line-height:1.35}.apl .w.busy small{color:var(--apg)}' +
    '.apl .w .go{flex:none;width:.5rem;height:.5rem;border:solid var(--apt2);border-width:2px 2px 0 0;transform:rotate(45deg);margin-right:.25rem}.apl .w:hover .go{border-color:var(--apg)}' +
    '.apl .w .go.spin{width:1.15rem;height:1.15rem;margin:0;border:2px solid var(--apb);border-top-color:var(--apg);border-radius:50%;transform:none;animation:apl-spin .8s linear infinite}@keyframes apl-spin{to{transform:rotate(1turn)}}' +
    '.apl .or{display:flex;align-items:center;gap:.7rem;margin:0 0 .85rem;color:var(--apt2);font-size:.78rem}.apl .or::before,.apl .or::after{content:"";flex:1;height:1px;background:var(--apb)}' +
    '.apl .apl-note{margin:0 0 .85rem;padding:.65rem .8rem;border-radius:10px;border:1px solid var(--apb);background:var(--apbg);font-size:.86rem;overflow-wrap:anywhere}.apl .apl-note.e{border-color:color-mix(in srgb,var(--apr) 60%,var(--apb));background:color-mix(in srgb,var(--apr) 10%,var(--apgl));color:var(--apt)}' +
    '.apl .p details{margin:0;border:0;border-top:1px solid var(--apb);border-radius:0;padding:.75rem 0 0;background:none;box-shadow:none;color:var(--apt2);font-size:.8rem}.apl .p summary{margin:0;padding:0;cursor:pointer;font:inherit;color:var(--apt2)}.apl .p summary:hover{color:var(--apt)}.apl .p details p{margin:.45rem 0 0;overflow-wrap:anywhere}' +
    '.apl .r{display:inline-block;padding:.12rem .5rem;border-radius:999px;border:1px solid var(--apg);color:var(--apg);background:var(--apgd);font:600 11px/1.5 "Fira Code",monospace;margin-left:.4rem;white-space:nowrap}' +
    '.apl .id{display:flex;gap:.8rem;align-items:center;margin:.7rem 0 .9rem}.apl .id .av{flex:none;width:2.9rem;height:2.9rem;border-radius:50%}.apl .id .t{flex:1;min-width:0}.apl .id .ad{display:flex;align-items:center;gap:.45rem;font:600 1rem/1.4 "Fira Code",ui-monospace,monospace}' +
    '.apl .p button.cp{padding:.12rem .5rem;border:1px solid var(--apb);border-radius:999px;background:none;color:var(--apt2);font:500 .74rem/1.4 var(--sans,system-ui,sans-serif)}.apl .p button.cp:hover{border-color:var(--apg);color:var(--apt)}' +
    '.apl .st{display:inline-flex;align-items:center;gap:.4rem;color:var(--apt2);font-size:.82rem}.apl .st::before{content:"";width:.5rem;height:.5rem;border-radius:50%;background:var(--apg)}.apl .st.wait::before{background:var(--apw)}' +
    '.apl .rung{display:flex;justify-content:space-between;align-items:center;gap:.6rem;margin:0 0 .85rem;padding:.7rem .85rem;border-radius:12px;border:1px solid color-mix(in srgb,var(--apg) 45%,var(--apb));background:var(--apgd)}.apl .rung b{font-size:1.02rem}.apl .rung small{display:block;color:var(--apt2);font-size:.78rem}' +
    '.apl .rung .k{flex:none;font:700 1.35rem/1 "Fira Code",monospace;color:var(--apg)}' +
    '.apl ul{list-style:none;margin:0 0 .85rem;padding:0;max-height:13rem;overflow:auto;border:1px solid var(--apb);border-radius:12px}.apl li{padding:.5rem .8rem;font-size:.88rem;overflow-wrap:anywhere}.apl li+li{border-top:1px solid var(--apb)}.apl li .m{display:block;font-size:.78rem}' +
    '.apl .lb{display:block;margin:0 0 .3rem;font-size:.82rem;font-weight:600;color:var(--apt)}' +
    '.apl .in{display:block;width:100%;box-sizing:border-box;margin:0 0 .75rem;padding:.65rem .75rem;border-radius:10px;border:1px solid var(--apb);background:var(--apbg);color:var(--apt);font:13px/1.4 "Fira Code",ui-monospace,monospace}.apl .in:focus{outline:none;border-color:var(--apg);box-shadow:0 0 0 3px var(--apgd)}' +
    '.apl pre.msg{white-space:pre-wrap;word-break:break-word;max-height:11rem;overflow:auto;margin:0 0 .6rem;padding:.7rem;border:1px solid var(--apb);border-radius:10px;background:var(--apbg);color:var(--apt);font:11.5px/1.5 "Fira Code",ui-monospace,monospace}' +
    '.apl .p button.b{display:block;width:100%;padding:.7rem 1rem;margin:0 0 .75rem;border-radius:10px;border:1px solid var(--apb);background:none;color:var(--apt);font-weight:600;text-align:center}.apl .p button.b:hover{border-color:var(--apg)}.apl .p button.b.pri{background:var(--apg);border-color:var(--apg);color:var(--apgi)}.apl .p button.b.pri:hover{filter:brightness(1.08)}.apl .p>button.b:last-child{margin-bottom:0}' +
    '.apl .p button.lk{border:0;background:none;color:var(--apt2);padding:.2rem 0;font-size:.86rem}.apl .p button.lk:hover{color:var(--apt);text-decoration:underline}' +
    '.apl.apl-in{min-width:0;overflow-wrap:anywhere}.apl.apl-in .p{position:static;width:100%;max-height:none}' +
    '@media (max-width:520px){.apl:not(.apl-in) .p{position:fixed;left:.75rem;right:.75rem;top:auto;bottom:4.4rem;width:auto;max-height:calc(100vh - 9rem);max-height:calc(100dvh - 9rem)}}' +
    '@media (prefers-reduced-motion:reduce){.apl .p.new,.apl .w .go.spin{animation:none}}';
  var open = false, msg = '', msgBad = false, busy = null, shown = false, says = {};
  // where the panel is drawn: under the header button, or in a page's own slot, under the button that opened it
  var slot = null, opener = null;
  function host() { return slot || ui; }
  function leaveSlot() { if (slot) slot.replaceChildren(); if (opener) opener.setAttribute('aria-expanded', 'false'); slot = opener = null; }
  function toggle() { open = slot ? true : !open; leaveSlot(); says = {}; shown = false; if (open && !busy) msg = ''; render(); }
  /** openIn(slot, button, { title, note }): the words at the top of the wallet list, when a page has its own to say */
  function openIn(where, button, words) {
    leaveSlot(); says = words || {}; shown = false; slot = where; opener = button || null; slot.classList.add('apl', 'apl-in');
    open = true; manual = null; if (!busy) msg = ''; render();
    var first = slot.querySelector('.w, .p button:not(.x), a[href]'); if (first) first.focus();
  }
  function close() { var b = opener || ui.querySelector('button'), at = document.activeElement, inside = !at || at === document.body || host().contains(at); open = false; shown = false; leaveSlot(); render(); if (inside && b) (b.isConnected ? b : ui.querySelector('button')).focus(); }
  function status(t, bad) { msg = t; msgBad = !!bad; render(); }
  function head(title) { return el('div', { class: 'h' }, title, el('button', { class: 'x', type: 'button', 'aria-label': 'Close', title: 'Close', on: { click: close } }, '×')); }
  function note() { return msg && !(busy && !msgBad) ? el('div', { class: 'apl-note' + (msgBad ? ' e' : ''), role: msgBad ? 'alert' : 'status' }, msg.charAt(0).toUpperCase() + msg.slice(1)) : null; }
  /** One way in: a picture, a name, a line under it. What is happening is said on the row that was pressed. */
  function row(id, icon, name, line, act) {
    var on = busy === id;
    return el('button', { class: 'w' + (on ? ' busy' : ''), type: 'button', disabled: busy && !on ? 'disabled' : null, 'aria-busy': on ? 'true' : null, on: { click: function () { if (!busy) act(); } } },
      el('span', { class: 'i', 'aria-hidden': 'true' }, icon), el('span', { class: 't' }, el('b', {}, name), el('small', on ? { role: 'status' } : {}, on && msg ? msg.charAt(0).toUpperCase() + msg.slice(1) : line)), el('span', { class: 'go' + (on ? ' spin' : ''), 'aria-hidden': 'true' }));
  }
  /** The wallets this browser has, then the other ways in. */
  function choices() {
    var list = Array.from(wallets.entries()).map(function (kv) {
      var id = kv[0], w = kv[1], name = String(w.info.name || 'Browser wallet').slice(0, 40);
      var icon = typeof w.info.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg)[;,]/.test(w.info.icon) ? el('img', { src: w.info.icon, alt: '' }) : name.charAt(0).toUpperCase();
      return row(id, icon, name, 'In this browser', function () {
        busy = id; var done = function () { busy = null; render(); };
        signIn(w.provider, name).then(done, done);
      });
    });
    var hasWC = /^[0-9a-f]{32}$/i.test(meta('walletconnect-project-id'));
    return [head(says.title || 'Choose your wallet'),
      el('div', { class: 'm' }, says.note || 'You sign a free message. Nothing is sent and nothing is spent.'), note(),
      list.length ? el('div', { class: 'ws' }, list) : [el('div', { class: 'apl-note' }, 'No wallet was found in this browser. Open or unlock your wallet extension, then reload the page.'), openInWallet()],
      el('div', { class: 'or' }, 'or'),
      el('div', { class: 'ws' }, hasWC ? row('wc', '▦', 'WalletConnect', 'Scan a code with your phone', walletConnect) : null,
        row('manual', '✎', 'Another wallet or a hardware key', 'Copy a message, sign it there, paste it back. Hedera accounts too', manualOpen)),
      el('details', {}, el('summary', {}, 'How this works'),
        el('p', {}, 'Your signature proves the wallet is yours. AgenticPlace then reads what it holds, live, and shows your rung.'),
        el('p', {}, 'Chains: Ethereum, Sepolia, Base, Hedera, Unichain Sepolia and 0G.'), el('p', {}, 'Server: ' + BASE.replace(/^https?:\/\//, '')))];
  }
  var CHAINS = { 1: 'Ethereum', 11155111: 'Sepolia', 8453: 'Base', 84532: 'Base Sepolia', 295: 'Hedera', 296: 'Hedera testnet', 1301: 'Unichain Sepolia', 16661: '0G' };
  function chainName(c) { var m = /^eip155:(\d+)$/.exec(c || ''); return m ? CHAINS[m[1]] || 'chain ' + m[1] : /^hedera:testnet/.test(c || '') ? 'Hedera testnet' : /^hedera:/.test(c || '') ? 'Hedera' : c || ''; }
  /** A picture that is the same for an address every time: two colours worked out from its characters. */
  function face(a) {
    var n = 0; String(a).toLowerCase().split('').forEach(function (c) { n = (n * 31 + c.charCodeAt(0)) >>> 0; });
    var h = n % 360, k = (h + 60 + (n >>> 9) % 180) % 360, f = el('span', { class: 'av', 'aria-hidden': 'true' });
    f.style.background = 'radial-gradient(circle at 30% 28%,hsl(' + h + ' 85% 66%),transparent 62%),linear-gradient(' + n % 180 + 'deg,hsl(' + k + ' 75% 46%),hsl(' + h + ' 70% 34%))'; return f;
  }
  // ---- what the wallet holds (ap-holdings.js): loaded once, when a card is first opened; a plain list stands in until then, or if it cannot load
  var viewer = null, asking = false, gated = null;
  function holdingsView() {
    if (viewer) { viewer.update(current, gated && gated.token === current.token ? gated : null); return viewer.node; }
    if (!asking) {
      asking = true; var s = el('script', { src: HERE + HOLDINGS });
      s.onload = function () { if (root.APHoldings) { viewer = root.APHoldings.view({ refresh: function () { if (current && current.token) restore(); }, resized: function () { render(); } }); render(); } }; document.head.append(s);
    }
    return null;
  }
  /** gate(ids): a gated page says its server-side gate let this session in, and by which rules */
  function gate(ids) { if (!current || !current.token) return; gated = { token: current.token, ids: ids || [], at: new Date().toISOString().slice(11, 16) + ' UTC' }; render(); }
  /** Who is signed in, and what the server recognised. */
  function card() {
    var rec = current.recognized || [], c = current, bad = c.waiting || c.unverified, view = holdingsView();
    return [head(c.unverified ? 'Wallet connected' : 'Signed in'),
      el('div', { class: 'id' }, face(c.address), el('div', { class: 't' },
        el('div', { class: 'ad' }, el('span', { title: c.address }, short(c.address)), el('button', { class: 'cp', type: 'button', 'aria-label': 'Copy the address', on: { click: function (e) {
          var b = e.currentTarget; if (navigator.clipboard) navigator.clipboard.writeText(c.address).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); }, function () { status('the browser did not allow copying', true); }); } } }, 'Copy')),
        el('span', { class: 'st' + (bad ? ' wait' : '') }, [chainName(c.chain), c.via].filter(Boolean).join(' · ')))), note(),
      c.waiting ? el('div', { class: 'apl-note' }, 'You are signed in, but the sign-in server is not answering. Your rung appears when it does.')
        : c.unverified ? el('div', { class: 'apl-note' }, 'Connected with the address only. Nothing was signed, so you have no rung.')
        : c.rung ? el('div', { class: 'rung' }, el('div', {}, el('b', {}, c.rung.label), el('small', {}, c.rung.by || 'Your rung on the ladder')), el('span', { class: 'k', title: 'Rung ' + c.rung.rank }, String(c.rung.rank))) : null,
      view ? view : rec.length ? el('ul', { 'aria-label': 'What was recognised' }, rec.map(function (h) { return el('li', {}, h.label, el('span', { class: 'm' }, h.detail)); })) : bad ? null : el('div', { class: 'm' }, 'No holdings were recognised. A signed wallet is a member.'),
      (c.errors || []).length ? el('div', { class: 'm' }, 'Not checked, because a chain did not answer: ' + c.errors.map(function (e) { return e.id; }).join(', ')) : null,
      provider || c.unverified ? null : el('div', { class: 'm' }, 'To send a transaction, connect your wallet again on the page that asks for it.'),
      el('button', { class: 'b', type: 'button', title: 'Sign out, disconnect the wallet from this site, and remove what this browser kept about this address', on: { click: function () { cleanExit(); } } }, 'Sign out')];
  }
  function render() {
    if (!ui) return;
    var keep = host().querySelector('#apl-addr'), keepSig = host().querySelector('#apl-sig');
    if (manual && keep) manual.address = keep.value;
    var sigVal = keepSig ? keepSig.value : '';
    var btn = current
      ? el('button', { class: 'on', on: { click: toggle }, title: current.address }, short(current.address), current.rung ? el('span', { class: 'r' }, current.rung.label + ' · ' + current.rung.rank) : null)
      : el('button', { on: { click: toggle } }, 'CONNECT');
    var panel = open ? el('div', { class: 'p' + (shown ? '' : ' new') + (current ? ' hold' : ''), role: 'dialog', 'aria-label': current ? 'Your wallet' : 'Sign in with a wallet' }, current ? card() : manual ? manualPanel() : choices()) : null;
    shown = open;
    var rows = host().querySelector('.aph-l'), rx = rows ? rows.scrollLeft : 0, ry = rows ? rows.scrollTop : 0;
    if (slot) {
      // the panel is rebuilt as wallets announce themselves: the keyboard stays on the same control
      var at = Array.prototype.indexOf.call(slot.querySelectorAll('button, a[href], select, input, textarea'), document.activeElement);
      ui.replaceChildren(btn); slot.replaceChildren(panel || '');
      if (opener) opener.setAttribute('aria-expanded', String(open));
      if (at >= 0 && panel) { var c = slot.querySelectorAll('button, a[href], select, input, textarea'); (c[at] || c[0]).focus(); }
    } else {
      var held = document.activeElement && ui.contains(document.activeElement), n = held ? Array.prototype.indexOf.call(ui.querySelectorAll('button, a[href], select, input, textarea, summary'), document.activeElement) : -1;
      ui.replaceChildren(btn, panel || '');
      if (n >= 0) { var all = ui.querySelectorAll('button, a[href], select, input, textarea, summary'); (all[n] || all[0]).focus({ preventScroll: true }); }
      // the header wraps on narrower windows and its button can stand at the left: the panel is moved to stay on the screen
      if (panel && getComputedStyle(panel).position === 'absolute') { var x = panel.getBoundingClientRect().left; if (x < 12) panel.style.right = (x - 12) + 'px'; }
    }
    if (rows && rows.isConnected) { rows.scrollLeft = rx; rows.scrollTop = ry; }
    var ns = host().querySelector('#apl-sig'); if (ns && sigVal) ns.value = sigVal;
  }
  function mount(target) {
    ui = typeof target === 'string' ? document.getElementById(target) : target;
    if (!ui) return; ui.classList.add('apl');
    if (!document.getElementById('apl-css')) document.head.append(el('style', { id: 'apl-css' }, CSS));
    document.addEventListener('click', function (e) { if (open && document.contains(e.target) && !ui.contains(e.target) && !(slot && slot.contains(e.target)) && !(opener && opener.contains(e.target))) close(); }); // a re-rendered (detached) target is inside
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) close(); });
    render(); restore();
  }
  root.APLogin = { mount: mount, signIn: signIn, signOut: signOut, cleanExit: cleanExit, open: openIn, close: close, gate: gate, state: function () { return current; }, provider: function () { return provider; }, base: BASE };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount('ap-login'); }); else mount('ap-login');
})(typeof window !== 'undefined' ? window : this);
