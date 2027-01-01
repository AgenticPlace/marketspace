// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* docs-price.js: "What it costs today" on the start chapter, as an estimate in PAI. The sum is PAImint's (../paimint.js):
 * this file only puts it in the table. The market is read once a day and kept in this browser (localStorage
 * "docsPrice"); "Read again" asks now. The same figures are offered as XML. No wallet is asked anything. */
import * as PAImint from '../paimint.js';
const h = document.getElementById('what-it-costs-today'), wrap = h && h.parentNode.querySelector('#what-it-costs-today ~ .table'), table = wrap && wrap.querySelector('table');   // the builder wraps each table so it can scroll sideways
if (table) {
  const ROWS = ['name:1', 'name:5', 'name:10', 'name:free', 'sovereign', 'records', 'ario:submit', 'inft', 'listing', 'thot', 'dnft'];   // the table's rows, in its order
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const gwei = (w) => { const g = Number(BigInt(w)) / 1e9; return (g >= 1 ? g.toFixed(1) : g.toFixed(3)) + ' gwei'; };
  const line = el('p', 'muted'), again = el('button', 'link', 'Read again'), xmlBox = el('details'), xmlPre = el('pre'); again.type = 'button';
  line.setAttribute('role', 'status'); line.setAttribute('aria-live', 'polite'); xmlBox.append(el('summary', null, 'The same as XML'), xmlPre);
  wrap.parentNode.insertBefore(line, wrap); wrap.parentNode.insertBefore(xmlBox, wrap.nextSibling);
  const head = table.querySelector('thead tr') || table.querySelector('tr'), body = [...table.querySelectorAll('tbody tr')];
  head.appendChild(el('th', null, 'Today, about')); body.forEach((tr) => tr.appendChild(el('td', 'est', '\u2026')));
  const draw = (m, note) => {
    if (ROWS.length !== body.length) { line.textContent = 'The estimate could not be laid out: the table has changed.'; return; }
    const q = PAImint.quote(ROWS, m);
    body.forEach((tr, i) => { const c = tr.lastChild, r = q.rows[i]; c.textContent = PAImint.show(r.pai); c.title = r.gasPai ? 'of which gas: ' + PAImint.show(r.gasPai) : ''; });
    line.textContent = 'Read ' + m.at.slice(0, 16).replace('T', ' ') + ' UTC' + (note || '') + '. ETH is ' + m.usd.toFixed(2) + ' dollars; gas is ' + gwei(m.gas[1]) + ' on Ethereum and ' + gwei(m.gas[8453]) + ' on Base. '; line.appendChild(again);
    xmlPre.textContent = PAImint.toXML(q);
  };
  const kept = () => { try { const m = JSON.parse(localStorage.getItem('docsPrice') || 'null'); return PAImint.whole(m) ? m : null; } catch (e) { return null; } };
  const fresh = () => { line.textContent = 'Asking Ethereum and Base\u2026';
    PAImint.read().then((m) => { try { localStorage.setItem('docsPrice', JSON.stringify(m)); } catch (e) { /* a private window */ } draw(m); }, () => {
      const k = kept(); if (k) draw(k, ', kept from then: the chains could not be asked just now'); else { line.textContent = 'The chains could not be asked just now. '; line.appendChild(again); body.forEach((tr) => { tr.lastChild.textContent = 'not read'; }); } }); };
  again.addEventListener('click', fresh);
  const k = kept(); if (k && k.at.slice(0, 10) === new Date().toISOString().slice(0, 10)) draw(k, ', kept for today'); else fresh();
}
