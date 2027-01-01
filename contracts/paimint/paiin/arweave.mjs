// SPDX-License-Identifier: Apache-2.0
// arweave.mjs: read an AR payment and check it here, not on a gateway's word. No dependency.
// Checked on this machine: the id is the hash of the signature, and the signature covers who is paid, how much, and the
// tags. Taken from gateways, at least two of which must agree: that the payment is in a block, and how deep.
import { createHash, createPublicKey, verify, constants } from 'node:crypto';
export const un64 = (s) => Buffer.from(s, 'base64url'), to64 = (b) => Buffer.from(b).toString('base64url'), sha256 = (b) => createHash('sha256').update(b).digest(), sha384 = (b) => createHash('sha384').update(b).digest();
export const idHex = (id) => { const b = un64(id); if (b.length !== 32 || to64(b) !== id) throw new Error('not an Arweave id: ' + id); return '0x' + b.toString('hex'); };
export const WINSTON = 10n ** 12n;
/** Arweave's deep hash, over nested lists of bytes */
export function deepHash(x) { if (Array.isArray(x)) return x.reduce((h, c) => sha384(Buffer.concat([h, deepHash(c)])), sha384(Buffer.from('list' + x.length))); return sha384(Buffer.concat([sha384(Buffer.from('blob' + x.length)), sha384(x)])); }
const num = (s, what) => { if (typeof s !== 'string' || !/^(0|[1-9]\d{0,38})$/.test(s)) throw new Error('bad ' + what); return Buffer.from(s); };
/** what the signature covers, for a format 2 transaction with an RSA key */
export const signed = (t) => deepHash([Buffer.from('2'), un64(t.owner), un64(t.target), num(t.quantity, 'quantity'), num(t.reward, 'reward'), un64(t.last_tx), t.tags.map((g) => [un64(g.name), un64(g.value)]), num(String(t.data_size), 'data_size'), un64(t.data_root || '')]);
/** a transaction as a gateway gave it, checked. Throws with the reason, or returns { id, from, target, winston, tags } */
export function checkTx(t, id) {
  if (!t || t.format !== 2) throw new Error('not a format 2 transaction'); if (!Array.isArray(t.tags)) throw new Error('no tags');
  const owner = un64(t.owner || ''), sig = un64(t.signature || ''); if (owner.length !== 512 || sig.length !== 512) throw new Error('not signed with a 4096-bit RSA key; this kind is credited by hand');
  if (to64(sha256(sig)) !== t.id || (id && t.id !== id)) throw new Error('the id is not the hash of the signature');
  const key = createPublicKey({ key: { kty: 'RSA', n: to64(owner), e: 'AQAB' }, format: 'jwk' });
  if (!verify('sha256', signed(t), { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_AUTO }, sig)) throw new Error('the signature does not cover this transaction');
  return { id: t.id, from: to64(sha256(owner)), target: t.target, winston: BigInt(t.quantity), tags: t.tags.map((g) => [un64(g.name).toString('utf8'), un64(g.value).toString('utf8')]) };
}
const one = (tags, name) => { const v = tags.filter((t) => t[0] === name); if (v.length !== 1) throw new Error(`the tag ${name} must be there once, and is there ${v.length} times`); return v[0][1]; };
const ask = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'paiin' } }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); };
/** the payment behind an id, if it is one for us: paid to c.arAddress, for c.to (eip155:chain:contract), deep enough on two gateways */
export async function payment(id, c) {
  idHex(id); if (c.gateways.length < 2) throw new Error('two gateways are needed'); let tx = null, why = 'no gateway gave it';
  for (const g of c.gateways) { try { tx = checkTx(await ask(`${g}/tx/${id}`), id); break; } catch (e) { why = e.message; } } if (!tx) throw new Error(why);
  if (tx.target !== c.arAddress) throw new Error('paid to another address'); if (one(tx.tags, 'PAIin-To').toLowerCase() !== c.to.toLowerCase()) throw new Error('for another chain or contract');
  const payer = one(tx.tags, 'PAIin-Payer'); if (!/^0x[0-9a-fA-F]{40}$/.test(payer) || /^0x0{40}$/.test(payer)) throw new Error('the payer tag is not an account');
  const seen = (await Promise.allSettled(c.gateways.map((g) => ask(`${g}/tx/${id}/status`)))).filter((r) => r.status === 'fulfilled' && r.value && r.value.block_indep_hash).map((r) => r.value);
  const same = seen.filter((s) => s.block_indep_hash === seen[0].block_indep_hash); if (same.length !== seen.length) throw new Error('the gateways name different blocks'); if (same.length < 2) throw new Error('fewer than two gateways have it in a block');
  const confirmations = Math.min(...same.map((s) => Number(s.number_of_confirmations))); if (!(confirmations >= c.minConfirmations)) throw new Error(`${confirmations} of ${c.minConfirmations} confirmations`);
  return { arTx: idHex(id), id, payer: payer.toLowerCase(), winston: tx.winston.toString(), from: tx.from, confirmations };
}
/** ids of payments made to us, newest first, up to 1,000. Only a list of what to look at: each is checked by payment() */
export async function find(c) {
  const query = 'query($r:[String!]!,$t:[TagFilter!]!,$a:String){transactions(recipients:$r,tags:$t,first:100,after:$a,sort:HEIGHT_DESC){pageInfo{hasNextPage} edges{cursor node{id}}}}', ids = []; let after = null;
  for (let n = 0; n < 10; n++) {
    const r = await fetch(c.graphql, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { r: [c.arAddress], t: [{ name: 'App-Name', values: ['PAIin'] }], a: after } }) });
    const j = await r.json(); if (!j.data) throw new Error('the search did not answer'); const p = j.data.transactions; ids.push(...p.edges.map((e) => e.node.id)); if (!p.pageInfo || !p.pageInfo.hasNextPage || !p.edges.length) break; after = p.edges.at(-1).cursor;
  } return ids;
}
