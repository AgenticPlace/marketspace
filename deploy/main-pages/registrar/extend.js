/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* extend.js: extend.html. Anyone pays ENS for more years of mindx.eth from their own wallet; no sign-in, nothing passes through us. */
import { extender, YEAR } from './extend-core.js?v=56dafe3f71';
const $ = (id) => document.getElementById(id), S = { years: 0, token: 'USDC', prices: {}, until: 0n, busy: false, wallets: [] };
const C = await (await fetch('extend.json', { cache: 'no-cache' })).json(), X = extender(C);
const day = (t) => new Date(Number(t) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const say = (text, bad) => { $('ex-say').textContent = text; $('ex-say').classList.toggle('bad', !!bad); };
const words = (n) => n + (n === 1 ? ' year' : ' years');
const why = (e) => { const t = String((e && (e.shortMessage || e.message)) || e); return e && e.code === 4001 || /reject|denied|cancel/i.test(t) ? 'You cancelled it. Nothing was paid.' : t.slice(0, 220); };

addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d && d.provider && d.info && !S.wallets.some((w) => w.info.uuid === d.info.uuid)) S.wallets.push(d); });
dispatchEvent(new Event('eip6963:requestProvider'));

function show() {
  const p = S.prices[S.token] && S.prices[S.token][S.years]; for (const b of document.querySelectorAll('[data-y]')) { const y = +b.dataset.y, a = S.prices[S.token] && S.prices[S.token][y]; b.setAttribute('aria-pressed', String(y === S.years)); b.querySelector('span').textContent = a ? '$' + X.money(a, S.token) : '…'; }
  for (const b of document.querySelectorAll('[data-t]')) b.setAttribute('aria-pressed', String(b.dataset.t === S.token));
  $('ex-to').textContent = S.until ? day(S.until + BigInt(S.years) * YEAR) : '…';
  $('ex-pay').disabled = S.busy || !p || !S.until; $('ex-pay').textContent = p ? 'Give mindX ' + words(S.years) + ' for ' + X.money(p, S.token) + ' ' + S.token : 'Reading the price…';
}
async function prices(t) { if (!S.prices[t]) { const all = await Promise.all(C.years.map((y) => X.price(y, t))); S.prices[t] = Object.fromEntries(C.years.map((y, i) => [y, all[i]])); } show(); }
async function read() { S.until = await X.until(); $('ex-until').textContent = day(S.until); show(); }

/** the wallet to pay from: the one signed in with, the only one here, or the one picked */
async function wallet() {
  const known = window.APLogin && window.APLogin.provider && window.APLogin.provider(); if (known) return known;
  if (S.wallets.length > 1) { const box = $('ex-wallets'); box.replaceChildren(); say('Which wallet do you want to use?'); return new Promise((done) => { for (const w of S.wallets) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tool-go second'; b.textContent = w.info.name; b.onclick = () => { box.replaceChildren(); done(w.provider); }; box.append(b); } }); }
  const w = (S.wallets[0] && S.wallets[0].provider) || window.ethereum; if (!w) throw new Error('No wallet was found in this browser. On a phone, open this page inside your wallet’s own browser. Or pay on ENS’s site, with the link below.'); return w;
}
async function send(w, from, tx, what) {
  say('Confirm in your wallet: ' + what + '.'); const hash = await w.request({ method: 'eth_sendTransaction', params: [{ from, to: tx.to, data: tx.data }] });
  say('Sent. Waiting for Ethereum…'); const r = await X.client.waitForTransactionReceipt({ hash, timeout: 600000 }); if (r.status !== 'success') throw new Error('Ethereum refused the transaction, so nothing changed: ' + hash); return hash;
}
async function pay() {
  if (S.busy) return; S.busy = true; show(); $('ex-done').hidden = true; let allowed = false; const years = S.years, t = S.token;
  try {
    const w = await wallet(); say('Connect your wallet…'); const from = (await w.request({ method: 'eth_requestAccounts' }))[0]; if (!from) throw new Error('The wallet gave no address.');
    const hex = '0x' + C.chainId.toString(16); if ((await w.request({ method: 'eth_chainId' })) !== hex) { await w.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); if ((await w.request({ method: 'eth_chainId' })) !== hex) throw new Error('Your wallet is on another chain. Switch it to Ethereum.'); }
    say('Checking your balance…'); const [amount, P, before] = await Promise.all([X.price(years, t), X.purse(from, t), X.until()]);
    if (amount !== S.prices[t][years]) { S.prices = {}; await prices(t); throw new Error('ENS’s price changed while you were looking. Check it, then press again.'); }
    if (P.has < amount) throw new Error('This wallet holds ' + X.money(P.has, t) + ' ' + t + ' on Ethereum, and ' + X.money(amount, t) + ' is needed. ENS takes USDC or DAI, not ETH.');
    if (!P.eth) throw new Error('This wallet has no ETH on Ethereum for the network fee.');
    if (P.allowed < amount) { await send(w, from, X.allow(t, amount), 'let ENS take ' + X.money(amount, t) + ' ' + t + ' (1 of 2)'); allowed = true; }
    const tx = X.renew(years, t); await X.trial(from, tx); const hash = await send(w, from, tx, 'pay ENS for ' + words(years) + (allowed ? ' (2 of 2)' : '')); allowed = false;
    await read(); say(''); $('ex-new').textContent = S.until > before ? day(S.until) : '…'; $('ex-tx').href = C.explorer + '/tx/' + hash; $('ex-done').hidden = false; $('ex-done').scrollIntoView({ block: 'center' });
  } catch (e) { say(why(e) + (allowed ? ' ENS still has your permission to take that one amount; press again to finish, and it asks only once.' : ''), true); }
  S.busy = false; show();
}
for (const y of C.years) { const b = document.createElement('button'); b.type = 'button'; b.dataset.y = y; const s = document.createElement('span'), n = document.createElement('b'); n.textContent = words(y); s.textContent = '…'; b.append(n, s); b.onclick = () => { if (!S.busy) { S.years = y; show(); } }; $('ex-years').append(b); }
for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => { if (!S.busy) { S.token = b.dataset.t; show(); prices(S.token).catch((e) => say(why(e), true)); } };
S.years = C.chosen; $('ex-pay').onclick = pay; $('ex-app').href = C.app;
$('ex-share').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); $('ex-share').textContent = 'Copied'; } catch { $('ex-share').textContent = location.origin + location.pathname; } };
show(); try { await Promise.all([read(), prices(S.token)]); if (!(await X.open())) say('ENS does not take a renewal for this name now.', true); } catch (e) { say('Ethereum could not be read just now. Reload the page in a minute.', true); }
