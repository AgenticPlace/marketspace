// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// Version 2 of the prefix.mindx.eth minter: the price table.
//   The rule (the operator's, 2026-12-29): up to six letters a name of n letters costs one ETH divided by n: 1, 1/2, 1/3, 1/4, 1/5, 1/6.
//   After 1/6, each letter more divides by two: 1/12, 1/24, 1/48 …
//   Where that is under one US dollar the name is free. The free length follows the price of ETH: it is worked out each time.
//   A bought name is sovereign. A free name is not sovereign; it can be made so for the contract's fee, which the visitor ticks.
// The minting itself is mindx-names-v2.js, which pays what the contract's quote() says and nothing else. This file only
// shows the rule beside what the contract holds now, and says where they differ. Reads only; no library.
export const WEI = 10n ** 18n;
export const MAX = 63;   // the longest label the contract takes
export const DOLLAR = 10n ** 26n;   // one US dollar against wei and a rate with eight decimals, as in ens/contracts/src/letter_price.sol
export const TURN = 6;   // up to here one ETH divided by the letters; after it, halved for each letter more
/** The rule's price for a label of n letters, in wei. */
export const rulePrice = (n) => (n < 1 ? 0n : n <= TURN ? WEI / BigInt(n) : (WEI / BigInt(TURN)) >> BigInt(n - TURN));
/** The rule's price as a share of one ETH, in words: whole, 1/2 … 1/6, 1/12, 1/24 … */
export const share = (n) => (n === 1 ? 'whole' : '1/' + (n <= TURN ? n : (BigInt(TURN) << BigInt(n - TURN)).toString()));
/** The first length whose rule price is under one US dollar, given the price of one ETH in dollars. It can be longer than any
 *  label (MAX), and then no name is free. null when the price of ETH is not known. */
export function freeFrom(ethUsd) { if (!(ethUsd > 0)) return null; const usd8 = BigInt(Math.round(ethUsd * 1e8)); if (usd8 <= 0n) return null; for (let n = 1; n <= 300; n++) if (rulePrice(n) * usd8 < DOLLAR) return n; return 301; }   // whole numbers, as LetterPrice.isFree works it out
/** The nearest the deployed contract can hold to the rule: nine prices (index 0 is 1 to 3 letters, index 8 is 11 or more) and a
 *  free-from length (0 = no length is free). It has one price for 1 to 3 letters (`first` chooses which of the rule's three it takes)
 *  and one price from 11 letters up, so lengths from 12 up to the free length pay the 11-letter price. */
export function forContract(ethUsd, first = 1) {
  const from = freeFrom(ethUsd), prices = [rulePrice(first)]; for (let n = 4; n <= 11; n++) prices.push(rulePrice(n));
  const held = from != null && from <= MAX ? from : 0, to = held ? held - 1 : MAX;
  return { prices, freeFrom: held, freeFromRule: from, note: (to > 11 ? 'lengths 12 to ' + to + ' would pay the 11-letter price, ' + share(11) + ' ETH: the contract has one price from 11 letters up. ' : '') + (held ? '' : 'No length is free: the rule\'s free length, ' + from + ', is longer than any label (' + MAX + ').') };
}
export const eth = (wei) => { const s = (Number(wei) / 1e18).toFixed(10).replace(/0+$/, '').replace(/\.$/, ''); return s === '' ? '0' : s; };

/** The same figure to six significant digits, for a table cell; the full figure goes in the cell's title. */
export const short = (wei) => { const x = Number(wei) / 1e18; return x === 0 ? '0' : String(Number(x.toPrecision(6))).includes('e') ? x.toFixed(12).replace(/0+$/, '') : String(Number(x.toPrecision(6))); };
/** How close the price of ETH stands to a line where the free length changes: the length that would change and which way, within 3 percent; else null. */
export function nearLine(ethUsd) { const f = freeFrom(ethUsd); if (f == null || f > MAX) return null; const d = (n) => Number(rulePrice(n)) / 1e18 * ethUsd; if (d(f) > 0.97) return { length: f, turns: 'paid', lineUsd: ethUsd / d(f) }; if (f > 1 && d(f - 1) < 1.03) return { length: f - 1, turns: 'free', lineUsd: ethUsd / d(f - 1) }; return null; }

