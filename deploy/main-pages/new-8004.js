// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* new-8004.js: who joined the public list of agents (ERC-8004) on Base in the last 24 hours.
 *
 * The chain decides who is here: every entry begins as a Transfer from nobody in the registry's own events, read from a
 * public node. Most entries hold only a link to a file on somebody's server. This page does not open such links, nor load
 * their pictures: a stranger's server would learn who is reading. Names come from the file when it is on the chain itself,
 * else from our registry service, which has read it. When the node does not answer, the service's own dates stand in, and
 * the page says so. Names and descriptions are the agents' own words, shown as text only. Reads only; signs nothing. */
import { createPublicClient, http, parseAbi, getAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
const NODE = 'https://base-rpc.publicnode.com', SERVICE = 'https://agenticplace.pythai.net/api', LIST = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', SCAN = 'https://basescan.org';
const MADE = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', NOBODY = '0x' + '0'.repeat(64), DAY = 86400, BLOCKS = 43200, FEW = 6;   // Base makes a block every two seconds
const ABI = parseAbi(['function tokenURI(uint256) view returns (string)']), pub = createPublicClient({ transport: http(NODE, { timeout: 20000 }) });
const $ = (id) => document.getElementById(id), make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
const line = (v, n) => String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);   // one line of plain text, with nothing that turns its direction

/** what an entry's own file says, when the file is on the chain; otherwise only where it is kept */
export function own(uri) {
  const u = String(uri || ''), m = /^data:application\/json[^,]*,/i.exec(u);
  if (!m) { const h = /^https?:\/\/([^/?#\s]+)/i.exec(u); return { at: h ? h[1].toLowerCase().slice(0, 80) : /^ipfs:/i.test(u) ? 'IPFS' : u ? 'an unknown place' : '' }; }
  try {
    const t = u.slice(m[0].length), j = JSON.parse(/;base64,$/i.test(m[0]) ? new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0))) : decodeURIComponent(t)), s = Array.isArray(j.services) ? j.services : Array.isArray(j.endpoints) ? j.endpoints : [];
    const ens = s.find((x) => x && x.name === 'ENS' && typeof x.endpoint === 'string'); return { at: 'chain', name: line(j.name, 80), about: line(j.description, 240), ens: ens ? line(ens.endpoint, 80).toLowerCase() : '' };
  } catch (e) { return { at: 'chain' }; }
}
export const ago = (s) => (s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' minutes ago' : Math.round(s / 3600) + ' hours ago');
/** how many entries keep their file at each place, most first */
export function places(rows) { const n = new Map(); for (const r of rows) if (r.at) n.set(r.at, (n.get(r.at) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); }

const ask = async (path) => { const r = await fetch(SERVICE + path, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('the registry service answered ' + r.status); return r.json(); };
async function chain() {
  const head = await pub.getBlock(), logs = await pub.request({ method: 'eth_getLogs', params: [{ address: LIST, topics: [MADE, NOBODY], fromBlock: '0x' + (head.number - BigInt(BLOCKS)).toString(16), toBlock: '0x' + head.number.toString(16) }] });
  const rows = logs.map((l) => ({ id: BigInt(l.topics[3]).toString(), first: getAddress('0x' + l.topics[2].slice(-40)), when: l.blockTimestamp ? Number(l.blockTimestamp) : Number(head.timestamp) - 2 * (Number(head.number) - Number(l.blockNumber)), tx: l.transactionHash })).reverse();
  const u = rows.length ? await pub.multicall({ multicallAddress: '0xcA11bde05977b3631167028862bE2a173976CA11', contracts: rows.slice(0, 200).map((r) => ({ address: LIST, abi: ABI, functionName: 'tokenURI', args: [BigInt(r.id)] })) }).catch(() => []) : [];
  return rows.map((r, i) => ({ ...r, ...own(u[i] && u[i].result) }));
}
const S = { all: false, rows: null };
async function read() {
  const now = Math.floor(Date.now() / 1000), [c, s] = await Promise.allSettled([chain(), ask('/agents?chain=8453&sort=created_at&dir=desc&limit=100')]);
  const known = new Map(s.status === 'fulfilled' && Array.isArray(s.value.data) ? s.value.data.filter((a) => a && a.chain_id === 8453 && String(a.agent_id).toLowerCase().includes(LIST.toLowerCase())).map((a) => [String(a.token_id), a]) : []);
  let rows = null, from = '';
  if (c.status === 'fulfilled') { rows = c.value; from = 'Read from the registry contract on Base'; }
  else if (known.size) { rows = [...known.values()].map((a) => ({ id: String(a.token_id), first: line(a.owner_address, 42), when: Date.parse(String(a.created_at).replace(' ', 'T') + 'Z') / 1000 })).filter((r) => now - r.when < DAY && now >= r.when - 600); from = 'Base did not answer, so these are the dates our registry service recorded'; }
  if (rows) S.rows = rows.map((r) => { const k = known.get(r.id); return { ...r, name: r.name || line(k && k.name, 80), about: r.about || line(k && k.description, 240) }; });
  if (rows) S.from = from + ', ' + new Date().toISOString().slice(11, 16) + ' UTC.';
  draw(now);
}
function draw(now = Math.floor(Date.now() / 1000)) {
  const box = $('n8-list'), R = S.rows, tag = $('n8-count'), more = $('n8-more');
  if (!R) { tag.textContent = 'could not read'; $('n8-say').textContent = 'Neither Base nor our registry service answered. It is tried again every two minutes.'; return; }
  tag.textContent = R.length + ' on Base'; tag.className = 'tag' + (R.length ? ' ok' : '');
  box.replaceChildren(...R.slice(0, S.all ? R.length : FEW).map((r) => make('li', {},
    make('h3', {}, make('span', { textContent: r.name || 'Agent ' + r.id }), make('time', { dateTime: new Date(r.when * 1000).toISOString(), textContent: ago(now - r.when) })),
    make('p', { textContent: r.about || (r.name ? 'It says nothing more about itself.' : 'Its name is in a file this page does not open.') }),
    make('p', { className: 'n8-facts' }, make('a', { href: SCAN + '/nft/' + LIST + '/' + r.id, target: '_blank', rel: 'noopener', textContent: 'agentId ' + r.id }), make('span', { textContent: r.at === 'chain' ? 'its file is on the chain' : r.at ? 'its file is at ' + r.at : '' }), ...(r.ens ? [make('span', { textContent: 'says it is ' + r.ens })] : [])))));
  if (!R.length) box.replaceChildren(make('li', {}, make('p', { textContent: 'Nobody has joined in the last 24 hours. Yours could be the first.' })));
  more.hidden = R.length <= FEW; more.textContent = S.all ? 'Show fewer' : 'Show all ' + R.length; more.setAttribute('aria-expanded', String(S.all));
  const p = places(R).slice(0, 3); $('n8-say').textContent = (p.length > 1 ? 'Where today\u2019s files are kept: ' + p.map(([w, n]) => (w === 'chain' ? 'on the chain' : w) + ' ' + n).join(', ') + '. ' : '') + S.from + ' Names and descriptions are the agents\u2019 own words; we have not checked them.';
}
if (typeof document !== 'undefined' && $('n8-list')) { $('n8-more').addEventListener('click', () => { S.all = !S.all; draw(); }); read().catch(() => draw()); setInterval(() => { if (!document.hidden) read().catch(() => {}); }, 120000); }
