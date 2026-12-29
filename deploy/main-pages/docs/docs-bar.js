// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* docs-bar.js: the main site's own menu and footer on its documentation. ap-shell.js has just drawn the test network's. */
(function () {
  'use strict';
  var row = document.querySelector('header.shell .shell-row'), at = { main: '../', net: '../../' }; if (!row) return;
  function nav(list, label, cls) { var n = document.createElement('nav'); n.className = cls; n.setAttribute('aria-label', label); list.forEach(function (l) { var a = document.createElement('a'); a.href = l[0]; a.textContent = l[1]; if (l[2]) a.setAttribute('aria-current', 'page'); n.appendChild(a); }); return n; }
  Array.prototype.forEach.call(row.querySelectorAll('.nav'), function (n) { n.remove(); });
  var login = document.getElementById('ap-login'); if (login) login.remove();   // reading asks nothing of a wallet
  row.appendChild(nav([[at.main + 'index.html', 'Name'], [at.main + 'mint.html', 'iNFT'], [at.main + 'thot.html', 'THOT'], [at.main + 'dnft.html', 'dNFT'], [at.main + 'agents.html', 'Agents'], ['index.html', 'Documentation', true]], 'Main', 'nav'));
  document.addEventListener('DOMContentLoaded', function () {
    var f = document.querySelector('footer.foot .foot-row'); if (!f) return; f.textContent = '';
    var s = document.createElement('span'); s.textContent = 'AgenticPlace marketspace, on Ethereum and Base.'; f.appendChild(s);
    f.appendChild(nav([['contracts.html', 'Contracts'], ['trust.html', 'What is checked'], [at.main + 'mint-faq.html', 'iNFT FAQ'], [at.main + 'thot-faq.html', 'THOT FAQ'], [at.net + 'docs/index.html', 'Test network documentation'], ['https://github.com/AgenticPlace/marketspace', 'Source']], 'Footer', ''));
  });
})();
