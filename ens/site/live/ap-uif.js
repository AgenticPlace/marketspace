/* ap-uif.js: the Marketspace command field. It is <ultimate-input> (www/ultimate-input.js: draggable, resizable,
 * dockable, with a transcript and command history) in the site's colours, wired to the site: type a word to find a
 * name, or a command to go somewhere. The round "Command" button opens it and, pressed again, puts it away; Esc or
 * "close" hides it too. The output can be pulled off the input (drag the seam, SPLIT, or type split) and stays tied
 * to it by a line. Loaded by ap-shell.js. */
(function () {
  'use strict';
  var me = document.currentScript, root = (me && me.getAttribute('data-root')) || '';
  var set = (function () { try { return localStorage.getItem('nameDesk'); } catch (e) { return null; } })();
  var DESK = set ? set.replace(/\/$/, '') : /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? 'http://127.0.0.1:8402' : 'https://agents.agenticplace.pythai.net';
  var field = null, btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'uif-open'; btn.textContent = 'Command'; btn.setAttribute('aria-label', 'Open or close the command field'); btn.setAttribute('aria-expanded', 'false');
  var go = function (path) { location.href = root + path; };
  var HELP = [
    'Type a word to find a name under bankon.eth, or one of these. Tab completes a command.',
    '  agent <name>       the whole flow for one agent: register, name, iNFT, THOT, bridge',
    '  register [name]    step 1: the ERC-8004 registration, with the name filled in',
    '  mint [name]        open the iNFT builder, with the name filled in',
    '  name <word>        list free names like it, with prices',
    '  claim <word>       open the mint page on word.bankon.eth, ready to pay',
    '  records <name>     its agenticrecords: write them, send the name, or sell it (also: send, sell, buy)',
    '  lookup <name.eth>  its address and records (or a 0x address: its name)',
    '  inft [id]          one agent token      dnft [id]   its versions',
    '  connect            connect your wallet (shares your address; signs nothing)',
    '  balance [0x…]      what the address holds on Hedera testnet and Base Sepolia',
    '  quote <word>       what word.bankon.eth costs, in each coin you can pay with',
    '  deliveries [0x…]   what has been delivered to the address: agent tokens, PAI, names',
    '  rage <words>       search with RAGE: the articles, RAGE\'s own documents, the DeltaVerse',
    '  bridge [hedera]    the Drawbridge, Base to Hedera, or from Hedera back\n  thot  pai  contracts  agents  docs  home',
    '  split / join       pull the output off the input, or put it back',
    '  theme <name>       change the colours   close       hide this field'
  ];
  var PAGES = { bridge: 'drawbridge/index.html', pai: 'pai.html', contracts: 'contracts.html', agents: 'registry.html', register: 'register.html', docs: 'docs/index.html', home: 'index.html', names: 'names.html', thot: 'thot.html', inft: 'mint.html', crossings: 'drawbridge/crossings.html', hedera: 'hedera.html', ens: 'ens.html', uniswap: 'uniswap.html', diagnostics: 'diagnostics/index.html' };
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
  // The flow of register.html, in the field: one name, five steps, each a command that opens its tool already filled in.
  function label(name) { return String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63); }
  function agentFlow(name, say) {
    var l = label(name);
    if (!l) return say('Give the agent a name: agent my-agent');
    say('The flow for ' + name + '. Each line is a command; the common choice is already made.');
    say('  1  register ' + name + '        its ERC-8004 identity on Hedera testnet (needs a little HBAR)');
    say('  2  claim ' + l + '           request ' + l + '.bankon.eth (checking the price…)');
    say('  3  mint ' + name + '            its iNFT on Hedera testnet');
    say('  4  thot                    anchor a memory (minting needs the pillar role; the dry run does not)');
    say('  5  bridge                  USDC on Base Sepolia to hbarPAI on Hedera; bridge hedera for the way back');
    say('Steps 2 to 5 are optional, in any order. The same flow as a page: type register ' + name);
    fetch(DESK + '/names/search?parent=bankon.eth&q=' + encodeURIComponent(l)).then(function (r) { return r.json(); }).then(function (j) {
      var rows = j.results || [], x = rows.filter(function (r) { return r.label === l; })[0];
      if (x) say('  ' + x.name + ': ' + (x.status === 'available' ? 'available, ' + x.price : x.status));
      if (!x || x.status !== 'available') { var free = rows.filter(function (r) { return r.status === 'available'; }).slice(0, 3); if (free.length) say('  free names like it: ' + free.map(function (r) { return r.label + ' (' + r.price + ')'; }).join(', ')); }
    }).catch(function () { say('  The name desk did not answer, so the name was not checked.'); });
  }
  function run(text, say) {
    var parts = text.trim().split(/\s+/), cmd = parts[0].toLowerCase(), arg = parts.slice(1).join(' ');
    if (cmd === 'help' || cmd === '?') return HELP.forEach(say);
    if (cmd === 'close' || cmd === 'hide' || cmd === 'exit') return hide();
    if (cmd === 'split' || cmd === 'join') { field[cmd](); return; }
    if (cmd === 'connect' || cmd === 'wallet') return connect(say);
    if (cmd === 'balance' || cmd === 'balances') { var a1 = who(arg, say); return a1 && balance(a1, say); }
    if (cmd === 'deliveries' || cmd === 'delivered') { var a2 = who(arg, say); return a2 && deliveries(a2, say); }
    if (cmd === 'quote' && arg) return quote(arg.toLowerCase().replace(/\.bankon\.eth$/, ''), say);
    if (cmd === 'rage') { if (!window.APRage) return say('RAGE search is not loaded on this page.'); hide(); return window.APRage.open(arg); }
    if ((cmd === 'agent' || cmd === 'flow' || cmd === 'start') && !(cmd === 'agent' && !arg)) return agentFlow(arg, say);
    if (cmd === 'register' && arg) return go('register.html?name=' + encodeURIComponent(arg.slice(0, 64)));
    if (cmd === 'bridge' && arg) return go('drawbridge/index.html' + (/^(hedera|back)$/i.test(arg) ? '?from=hedera' : ''));
    if (cmd === 'mint') return go('mint.html' + (arg ? '?name=' + encodeURIComponent(arg) : ''));
    if (/^(records|send|sell|buy)$/.test(cmd)) return go('names-records.html' + (arg ? '?records=' + encodeURIComponent(arg.toLowerCase().replace(/\.bankon\.eth$/, '')) : ''));
    if (cmd === 'claim' && arg) return go('names.html?label=' + encodeURIComponent(arg.toLowerCase().replace(/(\.bankon\.eth|_overlord(\.ar\.io)?)$/, '')));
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
  // ── the ragebar inside the field: names listed as you type, before Enter ──
  // The ragebar (ragebar.js, unchanged) is attached to a hidden input in the field's own shadow tree, between the
  // transcript and the typing row. What is typed is passed to it only when it is a name to look for: one bare word,
  // or the word after name, claim or quote. Commands are not searched. ArrowDown walks into the results.
  var WORDS = { rage: 1, help: 1, connect: 1, balance: 1, deliveries: 1, mint: 1, lookup: 1, inft: 1, dnft: 1, theme: 1, close: 1, clear: 1, split: 1, join: 1, hide: 1, exit: 1, wallet: 1, agent: 1, flow: 1, start: 1 };
  // Tab completes the command being typed: the one match is written in, several are listed.
  var CMDS = ['agent', 'register', 'claim', 'records', 'send', 'sell', 'buy', 'name', 'quote', 'mint', 'thot', 'bridge', 'lookup', 'inft', 'dnft', 'connect', 'balance', 'deliveries', 'rage', 'pai', 'contracts', 'agents', 'docs', 'home', 'names', 'split', 'join', 'theme', 'help', 'close'];
  function complete(ta) {
    var v = ta.value; if (!v || /\s/.test(v)) return false;
    var hit = CMDS.filter(function (c) { return c.indexOf(v.toLowerCase()) === 0; });
    if (!hit.length) return false;
    if (hit.length === 1) { ta.value = hit[0] + ' '; ta.dispatchEvent(new Event('input')); }
    else field.echo(hit.join('  '));
    return true;
  }
  function wanted(text) {
    var p = text.trim().toLowerCase().split(/\s+/);
    if (p.length === 2 && /^(name|claim|quote)$/.test(p[0])) return p[1].replace(/\.bankon\.eth$/, '');
    if (p.length !== 1 || !p[0] || WORDS[p[0]] || PAGES[p[0]] || /^(name|claim|quote)$/.test(p[0])) return '';
    return /^[a-z0-9-]+$/.test(p[0]) ? p[0] : '';
  }
  function rage() {
    var sr = field.shadowRoot, ta = sr && sr.querySelector('textarea'), row = sr && sr.querySelector('.row');
    if (!ta || !row) return;
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = root + 'ragebar.css'; sr.appendChild(css);
    var st = document.createElement('style');
    st.textContent = '.rb-wrap{--rb-green:var(--acc);--rb-hot:var(--bad);--rb-ink:var(--ink);--rb-dim:var(--mute);max-width:none;margin:0 .6rem;flex:none}' +
      '.rb-canvas{display:none}.rb-meter{background:var(--line);margin:4px 0 0}.rb-stat{margin:4px 2px 0}.rb-stat:empty{display:none}' +
      '.rb-list{margin:6px 0 4px;max-height:9.5rem;gap:4px}.rb-list a{background:var(--sunk);border-color:var(--line);padding:6px 10px;font-family:var(--mono)}' +
      '.rb-list a:hover,.rb-list a:focus{background:var(--sunk);border-color:var(--acc)}';
    sr.appendChild(st);
    var probe = document.createElement('input'); probe.type = 'search'; probe.hidden = true; probe.tabIndex = -1; probe.setAttribute('aria-hidden', 'true');
    row.parentNode.insertBefore(probe, row);
    function start() {
      window.Ragebar.attach(probe, {
        endpoint: root + 'arns-records.json?q=', perPage: 6, minChars: 2, debounce: 320,
        parse: function (j) {
          // ar.io names under overlord, from the snapshot of its records (arns-records.json); the Names page reads them live
          var label = String(probe.value || '').trim().toLowerCase().replace(/[\s._]+/g, '-'), rec = (j && j.records) || {}, name = label + '_overlord';
          if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 54) return [];
          return [rec[label] ? { title: name + ' · taken: open it', url: 'https://' + name + '.ar.io/' } : { title: 'Mint ' + name + ' on ar.io', url: root + 'names.html?label=' + encodeURIComponent(label) }];
        },
        total: function () { return null; },
        texts: { searching: 'Checking names under overlord…', empty: 'No name fits that.', error: 'The list of names could not be read.', more: '' }
      });
      var feed = function () { var q = wanted(ta.value); if (probe.value === q) return; probe.value = q; probe.dispatchEvent(new Event('input')); };
      ta.addEventListener('input', feed);
      field.addEventListener('ui:send', function () { setTimeout(function () { probe.value = ''; probe.dispatchEvent(new Event('input')); }, 0); });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Tab' && !e.shiftKey && complete(ta)) { e.preventDefault(); e.stopPropagation(); return; }
        var first = e.key === 'ArrowDown' && sr.querySelector('.rb-list a');
        if (first) { e.preventDefault(); e.stopPropagation(); first.focus(); }
      }, true);
      sr.addEventListener('keydown', function (e) { if (e.key === 'Escape' && e.target.closest && e.target.closest('.rb-list')) { e.stopPropagation(); ta.focus(); } }, true);
      feed();
    }
    if (window.Ragebar) return start();
    var js = document.createElement('script'); js.src = root + 'ragebar.js'; js.onload = start; document.head.appendChild(js);
  }
  // The two round buttons sit in the lower right corner. On a window too narrow to hold the docked field beside them,
  // the field's bottom station is raised so the field stands above the buttons and they can always be pressed.
  function stations() {
    var st = document.documentElement.style;
    st.setProperty('--dv-x-bottom', String(Math.round(innerWidth / 2)));
    st.setProperty('--dv-y-bottom', String(innerHeight - (innerWidth < 1180 ? 72 : 26)));
  }
  stations(); addEventListener('resize', stations);
  function show() {
    if (!field) {
      field = document.createElement('ultimate-input');
      field.setAttribute('storage-key', 'marketspace'); field.setAttribute('mode', 'terminal'); field.setAttribute('dock', 'bottom'); field.setAttribute('w', '620'); field.setAttribute('h', '300');
      field.setAttribute('placeholder', 'A name, or a command. Type help.');
      document.body.appendChild(field);
      field.addEventListener('ui:send', function (e) { run(String(e.detail.value || ''), function (t) { field.echo(t); }); });
      field.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
      setTimeout(function () { field.echo('Marketspace. Type a word to find a name, or help.'); }, 50);
      rage();
    }
    field.hidden = false; btn.setAttribute('aria-expanded', 'true');
    setTimeout(function () { var t = field.shadowRoot && field.shadowRoot.querySelector('textarea'); if (t) t.focus(); }, 80);
  }
  function hide() { if (field) field.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
  btn.addEventListener('click', function () { if (field && !field.hidden) hide(); else show(); });
  // "/" belongs to RAGE search (ap-rage.js), as on rage.pythai.net. This field opens from its button, or "rage" from here.
  if (document.body) document.body.appendChild(btn); else document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(btn); });
  window.APCommand = { open: show, close: hide, run: function (t) { show(); run(t, function (x) { field.echo(x); }); } };
})();
