// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint-arweave.js: the Arweave option of PAImint. A client pays in AR, from 1 AR. That buys a delivery: an agent and
 * its environment (the steps of the package), and what is left is loaded onto the agent as publishing and persistence
 * power, which is storage on Arweave. The price of the delivery is its cost, plus a micro phi fee set by the admin.
 *
 *   import * as PAImint from './paimint.js'; import arweave from './paimint-arweave.js'
 *   const A = PAImint.use(arweave)
 *   const settings = await A.settings()                 paimint-settings.json, checked
 *   const ar = await A.market()                         AR in dollars, and what a mebibyte on Arweave costs in AR
 *   A.delivery('1', await PAImint.read(), ar, settings) { received, cost, fee, power: { pai, ar, mebibytes }, enough, rows }
 *
 * The sum, in PAI (1 PAI = 1 USDC):
 *   received  = AR paid x AR in dollars
 *   cost      = PAImint's quote for the package's steps (prices, fees and gas, read from the chains)
 *   fee       = cost x phiFeePpm / 1,000,000            the micro phi fee
 *   power     = received - cost - fee                   spent on Arweave storage for the agent, at Arweave's own price
 *
 * How the money is meant to move (designed, not built): the AR is received and turned into PAI by the PAI off-ramp,
 * that PAI is put in the client's balance in the PaiMint contract (depositFor), and each part of the delivery is then
 * paid from it by voucher. This file does none of that. It reads two prices and adds up: no key, no signature, no payment.
 * Sources: AR in dollars from DeFiLlama's open price API; the storage price from an Arweave gateway (/price). */
export const SOURCES = { ar: 'https://coins.llama.fi/prices/current/coingecko:arweave', store: 'https://arweave.net/price/1048576' };
export const DEFAULTS = { minAr: '1', package: ['name:free', 'inft', 'listing', 'thot', 'dnft'], phiFeePpm: 1618 };
export default function arweave(PAImint) {
  /** settings as given, checked: a bad value is refused, never silently replaced */
  function check(s) {
    const a = Object.assign({}, DEFAULTS, (s && s.arweave) || s || {}), known = PAImint.steps().map((x) => x.id);
    if (!(Number(a.minAr) > 0) || !isFinite(Number(a.minAr))) throw new Error('minAr must be a number above 0');
    if (!Array.isArray(a.package) || !a.package.length) throw new Error('the package needs at least one step');
    for (const id of a.package) if (known.indexOf(id) < 0) throw new Error('no step called ' + id);
    if (!Number.isInteger(a.phiFeePpm) || a.phiFeePpm < 0 || a.phiFeePpm > 1000000) throw new Error('phiFeePpm is a whole number from 0 to 1,000,000');
    return { minAr: String(a.minAr), package: a.package.slice(), phiFeePpm: a.phiFeePpm };
  }
  async function settings(url, get) { const r = await (get || fetch)(url || new URL('./paimint-settings.json', import.meta.url), { cache: 'no-cache' }); if (!r.ok) throw new Error('the settings could not be read'); return check(await r.json()); }
  /** { at, usd: AR in dollars, arPerMiB: AR for one mebibyte stored on Arweave } */
  async function market(opts = {}) {
    const get = opts.fetch || fetch, [p, w] = await Promise.all([get(SOURCES.ar).then((r) => r.json()), get(SOURCES.store).then((r) => r.text())]);
    const usd = Number(p && p.coins && p.coins['coingecko:arweave'] && p.coins['coingecko:arweave'].price), arPerMiB = Number(w) / 1e12;
    if (!(usd > 0) || !(arPerMiB > 0)) throw new Error('the price of AR could not be read');
    return { at: new Date().toISOString(), usd, arPerMiB };
  }
  /** what `ar` AR delivers at those prices and settings */
  function delivery(ar, chainMarket, arMarket, s) {
    s = check(s); const paid = Number(ar); if (!(paid > 0) || !isFinite(paid)) throw new Error('not an amount of AR');
    if (paid < Number(s.minAr)) throw new Error('a delivery starts from ' + s.minAr + ' AR');
    const q = PAImint.quote(s.package, chainMarket), received = paid * arMarket.usd, cost = q.pai, fee = cost * s.phiFeePpm / 1e6, left = received - cost - fee, enough = left >= 0;
    const powerPai = enough ? left : 0, powerAr = powerPai / arMarket.usd;
    return { ar: paid, arUsd: arMarket.usd, received, cost, fee, phiFeePpm: s.phiFeePpm, enough, short: enough ? 0 : -left, rows: q.rows, at: { chains: chainMarket.at, ar: arMarket.at },
      power: { pai: powerPai, ar: powerAr, mebibytes: powerAr / arMarket.arPerMiB } };
  }
  return { name: 'arweave', check, settings, market, delivery, SOURCES, DEFAULTS };
}
