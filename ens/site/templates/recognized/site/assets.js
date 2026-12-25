/* assets.js: what a wallet holds, read from public nodes, and the rung that follows from it.
   Copyright (C) 2026 Professor Codephreak · SPDX-License-Identifier: GPL-3.0-or-later
   Reads only: eth_getBalance and eth_call on the EVM chains in site.json, getBalance and getTokenAccountsByOwner on
   Solana. Amounts are exact integers (BigInt) until the moment they are shown.

   Every read has one of four answers, never collapsed into "0":
     held         a balance above zero
     none         the chain answered: zero
     unavailable  there is no contract at that address on that chain
     unreachable  no node answered                                   (a node that fails has not refused anyone) */
import { tokenAccount } from './crypto.js';
const pad = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const CALL = { erc20: (who) => '0x70a08231' + pad(who), erc721: (who) => '0x70a08231' + pad(who), erc1155: (who, id) => '0x00fdd58e' + pad(who) + BigInt(id || 0).toString(16).padStart(64, '0') };

async function rpc(urls, calls, timeout = 9000) {
  let last = null;
  for (const url of urls) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), timeout);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map((x, i) => ({ jsonrpc: '2.0', id: i, method: x[0], params: x[1] }))), signal: c.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), list = Array.isArray(j) ? j : [j], out = new Array(calls.length).fill(undefined);
      for (const x of list) if (x && typeof x.id === 'number') out[x.id] = x.error ? { error: x.error.message || 'error' } : { result: x.result };
      if (out.every((x) => x === undefined)) throw new Error('no answers');
      return out;
    } catch (e) { last = e; } finally { clearTimeout(t); }
  }
  throw last || new Error('unreachable');
}

