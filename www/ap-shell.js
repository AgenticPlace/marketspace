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
    ['agents', 'registry.html', 'Agents'],
    ['register', 'register.html', 'Register'],
    ['docs', 'docs/index.html', 'Docs'],
    ['faq', 'faq.html', 'FAQ']
  ];
  var OPS = [
    ['diagnostics', 'diagnostics/index.html', 'Diagnostics'],
    ['overlord', 'overlord/index.html', 'OVERLORD']
  ];
  var FOOT = [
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
  // the mark: a drawbridge, deck down
  var MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M4 20V6l3-2 3 2v14"/><path d="M10 15h10"/><path d="M10 7l10 8" stroke-dasharray="2 2.5" stroke-width="1.4"/></svg>';
  me.insertAdjacentHTML('beforebegin',
    '<header class="shell"><div class="wrap shell-row">' +
    '<a class="brand" href="' + esc(root) + 'index.html">' + MARK + 'AgenticPlace</a>' +
    '<nav class="nav" aria-label="Main">' + links(MAIN) + '</nav>' +
    '<nav class="nav ops" aria-label="Operations">' + links(OPS) + '</nav>' +
    '<div id="ap-login"></div>' +
    '</div></header>');
  function foot() {
    if (document.querySelector('footer.foot')) return;
    var f = document.createElement('footer'); f.className = 'foot';
    f.innerHTML = '<div class="wrap foot-row"><span>AgenticPlace marketspace, on testnets. ETHGlobal Agentic Markets 2026.</span><nav aria-label="Footer">' +
      FOOT.map(function (l) { return '<a href="' + esc(href(l[0])) + '">' + esc(l[1]) + '</a>'; }).join('') + '</nav></div>';
    document.body.appendChild(f);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', foot); else foot();
})();
