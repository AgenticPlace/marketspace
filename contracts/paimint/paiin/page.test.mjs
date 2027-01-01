// what the page's library signs must pass the watcher's check, with the tags intact
import { readFileSync } from 'node:fs'; import { checkTx } from './arweave.mjs';
globalThis.window = globalThis; globalThis.self = globalThis; (0, eval)(readFileSync(new URL('../../../deploy/main-pages/vendor/arweave-1.15.7.min.js', import.meta.url), 'utf8'));
const X = globalThis.Arweave.init({ host: 'arweave.net', port: 443, protocol: 'https' }), jwk = await X.wallets.generate(), target = '9_666Wkk2GzL0LGd3xhb0jY7HqNy71BaV4sULQlJsBQ';
const tx = await X.createTransaction({ target, quantity: X.ar.arToWinston('1.5'), data: '', reward: '1', last_tx: '' }, jwk); [['App-Name', 'PAIin'], ['PAIin-To', 'eip155:8453:0xab'], ['PAIin-Payer', '0xcd']].forEach(([a, b]) => tx.addTag(a, b));
await X.transactions.sign(tx, jwk); const c = checkTx(JSON.parse(JSON.stringify(tx.toJSON())), tx.id);
const ok = c.target === target && c.winston === 1500000000000n && c.tags.length === 3 && c.tags[2][1] === '0xcd' && c.from === await X.wallets.jwkToAddress(jwk); console.log(ok ? 'ok: the watcher accepts what the page\u2019s library signs' : 'FAIL'); process.exit(ok ? 0 : 1);
