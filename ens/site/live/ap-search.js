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
      endpoint: root + 'arns-records.json?q=', perPage: 8, minChars: 2, debounce: 320,
      parse: function (j) {
        // ar.io names under overlord, from the snapshot of its records (arns-records.json); the Names page reads them live
        var label = String(input.value || '').trim().toLowerCase().replace(/[\s._]+/g, '-'), rec = (j && j.records) || {}, name = label + '_overlord';
        if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label) || label.length > 54) return [];
        return [rec[label] ? { title: name + ' · taken: open it', url: 'https://' + name + '.ar.io/' } : { title: 'Mint ' + name + ' on ar.io', url: root + 'names.html?label=' + encodeURIComponent(label) }];
      },
      total: function () { return null; },
      texts: { searching: 'Checking names under overlord…', empty: 'No name fits that. Use letters, digits and hyphens.', error: 'The list of names could not be read. Try again in a moment.', more: 'Keep typing…' }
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
