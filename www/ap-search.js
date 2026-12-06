/* ap-search.js: the Marketspace search bar. It is the ragebar (ragebar.js and ragebar.css, copied unchanged from
 * github.com/GATERAGE/ragebar, Apache-2.0) pointed at the name desk: type a word and it lists names under bankon.eth
 * with their price, each a link that opens the name desk on that name, ready to mint. A whole .eth name or a 0x
 * address gets a "look it up" link instead. Mounts on every <input data-ap-search>; data-root is the path to www/. */
(function () {
  'use strict';
  var set = (function () { try { return localStorage.getItem('nameDesk'); } catch (e) { return null; } })(); // the same override the names page reads
  var DESK = set ? set.replace(/\/$/, '') : /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? 'http://127.0.0.1:8402' : 'https://agents.agenticplace.pythai.net';
  function mount(input) {
    var root = input.getAttribute('data-root') || '';
    var whole = document.createElement('p'); whole.className = 'rb-whole'; whole.setAttribute('role', 'status');
    Ragebar.attach(input, {
      endpoint: DESK + '/names/search?parent=bankon.eth&q=', perPage: 8, minChars: 2, debounce: 320,
      parse: function (j) {
        return (j && j.results || []).map(function (r) {
          return r.status === 'available'
            ? { title: 'Mint ' + r.name + ' · ' + r.price, url: root + 'names.html?parent=bankon.eth&label=' + encodeURIComponent(r.label) }
            : { title: r.name + ' · ' + (r.status === 'registered' ? 'taken: see its records' : r.status), url: root + 'ens.html?name=' + encodeURIComponent(r.name) };
        });
      },
      total: function () { return null; },
      texts: { searching: 'Checking names under bankon.eth…', empty: 'No name fits that. Use letters, digits and hyphens.', error: 'The name desk did not answer. Try again in a moment.', more: 'Keep typing…' }
    });
    input.parentNode.insertBefore(whole, input.nextSibling);
    input.addEventListener('input', function () {
      var q = input.value.trim(); whole.textContent = '';
      if (!(/\.[a-z]{2,}$/i.test(q) || /^0x[0-9a-fA-F]{40}$/.test(q))) return;
      var a = document.createElement('a');
      a.href = /^0x/i.test(q) ? root + 'ens/index.html?q=' + encodeURIComponent(q) : root + 'ens.html?name=' + encodeURIComponent(q.toLowerCase());
      a.textContent = /^0x/i.test(q) ? 'Look up the name of ' + q.slice(0, 6) + '…' + q.slice(-4) : 'Look up ' + q.toLowerCase() + ': its address and records';
      whole.append(a);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[data-ap-search]'), mount);
})();
