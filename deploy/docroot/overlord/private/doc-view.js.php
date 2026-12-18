<?php http_response_code(404); __halt_compiler(); ?>
/* doc-view.js: shows a description (markdown) or a source file, as nodes and never as HTML. Shared by inft.js and source.js.
 * find(href) answers a link to another file: { open(), href }, or nothing when that file is not listed. */
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
function inline(parent, text, find) { // `code`, **bold**, [text](href) — built as nodes, never as HTML
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)\s]+\))/g; let at = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > at) parent.append(text.slice(at, m.index));
    const t = m[0];
    if (t[0] === '`') parent.append(el('code', t.slice(1, -1)));
    else if (t.startsWith('**')) parent.append(el('b', t.slice(2, -2)));
    else if (t[0] === '*') parent.append(el('i', t.slice(1, -1)));
    else { const k = t.indexOf(']('), href = t.slice(k + 2, -1), name = t.slice(1, k);
      if (/^https:\/\//.test(href)) { const a = el('a', name.replace(/`/g, '')); a.href = href; a.target = '_blank'; a.rel = 'noopener'; parent.append(a); }
      else { const go = find(href); if (go) { const a = el('a', name.replace(/`/g, '')); a.href = go.href || '#'; a.addEventListener('click', (e) => { e.preventDefault(); go.open(); }); parent.append(a); } else parent.append(el('code', name.replace(/`/g, ''))); } }
    at = m.index + t.length;
  }
  if (at < text.length) parent.append(text.slice(at));
}
export function markdown(text, find) {
  const out = document.createDocumentFragment(), L = text.split('\n'); let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; out.append(el('pre', b.join('\n'), 'mono')); continue; }
    const h = /^(#{1,4})\s+(.*)/.exec(l);
    if (h) { const e = el('h' + Math.min(6, h[1].length + 2)); inline(e, h[2], find); out.append(e); i++; continue; }
    if (/^\|/.test(l)) { const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++]);
      const tb = el('table', undefined, 'data'), cells = (r) => r.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      rows.forEach((r, k) => { if (k === 1 && /^[\s|:-]+$/.test(r)) return; const tr = el('tr'); cells(r).forEach((c) => { const td = el(k === 0 ? 'th' : 'td'); inline(td, c, find); tr.append(td); }); tb.append(tr); });
      const w = el('div', undefined, 'table'); w.append(tb); out.append(w); continue; }
    if (/^\s*[-*]\s+/.test(l)) { const ul = el('ul'); while (i < L.length && /^\s*[-*]\s+/.test(L[i])) { let t = L[i++].replace(/^\s*[-*]\s+/, ''); while (i < L.length && /^\s{2,}\S/.test(L[i]) && !/^\s*[-*]\s+/.test(L[i])) t += ' ' + L[i++].trim(); const li = el('li'); inline(li, t, find); ul.append(li); } out.append(ul); continue; }
    if (/^ {4}\S/.test(l)) { const b = []; while (i < L.length && /^ {4}/.test(L[i])) b.push(L[i++].slice(4)); out.append(el('pre', b.join('\n'), 'mono')); continue; }
    if (!l.trim()) { i++; continue; }
    const b = [l]; i++; while (i < L.length && L[i].trim() && !/^(#|```|\||\s*[-*]\s|    \S)/.test(L[i])) b.push(L[i++]);
    const p = el('p'); inline(p, b.join(' '), find); out.append(p);
  }
  return out;
}
/** A source file with line numbers. */
export function source(text) {
  const pre = el('pre', undefined, 'mono'), L = text.replace(/\n$/, '').split('\n'), w = String(L.length).length;
  pre.style.cssText = 'max-height:75vh;overflow:auto;font-size:.8rem;line-height:1.35'; pre.tabIndex = 0;
  pre.textContent = L.map((t, k) => String(k + 1).padStart(w) + '  ' + t).join('\n'); return pre;
}
