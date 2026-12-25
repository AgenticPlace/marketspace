/* The AgenticPlace Marketspace's bar, as a ragebarclient: its pages are found first, and the name desk is an action.
 * From github.com/GATERAGE/ragebarclient (examples/marketspace.js), as are ragebar.js, ragebardock.js, ragebarclient.js and
 * ragewindows.js; change them there and copy again. Mounts on every <input data-ap-search>. */
(function () {
  'use strict';
  var records = null;
  function taken(home) {                                    // a snapshot: the Names page reads the live records
    return records || (records = fetch(home + 'arns-records.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
  }
  function desk(q, home) {
    var go = function (p) { return new URL(p, home).href; };
    if (/^0x[0-9a-f]{40}$/i.test(q)) return [{ first: true, title: 'Look up the name of ' + q.slice(0, 6) + '…' + q.slice(-4), url: go('ens/index.html?q=' + q) }];
    if (/^[^\s.]+(\.[^\s.]+)*\.[a-z]{2,}$/i.test(q)) return [{ first: true, title: 'Look up ' + q.toLowerCase(), note: 'its address and records', url: go('ens.html?name=' + encodeURIComponent(q.toLowerCase())) }];
    var label = q.toLowerCase(), full = label + '_overlord';
    // only something that could be a name as typed: "how do I bridge" is a question, not a name
    if (!/^[a-z0-9]([a-z0-9-]{0,52}[a-z0-9])?$/.test(label)) return [];
    return taken(home).then(function (j) {
      if (!j || !j.records) return [{ title: 'Check ' + full, note: 'on the Names page', url: go('names.html?label=' + label) }];
      return Object.prototype.hasOwnProperty.call(j.records, label)
        ? [{ title: 'Open ' + full, note: 'taken · ' + full + '.ar.io', url: 'https://' + full + '.ar.io/', external: true }]
        : [{ title: 'Mint ' + full, note: 'not in the records of ' + String(j.readAt || '').slice(0, 10), url: go('names.html?label=' + label) }];
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[data-ap-search]'), function (input) {
    RagebarClient.attach(input, { actions: [desk], slash: false });      // "/" opens the RAGE field here (ap-rage.js)
  });
})();
