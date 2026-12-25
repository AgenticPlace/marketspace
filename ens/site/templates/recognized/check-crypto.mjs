// node check-crypto.mjs : crypto.js against viem (a local install, used by this check only) and node's own ed25519
import * as C from './site/crypto.js';
import { webcrypto, generateKeyPairSync, sign } from 'node:crypto';
import os from 'node:os';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const v = await import(os.homedir() + '/agenticplace/agent/node_modules/viem/_esm/index.js'), va = await import(os.homedir() + '/agenticplace/agent/node_modules/viem/_esm/accounts/index.js'); let ok = 0, bad = 0;
const t = (name, cond) => { cond ? ok++ : (bad++, console.log('FAIL', name)); };
t('keccak empty', C.hex(C.keccak256(new Uint8Array(0))) === 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
for (const n of [1, 55, 135, 136, 137, 271, 272, 1000]) { const d = new Uint8Array(n).map((_, i) => (i * 31 + n) & 255); t('keccak ' + n, '0x' + C.hex(C.keccak256(d)) === v.keccak256(d)); }
const { privateKeyToAccount, generatePrivateKey } = va;
for (let i = 0; i < 12; i++) {
  const a = privateKeyToAccount(generatePrivateKey()), msg = 'example.org wants you to sign in with your Ethereum account:\n' + a.address + '\n\nNonce: ' + i + ' é ⛧';
  const sig = C.unhex(await a.signMessage({ message: msg }));
  t('recover ' + i, C.recoverAddress(C.personalHash(msg), sig) === a.address.toLowerCase());
  t('checksum ' + i, C.checksum(a.address.toLowerCase()) === a.address);
  t('other message refused ' + i, C.recoverAddress(C.personalHash(msg + '.'), sig) !== a.address.toLowerCase());
  const z = sig.slice(); z[64] -= 27; t('v as 0/1 ' + i, C.recoverAddress(C.personalHash(msg), z) === a.address.toLowerCase());
}
t('bad length', C.recoverAddress(new Uint8Array(32), new Uint8Array(64)) === null);
t('zero r', C.recoverAddress(new Uint8Array(32), new Uint8Array(65)) === null);
const { publicKey, privateKey } = generateKeyPairSync('ed25519'), raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32), m = C.utf8('sign in'), s = sign(null, m, privateKey);
t('ed25519 true', await C.ed25519Verify(raw, m, s) === true); t('ed25519 false', await C.ed25519Verify(raw, C.utf8('sign on'), s) === false);
t('base58 round trip', C.hex(C.unbase58(C.base58(raw))) === C.hex(raw)); t('base58 known', C.hex(C.unbase58('11111111111111111111111111111111')) === '00'.repeat(32));
t('token account', await C.tokenAccount('Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg', 'DcNnMuFxwhgV4WY1HVSaSEgr92bv2b1vUvEKiNxWqHdF') === '8Td3avFHbWJFqUrjdJG3tAr2F5mBThw8X1yQUNZaFNvF');
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
