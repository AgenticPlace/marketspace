/* ap-rage.js: the ragebar of rage.pythai.net, set up for AgenticPlace. Loaded by ap-shell.js on every page.
 *
 * The field itself is ragebar-immersive.js and ragebar-immersive.css, copied unchanged from GATERAGE/ragebar: a
 * field over RAGE search (the ragesearch/1 standard). Several ways of searching run at once (words,
 * meaning, the atlas) and are joined by rank; each says whether it answered and how long it took. This file only
 * says where the service is, puts a RAGE button on the page, docks the field at the bottom right (the rules are in ap-uif.css), and loads the field the first time it is asked for
 * (it is about 80 KB, so a page does not carry it until then).
 *
 *   "/"  or the RAGE button       opens the field          Esc, or the RAGE button again, closes it          drag its top bar to move it
 *   <a data-ragebar-open>         any element with this attribute opens it
 *   APRage.open('words')          opens it on a question (the Command field's "rage <words>" uses this)
 *
 * The service is mindX's ragesearch on the same host as the agent server; it answers this site's origin. The site has
 * no WordPress, so that way of searching is off. Results are articles on rage.pythai.net and open in a new tab, so
 * the page you are on stays open. Above them the field shows this site's own answers: the pages of the Marketspace
 * and of agenticplace.pythai.net that fit the words, a name under bankon.eth with a link to mint it, and the
 * passages of this site's pages and book that fit best (ranked in the browser from rage-index.json). Nothing is sent anywhere until the field is opened and something is typed. */
