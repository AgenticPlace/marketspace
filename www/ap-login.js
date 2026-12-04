/* ap-login.js: the AgenticPlace sign-in widget, shared by every page in www/. New work, 2026-12-03.
 *
 * The browser half of login333 (agent/src/login333.ts, ported from BANKON's ~/login333): the server writes the
 * EIP-4361 message and keeps it, the wallet signs it with personal_sign (free, nothing sent on chain), the server
 * checks the signature and answers with a session and what the wallet is RECOGNISED as from its holdings
 * (agent/recognition.json: bankon.eth from ENS, SCIEN·TIFIC and LUV grants, the iNFT / ERC-8004 / THOT on Hedera,
 * the governed account's roles, the MASTERMIND lineage) on AgenticPlace's ladder (privilege-tiers.json).
 *
 * Zero dependencies. Browser wallets are found through EIP-6963. WalletConnect is optional: its module is fetched
 * from esm.sh only when picked, and needs a Reown project ID (<meta name="walletconnect-project-id">).
 *
 *   <meta name="login333" content="https://…/login333">   the server; default: same-origin /login333, or
 *                                                          http://127.0.0.1:8333/login333 when the page is local
 *   <div id="ap-login"></div>  <script src="ap-login.js"></script>
 *   document.addEventListener('aplogin', (e) => e.detail)  → { address, rung, recognized, errors, token, provider } | null
 *   APLogin.state()  APLogin.provider()  APLogin.signOut()
 */
