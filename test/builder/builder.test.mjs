/* Runs builder-core.js against the real chains, read only:  node test/builder/builder.test.mjs <path to viem-2.58.8.js>
 * The signing key is made here for the run and thrown away. It holds nothing. */
import assert from 'node:assert/strict'; import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { execFileSync } from 'node:child_process';
const here = new URL('../../deploy/main-pages/registrar/', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'builder-')); process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, 'vendor')); mkdirSync(join(dir, 'main/registrar'), { recursive: true }); writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); copyFileSync(process.argv[2], join(dir, 'vendor/viem-2.58.8.js')); copyFileSync(here + 'builder-core.js', join(dir, 'main/registrar/builder-core.js')); copyFileSync(here + 'names-core.js', join(dir, 'main/registrar/names-core.js'));
const K = await import(join(dir, 'main/registrar/builder-core.js')), C = JSON.parse(readFileSync(here + 'builder.json')), R = K.reader(C);
const W666 = '0x66604f48ef245f60C5E0cF8f94446cd6832f0666', CLIENT = '0x92d7795EF1e654543b15a3945ABe9a6B620b4871', BANKON = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169';
const same = K.same; let n = 0, failed = 0; const test = async (name, f) => { const t = Date.now(); try { await f(); console.log('ok  ', name, ((Date.now() - t) / 1000).toFixed(1) + 's'); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 8).join('\n     ')); } n++; };
const eth = [], bas = [];
await Promise.all([
  test('holders: ENS second version, a name under it, the first version (wrapped), nobody, not a name', async () => {
    assert.equal(await R.holderOf('mindx.eth'), W666); assert.equal(await R.holderOf('bankon.mindx.eth'), CLIENT); assert.ok(await R.holderOf('bankon.eth'));
    assert.deepEqual([(await R.standing('bankon.eth', BANKON)).ok, (await R.standing('bankon.eth', CLIENT)).ok, (await R.standing('mindx.eth', CLIENT)).ok, (await R.standing('mindx.eth', W666)).holds], [true, false, false, true]);
    assert.equal(await R.holderOf('nobody-holds-this-name-xq7.mindx.eth'), null); assert.equal(await R.holderOf('a.nobody-holds-this-name-xq7.eth'), null); assert.equal(await R.holderOf('not a name'), null); }),
  test('a wallet can show a name it does not hold', async () => { const s = await R.shownAs(CLIENT); console.log('     the client wallet shows as', s || 'nothing'); if (s === 'mindx.eth') assert.notEqual(await R.holderOf(s), CLIENT); }),
  test('Ethereum: the nine steps of the mindx.eth launch are there, the factory deployments with their addresses', async () => {
    const h = R.ethereum(W666); await h.next((e) => eth.push(e)); await Promise.all(eth.map(R.label));
    const made = eth.filter((e) => e.what === 'deployed').map((e) => e.contract.toLowerCase());
    assert.ok(made.includes('0x66600d1e6a6893c03026a7e232c5a949ee291666')); assert.ok(made.includes('0x6665a32c4e10131db66f693cdf00fa01191b6666')); assert.ok(eth.some((e) => !e.ok), 'the refused call is kept, and said'); }),
  test('Base: found with no index, newest first', async () => { const h = R.base(BANKON, 12); const r = await h.next((e) => bas.push(e)); await Promise.all(bas.map(R.label)); assert.ok(bas.length + r.transfers === 12, bas.length + ' + ' + r.transfers); assert.ok(bas.some((e) => e.contractName === 'iNFT_7857')); assert.equal(h.done, false); }),
  test('a wallet with no transactions', async () => { const a = '0x' + 'a1b2c3d4e5'.repeat(4), got = []; const x = R.ethereum(a), y = R.base(a); await x.next((e) => got.push(e)); await y.next((e) => got.push(e)); assert.ok(x.done && y.done && !got.length); }),
]);
for (const e of [...eth, ...bas].sort((a, b) => (a.time < b.time ? 1 : -1))) console.log('    ', e.time, e.chain, e.what, e.ok ? '' : 'REFUSED', e.contractName || '?', e.call, e.contract);

