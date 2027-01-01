import * as Sale from '../../deploy/main-pages/sale.js'; import x402 from '../../deploy/main-pages/paimint-x402.js';
const P = Sale.PAImint; let n = 0; const ok = (c, t) => { n++; if (!c) { console.log('FAIL', t); process.exitCode = 1; } };
const m = await P.read(); ok(P.whole(m), 'market'); console.log('ETH', m.usd, 'gas', m.gas, 'freeFrom', m.freeFrom, 'sov', m.sovereignFee, 'p0', m.prices[0]);
const q = P.quote(['name:1', 'name:5', 'name:10', 'name:free', 'sovereign', 'records', 'ario:submit', 'inft', 'listing', 'thot', 'dnft'], m);
for (const r of q.rows) console.log(r.id.padEnd(12), P.show(r.pai).padStart(16), 'gas', P.show(r.gasPai));
ok(q.rows[6].pai === 0, 'submit is free'); ok(q.rows[0].wei > q.rows[2].wei, 'short costs more'); ok(Math.abs(q.pai - q.rows.reduce((a, r) => a + r.pai, 0)) < 1e-9, 'total');
try { P.quote(['nope'], m); ok(false, 'unknown refused'); } catch (e) { ok(true); }
ok(P.toXML(q).includes('<step id="inft"'), 'xml');
const X = P.use(x402); ok(P.option('x402') === X, 'option kept'); ok(X.units(0.87, 6) === 870000n && X.units(0.8700001, 6) === 870001n && X.units(1.5, 18) === 1500000000000000000n && X.units(0.125, 2) === 13n, 'units round up');
const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), rq = X.requirement(await Sale.quote('thot', m), { network: 'base', asset: A, payTo: B, resource: 'https://example.org/thot' });
ok(rq.accepts[0].scheme === 'exact' && rq.accepts[0].asset === A && rq.accepts[0].payTo === B && BigInt(rq.accepts[0].maxAmountRequired) > 0n, 'requirement');
for (const bad of [{}, { network: 'base', asset: A, payTo: B, resource: 'http://x' }, { network: 'base', asset: 'x', payTo: B, resource: 'https://x' }]) { try { X.requirement(q, bad); ok(false, 'bad refused'); } catch (e) { ok(true); } }
ok(Sale.paths().length === 3 && Sale.next('profile').id === 'page' && Sale.back('inft').id === 'address' && Sale.next('thot-again') === null && Sale.get('name').gateway.endsWith('index.html'), 'paths');
Sale.add('cognition', { id: 'mine', gateway: 'https://example.org/a', sale: 'https://example.org/b' }); ok(Sale.next('thot-again').id === 'mine', 'add');
try { Sale.add('cognition', { id: 'mine', gateway: 'https://x', sale: 'https://y' }); ok(false, 'dup'); } catch (e) { ok(true); }
console.log(n + ' checks', process.exitCode ? 'FAILED' : 'passed');
