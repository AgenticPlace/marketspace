// Stand-in for the two Node 'crypto' calls the ar.io SDK makes, for the browser.
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer';
const bytes = (d) => typeof d === 'string' ? new TextEncoder().encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d);
export function createHash(alg) {
  if (alg !== 'sha256') throw new Error('crypto shim: only sha256, asked for ' + alg);
  const h = sha256.create();
  const o = { update(d) { h.update(bytes(d)); return o; }, digest(enc) { const b = Buffer.from(h.digest()); return enc ? b.toString(enc) : b; } };
  return o;
}
export function randomBytes(n) { return Buffer.from(crypto.getRandomValues(new Uint8Array(n))); }
export default { createHash, randomBytes };
