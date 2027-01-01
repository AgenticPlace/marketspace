// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* register/register.js: the mainnet landing. Three small things, and nothing is signed or sent by any of them:
 *   the name field   opens the minter on the prefix typed
 *   the chain doors  connect the chosen wallet, put it on that chain (wallet-home.js), then open that chain's page
 *   the prices       an estimate in PAI under each tool, from PAImint, read once a day (shared with the book) */
import * as WH from '../wallet-home.js';
import * as PAImint from '../paimint.js';

const $ = (id) => document.getElementById(id);
const form = $('rg-find'), q = $('rg-q'), fmsg = $('rg-find-msg');
form.addEventListener('submit', (e) => {
  e.preventDefault(); const l = q.value.trim().toLowerCase().replace(/\.mindx\.eth$/, '');
  if (!/^[a-z0-9-]{1,63}$/.test(l) || l.startsWith('-') || l.endsWith('-')) { fmsg.textContent = 'A prefix is lower-case letters, digits and hyphens, and does not start or end with a hyphen.'; q.focus(); return; }
  location.href = '../index.html?name=' + encodeURIComponent(l) + '#mx-form';
});

const msg = $('jd-msg');
document.querySelectorAll('.jd-door button').forEach((b) => {
  const label = b.textContent;
  b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Check your wallet\u2026'; msg.textContent = '';
    try {
      const w = await WH.pick(), p = w && w.provider; if (!p) throw new Error('No wallet was chosen.');
      const account = await WH.home(p, Number(b.dataset.chain));
      b.textContent = 'Signed in'; msg.textContent = 'Signed in as ' + account + '. Opening the page\u2026';
      setTimeout(() => { location.href = b.dataset.go; }, 1200);
    } catch (e) { b.disabled = false; b.textContent = label; msg.textContent = ((e && e.message) || String(e)).split('\n')[0] + ' You can also open the page without a wallet.'; }
  });
});

const WORDS = { 'name:10': 'A 10-letter name today: about ', inft: 'Gas today: about ', thot: 'Gas today: about ' };
function prices(m) { document.querySelectorAll('[data-step]').forEach((p) => { try { p.textContent = WORDS[p.dataset.step] + PAImint.show(PAImint.quote([p.dataset.step], m).rows[0].pai) + (p.dataset.step === 'inft' ? ', and its mint fee' : ''); } catch (e) { p.textContent = ''; } }); }
let kept = null; try { kept = JSON.parse(localStorage.getItem('docsPrice') || 'null'); } catch (e) { /* a private window */ }
if (PAImint.whole(kept) && kept.at.slice(0, 10) === new Date().toISOString().slice(0, 10)) prices(kept);
else PAImint.read().then((m) => { try { localStorage.setItem('docsPrice', JSON.stringify(m)); } catch (e) { /* a private window */ } prices(m); }, () => { if (PAImint.whole(kept)) prices(kept); });

// live from Base: how many agents have been minted (iNFT_7857.totalMinted), read from a public node, with the contract to check it on
const INFT = '0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88', base = $('rg-base');
fetch(PAImint.CHAINS[8453].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: INFT, data: '0xa2309ff8' }, 'latest'] }) })
  .then((r) => r.json()).then((j) => { const n = Number(BigInt(j.result)); const a = document.createElement('a'); a.href = 'https://basescan.org/address/' + INFT; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'the iNFT contract';
    base.textContent = 'Live on Base: ' + n + (n === 1 ? ' agent' : ' agents') + ' minted. See '; base.append(a, '.'); })
  .catch(() => { base.textContent = 'Base could not be read just now.'; });