/* exact integer → text, cut (never rounded up) to `places` decimals for display */
export function show(amount, decimals = 0, places = 4) {
  const n = BigInt(amount), d = BigInt(decimals), unit = 10n ** d, whole = n / unit, frac = n % unit;
  let f = d ? frac.toString().padStart(Number(d), '0').slice(0, places).replace(/0+$/, '') : '';
  if (!f && whole === 0n && n > 0n) return '< ' + (1 / 10 ** places).toFixed(places);
  return whole.toLocaleString('en-US') + (f ? '.' + f : '');
}
export const units = (text, decimals = 0) => { const [w, f = ''] = String(text).split('.'); return BigInt(w || '0') * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0'); };

async function evmChain(chain, who) {
  const tokens = chain.tokens || [], calls = [['eth_getBalance', [who, 'latest']]];
  for (const t of tokens) { calls.push(['eth_call', [{ to: t.address, data: (CALL[t.kind || 'erc20'] || CALL.erc20)(who, t.id) }, 'latest']]); calls.push(['eth_getCode', [t.address, 'latest']]); }
  const rows = [], base = { chain: chain.id, chainName: chain.name, explorer: chain.explorer || '' };
  let out; try { out = await rpc(chain.rpc, calls); } catch (e) {
    return [{ ...base, key: chain.id + ':native', symbol: chain.symbol, name: chain.name, state: 'unreachable' }, ...tokens.map((t) => ({ ...base, key: chain.id + ':' + t.address.toLowerCase() + (t.id ? ':' + t.id : ''), symbol: t.symbol, name: t.name || t.symbol, state: 'unreachable' }))];
  }
  const num = (x) => { try { return x && x.result && x.result !== '0x' ? BigInt(x.result) : null; } catch (e) { return null; } };
  const nat = num(out[0]);
  rows.push({ ...base, key: chain.id + ':native', symbol: chain.symbol, name: chain.name, decimals: 18, ...(nat === null ? { state: 'unreachable' } : { state: nat > 0n ? 'held' : 'none', amount: nat }) });
  tokens.forEach((t, i) => {
    const bal = out[1 + i * 2], code = out[2 + i * 2], row = { ...base, key: chain.id + ':' + t.address.toLowerCase() + (t.id ? ':' + t.id : ''), symbol: t.symbol, name: t.name || t.symbol, decimals: t.decimals || 0, address: t.address, kind: t.kind || 'erc20' };
    if (!code || !bal) row.state = 'unreachable';
    else if (code.result === '0x' || code.result === '0x0') row.state = 'unavailable';
    else { const n = num(bal); if (n === null) row.state = bal.error ? 'unavailable' : 'none', row.amount = 0n; else row.state = n > 0n ? 'held' : 'none', row.amount = n; }
    rows.push(row);
  });
  return rows;
}
async function solanaChain(chain, who) {
  // one call a request: public Solana nodes refuse batches of token reads, and refuse "tokens by owner" outright,
  // so the token's own account address is derived here and read by name
  const tokens = chain.tokens || [], base = { chain: chain.id, chainName: chain.name, explorer: chain.explorer || '' };
  const one = async (method, params) => { try { return (await rpc(chain.rpc, [[method, params]]))[0]; } catch (e) { return null; } };
  const native = { ...base, key: chain.id + ':native', symbol: chain.symbol, name: chain.name, decimals: 9 };
  const jobs = [one('getBalance', [who]).then((x) => { const v = x && x.result; if (!v || typeof v.value !== 'number') native.state = 'unreachable'; else { native.amount = BigInt(v.value); native.state = v.value > 0 ? 'held' : 'none'; } return native; })];
  for (const t of tokens) jobs.push((async () => {
    const row = { ...base, key: chain.id + ':' + t.address.toLowerCase(), symbol: t.symbol, name: t.name || t.symbol, decimals: t.decimals || 0, address: t.address, kind: 'spl' };
    let acct; try { acct = await tokenAccount(who, t.address, t.program); } catch (e) { row.state = 'unreachable'; return row; }
    const x = await one('getTokenAccountBalance', [acct]);
    if (!x) row.state = 'unreachable';
    else if (x.result && x.result.value) { row.amount = BigInt(x.result.value.amount); row.state = row.amount > 0n ? 'held' : 'none'; }
    else if (x.error && /could not find account|Invalid param/i.test(x.error)) { row.amount = 0n; row.state = 'none'; }   // no account: it holds none
    else row.state = 'unreachable';
    return row;
  })());
  return Promise.all(jobs);
}
/* every configured chain of this wallet's family, side by side */
export async function read(config, family, address) {
  const chains = (config.chains || []).filter((c) => (c.family || 'evm') === family);
  return (await Promise.all(chains.map((c) => family === 'evm' ? evmChain(c, address) : solanaChain(c, address)))).flat();
}

/* The ladder. An address that has not signed is never above "participant": a balance without a signature is a
   claim about an address someone typed or a wallet merely showed.
     public → participant (connected) → recognized (signed) → holder (signed + a holding in site.json)
     → owner (signed + the wallet this slot belongs to, or one listed in site.json) */
export const RUNGS = ['public', 'participant', 'recognized', 'holder', 'owner'];
export function rung(config, { address, signed, rows, slotOwner }) {
  if (!address) return { rung: 'public', rank: 0, why: 'No wallet is connected.' };
  if (!signed) return { rung: 'participant', rank: 1, why: 'Connected. Not signed in, so nothing is proven yet.' };
  if (slotOwner) return { rung: 'owner', rank: 4, why: 'This slot belongs to this wallet.' };
  const same = (a) => /^0x/i.test(a) ? a.toLowerCase() === address.toLowerCase() : a === address;   // base58 is case sensitive
  if (((config.recognition || {}).owners || []).map(String).some(same)) return { rung: 'owner', rank: 4, why: 'This wallet is listed as an owner of this page.' };
  const need = (config.recognition || {}).holder || [], byKey = new Map((rows || []).map((r) => [r.key, r]));
  let waiting = false;
  for (const g of need) {
    const r = byKey.get(g.chain + ':' + (g.token ? g.token.toLowerCase() + (g.id ? ':' + g.id : '') : 'native'));
    if (!r) continue;
    if (r.state === 'unreachable') { waiting = true; continue; }
    if (r.state === 'held' && r.amount > 0n && r.amount >= units(g.min || '0', r.decimals)) return { rung: 'holder', rank: 3, why: 'Holds ' + show(r.amount, r.decimals) + ' ' + r.symbol + ' on ' + r.chainName + '.' };
  }
  return { rung: 'recognized', rank: 2, why: waiting ? 'Signed in. A holding could not be read (a node did not answer), so it is not counted yet.' : 'Signed in.' };
}
