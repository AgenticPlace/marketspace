/* crypto.js: the checks a login needs, in the browser, with no library.
   Copyright (C) 2026 Professor Codephreak · SPDX-License-Identifier: GPL-3.0-or-later
   keccak256 · secp256k1 public key recovery (the Ethereum family) · ed25519 through the browser (the Solana family)
   · base58 · EIP-55. Checked against viem in ../check.mjs. It verifies signatures; it never holds a key. */
const M64 = (1n << 64n) - 1n;
const RC = [0x1n, 0x8082n, 0x800000000000808an, 0x8000000080008000n, 0x808bn, 0x80000001n, 0x8000000080008081n, 0x8000000000008009n, 0x8an, 0x88n, 0x80008009n, 0x8000000an, 0x8000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n, 0x800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x80000001n, 0x8000000080008008n];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const rol = (v, n) => n ? ((v << BigInt(n)) | (v >> BigInt(64 - n))) & M64 : v;
function f1600(A) {
  const C = new Array(5), B = new Array(25);
  for (let r = 0; r < 24; r++) {
    for (let x = 0; x < 5; x++) C[x] = A[x] ^ A[x + 5] ^ A[x + 10] ^ A[x + 15] ^ A[x + 20];
    for (let x = 0; x < 5; x++) { const D = C[(x + 4) % 5] ^ rol(C[(x + 1) % 5], 1); for (let y = 0; y < 25; y += 5) A[x + y] ^= D; }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) B[y + 5 * ((2 * x + 3 * y) % 5)] = rol(A[x + 5 * y], ROT[x + 5 * y]);
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) A[x + y] = B[x + y] ^ (~B[(x + 1) % 5 + y] & M64 & B[(x + 2) % 5 + y]);
    A[0] ^= RC[r];
  }
}
export const utf8 = (s) => new TextEncoder().encode(s);
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (h) => { h = String(h).replace(/^0x/, ''); if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error('That is not hex.'); const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; };
export function keccak256(data) {
  const rate = 136, len = data.length, total = Math.floor(len / rate) * rate + rate, p = new Uint8Array(total);
  p.set(data); p[len] ^= 0x01; p[total - 1] ^= 0x80;
  const A = new Array(25).fill(0n), v = new DataView(p.buffer);
  for (let o = 0; o < total; o += rate) { for (let i = 0; i < 17; i++) A[i] ^= v.getBigUint64(o + i * 8, true); f1600(A); }
  const out = new Uint8Array(32), w = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) w.setBigUint64(i * 8, A[i], true);
  return out;
}

/* secp256k1 */
const P = (1n << 256n) - (1n << 32n) - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (a, m) => ((a % m) + m) % m;
function inv(a, m) { let [x, y, u, v] = [mod(a, m), m, 1n, 0n]; while (x > 1n) { if (y === 0n) throw new Error('no inverse'); const q = x / y; [x, y] = [y, x % y]; [u, v] = [v, u - q * v]; if (x === 0n) throw new Error('no inverse'); } return mod(u, m); }
function pow(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
function add(a, b) {
  if (!a) return b; if (!b) return a;
  const [x1, y1] = a, [x2, y2] = b; let l;
  if (x1 === x2) { if (mod(y1 + y2, P) === 0n) return null; l = 3n * x1 * x1 * inv(2n * y1, P) % P; } else l = mod(y2 - y1, P) * inv(mod(x2 - x1, P), P) % P;
  const x3 = mod(l * l - x1 - x2, P); return [x3, mod(l * (x1 - x3) - y1, P)];
}
export function mul(k, pt = G) { let r = null, a = pt; k = mod(k, N); while (k > 0n) { if (k & 1n) r = add(r, a); a = add(a, a); k >>= 1n; } return r; }
const big = (b) => BigInt('0x' + (hex(b) || '0')), b32 = (n) => unhex(n.toString(16).padStart(64, '0'));
/* the address that made this 65-byte signature over this 32-byte hash, or null */
export function recoverAddress(hash, sig) {
  if (sig.length !== 65) return null;
  const r = big(sig.subarray(0, 32)), s = big(sig.subarray(32, 64)); let v = sig[64]; if (v >= 27) v -= 27;
  if (v > 1 || r <= 0n || r >= N || s <= 0n || s >= N) return null;
  const y2 = mod(r * r * r + 7n, P); let y = pow(y2, (P + 1n) / 4n, P); if (y * y % P !== y2) return null;
  if (Number(y & 1n) !== v) y = P - y;
  const ri = inv(r, N), Q = add(mul(mod(s * ri, N), [r, y]), mul(mod(-big(hash) * ri, N)));
  if (!Q) return null;
  const pub = new Uint8Array(64); pub.set(b32(Q[0])); pub.set(b32(Q[1]), 32);
  return '0x' + hex(keccak256(pub).subarray(12));
}
/* EIP-191: what personal_sign signs */
export function personalHash(message) { const m = utf8(message), pre = utf8('\x19Ethereum Signed Message:\n' + m.length), all = new Uint8Array(pre.length + m.length); all.set(pre); all.set(m, pre.length); return keccak256(all); }
export function checksum(address) { const a = address.toLowerCase().replace(/^0x/, ''), h = hex(keccak256(utf8(a))); return '0x' + a.split('').map((c, i) => parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c).join(''); }
export const isEvmAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');

/* the Solana family */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function unbase58(s) { let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('That is not base58.'); n = n * 58n + BigInt(i); } let h = n.toString(16); if (h.length % 2) h = '0' + h; const body = n ? unhex(h) : new Uint8Array(0); let z = 0; while (s[z] === '1') z++; const o = new Uint8Array(z + body.length); o.set(body, z); return o; }
export function base58(b) { let n = big(b), s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (let i = 0; i < b.length && b[i] === 0; i++) s = '1' + s; return s; }
/* true, false, or null when this browser cannot check ed25519 (the caller must then say "not checked") */
export async function ed25519Verify(publicKey, message, signature) {
  try { const k = await crypto.subtle.importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']); return await crypto.subtle.verify({ name: 'Ed25519' }, k, signature, message); } catch (e) { return null; }
}

/* Solana: the address of the account that holds one token for one owner (the associated token account).
   A program-derived address is a SHA-256 that is NOT a point on the ed25519 curve; the bump counts down from 255. */
const P25 = (1n << 255n) - 19n, D25 = mod(-121665n * inv(121666n, P25), P25);
function onCurve(b) { let y = 0n; for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? b[i] & 127 : b[i]); if (y >= P25) return false; const y2 = y * y % P25, u = mod(y2 - 1n, P25), v = mod(D25 * y2 + 1n, P25), x2 = u * inv(v, P25) % P25; return x2 === 0n || pow(x2, (P25 - 1n) / 2n, P25) === 1n; }
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export async function tokenAccount(owner, mint, program = TOKEN) {
  const seeds = [unbase58(owner), unbase58(program), unbase58(mint)], tail = [unbase58(ATA), utf8('ProgramDerivedAddress')];
  for (let bump = 255; bump >= 0; bump--) {
    const parts = [...seeds, new Uint8Array([bump]), ...tail], all = new Uint8Array(parts.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', all)); if (!onCurve(h)) return base58(h);
  }
  throw new Error('No address could be derived.');
}
