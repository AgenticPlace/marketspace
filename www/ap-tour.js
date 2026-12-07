/* ap-tour.js: the sign-in tour shown on the entry page and on the three track pages.
 *   <script src="ap-tour.js" data-step="hedera"></script>   data-step: signin | hedera | ens | uniswap
 * It draws four steps (Sign in, Hedera, ENS, Uniswap) at the top of <main>, marks the current one, and shows the
 * connected address. With a wallet connected, a step first switches the wallet to that step's chain (APChains.connect),
 * then opens the page. Without a wallet every step is a plain link. It asks the wallet nothing by itself: it only
 * reads eth_accounts, which never opens a prompt.
 */
(function () {
  'use strict';
  var me = document.currentScript, step = me.getAttribute('data-step') || 'signin';
  var STEPS = [
    { id: 'signin', href: 'index.html', name: 'Sign in', what: 'connect a wallet' },
    { id: 'hedera', href: 'hedera.html', chain: 296, name: 'Hedera', what: 'the agent and its books' },
    { id: 'ens', href: 'ens.html', chain: 11155111, name: 'ENS', what: 'its name and records' },
    { id: 'uniswap', href: 'uniswap.html', chain: 1301, name: 'Uniswap', what: 'its fee hook' }
  ];
  var at = Math.max(0, STEPS.map(function (s) { return s.id; }).indexOf(step));
  var nav = document.createElement('nav');
  nav.className = 'tour'; nav.setAttribute('aria-label', 'Sign in, then the three tracks');
  var ol = document.createElement('ol'), who;
  STEPS.forEach(function (s, i) {
    var li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), sp = document.createElement('span');
    a.href = s.href; b.textContent = (i + 1) + '. ' + s.name; sp.textContent = s.what;
    if (i === at) { li.className = 'cur'; a.setAttribute('aria-current', 'step'); } else if (i < at) li.className = 'done';
    if (s.id === 'signin') who = sp;
    a.appendChild(b); a.appendChild(sp); li.appendChild(a); ol.appendChild(li);
    if (s.chain) a.addEventListener('click', function (e) { go(e, s); });
  });
  nav.appendChild(ol);
  var next = STEPS[at + 1];
  if (next && at > 0) {
    var n = document.createElement('a');
    n.className = 'tour-next'; n.href = next.href; n.textContent = 'Next: ' + next.name + ', ' + next.what;
    n.addEventListener('click', function (e) { go(e, next); });
    nav.appendChild(n);
  }
  var main = document.querySelector('main');
  var slot = document.getElementById('ap-tour-slot'); // a page may say where the steps go
  if (slot) slot.appendChild(nav); else if (main) main.insertBefore(nav, main.firstChild);

  var account = null;
  function short(a) { return a.slice(0, 6) + '…' + a.slice(-4); }
  function show(a) {
    account = a || null;
    who.textContent = account ? 'signed in as ' + short(account) : 'connect a wallet';
    nav.classList.toggle('in', !!account);
    document.dispatchEvent(new CustomEvent('aptour', { detail: account }));
  }
  function go(e, s) {
    if (!account || !window.APChains || !window.ethereum) return;   // a plain link
    e.preventDefault();
    window.APChains.connect(s.chain).then(function () { location.href = s.href; }, function () { location.href = s.href; });
  }
  if (window.ethereum && window.ethereum.request) {
    window.ethereum.request({ method: 'eth_accounts' }).then(function (a) { show(a && a[0]); }, function () {});
    if (window.ethereum.on) window.ethereum.on('accountsChanged', function (a) { show(a && a[0]); });
  }
  window.APTour = { account: function () { return account; }, show: show };
})();
