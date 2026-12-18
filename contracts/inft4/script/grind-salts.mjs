#!/usr/bin/env node
/* grind-salts.mjs: find Create3d salt labels whose address starts with a chosen pattern.
 *
 *   node contracts/inft4/script/grind-salts.mjs <stem> <hexPrefix> [hits=5] [deployer]
 *   node contracts/inft4/script/grind-salts.mjs deltaverse.inftevolution. e7857
 *
 * address = f(factory, deployer, keccak256(label)), exactly as contracts/create3d/src computes it:
 *   ns = keccak(deployer ++ salt); proxy = keccak(0xff ++ factory ++ ns ++ keccak(proxy initcode))[12:];
 *   address = keccak(0xd6 0x94 ++ proxy ++ 0x01)[12:]
 * It writes nothing: it prints JSON lines. A pick is checked against the live factory's addressOf() before it is
 * recorded (config/salt-candidates.json says how). A small local tool, so that grinding for this suite leaves the
 * DeltaVerse salt grinder's ledgers alone. Needs @noble/hashes (agent/node_modules). */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(new URL('../../../bridge/drawbridge/package.json', import.meta.url));
const { keccak256 } = require('js-sha3');
const keccak_256 = (b) => new Uint8Array(keccak256.arrayBuffer(b));

const [stem, want, hitsArg, deployerArg] = process.argv.slice(2);
if (!stem || !/^[0-9a-f]+$/.test(want || '')) { console.error('usage: grind-salts.mjs <stem> <lowercase hex prefix> [hits] [deployer]'); process.exit(2); }
const hits = Number(hitsArg || 5);
const hex = (s) => Uint8Array.from(s.replace(/^0x/, '').match(/../g).map((b) => parseInt(b, 16)));
const FACTORY = hex('a5A2581d564248801cc5e06DbB764c99c170320A');
const DEPLOYER = hex(deployerArg || '10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169');
const PROXY_HASH = keccak_256(hex('67363d3d37363d34f03d5260086018f3'));
const enc = new TextEncoder();
const nsIn = new Uint8Array(52); nsIn.set(DEPLOYER, 0);
const c2 = new Uint8Array(85); c2[0] = 0xff; c2.set(FACTORY, 1); c2.set(PROXY_HASH, 53);
const rlp = new Uint8Array(23); rlp[0] = 0xd6; rlp[1] = 0x94; rlp[22] = 0x01;
const wantNib = [...want].map((c) => parseInt(c, 16));

export function addressOf(label) {
  nsIn.set(keccak_256(enc.encode(label)), 20);
  c2.set(keccak_256(nsIn), 21);
  rlp.set(keccak_256(c2).subarray(12), 2);
  return keccak_256(rlp).subarray(12);
}
const toHex = (b) => '0x' + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // self-test: a recorded salt of this deployer
  if (!deployerArg && toHex(addressOf('deltaverse.inft7857.pisfuu8j')) !== '0x78574539373cbca9b2bfbf9df15c97a6e3bd5d88') { console.error('self-test failed'); process.exit(1); }
  let found = 0; const t0 = Date.now();
  for (let i = 0; found < hits; i++) {
    const label = stem + i.toString(36);
    const a = addressOf(label);
    let ok = true;
    for (let n = 0; n < wantNib.length; n++) { const v = n & 1 ? a[n >> 1] & 15 : a[n >> 1] >> 4; if (v !== wantNib[n]) { ok = false; break; } }
    if (ok) { found++; console.log(JSON.stringify({ label, address: toHex(a), tried: i + 1, seconds: Math.round((Date.now() - t0) / 1000) })); }
  }
}
