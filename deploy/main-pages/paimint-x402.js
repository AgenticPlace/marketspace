// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint-x402.js: the x402 option of PAImint. It turns a quote into the payment requirement an x402 server answers
 * with (HTTP 402), so a sale can be asked for and paid by an agent over HTTP. It builds the requirement and nothing
 * else: it holds no key, signs nothing and settles nothing. Settling is the facilitator's, as in every x402 sale.
 *
 *   import * as PAImint from './paimint.js'; import x402 from './paimint-x402.js'
 *   const X = PAImint.use(x402)
 *   X.requirement(quote, { network: 'base', asset: '0x…the coin', payTo: '0x…who is paid', resource: 'https://…', decimals: 6 })
 *
 * The coin, who is paid and the network are always given by the caller, from the sale's own published settings: this file
 * carries no address of its own, so it cannot pay the wrong one. 1 PAI = 1 USDC, so a quote in PAI is the amount in a
 * dollar coin; the amount is rounded up to the coin's smallest unit, never down. */
export default function x402(PAImint) {
  const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');
  /** the smallest units of a coin with that many decimals, for an amount in PAI, rounded up */
  function units(pai, decimals) { if (!(pai >= 0) || !isFinite(pai)) throw new Error('not an amount'); const micro = BigInt(Math.ceil(pai * 1e6 - 1e-9)); return decimals >= 6 ? micro * 10n ** BigInt(decimals - 6) : (micro + 10n ** BigInt(6 - decimals) - 1n) / 10n ** BigInt(6 - decimals); }
  function requirement(quote, o) {
    o = o || {}; if (!isAddr(o.asset)) throw new Error('give the coin\u2019s address (asset)'); if (!isAddr(o.payTo)) throw new Error('give the address that is paid (payTo)');
    if (!o.network) throw new Error('give the network'); if (!/^https:\/\//.test(o.resource || '')) throw new Error('give the https address of what is sold (resource)');
    const decimals = o.decimals == null ? 6 : o.decimals, amount = units(quote.pai, decimals);
    return { x402Version: 1, accepts: [{ scheme: 'exact', network: o.network, maxAmountRequired: amount.toString(), resource: o.resource, description: o.description || quote.rows.map((r) => r.words).join(', '),
      mimeType: o.mimeType || 'application/json', payTo: o.payTo, maxTimeoutSeconds: o.maxTimeoutSeconds || 300, asset: o.asset, extra: Object.assign({ quotedAt: quote.at, pai: quote.pai.toFixed(6), steps: quote.rows.map((r) => r.id) }, o.extra || {}) }] };
  }
  return { name: 'x402', units, requirement };
}
