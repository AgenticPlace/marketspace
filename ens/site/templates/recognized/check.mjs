// node check.mjs : everything that can be checked without a browser or another package
import * as C from './site/crypto.js'; import * as A from './site/assets.js'; import { slotOf, doors, sameAddress } from './site/slot.js'; import { messageFor } from './site/login.js';
import fs from 'node:fs'; import { webcrypto, generateKeyPairSync, sign } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
let ok = 0, bad = 0; const t = (name, cond) => { cond ? ok++ : (bad++, console.log('FAIL', name)); };
t('keccak empty', C.hex(C.keccak256(new Uint8Array(0))) === 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
t('keccak abc', C.hex(C.keccak256(C.utf8('abc'))) === '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
t('checksum', C.checksum('0x10f7ee226b16bea7f365dc1edef159fc1957d169') === '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169');
// a signature made here with the textbook steps, recovered by recoverAddress
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, big = (b) => BigInt('0x' + C.hex(b)), b32 = (n) => C.unhex(n.toString(16).padStart(64, '0'));
const inv = (a, m) => { let [x, y, u, v] = [((a % m) + m) % m, m, 1n, 0n]; while (x > 1n) { const q = x / y; [x, y] = [y, x % y]; [u, v] = [v, u - q * v]; } return ((u % m) + m) % m; };
for (let i = 1n; i <= 6n; i++) {
  const d = big(C.keccak256(b32(i))) % N, Q = C.mul(d), pub = new Uint8Array(64); pub.set(b32(Q[0])); pub.set(b32(Q[1]), 32); const addr = '0x' + C.hex(C.keccak256(pub).subarray(12));
  const msg = messageFor({ domain: 'acme_overlord.ar.io', uri: 'https://acme_overlord.ar.io/', statement: 'Sign in.', family: 'evm', chainRef: '1', address: C.checksum(addr), nonce: 'n' + i, issued: 'a', expires: 'b' });
  const z = big(C.personalHash(msg)), k = big(C.keccak256(b32(i + 99n))) % N, R = C.mul(k), r = R[0] % N; let s = inv(k, N) * (z + r * d) % N, v = Number(R[1] & 1n); if (s > N / 2n) { s = N - s; v ^= 1; }
  const sig = new Uint8Array(65); sig.set(b32(r)); sig.set(b32(s), 32); sig[64] = 27 + v;
  t('recover ' + i, C.recoverAddress(C.personalHash(msg), sig) === addr); t('other text refused ' + i, C.recoverAddress(C.personalHash(msg + ' '), sig) !== addr);
}
t('private key 1 is the known address', (() => { const Q = C.mul(1n), p = new Uint8Array(64); p.set(b32(Q[0])); p.set(b32(Q[1]), 32); return C.hex(C.keccak256(p).subarray(12)) === '7e5f4552091a69125d5dfcb7b8c2659029395bdf'; })());
t('bad length', C.recoverAddress(new Uint8Array(32), new Uint8Array(64)) === null); t('zero r', C.recoverAddress(new Uint8Array(32), new Uint8Array(65)) === null);
const { publicKey, privateKey } = generateKeyPairSync('ed25519'), raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32), m = C.utf8('sign in'), sg = sign(null, m, privateKey);
t('ed25519 true', await C.ed25519Verify(raw, m, sg) === true); t('ed25519 false', await C.ed25519Verify(raw, C.utf8('sign on'), sg) === false);
t('base58', C.hex(C.unbase58(C.base58(raw))) === C.hex(raw));
t('token account', await C.tokenAccount('Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg', 'DcNnMuFxwhgV4WY1HVSaSEgr92bv2b1vUvEKiNxWqHdF') === '8Td3avFHbWJFqUrjdJG3tAr2F5mBThw8X1yQUNZaFNvF');
// amounts
t('show', A.show(1234567890000000000000n, 18) === '1,234.5678' && A.show(1n, 18) === '< 0.0001' && A.show(0n, 18) === '0' && A.show(5n, 0) === '5'); t('units', A.units('1.5', 6) === 1500000n && A.units('1000000', 18) === 10n ** 24n);
// the ladder
const cfg = JSON.parse(fs.readFileSync(new URL('./site/site.json', import.meta.url))), a = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169';
const tific = { key: 'eip155:1:0x99999923fab5d50df0f3b2f89a49d18ec82bea79', state: 'held', amount: 10n ** 18n, decimals: 18, symbol: 'TIFIC', chainName: 'Ethereum' };
t('no wallet', A.rung(cfg, {}).rung === 'public'); t('unsigned stays participant', A.rung(cfg, { address: a, signed: false, rows: [tific], slotOwner: true }).rung === 'participant');
t('signed', A.rung(cfg, { address: a, signed: true, rows: [] }).rung === 'recognized'); t('holder', A.rung(cfg, { address: a, signed: true, rows: [tific] }).rung === 'holder');
t('under the minimum', A.rung(cfg, { address: a, signed: true, rows: [{ ...tific, amount: 10n ** 17n }] }).rung === 'recognized');
t('unreachable is not counted, and said', /could not be read/.test(A.rung(cfg, { address: a, signed: true, rows: [{ ...tific, state: 'unreachable', amount: undefined }] }).why));
t('slot owner', A.rung(cfg, { address: a, signed: true, rows: [], slotOwner: true }).rung === 'owner'); t('listed owner', A.rung({ ...cfg, recognition: { owners: [a.toLowerCase()] } }, { address: a, signed: true }).rung === 'owner');
// the slot
t('slot on ar.io', slotOf('acme_overlord.ar.io').name === 'acme_overlord' && slotOf('acme_overlord.ar.io').gateway === 'ar.io'); t('slot on permagate', slotOf('acme_overlord.permagate.io').gateway === 'permagate.io');
t('own domain: none', slotOf('example.org') === null && slotOf('acme_other.ar.io') === null); t('from settings', slotOf('example.org', { label: 'acme' }).name === 'acme_overlord');
t('doors', doors(slotOf('acme_overlord.permagate.io')).edit === 'https://overlord_overlord.permagate.io/?edit=acme' && doors(null).mint === 'https://overlord_overlord.ar.io/');
t('doors at a named minter', doors(slotOf('acme_overlord.ar.io'), { minterUrl: 'https://example.org/m/names.html' }).edit === 'https://example.org/m/names.html?edit=acme' && doors(null, { minterUrl: 'https://example.org/m/names.html' }).edit === 'https://example.org/m/names.html' && doors(null, { minterUrl: 'javascript:alert(1)' }).mint === 'https://overlord_overlord.ar.io/');
t('a Solana owner is matched exactly', A.rung({ recognition: { owners: ['Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg'] } }, { address: 'Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg', signed: true }).rung === 'owner' && A.rung({ recognition: { owners: ['Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg'] } }, { address: 'dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg', signed: true }).rung !== 'owner');
t('same address', sameAddress(a, a.toLowerCase()) && !sameAddress('Dhma3', 'dhma3') && !sameAddress('', ''));
// the folder
const FREE = 107520 - 1024; let total = 0;
for (const f of fs.readdirSync(new URL('./site/', import.meta.url))) { const n = fs.statSync(new URL('./site/' + f, import.meta.url)).size; total += n; t(f + ' under the free size (' + n + ')', n <= FREE); }
const html = fs.readFileSync(new URL('./site/index.html', import.meta.url), 'utf8'); t('no remote script, style or picture', !/(src|href)="https?:/.test(html.replace(/<meta[^>]*>/g, ''))); t('scripts from its own folder only', html.includes("script-src 'self'"));
t('settings parse, rooms use known rungs', (cfg.rooms || []).every((r) => A.RUNGS.includes(r.rung)) && cfg.chains.every((c) => Array.isArray(c.rpc) && c.rpc.every((u) => u.startsWith('https://'))));
console.log(ok + ' passed, ' + bad + ' failed · folder ' + total + ' bytes'); process.exit(bad ? 1 : 0);
