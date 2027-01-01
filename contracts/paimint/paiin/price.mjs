// SPDX-License-Identifier: Apache-2.0
// price.mjs: what one AR is worth in PAI (1 PAI = 1 USDC), as the median of several markets. No key, no dependency.
// Three must answer and agree within 2% of the median, or there is no price and nothing is credited.
export const MARKETS = {
  kraken: ['https://api.kraken.com/0/public/Ticker?pair=ARUSD', (j) => Object.values(j.result)[0].c[0]],
  okx: ['https://www.okx.com/api/v5/market/ticker?instId=AR-USDT', (j) => j.data[0].last],
  binance: ['https://api.binance.com/api/v3/ticker/price?symbol=ARUSDT', (j) => j.price],
  gate: ['https://api.gateio.ws/api/v4/spot/tickers?currency_pair=AR_USDT', (j) => j[0].last],
  kucoin: ['https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=AR-USDT', (j) => j.data.price] };
export function median(got) {
  const s = got.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b); if (s.length < 3) throw new Error(`only ${s.length} markets answered`);
  const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2, near = s.filter((n) => Math.abs(n - m) <= m * 0.02);
  if (near.length < 3) throw new Error('the markets do not agree'); return m;
}
/** PAI's smallest unit for one AR, rounded down */
export async function price(decimals = 6, markets = MARKETS) {
  const r = await Promise.allSettled(Object.values(markets).map(async ([u, f]) => Number(f(await (await fetch(u, { signal: AbortSignal.timeout(10000) })).json()))));
  return BigInt(Math.floor(median(r.filter((x) => x.status === 'fulfilled').map((x) => x.value)) * 1e6)) * 10n ** BigInt(decimals) / 1000000n;
}
