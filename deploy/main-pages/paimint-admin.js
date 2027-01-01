// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint-admin.js: the settings page of PAImint's Arweave option. It edits a copy of paimint-settings.json in the page,
 * shows what those settings deliver at today's prices, and offers the file to download. Nothing is written anywhere:
 * the operator publishes the file. No wallet is asked anything. */
import * as PAImint from './paimint.js';
import arweave from './paimint-arweave.js';
const A = PAImint.use(arweave), $ = (id) => document.getElementById(id), el = (t, x) => { const e = document.createElement(t); if (x != null) e.textContent = x; return e; };
let published = A.check({}), chains = null, ar = null;

function draw(s) {
  $('pm-min').value = s.minAr; $('pm-ppm').value = s.phiFeePpm; const box = $('pm-steps'); [...box.querySelectorAll('label')].forEach((l) => l.remove());
  for (const st of PAImint.steps()) { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = st.id; i.checked = s.package.indexOf(st.id) >= 0; l.append(i, st.words + (st.chain ? ' (' + PAImint.CHAINS[st.chain].name + ')' : '')); box.appendChild(l); }
}
function now() { return { arweave: { minAr: $('pm-min').value.trim(), package: [...$('pm-steps').querySelectorAll('input:checked')].map((i) => i.value), phiFeePpm: Number($('pm-ppm').value.trim()) } }; }
function show() {
  const msg = $('pm-msg'), t = $('pm-sum'); msg.textContent = ''; t.textContent = ''; let s;
  try { s = A.check(now()); } catch (e) { msg.textContent = e.message + '.'; $('pm-save').disabled = true; return; }
  $('pm-save').disabled = false; $('pm-ppm-note').textContent = s.phiFeePpm + ' parts per million is ' + (s.phiFeePpm / 10000) + '% of the cost of delivery.';
  if (!chains || !ar) return;
  let d; try { d = A.delivery($('pm-ar').value.trim(), chains, ar, s); } catch (e) { const r = t.insertRow(); r.insertCell().textContent = e.message + '.'; return; }
  const row = (a, b, c) => { const r = t.insertRow(); if (c) r.className = c; r.insertCell().textContent = a; r.insertCell().textContent = b; };
  row(d.ar + ' AR received, at ' + d.arUsd.toFixed(2) + ' dollars', PAImint.show(d.received));
  for (const r of d.rows) row(r.words, PAImint.show(r.pai));
  row('Cost of delivery', PAImint.show(d.cost), 'total'); row('Micro phi fee', d.fee < 0.001 && d.fee > 0 ? d.fee.toFixed(6) + ' PAI' : PAImint.show(d.fee));
  if (d.enough) { row('Left as publishing and persistence power', PAImint.show(d.power.pai), 'total'); row('which stores on Arweave, about', d.power.mebibytes >= 10 ? Math.floor(d.power.mebibytes) + ' MiB' : d.power.mebibytes.toFixed(2) + ' MiB'); }
  else row('Short by', PAImint.show(d.short), 'total pm-bad');
}
async function prices() {
  $('pm-read').textContent = 'Reading prices\u2026';
  try { [chains, ar] = await Promise.all([PAImint.read(), A.market()]); $('pm-read').textContent = 'Read ' + ar.at.slice(0, 16).replace('T', ' ') + ' UTC. The iNFT\u2019s own mint fee and Base\u2019s fee for writing to Ethereum are not in the cost. An estimate.'; }
  catch (e) { $('pm-read').textContent = 'The prices could not be read just now.'; }
  show();
}
$('pm-form').addEventListener('input', show); $('pm-ar').addEventListener('input', show); $('pm-again').addEventListener('click', prices);
$('pm-reset').addEventListener('click', () => { draw(published); show(); });
$('pm-save').addEventListener('click', () => {
  let s; try { s = A.check(now()); } catch (e) { return; }
  const file = { what: 'PAImint\u2019s settings for a delivery paid in AR. Edited on paimint-admin.html and published by the operator. Read by paimint-arweave.js.', arweave: { ...s, note: 'phiFeePpm is the micro phi fee in parts per million of the cost of delivery.' } };
  const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' })); a.download = 'paimint-settings.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
draw(published); show(); prices();
A.settings().then((s) => { published = s; draw(s); show(); }, () => { $('pm-msg').textContent = 'The published settings could not be read; the defaults are shown.'; });
