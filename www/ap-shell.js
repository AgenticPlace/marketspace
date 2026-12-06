/* ap-shell.js: the one header and footer of the marketspace site. Put it first in <body>:
 *     <script src="ap-shell.js" data-root="" data-page="bridge"></script>
 * data-root is the relative path back to www/ ("" in www/, "../" one folder down), so the site works under any
 * folder (for example /marketspace/). data-page marks the current entry. It runs synchronously, so #ap-login exists
 * before ap-login.js mounts. No dependencies, no network. */
(function () {
  'use strict';
  var me = document.currentScript, root = me.getAttribute('data-root') || '', page = me.getAttribute('data-page') || '';
  var MAIN = [
    ['bridge', 'drawbridge/index.html', 'Bridge'],
    ['pai', 'pai.html', 'PAI'],
    ['agents', 'registry.html', 'Agents'],
    ['register', 'register.html', 'Register'],
    ['mint', 'mint.html', 'Mint'],
    ['names', 'names.html', 'Names'],
    ['contracts', 'contracts.html', 'Contracts'],
    ['docs', 'docs/index.html', 'Docs'],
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
    ['drawbridge/faq.html', 'Bridge FAQ'],
    ['drawbridge/technical.html', 'Technical reference'],
    ['docs/index.html', 'Documentation'],
    ['https://github.com/AgenticPlace/marketspace', 'Source']
  ];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function href(h) { return /^https?:/.test(h) ? h : root + h; }
  function links(list) {
    return list.map(function (l) {
      return '<a href="' + esc(href(l[1])) + '"' + (l[0] === page ? ' aria-current="page"' : '') + '>' + esc(l[2]) + '</a>';
    }).join('');
  }
  // The Drawbridge is its own product inside AgenticPlace: its pages (data-page "bridge", "bridge-faq", "bridge-tech")
  // carry its own name and its own short menu, with one link back to AgenticPlace.
  var isBridge = /^bridge/.test(page);
  var BRIDGE = [
    ['bridge', 'drawbridge/index.html', 'Bridge'],
    ['pai', 'pai.html', 'PAI'],
    ['bridge-faq', 'drawbridge/faq.html', 'How it works'],
    ['bridge-tech', 'drawbridge/technical.html', 'Technical'],
    ['diagnostics', 'diagnostics/index.html', 'Status']
  ];
  document.documentElement.setAttribute('data-page', page);
  // the mark: a drawbridge, deck down
  var MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M4 20V6l3-2 3 2v14"/><path d="M10 15h10"/><path d="M10 7l10 8" stroke-dasharray="2 2.5" stroke-width="1.4"/></svg>';
  me.insertAdjacentHTML('beforebegin',
    '<header class="shell"><div class="wrap shell-row">' +
    (isBridge
      ? '<a class="brand wordmark" href="' + esc(root) + 'drawbridge/index.html">' + MARK + 'DRAWBRIDGE</a>' +
        '<nav class="nav" aria-label="Drawbridge">' + links(BRIDGE) + '</nav>'
      : '<a class="brand" href="' + esc(root) + 'index.html">' + MARK + 'AgenticPlace</a>' +
        '<nav class="nav" aria-label="Main">' + links(MAIN) + '</nav>') +
    (isBridge ? '<nav class="nav ops" aria-label="AgenticPlace"><a class="by" href="' + esc(root) + 'index.html">by AgenticPlace</a></nav>'
      : '<nav class="nav ops" aria-label="Operations">' + links(OPS) + '</nav>') +
    '<div id="ap-login"></div>' +
    '</div></header>');
  function foot() {
    if (document.querySelector('footer.foot')) return;
    var f = document.createElement('footer'); f.className = 'foot';
    f.innerHTML = '<div class="wrap foot-row"><span>' + (isBridge ? 'DRAWBRIDGE, a bridge by AgenticPlace. On testnets.' : 'AgenticPlace marketspace, on testnets. ETHGlobal Agentic Markets 2026.') + '</span><nav aria-label="Footer">' +
      FOOT.map(function (l) { return '<a href="' + esc(href(l[0])) + '">' + esc(l[1]) + '</a>'; }).join('') + '</nav></div>';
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
  var UIF_V = '1';
  function command() {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = root + 'ap-uif.css?v=' + UIF_V; document.head.appendChild(l);
    var a = document.createElement('script'); a.src = root + 'ultimate-input.js?v=' + UIF_V;
    a.onload = function () { var b = document.createElement('script'); b.src = root + 'ap-uif.js?v=' + UIF_V; b.setAttribute('data-root', root); document.body.appendChild(b); };
    document.body.appendChild(a);
  }
  function ready() { foot(); colours(); command(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
