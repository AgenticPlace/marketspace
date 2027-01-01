// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* docs-toc.js: the book's index as a panel the reader places. No library.
 *
 *   drag its bar        it lifts off the page. Near an edge the edge lights up: let go there and it docks left, top,
 *                       right or bottom. Let go anywhere else and it stays where it is, as a popup
 *   drag its edge       resizes it: the inner edge when docked, the corner when it is a popup
 *   double press        docked: it pops out. A popup: the next size, small, medium, large, then the whole screen
 *   press and hold      the text grows while the bar is held, up to twice its size
 *   single press        back to the default size and text, and moved so all of it is on the screen
 *   the five buttons    the same docking without dragging, for a keyboard
 *
 * The choice is kept in this browser (localStorage "docsToc") and nowhere else. */
(function () {
  'use strict';
  var lay = document.querySelector('.layout'), nav = lay && lay.querySelector('nav.toc'); if (!nav) return;
  var DEF = { mode: 'left', tw: 250, th: 190, x: null, y: 84, w: 320, h: 460, z: 1, n: 1 }, S = Object.assign({}, DEF);
  try { var k = JSON.parse(localStorage.getItem('docsToc') || 'null'); if (k && typeof k === 'object') for (var p in DEF) if (typeof k[p] === typeof DEF[p] || (p === 'x' && typeof k[p] === 'number')) S[p] = k[p]; } catch (e) {}
  if (['left', 'top', 'right', 'bottom', 'float'].indexOf(S.mode) < 0) S.mode = 'left';
  var keep = function () { try { localStorage.setItem('docsToc', JSON.stringify(S)); } catch (e) {} };
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, W = function () { return document.documentElement.clientWidth; }, H = function () { return window.innerHeight; };

  // the panel: a bar to hold it by, the index itself, and an edge to size it by
  var body = el('div', 'toc-body'); while (nav.firstChild) body.appendChild(nav.firstChild);
  var bar = el('div', 'toc-bar'), grip = el('span', 'toc-grip', 'Index'), tools = el('span', 'toc-tools'), edge = el('div', 'toc-edge');
  bar.title = 'Drag to move or dock. Double press: pop out, then the next size. Hold: larger text. Press once: default size, on the screen.';
  edge.title = 'Drag to resize'; edge.setAttribute('aria-hidden', 'true');
  var B = {}; [['left', '\u25E7', 'Dock the index on the left'], ['top', '\u2B12', 'Dock the index at the top'], ['right', '\u25E8', 'Dock the index on the right'], ['bottom', '\u2B13', 'Dock the index at the bottom'], ['float', '\u29C9', 'Make the index a popup']].forEach(function (d) {
    var b = el('button', null, d[1]); b.type = 'button'; b.setAttribute('aria-label', d[2]); b.title = d[2]; b.addEventListener('click', function () { set(d[0]); }); tools.appendChild(b); B[d[0]] = b; });
  bar.appendChild(grip); bar.appendChild(tools); nav.appendChild(bar); nav.appendChild(body); nav.appendChild(edge);
  var zones = {}; ['left', 'top', 'right', 'bottom'].forEach(function (z) { var d = el('div', 'toc-zone'); d.dataset.z = z; d.hidden = true; document.body.appendChild(d); zones[z] = d; });

  var SIZES = [[280, 340], [360, 520], [520, 0], [0, 0]];   // 0: as much of the screen as there is
  function fit() {   // a popup is never left partly off the screen
    S.w = clamp(S.w, 200, W() - 16); S.h = clamp(S.h, 140, H() - 16);
    if (S.x == null) S.x = W() - S.w - 16;
    S.x = clamp(S.x, 8, Math.max(8, W() - S.w - 8)); S.y = clamp(S.y, 8, Math.max(8, H() - S.h - 8));
    S.tw = clamp(S.tw, 160, Math.max(160, Math.round(W() * 0.6))); S.th = clamp(S.th, 90, Math.max(90, Math.round(H() * 0.7)));
  }
  function draw() {
    fit(); lay.dataset.toc = S.mode; var s = lay.style;
    s.setProperty('--tw', S.tw + 'px'); s.setProperty('--th', S.th + 'px'); s.setProperty('--tz', String(S.z));
    s.setProperty('--fx', S.x + 'px'); s.setProperty('--fy', S.y + 'px'); s.setProperty('--fw', S.w + 'px'); s.setProperty('--fh', S.h + 'px');
    document.body.style.paddingBottom = S.mode === 'bottom' ? (S.th + 8) + 'px' : '';
    for (var m in B) B[m].setAttribute('aria-pressed', String(m === S.mode));
  }
  function set(mode) { S.mode = mode; draw(); keep(); var c = body.querySelector('[aria-current]'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' }); }
  function size(i) { S.n = i % SIZES.length; var z = SIZES[S.n]; S.w = z[0] || W() - 24; S.h = z[1] || H() - 24; if (!z[0]) S.x = 12; if (!z[1]) S.y = 12; draw(); keep(); }
  function reset() { S.z = 1; S.tw = DEF.tw; S.th = DEF.th; S.w = DEF.w; S.h = DEF.h; S.n = 1; draw(); keep(); }

  /** which edge the pointer is near, if any: the dock the panel would take if let go now */
  function near(x, y) { var m = 56; return x < m ? 'left' : x > W() - m ? 'right' : y < m ? 'top' : y > H() - m ? 'bottom' : ''; }
  function light(z) { for (var n in zones) { zones[n].hidden = false; zones[n].classList.toggle('on', n === z); } }
  function dark() { for (var n in zones) { zones[n].hidden = true; zones[n].classList.remove('on'); } }

  // the bar: one pointer, four meanings, told apart by time and distance
  var g = null, tap = 0, once = null;
  bar.addEventListener('pointerdown', function (e) {
    if (e.button || e.target.closest('button')) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, zoom: false, dx: 0, dy: 0 };
    try { bar.setPointerCapture(e.pointerId); } catch (x) {}
    g.hold = setTimeout(function () { if (!g || g.moved) return; g.zoom = true; nav.classList.add('toc-zooming');
      g.tick = setInterval(function () { S.z = Math.min(2, Math.round((S.z + 0.1) * 10) / 10); draw(); }, 220); }, 450);
    e.preventDefault();
  });
  bar.addEventListener('pointermove', function (e) {
    if (!g || e.pointerId !== g.id || g.zoom) return;
    if (!g.moved) {
      if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) < 7) return;
      g.moved = true; clearTimeout(g.hold); var r = nav.getBoundingClientRect();
      if (S.mode !== 'float') { S.w = clamp(Math.round(r.width), 240, 420); S.h = clamp(Math.round(r.height), 240, 520); g.dx = Math.min(e.clientX - r.left, S.w - 40); g.dy = e.clientY - r.top; S.mode = 'float'; }
      else { g.dx = e.clientX - r.left; g.dy = e.clientY - r.top; }
      nav.classList.add('toc-moving');
    }
    S.x = e.clientX - g.dx; S.y = e.clientY - g.dy; draw(); light(near(e.clientX, e.clientY));
  });
  function up(e) {
    if (!g || e.pointerId !== g.id) return; var was = g; g = null; clearTimeout(was.hold); clearInterval(was.tick);
    nav.classList.remove('toc-moving', 'toc-zooming'); dark();
    if (was.zoom) return keep();
    if (was.moved) { var z = e.type === 'pointercancel' ? '' : near(e.clientX, e.clientY); if (z) set(z); else { draw(); keep(); } return; }
    var now = Date.now();
    if (now - tap < 320) { tap = 0; clearTimeout(once); if (S.mode !== 'float') { S.n = 1; S.w = DEF.w; S.h = DEF.h; set('float'); } else size(S.n + 1); }
    else { tap = now; once = setTimeout(function () { tap = 0; reset(); }, 330); }
  }
  bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);

  // the edge: it sizes whichever way the panel is held
  var r0 = null;
  edge.addEventListener('pointerdown', function (e) { if (e.button) return; r0 = { id: e.pointerId, x: e.clientX, y: e.clientY, tw: S.tw, th: S.th, w: S.w, h: S.h }; try { edge.setPointerCapture(e.pointerId); } catch (x) {} nav.classList.add('toc-moving'); e.preventDefault(); });
  edge.addEventListener('pointermove', function (e) {
    if (!r0 || e.pointerId !== r0.id) return; var dx = e.clientX - r0.x, dy = e.clientY - r0.y;
    if (S.mode === 'left') S.tw = r0.tw + dx; else if (S.mode === 'right') S.tw = r0.tw - dx; else if (S.mode === 'top') S.th = r0.th + dy; else if (S.mode === 'bottom') S.th = r0.th - dy; else { S.w = r0.w + dx; S.h = r0.h + dy; }
    draw();
  });
  var done = function (e) { if (!r0 || e.pointerId !== r0.id) return; r0 = null; nav.classList.remove('toc-moving'); keep(); };
  edge.addEventListener('pointerup', done); edge.addEventListener('pointercancel', done);

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.mode === 'float' && nav.contains(document.activeElement)) set('left'); });
  window.addEventListener('resize', draw);
  draw();
})();