(function () {
  'use strict';
  var me = document.currentScript, root = (me && me.getAttribute('data-root')) || '', V = (me && me.getAttribute('data-v')) || '1';
  window.RAGEBAR = window.RAGEBAR || {
    search: 'https://deltaverse.pythai.net/ragesearch',
    deltaverse: 'https://deltaverse.pythai.net',
    wordpress: false,   // no WordPress here: that leg is neither offered nor fetched
    corpus: 'all',      // the rage articles, RAGE's own documents and the DeltaVerse, until the reader picks one
    stay: true,         // a result opens in a new tab
    backdrop: 'clear'   // no curtain: the page stays in view and in use; the field is docked bottom right (ap-uif.css)
  };
  var state = 0, waiting = null; // 0 not loaded, 1 loading, 2 ready
  function open(seed) {
    seed = seed || '';
    if (state === 2 && window.RagebarImmersive) { window.RagebarImmersive.open(seed); return draggable(); }
    waiting = seed;
    if (state === 1) return;
    state = 1; btn.textContent = 'RAGE…';
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = root + 'ragebar-immersive.css?v=' + V; document.head.appendChild(l);
    var s = document.createElement('script'); s.src = root + 'ragebar-immersive.js?v=' + V;
    s.onload = function () { state = 2; btn.textContent = 'RAGE'; if (window.RagebarImmersive) { window.RagebarImmersive.open(waiting || ''); draggable(); } };
    s.onerror = function () { state = 0; btn.textContent = 'RAGE'; };
    document.body.appendChild(s);
  }
  // The panel is dragged by its top bar or any empty part of it, so it can be moved off whatever it covers. It stays inside the window and
  // keeps its place until the page is left. The field's own files know nothing of this.
  function draggable() {
    var stage = document.querySelector('.ri .ri-stage'), bar = stage && stage.querySelector('.ri-bar');
    if (!bar) { if (!draggable.tries || draggable.tries < 40) { draggable.tries = (draggable.tries || 0) + 1; setTimeout(draggable, 150); } return; }
    if (bar.__ap) return; bar.__ap = 1; bar.title = 'Drag to move';
    here(stage); embers(stage);
    var from = null; bar = stage; // the whole panel is the handle, except its controls and the results
    bar.addEventListener('pointerdown', function (e) {
      if (e.button || (e.target.closest && e.target.closest('button,a,input,select,textarea,label,[contenteditable],.ri-results,.ri-term-log,.ap-here'))) return;
      var r = stage.getBoundingClientRect();
      from = { x: e.clientX, y: e.clientY, right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom, w: r.width, h: r.height };
      stage.classList.add('ap-drag'); try { bar.setPointerCapture(e.pointerId); } catch (x) {}
      e.preventDefault(); e.stopPropagation();
    });
    bar.addEventListener('pointermove', function (e) {
      if (!from) return;
      var right = Math.min(Math.max(from.right - (e.clientX - from.x), 0), Math.max(window.innerWidth - from.w, 0));
      var bottom = Math.min(Math.max(from.bottom - (e.clientY - from.y), 0), Math.max(window.innerHeight - from.h, 0));
      stage.style.right = right + 'px'; stage.style.bottom = bottom + 'px';
    });
    var drop = function () { from = null; stage.classList.remove('ap-drag'); };
    bar.addEventListener('pointerup', drop); bar.addEventListener('pointercancel', drop);
  }
  // This site's own answers, shown over RAGE's as the reader types: the pages of the Marketspace and of
  // agenticplace.pythai.net that fit the words, and, for a single word, that name under bankon.eth with its price and
  // a link to mint it (the name desk answers; asked only after a pause in typing). RAGE's own results follow below.
  var MS = 'https://agenticplace.pythai.net/marketspace/', AP = 'https://agenticplace.pythai.net/';
  var SITE = [
    ['Marketspace · bridge, names, iNFT and THOT for AI agents', root + 'index.html', 'marketspace marketplace market home start agenticplace tools agents'],
    ['iNFT MINTER · give your agent a token it owns', root + 'mint.html', 'inft mint minter nft token erc-7857 7857 intelligent agent hedera'],
    ['Names · mint yourname.bankon.eth', root + 'names.html', 'names name ens bankon subname subdomain mint claim register domain price prices agenticnames phrase'],
    ['agenticrecords · write, send or sell your bankon.eth name', root + 'names-records.html', 'agenticrecords records name send transfer give sell sale buy list market endpoints mcp a2a'],
    ['Names FAQ · prices, sending and selling', root + 'names-faq.html', 'names faq price cost send sell agenticnames questions'],
    ['Drawbridge FAQ · 27 questions in three groups', root + 'drawbridge/faq.html', 'drawbridge bridge faq questions safety audit fee'],
    ['iNFT FAQ', root + 'mint-faq.html', 'inft faq mint questions'],
    ['THOT FAQ', root + 'thot-faq.html', 'thot faq questions'],
    ['Keys and licence · you hold your own key', root + 'faq.html#licence', 'licence license key private gpl apache mit isc bankon rights'],
    ['OVERLORD console · the handoff and the move to mainnet', root + 'overlord/index.html', 'overlord console handoff mainnet owner bankon governance'],
    ['DRAWBRIDGE · bridge PAI between Base and Hedera', root + 'drawbridge/index.html', 'bridge drawbridge pai usdc base hedera cross crossing basepai hbarpai layerzero'],
    ['Crossings · every bridge delivery', root + 'drawbridge/crossings.html', 'crossings deliveries bridge history'],
    ['THOT · anchor a reasoning step of an agent', root + 'thot.html', 'thot thought reasoning anchor proof hedera topic mint'],
    ['PAI · the 1:1 USDC unit', root + 'pai.html', 'pai usdc unit stable token basepai hbarpai swap'],
    ['Agents · the registry of agents, iNFTs and THOT', root + 'registry.html', 'agents registry browse list erc-8004 8004 inft thot'],
    ['Register an agent in ERC-8004', root + 'register.html', 'register agent erc-8004 8004 identity'],
    ['The dNFT of an agent · versions and state', root + 'dnft.html', 'dnft dynamic versions state attributes inft'],
    ['ENS · the agent\'s name, read live', root + 'ens.html', 'ens name resolver records lookup ensv2'],
    ['Contracts · every live testnet contract', root + 'contracts.html', 'contracts addresses source deployed testnet'],
    ['Docs · the book of AgenticPlace', root + 'docs/index.html', 'docs documentation book readme design roadmap audit'],
    ['Roadmap', root + 'roadmap.html', 'roadmap plan next status'],
    ['FAQ', root + 'faq.html', 'faq questions help how what why'],
    ['Diagnostics · the bridge and the agent, read live', root + 'diagnostics/index.html', 'diagnostics health status live checks'],
    ['Hedera · what runs on Hedera', root + 'hedera.html', 'hedera hbar hts hcs testnet'],
    ['Uniswap · the swap side', root + 'uniswap.html', 'uniswap swap hook pool unichain'],
    ['About the Marketspace', root + 'about.html', 'about what agenticplace marketspace marketplace'],
    ['agenticplace.pythai.net · the main site', AP + '?original', 'agenticplace main site landing original home pythai'],
    ['Browse agents · agenticplace.pythai.net', AP + 'browse.html', 'browse agents marketplace market personas agenticplace'],
    ['Register on Algorand (aORC) · agenticplace.pythai.net', AP + 'register.html', 'register algorand aorc agent agenticplace'],
    ['Listings · contract search · agenticplace.pythai.net', AP + 'listings/', 'listings contract search token directory list marketplace agenticplace'],
    ['Chain market cap · agenticplace.pythai.net', AP + 'chainmarketcap.html', 'chain marketcap market cap chains allchain agenticplace'],
    ['ALLCHAIN board · agenticplace.pythai.net', AP + 'allchain.html', 'allchain chains board agenticplace']
  ];
  var DESK = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? 'http://127.0.0.1:8402' : 'https://agents.agenticplace.pythai.net';
  var STOP = {}; 'the a an of and or to in on is are do does how what why where when which who can i my it its for with from by at be this that work works'.split(' ').forEach(function (w) { STOP[w] = 1; });
  function pages(q) {
    var words = q.toLowerCase().split(/[^a-z0-9.-]+/).filter(function (w) { return w.length > 1 && !STOP[w]; });
    if (!words.length) return [];
    return SITE.map(function (p) {
      var hay = (p[0] + ' ' + p[2]).toLowerCase().split(/[^a-z0-9.-]+/), n = 0;
      words.forEach(function (w) { if (hay.indexOf(w) >= 0) n += 3; else if (hay.some(function (h) { return h.indexOf(w) === 0; })) n += 2; else if (w.length > 3 && hay.some(function (h) { return h.indexOf(w) > 0; })) n += 1; });
      return { p: p, n: n };
    }).filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 5).map(function (x) { return x.p; });
  }
  // The pages' own words: rage-index.json (docs/review/rage_index.py) holds every public page cut at its headings.
  // It is fetched once, when the panel first opens, and ranked here with BM25 (k1 1.2, b 0.75; a heading or title
  // counts three times). The question does not leave the browser for this.
  var IDX = null, idxWait = null;
  function toks(t) { return (String(t).toLowerCase().match(/[a-z0-9]+(?:[.-][a-z0-9]+)*/g) || []).filter(function (w) { return w.length > 1; }); }
  function index() {
    if (IDX) return Promise.resolve(IDX);
    if (idxWait) return idxWait;
    idxWait = fetch(root + 'rage-index.json?v=' + V).then(function (r) { return r.json(); }).then(function (j) {
      var df = {}, total = 0, docs = (j.entries || []).map(function (e) {
        var tf = {}, head = toks(e.h + ' ' + e.t), body = toks(e.x), n = body.length + 3 * head.length;
        body.forEach(function (w) { tf[w] = (tf[w] || 0) + 1; }); head.forEach(function (w) { tf[w] = (tf[w] || 0) + 3; });
        Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); total += n;
        return { e: e, tf: tf, n: n };
      });
      IDX = { docs: docs, df: df, avg: total / (docs.length || 1) }; return IDX;
    }).catch(function () { idxWait = null; return null; });
    return idxWait;
  }
  function rank(ix, q, k) {
    var words = toks(q).filter(function (w, i, a) { return a.indexOf(w) === i; }), N = ix.docs.length, out = [];
    if (!words.length) return out;
    ix.docs.forEach(function (d) {
      var sc = 0, hit = 0;
      words.forEach(function (w) {
        var f = d.tf[w]; if (!f) return; hit++;
        var idf = Math.log(1 + (N - ix.df[w] + 0.5) / (ix.df[w] + 0.5));
        sc += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.n / ix.avg));
      });
      if (hit * 2 >= words.length && sc > 0) out.push({ e: d.e, sc: sc * (hit / words.length) });
    });
    out.sort(function (a, b) { return b.sc - a.sc; });
    var seen = {}, top = [];
    for (var i = 0; i < out.length && top.length < k; i++) { var pg = out[i].e.u.split('#')[0]; seen[pg] = (seen[pg] || 0) + 1; if (seen[pg] <= 2) top.push(out[i].e); }
    return top;
  }
  // A name under bankon.eth, read from the minter and the market contracts themselves (name-mint.json): free and its
  // price, or held and whether it is for sale. Two eth_calls; no server.
  var MINT = null;
  function mintCfg() { return MINT || (MINT = fetch(root + 'name-mint.json?v=' + V).then(function (r) { return r.json(); }).then(function (j) { return (j.mints || []).filter(function (m) { return m.parent === 'bankon.eth' && m.address; })[0] || null; }).catch(function () { MINT = null; return null; })); }
  function w64(n) { return BigInt(n).toString(16).padStart(64, '0'); }
  function encLabel(l) { var b = new TextEncoder().encode(l), h = ''; for (var i = 0; i < b.length; i++) h += (b[i] < 16 ? '0' : '') + b[i].toString(16); return '0x088f0dc2' + w64(32) + w64(b.length) + h + '0'.repeat((64 - (h.length % 64)) % 64); }
  function eth(n) { var s = (BigInt(n) + 10n ** 18n).toString().slice(-18).replace(/0+$/, ''); return (BigInt(n) / 10n ** 18n) + (s ? '.' + s : '') + ' ETH'; }
  function chainName(label) {
    return mintCfg().then(function (c) {
      if (!c) return null;
      var call = function (to) { return fetch(c.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: to, data: encLabel(label) }, 'latest'] }) }).then(function (r) { return r.json(); }).then(function (j) { return j.result || ''; }); };
      return Promise.all([call(c.address), c.market ? call(c.market).catch(function () { return ''; }) : '']).then(function (r) {
        var q = r[0].slice(2), m = r[1].slice(2), word = function (h, i) { return BigInt('0x' + (h.slice(i * 64, i * 64 + 64) || '0')); };
        if (q.length < 384) return null;
        var name = label + '.bankon.eth', on = ' on ' + c.network;
        if (word(q, 0) === 1n) return [['Mint ' + name + ' · ' + eth(word(q, 1)) + on, root + 'names.html?parent=bankon.eth&label=' + encodeURIComponent(label), label.length >= 12 ? 'An agenticname: 12 characters or more, the lowest price' : 'Names']];
        if (word(q, 3) === 0n) { var sale = m.length >= 256 && word(m, 3) === 1n; return [[name + (sale ? ' · for sale at ' + eth(word(m, 2)) : ' · held, not for sale'), root + 'names-records.html?records=' + encodeURIComponent(label), sale ? 'Buy it' + on : 'See who holds it, and its records']]; }
        return [[name + ' · ' + (word(q, 4) === 1n ? 'reserved' : 'cannot be minted now'), root + 'names.html?parent=bankon.eth&label=' + encodeURIComponent(label), 'Names']];
      });
    }).catch(function () { return null; });
  }
  // A passage of this site's pages opens here, in a popup over the page, with a link to the page itself.
  function passage(e) {
    var p = document.getElementById('ap-pass');
    if (!p) { p = document.createElement('div'); p.id = 'ap-pass'; p.className = 'note'; p.setAttribute('popover', ''); document.body.appendChild(p); }
    if (!p.showPopover) return false;
    p.textContent = '';
    var h = document.createElement('h2'); h.textContent = e.h || e.t; p.appendChild(h);
    var body = e.x.slice(e.h && e.x.indexOf(e.h) === 0 ? e.h.length : 0).trim();
    body.slice(0, 1400).split(/\n+/).forEach(function (t) { if (!t.trim()) return; var x = document.createElement('p'); x.textContent = t.trim(); p.appendChild(x); });
    if (body.length > 1400) p.lastChild.textContent += '…';
    var more = document.createElement('p'); more.className = 'more';
    var a = document.createElement('a'); a.href = root + e.u; a.textContent = 'Open ' + (e.t.split(/[:·]/)[0].trim() || 'the page');
    var c = document.createElement('button'); c.type = 'button'; c.textContent = 'Close'; c.addEventListener('click', function () { p.hidePopover(); });
    more.appendChild(a); more.appendChild(c); p.appendChild(more);
    try { p.showPopover(); } catch (x) { return false; }
    return true;
  }
  // Embers behind the panel: a slow drift rising from the input while the panel is open, more of them while typing
  // and when answers arrive. Drawn on one canvas under the panel's content. None with reduced motion.
  function embers(stage) {
    if (stage.querySelector('.ap-embers') || (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches)) return;
    var cv = document.createElement('canvas'); cv.className = 'ap-embers'; cv.setAttribute('aria-hidden', 'true'); stage.insertBefore(cv, stage.firstChild);
    var ctx = cv.getContext('2d'); if (!ctx) return;
    var list = [], raf = 0, last = 0, due = 0, W = 0, H = 0, d = 1, COL = ['#ffb340', '#ff7a30', '#ffd27a', '#3ddc84'];
    function size() { d = Math.min(window.devicePixelRatio || 1, 2); W = stage.clientWidth; H = stage.clientHeight; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); } }
    var fld = stage.querySelector('.ri-field');
    // they leave the input: most from its top edge, where they show against the panel, some from inside it
    function add(n, fast, any) { var top = fld ? Math.max(0, fld.offsetTop) : H - 40; for (var i = 0; i < n && list.length < 160; i++) list.push({ x: Math.random() * W, y: any ? Math.random() * H : Math.random() < .7 ? top + Math.random() * 10 : top + Math.random() * (H - top), vx: (Math.random() - .5) * .3, vy: -(fast ? .6 + Math.random() * 1.4 : .25 + Math.random() * .6), r: 1 + Math.random() * 1.6, l: 1, k: .004 + Math.random() * .007, s: Math.random() * 6.28, c: COL[Math.random() < .18 ? 3 : (Math.random() * 3) | 0] }); }
    function live() { var b = document.querySelector('.ri'); return !!b && b.classList.contains('ri-open') && !document.hidden; }
    function frame(t) {
      raf = 0; if (!live()) { ctx.clearRect(0, 0, cv.width, cv.height); list = []; return; }
      var dt = Math.min(48, t - (last || t)) / 16.7; last = t; size();
      due -= dt; if (due <= 0) { add(1); due = 4 + Math.random() * 6; }
      ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
      for (var i = list.length - 1; i >= 0; i--) {
        var e = list[i]; e.s += .05 * dt; e.x += (e.vx + Math.sin(e.s) * .18) * dt; e.y += e.vy * dt; e.l -= e.k * dt;
        if (e.l <= 0 || e.y < -4) { list.splice(i, 1); continue; }
        var a = e.l * (.55 + .45 * Math.sin(e.s * 3));
        ctx.globalAlpha = a * .16; ctx.fillStyle = e.c; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 3.2, 0, 6.3); ctx.fill();
        ctx.globalAlpha = a * .85; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.3); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }
    function wake(n, fast, any) { size(); if (n) add(n, fast, any); if (!raf && live()) { last = 0; raf = requestAnimationFrame(frame); } }
    var q = stage.querySelector('.ri-q'); if (q) q.addEventListener('input', function () { wake(3, true); });
    var res = stage.querySelector('.ri-results'); if (res && window.MutationObserver) new MutationObserver(function () { wake(10, true); }).observe(res, { childList: true });
    var b = document.querySelector('.ri'); if (b && window.MutationObserver) new MutationObserver(function () { wake(8); }).observe(b, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', function () { wake(0); });
    wake(26, false, true);
  }
  function here(stage) {
    var q = stage.querySelector('.ri-q'), after = stage.querySelector('.ri-field');
    if (!q || stage.querySelector('.ap-here')) return;
    var box = document.createElement('div'); box.className = 'ap-here'; box.hidden = true;
    after.parentNode.insertBefore(box, after.nextSibling);
    var seq = 0, timer = null;
    function row(title, url, note) {
      var a = document.createElement('a'); a.href = url; a.className = 'ap-here-a';
      var b = document.createElement('b'); b.textContent = title; a.appendChild(b);
      var i = document.createElement('i'); i.textContent = note || url.replace(/^https?:\/\//, '').replace(/\?original$/, ''); a.appendChild(i);
      return a;
    }
    var cur = { list: [], names: [], docs: [] };
    function draw() {
      box.textContent = '';
      var top = cur.names.concat(cur.list);
      if (!top.length && !cur.docs.length) { box.hidden = true; return; }
      var head = function (t) { var h = document.createElement('div'); h.className = 'ap-here-h'; h.textContent = t; box.appendChild(h); };
      if (top.length) { head('AgenticPlace'); top.forEach(function (a) { box.appendChild(a); }); }
      if (cur.docs.length) { head('In the pages and the book'); cur.docs.forEach(function (a) { box.appendChild(a); }); }
      box.hidden = false;
    }
    function feed() {
      var text = q.value.trim(), mine = ++seq, shown = {};
      cur = { list: pages(text).slice(0, 4).map(function (p) { shown[p[1]] = 1; return row(p[0], p[1]); }), names: [], docs: [] };
      draw(); clearTimeout(timer);
      if (text.length > 2) index().then(function (ix) {
        if (!ix || mine !== seq) return;
        cur.docs = rank(ix, text, 5).filter(function (e) { return !shown[root + e.u]; }).map(function (e) {
          var a = row(e.h ? e.h + ' · ' + e.t.split(/[:·]/)[0].trim() : e.t, root + e.u, e.x.slice(e.h ? e.h.length : 0, 150).trim() + '…');
          a.title = 'Read this passage here'; a.addEventListener('click', function (ev) { if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return; if (passage(e)) ev.preventDefault(); });
          return a;
        });
        draw();
      });
      var label = text.toLowerCase().replace(/\.bankon\.eth$/, '');
      if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return;
      timer = setTimeout(function () {
        chainName(label).then(function (rows) { if (mine !== seq || !rows) return; cur.names = rows.map(function (r) { return row(r[0], r[1], r[2]); }); draw(); });
        return;
        fetch(DESK + '/names/search?parent=bankon.eth&q=' + encodeURIComponent(label)).then(function (r) { return r.json(); }).then(function (j) {
          if (mine !== seq) return;
          var rows = (j && j.results || []).slice(0, 3).map(function (r) {
            return r.status === 'available'
              ? row('Mint ' + r.name + ' · ' + r.price, root + 'names.html?parent=bankon.eth&label=' + encodeURIComponent(r.label), 'Names')
              : row(r.name + ' · ' + (r.status === 'registered' ? 'taken: see its records' : r.status), root + 'ens.html?name=' + encodeURIComponent(r.name), 'ENS');
          });
          cur.names = rows; draw();
        }).catch(function () {});
      }, 320);
    }
    q.addEventListener('input', feed); q.addEventListener('search', feed); feed();
    index();
  }
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'rage-open'; btn.textContent = 'RAGE'; btn.title = 'Search with RAGE ( / )'; btn.setAttribute('aria-label', 'Open or close the RAGE search field'); btn.setAttribute('aria-expanded', 'false');
  // Pressed while the field is open, the button puts it away. The field can also close itself (Esc), so the button
  // reads its state from the field's own class each time, and a watcher keeps aria-expanded true to it.
  function box() { return document.querySelector('.ri'); }
  function isOpen() { var b = box(); return !!b && b.classList.contains('ri-open') && !b.classList.contains('ri-closing'); }
  function watch() {
    var b = box(); if (!b || b.__apw) return; b.__apw = 1;
    new MutationObserver(function () { btn.setAttribute('aria-expanded', String(isOpen())); }).observe(b, { attributes: true, attributeFilter: ['class'] });
    btn.setAttribute('aria-expanded', String(isOpen()));
  }
  btn.addEventListener('click', function () {
    if (state === 2 && window.RagebarImmersive && isOpen()) { window.RagebarImmersive.close(); return; }
    open(''); setTimeout(watch, 0); setTimeout(watch, 600);
  });
  // "/" opens it, as on rage.pythai.net. Once the field is loaded it listens for "/" itself, so this stands down.
  document.addEventListener('keydown', function (e) {
    if (state === 2 || e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target || {};
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable || t.tagName === 'ULTIMATE-INPUT') return;
    e.preventDefault(); open('');
  });
  document.addEventListener('click', function (e) {
    if (state === 2) return; // the field hooks these itself once it is loaded
    var a = e.target.closest && e.target.closest('[data-ragebar-open]'); if (!a) return;
    e.preventDefault(); open('');
  });
  function place() { document.body.appendChild(btn); }
  if (document.body) place(); else document.addEventListener('DOMContentLoaded', place);
  window.APRage = { open: open };
})();