const REG = '0x6665a32C4E10131dB66f693CDF00fa01191b6666', RPCS = ['https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com'];
const SEL = { prices: '0xbc31c1c1', freeFrom: '0x84f00d0f', sovereignFee: '0xb662f903' };
async function call(data, to = REG) {
  let err; for (const u of RPCS) { try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }) }), j = await r.json(); if (j.result && j.result.length >= 66) return to === REG ? BigInt(j.result) : j.result; err = new Error('no answer'); } catch (e) { err = e; } } throw err;
}
/** What the contract holds now: { prices[9], freeFrom, sovereignFee } in wei, or null when Ethereum did not answer. */
export async function onChain() {
  try { const [ff, fee, ...p] = await Promise.all([call(SEL.freeFrom), call(SEL.sovereignFee), ...Array.from({ length: 9 }, (_, i) => call(SEL.prices + i.toString(16).padStart(64, '0')))]); return { prices: p, freeFrom: Number(ff), sovereignFee: fee }; } catch (e) { return null; }
}
/** The contract's price for n letters, as priceOf() works it out. 0 for a free length. */
export const chainPrice = (c, n) => (c.freeFrom && n >= c.freeFrom ? 0n : c.prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3]);
/** When mindx.eth's own registration ends, read from ENS on Ethereum: a Date, or null when it was not read. */
export async function parentEnds() {
  const ENS = '0xf60aba43e1f7f3dab1186ff03b561401c9df85e2', data = '0x13c72608091c40b0b6d3693a89e2decd3d2705c2a6c4214c7059643afdce7ab6cf145d5d';   // getExpiry(labelhash('mindx'))
  for (const u of RPCS) { try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: ENS, data }, 'latest'] }) }), j = await r.json(); if (j.result && j.result.length === 66) { const t = Number(BigInt(j.result)); if (t > 1.6e9 && t < 1e11) return new Date(t * 1000); } } catch (e) {} } return null;
}
export const FEED = '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419', FEED_MAX_AGE = 86400;   // Chainlink "ETH / USD" on Ethereum, eight decimals; a day, as LetterPriceQuoter.MAX_AGE
/** Reads a feed's latestRoundData answer as the contract would: { usd, updatedAt }, or null when the price is missing, not positive, from the future, or older than a day. */
export function feedPrice(result, nowSeconds) {
  if (typeof result !== 'string' || result.length < 2 + 64 * 5) return null; const w = (i) => BigInt('0x' + result.slice(2 + 64 * i, 66 + 64 * i));
  const answer = BigInt.asIntN(256, w(1)), at = Number(w(3)); if (answer <= 0n || at > nowSeconds || nowSeconds - at > FEED_MAX_AGE) return null; return { usd: Number(answer) / 1e8, updatedAt: at };
}
/** The price of one ETH in US dollars. First the Chainlink feed on Ethereum, read on chain: the source a contract holding this rule would read.
 *  If it does not answer, PAI.oracle (1 PAI = 1 USDC, the figure the bill beside the table uses), then DeFiLlama. */
async function ethUsd() {
  try { const f = feedPrice(await call('0xfeaf968c', FEED), Date.now() / 1000); if (f) return { usd: f.usd, source: 'the Chainlink ETH / USD feed on Ethereum, updated ' + new Date(f.updatedAt * 1000).toISOString().slice(11, 16) + ' UTC', onChain: true }; } catch (e) {}
  try { const PAI = await import('../pai-oracle.js?v=e91bbdf0d0'), q = await PAI.toPAI(1, 'ETH'); if (q && q.state === 'value' && q.rate > 0) return { usd: q.rate, source: 'PAI.oracle, ' + q.source }; } catch (e) {}
  try { const r = await fetch('https://coins.llama.fi/prices/current/coingecko:ethereum'), j = await r.json(), p = j.coins['coingecko:ethereum'].price; if (p > 0) return { usd: p, source: 'DeFiLlama' }; } catch (e) {}
  return null;
}

