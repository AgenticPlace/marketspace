<?php http_response_code(404); __halt_compiler(); ?>
/* PAI.oracle: what anything costs in PAI.
 *
 * PAI is the unit of account of AgenticPlace: 1 PAI = 1 USDC, by definition, on every chain. So a price in PAI is a
 * price in USDC, and this module turns any amount the pages meet (SOL, ARIO, AR, Turbo credits, ETH, HBAR, USDC)
 * into PAI for the page's own arithmetic: the cost line, the history, the totals.
 *
 * How a price is read:
 *   price in PAI = (asset in USD) / (USDC in USD), both from the same source at the same moment,
 *   so a wobble of USDC against the dollar never leaks into PAI. USDC and PAI are 1 exactly, never read.
 *   Sources, in order: DeFiLlama coins (keyless, CORS *), then CoinGecko simple price (keyless). Cached 60 s.
 *
 * Every answer says where it came from and when, and is one of two states:
 *   { state: 'value', pai, rate, source, at }   a number to use
 *   { state: 'unreachable', source }            no source answered: show the native amount alone, never a guess
 *
 * The figure is indicative: it is for display and records, not for settling a payment. A payment is always signed
 * in its own asset, for the amount the wallet shows.
 *
 * Zero dependencies. Works in the browser and in Node 18+ (global fetch).
 *
 *   import * as PAI from 'pai-oracle.js' (beside the page);
 *   const q = await PAI.toPAI(0.00203928, 'SOL');      // { state:'value', pai: 0.1241…, rate: 60.87…, … }
 *   PAI.format(q)                                      // "0.124 PAI"
 */

export const PAI_PER_USDC = 1;

/* Turbo credits are winc-backed: 1 credit = 1e12 winc = 1 AR's worth of storage, so a credit is priced as AR. */
export const ASSETS = {
  SOL: { llama: 'coingecko:solana', gecko: 'solana', decimals: 9 },
  ARIO: { llama: 'coingecko:ar-io-network', gecko: 'ar-io-network', decimals: 6 },
  AR: { llama: 'coingecko:arweave', gecko: 'arweave', decimals: 12 },
  CREDIT: { llama: 'coingecko:arweave', gecko: 'arweave', decimals: 12, note: 'Turbo credits, priced as AR' },
  ETH: { llama: 'coingecko:ethereum', gecko: 'ethereum', decimals: 18 },
  HBAR: { llama: 'coingecko:hedera-hashgraph', gecko: 'hedera-hashgraph', decimals: 8 },
  USDC: { fixed: 1, decimals: 6 },
  PAI: { fixed: 1, decimals: 18 },
};
const USDC_ID = { llama: 'coingecko:usd-coin', gecko: 'usd-coin' };
const TTL = 60000;
let cache = null;   // { at, source, usd: { SYMBOL: price } }

function timeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }

async function fromLlama(syms) {
  const ids = [...new Set(syms.map((s) => ASSETS[s].llama).concat(USDC_ID.llama))];
  const r = await fetch('https://coins.llama.fi/prices/current/' + ids.join(','), { signal: timeout(10000) });
  if (!r.ok) throw new Error('DeFiLlama answered ' + r.status);
  const c = (await r.json()).coins || {}, usd = {};
  syms.forEach((s) => { const p = c[ASSETS[s].llama]; if (p && p.price > 0) usd[s] = p.price; });
  const u = c[USDC_ID.llama]; if (!u || !(u.price > 0)) throw new Error('DeFiLlama gave no USDC price');
  return { usd, usdc: u.price, source: 'DeFiLlama' };
}
async function fromGecko(syms) {
  const ids = [...new Set(syms.map((s) => ASSETS[s].gecko).concat(USDC_ID.gecko))];
  const r = await fetch('https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=' + ids.join(','), { signal: timeout(10000) });
  if (!r.ok) throw new Error('CoinGecko answered ' + r.status);
  const c = await r.json(), usd = {};
  syms.forEach((s) => { const p = c[ASSETS[s].gecko]; if (p && p.usd > 0) usd[s] = p.usd; });
  const u = c[USDC_ID.gecko]; if (!u || !(u.usd > 0)) throw new Error('CoinGecko gave no USDC price');
  return { usd, usdc: u.usd, source: 'CoinGecko' };
}

/** Prices in PAI for every listed asset that is read from a source. Cached for a minute. */
export async function rates(force) {
  if (!force && cache && Date.now() - cache.at < TTL) return cache;
  const syms = Object.keys(ASSETS).filter((s) => !ASSETS[s].fixed);
  for (const src of [fromLlama, fromGecko]) {
    try {
      const got = await src(syms), pai = {};
      Object.keys(got.usd).forEach((s) => { pai[s] = got.usd[s] / got.usdc * PAI_PER_USDC; });
      cache = { at: Date.now(), source: got.source, pai };
      return cache;
    } catch (e) { /* the next source */ }
  }
  return cache && Date.now() - cache.at < 10 * TTL ? cache : null;   // a reading under ten minutes old beats none
}

/** One asset's price in PAI. */
export async function rate(symbol) {
  const s = String(symbol).toUpperCase(), a = ASSETS[s];
  if (!a) return { state: 'unreachable', source: 'no such asset: ' + symbol };
  if (a.fixed) return { state: 'value', rate: a.fixed, source: s === 'PAI' ? 'PAI is the unit' : '1 PAI = 1 USDC', at: Date.now() };
  const r = await rates();
  if (!r || !(r.pai[s] > 0)) return { state: 'unreachable', source: 'DeFiLlama, CoinGecko' };
  return { state: 'value', rate: r.pai[s], source: r.source, at: r.at };
}

/** An amount of an asset, in PAI. `amount` is in whole units (1.5 SOL, not lamports). */
export async function toPAI(amount, symbol) {
  const q = await rate(symbol), n = Number(amount);
  if (q.state !== 'value' || !isFinite(n)) return Object.assign({}, q, { state: 'unreachable', amount: n, symbol });
  return Object.assign({}, q, { amount: n, symbol: String(symbol).toUpperCase(), pai: n * q.rate });
}

/** An amount of PAI, in an asset. */
export async function fromPAI(pai, symbol) {
  const q = await rate(symbol), n = Number(pai);
  if (q.state !== 'value' || !isFinite(n)) return Object.assign({}, q, { state: 'unreachable', pai: n, symbol });
  return Object.assign({}, q, { pai: n, symbol: String(symbol).toUpperCase(), amount: n / q.rate });
}

/** Base units (lamports, mARIO, winc, wei, tinybar, micro-USDC) to whole units, for an asset in ASSETS. */
export function whole(baseUnits, symbol) {
  const a = ASSETS[String(symbol).toUpperCase()]; if (!a) return NaN;
  return Number(baseUnits) / 10 ** a.decimals;
}

/** "0.124 PAI": enough digits to be honest about small amounts, never a long tail. */
export function format(q) {
  const v = typeof q === 'number' ? q : q && q.state === 'value' ? q.pai : null;
  if (v == null || !isFinite(v)) return '';
  const d = v === 0 ? 2 : v >= 100 ? 2 : v >= 1 ? 3 : Math.min(8, 2 - Math.floor(Math.log10(v)) + 1);
  return v.toFixed(d).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '') + ' PAI';
}

/** A sum of answers: total PAI, and how many could not be priced. */
export function sum(answers) {
  let pai = 0, missing = 0;
  answers.forEach((q) => { if (q && q.state === 'value' && isFinite(q.pai)) pai += q.pai; else missing++; });
  return { pai, missing };
}
