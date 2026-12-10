#!/usr/bin/env node
// simulate.mjs: what the overlord name token accepts, asked by simulation as the owner. Nothing is signed or sent.
//   node deploy/arns-bundle/simulate.mjs
// Read on 2026-12-09: names up to 61 characters pass and 62 is refused; a time to live outside 60-86400 is
// refused; the root record cannot be removed; removing a name that does not exist is refused.
globalThis.isSecureContext = true;
const S = await import(new URL('../../www/vendor/ario-sdk.js', import.meta.url).href);
const rpc = S.createSolanaRpc('https://solana-rpc.publicnode.com'), subs = S.createSolanaRpcSubscriptions('wss://solana-rpc.publicnode.com');
const owner = 'Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg', pid = 'EKFxyvPKV1a6LTXS1q6ydYWWzCj6Et9QSGxc3VEuqta4';
class Dry extends Error { constructor(v) { super('dry'); this.v = v; } }
const signer = { address: S.address(owner), async modifyAndSignTransactions(txs) { const sim = await rpc.simulateTransaction(S.getBase64EncodedWireTransaction(txs[0]), { sigVerify: false, replaceRecentBlockhash: true, encoding: 'base64' }).send(); throw new Dry(sim.value); } };
const ant = await S.ANT.init({ rpc, rpcSubscriptions: subs, processId: pid, signer });
const j = (v) => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? String(x) : x);
async function t(what, f) { try { await f(); console.log(what, 'returned'); } catch (e) { if (e instanceof Dry) { const m = /Error Message: ([^\n]+)/.exec((e.v.logs || []).join('\n')); console.log(what, e.v.err ? 'REFUSED ' + (m ? m[1] : j(e.v.err)) : 'OK units ' + e.v.unitsConsumed); } else console.log(what, 'THROW', String(e.message || e).slice(0, 160)); } }
const id = 'rAzi9nETzErvQbJEY4gVwl00z6WK68h8c63X0kyTCYk';
for (const n of [51, 54, 55, 61, 62]) await t('set len ' + n, () => ant.setUndernameRecord({ undername: 'a'.repeat(n), transactionId: id, ttlSeconds: 900 }));
await t('ttl 59', () => ant.setUndernameRecord({ undername: 'abc', transactionId: id, ttlSeconds: 59 }));
await t('ttl 86401', () => ant.setUndernameRecord({ undername: 'abc', transactionId: id, ttlSeconds: 86401 }));
await t('upper', () => ant.setUndernameRecord({ undername: 'Abc', transactionId: id, ttlSeconds: 900 }));
await t('under_score', () => ant.setUndernameRecord({ undername: 'a_b', transactionId: id, ttlSeconds: 900 }));
await t('remove missing', () => ant.removeUndernameRecord({ undername: 'nothere' }));
await t('remove @', () => ant.removeUndernameRecord({ undername: '@' }));
process.exit(0);