if (typeof document !== 'undefined' && document.getElementById('v2-rows')) (async () => {
  const $ = (id) => document.getElementById(id), el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
  const rows = $('v2-rows'), say = $('v2-say'); let shown = 13, c = null, px = null, from = null, fresh = 0;
  const usd = (wei) => (px ? '$' + (Number(wei) / 1e18 * px.usd).toLocaleString('en', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : 'not read');
  /** One row: letters, the share of one ETH, the rule's price, about in dollars, what the contract holds now, and sovereignty. */
  const row = (n) => {
    const free = from != null && n >= from, rule = free ? 0n : rulePrice(n), tr = el('tr', null, free ? 'free' : ''), live = c ? chainPrice(c, n) : null; tr.dataset.n = n;
    const cell = (wei, c2) => { const e = el('td', short(wei), c2); e.title = eth(wei) + ' ETH'; return e; };
    const now = c && live !== 0n ? cell(live, live !== rule ? 'off' : '') : el('td', c ? 'free' : 'not read', c && live !== rule ? 'off' : ''); if (c && live !== rule) tr.dataset.differs = '1';
    tr.append(el('th', free && n === from ? n + ' or more' : String(n)), el('td', free ? '' : share(n)), free ? el('td', 'free') : cell(rule), el('td', free ? '$0.00' : usd(rule)), now, el('td', free ? 'not sovereign; ' + (c ? eth(c.sovereignFee) + ' ETH' : 'a fee') + ' if you tick Sovereign' : 'included'));
    tr.firstChild.scope = 'row'; return tr;
  };
  let extra = null;
  const mark = () => { const n = [...($('mx-label').value || '').trim()].length; if (extra) { extra.remove(); extra = null; }
    const at = from != null && from <= MAX && n >= from ? from : n; if (at > shown && at <= MAX) { extra = row(at); rows.insertBefore(extra, rows.lastChild); }
    for (const tr of rows.children) { const on = n > 0 && Number(tr.dataset.n) === at; tr.classList.toggle('you', on); if (on) tr.setAttribute('aria-current', 'true'); else tr.removeAttribute('aria-current'); } };
  function draw() {
    const ends = from != null && from <= MAX; shown = ends ? from : 13; rows.replaceChildren(); extra = null; for (let n = 1; n <= shown; n++) rows.appendChild(row(n));
    if (!ends) { const more = el('tr', null, 'more'), a = el('th', (shown + 1) + ' to ' + MAX); a.scope = 'row'; more.append(a, el('td', 'halved again'), el('td', 'for each letter more'), el('td', px ? 'down to ' + usd(rulePrice(MAX)) : 'not read'), el('td', !c ? 'not read' : chainPrice(c, MAX) === 0n ? 'free from ' + c.freeFrom : eth(chainPrice(c, MAX))), el('td', 'as above')); rows.appendChild(more); }
    const differs = rows.querySelectorAll('tr[data-differs]').length; say.dataset.differs = c ? String(differs) : ''; say.dataset.freefrom = from == null ? '' : String(from);
    if (!c) { say.textContent = 'Ethereum did not answer, so the contract’s own prices are not shown. MINT still asks the contract and shows its price before you sign.'; say.className = 'v2-say warn'; }
    else if (differs) { say.textContent = 'These prices are not on the contract yet. Until they are, a name costs what the contract holds now: the column beside each price, and the figure beside MINT.'; say.className = 'v2-say warn'; }
    else { say.textContent = 'These are the prices the contract holds.'; say.className = 'v2-say'; }
    const at = px ? 'ETH at $' + px.usd.toLocaleString('en', { maximumFractionDigits: 2 }) + ', from ' + px.source : '';
    const freeSay = !px ? 'The price of ETH could not be read, so where free begins is not shown.'
      : from <= MAX ? 'Now a name is free from ' + from + ' letters (' + at + '). That length moves as the price of ETH moves.'
      : 'Now no name is free: with ' + at + ', free would begin past ' + MAX + ' letters, the longest a name can be.';
    $('v2-note').textContent = 'Up to six letters a name costs one ETH divided by its letters. From seven letters on, each letter more halves the price. Where that is under one US dollar the name is free, and a free name is not sovereign. ' + freeSay + (fresh ? ' Read at ' + new Date(fresh).toISOString().slice(11, 16) + ' UTC; read again every five minutes.' : '');
    const nl = px ? nearLine(px.usd) : null; if (nl) $('v2-note').textContent += ' ETH stands close to $' + nl.lineUsd.toLocaleString('en', { maximumFractionDigits: 0 }) + ', the line where ' + nl.length + ' letters turns ' + nl.turns + ', so this can change from one reading to the next.'; $('v2-note').dataset.near = nl ? String(nl.length) : '';
    $('v2-note').dataset.source = px ? (px.onChain ? 'chain' : 'api') : ''; $('v2-note').dataset.free = from == null ? '' : from <= MAX ? 'some' : 'none'; mark();
  }
  let busy = false; async function read() { if (busy) return; busy = true; try { const [cc, pp] = await Promise.all([onChain(), ethUsd()]); if (cc) c = cc; if (pp) px = pp; from = px ? freeFrom(px.usd) : null; fresh = Date.now(); draw(); } finally { busy = false; } }
  $('mx-label').addEventListener('input', mark); await read();
  setInterval(() => { if (!document.hidden) read(); }, 300000); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - fresh > 300000) read(); });
  const ends = await parentEnds(), te = $('v2-ends'); if (te) { te.dataset.read = ends ? '1' : '0'; te.textContent = ends ? 'mindx.eth is registered until ' + ends.toISOString().slice(0, 10) + ', read from ENS on Ethereum just now.' : 'When mindx.eth’s registration ends could not be read from Ethereum just now.'; }
  const own = $('v2-own'); if (own) { let y = 0; try { y = Math.round(Number(await call('0x5ea25e28')) / 31536000); } catch (e) {}   // TERM(): seconds from mint to the name's own expiry
    own.textContent = y > 0 ? 'The contract gives each name a term of ' + y + ' years from its mint' + (y >= 100 ? ', longer than the mandate, so mindx.eth is what decides.' : '.') : 'The name’s own term could not be read from the contract just now.'; own.dataset.years = String(y); }
})();
