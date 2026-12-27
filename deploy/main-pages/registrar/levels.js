/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 BANKON. All rights preserved. */
/* levels.js: 1 · 2 · 3, a page that goes as deep as its reader asks. Each level is the browser's own <details class="lv">, so it opens by
 * keyboard and is found by the browser's search. This only remembers which ones were left open, and opens the way to a field. */
const KEY = 'apLevels';
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
export function levels(root = document) {
  const was = kept(); for (const d of root.querySelectorAll('details.lv[id]')) { if (was[d.id]) d.open = true; d.addEventListener('toggle', () => { const now = kept(); if (d.open) now[d.id] = 1; else delete now[d.id]; try { localStorage.setItem(KEY, JSON.stringify(now)); } catch (e) { /* private mode */ } }); }
}
/** open every level and fold around an element, bring it into view and put the cursor in it */
export function reveal(e) {
  if (!e) return; for (let p = e.closest('details'); p; p = p.parentElement && p.parentElement.closest('details')) p.open = true;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches; e.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); if (!e.matches('input,textarea,select,button,a')) e.tabIndex = -1; e.focus({ preventScroll: true });
}
