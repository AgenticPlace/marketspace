// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paiin.js: pay in AR, credited in PAI (1 PAI = 1 USDC). The page builds one AR payment with three tags (App-Name,
 * PAIin-To: the chain and contract, PAIin-Payer: the account to credit); the visitor's Arweave wallet signs it. What the
 * wallet returns is compared with what was asked before it is sent. While paiin.json says open: false, nothing can be paid. */
import * as PAImint from './paimint.js'; import arweave from './paimint-arweave.js';
const A = PAImint.use(arweave), $ = (i) => document.getElementById(i), G = 'https://arweave.net'; let C = null, ar = null, busy = false;
export const problem = (c) => (!c || c.open !== true ? 'PAIin is not open yet. The contract is a draft and is not deployed, so no AR is taken.' : !/^0x[0-9a-fA-F]{40}$/.test(c.contract || '') || !/^[\w-]{43}$/.test(c.arAddress || '') || !PAImint.CHAINS[c.chain] || !Number.isInteger(c.decimals) ? 'PAIin\u2019s settings are not complete, so no AR is taken.' : '');
/** an amount in the coin's smallest unit, in PAI, cut (not rounded up) to six places */
export function inPai(n, decimals) { const one = 10n ** BigInt(decimals), f = (n % one).toString().padStart(decimals, '0').slice(0, 6).replace(/0+$/, ''); return (n / one).toString() + (f ? '.' + f : ''); }
const say = (t) => { $('pi-msg').textContent = t || ''; }, amount = () => { const v = $('pi-ar').value.trim(); return /^\d+(\.\d{1,12})?$/.test(v) ? v : null; }, account = () => { const v = $('pi-to').value.trim(); return /^0x[0-9a-fA-F]{40}$/.test(v) && !/^0x0{40}$/.test(v) ? v.toLowerCase() : null; };
function draw() {
  const v = amount(), why = problem(C), n = Number(v); let t = '';
  if (!v) t = 'Type an amount of AR.'; else if (C && (n < Number(C.minAr) || n > Number(C.maxAr))) t = 'From ' + C.minAr + ' to ' + C.maxAr + ' AR in one payment.'; else if (ar) t = 'About ' + PAImint.show(n * ar.usd) + ' at today\u2019s price of ' + ar.usd.toFixed(2) + ' dollars for 1 AR.';
  $('pi-est').textContent = t; $('pi-pay').disabled = busy || !!why || !v || !account() || n < Number(C.minAr) || n > Number(C.maxAr);
}
export async function pay() {
  if (problem(C)) throw new Error(problem(C)); const to = account(), v = amount(); if (!to || !v) throw new Error('Type the account and the amount.');
  const w = window.arweaveWallet; if (!w) throw new Error('No Arweave wallet was found in this browser. Wander is one.');
  await w.connect(['ACCESS_ADDRESS', 'SIGN_TRANSACTION'], { name: 'AgenticPlace PAIin' }); const X = window.Arweave.init({ host: 'arweave.net', port: 443, protocol: 'https' });
  const tx = await X.createTransaction({ target: C.arAddress, quantity: X.ar.arToWinston(v), data: '' }, 'use_wallet'), tags = [['App-Name', 'PAIin'], ['PAIin-To', `eip155:${C.chain}:${C.contract.toLowerCase()}`], ['PAIin-Payer', to]], want = [tx.target, tx.quantity];
  tags.forEach(([a, b]) => tx.addTag(a, b)); const s = (await w.sign(tx)) || tx, got = s.tags.map((g) => [g.name, g.value].map((z) => { try { return window.Arweave.utils.b64UrlToString(z); } catch (e) { return ''; } }));
  if (s.target !== want[0] || s.quantity !== want[1] || !tags.every(([a, b]) => got.filter((g) => g[0] === a).length === 1 && got.some((g) => g[0] === a && g[1] === b))) throw new Error('The wallet returned a different payment from the one shown. It was not sent.');
  $('pi-id').value = s.id; let r = null; try { r = await X.transactions.post(s); } catch (e) { /* the answer was lost: it may have been sent */ }
  if (!r || (r.status !== 200 && r.status !== 208)) throw new Error('Arweave did not confirm taking the payment. It may still have gone through: press Look on its id before you pay again.'); return s.id;
}
async function look(id) {
  const out = $('pi-found'); if (!/^[\w-]{43}$/.test(id)) { out.textContent = 'An Arweave transaction id has 43 characters.'; return; } out.textContent = 'Looking\u2026';
  try {
    if (!problem(C)) { const hex = [...atob(id.replace(/-/g, '+').replace(/_/g, '/') + '=')].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''), r = await (await fetch(PAImint.CHAINS[C.chain].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: C.contract, data: '0xd6621244' + hex }, 'latest'] }) })).json(); const n = BigInt(r.result); if (n > 0n) { out.textContent = 'Credited: ' + inPai(n, C.decimals) + ' PAI.'; return; } }
    const r = await fetch(G + '/tx/' + id + '/status'), t = await r.text(); let s = null; try { s = JSON.parse(t); } catch (e) { /* "Pending" or "Not Found" */ }
    out.textContent = s && s.number_of_confirmations ? 'On Arweave, ' + s.number_of_confirmations + ' confirmations' + (C && s.number_of_confirmations < C.minConfirmations ? ' of the ' + C.minConfirmations + ' needed.' : '. Not credited by PAIin.') : r.status === 404 ? 'Arweave does not know this id.' : 'Sent, and not in a block yet.';
  } catch (e) { out.textContent = 'It could not be read just now.'; }
}
$('pi-form').addEventListener('input', () => { say(''); draw(); }); $('pi-look').addEventListener('click', () => look($('pi-id').value.trim()));
$('pi-pay').addEventListener('click', async () => { busy = true; draw(); say(''); try { const id = await pay(); $('pi-id').value = id; $('pi-state').textContent = 'Sent. Keep this id: ' + id; await look(id); } catch (e) { say(String((e && e.message) || e).split('\n')[0]); } busy = false; draw(); });
fetch('paiin.json', { cache: 'no-cache' }).then((r) => r.json()).then((c) => { C = c; $('pi-state').textContent = problem(c) || 'PAIin is open, crediting on ' + PAImint.CHAINS[c.chain].name + '.'; draw(); }, () => { $('pi-state').textContent = 'The settings could not be read, so no AR is taken.'; draw(); });
A.market().then((m) => { ar = m; draw(); }, draw);