const cast = (...a) => execFileSync('cast', a, { encoding: 'utf8' }).trim(), key = '0x' + [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''), me = cast('wallet', 'address', key);
const rec = K.makeRecord({ name: 'mindx.eth', wallet: W666, made: '2026-12-26T00:00:00Z', title: 'The names <b>open</b>', statement: 'First day.\n\n</script><img src=x onerror=alert(1)>', entries: eth.slice(0, 6).map((e) => ({ ...e, note: 'a "note"', moment: true })) });
const doc = async (r, k) => { const sha = await K.digest(r), sig = cast('wallet', 'sign', '--private-key', k, K.messageOf(r, sha)); return K.documentOf(r, sha, sig, C, 'https://example.org/check'); };
await Promise.all([
  test('the document carries its record unchanged, and no markup of the writer’s', async () => { const h = await doc(rec, key), d = K.readDoc(h); assert.deepEqual(d.record, rec); assert.equal(d.sha256, await K.digest(rec)); assert.ok(!h.includes('<img') && !h.includes('<b>open') && h.match(/<\/script>/g).length === 1); }),
  test('a key signs for its own wallet; another wallet’s name on it is refused', async () => { const mine = K.makeRecord({ ...rec, wallet: me }), sha = await K.digest(mine), sig = cast('wallet', 'sign', '--private-key', key, K.messageOf(mine, sha)); assert.equal(await R.signedBy(mine, sha, sig), true); assert.equal(await R.signedBy(rec, await K.digest(rec), sig), false); assert.equal(await R.signedBy(mine, sha, '0x' + '00'.repeat(65)), false); assert.equal(await R.signedBy(mine, sha, 'nothing'), false); }),
  test('check: true builds pass, a forged signature does not', async () => { const r = await R.check(K.readDoc(await doc(rec, key))); assert.deepEqual(r.steps.map((s) => s[0]), [true, false, true, true]); assert.equal(r.ok, false); }),
  test('check: a build moved to another contract, time or outcome is found', async () => { for (const f of [(e) => { e.contract = BANKON; }, (e) => { e.time = '2020-01-01T00:00:00Z'; }, (e) => { e.ok = !e.ok; }, (e) => { e.what = e.what === 'called' ? 'deployed' : 'called'; }]) { const x = structuredClone(rec); f(x.entries[0]); const r = await R.check(K.readDoc(await doc(K.makeRecord(x), key))); assert.equal(r.steps[3][0], false); } }),
  test('check: a word changed after signing is found', async () => { const h = (await doc(rec, key)).replace('First day.', 'Last day.').replace('"statement":"First day.', '"statement":"Last day.'); const r = await R.check(K.readDoc(h)); assert.equal(r.steps[0][0], false); assert.equal(r.steps[1][0], false); }),
  test('an old build, whose receipt the first node no longer keeps, checks; unread is never called false', async () => {
    const h = '0x14c0d28dac3063874ec0301ba2adc4f826627ca09b0ac7f034363514b4d72851', old = K.makeRecord({ ...rec, name: 'bankon.mindx.eth', wallet: CLIENT, entries: [{ chain: 1, hash: h, block: 25678880, time: '2026-08-04T03:33:11Z', what: 'called', contract: '0x4C82D1fBFe28C977cBB58D8C7FF8FCF9F70a2cCA', ok: true }] }), d = K.readDoc(await doc(old, key));
    assert.equal((await R.check(d)).steps[3][0], true); const alone = structuredClone(C); delete alone.chains[1].older; const s = (await K.reader(alone).check(d)).steps[3][0]; assert.ok(s === null || s === true, String(s)); }),
  test('Base builds check too', async () => { const r = await R.check(K.readDoc(await doc(K.makeRecord({ ...rec, name: 'bankon.eth', wallet: BANKON, entries: bas }), key))); assert.deepEqual([r.steps[2][0], r.steps[3][0]], [true, true], r.steps[3][2]); }),
  test('Ethereum: contracts created directly are deployments, and a whole page of history checks', async () => {
    const all = [], h = R.ethereum(BANKON); await h.next((e) => all.push(e)); assert.ok(all.some((e) => e.what === 'deployed' && same(e.contract, '0xdf2C1836550c5711EF9c021cB0de86241dc1DEf3')));
    const r = await R.check(K.readDoc(await doc(K.makeRecord({ ...rec, name: 'bankon.eth', wallet: BANKON, entries: all }), key))); assert.equal(r.steps[3][0], true, r.steps[3][2]); }),
  test('what is not a record is refused with a sentence', async () => { for (const t of ['', '{}', 'x', '{"record":{"wallet":"0x1"}}', 'null']) assert.throws(() => K.readDoc(t), /\.$/); }),
]);
console.log(n - failed + ' of ' + n + ' passed'); process.exitCode = failed ? 1 : 0;
