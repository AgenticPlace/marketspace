// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// What mindx.eth would sign to put version 2's prices on the names contract. Prints it; signs and sends nothing.
//   node deploy/minter_v2_prices.mjs [--first 1|2|3] [--eth-usd <price>] [--json]
// --first chooses which of the rule's prices the contract's single "1 to 3 letters" price takes (default 1: one whole ETH).
import * as V from './main-pages/minter-v2.js';
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const REG = '0x6665a32C4E10131dB66f693CDF00fa01191b6666', HOLDER = '0x66604f48ef245f60C5E0cF8f94446cd6832f0666', word = (n) => BigInt(n).toString(16).padStart(64, '0');
let usd = Number(arg('--eth-usd')), source = 'given on the command line';
if (!(usd > 0)) { try { usd = (await (await fetch('https://coins.llama.fi/prices/current/coingecko:ethereum')).json()).coins['coingecko:ethereum'].price; source = 'DeFiLlama, read now'; } catch (e) { usd = NaN; } }
if (!(usd > 0)) { console.error('The price of ETH could not be read. Give it: --eth-usd <price>'); process.exit(1); }
if (arg('--first') != null && !['1', '2', '3'].includes(arg('--first'))) { console.error('--first takes 1, 2 or 3'); process.exit(1); }
const first = Number(arg('--first') || 1), p = V.forContract(usd, first), now = await V.onChain();
const out = { what: 'Unsigned. The two calls that put version 2\'s prices on the mindx.eth names contract. Only the contract\'s controller can send them.', readAt: new Date().toISOString(), contract: REG, chainId: 1, signer: HOLDER + ' (mindx.eth, OVERSEER)',
  ethUsd: usd, ethUsdSource: source, rule: 'up to six letters, one ETH divided by the letters; from seven on, halved for each letter more; free where that is under one US dollar; the free length follows the price of ETH; a free name is not sovereign', oneToThreeLettersTakeThePriceOf: first + (first === 1 ? ' letter' : ' letters'),
  pricesEth: p.prices.map(V.eth), freeFrom: p.freeFrom, freeFromByTheRule: p.freeFromRule, note: p.note || null,
  contractNow: now ? { pricesEth: now.prices.map(V.eth), freeFrom: now.freeFrom, sovereignFeeEth: V.eth(now.sovereignFee) } : null, contractNowWhyNull: now ? null : 'Ethereum did not answer',
  calls: [{ fn: 'setPrices(uint256[9])', to: REG, value: '0', data: '0x70424ef4' + p.prices.map(word).join('') }, { fn: 'setFreeFrom(uint8)', to: REG, value: '0', data: '0x51f4c88b' + word(p.freeFrom) }],
  unchanged: 'the sovereign fee stays as the contract holds it',
  know: ['The deployed contract has nine prices: one for 1 to 3 letters, one each for 4 to 10, and one from 11 letters up. So lengths from 12 up to the free length pay the 11-letter price, not the rule\'s halved ones.',
    'With --first 1, two and three letters also cost one whole ETH, dearer than the rule (1/2 and 1/3).',
    'The free length on the contract is a fixed number set by this call. It does not follow the price of ETH: to follow it, the call is signed again, or a new contract reads a price feed.',
    'A bought name is sovereign by the contract. A free name is ordinary unless the buyer pays the sovereign fee.'] };
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else { console.log('Version 2 prices for ' + REG + ' (unsigned)\n  ETH at $' + usd + ' (' + source + ')\n  prices, ETH: ' + out.pricesEth.join(', ') + '\n  free from: ' + (out.freeFrom ? out.freeFrom + ' letters' : 'no length (by the rule it would be ' + out.freeFromByTheRule + ')') + (out.note ? '\n  NOTE: ' + out.note : '') + '\n  contract now: ' + (now ? out.contractNow.pricesEth.join(', ') + '; free from ' + now.freeFrom : 'not read')); for (const c of out.calls) console.log('\n' + c.fn + '\n  to ' + c.to + '\n  data ' + c.data); for (const k of out.know) console.log('\n- ' + k); }
