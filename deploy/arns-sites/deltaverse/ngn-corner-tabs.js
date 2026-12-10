/*!
 * DeltaVerse nGn — corner tabs (DVCornerTabs: four corners, each a tab that opens a panel).
 *
 * The sides of the frame carry menus that open on approach (DVEmergentMenu). The corners are the other
 * kind of furniture: a corner is a door you open on purpose. Each corner is a small square tab that
 * carries one letter. Click, tap, Enter or Space opens its panel, which grows out of that corner. Only
 * one corner is open at a time. Escape, a click outside, or the same tab closes it, and focus returns
 * to the tab that opened it.
 *
 * Light  : the open tab fills with the accent; its panel grows from the corner it belongs to.
 * Action : click / tap / Enter / Space → open · Escape / outside / same tab → close.
 *
 * Prototype lane (.js, zero-dep, UMD, dom). Honors prefers-reduced-motion (no grow). At ≤560px the
 * panel opens as a sheet along the bottom of the screen instead of out of the corner.
 *
 *   var tabs = DVCornerTabs.mount({
 *     tabs: [{ corner:'top-left', letter:'A', label:'the word', render: function (body, ctx) {…} }, …],
 *     onChange: function (corner|null, tab) {}
 *   });
 *   tabs.open('top-left'); tabs.close(); tabs.destroy();
 *
 * render(body, ctx) is called on EVERY open with an emptied body, so a panel always shows the present
 * state (ctx = { close, refresh }). Colours come from --cy / --vi (comma-separated rgb) at paint time.
 */
