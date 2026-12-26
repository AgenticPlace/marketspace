/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* extend-core.js: paying for more years of one .eth name, through ENS's own registrar. No page and no key in here: it reads,
 * and it writes out the transactions a wallet is asked for. test/profile/extend.test.mjs runs it with real transactions on a private copy of Ethereum. */
import { createPublicClient, http, parseAbi, encodeFunctionData, formatUnits, getAddress } from '../../vendor/viem-2.58.8.js';
export const YEAR = 31536000n;
const NONE = '0x' + '0'.repeat(64);
const ENS = parseAbi(['struct RenewData { string label; uint64 duration; bytes32 referrer; }', 'function getRenewPrice(string label, uint64 duration, address paymentToken) view returns (uint256)', 'function isRenewable(string label) view returns (bool)', 'function renew(RenewData rd, address paymentToken)']);
const REG = parseAbi(['function findExpiry(string label) view returns (uint64)']);
const ERC = parseAbi(['function balanceOf(address) view returns (uint256)', 'function allowance(address, address) view returns (uint256)', 'function approve(address, uint256) returns (bool)']);
export function extender(C) {
  const client = createPublicClient({ transport: http(C.rpc, { batch: true, retryCount: 2 }) }), label = C.name.split('.')[0], ens = getAddress(C.registrar);
  const T = (t) => { const x = C.tokens[t]; if (!x) throw new Error('That token is not one of the two.'); return x; };
  const price = (years, t) => client.readContract({ address: ens, abi: ENS, functionName: 'getRenewPrice', args: [label, BigInt(years) * YEAR, T(t).address] });
  const until = () => client.readContract({ address: C.ethRegistry, abi: REG, functionName: 'findExpiry', args: [label] });
  const open = () => client.readContract({ address: ens, abi: ENS, functionName: 'isRenewable', args: [label] });
  const purse = async (wallet, t) => { const r = (functionName, ...args) => client.readContract({ address: T(t).address, abi: ERC, functionName, args }); const [has, allowed, eth] = await Promise.all([r('balanceOf', wallet), r('allowance', wallet, ens), client.getBalance({ address: wallet })]); return { has, allowed, eth }; };
  /** lets ENS's registrar take this much of the token and no more */
  const allow = (t, amount) => ({ to: T(t).address, data: encodeFunctionData({ abi: ERC, functionName: 'approve', args: [ens, amount] }) });
  const renew = (years, t) => ({ to: ens, data: encodeFunctionData({ abi: ENS, functionName: 'renew', args: [{ label, duration: BigInt(years) * YEAR, referrer: NONE }, T(t).address] }) });
  /** the renewal tried for free, as the wallet: throws when ENS would refuse it */
  const trial = (wallet, tx) => client.call({ account: wallet, to: tx.to, data: tx.data });
  const money = (amount, t) => { const n = Number(formatUnits(amount, T(t).decimals)); return n.toFixed(2).replace(/\.00$/, ''); };
  return { client, price, until, open, purse, allow, renew, trial, money };
}
