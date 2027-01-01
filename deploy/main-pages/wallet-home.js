// SPDX-License-Identifier: GPL-3.0-only OR Apache-2.0
/* wallet-home.js: the right wallet, on the right chain. A page that arrives from another page knows the visitor's
 * address but holds no wallet: the sign-in is remembered, the wallet's connection is not. With several wallets in one
 * browser, window.ethereum is whichever of them got there first, often not the one that holds the address. So:
 *
 *   find(account, live)   the wallet that holds this address, without opening anything: the signed-in wallet, then the
 *                         one chosen last (wallet-pick.js), then any wallet the browser announces that reports it
 *   wallet(account, live) the same; when none reports it (a locked wallet reports nothing), the only wallet there is,
 *                         or the page's popup to choose one. The wallet's own popup then asks for its password
 *   home(p, chainId)      connects and puts that wallet on the chain, adding the chain if the wallet lacks it
 *                         (APChains.connect), and answers the address only when the wallet has landed there
 *   chainOf(p)            the chain the wallet is on now, or null
 *
 * Nothing is signed here, and no address is sent anywhere. */
import * as WP from './wallet-pick.js?v=95c847fb2f';

const same = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();
const holds = async (p, account) => { try { return ((await p.request({ method: 'eth_accounts' })) || []).some((x) => same(x, account)); } catch (e) { return false; } };

export async function find(account, live) {
  if (live) return live;
  const prev = WP.last(), list = [...(prev ? [prev] : []), ...WP.wallets().filter((w) => w !== prev)];
  if (!account) return prev ? prev.provider : null;
  for (const w of list) if (await holds(w.provider, account)) return w.provider;
  return null;
}

export async function wallet(account, live) {
  const found = await find(account, live); if (found) return found;
  const list = WP.wallets();
  if (list.length === 1) return list[0].provider;
  if (!list.length) throw new Error('No browser wallet found. Install one, then reload this page.');
  return (await WP.pick()).provider;
}

/** the page's popup, whatever is remembered: to change the wallet */
export const pick = () => WP.pick();
/** the wallet's own account chooser: every account the visitor shares from it */
export const accounts = (p) => WP.accountsOf(p);

export async function chainOf(p) { try { return Number(await p.request({ method: 'eth_chainId' })); } catch (e) { return null; } }

export async function home(p, chainId) {
  const a = await window.APChains.connect(chainId, p);
  if ((await chainOf(p)) !== Number(chainId)) throw new Error('The wallet stayed on another chain.');
  return a;
}
