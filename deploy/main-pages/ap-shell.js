/* ap-shell.js: the one header and footer of the marketspace site. Put it first in <body>:
 *     <script src="ap-shell.js" data-root="" data-page="bridge"></script>
 * data-root is the relative path back to www/ ("" in www/, "../" one folder down), so the site works under any
 * folder (for example /marketspace/). data-page marks the current entry. It runs synchronously, so #ap-login exists
 * before ap-login.js mounts. No dependencies, no network. */
(function () {
  'use strict';
  var me = document.currentScript, root = me.getAttribute('data-root') || '', page = me.getAttribute('data-page') || '';
  // The four tools first, each on its own page; then what they work on. Contracts and the docs are in the footer.
  var MAIN = [
    ['bridge', 'drawbridge/index.html', 'Bridge'],
    ['names', 'names.html', 'Names'],
    ['mindx', 'main/', 'mindX'],
    ['mint', 'mint.html', 'iNFT'],
    ['thot', 'thot.html', 'THOT'],
    ['pai', 'pai.html', 'PAI'],
    ['agents', 'registry.html', 'Agents'],
    ['register', 'register.html', 'Register'],
    ['faq', 'faq.html', 'FAQ']
  ];
  var OPS = [
    ['diagnostics', 'diagnostics/index.html', 'Diagnostics'],
    ['overlord', 'overlord/index.html', 'OVERLORD']
  ];
  var FOOT = [
    ['hedera.html', 'Hedera'],
    ['ens.html', 'ENS'],
    ['uniswap.html', 'Uniswap'],
    ['contracts.html', 'Contracts'],
    ['roadmap.html', 'Roadmap'],
    ['drawbridge/faq.html', 'Drawbridge FAQ'],
    ['names-faq.html', 'Names FAQ'],
    ['mint-faq.html', 'iNFT FAQ'],
    ['thot-faq.html', 'THOT FAQ'],
    ['drawbridge/technical.html', 'Technical reference'],
    ['docs/index.html', 'Documentation'],
    ['https://github.com/AgenticPlace/marketspace', 'Source']
  ];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function href(h) { return /^https?:/.test(h) ? h : root + h; }
  // A tool's side page marks its tool in the menu: data-page "names-desk" lights "names" when no entry is "names-desk".
  function links(list) {
    var pageName = (me.getAttribute('data-page') || '');
    var page = list === BRIDGE && pageName === 'bridge-tech' ? 'bridge-faq' : pageName; // the technical reference is the FAQ's deepest level
    var exact = list.some(function (l) { return l[0] === page; });
    return list.map(function (l) {
      var cur = exact ? l[0] === page : page.indexOf(l[0] + '-') === 0;
      return '<a href="' + esc(href(l[1])) + '"' + (cur ? ' aria-current="page"' : '') + '>' + esc(l[2]) + '</a>';
    }).join('');
  }
  // The Drawbridge is its own product inside AgenticPlace: its pages (data-page "bridge", "bridge-faq", "bridge-tech")
  // carry its own name and its own short menu, with one link back to AgenticPlace.
  // The other three tools do the same: each tool's pages carry its name, its own short menu and the link back.
  var BRIDGE = [
    ['bridge', 'drawbridge/index.html', 'Bridge'],
    ['bridge-crossings', 'drawbridge/crossings.html', 'Crossings'],
    ['pai', 'pai.html', 'PAI'],
    ['bridge-faq', 'drawbridge/faq.html', 'FAQ'] // how it works, then the technical reference and the live status, each opened from an answer
  ];
  var TOOLS = [
    { is: /^bridge/, word: 'DRAWBRIDGE', home: 'drawbridge/index.html', menu: BRIDGE, foot: 'DRAWBRIDGE, a bridge by AgenticPlace. On testnets.' },
    { is: /^(names|mindx|ens$)/, word: 'NAMES', home: 'names.html', foot: 'NAMES, for people and agents, by AgenticPlace. OVERLORD names on ar.io (Solana mainnet), mindX names in ENS (Ethereum); iNFT binding on the chains the suite is deployed to.', menu: [
      ['names', 'names.html', 'OVERLORD'],
      ['mindx', 'main/', 'mindX'],
      ['names-slots', 'docs/docs/reference/OVERLORD_SLOTS.html', 'Slots'],
      ['names-faq', 'names-faq.html', 'FAQ']] },   // the bankon.eth pages (records, look up, desk) are on the backburner: reachable, not in the menu
    { is: /^(mint|inft$|dnft$)/, word: 'iNFT', home: 'mint.html', foot: 'iNFT, a token an agent owns, by AgenticPlace. On testnets.', menu: [
      ['mint', 'mint.html', 'Mint'],
      ['mint-recent', 'mint-recent.html', 'Recent'],
      ['inft', 'inft.html', 'Look up'],
      ['dnft', 'dnft.html', 'dNFT'],
      ['mint-faq', 'mint-faq.html', 'FAQ']] },
    { is: /^thot/, word: 'THOT', home: 'thot.html', foot: 'THOT, an agent\'s reasoning anchored on chain, by AgenticPlace. On testnets.', menu: [
      ['thot', 'thot.html', 'Mint'],
      ['thot-lookup', 'thot-lookup.html', 'Look up'],
      ['thot-faq', 'thot-faq.html', 'FAQ']] }
  ];
  // main/ is the production copy on Base: there the iNFT and THOT menus stay inside it, and the footer names the chain
  if (root === '../' && /\/main\/[^\/]*$/.test(location.pathname)) TOOLS.forEach(function (t) {
    if (t.word !== 'iNFT' && t.word !== 'THOT') return;
    t.home = 'main/' + t.home; t.menu = t.menu.map(function (m) { return [m[0], 'main/' + m[1], m[2]]; }); t.foot = t.foot.replace('On testnets.', 'On Base.');
  });
  var TOOL = TOOLS.filter(function (t) { return t.is.test(page); })[0] || null;
  document.documentElement.setAttribute('data-page', page);
  if (TOOL) document.documentElement.setAttribute('data-tool', TOOL.word.toLowerCase());
  // the mark: a drawbridge, deck down
  var MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M4 20V6l3-2 3 2v14"/><path d="M10 15h10"/><path d="M10 7l10 8" stroke-dasharray="2 2.5" stroke-width="1.4"/></svg>';
  me.insertAdjacentHTML('beforebegin',
    '<header class="shell"><div class="wrap shell-row">' +
    (TOOL
      ? '<a class="brand wordmark" href="' + esc(root + TOOL.home) + '">' + MARK + esc(TOOL.word) + '</a>' +
        '<nav class="nav" aria-label="' + esc(TOOL.word) + '">' + links(TOOL.menu) + '</nav>'
      : '<a class="brand" href="' + esc(root) + 'index.html">' + MARK + 'AgenticPlace</a>' +
        '<nav class="nav" aria-label="Main">' + links(MAIN) + '</nav>') +
    (TOOL ? '<nav class="nav ops" aria-label="AgenticPlace"><a class="by" href="' + esc(root) + 'index.html">by AgenticPlace</a></nav>'
      : '<nav class="nav ops" aria-label="Operations">' + links(OPS) + '</nav>') +
    '<div id="ap-login"></div>' +
    '</div></header>');
  function foot() {
    if (document.querySelector('footer.foot')) return;
    var f = document.createElement('footer'); f.className = 'foot';
    f.innerHTML = '<div class="wrap foot-row"><span>' + (TOOL ? TOOL.foot : 'AgenticPlace marketspace, on testnets.') + '</span><nav aria-label="Footer">' +
      FOOT.map(function (l) { return '<a href="' + esc(href(l[0])) + '">' + esc(l[1]) + '</a>'; }).join('') + '</nav></div>' +
      // the standing posture, on every page: who holds the key, and the licences
      '<div class="wrap foot-rights">You hold your own private key: no page here asks for it. Key and encryption software is GPLv3, contracts Apache-2.0 where marked, the server side MIT and ISC (OpenBSD). <a href="' + esc(root) + 'faq.html#licence">Licence</a> · Marketspace © AgenticPlace © BANKON. All rights preserved.</div>';
    document.body.appendChild(f);
  }
  // Token names in their colours wherever they are written: the chain's prefix in the chain's colour, PAI in money green
  // (the classes are in ap.css). Text is left alone inside code, form controls, buttons, links' titles and drawings.
  var TOKENS = /(^|[^A-Za-z0-9_])((base|hbar|g|x|eth|pol|BTC)?PAI)(?![A-Za-z0-9_])/g;
  var SKIP = { CODE: 1, PRE: 1, SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, BUTTON: 1, TITLE: 1, NOSCRIPT: 1 };
  function skipped(n) {
    for (var e = n.parentNode; e && e.nodeType === 1; e = e.parentNode) {
      if (SKIP[e.tagName] || e.namespaceURI !== 'http://www.w3.org/1999/xhtml' || (e.classList && (e.classList.contains('tk') || e.classList.contains('mono') || e.classList.contains('cta')))) return true;
    }
    return false;
  }
  function tint(node) {
    if (!node.parentNode) return; // removed again before its turn came
    var t = node.nodeValue; if (t.indexOf('PAI') < 0 || skipped(node)) return;
    TOKENS.lastIndex = 0; var m, last = 0, frag = null;
    while ((m = TOKENS.exec(t))) {
      frag = frag || document.createDocumentFragment();
      var at = m.index + m[1].length;
      frag.append(t.slice(last, at));
      var w = document.createElement('span'); w.className = 'tk tk-' + (m[3] ? m[3].toLowerCase() : 'pai');
      if (m[3]) { var pre = document.createElement('span'); pre.className = 'pre'; pre.textContent = m[3]; w.append(pre); }
      var pai = document.createElement('span'); pai.className = 'pai'; pai.textContent = 'PAI'; w.append(pai);
      frag.append(w); last = at + m[2].length;
    }
    if (frag) { frag.append(t.slice(last)); node.parentNode.replaceChild(frag, node); }
  }
  function tintAll(root) {
    if (root.nodeType === 3) return tint(root);
    if (root.nodeType !== 1) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [], n;
    while ((n = w.nextNode())) if (n.nodeValue.indexOf('PAI') >= 0) list.push(n);
    list.forEach(tint);
  }
  function colours() {
    tintAll(document.body);
    new MutationObserver(function (ms) {
      ms.forEach(function (mu) {
        if (mu.type === 'characterData') tint(mu.target); else mu.addedNodes.forEach(tintAll);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  // "Copy" buttons anywhere: <button class="copy" data-copy="0x…">
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('button.copy'); if (!b || !navigator.clipboard) return;
    navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); }, function () { b.textContent = 'Select and copy'; });
  });
  // The command field (ap-uif.js: <ultimate-input> in the site's colours). UIF_V changes when those three files do,
  // because the host caches scripts for seven days and the build's ?v= stamp only covers tags written in the pages.
  // on a phone the links are one row that slides sideways: bring this page's link into view
  // and the second group of links (Diagnostics, OVERLORD) joins that row there, since the name row has no room for it
  try {
    var mainNav = document.querySelector('.shell .nav:not(.ops)');
    Array.prototype.forEach.call(document.querySelectorAll('.shell .nav.ops a'), function (a) { var c = a.cloneNode(true); c.classList.add('m-only'); mainNav.appendChild(c); });
  } catch (e) {}
  try { var here = document.querySelector('.shell .nav a[aria-current=page]'); if (here && here.scrollIntoView && innerWidth <= 720) here.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  var UIF_V = '22';
  function command() {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = root + 'ap-uif.css?v=' + UIF_V; document.head.appendChild(l);
    var a = document.createElement('script'); a.src = root + 'ultimate-input.js?v=' + UIF_V;
    // the commands (ap-commands.js) first: the Command field and the RAGE field's terminal both run them
    a.onload = function () {
      var c = document.createElement('script'); c.src = root + 'ap-commands.js?v=' + UIF_V; c.setAttribute('data-root', root);
      c.onload = function () { var b = document.createElement('script'); b.src = root + 'ap-uif.js?v=' + UIF_V; b.setAttribute('data-root', root); document.body.appendChild(b); };
      document.body.appendChild(c);
    };
    document.body.appendChild(a);
    // RAGE search (ap-rage.js: the ragebar of rage.pythai.net, set up for this site). It loads its field on first use.
    var r = document.createElement('script'); r.src = root + 'ap-rage.js?v=' + UIF_V; r.setAttribute('data-root', root); r.setAttribute('data-v', UIF_V); document.body.appendChild(r);
  }
  // 2026-12-18: the RAGE field and the Command field are off every page until their UI is wired correctly; the source
  // is in GATERAGE/ragebarclient (branch agenticplace-ragebar, field/). command() stays here, uncalled, for when they return.
  // The FAQs' Bottomless box asked the RAGE field: its form and the line about the field are hidden; its links stay.
  function noField() { var s = document.createElement('style'); s.textContent = '.bottomless>p:first-child,form.ask3{display:none}'; document.head.appendChild(s); }
  function ready() { foot(); colours(); noField(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
