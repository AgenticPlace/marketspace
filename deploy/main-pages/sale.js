// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* sale.js: the sale module. Every sale on the main site as one record: its gateway (the page to arrive at), its access
 * (what to read and hold first), the sale itself (where the mint or payment happens, and which PAImint steps it is),
 * where it came from and where it leads once complete. No library, no wallet, no key: it describes and adds up.
 *
 *   import * as Sale from './sale.js'
 *   Sale.paths()                    the three paths, each a list of sales in order
 *   Sale.get('name')                one sale
 *   Sale.next('name')               the sale to go on to when that one is complete (null at the end)
 *   await Sale.quote('inft')        what it costs now, through PAImint
 *   Sale.add(path, sale)            a sale of your own, at the end of a path
 * The book's start chapter is written from the same paths (docs/main/start.md, "Three ways in"). */
import * as PAImint from './paimint.js';
const M = 'https://agenticplace.pythai.net/marketspace/main/', D = M + 'docs/';
const PATHS = [
  { id: 'name', words: 'Getting a mindx.eth name', sales: [
    { id: 'name', words: 'The name', gateway: M + 'index.html', access: [D + 'name.html', D + 'wallet.html', D + 'costs.html'], sale: M + 'index.html#mx-form', chain: 1, steps: ['name:5'], note: 'the price follows the length: name:1, name:5, name:10, name:free' },
    { id: 'sovereign', words: 'Sovereign', gateway: M + 'index.html#mx-form', access: [D + 'sovereign.html'], sale: M + 'index.html#mx-form', chain: 1, steps: ['sovereign'], optional: true },
    { id: 'profile', words: 'Its profile', gateway: M + 'registrar/profile.html', access: [D + 'manage.html', D + 'years.html'], sale: M + 'registrar/profile.html', chain: 1, steps: ['records'] }] },
  { id: 'permaweb', words: 'Adding permaweb storage', sales: [
    { id: 'page', words: 'A permanent page and its ar.io name', gateway: M + 'names.html', access: [D + 'permaweb.html', D + 'metamask-solana.html', D + 'slots.html'], sale: M + 'names.html', chain: 0, steps: ['ario:submit'] },
    { id: 'point', words: 'Point the name at the page', gateway: M + 'registrar/profile.html', access: [D + 'manage.html'], sale: M + 'registrar/profile.html', chain: 1, steps: ['records'] },
    { id: 'address', words: 'A web address', gateway: M + 'address.html', access: [D + 'address.html'], sale: M + 'address.html', chain: 0, steps: [] }] },
  { id: 'cognition', words: 'Increasing cognitive potential', sales: [
    { id: 'inft', words: 'The iNFT', gateway: M + 'mint.html', access: [D + 'inft.html', D + 'base.html'], sale: M + 'mint.html', chain: 8453, steps: ['inft'], note: 'its own mint fee is shown on its page and is not in the quote' },
    { id: 'listing', words: 'The listing', gateway: M + 'index.html#mx-s5', access: [D + 'listing.html'], sale: M + 'index.html#mx-s5', chain: 8453, steps: ['listing'] },
    { id: 'thot', words: 'THOT: its first memory', gateway: M + 'thot.html', access: [D + 'thot.html'], sale: M + 'thot.html', chain: 8453, steps: ['thot'] },
    { id: 'dnft', words: 'The dNFT', gateway: M + 'dnft.html', access: [D + 'dnft.html'], sale: M + 'dnft.html', chain: 8453, steps: ['dnft'] },
    { id: 'thot-again', words: 'THOT again: the memory of that state', gateway: M + 'thot.html', access: [D + 'thot.html'], sale: M + 'thot.html', chain: 8453, steps: ['thot'], then: M + 'agents.html' }] }];
const flat = () => PATHS.flatMap((p) => p.sales.map((s) => ({ ...s, path: p.id })));
export const paths = () => PATHS.map((p) => ({ id: p.id, words: p.words, sales: p.sales.map((s) => ({ ...s })) }));
export const get = (id) => flat().find((s) => s.id === id) || null;
/** the sale before and the sale after, across the paths in their order: the link back and the link on */
export function back(id) { const all = flat(), i = all.findIndex((s) => s.id === id); return i > 0 ? all[i - 1] : null; }
export function next(id) { const all = flat(), i = all.findIndex((s) => s.id === id); return i >= 0 && i + 1 < all.length ? all[i + 1] : null; }
/** what a sale costs now. Give a market to reuse one read for many sales */
export async function quote(id, market) { const s = get(id); if (!s) throw new Error('no sale called ' + id); return PAImint.quote(s.steps, market || await PAImint.read()); }
export function add(pathId, sale) { const p = PATHS.find((x) => x.id === pathId); if (!p) throw new Error('no path called ' + pathId); if (!sale || !sale.id || get(sale.id)) throw new Error('a sale needs an id that is not taken'); if (!/^https:\/\//.test(sale.gateway || '') || !/^https:\/\//.test(sale.sale || '')) throw new Error('a sale needs its gateway and its sale, as https addresses'); p.sales.push({ access: [], steps: [], chain: 0, ...sale }); return sale.id; }
export { PAImint };
