/*!
 * Marketspace copy (www/ultimate-input.js): the DeltaVerse in-house element below, with three colour literals turned
 * into custom properties (--ui-glass, --ui-solid, --ui-on-accent) so the site's themes can skin it. Nothing else changed.
 * Upstream: github.com/Professor-Codephreak/ultimate-input-field (MIT).
 *
 * DeltaVerse nGn — <ultimate-input>: the ultimate input field, in house.
 *
 * Clean-roomed from github.com/Professor-Codephreak/ultimate-input-field (MIT) — a React component
 * that is draggable, resizable and dockable, with text and terminal modes, glass and glow. The
 * DeltaVerse copy carries the same behaviour with NO framework: it is a custom element with its own
 * shadow DOM, so it mounts identically inside React, Preact, a plain page, the nGn carousel, or the
 * periphery frame. That is what "agnostic modular" has to mean — the same tag, everywhere, no build.
 *
 * WHAT CHANGED, AND WHY
 *   · React → custom element. The prototype lane is zero-dep UMD (docs/CONVENTIONS.md); a UI that
 *     needs 140KB of framework to hold a textarea is not a module, it is a dependency.
 *   · Four docks → NINE. Upstream docks to top/bottom/left/right. Here the field docks to the nine
 *     stations of the periphery frame (engine/ngn/periphery-frame.js): eight around the border in
 *     ring order and the centre. When the frame has published its x·y·z the field reads
 *     --dv-x-<station> / --dv-y-<station> off :root and stands exactly where the motion pixels stand.
 *   · No CDN. The upstream demos load Tailwind and React from unpkg; nothing here fetches anything.
 *   · Terminal mode keeps a transcript and a command history (↑ / ↓), because a terminal that forgets
 *     what you typed is a textarea wearing a costume.
 *
 * Light  : glass over whatever is playing behind it; the send rule glows with focus, not with time.
 * Action : drag the bar → move · corner grip → resize · drag near a station → dock to the nearest of
 *          the nine · Enter → send (Shift+Enter newline) · Esc → undock · ↑/↓ → history (terminal).
 *
 * Events (it announces; nothing has to hold a reference to it):
 *   on itself   'ui:send'  { value, mode }
 *   on document 'dv:input-send' { value, mode }      · 'dv:input-dock' { station }
 * Listens on document: 'dv:input' { mode: 'text'|'terminal'|'hide'|'show', dock }
 *
 *   <script src="/nGn/ultimate-input/ultimate-input.js"></script>
 *   <ultimate-input mode="terminal" dock="bottom" storage-key="verse"></ultimate-input>
 */
