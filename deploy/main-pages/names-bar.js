// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* names-bar.js: the top bar of the permaweb subminter. ap-shell.js has just drawn the site's header; this puts the names'
 * tabs and the wallet into it, before the page below is drawn. It holds no state: names.js runs the tabs and the wallet. */
(function () {
  'use strict';
  var head = document.querySelector('header.shell'), row = head && head.querySelector('.shell-row'), box = document.getElementById('nd-bar'); if (!row || !box) return;
  head.classList.add('nd');
  Array.prototype.forEach.call(row.querySelectorAll('.nav'), function (n) { n.remove(); });
  var tabs = box.querySelector('.nd-tabs'), wallet = box.querySelector('.nd-wallet'), login = document.getElementById('ap-login'), brand = row.querySelector('.brand');
  if (login) row.insertBefore(tabs, login); else row.appendChild(tabs);
  if (wallet) { row.appendChild(wallet); var slot = document.getElementById('nd-login'); if (login && slot) slot.appendChild(login); }   // one CONNECT in the bar: the site's own sign-in is inside its panel
  else if (login) login.style.display = 'none';   // a page that asks nothing of a wallet (permascalp.html)
  // which name this page is for, before anything is painted in its colours (names.js decides the same way)
  var q = new URLSearchParams(location.search), asked = q.get('name'), names = Array.prototype.map.call(tabs.querySelectorAll('[data-n]'), function (a) { return a.getAttribute('data-n'); }), root = document.documentElement;
  var n = names.indexOf(asked) >= 0 ? asked : root.getAttribute('data-page-name') || (['label', 'edit', 'target', 'root', 'inft'].some(function (k) { return q.has(k); }) ? 'overlord' : root.hasAttribute('data-any') ? '' : names[0]);
  if (n) root.setAttribute('data-name', n);
  // each name's page carries its own mark and word; a page for all of them says PERMAWEB (names.js changes both with the tab)
  if (brand) {
    brand.href = n ? n + '.html' : 'names-docs.html'; brand.textContent = ''; brand.setAttribute('aria-label', n ? n + ', a name on ar.io' : 'Permaweb names');
    if (n) { var m = document.createElement('img'); m.className = 'nd-mark'; m.alt = ''; m.src = 'gfx/icon-' + n + '.svg'; brand.appendChild(m); }
    var w = document.createElement('span'); w.className = 'nd-word'; w.textContent = n ? n.toUpperCase() : 'PERMAWEB'; brand.appendChild(w);
  }
  if (q.get('desk') && root.hasAttribute('data-guide')) document.addEventListener('DOMContentLoaded', function () {   // on this computer: stay with the same desk from page to page
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) { var h = a.getAttribute('href'); if (/^[a-z-]+\.html/.test(h)) { var u = new URL(h, location.href); u.searchParams.set('desk', q.get('desk')); a.href = u.href; } });
  });
  Array.prototype.forEach.call(tabs.querySelectorAll('[data-n]'), function (a) { if (a.getAttribute('data-n') === n) { a.setAttribute('aria-current', 'page'); if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = a.offsetLeft - tabs.clientWidth / 2 + a.offsetWidth / 2; } });
  document.addEventListener('DOMContentLoaded', function () { var f = document.querySelector('footer.foot .foot-row span'); if (f) f.textContent = 'Permanent names on ar.io, on Solana mainnet, by AgenticPlace.'; });   // the site's own footer line names one of the names
  box.remove();
})();
