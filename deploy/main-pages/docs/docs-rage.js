// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* docs-rage.js: the RAGE bar on the main book. A client of RAGE search (the ragesearch/1 standard), in the manner of the
 * ragebar of rage.pythai.net and written for these pages. No library.
 *
 *   "/" or the RAGE button     opens the field, docked at the bottom right          Esc, or the button again, closes it
 *   <a data-ragebar-open>      any element with this attribute opens it
 *   APRage.open('words')       opens it on a question
 *
 * Two searches run for each question, and each says whether it answered and how long it took:
 *   this book    rage-index.json, the book cut at its headings, ranked in this browser with BM25 (k1 1.2, b 0.75).
 *                Nothing about the question leaves the browser for it
 *   RAGE         mindX's ragesearch service: words (BM25), the atlas, and meaning (dense vectors), joined by rank.
 *                It is asked only when something is typed here. Its results are articles on rage.pythai.net
 * The effects are AgenticPlace's own: sparks in the site's green rise from the field while a search is out, and turn
 * amber for a moment when RAGE answers. They stop when the field is idle, and are off for a reader who asks for less motion. */
(function () {
  'use strict';
  var RS = 'https://deltaverse.pythai.net/ragesearch', LEGS = { book: 'this book', bm25: 'words', atlas: 'atlas', dense: 'meaning' };
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var box = null, input, chips = {}, listBook, listRage, note, canvas, ix = null, ixWait = null, run = 0, ctl = null, timer = null;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- this book: the index, and BM25 over it ----
  var words = function (s) { return (String(s).toLowerCase().match(/[a-z0-9][a-z0-9.\-]*[a-z0-9]|[a-z0-9]/g) || []); };
  function index() {
    return ixWait || (ixWait = fetch('rage-index.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
      var df = {}, docs = j.entries.map(function (e) { var w = words(e.x), hw = words(e.h + ' ' + e.t), tf = {};
        w.forEach(function (x) { tf[x] = (tf[x] || 0) + 1; }); hw.forEach(function (x) { tf[x] = (tf[x] || 0) + 3; });   // a word in a heading or title counts three times
        Object.keys(tf).forEach(function (x) { df[x] = (df[x] || 0) + 1; }); return { e: e, tf: tf, n: w.length + hw.length * 3 }; });
      var avg = docs.reduce(function (a, d) { return a + d.n; }, 0) / (docs.length || 1);
      ix = { docs: docs, df: df, avg: avg }; return ix;
    }));
  }
  var STOP = ' a an and are as at be by do for from how i in is it my of on or the to what with '
  /** the words of a question that say something: short joining words rank nothing and are not marked */
  function asked(q) { var w = words(q).filter(function (x, i, a) { return a.indexOf(x) === i; }), keep = w.filter(function (x) { return STOP.indexOf(' ' + x + ' ') < 0; }); return keep.length ? keep : w; }
  function rank(q, k) {
    var qs = asked(q), N = ix.docs.length, out = [];
    ix.docs.forEach(function (d) { var sc = 0;
      qs.forEach(function (w) { var f = d.tf[w]; if (!f) { if (w.length > 3) for (var x in d.tf) if (x.indexOf(w) === 0) { f = (f || 0) + d.tf[x] * 0.6; } if (!f) return; }
        var n = ix.df[w] || 1, idf = Math.log(1 + (N - n + 0.5) / (n + 0.5)); sc += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.n / ix.avg)); });
      if (sc > 0) out.push([sc, d.e]); });
    return out.sort(function (a, b) { return b[0] - a[0]; }).slice(0, k).map(function (x) { return x[1]; });
  }
  /** the words under a heading, cut round the first word that was asked for, with those words marked */
  function snippet(text, q) {
    var qs = asked(q), low = text.toLowerCase(), at = -1; qs.some(function (w) { at = low.indexOf(w); return at >= 0; });
    var from = Math.max(0, at - 70), cut = (from ? '\u2026' : '') + text.slice(from, from + 210) + (from + 210 < text.length ? '\u2026' : ''), p = el('p', 'rg-x');
    var re = qs.length ? new RegExp('(\\b(?:' + qs.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')[a-z0-9]*)', 'ig') : null;
    if (!re) { p.textContent = cut; return p; }
    cut.split(re).forEach(function (part, i) { p.appendChild(i % 2 ? el('mark', null, part) : document.createTextNode(part)); }); return p;
  }

  // ---- the field ----
  function chip(k, state, text) { var c = chips[k]; c.dataset.s = state; c.lastChild.textContent = text ? ' ' + text : ''; }
  function row(href, title, sub, body, out) {
    var a = el('a', 'rg-r'); a.href = href; if (out) { a.target = '_blank'; a.rel = 'noopener'; }
    a.appendChild(el('b', null, title)); if (sub) a.appendChild(el('small', null, sub)); if (body) a.appendChild(body); return a;
  }
  function build() {
    box = el('section', 'rg'); box.hidden = true; box.setAttribute('aria-label', 'RAGE search');
    canvas = el('canvas', 'rg-fx'); canvas.setAttribute('aria-hidden', 'true');
    var head = el('div', 'rg-head'), x = el('button', 'rg-x-btn', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Close RAGE search'); x.addEventListener('click', close);
    head.appendChild(el('b', null, 'RAGE')); head.appendChild(el('span', null, 'search this book and rage.pythai.net')); head.appendChild(x);
    input = el('input', 'rg-in'); input.type = 'search'; input.placeholder = 'Ask, or type a word'; input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('aria-label', 'Search');
    var legs = el('div', 'rg-legs'); Object.keys(LEGS).forEach(function (k) { var c = el('span', 'rg-leg'); c.dataset.s = 'idle'; c.appendChild(el('i')); c.appendChild(document.createTextNode(LEGS[k])); c.appendChild(el('em')); legs.appendChild(c); chips[k] = c; });
    listBook = el('div', 'rg-list'); listRage = el('div', 'rg-list');
    note = el('p', 'rg-note', 'The book is searched in your browser. Your words go to RAGE\u2019s search on deltaverse.pythai.net only when you type here.');
    [canvas, head, input, legs, listBook, listRage, note].forEach(function (n) { box.appendChild(n); }); document.body.appendChild(box);
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(ask, 260); });
    input.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown') { var a = box.querySelector('a.rg-r'); if (a) { a.focus(); e.preventDefault(); } } });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; var all = Array.prototype.slice.call(box.querySelectorAll('a.rg-r')), i = all.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault(); var n = all[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) n.focus(); else if (e.key === 'ArrowUp') input.focus();
    });
  }
  function head(list, text) { list.textContent = ''; if (text) list.appendChild(el('h3', 'rg-h', text)); }

  function ask() {
    var q = input.value.trim(), mine = ++run; if (ctl) ctl.abort(); ctl = null;
    if (q.length < 2) { head(listBook); head(listRage); Object.keys(LEGS).forEach(function (k) { chip(k, 'idle'); }); calmDown(); return; }
    // this book, here
    var t0 = performance.now(); chip('book', 'out');
    index().then(function () { if (mine !== run) return; var hits = rank(q, 8); chip('book', hits.length ? 'ok' : 'none', Math.max(1, Math.round(performance.now() - t0)) + ' ms \u00b7 ' + hits.length);
      head(listBook, hits.length ? 'In this book' : ''); hits.forEach(function (e) { listBook.appendChild(row(e.u, e.h || e.t, e.h ? e.t : '', snippet(e.x, q), false)); });
      if (hits.length) burst(6, false);
    }, function () { if (mine === run) chip('book', 'bad', 'not read'); });
    // RAGE: the quick searches first, then all of them with time for meaning to answer
    ['bm25', 'atlas', 'dense'].forEach(function (k) { chip(k, 'out'); }); sparks(true);
    ctl = window.AbortController ? new AbortController() : null; var base = RS + '/search?q=' + encodeURIComponent(q), opt = ctl ? { signal: ctl.signal } : {};
    var show = function (j) {
      if (mine !== run || !j || !j.legs) return;
      Object.keys(j.legs).forEach(function (k) { var l = j.legs[k]; if (chips[k]) chip(k, l.ok ? (l.n ? 'ok' : 'none') : /pending/.test(l.error || '') ? 'out' : 'bad', l.ok ? Math.max(1, Math.round(l.ms)) + ' ms \u00b7 ' + l.n : /pending/.test(l.error || '') ? '' : 'no answer'); });
      var rs = (j.results || []).filter(function (r) { return /^https:\/\//.test(r.url || ''); }).slice(0, 8);
      head(listRage, rs.length ? 'On rage.pythai.net' : ''); rs.forEach(function (r) { var p = el('p', 'rg-x', String(r.snippet || '').slice(0, 260)); listRage.appendChild(row(r.url, r.title || r.url, [r.date, Object.keys(r.ranks || {}).map(function (k) { return LEGS[k] || k; }).join(' + ')].filter(Boolean).join(' \u00b7 '), p, true)); });
      try { document.dispatchEvent(new CustomEvent('dv:rage', { detail: { query: q, results: rs.length } })); } catch (e) {}
    };
    var fail = function (e) { if (mine !== run || (e && e.name === 'AbortError')) return; ['bm25', 'atlas', 'dense'].forEach(function (k) { if (chips[k].dataset.s === 'out') chip(k, 'bad', 'no answer'); }); calmDown(); };
    fetch(base + '&legs=fast', opt).then(function (r) { return r.json(); }).then(function (j) { show(j); if (mine === run) burst(10, true); return fetch(base + '&legs=all&wait=20000', opt); })
      .then(function (r) { return r.json(); }).then(function (j) { show(j); if (mine !== run) return; if (chips.dense.dataset.s === 'out') chip('dense', 'none', 'not ready'); burst(14, true); calmDown(); }).catch(fail);
  }

  // ---- the effect: sparks from the field's lower edge, green while a search is out, amber when RAGE answers ----
  var P = [], raf = 0, out = false, last = 0;
  function colour(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function burst(n, amber) { if (calm || !box || box.hidden) return; var w = canvas.clientWidth, h = canvas.clientHeight, c = amber ? colour('--timber') || '#f0b90b' : colour('--acc') || '#00cc00';
    for (var i = 0; i < n && P.length < 90; i++) P.push({ x: Math.random() * w, y: h - 2, vx: (Math.random() - 0.5) * 18, vy: -(26 + Math.random() * 60), life: 0, max: 0.9 + Math.random() * 1.3, r: 0.7 + Math.random() * 1.5, c: c });
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  function sparks(on) { out = on; if (on) burst(4, false); }
  function calmDown() { out = false; }
  function frame(t) {
    raf = 0; if (!box || box.hidden) { P.length = 0; return; }
    var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t; var d = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    var g = canvas.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    if (out && Math.random() < 0.35) burst(1, false);
    for (var i = P.length - 1; i >= 0; i--) { var p = P[i]; p.life += dt; if (p.life > p.max) { P.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 0.992;
      g.globalAlpha = 0.55 * (1 - p.life / p.max); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill(); }
    g.globalAlpha = 1; if (P.length || out) raf = requestAnimationFrame(frame);
  }

  function open(q) { if (!box) build(); box.hidden = false; btn.setAttribute('aria-expanded', 'true'); index().catch(function () {}); if (typeof q === 'string' && q) { input.value = q; ask(); } input.focus(); input.select(); }
  function close() { if (!box || box.hidden) return; box.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (ctl) ctl.abort(); run++; calmDown(); btn.focus(); }
  var btn = el('button', 'rg-btn', 'RAGE'); btn.type = 'button'; btn.title = 'Search this book and rage.pythai.net. Press / to open.'; btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', function () { if (box && !box.hidden) close(); else open(); });
  var rowEl = document.querySelector('header.shell .shell-row'); (rowEl || document.body).appendChild(btn); if (!rowEl) btn.classList.add('rg-loose');
  document.addEventListener('keydown', function (e) { if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return; var a = document.activeElement; if (a && (/^(input|textarea|select)$/i.test(a.tagName) || a.isContentEditable)) return; e.preventDefault(); open(); });
  document.addEventListener('click', function (e) { var o = e.target.closest && e.target.closest('[data-ragebar-open]'); if (o) { e.preventDefault(); open(o.getAttribute('data-ragebar-open') || ''); } });
  if (!window.APRage) window.APRage = { open: open, close: close };
})();