(function () {
  'use strict';
  if (typeof customElements === 'undefined' || customElements.get('ultimate-input')) return;

  var STATIONS = ['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left', 'center'];
  var PREFIX = 'ultimate-input:v1:';
  var MIN_W = 240, MIN_H = 96, MAX_W = 1200, MAX_H = 720;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rootVar(n) {
    try { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); } catch (e) { return ''; }
  }

  var STYLES = [
    ':host{position:fixed;z-index:var(--ui-z,24);display:block;font-family:var(--dv-mono,ui-monospace,SFMono-Regular,Menlo,monospace);',
    '  color:var(--dv-ink,#e6edf3);touch-action:none;--accent:var(--dv-cyan,#56ccf2)}',
    ':host([hidden]){display:none}',
    '.wrap{display:flex;flex-direction:column;height:100%;border-radius:12px;overflow:hidden;',
    '  border:1px solid color-mix(in srgb, var(--accent) 30%, transparent);',
    '  background:var(--ui-glass,rgba(10,13,22,.62));backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);',
    '  box-shadow:0 18px 48px rgba(0,0,0,.45);transition:box-shadow .3s ease,border-color .3s ease}',
    ':host([glass="off"]) .wrap{background:var(--ui-solid,rgba(6,8,14,.96));backdrop-filter:none;-webkit-backdrop-filter:none}',
    '.wrap.lit{border-color:var(--accent);box-shadow:0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent),0 20px 60px rgba(0,0,0,.5),0 0 34px color-mix(in srgb, var(--accent) 22%, transparent)}',
    ':host([glow="off"]) .wrap.lit{box-shadow:0 18px 48px rgba(0,0,0,.45)}',
    '.bar{display:flex;align-items:center;gap:8px;padding:5px 8px;cursor:grab;user-select:none;',
    '  border-bottom:1px solid color-mix(in srgb, var(--accent) 16%, transparent);font-size:10px;letter-spacing:.14em;text-transform:uppercase}',
    '.bar.grabbing{cursor:grabbing}',
    '.dot{width:7px;height:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 8px var(--accent);flex:0 0 auto}',
    '.ttl{color:var(--dv-ink-dim,#9aa4b2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sp{margin-left:auto;display:flex;gap:4px}',
    'button{appearance:none;border:1px solid color-mix(in srgb, var(--accent) 26%, transparent);background:transparent;',
    '  color:var(--dv-ink-dim,#9aa4b2);font:inherit;font-size:9px;letter-spacing:.12em;padding:2px 7px;border-radius:6px;cursor:pointer}',
    'button:hover{color:var(--accent);border-color:var(--accent)}',
    'button[aria-pressed="true"]{color:var(--ui-on-accent,#050810);background:var(--accent);border-color:var(--accent)}',
    '.log{flex:1 1 auto;min-height:0;overflow:auto;padding:8px 10px;font-size:11.5px;line-height:1.65;display:none}',
    ':host([mode="terminal"]) .log{display:block}',
    '.log div{white-space:pre-wrap;word-break:break-word}',
    '.log .in::before{content:"› ";color:var(--accent)}',
    '.log .out{color:var(--dv-ink-dim,#9aa4b2)}',
    '.row{display:flex;align-items:flex-end;gap:8px;padding:8px 10px}',
    'textarea{flex:1 1 auto;resize:none;background:transparent;border:0;outline:0;color:inherit;font:inherit;',
    '  font-size:12.5px;line-height:1.6;max-height:40vh;min-height:1.6em}',
    'textarea::placeholder{color:var(--dv-ink-faint,#6e7681)}',
    '.send{flex:0 0 auto}',
    '.grip{position:absolute;width:14px;height:14px;z-index:2}',
    '.grip.se{right:0;bottom:0;cursor:nwse-resize}.grip.sw{left:0;bottom:0;cursor:nesw-resize}',
    '.grip.ne{right:0;top:0;cursor:nesw-resize}.grip.nw{left:0;top:0;cursor:nwse-resize}',
    '.grip::after{content:"";position:absolute;inset:3px;border-right:1px solid var(--accent);border-bottom:1px solid var(--accent);opacity:.45}',
    '.grip.sw::after,.grip.nw::after{border-right:0;border-left:1px solid var(--accent)}',
    '.grip.ne::after,.grip.nw::after{border-bottom:0;border-top:1px solid var(--accent)}',
    '.ghost{position:fixed;pointer-events:none;border:1px dashed var(--accent);border-radius:10px;opacity:.55;z-index:1}',
    '@media (prefers-reduced-motion: reduce){.wrap{transition:none}}'
  ].join('');

  function UltimateInput() { return Reflect.construct(HTMLElement, [], UltimateInput); }
  UltimateInput.prototype = Object.create(HTMLElement.prototype);
  UltimateInput.prototype.constructor = UltimateInput;
  Object.setPrototypeOf(UltimateInput, HTMLElement);

  var P = UltimateInput.prototype;

  P.connectedCallback = function () {
    if (this._built) return;
    this._built = true;
    var self = this;
    var sr = this.attachShadow({ mode: 'open' });
    var st = document.createElement('style'); st.textContent = STYLES; sr.appendChild(st);

    var wrap = document.createElement('div'); wrap.className = 'wrap';
    wrap.innerHTML =
      '<div class="bar"><span class="dot"></span><span class="ttl"></span><span class="sp">' +
      '<button data-a="mode" title="text / terminal">TXT</button>' +
      '<button data-a="dock" title="dock to the nearest station">DOCK</button>' +
      '<button data-a="clear" title="clear">CLR</button>' +
      '</span></div>' +
      '<div class="log" role="log"></div>' +
      '<div class="row"><textarea rows="1" spellcheck="false"></textarea>' +
      '<button class="send" data-a="send">SEND</button></div>';
    sr.appendChild(wrap);
    ['nw', 'ne', 'sw', 'se'].forEach(function (c) {
      var g = document.createElement('div'); g.className = 'grip ' + c; g.dataset.c = c; sr.appendChild(g);
    });

    this._wrap = wrap;
    this._bar = sr.querySelector('.bar');
    this._ttl = sr.querySelector('.ttl');
    this._log = sr.querySelector('.log');
    this._ta = sr.querySelector('textarea');
    this._hist = []; this._histAt = -1;

    this._state = this._load();
    this._apply();

    // ── the bar: drag to move, drop to dock ────────────────────────────
    var drag = null, ghost = null;
    this._bar.addEventListener('pointerdown', function (e) {
      if (e.target.tagName === 'BUTTON') return;
      var r = self.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      self._bar.classList.add('grabbing');
      self._bar.setPointerCapture && self._bar.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    this._bar.addEventListener('pointermove', function (e) {
      if (!drag) return;
      self._state.dock = null;
      self._state.x = clamp(e.clientX - drag.dx, 0, innerWidth - 60);
      self._state.y = clamp(e.clientY - drag.dy, 0, innerHeight - 40);
      self._apply();
      var near = self._nearest(e.clientX, e.clientY);
      if (near.d < 140) {
        if (!ghost) { ghost = document.createElement('div'); ghost.className = 'ghost'; sr.appendChild(ghost); }
        ghost.style.cssText = 'position:fixed;left:' + (near.x - 40) + 'px;top:' + (near.y - 20) + 'px;width:80px;height:40px;' +
          'pointer-events:none;border:1px dashed var(--accent);border-radius:10px;opacity:.55';
        ghost.dataset.station = near.id;
      } else if (ghost) { ghost.remove(); ghost = null; }
    });
    function endDrag() {
      if (!drag) return;
      drag = null; self._bar.classList.remove('grabbing');
      if (ghost) { self.dock(ghost.dataset.station); ghost.remove(); ghost = null; }
      self._save();
    }
    this._bar.addEventListener('pointerup', endDrag);
    this._bar.addEventListener('pointercancel', endDrag);

    // ── the grips: resize from any corner ──────────────────────────────
    var size = null;
    sr.querySelectorAll('.grip').forEach(function (g) {
      g.addEventListener('pointerdown', function (e) {
        var r = self.getBoundingClientRect();
        size = { c: g.dataset.c, x: e.clientX, y: e.clientY, w: r.width, h: r.height, l: r.left, t: r.top };
        g.setPointerCapture && g.setPointerCapture(e.pointerId); e.preventDefault();
      });
      g.addEventListener('pointermove', function (e) {
        if (!size) return;
        var dx = e.clientX - size.x, dy = e.clientY - size.y;
        var east = size.c.indexOf('e') >= 0, south = size.c.indexOf('s') >= 0;
        var w = clamp(size.w + (east ? dx : -dx), MIN_W, MAX_W);
        var h = clamp(size.h + (south ? dy : -dy), MIN_H, MAX_H);
        self._state.w = w; self._state.h = h;
        if (!east) self._state.x = size.l + (size.w - w);
        if (!south) self._state.y = size.t + (size.h - h);
        self._state.dock = null;
        self._apply();
      });
      function endSize() { if (!size) return; size = null; self._save(); }
      g.addEventListener('pointerup', endSize);
      g.addEventListener('pointercancel', endSize);
    });

    // ── the buttons ────────────────────────────────────────────────────
    sr.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button'); if (!b) return;
      var a = b.dataset.a;
      if (a === 'send') self.send();
      else if (a === 'mode') self.setMode(self._state.mode === 'terminal' ? 'text' : 'terminal');
      else if (a === 'clear') { self._ta.value = ''; self._log.innerHTML = ''; self._autosize(); }
      else if (a === 'dock') {
        var r = self.getBoundingClientRect();
        var n = self._nearest(r.left + r.width / 2, r.top + r.height / 2);
        self.dock(self._state.dock ? null : n.id);
      }
    });

    // ── the field ──────────────────────────────────────────────────────
    this._ta.addEventListener('focus', function () { wrap.classList.add('lit'); });
    this._ta.addEventListener('blur', function () { wrap.classList.remove('lit'); });
    this._ta.addEventListener('input', function () { self._autosize(); });
    this._ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); self.send(); return; }
      if (e.key === 'Escape') { self.dock(null); return; }
      if (self._state.mode !== 'terminal' || !self._hist.length) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        self._histAt = self._histAt < 0 ? self._hist.length - 1 : Math.max(0, self._histAt - 1);
        self._ta.value = self._hist[self._histAt]; self._autosize();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (self._histAt < 0) return;
        self._histAt++;
        if (self._histAt >= self._hist.length) { self._histAt = -1; self._ta.value = ''; }
        else self._ta.value = self._hist[self._histAt];
        self._autosize();
      }
    });

    // ── the document contract ──────────────────────────────────────────
    this._onDoc = function (e) {
      var d = e.detail || {};
      if (d.mode === 'hide') { self.hidden = true; return; }
      if (d.mode === 'show') { self.hidden = false; return; }
      if (d.mode === 'text' || d.mode === 'terminal') { self.hidden = false; self.setMode(d.mode); }
      if (d.dock !== undefined) self.dock(d.dock);
    };
    document.addEventListener('dv:input', this._onDoc);
    this._onResize = function () { self._apply(); };
    addEventListener('resize', this._onResize);
  };

  P.disconnectedCallback = function () {
    document.removeEventListener('dv:input', this._onDoc);
    removeEventListener('resize', this._onResize);
  };

  // the nine stations — from the frame's published x·y·z when there is one, else from the viewport
  P._stationPoint = function (id) {
    var x = rootVar('--dv-x-' + id), y = rootVar('--dv-y-' + id);
    if (x && y) return { x: parseFloat(x), y: parseFloat(y) };
    var W = innerWidth, H = innerHeight, pad = 26;
    return {
      x: id.indexOf('left') >= 0 ? pad : id.indexOf('right') >= 0 ? W - pad : W / 2,
      y: id.indexOf('top') >= 0 ? pad : id.indexOf('bottom') >= 0 ? H - pad : H / 2
    };
  };
  P._nearest = function (px, py) {
    var best = null;
    for (var i = 0; i < STATIONS.length; i++) {
      var p = this._stationPoint(STATIONS[i]);
      var d = Math.hypot(p.x - px, p.y - py);
      if (!best || d < best.d) best = { id: STATIONS[i], d: d, x: p.x, y: p.y };
    }
    return best;
  };

  P.dock = function (station) {
    this._state.dock = (station && STATIONS.indexOf(station) >= 0) ? station : null;
    this._apply(); this._save();
    try { document.dispatchEvent(new CustomEvent('dv:input-dock', { detail: { station: this._state.dock } })); } catch (e) {}
    return this;
  };

  P.setMode = function (m) {
    this._state.mode = (m === 'terminal') ? 'terminal' : 'text';
    this._apply(); this._save();
    return this;
  };

  P.send = function () {
    var v = this._ta.value.trim();
    if (!v) return this;
    if (this._state.mode === 'terminal') {
      this._hist.push(v); this._histAt = -1;
      this._echo(v, 'in');
    }
    this._ta.value = ''; this._autosize();
    var d = { value: v, mode: this._state.mode };
    try { this.dispatchEvent(new CustomEvent('ui:send', { detail: d, bubbles: true, composed: true })); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('dv:input-send', { detail: d })); } catch (e) {}
    return this;
  };

  // anything answering the field writes back through this
  P.echo = function (text) { this._echo(text, 'out'); return this; };
  P._echo = function (text, cls) {
    var d = document.createElement('div'); d.className = cls; d.textContent = text;
    this._log.appendChild(d); this._log.scrollTop = this._log.scrollHeight;
  };

  P._autosize = function () {
    var t = this._ta; t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, Math.round(innerHeight * 0.4)) + 'px';
  };

  P._apply = function () {
    var s = this._state;
    this.setAttribute('mode', s.mode);
    this._ttl.textContent = (s.mode === 'terminal' ? 'terminal' : 'input') + (s.dock ? ' · ' + s.dock : '');
    this._ta.placeholder = this.getAttribute('placeholder') || (s.mode === 'terminal' ? 'enter command…' : 'type a message…');
    var mb = this.shadowRoot.querySelector('[data-a="mode"]');
    if (mb) { mb.textContent = s.mode === 'terminal' ? 'TRM' : 'TXT'; mb.setAttribute('aria-pressed', String(s.mode === 'terminal')); }
    var db = this.shadowRoot.querySelector('[data-a="dock"]');
    if (db) db.setAttribute('aria-pressed', String(!!s.dock));

    this.style.width = s.w + 'px'; this.style.height = s.h + 'px';
    if (s.dock) {
      var p = this._stationPoint(s.dock);
      var ax = s.dock.indexOf('left') >= 0 ? 0 : s.dock.indexOf('right') >= 0 ? -1 : -0.5;
      var ay = s.dock.indexOf('top') >= 0 ? 0 : s.dock.indexOf('bottom') >= 0 ? -1 : -0.5;
      this.style.left = clamp(p.x + ax * s.w, 4, Math.max(4, innerWidth - s.w - 4)) + 'px';
      this.style.top = clamp(p.y + ay * s.h, 4, Math.max(4, innerHeight - s.h - 4)) + 'px';
    } else {
      this.style.left = clamp(s.x, 0, Math.max(0, innerWidth - 60)) + 'px';
      this.style.top = clamp(s.y, 0, Math.max(0, innerHeight - 40)) + 'px';
    }
  };

  P._key = function () { return PREFIX + (this.getAttribute('storage-key') || 'default'); };
  P._load = function () {
    var d = {
      mode: this.getAttribute('mode') === 'terminal' ? 'terminal' : 'text',
      dock: STATIONS.indexOf(this.getAttribute('dock')) >= 0 ? this.getAttribute('dock') : null,
      x: +this.getAttribute('x') || Math.round(innerWidth / 2 - 240),
      y: +this.getAttribute('y') || Math.round(innerHeight - 200),
      w: clamp(+this.getAttribute('w') || 480, MIN_W, MAX_W),
      h: clamp(+this.getAttribute('h') || 140, MIN_H, MAX_H)
    };
    try {
      var raw = JSON.parse(localStorage.getItem(this._key()) || 'null');
      if (raw) for (var k in d) if (raw[k] !== undefined) d[k] = raw[k];
    } catch (e) {}
    return d;
  };
  P._save = function () { try { localStorage.setItem(this._key(), JSON.stringify(this._state)); } catch (e) {} };

  customElements.define('ultimate-input', UltimateInput);
  try { window.DVUltimateInput = { STATIONS: STATIONS, version: '1.0.0' }; } catch (e) {}
})();
