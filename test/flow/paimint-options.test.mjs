import * as Sale from '../../deploy/main-pages/sale.js'; import mcp from '../../deploy/main-pages/paimint-mcp.js'; import a2a from '../../deploy/main-pages/paimint-a2a.js';
const P = Sale.PAImint; let n = 0; const ok = (c, t) => { n++; if (!c) { console.log('FAIL', t); process.exitCode = 1; } };
const M = P.use(mcp(Sale)), A = P.use(a2a(Sale));
ok(M.tools.length === 5 && M.tools.every((t) => t.name && t.description && t.inputSchema.type === 'object'), 'tools');
let r = await M.call('paimint_quote', { steps: ['name:5', 'inft'] }); let j = JSON.parse(r.content[0].text); ok(!r.isError && j.rows.length === 2 && j.total > 0 && j.unit === 'PAI', 'mcp quote'); console.log('mcp quote total', j.total, 'PAI');
r = await M.call('sale_next', { sale: 'inft' }); j = JSON.parse(r.content[0].text); ok(j.next.id === 'listing' && j.back.id === 'address', 'mcp next');
r = await M.call('paimint_quote', { steps: ['nope'] }); ok(r.isError, 'mcp refuses'); r = await M.call('nothing'); ok(r.isError, 'mcp no tool');
ok(JSON.parse((await M.call('sale_paths')).content[0].text).length === 3, 'mcp paths'); ok(JSON.parse((await M.call('paimint_steps')).content[0].text).length === 11, 'mcp steps');
const c = A.card({ url: 'https://example.org/a2a' }); ok(c.skills.length === 4 && c.url && c.capabilities && c.defaultInputModes.length, 'card'); try { A.card({}); ok(false, 'card needs url'); } catch (e) { ok(true); }
const q = await A.handle({ skill: 'sale-quote', sale: 'thot' }); ok(q.rows.length === 1 && typeof q.rows[0].wei === 'string', 'a2a quote'); ok((await A.handle({ skill: 'next', sale: 'thot-again' })).then.endsWith('agents.html'), 'a2a next');
try { await A.handle({ skill: 'x' }); ok(false, 'a2a refuses'); } catch (e) { ok(true); }
console.log(n + ' checks', process.exitCode ? 'FAILED' : 'passed');
