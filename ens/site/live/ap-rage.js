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
 * passages of this site's pages and book that fit best (ranked in the browser from rage-index.json). Nothing is sent anywhere until the field is opened and something is typed.
 *
 * Scope (the button under the results) brings the measuring tools of deltaverse.pythai.net/listen onto the field: its
 * oscilloscope, its waveform graph and its two effects, the ground and the frame. See listen() below. */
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
  // Jaimla's faice is a globe: grab it and turn it any way round, all the way. The faice module (ollywoo, on the
  // DeltaVerse) turns freely left and right but stops at about 40 degrees up and down. Here the same module is loaded
  // and only its drag is replaced: each movement turns the globe about the screen's own axes, so there is no stop and
  // no pole to stick at. No inertia, as before: it holds the heading you leave it at. Double-press faces it front.
  if (!window.RAGEBAR.faice) window.RAGEBAR.faice = function () {
    var DV = window.RAGEBAR.deltaverse || 'https://deltaverse.pythai.net';
    return Promise.all([import(DV + '/vendor/three/build/three.module.min.js'), import(DV + '/ollywoo/faice.js')]).then(function (m) {
      var T = m[0], make = m[1].createFaice || m[1].default;
      return [T, { createFaice: function (T2, o) {
        var F = make(T2, o), g = F.group, X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), el = null, on = false, lx = 0, ly = 0, lastUp = 0;
        function down(e) { on = true; lx = e.clientX; ly = e.clientY; try { el.setPointerCapture(e.pointerId); } catch (x) {} }
        function move(e) { if (!on) return; g.rotateOnWorldAxis(Y, (e.clientX - lx) * 0.008); g.rotateOnWorldAxis(X, (e.clientY - ly) * 0.008); lx = e.clientX; ly = e.clientY; }
        function up(e) { if (!on) return; on = false; try { el.releasePointerCapture(e.pointerId); } catch (x) {} }
        function front() { g.quaternion.identity(); }
        var out = {}; Object.keys(F).forEach(function (k) { out[k] = F[k]; });
        out.attachDrag = function (c) { out.detachDrag(); el = c; el.style.cursor = 'grab'; el.style.touchAction = 'none'; el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); el.addEventListener('dblclick', front); };
        out.detachDrag = function () { if (!el) return; el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); el.removeEventListener('dblclick', front); el = null; };
        out.isDragging = function () { return on; };
        out.dispose = function () { out.detachDrag(); if (F.dispose) F.dispose(); };
        return out;
      } }];
    });
  };
  var state = 0, waiting = null; // 0 not loaded, 1 loading, 2 ready
  function open(seed) {
    seed = seed || '';
    if (state === 2 && window.RagebarImmersive) { window.RagebarImmersive.open(seed); return draggable(); }
    waiting = seed;
    if (state === 1) return;
    state = 1; btn.textContent = 'RAGE…';
    ['ragebar-immersive.css', 'ragewindows.css'].forEach(function (f) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = root + f + '?v=' + V; document.head.appendChild(l); });
    // ragewindows.js (GATERAGE/ragebarclient): the panel docks and undocks, its outputs are windows that dock into it, and spawn moves no other window
    var rw = document.createElement('script'); rw.src = root + 'ragewindows.js?v=' + V; rw.setAttribute('data-rows', '.ap-here'); document.body.appendChild(rw);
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
    here(stage); embers(stage); threads(stage); listen(stage);
    var from = null; bar = stage; // the whole panel is the handle, except its controls and the results
    bar.addEventListener('pointerdown', function (e) {
      if (e.button || (e.target.closest && e.target.closest('button,a,input,select,textarea,label,[contenteditable],.ri-results,.ri-term-log,.ap-here,.ap-deck'))) return;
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
    ['Names · mint yourname_overlord on ar.io', root + 'names.html', 'names name arns ar.io arweave overlord undername subname mint claim register domain permanent slot slots submit submission bind inft thot'],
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
  var RAGE_WP = 'https://rage.pythai.net';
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
  // A name under overlord on ar.io, from the snapshot of its records (arns-records.json): free, or taken. No server; the
  // Names page reads the records live before anything is minted.
  var ARNS = null;
  function arnsName(label) {
    return (ARNS || (ARNS = fetch(root + 'arns-records.json?v=' + V).then(function (r) { return r.json(); }))).then(function (j) {
      if (label.length > 54) return null;
      var name = label + '_overlord', taken = j && j.records && j.records[label];
      return [[taken ? name + ' · taken: open it' : 'Mint ' + name + ' on ar.io', taken ? 'https://' + name + '.ar.io/' : root + 'names.html?label=' + encodeURIComponent(label), 'Names']];
    }).catch(function () { return null; });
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
        if (word(q, 0) === 1n) return [['Mint ' + name + ' · ' + eth(word(q, 1)) + on, root + 'names-desk.html', label.length >= 12 ? 'An agenticname: 12 characters or more, the lowest price' : 'Names']];
        if (word(q, 3) === 0n) { var sale = m.length >= 256 && word(m, 3) === 1n; return [[name + (sale ? ' · for sale at ' + eth(word(m, 2)) : ' · held, not for sale'), root + 'names-records.html?records=' + encodeURIComponent(label), sale ? 'Buy it' + on : 'See who holds it, and its records']]; }
        return [[name + ' · ' + (word(q, 4) === 1n ? 'reserved' : 'cannot be minted now'), root + 'names-desk.html', 'Names']];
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
  // SCOPE: the measuring tools of deltaverse.pythai.net/listen, on this field. A Scope button under the results opens a
  // deck with that page's oscilloscope (waveform, spectrum and inflection of the sound, with a word for its state) and
  // its waveform graph (the last take, zoom from the whole take to single samples, a selection, a ruler), and puts
  // its two effects on the field: the voice drawn as the ground behind it and the frame of light round it, whose
  // eight stations are lit by eight bands of the spectrum. The frame also draws to the centre and back out each time
  // a question is answered. What is measured is this field's own sound: the spoken answer (voaicey's analyser, the
  // same node its mouth reads) and the microphone while the ear is on. With neither, the scope says "untapped" and
  // draws a standing wave that claims nothing. The modules are DeltaVerse's own (engine/ngn: oscilloscope,
  // voice-scope, periphery-frame, waveform), loaded from deltaverse.pythai.net the first time Scope is pressed and
  // not copied here; nothing of them is fetched before that. The sound never leaves the browser.
  var SCOPE_KEY = 'ap.rage.scope', NGN = (window.RAGEBAR.deltaverse || 'https://deltaverse.pythai.net') + '/engine/ngn/';
  var WORD = {
    untapped: ['untapped', 'Nothing is attached, so nothing is measured: the wave drawn is generated. Press "speak the answer" or turn the ear (microphone) on.'],
    live: ['live', 'Sound is arriving and every pixel is measured from it.'],
    resting: ['resting', 'A source is attached and it is silent: a measurement of silence.'],
    unknown: ['unknown', 'A source is attached and reading it failed, so this is not a measurement.']
  };
  function need(name, file) {
    if (window[name]) return Promise.resolve();
    return new Promise(function (ok, no) {
      var sc = document.createElement('script'); sc.src = NGN + file;
      sc.onload = function () { if (window[name]) ok(); else no(new Error(file + ' loaded without ' + name)); };
      sc.onerror = function () { no(new Error(file + ' did not load from deltaverse.pythai.net')); };
      document.head.appendChild(sc);
    });
  }
  function listen(stage) {
    if (stage.querySelector('.ap-scope-bar')) return;
    var mk = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var bar = mk('div', 'ap-scope-bar'), btn = mk('button', 'ri-btn ap-scope-btn', 'Scope'), note = mk('span', 'ap-scope-note');
    btn.type = 'button'; btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-expanded', 'false');
    btn.title = 'The oscilloscope and waveform graph of deltaverse.pythai.net/listen, measuring this field\'s spoken answer and microphone';
    note.setAttribute('role', 'status'); bar.appendChild(btn); bar.appendChild(note);
    var deck = mk('div', 'ap-deck'); deck.hidden = true;
    var h1 = mk('div', 'ap-dh'), st = mk('span', 'ap-st', 'untapped'), vp = mk('span', 'ap-vp');
    h1.appendChild(mk('b', '', 'Oscilloscope')); h1.appendChild(st); h1.appendChild(vp);
    var stripC = mk('canvas', 'ap-strip'), waveC = mk('canvas', 'ap-wave');
    stripC.setAttribute('role', 'img'); stripC.setAttribute('aria-label', 'Oscilloscope: waveform, spectrum and inflection of the sound');
    waveC.setAttribute('role', 'img'); waveC.setAttribute('aria-label', 'Waveform of the last take');
    var h2 = mk('div', 'ap-dh'), src = mk('span', 'ap-src', 'no take yet'), zoom = mk('span', 'ap-zoom');
    h2.appendChild(mk('b', '', 'Waveform')); h2.appendChild(src); h2.appendChild(zoom);
    var tool = function (text, title, fn) { var b = mk('button', 'ap-tool', text); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', fn); zoom.appendChild(b); return b; };
    var fxl = mk('label', 'ap-fx'), fx = mk('input'); fx.type = 'checkbox'; fx.checked = true; fxl.appendChild(fx); fxl.appendChild(document.createTextNode(' effects on the field (ground and frame)'));
    var w1 = mk('div', 'ap-cv'), w2 = mk('div', 'ap-cv ap-cvw'); w1.appendChild(stripC); w2.appendChild(waveC);
    [h1, w1, h2, w2, fxl].forEach(function (e) { deck.appendChild(e); });
    var fld = stage.querySelector('.ri-field'); stage.insertBefore(deck, fld); stage.insertBefore(bar, deck);
    var groundC = mk('canvas', 'ap-ground'), frameC = mk('canvas', 'ap-frame');
    [groundC, frameC].forEach(function (c) { c.setAttribute('aria-hidden', 'true'); c.hidden = true; stage.insertBefore(c, stage.firstChild); });

    var on = false, loaded = null, strip = null, ground = null, ring = null, wave = null, Vy = null, vyAsked = false;
    var cur = null, kind = '', raf = 0, lastT = 0;
    var mic = { stream: null, ctx: null, an: null, asking: false };
    var edges = null, ref = null, dbBuf = null, magBuf = null;                    // the eight bands, as /listen cuts them
    var rec = { sp: null, an: null, chunks: [], len: 0, quiet: 0, rate: 0, kind: '' }, take = null, player = null, playBtn = null;
    var MAX_S = 120;

    function load() {
      if (loaded) return loaded;
      note.textContent = 'loading the scope from deltaverse.pythai.net…';
      loaded = need('DVScope', 'oscilloscope.js').then(function () { return need('DVThemeRead', 'theme-read.js'); })
        .then(function () { return need('DVVoiceScope', 'voice-scope.js'); })
        .then(function () { return Promise.all([need('DVPeriphery', 'periphery-frame.js').catch(function () {}), need('DVWaveform', 'waveform.js').catch(function () {})]); })
        .then(function () {
          strip = new DVVoiceScope.Field(stripC, { background: false, printHz: 2 }).start();
          strip.on('print', function (p) { if (p && p.short) { vp.textContent = 'voiceprint ' + p.short; vp.title = 'SHA-256 of the eight measured metrics at 18 decimals' + (p.hash ? ': ' + p.hash : ''); } });
          try { ground = new DVVoiceScope.Field(groundC, { background: true, printHz: 0.5 }).start(); } catch (e) { ground = null; }
          if (window.DVPeriphery) { try { ring = new DVPeriphery.Field(frameC, { pad: 6, motes: 90 }).start(); } catch (e) { ring = null; } }
          if (window.DVWaveform) {
            wave = new DVWaveform.View(waveC, { rulerHeight: 18 });
            wave.on('zoom', function () { paintWave(); }); wave.on('select', function () { paintWave(); });
            tool('−', 'Zoom out', function () { if (take) { wave.zoomBy(0.5); wave.draw(); } });
            tool('fit', 'Show the whole take', function () { if (take) { wave.fit(); wave.draw(); } });
            tool('+', 'Zoom in', function () { if (take) { wave.zoomBy(2); wave.draw(); } });
            tool('sel', 'Zoom to the selection (drag on the graph to select)', function () { if (take && wave.selection()) { wave.zoomToSelection(); wave.draw(); } });
            playBtn = tool('▶', 'Play the take, or the selection', play);
          } else { src.textContent = 'the waveform module did not load'; }
          note.textContent = '';
        }).catch(function (e) { loaded = null; note.textContent = 'The scope did not load: ' + (e.message || e); throw e; });
      return loaded;
    }
    function voice() {            // the same module instance the field's "speak the answer" uses: one analyser, never a second reader
      if (vyAsked) return; vyAsked = true;
      try { import((window.RAGEBAR.deltaverse || 'https://deltaverse.pythai.net') + '/ollywoo/voicey.js').then(function (m) { Vy = m; }, function () { vyAsked = false; }); } catch (e) {}
    }
    function ear() {              // the microphone, only while the field's own ear is on; released the moment it goes off
      var b = document.querySelector('.ri .ri-organ[aria-label="microphone"]'), live = !!b && b.classList.contains('ri-live');
      if (live && !mic.stream && !mic.asking && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        mic.asking = true;
        navigator.mediaDevices.getUserMedia({ audio: true, video: false }).then(function (s) {
          mic.asking = false; if (!on) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
          var AC = window.AudioContext || window.webkitAudioContext; mic.stream = s; mic.ctx = new AC(); mic.an = mic.ctx.createAnalyser(); mic.an.fftSize = 2048;
          mic.ctx.createMediaStreamSource(s).connect(mic.an);
        }).catch(function () { mic.asking = false; mic.denied = true; });
      } else if (!live && mic.stream) micOff();
      if (mic.ctx && mic.ctx.state === 'suspended') { try { mic.ctx.resume().catch(function () {}); } catch (e) {} }   // made outside a press: it starts once the page has had one
      if (!live) mic.denied = false;
    }
    function micOff() { if (mic.stream) mic.stream.getTracks().forEach(function (t) { t.stop(); }); if (mic.ctx) { try { mic.ctx.close(); } catch (e) {} } if (rec.an === mic.an) untap(); mic.stream = mic.ctx = mic.an = null; }
    function pick() {
      var va = null; try { va = Vy && Vy.analyserNode && Vy.analyserNode(); } catch (e) {}
      if (va && Vy.tapped && Vy.tapped()) return [va, 'the spoken answer'];
      if (mic.an) return [mic.an, 'the microphone'];
      return va ? [va, 'the spoken answer'] : [null, ''];
    }
    function bands(a) {
      var n = a.frequencyBinCount, hz = ((a.context && a.context.sampleRate) || 48000) / a.fftSize; edges = [];
      for (var b = 0; b <= 8; b++) edges.push(Math.max(0, Math.min(n - 1, Math.round(80 * Math.pow(100, b / 8) / hz))));   // 80 Hz to 8 kHz
      ref = new Float32Array(8); dbBuf = new Float32Array(n); magBuf = null;
    }
    function dark() { if (ring) for (var z = 0; z < 8; z++) ring.charge(DVPeriphery.RING[z], 0); }
    function light() {            // /listen's rule: each station against its own decaying peak, so the display is relative
      if (!ring || !cur || !fx.checked) return;
      if (!dbBuf || dbBuf.length !== cur.frequencyBinCount) bands(cur);
      try { cur.getFloatFrequencyData(dbBuf); } catch (e) { dark(); return; }
      magBuf = DVScope.linearFromDb(dbBuf, cur.minDecibels, magBuf);
      for (var b = 0; b < 8; b++) {
        var i0 = edges[b], i1 = Math.max(i0 + 1, edges[b + 1]), sum = 0, c = 0;
        for (var i = i0; i < i1; i++) { sum += magBuf[i] * magBuf[i]; c++; }
        var m = c ? Math.sqrt(sum / c) : 0; ref[b] = Math.max(m, ref[b] * 0.985);
        var v = ref[b] > 1e-9 ? m / ref[b] : 0; ring.charge(DVPeriphery.RING[b], v * v);
      }
    }
    // The take: the samples that passed the analyser while the scope read "live", kept in this browser only (two
    // minutes at most). It ends after a second and a half without signal and is then drawn by the waveform graph.
    function untap() { if (rec.sp) { try { rec.an.disconnect(rec.sp); } catch (e) {} try { rec.sp.disconnect(); } catch (e) {} rec.sp.onaudioprocess = null; } rec.sp = rec.an = null; }
    function tap(a) {
      untap(); if (!a || !a.context || !a.context.createScriptProcessor) return;
      try {
        var sp = a.context.createScriptProcessor(4096, 1, 1);
        sp.onaudioprocess = function (e) {
          if (!rec.on) return; var d = e.inputBuffer.getChannelData(0);
          if (rec.len + d.length > MAX_S * rec.rate) return;
          rec.chunks.push(new Float32Array(d)); rec.len += d.length;
        };
        a.connect(sp); sp.connect(a.context.destination); rec.sp = sp; rec.an = a; rec.rate = a.context.sampleRate;   // it writes no output: silence
      } catch (e) { rec.sp = rec.an = null; }
    }
    function endTake() {
      rec.on = false; if (!rec.len || rec.len < rec.rate * 0.25) { rec.chunks = []; rec.len = 0; return; }
      var d = new Float32Array(rec.len), o = 0; rec.chunks.forEach(function (c) { d.set(c, o); o += c.length; });
      take = { channels: [d], sampleRate: rec.rate, length: d.length, duration: d.length / rec.rate, numberOfChannels: 1, getChannelData: function () { return d; } };
      rec.chunks = []; rec.len = 0;
      if (wave) { wave.load(take); wave.fit(); wave.draw(); }
      src.textContent = rec.kind + ' · ' + take.duration.toFixed(1) + ' s at ' + take.sampleRate + ' Hz' + (take.duration >= MAX_S - 0.2 ? ' (the first two minutes)' : '');
      paintWave();
    }
    function paintWave() { if (!wave || !take) return; var sel = wave.selection && wave.selection(); zoom.title = wave.regime() === 'samples' ? 'drawn sample by sample' : 'drawn as the envelope: lowest to highest, with the RMS band';
      src.title = sel && sel.to > sel.from ? 'selection ' + sel.from.toFixed(3) + ' to ' + sel.to.toFixed(3) + ' s' : ''; }
    function play() {
      if (player) { try { player.src.stop(); } catch (e) {} return; }
      if (!take) return;
      var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), sel = wave.selection && wave.selection();
      var a = 0, b = take.length; if (sel && sel.to > sel.from) { a = Math.max(0, Math.floor(sel.from * take.sampleRate)); b = Math.min(take.length, Math.ceil(sel.to * take.sampleRate)); }
      if (b - a < 2) return;
      var buf = ctx.createBuffer(1, b - a, take.sampleRate); buf.getChannelData(0).set(take.channels[0].subarray(a, b));
      var node = ctx.createBufferSource(); node.buffer = buf; node.connect(ctx.destination);
      var t0 = ctx.currentTime, from = a / take.sampleRate; player = { src: node, ctx: ctx }; playBtn.textContent = '■'; playBtn.title = 'Stop';
      (function head() { if (!player || player.src !== node) return; try { wave.setPlayhead(from + (ctx.currentTime - t0)); wave.draw(); } catch (e) {} requestAnimationFrame(head); })();
      node.onended = function () { player = null; playBtn.textContent = '▶'; playBtn.title = 'Play the take, or the selection'; try { ctx.close(); } catch (e) {} };
      node.start();
    }
    function open_() { var b = document.querySelector('.ri'); return !!b && b.classList.contains('ri-open'); }
    function frame(t) {
      raf = 0; if (!on) return;
      if (!open_()) { if (mic.stream) micOff(); if (rec.on) endTake(); schedule(); return; }
      if (!document.hidden) {
        light();
        if (t - lastT > 240) {
          var dt = t - lastT; lastT = t; ear();
          var p = pick();
          if (p[0] !== cur) { cur = p[0]; kind = p[1]; if (rec.on) endTake(); strip.attach(cur); if (ground) ground.attach(cur); if (cur) bands(cur); else dark(); tap(cur); }
          var state = strip.state(), w = WORD[state] || WORD.unknown;
          if (st.getAttribute('data-st') !== state + kind) { st.setAttribute('data-st', state + kind); st.className = 'ap-st ' + state; st.textContent = w[0] + (cur && kind ? ' · ' + kind : ''); st.title = w[1]; }
          if (rec.sp) {
            if (state === 'live') { if (!rec.on) { rec.on = true; rec.kind = kind; rec.chunks = []; rec.len = 0; } rec.quiet = 0; }
            else if (rec.on && (rec.quiet += dt) > 1500) endTake();
          }
          if (mic.denied && !cur) note.textContent = 'The browser did not give the scope the microphone.'; else if (note.textContent.indexOf('microphone') >= 0) note.textContent = '';
        }
      }
      schedule();
    }
    function schedule() { if (on && !raf) raf = requestAnimationFrame(frame); }
    function effects() { var show = on && fx.checked; groundC.hidden = !show; frameC.hidden = !show || !ring; if (!show) dark(); }
    function set(v) {
      on = v; btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-expanded', String(on)); deck.hidden = !on;
      try { localStorage.setItem(SCOPE_KEY, on ? '1' : '0'); } catch (e) {}
      if (!on) { effects(); micOff(); untap(); cur = null; if (strip) { strip.attach(null); if (ground) ground.attach(null); } return; }
      load().then(function () { if (!on) return; voice(); effects(); schedule(); }, function () { on = false; btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-expanded', 'false'); deck.hidden = true; });
    }
    btn.addEventListener('click', function () { set(!on); });
    fx.addEventListener('change', effects);
    // a question answered: the frame's light goes to the centre and comes back out (its own transition)
    document.addEventListener('dv:rage', function () { if (on && ring && fx.checked && !frameC.hidden) { try { ring.transit({ ms: 700 }); } catch (e) {} } });
    var was = '0'; try { was = localStorage.getItem(SCOPE_KEY) || '0'; } catch (e) {}
    if (was === '1') set(true);   // the reader left it on: it comes back on, and only then is anything loaded
  }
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
  // Outputs on a thread. The field's ❏ button spawns the results into a window of their own (the field's own code).
  // Here each window gets a colour and a line pattern, and a very light thread ties it to the field. A chip in the
  // field stands for each output: press it to go to that output, press ↩ to have the output come to the field. Each
  // thread has its own on/off switch on the output's bar, and one switch in the field turns them all on or off.
  var TH = [['#3ddc84', ''], ['#ffb340', '7 4'], ['#6cc7ff', '2 4'], ['#ff7ad9', '10 3 2 3'], ['#c9a0ff', '1 5'], ['#ff7a30', '12 4']];
  function threads(stage) {
    var box = document.querySelector('.ri'); if (!box || box.__apt || !window.MutationObserver) return; box.__apt = 1;
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ap-threads'); svg.setAttribute('aria-hidden', 'true'); box.appendChild(svg);
    var chips = document.createElement('div'); chips.className = 'ap-outs'; chips.hidden = true;
    var fld = stage.querySelector('.ri-field'); fld.parentNode.insertBefore(chips, fld);
    var all = true; try { all = localStorage.getItem('apThreads') !== 'off'; } catch (e) {}
    var n = 0, raf = 0;
    function wins() { return [].slice.call(box.querySelectorAll('.ri-win')); }
    function mk(tag, cls, text, title) { var b = document.createElement(tag); if (cls) b.className = cls; if (text) b.textContent = text; if (title) { b.title = title; b.setAttribute('aria-label', title); } if (tag === 'button') b.type = 'button'; return b; }
    function clamp(w) { var r = w.getBoundingClientRect(); w.style.left = Math.min(Math.max(8, r.left), Math.max(8, innerWidth - r.width - 8)) + 'px'; w.style.top = Math.min(Math.max(8, r.top), Math.max(8, innerHeight - 60)) + 'px'; }
    function goTo(w) { box.appendChild(w); clamp(w); w.classList.remove('ap-pulse'); void w.offsetWidth; w.classList.add('ap-pulse'); var f = w.querySelector('a,button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }
    function come(w) { var s = stage.getBoundingClientRect(), r = w.getBoundingClientRect(), left = s.left - r.width - 14; if (left < 8) left = Math.min(innerWidth - r.width - 8, s.right + 14); if (left < 8 || left + r.width > innerWidth - 4) left = 8; w.style.left = left + 'px'; w.style.top = Math.max(8, Math.min(s.top, innerHeight - r.height - 8)) + 'px'; goTo(w); }
    function adopt(w) {
      if (w.__ap) return; var t = TH[n++ % TH.length]; w.__ap = { c: t[0], d: t[1], on: true };
      w.style.borderColor = t[0]; var bar = w.querySelector('.ri-win-bar'); if (!bar) return; bar.style.boxShadow = 'inset 3px 0 0 ' + t[0];
      var x = bar.lastElementChild, c = mk('button', 'ri-btn ap-wbtn', '↩', 'Bring this output to the field'), o = mk('button', 'ri-btn ap-wbtn', '┄', 'Thread to the field: on');
      o.setAttribute('aria-pressed', 'true'); o.style.color = t[0];
      c.addEventListener('click', function (e) { e.stopPropagation(); come(w); }); o.addEventListener('click', function (e) { e.stopPropagation(); w.__ap.on = !w.__ap.on; o.setAttribute('aria-pressed', String(w.__ap.on)); o.title = 'Thread to the field: ' + (w.__ap.on ? 'on' : 'off'); o.style.opacity = w.__ap.on ? '1' : '.4'; sync(); });
      [c, o].forEach(function (b) { b.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); bar.insertBefore(b, x); });
    }
    function sync() {
      var ws = wins(); ws.forEach(adopt); chips.textContent = ''; chips.hidden = false;
      var add = mk('button', 'ap-out ap-out-all ap-out-add', '＋ field', 'Spawn another input field beside the ragebar. It searches what the ragebar is showing, and can send its words to the ragebar');
      add.addEventListener('click', spawnField); chips.appendChild(add);
      if (ws.length) {
        var tg = mk('button', 'ap-out ap-out-all', all ? 'threads on' : 'threads off', 'Show or hide every thread between the field and its outputs'); tg.setAttribute('aria-pressed', String(all));
        tg.addEventListener('click', function () { all = !all; try { localStorage.setItem('apThreads', all ? 'on' : 'off'); } catch (e) {} sync(); }); chips.appendChild(tg);
        ws.forEach(function (w) {
          var label = ((w.querySelector('.ri-win-bar span') || {}).textContent || 'output').replace(/^❏\s*/, '').split(' · ')[0];
          var chip = mk('span', 'ap-out'); chip.style.borderColor = w.__ap.c; chip.style.opacity = w.__ap.on ? '1' : '.55';
          var dot = mk('i'); dot.style.background = w.__ap.c; chip.appendChild(dot);
          var go = mk('button', '', label.slice(0, 26), 'Go to this output'); go.addEventListener('click', function () { goTo(w); });
          var back = mk('button', '', '↩', 'Bring this output to the field'); back.addEventListener('click', function () { come(w); });
          chip.appendChild(go); chip.appendChild(back); chips.appendChild(chip);
        });
      }
      if (raf) cancelAnimationFrame(raf); raf = 0; draw();
    }
    function edge(r, tx, ty) { var cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = tx - cx, dy = ty - cy; if (!dx && !dy) return [cx, cy]; var k = Math.min(r.width / 2 / Math.abs(dx || 1e-9), r.height / 2 / Math.abs(dy || 1e-9)); return [cx + dx * k, cy + dy * k]; }
    function draw() {
      raf = 0; var ws = wins(), open = box.classList.contains('ri-open');
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      if (!ws.length || !open) return;
      if (all) { var s = stage.getBoundingClientRect(); ws.forEach(function (w) {
        if (!w.__ap || !w.__ap.on) return; var r = w.getBoundingClientRect();
        var a = edge(s, r.left + r.width / 2, r.top + r.height / 2), b = edge(r, s.left + s.width / 2, s.top + s.height / 2), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, sag = Math.min(60, Math.hypot(b[0] - a[0], b[1] - a[1]) * .18);
        var p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + (my + sag).toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1));
        p.setAttribute('stroke', w.__ap.c); if (w.__ap.d) p.setAttribute('stroke-dasharray', w.__ap.d); svg.appendChild(p);
        [a, b].forEach(function (pt) { var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', pt[0].toFixed(1)); c.setAttribute('cy', pt[1].toFixed(1)); c.setAttribute('r', '2.2'); c.setAttribute('fill', w.__ap.c); svg.appendChild(c); });
      }); }
      raf = requestAnimationFrame(draw);
    }
    new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) { var m = list[i]; if (m.type === 'attributes' || [].some.call(m.addedNodes, isWin) || [].some.call(m.removedNodes, function (x) { return x.nodeType === 1 && x.classList.contains('ri-win'); })) return sync(); } }).observe(box, { childList: true, attributes: true, attributeFilter: ['class'] });
    function isWin(x) { return x.nodeType === 1 && x.classList.contains('ri-win') && !x.__ap; }
    // More input fields round the ragebar. Each one is pointed at the ragebar: what the ragebar is showing (its answers,
    // this site's own rows, and the spawned outputs) is the data the field searches as you type. Enter with nothing
    // found, or the arrow button, hands the words to the ragebar itself. A field is an output window like the others,
    // so it gets its own colour, thread, chip and switches.
    var fields = 0;
    function pool() {
      var seen = {}, out = [];
      function take(t, x, href) { t = (t || '').trim(); if (!t) return; var k = (href || '') + '|' + t; if (seen[k]) return; seen[k] = 1; out.push({ t: t, x: (x || '').trim(), u: href || '', s: (t + ' ' + (x || '')).toLowerCase() }); }
      [].forEach.call(box.querySelectorAll('.ri-results .ri-card, .ri-win:not(.ap-in) .ri-card'), function (c) {
        var t = c.querySelector('.ri-t'), a = c.tagName === 'A' ? c : c.querySelector('a[href]');
        take(t ? t.textContent : c.textContent.slice(0, 120), t ? c.textContent.replace(t.textContent, '').slice(0, 220) : '', a ? a.getAttribute('href') : '');
      });
      [].forEach.call(stage.querySelectorAll('.ap-here-a'), function (a) { var b = a.querySelector('b'), i = a.querySelector('i'); take(b ? b.textContent : a.textContent, i ? i.textContent : '', a.getAttribute('href')); });
      return out;
    }
    function spawnField() {
      var id = ++fields, w = mk('div', 'ri-win ap-in'); w.setAttribute('role', 'region'); w.setAttribute('aria-label', 'input field ' + id + ', pointed at the ragebar');
      var bar = mk('div', 'ri-win-bar'), name = mk('span', '', '⌨ field ' + id), x = mk('button', 'ri-btn', '×', 'Close this field'); bar.appendChild(name); bar.appendChild(x);
      var row = mk('div', 'ap-in-row'), inp = document.createElement('input'); inp.className = 'ap-in-q'; inp.type = 'search'; inp.autocomplete = 'off'; inp.spellcheck = false;
      inp.placeholder = 'search what the ragebar shows'; inp.setAttribute('aria-label', 'Search what the ragebar is showing');
      var send = mk('button', 'ri-btn', '→', 'Ask the ragebar this'); row.appendChild(inp); row.appendChild(send);
      var note = mk('div', 'ap-in-n'), body = mk('div', 'ri-win-body'); w.appendChild(bar); w.appendChild(row); w.appendChild(note); w.appendChild(body); box.appendChild(w);
      var s = stage.getBoundingClientRect(), left = s.left - 330 - (id % 4) * 22; if (left < 8) left = 8 + (id % 4) * 22;
      w.style.left = left + 'px'; w.style.top = Math.max(8, Math.min(innerHeight - 220, s.top + 30 + ((id - 1) % 5) * 54)) + 'px';
      function paint() {
        var all = pool(), words = inp.value.toLowerCase().match(/\S+/g) || [], hit = all.filter(function (e) { return words.every(function (k) { return e.s.indexOf(k) >= 0; }); });
        body.textContent = ''; hit.slice(0, 40).forEach(function (e) {
          var a = mk(e.u ? 'a' : 'div', 'ap-here-a'); if (e.u) a.href = e.u; var b = mk('b', '', e.t); a.appendChild(b); if (e.x) a.appendChild(mk('i', '', e.x)); body.appendChild(a);
        });
        note.textContent = !all.length ? 'The ragebar is showing nothing yet. Press → to ask it.' : words.length ? hit.length + ' of ' + all.length + ' in the ragebar' + (hit.length ? '' : '. Enter asks the ragebar') : all.length + ' in the ragebar';
        return hit.length;
      }
      function ask() { var v = inp.value.trim(), q = stage.querySelector('.ri-q'); if (!v || !q) return; q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); note.textContent = 'Asked the ragebar: ' + v; }
      var t = 0; function later() { clearTimeout(t); t = setTimeout(paint, 180); }
      inp.addEventListener('input', paint);
      inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); if (e.shiftKey || !paint()) ask(); } else if (e.key === 'Escape') { inp.value = ''; paint(); } });
      send.addEventListener('click', ask);
      var mo = new MutationObserver(later); [].forEach.call(stage.querySelectorAll('.ri-results, .ap-here'), function (el) { mo.observe(el, { childList: true, subtree: true }); });
      x.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      x.addEventListener('click', function () { mo.disconnect(); clearTimeout(t); if (w.parentNode) w.parentNode.removeChild(w); });
      bar.addEventListener('pointerdown', function (e) {
        if (e.target.closest('button')) return; e.preventDefault(); var r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; w.classList.add('ri-drag'); box.appendChild(w);
        function mv(ev) { w.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - dx)) + 'px'; w.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px'; }
        function up() { w.classList.remove('ri-drag'); document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); }
        document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
      });
      paint(); try { inp.focus({ preventScroll: true }); } catch (e) {}
      return w;
    }
    window.APRage.outputs = { go: goTo, come: come, list: wins, field: spawnField };
    sync();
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
    var cur = { list: [], names: [], docs: [], wp: [] }, wpTimer = null;
    function draw() {
      box.textContent = '';
      var top = cur.names.concat(cur.list);
      if (!top.length && !cur.docs.length && !cur.wp.length) { box.hidden = true; return; }
      var head = function (t) { var h = document.createElement('div'); h.className = 'ap-here-h'; h.textContent = t; box.appendChild(h); };
      if (top.length) { head('AgenticPlace'); top.forEach(function (a) { box.appendChild(a); }); }
      if (cur.docs.length) { head('In the pages and the book'); cur.docs.forEach(function (a) { box.appendChild(a); }); }
      if (cur.wp.length) { head('rage.pythai.net · the site\'s own search'); cur.wp.forEach(function (a) { box.appendChild(a); }); }
      box.hidden = false;
    }
    function feed() {
      var text = q.value.trim(), mine = ++seq, shown = {};
      cur = { list: pages(text).slice(0, 4).map(function (p) { shown[p[1]] = 1; return row(p[0], p[1]); }), names: [], docs: [], wp: [] };
      draw(); clearTimeout(timer); clearTimeout(wpTimer);
      // the way the ragebar searches on rage.pythai.net itself: that site's WordPress search, asked after a pause in typing
      if (text.length > 2) wpTimer = setTimeout(function () {
        fetch(RAGE_WP + '/wp-json/wp/v2/search?per_page=5&search=' + encodeURIComponent(text)).then(function (r) { return r.ok ? r.json() : []; }).then(function (j) {
          if (mine !== seq) return;
          cur.wp = (j || []).filter(function (x) { return x && x.url && x.title; }).map(function (x) { var d = document.createElement('i'); d.innerHTML = x.title; var a = row(d.textContent, x.url, 'rage.pythai.net · ' + (x.subtype || 'article')); a.target = '_blank'; a.rel = 'noopener'; return a; });
          draw();
        }).catch(function () {});
      }, 450);
      if (text.length > 2) index().then(function (ix) {
        if (!ix || mine !== seq) return;
        cur.docs = rank(ix, text, 5).filter(function (e) { return !shown[root + e.u]; }).map(function (e) {
          var a = row(e.h ? e.h + ' · ' + e.t.split(/[:·]/)[0].trim() : e.t, root + e.u, e.x.slice(e.h ? e.h.length : 0, 150).trim() + '…');
          a.title = 'Read this passage here'; a.addEventListener('click', function (ev) { if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return; if (passage(e)) ev.preventDefault(); });
          return a;
        });
        draw();
      });
      var label = text.toLowerCase().replace(/(\.bankon\.eth|_overlord(\.ar\.io)?)$/, '');
      if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return;
      timer = setTimeout(function () {
        arnsName(label).then(function (rows) { if (mine !== seq || !rows) return; cur.names = rows.map(function (r) { return row(r[0], r[1], r[2]); }); draw(); });
        return;
        fetch(DESK + '/names/search?parent=bankon.eth&q=' + encodeURIComponent(label)).then(function (r) { return r.json(); }).then(function (j) {
          if (mine !== seq) return;
          var rows = (j && j.results || []).slice(0, 3).map(function (r) {
            return r.status === 'available'
              ? row('Mint ' + r.name + ' · ' + r.price, root + 'names-desk.html', 'Names')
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
