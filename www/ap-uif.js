/* ap-uif.js: the Marketspace command field. It is <ultimate-input> (www/ultimate-input.js: draggable, resizable,
 * dockable, with a transcript and command history) in the site's colours, wired to the site: type a word to find a
 * name, or a command to go somewhere. A round "Command" button opens it; Esc or "close" hides it. Loaded by ap-shell.js. */
(function () {
  'use strict';
  var me = document.currentScript, root = (me && me.getAttribute('data-root')) || '';
  var set = (function () { try { return localStorage.getItem('nameDesk'); } catch (e) { return null; } })();
  var DESK = set ? set.replace(/\/$/, '') : /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? 'http://127.0.0.1:8402' : 'https://agents.agenticplace.pythai.net';
  var field = null, btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'uif-open'; btn.textContent = 'Command'; btn.setAttribute('aria-label', 'Open the command field');
  var go = function (path) { location.href = root + path; };
  var HELP = [
    'Type a word to find a name under bankon.eth, or one of these:',
    '  mint [name]        open the iNFT builder, with the name filled in',
    '  name <word>        list free names like it, with prices',
    '  claim <word>       open the name desk on word.bankon.eth, ready to pay',
    '  lookup <name.eth>  its address and records (or a 0x address: its name)',
    '  inft [id]          one agent token      dnft [id]   its versions',
    '  connect            connect your wallet (shares your address; signs nothing)',
    '  balance [0x…]      what the address holds on Hedera testnet and Base Sepolia',
    '  quote <word>       what word.bankon.eth costs, in each coin you can pay with',
    '  deliveries [0x…]   what has been delivered to the address: agent tokens, PAI, names',
    '  bridge  pai  contracts  agents  register  docs  home',
    '  theme <name>       change the colours   close       hide this field'
  ];
  var PAGES = { bridge: 'drawbridge/index.html', pai: 'pai.html', contracts: 'contracts.html', agents: 'registry.html', register: 'register.html', docs: 'docs/index.html', home: 'index.html', names: 'names.html', hedera: 'hedera.html', ens: 'ens.html', uniswap: 'uniswap.html', diagnostics: 'diagnostics/index.html' };
  function names(word, say) {
    say('Checking names like ' + word + ' under bankon.eth…');
    fetch(DESK + '/names/search?parent=bankon.eth&q=' + encodeURIComponent(word)).then(function (r) { return r.json(); }).then(function (j) {
      var rows = (j.results || []).slice(0, 6);
      if (!rows.length) return say('No name fits that. Use letters, digits and hyphens.');
      rows.forEach(function (r) { say('  ' + r.name + '  ' + (r.status === 'available' ? r.price : r.status)); });
      var free = rows.filter(function (r) { return r.status === 'available'; })[0];
      if (free) say('To mint one, type: claim ' + free.label);
    }).catch(function () { say('The name desk did not answer. Try again in a moment.'); });
  }
  // ── the crypto side: what goes in (your wallet, what you pay) and what is delivered (tokens, PAI, names) ──
  var me0 = null, MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';
  var RPC = { base: 'https://sepolia.base.org', hedera: 'https://testnet.hashio.io/api' };
  var T = { usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', pai: '0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE', inft: '0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953', hbarPai: '0.0.11740529' };
  function rpc(net, method, params) { return fetch(RPC[net], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) }).then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(j.error.message); return j.result; }); }
  function units(hex, dec, show) { var v = BigInt(hex || '0x0'), d = 10n ** BigInt(dec), w = v / d, f = (v % d).toString().padStart(dec, '0').slice(0, show || 4).replace(/0+$/, ''); return w + (f ? '.' + f : ''); }
  function balOf(net, token, who) { return rpc(net, 'eth_call', [{ to: token, data: '0x70a08231000000000000000000000000' + who.slice(2).toLowerCase() }, 'latest']); }
  function who(arg, say) { if (/^0x[0-9a-fA-F]{40}$/.test(arg)) return arg; if (me0) return me0; say('Connect first (type connect), or give a 0x address.'); return null; }
  function connect(say) {
    if (!window.ethereum) return say('No browser wallet found. Install one, or give a 0x address to balance and deliveries.');
    say('Asking your wallet for its address. Nothing is signed.');
    window.ethereum.request({ method: 'eth_requestAccounts' }).then(function (a) { me0 = a && a[0]; say(me0 ? 'Connected: ' + me0 : 'The wallet gave no address.'); }).catch(function (e) { say('Not connected: ' + String(e && e.message || e).split('\n')[0]); });
  }
  function hederaOf(a) { return fetch(MIRROR + '/accounts/' + a + '?transactions=false').then(function (r) { return r.status === 404 ? null : r.json(); }); }
  function balance(a, say) {
    say('Reading ' + a.slice(0, 6) + '…' + a.slice(-4) + ' on both chains…');
    hederaOf(a).then(function (h) {
      if (!h || !h.account) return say('Hedera testnet: no account for this address yet.');
      var p = (h.balance.tokens || []).filter(function (t) { return t.token_id === T.hbarPai; })[0];
      say('Hedera testnet, account ' + h.account + ': ' + units('0x' + BigInt(h.balance.balance).toString(16), 8) + ' HBAR, ' + (p ? units('0x' + BigInt(p.balance).toString(16), 6, 6) : '0') + ' hbarPAI, ' + (h.balance.tokens || []).filter(function (t) { return t.balance > 0 && t.token_id !== T.hbarPai; }).length + ' other tokens');
    }).catch(function () { say('Hedera testnet could not be read.'); });
    Promise.all([rpc('base', 'eth_getBalance', [a, 'latest']), balOf('base', T.usdc, a), balOf('base', T.pai, a)]).then(function (r) {
      say('Base Sepolia: ' + units(r[0], 18) + ' ETH, ' + units(r[1], 6, 6) + ' USDC, ' + units(r[2], 18, 6) + ' basePAI');
    }).catch(function () { say('Base Sepolia could not be read.'); });
  }
  function quote(word, say) {
    say('Asking the name desk what ' + word + '.bankon.eth costs…');
    fetch(DESK + '/names/quote?parent=bankon.eth&label=' + encodeURIComponent(word)).then(function (r) { return r.json(); }).then(function (q) {
      if (q.error) return say(q.error);
      say(q.name + (q.available ? ' is free to request.' : ' is not available.') + (q.price ? ' Price: ' + q.price.amount + ' ' + q.price.token + ' on ' + q.price.network + '.' : ''));
      ((q.pay && q.pay.options) || []).forEach(function (o) { say('  pay in ' + o.coin + ': ' + (o.unavailable ? 'not built' : o.amount + ' ' + o.coin + ', ' + (o.steps || []).length + ' transaction' + ((o.steps || []).length === 1 ? '' : 's'))); });
      if (q.available) say('The payment waits in the escrow until bankon.eth accepts or rejects. To pay, type: claim ' + word);
    }).catch(function () { say('The name desk did not answer. Try again in a moment.'); });
  }
  function deliveries(a, say) {
    say('What has been delivered to ' + a.slice(0, 6) + '…' + a.slice(-4) + ':');
    balOf('hedera', T.inft, a).then(function (n) { say('  agent tokens (iNFT) on Hedera testnet: ' + BigInt(n || '0x0')); }).catch(function () { say('  agent tokens: Hedera could not be read.'); });
    hederaOf(a).then(function (h) { var p = h && h.balance && (h.balance.tokens || []).filter(function (t) { return t.token_id === T.hbarPai; })[0]; say('  hbarPAI on Hedera testnet (arrives by a crossing from Base): ' + (p ? units('0x' + BigInt(p.balance).toString(16), 6, 6) : '0')); }).catch(function () {});
    balOf('base', T.pai, a).then(function (v) { say('  basePAI on Base Sepolia (from a deposit or a crossing): ' + units(v, 18, 6)); }).catch(function () {});
    fetch(DESK + '/names/orders').then(function (r) { return r.json(); }).then(function (j) {
      var mine = (j.orders || []).filter(function (o) { return String(o.owner).toLowerCase() === a.toLowerCase(); });
      say('  names paid for at the desk: ' + (mine.length ? mine.map(function (o) { return o.name; }).join(', ') : 'none') + '. Requests waiting in the escrow are listed on the Names page.');
    }).catch(function () { say('  names: the desk did not answer.'); });
  }
  function run(text, say) {
    var parts = text.trim().split(/\s+/), cmd = parts[0].toLowerCase(), arg = parts.slice(1).join(' ');
    if (cmd === 'help' || cmd === '?') return HELP.forEach(say);
    if (cmd === 'close' || cmd === 'hide' || cmd === 'exit') return hide();
    if (cmd === 'connect' || cmd === 'wallet') return connect(say);
    if (cmd === 'balance' || cmd === 'balances') { var a1 = who(arg, say); return a1 && balance(a1, say); }
    if (cmd === 'deliveries' || cmd === 'delivered') { var a2 = who(arg, say); return a2 && deliveries(a2, say); }
    if (cmd === 'quote' && arg) return quote(arg.toLowerCase().replace(/\.bankon\.eth$/, ''), say);
    if (cmd === 'mint') return go('mint.html' + (arg ? '?name=' + encodeURIComponent(arg) : ''));
    if (cmd === 'claim' && arg) return go('names.html?parent=bankon.eth&label=' + encodeURIComponent(arg.toLowerCase().replace(/\.bankon\.eth$/, '')));
    if (cmd === 'lookup' && arg) return go(/^0x[0-9a-fA-F]{40}$/.test(arg) ? 'ens/index.html?q=' + encodeURIComponent(arg) : 'ens.html?name=' + encodeURIComponent(arg.toLowerCase()));
    if (cmd === 'inft' || cmd === 'dnft') return go(cmd + '.html' + (/^\d+$/.test(arg) ? '?id=' + arg : ''));
    if (cmd === 'theme') {
      if (window.APTheme && typeof window.APTheme.set === 'function') { window.APTheme.set(arg); return say(arg ? 'Theme: ' + arg : 'Theme reset.'); }
      return say('Themes are not loaded on this page.');
    }
    if (PAGES[cmd] && !arg) return go(PAGES[cmd]);
    if (cmd === 'name' && arg) return names(arg.toLowerCase(), say);
    if (/^0x[0-9a-fA-F]{40}$/.test(text.trim()) || /\.[a-z]{2,}$/i.test(text.trim())) return run('lookup ' + text.trim(), say);
    if (parts.length === 1) return names(cmd, say);
    say('Not a command. Type help.');
  }
  function show() {
    if (!field) {
      field = document.createElement('ultimate-input');
      field.setAttribute('storage-key', 'marketspace'); field.setAttribute('mode', 'terminal'); field.setAttribute('dock', 'bottom'); field.setAttribute('w', '620'); field.setAttribute('h', '300');
      field.setAttribute('placeholder', 'A name, or a command. Type help.');
      document.body.appendChild(field);
      field.addEventListener('ui:send', function (e) { run(String(e.detail.value || ''), function (t) { field.echo(t); }); });
      field.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
      setTimeout(function () { field.echo('Marketspace. Type a word to find a name, or help.'); }, 50);
    }
    field.hidden = false; btn.hidden = true;
    setTimeout(function () { var t = field.shadowRoot && field.shadowRoot.querySelector('textarea'); if (t) t.focus(); }, 80);
  }
  function hide() { if (field) field.hidden = true; btn.hidden = false; btn.focus(); }
  btn.addEventListener('click', show);
  document.addEventListener('keydown', function (e) { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') && !(e.target && e.target.isContentEditable) && e.target.tagName !== 'ULTIMATE-INPUT') { e.preventDefault(); show(); } });
  if (document.body) document.body.appendChild(btn); else document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(btn); });
  window.APCommand = { open: show, close: hide, run: function (t) { show(); run(t, function (x) { field.echo(x); }); } };
})();
