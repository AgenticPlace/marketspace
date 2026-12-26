/* ap-holdings.js: the holdings viewer inside the sign-in card (ap-login.js loads it when the card is opened). New work, 2026-12-16.
 *
 *   APHoldings.view({ refresh }) → { node, update(session, gate) }
 *
 * Three kinds of holding, and each says where it comes from:
 *   Gate        the OVERLORD gate checked it on the server and let this wallet in (only on the gated pages)
 *   Confirmed   the sign-in server read it on its chain for the wallet that signed (agent/recognition.json)
 *   Read here   this page read the coin balance from a public node; nobody else checked it
 * The holdings stand in a row or in a list, and are put in order by dragging, or with the arrow keys on a grip. The order
 * and the direction are kept in this browser only, and the clean exit removes them.
 */
(function (root) {
  'use strict';
  var KEY = 'apholdings.v1', HERE = (document.currentScript && document.currentScript.src || location.href).replace(/[^\/]*([?#].*)?$/, '');
  var COINS = [
    [1, 'Ethereum', 'ETH', 'https://ethereum-rpc.publicnode.com'], [8453, 'Base', 'ETH', 'https://base-rpc.publicnode.com'],
    [10, 'Optimism', 'ETH', 'https://optimism-rpc.publicnode.com'], [42161, 'Arbitrum One', 'ETH', 'https://arbitrum-one-rpc.publicnode.com'],
    [137, 'Polygon', 'POL', 'https://polygon-bor-rpc.publicnode.com'], [295, 'Hedera', 'HBAR', 'https://mainnet.hashio.io/api'], // its EVM side counts in 18 decimals
    [16661, '0G', '0G', 'https://evmrpc.0g.ai']];
  var CHAIN = { 11155111: 'Sepolia', 84532: 'Base Sepolia', 296: 'Hedera testnet', 1301: 'Unichain Sepolia' };
  COINS.forEach(function (c) { CHAIN[c[0]] = c[1]; });
  // how a rule of recognition.json reads on a card: [name, what it is, two letters, hue, decimals of its amount]
  var RULES = { 'bankon-owner': ['bankon.eth', 'Owner', 'B', 140], 'bankon-primary': ['bankon.eth', 'Primary name', 'B', 140], 'mindx-owner': ['mindx.eth', 'Owner', 'mX', 265],
    'mindx-subname': [null, 'Name under mindx.eth', 'mX', 265], 'ens-name': [null, 'The name this wallet shows', 'E', 215], scientist: ['SCIEN·TIFIC', 'Token', 'S', 190, 18], patron: ['SHAMBA LUV', 'Token', 'L', 340, 18],
    inft: ['AgenticPlace iNFT', 'Agent', 'iN', 160, 0], erc8004: ['ERC-8004 identity', 'Agent identity', 'ID', 30, 0], thot: ['THOT memory', 'Memory', 'T', 45, 0],
    'governed-owner': ['Governed account', 'Owner', 'G', 290], 'governed-recovery': ['Governed account', 'Recovery', 'G', 290], mastermind: ['MASTERMIND', 'NFT', 'M', 10], mindz: ['MINDZ', 'NFT', 'Mz', 20] };

  function el(tag, attrs) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) { if (k === 'on') Object.keys(attrs.on).forEach(function (e) { n.addEventListener(e, attrs.on[e]); }); else n.setAttribute(k, attrs[k]); } });
    n.append.apply(n, Array.prototype.slice.call(arguments, 2).flat().filter(function (c) { return c !== null && c !== undefined; })); return n;
  }
  function kept() { try { var k = JSON.parse(localStorage.getItem(KEY) || '{}'); return { dir: k.dir === 'h' ? 'h' : 'v', order: Array.isArray(k.order) ? k.order.map(String).slice(0, 80) : [] }; } catch (e) { return { dir: 'v', order: [] }; } }
  function keep(k) { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) { /* private mode */ } }
  /** Base units as a person reads them. It cuts, never rounds up: a balance is not shown larger than it is. */
  function amount(v, dec) {
    v = BigInt(v); if (!dec) return v.toLocaleString('en-US');
    var one = 10n ** BigInt(dec), whole = v / one, rest = String(v % one).padStart(dec, '0');
    if (whole >= 1000n) return whole.toLocaleString('en-US');
    var cut = whole ? 4 : Math.max(4, rest.search(/[1-9]/) + 3), s = rest.slice(0, cut).replace(/0+$/, '');
    return whole.toLocaleString('en-US') + (s ? '.' + s : '');
  }
  /** What the server confirmed, one entry per holding. An older server sends no amount, only "holds 1.23e21 (base units)". */
  function confirmed(session, gate) {
    var hits = session.recognized || [], named = hits.some(function (h) { return h.id === 'bankon-primary'; });
    return hits.filter(function (h) { return !(named && h.id === 'ens-name'); }).map(function (h) {
      var r = RULES[/^scientist-/.test(h.id) ? 'scientist' : h.id] || [h.label, '', String(h.label || '?').charAt(0).toUpperCase(), 0], d = String(h.detail || ''), said = '', m;
      if (r[4] !== undefined) {
        if (/^\d+$/.test(h.amount || '')) said = amount(h.amount, r[4]);
        else if ((m = /^holds (\d)\.(\d\d)e(\d+) /.exec(d)) && m[3] >= 2 && m[3] < 80) said = 'about ' + amount(m[1] + m[2] + '0'.repeat(m[3] - 2), r[4]);
        else if ((m = /^holds (\d+) /.exec(d))) said = amount(m[1], r[4]);
      } else if ((m = /^holds ids (.+)$/.exec(d))) said = '#' + m[1].replace(/,/g, ' #');
      return { id: h.id, name: r[0] || d.replace(/^(primary name|owns) /, '') || h.label, what: r[1] || (RULES[h.id] ? '' : d), letters: r[2], hue: r[3], amount: said, chain: CHAIN[h.chain] || (h.chain ? 'Chain ' + h.chain : ''),
        from: gate && gate.ids.indexOf(h.id) >= 0 ? 'gate' : 'server' };
    });
  }
  function balance(url, address) {
    var stop = new AbortController(), t = setTimeout(function () { stop.abort(); }, 9000);
    return fetch(url, { method: 'POST', signal: stop.signal, referrerPolicy: 'no-referrer', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [address, 'latest'] }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (!/^0x[0-9a-f]+$/i.test(j.result || '')) throw new Error('no balance'); return BigInt(j.result); }).finally(function () { clearTimeout(t); });
  }

  var CSS = '.aph{margin:0 0 .85rem;min-width:0}.aph-h{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem;margin:0 0 .6rem}.aph-h b{font-size:.98rem}.aph-n{flex:1;white-space:nowrap;color:var(--apt2);font-size:.8rem}' +
    '.aph-s{display:inline-flex;border:1px solid var(--apb);border-radius:9px;overflow:hidden}.apl .p .aph-s button,.apl .p button.aph-r{display:inline-flex;align-items:center;gap:.35rem;min-height:2rem;margin:0;padding:.2rem .65rem;border:0;border-radius:0;background:none;color:var(--apt2);font:600 .78rem/1 var(--sans,system-ui,sans-serif)}' +
    '.apl .p .aph-s button:hover,.apl .p button.aph-r:hover{color:var(--apt)}.apl .p .aph-s button[aria-pressed=true]{background:var(--apgd);color:var(--apg)}.apl .p .aph-s button:focus-visible{outline-offset:-2px}.apl .p button.aph-r{border:1px solid var(--apb);border-radius:9px}.apl .p button.aph-r[disabled]{opacity:.5;cursor:default}' +
    '.aph-l{display:flex;gap:.5rem;position:relative}.aph.aph-col .aph-l{flex-direction:column;max-height:min(23rem,46vh);overflow:hidden auto}.apl-in .aph.aph-col .aph-l{max-height:none}.aph.aph-row .aph-l{overflow:auto hidden;padding-bottom:.5rem;scrollbar-width:thin}' +
    '.aph-t{position:relative;flex:none;box-sizing:border-box;display:flex;align-items:center;gap:.7rem;padding:.6rem .7rem;border:1px solid var(--apb);border-radius:12px;background:var(--apbg);user-select:none;-webkit-user-select:none}' +
    '.aph.aph-row .aph-t{flex-direction:column;align-items:flex-start;width:10.5rem;min-height:9.6rem;gap:.45rem}.aph-t.up{z-index:3;border-color:var(--apg);box-shadow:0 10px 26px rgba(0,0,0,.35);cursor:grabbing}' +
    '.aph-i{flex:none;display:grid;place-items:center;width:2.2rem;height:2.2rem;border-radius:50%;color:#fff;font:700 .82rem/1 var(--sans,system-ui,sans-serif)}.aph-x{flex:1;min-width:0}.aph-x b,.aph-x small{display:block;overflow-wrap:anywhere}.aph-x b{font-size:.92rem;line-height:1.3}.aph-x small{color:var(--apt2);font-size:.78rem;line-height:1.4}' +
    '.aph-a{text-align:right;min-width:0;max-width:45%}.aph.aph-row .aph-a{text-align:left;max-width:100%;margin-top:auto}.aph-a b{display:block;font:600 .9rem/1.35 "Fira Code",ui-monospace,monospace;overflow-wrap:anywhere}' +
    '.aph-f{display:inline-block;font-size:.72rem;line-height:1.4;color:var(--apt2);white-space:nowrap}.aph-f.ok{color:var(--apg);font-weight:600}.aph-f.gate{padding:.05rem .45rem;border-radius:999px;background:var(--apg);color:var(--apgi);font-weight:700}' +
    '.apl .p button.aph-g{flex:none;display:grid;place-items:center;width:1.7rem;height:2.4rem;margin:0 -.3rem 0 0;padding:0;border:0;border-radius:7px;background:none;color:var(--apt2);cursor:grab;touch-action:none;font-size:1rem;line-height:1}.apl .p button.aph-g:hover{background:var(--apgl);color:var(--apt)}.aph.aph-row .aph-g{position:absolute;top:.5rem;right:.6rem}' +
    '.apl .aph .w{margin:.7rem 0 0}.apl .aph-c .w{margin:0 0 .7rem;border-color:var(--apg)}.apl .aph .w[hidden]{display:none}.aph-m{margin:.5rem 0 0;color:var(--apt2);font-size:.78rem}.aph-o{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}' +
    '.apl:not(.apl-in) .p.hold{width:min(29rem,calc(100vw - 1.5rem))}.apl:not(.apl-in) .p.hold:has(.aph.aph-row){width:min(43rem,calc(100vw - 1.5rem))}@media (max-width:520px){.apl:not(.apl-in) .p.hold,.apl:not(.apl-in) .p.hold:has(.aph.aph-row){width:auto}}';

  function view(o) {
    if (!document.getElementById('aph-css')) document.head.append(el('style', { id: 'aph-css' }, CSS));
    var mem = kept(), list = el('div', { class: 'aph-l', role: 'list', 'aria-label': 'Holdings' }), count = el('span', { class: 'aph-n' }), foot = el('p', { class: 'aph-m' }), live = el('span', { class: 'aph-o', role: 'status' });
    var server = [], coins = [], missing = [], reading = false, who = '', gateSaid = null, stopDrag = null;
    var way = function (d, sign, name, hint) { return el('button', { type: 'button', title: hint, 'data-d': d, on: { click: function () { mem.dir = d; keep(mem); turn(); if (o.resized) o.resized(); } } }, el('span', { 'aria-hidden': 'true' }, sign), name); };
    var ways = el('div', { class: 'aph-s', role: 'group', 'aria-label': 'Direction' }, way('v', '↕', 'List', 'Vertical'), way('h', '↔', 'Row', 'Horizontal'));
    var again = el('button', { type: 'button', class: 'aph-r', 'aria-label': 'Read the holdings again', title: 'Read again', on: { click: function () { read(); if (o.refresh) o.refresh(); } } }, '↻');
    // a wallet that goes by a .eth name is offered its profile and its builder's record; that page checks that it holds the name
    var offer = el('a', { class: 'w', href: HERE + 'main/registrar/profile.html#edit', hidden: '' }, el('span', { class: 'i', 'aria-hidden': 'true' }, '✎'), el('span', { class: 't' }, el('b', {}, 'Your profile'), el('small', {}, 'Edit your name, and sign the history of what you built')), el('span', { class: 'go' }));
    // a name this wallet holds that pays someone else: said first, with the way straight to its claim
    var claims = el('div', { class: 'aph-c', role: 'status' });
    function unclaimed(session, asked) {
      claims.replaceChildren(); if (!/^0x[0-9a-fA-F]{40}$/.test(session.evm || '')) return; var me = session.evm.toLowerCase(), at = HERE + 'main/registrar/';
      var said = (session.recognized || []).map(function (h) { var m = /(?:^| )((?:[a-z0-9-]+\.)+eth)\b/.exec(h.detail || ''); return m && m[1]; }).filter(Boolean);
      Promise.all([import(at + 'builder-core.js?v=8163441d6f'), fetch(at + 'builder.json').then(function (r) { return r.json(); })]).then(function (x) {
        var R = x[0].reader(x[1]); return R.issued(session.evm).catch(function () { return []; }).then(function (ours) {
          said.concat(ours).filter(function (n, i, a) { return a.indexOf(n) === i; }).slice(0, 8).forEach(function (n) {
            Promise.all([R.standing(n, session.evm), R.leadsTo(n)]).then(function (y) {
              var to = (y[1] || '').toLowerCase(), left = false; try { left = localStorage.getItem('apClaim:' + n + ':' + (to || 'none') + ':' + me) === '1'; } catch (e) { /* private mode */ }
              if (asked !== who || !y[0].holds || to === me || left) return;
              claims.append(el('a', { class: 'w', href: at + 'profile.html?name=' + encodeURIComponent(n) + '#claim' }, el('span', { class: 'i', 'aria-hidden': 'true' }, '!'), el('span', { class: 't' }, el('b', {}, 'You own ' + n), el('small', {}, (to ? 'Its receive address is not linked to your account.' : 'It has no receive address yet.') + ' CLAIM it as MINE')), el('span', { class: 'go' })));
              if (o.resized) o.resized();
            }, function () { /* not read: not said */ });
          });
        });
      }).catch(function () { /* the profile page says it all the same */ });
    }
    var node = el('section', { class: 'aph', 'aria-label': 'Wallet holdings' }, claims, el('div', { class: 'aph-h' }, el('b', {}, 'Holdings'), count, ways, again), list, foot, offer, live);

    function turn() {
      node.classList.toggle('aph-row', mem.dir === 'h'); node.classList.toggle('aph-col', mem.dir !== 'h');
      list.setAttribute('aria-orientation', mem.dir === 'h' ? 'horizontal' : 'vertical');
      ways.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.d === mem.dir)); });
    }
    function tiles() { return Array.prototype.slice.call(list.children).filter(function (t) { return t.dataset.id; }); }
    function remember() { // a holding that is not here today keeps its place for when it is
      var now = tiles().map(function (t) { return t.dataset.id; }); mem.order = now.concat(mem.order.filter(function (x) { return now.indexOf(x) < 0; })).slice(0, 80); keep(mem);
    }
    /** Move a tile one place. The neighbour is what moves, so the tile in the hand is never taken off the page. */
    function step(t, by) {
      var other = by < 0 ? t.previousElementSibling : t.nextElementSibling; if (!other) return false;
      var a = other.getBoundingClientRect(); if (by < 0) t.after(other); else t.before(other);
      var b = other.getBoundingClientRect();
      if (other.animate && !matchMedia('(prefers-reduced-motion:reduce)').matches) other.animate([{ transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px)' }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
      return true;
    }
    function drag(t, e) {
      if (e.button || stopDrag) return;
      var side = mem.dir === 'h', first = t.getBoundingClientRect(), dx = e.clientX - first.left, dy = e.clientY - first.top, x = e.clientX, y = e.clientY, sx = x, sy = y, up = false, frame = 0, start = tiles().map(function (q) { return q.dataset.id; });
      var place = function () {
        frame = requestAnimationFrame(place); if (!up) return;
        var box = list.getBoundingClientRect(), p = side ? x - box.left : y - box.top, end = side ? box.width : box.height, push = p < 36 ? -8 : p > end - 36 ? 8 : 0; // near an edge the list moves along
        if (push) { if (side) list.scrollLeft += push; else list.scrollTop += push; }
        t.style.transform = 'none'; var r = t.getBoundingClientRect(), lead = side ? x - dx : y - dy, size = side ? r.width : r.height;
        var before = t.previousElementSibling, after = t.nextElementSibling, mid = function (n) { return side ? n.offsetLeft - list.scrollLeft + box.left + n.offsetWidth / 2 : n.offsetTop - list.scrollTop + box.top + n.offsetHeight / 2; };
        if (before && lead < mid(before)) step(t, -1); else if (after && lead + size > mid(after)) step(t, 1);
        r = t.getBoundingClientRect(); t.style.transform = side ? 'translateX(' + (lead - r.left) + 'px)' : 'translateY(' + (lead - r.top) + 'px)';
      };
      var move = function (m) { if (m.pointerId !== e.pointerId) return; x = m.clientX; y = m.clientY; if (!up && Math.hypot(x - sx, y - sy) > 5) { up = true; t.classList.add('up'); } if (up) m.preventDefault(); };
      var end = function (m) {
        if (m && m.pointerId !== undefined && m.pointerId !== e.pointerId) return;
        var back = m && (m.type === 'pointercancel' || m.type === 'keydown'); if (m && m.type === 'keydown') { if (m.key !== 'Escape') return; m.stopPropagation(); }
        cancelAnimationFrame(frame); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', end); root.removeEventListener('pointercancel', end); root.removeEventListener('keydown', end, true);
        t.classList.remove('up'); t.style.transform = ''; stopDrag = null; if (!up) return;
        // dropping outside the card is not a click outside the card
        var eat = function (c) { c.stopPropagation(); c.preventDefault(); }; root.addEventListener('click', eat, true); setTimeout(function () { root.removeEventListener('click', eat, true); }, 0);
        if (back) { start.forEach(function (id) { var q = tiles().find(function (z) { return z.dataset.id === id; }); if (q) list.append(q); }); return; }
        remember(); say(t);
      };
      stopDrag = end; root.addEventListener('pointermove', move, { passive: false }); root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end); root.addEventListener('keydown', end, true);
      frame = requestAnimationFrame(place);
    }
    function say(t) { live.textContent = t.dataset.name + ', place ' + (tiles().indexOf(t) + 1) + ' of ' + tiles().length; }
    function keys(t, e) {
      var by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (!by) return;
      e.preventDefault(); if (step(t, by)) { remember(); say(t); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    }
    function tile(h) {
      var pic = el('span', { class: 'aph-i', 'aria-hidden': 'true' }, h.letters); pic.style.background = 'linear-gradient(140deg,hsl(' + h.hue + ' 62% 42%),hsl(' + (h.hue + 40) % 360 + ' 66% 30%))';
      var from = h.from === 'gate' ? ['aph-f gate', '✓ Gate', 'The OVERLORD gate checked this on the server and opened'] : h.from === 'server' ? ['aph-f ok', '✓ Confirmed', 'The sign-in server read this on its chain for the wallet that signed'] : ['aph-f', 'Read here', 'This page read the balance from a public node'];
      var t = el('div', { class: 'aph-t', role: 'listitem', 'data-id': h.id, 'data-name': h.name + (h.chain ? ' on ' + h.chain : '') }, pic, el('div', { class: 'aph-x' }, el('b', {}, h.name), el('small', {}, [h.what, h.chain].filter(Boolean).join(' · '))),
        el('div', { class: 'aph-a' }, h.amount ? el('b', {}, h.amount) : null, el('span', { class: from[0], title: from[2] }, from[1])),
        el('button', { type: 'button', class: 'aph-g', 'aria-label': 'Move ' + h.name + (h.chain ? ' on ' + h.chain : '') + '. Drag, or use the arrow keys', title: 'Drag to move', on: { keydown: function (e) { keys(t, e); } } }, '⠿'));
      // a mouse takes a tile anywhere; a finger takes it by the grip, so that it can still scroll the list
      t.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' || e.target.closest('.aph-g')) drag(t, e); });
      return t;
    }
    function draw() {
      if (stopDrag) stopDrag();
      var at = document.activeElement && list.contains(document.activeElement) ? document.activeElement.closest('.aph-t').dataset.id : '', x = list.scrollLeft, y = list.scrollTop;
      var all = server.concat(coins), n = server.length, place = function (h) { var i = mem.order.indexOf(h.id); return i < 0 ? 1e6 : i; };
      all = all.map(function (h, i) { return [place(h), i, h]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (z) { return z[2]; });
      list.replaceChildren.apply(list, all.length ? all.map(tile) : [el('div', { class: 'aph-m', role: 'listitem' }, reading ? 'Reading the chains…' : 'Nothing was found in this wallet.')]);
      list.scrollLeft = x; list.scrollTop = y; if (at) { var g = tiles().find(function (t) { return t.dataset.id === at; }); if (g) g.querySelector('.aph-g').focus({ preventScroll: true }); }
      count.textContent = n + ' confirmed' + (coins.length ? ' · ' + coins.length + (coins.length === 1 ? ' coin' : ' coins') : '');
      foot.textContent = [gateSaid ? 'The OVERLORD gate confirmed this wallet at ' + gateSaid.at + '.' : '', reading ? 'Reading coin balances…' : '', missing.length ? 'Could not read: ' + missing.join(', ') + '.' : ''].filter(Boolean).join(' ');
      again.disabled = reading;
    }
    function read() {
      if (reading || !/^0x[0-9a-fA-F]{40}$/.test(who)) return;
      var asked = who, got = [], bad = []; reading = true; draw();
      Promise.all(COINS.map(function (c, i) {
        return balance(c[3], asked).then(function (v) { if (v > 0n) got[i] = { id: 'coin-' + c[0], name: c[2], what: 'Coin', letters: c[2].slice(0, 3), hue: { ETH: 225, POL: 270, HBAR: 250 }[c[2]] || 285, amount: amount(v, 18), chain: c[1], from: 'page' }; }, function () { bad.push(c[1]); });
      })).then(function () { reading = false; if (asked !== who) return read(); coins = got.filter(Boolean); missing = bad; draw(); });
    }
    turn();
    return { node: node, update: function (session, gate) {
      var a = /^0x[0-9a-fA-F]{40}$/.test(session.evm || '') ? session.evm : session.address;
      server = confirmed(session, gate); gateSaid = gate || null; offer.hidden = !(session.recognized || []).some(function (h) { return /^(bankon-(owner|primary)|mindx-(owner|subname)|ens-name)$/.test(h.id); });
      if (a !== who) { who = a; coins = []; missing = []; draw(); read(); unclaimed(session, a); } else draw();
    } };
  }
  root.APHoldings = { view: view, amount: amount, forget: function () { try { localStorage.removeItem(KEY); } catch (e) {} } };
})(window);
