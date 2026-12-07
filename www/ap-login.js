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
 *   document.addEventListener('aplogin', (e) => e.detail)  → { address, rung, recognized, errors, token, provider } | null
 *   APLogin.state()  APLogin.provider()  APLogin.signOut()  APLogin.cleanExit()
 */
(function (root) {
  'use strict';
  var KEY = 'aplogin.session.v1';
  var WC_MODULE = 'https://esm.sh/@walletconnect/ethereum-provider@2.26.1';
  var meta = function (n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content.trim() : ''; };
  var local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  var HOSTED = { 'agenticplace.pythai.net': 'https://agents.agenticplace.pythai.net/login333' }; // the static site has no server of its own
  var BASE = (meta('login333') || (local ? 'http://127.0.0.1:8333/login333' : HOSTED[location.hostname] || location.origin + '/login333')).replace(/\/+$/, '');
  var wallets = new Map(), current = null, provider = null, ui = null;

  function el(tag, attrs) {
    var n = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') n.className = v; else if (k === 'on') Object.keys(v).forEach(function (e) { n.addEventListener(e, v[e]); });
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v);
    });
    [].concat.apply([], kids).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : String(c)); });
    return n;
  }
  var short = function (a) { return a.slice(0, 6) + '…' + a.slice(-4); };
  function hexUtf8(s) { return '0x' + Array.prototype.map.call(new TextEncoder().encode(s), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function api(path, init) {
    return fetch(BASE + path, init).catch(function () {
      // the browser gives no reason: the server is down, or it does not allow this page to call it
      var e = new Error('the sign-in server (' + BASE.replace(/^https?:\/\//, '') + ') did not answer this page. Signing in is optional; a wallet can still connect on the page');
      e.noServer = true; throw e;
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        var e = new Error(j.error || ('the sign-in server answered ' + r.status));
        if (!j.error) e.noServer = true;   // no JSON error: this host has no sign-in server (a plain 404 page)
        throw e;
      });
    });
  }
  function save(s) { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function emit() { document.dispatchEvent(new CustomEvent('aplogin', { detail: current ? Object.assign({ provider: provider }, current) : null })); render(); }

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
    status('asking ' + via + ' for an account…');
    var accounts = function () {
      return p.request({ method: 'eth_requestAccounts' }).then(function (a) {
        if (!a || !a.length) throw new Error('the wallet gave no account');
        return a[0];
      });
    };
    var once = function (address) {
      return p.request({ method: 'eth_chainId' }).catch(function () { return '0x1'; }).then(function (hex) {
        var id = parseInt(hex, 16);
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
        status('sign the message in ' + via + ' (free, nothing is sent)');
        // sign with the address exactly as the wallet gave it: some wallets compare it letter for letter
        return p.request({ method: 'personal_sign', params: [hexUtf8(ch.message), address] }).then(function (sig) {
          return api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: ch.nonce, signature: sig }) });
        });
      });
    };
    return accounts().then(once).catch(function (e) {
      if (!unauthorized(e)) throw e;
      status('choose the account to sign in with in ' + via + '…');
      return p.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] }).then(accounts).then(once);
    }).then(function (v) { return finish(v, via, p); }).catch(function (e) {
      status(e && e.code === 4001 ? 'you declined in the wallet'
        : unauthorized(e) ? 'your wallet has not allowed this site to use that account. Open the wallet, connect this site to the account you want, select it, and press CONNECT again'
        : ('sign-in failed: ' + (e && e.message || e)), true);
      throw e;
    });
  }
  function finish(v, via, p) {
    provider = p || null; if (p) attach(p);
    var rec = v.recognition || {};
    current = { address: v.address, chain: v.chain, evm: v.evm || null, token: v.token, exp: v.exp, via: via, unverified: !!v.unverified, rung: rec.rung || null, recognized: rec.recognized || [], errors: rec.errors || [] };
    save(current); manual = null; status(''); emit();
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
    var a = ui.querySelector('#apl-addr'), c = ui.querySelector('#apl-chain');
    manual.address = a ? a.value.trim() : ''; manual.chain = c ? c.value : manual.chain;
    api('/challenge?chain=' + encodeURIComponent(manual.chain) + '&address=' + encodeURIComponent(manual.address))
      .then(function (ch) { manual.ch = ch; manual.step = 'sign'; status(''); }).catch(function (e) { status(e.message, true); });
  }
  function manualVerify() {
    var t = ui.querySelector('#apl-sig'), sig = t ? t.value.trim() : '';
    if (!sig) { status('paste the signature first', true); return; }
    status('checking…');
    api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: manual.ch.nonce, signature: sig }) })
      .then(function (v) { finish(v, 'pasted signature', null); }).catch(function (e) { status(e.message, true); });
  }
  function manualPanel() {
    var hed = function (id) { return /^hedera:/.test(id || ''); };
    if (manual.step === 'pick') {
      return [el('div', { class: 'm' }, 'Sign the login message with any wallet or tool, then paste the signature. Choose the chain and your account:'),
        el('select', { id: 'apl-chain', class: 'in', on: { change: function (e) { manual.chain = e.target.value; render(); } } },
          manual.chains.map(function (c) { return el('option', { value: c.id, selected: c.id === manual.chain ? 'selected' : null }, c.name + (c.testnet ? ' · testnet' : '')); })),
        el('input', { id: 'apl-addr', class: 'in', value: manual.address, placeholder: hed(manual.chain) ? '0.0.12345 (Hedera account)' : '0x… address', autocomplete: 'off', spellcheck: 'false' }),
        el('button', { on: { click: manualChallenge } }, 'Get the message to sign'),
        el('button', { class: 'lk', on: { click: function () { manual = null; render(); } } }, '← back')];
    }
    var ch = manual.ch;
    return [el('div', { class: 'm' }, 'Sign this exact text as ' + ch.address + ' on ' + ch.chain.name + '. It expires in 10 minutes and works once.'),
      el('pre', { class: 'msg' }, ch.message),
      el('button', { on: { click: function () { navigator.clipboard && navigator.clipboard.writeText(ch.message).then(function () { status('copied'); }, function () { status('copy it by hand', true); }); } } }, 'Copy the message'),
      el('div', { class: 'm' }, hed(ch.chain.id)
        ? 'Hedera: use your wallet\'s Sign Message (the result is a base64 signature map), or any tool that signs the text with the account\'s key (a 64-byte signature, hex or base64). ED25519 and ECDSA accounts both work.'
        : 'EVM: personal_sign / "Sign message" in your wallet, or cast wallet sign. Smart-contract wallets (ERC-1271) work too.'),
      el('textarea', { id: 'apl-sig', class: 'in', rows: '3', placeholder: 'paste the signature', spellcheck: 'false' }),
      el('button', { class: 'go', on: { click: manualVerify } }, 'Sign in'),
      el('button', { class: 'lk', on: { click: function () { manual.step = 'pick'; render(); } } }, '← start again')];
  }
  // ---- phones without an injected wallet: reopen this page inside a wallet's own browser, where EIP-6963 works.
  // No relay, no project ID. Formats checked against each wallet's own source (drafts/rainbowkit.md §5):
  // MetaMask app.link/dapp/<host/path>, Trust open_url (coin_id 60), Rainbow rainbow://dapp. Coinbase's is unverified, so absent.
  function openInWallet() {
    var here = location.href, bare = here.replace(/^https?:\/\//, ''), enc = encodeURIComponent(here);
    if (/^(127\.|localhost|\[::1\])/.test(location.host)) return null; // a wallet's browser cannot reach this machine
    var links = [['MetaMask', 'https://metamask.app.link/dapp/' + bare], ['Trust', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + enc], ['Rainbow', 'rainbow://dapp?url=' + enc]];
    return [el('div', { class: 'm' }, 'On a phone? Open this page in your wallet\'s browser:'),
      el('div', { class: 'row3' }, links.map(function (l) { return el('a', { class: 'wl', href: l[1], rel: 'noopener' }, l[0]); }))];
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
  function restore() {
    var s; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s || !(s.exp > Date.now())) { save(null); return; }
    api('/session', { headers: { authorization: 'Bearer ' + s.token } }).then(function () {
      current = s; emit();
      return api('/recognize', { headers: { authorization: 'Bearer ' + s.token } }).then(function (r) { current.rung = r.rung; current.recognized = r.recognized; current.errors = r.errors; save(current); emit(); });
    }).catch(function () { save(null); render(); });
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
  // AgenticPlace skin (tokens from the live agenticplace.pythai.net front end, live-sync/index.html :root):
  // bg #0E1117, glass rgba(27,31,35,.88), green #00cc00, border #30363d, Inter + Fira Code. The concept is login333.
  var CSS = '.apl{position:relative;font:14px/1.4 Inter,system-ui,sans-serif;--apg:#00cc00;--apgd:rgba(0,204,0,.15);--apb:#30363d;--apbg:#0E1117;--apgl:rgba(27,31,35,.92);--apt:#fff;--apt2:#888;--apr:#ef4444}' +
    '.apl>button{font:600 13px/1 "Fira Code",ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;padding:.55rem 1rem;border-radius:6px;border:1px solid var(--apg);background:var(--apgd);color:var(--apg);cursor:pointer;transition:box-shadow .2s,background .2s}' +
    '.apl>button:hover{background:rgba(0,204,0,.25);box-shadow:0 0 14px rgba(0,204,0,.45)}.apl>button.on{text-transform:none;letter-spacing:0}' +
    '.apl .p{position:absolute;right:0;top:2.7rem;z-index:50;min-width:310px;max-width:390px;background:var(--apgl);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:var(--apt);border:1px solid var(--apb);border-top:2px solid var(--apg);border-radius:10px;padding:.9rem;box-shadow:0 10px 34px rgba(0,0,0,.55)}' +
    '.apl .h{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:.45rem;font:600 12px "Fira Code",monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--apg)}.apl .h span{color:var(--apt2);letter-spacing:0;text-transform:none;font-weight:400}' +
    '.apl .p button{font:inherit;display:flex;gap:.5rem;align-items:center;width:100%;margin:.28rem 0;padding:.5rem .7rem;border-radius:6px;border:1px solid var(--apb);background:var(--apbg);color:var(--apt);cursor:pointer}' +
    '.apl .p button:hover{border-color:var(--apg);box-shadow:inset 0 0 0 1px var(--apgd)}.apl img{width:20px;height:20px;border-radius:4px}.apl .m{color:var(--apt2);font-size:.8rem}.apl .e{color:var(--apr)}' +
    '.apl .r{display:inline-block;padding:.05rem .5rem;border-radius:4px;border:1px solid var(--apg);color:var(--apg);background:var(--apgd);font:500 11px "Fira Code",monospace;margin-left:.4rem;letter-spacing:.05em}.apl ul{margin:.4rem 0;padding-left:1.1rem}.apl li{margin:.15rem 0}.apl li::marker{color:var(--apg)}' +
    '.apl .in{display:block;width:100%;box-sizing:border-box;margin:.3rem 0;padding:.45rem .6rem;border-radius:6px;border:1px solid var(--apb);background:var(--apbg);color:var(--apt);font:12px "Fira Code",monospace}.apl .in:focus{outline:none;border-color:var(--apg)}' +
    '.apl pre.msg{white-space:pre-wrap;word-break:break-all;max-height:11rem;overflow:auto;margin:.35rem 0;padding:.5rem;border:1px solid var(--apb);border-radius:6px;background:#06080c;color:#cfe9cf;font:11px/1.45 "Fira Code",monospace}' +
    '.apl .p button.go{background:var(--apgd);border-color:var(--apg);color:var(--apg);justify-content:center;font-weight:600}.apl .p button.lk{border:0;background:none;color:var(--apt2);padding:.2rem 0;width:auto}' +
    '.apl .row3{display:flex;gap:.35rem;margin:.25rem 0}.apl a.wl{flex:1;text-align:center;padding:.45rem;border:1px solid var(--apb);border-radius:6px;color:var(--apt);text-decoration:none;background:var(--apbg)}.apl a.wl:hover{border-color:var(--apg)}';
  var open = false, msg = '', msgBad = false;
  function status(t, bad) { msg = t; msgBad = !!bad; render(); }
  function render() {
    if (!ui) return;
    var keep = ui.querySelector('#apl-addr'), keepSig = ui.querySelector('#apl-sig');
    if (manual && keep) manual.address = keep.value;
    var sigVal = keepSig ? keepSig.value : '';
    var btn = current
      ? el('button', { class: 'on', on: { click: function () { open = !open; render(); } }, title: current.address }, short(current.address), current.rung ? el('span', { class: 'r' }, current.rung.label + ' · ' + current.rung.rank) : null)
      : el('button', { on: { click: function () { open = !open; render(); } } }, 'CONNECT');
    var panel = null;
    if (open) {
      if (current) {
        var rec = (current.recognized || []);
        panel = el('div', { class: 'p' }, el('div', { class: 'h' }, 'Marketspace sign-in', el('span', {}, 'connected')),
          el('div', {}, el('b', {}, short(current.address)), current.rung ? el('span', { class: 'r' }, current.rung.label) : null),
          current.chain ? el('div', { class: 'm' }, current.chain + (current.evm ? ' · EVM ' + short(current.evm) : '') + ' · ' + (current.via || '')) : null,
          el('div', { class: 'm' }, current.unverified ? 'Connected with the address only: nothing was signed, so no rung is given.' : current.rung && current.rung.by ? current.rung.by : 'signed in'),
          rec.length ? el('ul', {}, rec.map(function (h) { return el('li', {}, h.label, el('span', { class: 'm' }, ' · ' + h.detail)); })) : current.unverified ? null : el('div', { class: 'm' }, 'No holdings recognised: a signed wallet is a member.'),
          (current.errors || []).length ? el('div', { class: 'm' }, 'Unchecked (RPC did not answer): ' + current.errors.map(function (e) { return e.id; }).join(', ')) : null,
          provider ? null : el('div', { class: 'm' }, 'Restored session: reconnect a wallet to sign transactions.'),
          el('button', { title: 'Sign out, disconnect the wallet from this site, and remove what this browser kept about this address', on: { click: function () { cleanExit(); } } }, 'Sign out'));
      } else {
        var list = Array.from(wallets.values()).map(function (w) {
          var icon = typeof w.info.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg);/.test(w.info.icon) ? el('img', { src: w.info.icon, alt: '' }) : null;
          return el('button', { on: { click: function () { signIn(w.provider, w.info.name).catch(function () {}); } } }, icon, w.info.name);
        });
        var hasWC = /^[0-9a-f]{32}$/i.test(meta('walletconnect-project-id'));
        panel = manual ? el('div', { class: 'p' }, el('div', { class: 'h' }, 'Marketspace sign-in', el('span', {}, 'any wallet or tool')), manualPanel()) : el('div', { class: 'p' }, el('div', { class: 'h' }, 'Marketspace sign-in', el('span', {}, 'connect a wallet')),
          el('div', { class: 'm' }, 'Sign a free message to prove the wallet is yours. AgenticPlace then reads what it holds, live, and shows your rung.'),
          list.length ? list : el('div', { class: 'm' }, 'No browser wallet found in this browser.'),
          list.length ? null : openInWallet(),
          el('button', { on: { click: manualOpen } }, 'Any wallet or tool (copy, sign, paste) · EVM or Hedera 0.0.N'),
          hasWC ? el('button', { on: { click: walletConnect } }, 'WalletConnect (QR)') : null,
          el('div', { class: 'm' }, 'Signs in on the chains AgenticPlace services: Ethereum, Sepolia, Base, Hedera (EVM and native accounts), Unichain Sepolia, 0G. More chains are added as modules.'),
          el('div', { class: 'm' }, 'Server: ' + BASE));
      }
      if (msg) panel.append(el('div', { class: msgBad ? 'm e' : 'm' }, msg));
    }
    ui.replaceChildren(btn, panel || '');
    var ns = ui.querySelector('#apl-sig'); if (ns && sigVal) ns.value = sigVal;
  }
  function mount(target) {
    ui = typeof target === 'string' ? document.getElementById(target) : target;
    if (!ui) return; ui.classList.add('apl');
    if (!document.getElementById('apl-css')) document.head.append(el('style', { id: 'apl-css' }, CSS));
    document.addEventListener('click', function (e) { if (open && document.contains(e.target) && !ui.contains(e.target)) { open = false; render(); } }); // a re-rendered (detached) target is inside
    render(); restore();
  }
  root.APLogin = { mount: mount, signIn: signIn, signOut: signOut, cleanExit: cleanExit, state: function () { return current; }, provider: function () { return provider; }, base: BASE };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount('ap-login'); }); else mount('ap-login');
})(typeof window !== 'undefined' ? window : this);