(function (global) {
  'use strict';
  var doc = global.document;
  var CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  var CSS_ID = 'dv-corner-tabs-css';

  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  function ensureCss() {
    if (doc.getElementById(CSS_ID)) return;
    var st = el('style'); st.id = CSS_ID;
    st.textContent = [
      '.dv-ct-tab{position:fixed;z-index:10;width:34px;height:34px;display:grid;place-items:center;padding:0;margin:0;',
      'background:rgba(0,0,0,.35);border:1px solid rgba(var(--cy,34,211,238),.42);color:rgba(var(--cy,34,211,238),.9);',
      'font:600 15px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;cursor:pointer;',
      'transition:background .25s ease,color .25s ease,border-color .25s ease}',
      '.dv-ct-tab:hover{border-color:rgba(var(--cy,34,211,238),.85);color:#fff}',
      '.dv-ct-tab:focus-visible{outline:2px solid rgba(var(--cy,34,211,238),.95);outline-offset:3px}',
      '.dv-ct-tab[aria-expanded="true"]{background:rgba(var(--cy,34,211,238),.88);color:#000;border-color:transparent}',
      '.dv-ct-tab .dv-ct-name{position:absolute;white-space:nowrap;font:400 12.5px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;',
      'color:rgba(255,255,255,.62);opacity:0;transition:opacity .25s ease;pointer-events:none}',
      '.dv-ct-tab:hover .dv-ct-name,.dv-ct-tab:focus-visible .dv-ct-name{opacity:1}',
      '.dv-ct-tab[aria-expanded="true"] .dv-ct-name{opacity:0}',
      '.dv-ct-tab.tl .dv-ct-name,.dv-ct-tab.bl .dv-ct-name{left:44px}',
      '.dv-ct-tab.tr .dv-ct-name,.dv-ct-tab.br .dv-ct-name{right:44px}',
      '.dv-ct-tab.tl{top:13px;left:13px}.dv-ct-tab.tr{top:13px;right:13px}.dv-ct-tab.br{bottom:13px;right:13px}.dv-ct-tab.bl{bottom:13px;left:13px}',
      '.dv-ct-panel{position:fixed;z-index:9;width:min(360px,calc(100vw - 32px));max-height:min(72vh,560px);overflow:auto;',
      'box-sizing:border-box;padding:18px 20px 20px;background:rgba(3,5,12,.9);border:1px solid rgba(var(--cy,34,211,238),.32);',
      'color:rgba(255,255,255,.82);font:400 14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;',
      '-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);',
      'transform:scale(.92);opacity:0;visibility:hidden;transition:transform .32s cubic-bezier(.2,.7,.2,1),opacity .24s ease,visibility 0s .32s}',
      '.dv-ct-panel.open{transform:none;opacity:1;visibility:visible;transition:transform .32s cubic-bezier(.2,.7,.2,1),opacity .24s ease}',
      '.dv-ct-panel.tl{top:56px;left:13px;transform-origin:0 0}.dv-ct-panel.tr{top:56px;right:13px;transform-origin:100% 0}',
      '.dv-ct-panel.br{bottom:56px;right:13px;transform-origin:100% 100%}.dv-ct-panel.bl{bottom:56px;left:13px;transform-origin:0 100%}',
      '.dv-ct-panel:focus{outline:none}',
      '.dv-ct-panel h2{margin:0 0 10px;font-size:15px;font-weight:600;color:#fff;letter-spacing:.01em}',
      '.dv-ct-panel h2 b{display:inline-block;min-width:1.3em;color:rgba(var(--cy,34,211,238),.95)}',
      '.dv-ct-panel a{color:#fff;text-decoration:underline;text-decoration-color:rgba(var(--cy,34,211,238),.55);text-underline-offset:3px}',
      '.dv-ct-panel a:hover{text-decoration-color:#fff}',
      '.dv-ct-panel a:focus-visible,.dv-ct-panel button:focus-visible{outline:2px solid rgba(var(--cy,34,211,238),.95);outline-offset:2px}',
      '@media (max-width:560px){.dv-ct-tab.tl,.dv-ct-tab.tr{top:8px}.dv-ct-tab.br,.dv-ct-tab.bl{bottom:8px}.dv-ct-tab.tl,.dv-ct-tab.bl{left:8px}.dv-ct-tab.tr,.dv-ct-tab.br{right:8px}',
      '.dv-ct-panel.tl,.dv-ct-panel.tr,.dv-ct-panel.br,.dv-ct-panel.bl{top:auto;left:16px;right:16px;bottom:52px;width:auto;max-height:64vh;transform-origin:50% 100%}}',
      '@media (prefers-reduced-motion:reduce){.dv-ct-panel,.dv-ct-panel.open,.dv-ct-tab,.dv-ct-tab .dv-ct-name{transition:none}.dv-ct-panel{transform:none}}'
    ].join('');
    doc.head.appendChild(st);
  }

  var SHORT = { 'top-left': 'tl', 'top-right': 'tr', 'bottom-right': 'br', 'bottom-left': 'bl' };
  var seq = 0;

  function mount(opts) {
    opts = opts || {};
    ensureCss();
    var parent = opts.host || doc.body;
    var made = [], openCorner = null, opener = null;

    function find(corner) { for (var i = 0; i < made.length; i++) if (made[i].spec.corner === corner) return made[i]; return null; }

    function paint(m) {
      m.body.innerHTML = '';
      if (m.spec.render) {
        try { m.spec.render(m.body, { close: close, refresh: function () { paint(m); } }); } catch (e) { m.body.textContent = String(e && e.message || e); }
      }
    }

    function open(corner) {
      var m = find(corner); if (!m) return;
      if (openCorner === corner) return;
      if (openCorner) close(true);
      openCorner = corner; opener = m.tab;
      paint(m);
      m.tab.setAttribute('aria-expanded', 'true');
      m.panel.classList.add('open');
      m.panel.removeAttribute('inert');
      try { m.panel.focus({ preventScroll: true }); } catch (e) { m.panel.focus(); }
      if (opts.onChange) { try { opts.onChange(corner, m.spec); } catch (e) {} }
    }

    // restore: hand focus back to the tab (Escape, or the tab itself); an outside click leaves focus where it went
    function close(silent, restore) {
      var m = openCorner && find(openCorner); if (!m) return;
      m.tab.setAttribute('aria-expanded', 'false');
      m.panel.classList.remove('open');
      m.panel.setAttribute('inert', '');
      var back = opener; openCorner = null; opener = null;
      if (!silent) {
        if (restore && back) { try { back.focus({ preventScroll: true }); } catch (e) {} }
        if (opts.onChange) { try { opts.onChange(null, null); } catch (e) {} }
      }
    }

    (opts.tabs || []).forEach(function (spec) {
      if (CORNERS.indexOf(spec.corner) < 0) return;
      var s = SHORT[spec.corner], pid = 'dv-ct-' + (++seq) + '-' + s;
      var tab = el('button', 'dv-ct-tab ' + s);
      tab.type = 'button';
      tab.setAttribute('aria-expanded', 'false');
      tab.setAttribute('aria-controls', pid);
      tab.setAttribute('aria-label', spec.letter + ', ' + (spec.label || ''));
      tab.appendChild(doc.createTextNode(spec.letter || '?'));
      tab.appendChild(el('span', 'dv-ct-name', spec.label || ''));
      var panel = el('section', 'dv-ct-panel ' + s);
      panel.id = pid; panel.tabIndex = -1;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', spec.letter + ', ' + (spec.label || ''));
      panel.setAttribute('inert', '');
      var body = el('div', 'dv-ct-body'); panel.appendChild(body);
      parent.appendChild(panel); parent.appendChild(tab);
      tab.addEventListener('click', function () { if (openCorner === spec.corner) close(false, true); else open(spec.corner); });
      made.push({ spec: spec, tab: tab, panel: panel, body: body });
    });

    function onKey(e) { if ((e.key === 'Escape' || e.key === 'Esc') && openCorner) { e.stopPropagation(); close(false, true); } }
    function onDown(e) {
      if (!openCorner) return;
      var m = find(openCorner);
      if (m && !m.panel.contains(e.target) && !m.tab.contains(e.target)) close();
    }
    doc.addEventListener('keydown', onKey);
    doc.addEventListener('pointerdown', onDown, true);

    return {
      open: open,
      close: function () { close(false, true); },
      current: function () { return openCorner; },
      refresh: function () { var m = openCorner && find(openCorner); if (m) paint(m); },
      tabs: function () { return made.map(function (m) { return m.tab; }); },
      destroy: function () {
        doc.removeEventListener('keydown', onKey);
        doc.removeEventListener('pointerdown', onDown, true);
        made.forEach(function (m) { [m.tab, m.panel].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); });
        made = [];
      }
    };
  }

  var DV = { mount: mount, CORNERS: CORNERS, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = DV;
  global.DVCornerTabs = DV;
})(typeof window !== 'undefined' ? window : this);