(function (root) {
  'use strict';
  var KEY = 'aplogin.session.v1';
  var WC_MODULE = 'https://esm.sh/@walletconnect/ethereum-provider@2.26.1';
  var meta = function (n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content.trim() : ''; };
  var local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
  var BASE = (meta('login333') || (local ? 'http://127.0.0.1:8333/login333' : location.origin + '/login333')).replace(/\/+$/, '');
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
    return fetch(BASE + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('login333 answered ' + r.status)); return j; });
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
  function signIn(p, via) {
    var address;
    status('asking ' + via + ' for an account…');
    return p.request({ method: 'eth_requestAccounts' }).then(function (a) {
      if (!a || !a.length) throw new Error('the wallet gave no account');
      address = a[0];
      return p.request({ method: 'eth_chainId' }).catch(function () { return '0x1'; });
    }).then(function (hex) {
      var id = parseInt(hex, 16);
      // the message names the wallet's chain when login333 knows it; Ethereum otherwise (EOA signatures are chain-free)
      return api('/health').then(function (h) {
        var known = h.chains.map(function (c) { return Number(c.id.split(':')[1]); });
        return api('/challenge?chain=' + (known.indexOf(id) >= 0 ? id : 1) + '&address=' + address);
      });
    }).then(function (ch) {
      status('sign the message in ' + via + ' (free, nothing is sent)');
      return p.request({ method: 'personal_sign', params: [hexUtf8(ch.message), ch.address] }).then(function (sig) {
        return api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: ch.nonce, signature: sig }) });
      });
    }).then(function (v) {
      provider = p; attach(p);
      var rec = v.recognition || {};
      current = { address: v.address, token: v.token, exp: v.exp, via: via, rung: rec.rung || null, recognized: rec.recognized || [], errors: rec.errors || [] };
      save(current); status(''); emit();
      return current;
    }).catch(function (e) {
      status(e && e.code === 4001 ? 'you declined in the wallet' : ('sign-in failed: ' + (e && e.message || e)), true);
      throw e;
    });
  }
  function attach(p) {
    if (!p || !p.on || p.__aplogin) return; p.__aplogin = true;
    p.on('accountsChanged', function (a) { if (current && (!a.length || a[0].toLowerCase() !== current.address.toLowerCase())) signOut(); });
  }
  function signOut() { if (provider && provider.disconnect) { try { provider.disconnect(); } catch (e) { /* injected wallets */ } } current = null; provider = null; save(null); emit(); }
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
    '.apl .r{display:inline-block;padding:.05rem .5rem;border-radius:4px;border:1px solid var(--apg);color:var(--apg);background:var(--apgd);font:500 11px "Fira Code",monospace;margin-left:.4rem;letter-spacing:.05em}.apl ul{margin:.4rem 0;padding-left:1.1rem}.apl li{margin:.15rem 0}.apl li::marker{color:var(--apg)}';
  var open = false, msg = '', msgBad = false;
  function status(t, bad) { msg = t; msgBad = !!bad; render(); }
  function render() {
    if (!ui) return;
    var btn = current
      ? el('button', { class: 'on', on: { click: function () { open = !open; render(); } }, title: current.address }, short(current.address), current.rung ? el('span', { class: 'r' }, current.rung.label + ' · ' + current.rung.rank) : null)
      : el('button', { on: { click: function () { open = !open; render(); } } }, 'Connect');
    var panel = null;
    if (open) {
      if (current) {
        var rec = (current.recognized || []);
        panel = el('div', { class: 'p' }, el('div', { class: 'h' }, 'login333', el('span', {}, 'connected')),
          el('div', {}, el('b', {}, short(current.address)), current.rung ? el('span', { class: 'r' }, current.rung.label) : null),
          el('div', { class: 'm' }, current.rung && current.rung.by ? current.rung.by : 'signed in'),
          rec.length ? el('ul', {}, rec.map(function (h) { return el('li', {}, h.label, el('span', { class: 'm' }, ' · ' + h.detail)); })) : el('div', { class: 'm' }, 'No holdings recognised: a signed wallet is a member.'),
          (current.errors || []).length ? el('div', { class: 'm' }, 'Unchecked (RPC did not answer): ' + current.errors.map(function (e) { return e.id; }).join(', ')) : null,
          provider ? null : el('div', { class: 'm' }, 'Restored session: reconnect a wallet to sign transactions.'),
          el('button', { on: { click: signOut } }, 'Sign out'));
      } else {
        var list = Array.from(wallets.values()).map(function (w) {
          var icon = typeof w.info.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg);/.test(w.info.icon) ? el('img', { src: w.info.icon, alt: '' }) : null;
          return el('button', { on: { click: function () { signIn(w.provider, w.info.name).catch(function () {}); } } }, icon, w.info.name);
        });
        panel = el('div', { class: 'p' }, el('div', { class: 'h' }, 'login333', el('span', {}, 'connect a wallet')),
          el('div', { class: 'm' }, 'Sign a free message to prove the wallet is yours. AgenticPlace then reads what it holds, live, and shows your rung.'),
          list.length ? list : el('div', { class: 'm' }, 'No browser wallet found.'),
          el('button', { on: { click: walletConnect } }, 'WalletConnect (QR)'),
          el('div', { class: 'm' }, 'EVM wallets today. login333 also verifies Bitcoin, Solana and Algorand signatures; those families are not on this server yet.'),
          el('div', { class: 'm' }, 'Server: ' + BASE));
      }
      if (msg) panel.append(el('div', { class: msgBad ? 'm e' : 'm' }, msg));
    }
    ui.replaceChildren(btn, panel || '');
  }
  function mount(target) {
    ui = typeof target === 'string' ? document.getElementById(target) : target;
    if (!ui) return; ui.classList.add('apl');
    if (!document.getElementById('apl-css')) document.head.append(el('style', { id: 'apl-css' }, CSS));
    document.addEventListener('click', function (e) { if (open && document.contains(e.target) && !ui.contains(e.target)) { open = false; render(); } }); // a re-rendered (detached) target is inside
    render(); restore();
  }
  root.APLogin = { mount: mount, signIn: signIn, signOut: signOut, state: function () { return current; }, provider: function () { return provider; }, base: BASE };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount('ap-login'); }); else mount('ap-login');
})(typeof window !== 'undefined' ? window : this);
