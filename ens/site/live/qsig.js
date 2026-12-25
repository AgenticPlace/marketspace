// SPDX-License-Identifier: GPL-3.0-or-later
/* qsig.js: quantumsig in one file, for a page (it is a module: load it with type="module"). Made by tools/bundle.py from sha256.js, schemes/ and quantumsig.js;
 * do not edit it here. https://github.com/cypherpunk4096/quantumsig */
// SPDX-License-Identifier: GPL-3.0-or-later
/* sha256.js: SHA-256 (FIPS 180-4), synchronous, no dependencies. A hash-based signature takes hundreds of
 * thousands of hashes to make a key; an awaited call for each would be far slower. Checked in test/ against the
 * platform's own SHA-256. */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
const W = new Uint32Array(64);

/** sha256(...parts): the digest of the parts joined, as 32 bytes. Each part is a Uint8Array. */
function sha256(...parts) {
  let len = 0; for (const p of parts) len += p.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6); let o = 0;
  for (const p of parts) { padded.set(p, o); o += p.length; }
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(len / 0x20000000)); view.setUint32(padded.length - 4, (len << 3) >>> 0);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((x, i) => ov.setUint32(i * 4, x >>> 0));
  return out;
}
// SPDX-License-Identifier: GPL-3.0-or-later
/* Ed25519 through the platform's own WebCrypto. NOT quantum-safe: it is here as the classical half of a hybrid
 * signature, so that a signature is no weaker today than the one everyone already trusts. */
const ed25519 = {
  id: 0x0001, name: 'Ed25519', stateful: false, quantum: 'none: broken by a large quantum computer',
  async keygen() {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    return { publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)), secret: pair.privateKey };
  },
  async sign(secret, msg) { return new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, secret, msg)); },
  /** The secret as text (PKCS#8 in hex), and back. */
  async exportSecret(secret) { return [...new Uint8Array(await crypto.subtle.exportKey('pkcs8', secret))].map((x) => x.toString(16).padStart(2, '0')).join(''); },
  async importSecret(text) { return crypto.subtle.importKey('pkcs8', Uint8Array.from(text.match(/../g).map((x) => parseInt(x, 16))), { name: 'Ed25519' }, true, ['sign']); },
  /** The public key this secret signs for (the key must be extractable, as made and imported here). */
  async publicOf(secret) { const x = (await crypto.subtle.exportKey('jwk', secret)).x.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(x), (c) => c.charCodeAt(0)); },
  async verify(publicKey, msg, sig) {
    try { const k = await crypto.subtle.importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']); return await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, msg); }
    catch (e) { return false; }
  },
};
// SPDX-License-Identifier: GPL-3.0-or-later
/* QS-HASH-1: a hash-based signature. Its only assumption is SHA-256, which no known quantum algorithm breaks
 * (Grover's search halves the exponent; 256 bits leave 128).
 *
 * It is the classic construction: one-time signatures (Winternitz, w = 16, with a checksum) whose public keys are
 * the leaves of a Merkle tree; the tree's root is the public key. Every hash is keyed by the public seed and by an
 * address saying where in the structure it is used, as in XMSS and SPHINCS+. Every hash has one layout:
 * domain | address (16, its first 4 bytes say what the hash is for) | public seed | the rest. It is OUR OWN ENCODING: it does not
 * claim to be RFC 8391 (XMSS) or FIPS 205 (SLH-DSA), is not interoperable with them, and HAS NOT BEEN AUDITED.
 *
 * STATEFUL. A key signs 2^height messages, each with its own leaf, and A LEAF USED TWICE GIVES THE KEY AWAY.
 * sign() takes the next leaf and moves the counter in the secret object before it returns; whoever keeps the
 * secret must store the moved counter BEFORE letting the signature out, and must never restore an older copy.
 *
 * Sizes, height 8 (256 signatures): public key 65 bytes, signature 2,436 bytes.
 *   public key  = seed(32) | root(32) | height(1)
 *   signature   = leaf(4) | r(32) | 67 chain values (32 each) | height path nodes (32 each)
 */

const N = 32, LEN1 = 64, LEN2 = 3, LEN = LEN1 + LEN2, WMAX = 15;
const T_CHAIN = 0, T_LEAF = 1, T_NODE = 2, T_SECRET = 3, T_MSG = 4;
const DOMAIN = new TextEncoder().encode('quantumsig/QS-HASH-1/v1\0');

/** The address of one hash: what it is for (type) and where (a, b, c). 16 bytes. */
function addr(type, a, b, c) {
  const x = new Uint8Array(16), v = new DataView(x.buffer);
  v.setUint32(0, type); v.setUint32(4, a >>> 0); v.setUint32(8, b >>> 0); v.setUint32(12, c >>> 0); return x;
}
const u32 = (n) => { const x = new Uint8Array(4); new DataView(x.buffer).setUint32(0, n >>> 0); return x; };
const eq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

/** One chain: `steps` hashes on from position `start`. */
function chain(seed, x, leaf, i, start, steps) {
  for (let s = start; s < start + steps; s++) x = sha256(DOMAIN, addr(T_CHAIN, leaf, i, s), seed, x);
  return x;
}
/** The 67 digits (0..15) a digest is signed as: its 64 nibbles, then 3 for the checksum that stops a forger raising them. */
function digits(d) {
  const out = new Uint8Array(LEN); let sum = 0;
  for (let i = 0; i < N; i++) { out[2 * i] = d[i] >> 4; out[2 * i + 1] = d[i] & 15; }
  for (let i = 0; i < LEN1; i++) sum += WMAX - out[i];
  out[LEN1] = (sum >> 8) & 15; out[LEN1 + 1] = (sum >> 4) & 15; out[LEN1 + 2] = sum & 15;
  return out;
}
const secretOf = (skSeed, seed, leaf, i) => sha256(DOMAIN, addr(T_SECRET, leaf, i, 0), seed, skSeed);
const leafOf = (seed, leaf, tops) => sha256(DOMAIN, addr(T_LEAF, leaf, 0, 0), seed, ...tops);
const nodeOf = (seed, height, index, l, r) => sha256(DOMAIN, addr(T_NODE, height, index, 0), seed, l, r);
/** The digest that is signed: bound to the key, the leaf and fresh randomness, so a collision found ahead of time is no use. */
const digestOf = (r, seed, root, leaf, msg) => sha256(DOMAIN, addr(T_MSG, leaf, 0, 0), seed, root, r, msg);

function leafKey(skSeed, seed, leaf) {
  const tops = []; for (let i = 0; i < LEN; i++) tops.push(chain(seed, secretOf(skSeed, seed, leaf, i), leaf, i, 0, WMAX));
  return leafOf(seed, leaf, tops);
}
/** Every level of the tree, leaves first. levels[h][0] is the root. */
function tree(seed, leaves) {
  const levels = [leaves];
  for (let h = 0; levels[h].length > 1; h++) {
    const row = []; for (let i = 0; i < levels[h].length; i += 2) row.push(nodeOf(seed, h + 1, i >> 1, levels[h][i], levels[h][i + 1]));
    levels.push(row);
  }
  return levels;
}

/** The counter must be a whole number from 0 to 2^height. Anything else (missing, text, a fraction) is refused:
 *  a counter that is not a number would sign every message with leaf 0, and a leaf used twice gives the key away. */
function nextOf(secret) {
  const n = secret.next, h = secret.height;
  if (!Number.isInteger(h) || h < 1 || h > 16 || !Number.isInteger(n) || n < 0 || n > 1 << h) throw new Error('This key has no sound counter. Do not sign with it.');
  return n;
}
const unhex = (h, bytes) => { if (typeof h !== 'string' || h.length !== bytes * 2 || !/^[0-9a-f]*$/.test(h)) throw new Error('Not a QS-HASH-1 secret'); return Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16))); };

const hash1 = {
  id: 0x0101, name: 'QS-HASH-1', stateful: true, quantum: 'hash-based: rests on SHA-256 alone',
  /** opts.height 1..16 (default 8: 256 signatures). opts.seed: 64 bytes to make the key from (tests); else random. */
  async keygen(opts = {}) {
    const height = opts.height ?? 8; if (!Number.isInteger(height) || height < 1 || height > 16) throw new Error('height is 1 to 16');
    const rnd = opts.seed ?? crypto.getRandomValues(new Uint8Array(64)); if (rnd.length !== 64) throw new Error('seed is 64 bytes');
    const skSeed = rnd.slice(0, 32), seed = rnd.slice(32), leaves = [];
    for (let i = 0; i < 1 << height; i++) leaves.push(leafKey(skSeed, seed, i));
    const levels = tree(seed, leaves), root = levels[height][0];
    const publicKey = new Uint8Array(65); publicKey.set(seed, 0); publicKey.set(root, 32); publicKey[64] = height;
    return { publicKey, secret: { scheme: 'QS-HASH-1', height, skSeed, seed, root, levels, next: 0 } };
  },
  /** The leaf a signature used: what a stateful key must never use again. */
  counterOf(sig) { return new DataView(sig.buffer, sig.byteOffset, 4).getUint32(0); },
  /** How many signatures the key has left. */
  left(secret) { return (1 << secret.height) - nextOf(secret); },
  /** The public key this secret signs for. */
  publicOf(secret) { const p = new Uint8Array(65); p.set(secret.seed, 0); p.set(secret.root, 32); p[64] = secret.height; return p; },
  /** Move the counter up to n if it is lower; never down, never past the end. */
  moveTo(secret, n) { const now = nextOf(secret); if (!Number.isInteger(n) || n < 0) throw new Error('A counter is a whole number'); secret.next = Math.max(now, Math.min(n, 1 << secret.height)); },
  /** The 67 digits a digest is signed as (for tests). */
  digits,
  /** opts.r: the 32 bytes of randomness to use (test vectors only); else fresh. */
  async sign(secret, msg, opts = {}) {
    const leaf = nextOf(secret); if (leaf >= 1 << secret.height) throw new Error('This key has signed all it can. Make a new key.');
    secret.next = leaf + 1;   // moved first: a failure after this wastes a leaf, which is safe; reusing one is not
    const r = opts.r ?? crypto.getRandomValues(new Uint8Array(N)); if (!(r instanceof Uint8Array) || r.length !== N) throw new Error('r is 32 bytes');
    const d = digits(digestOf(r, secret.seed, secret.root, leaf, msg));
    const sig = new Uint8Array(4 + N + LEN * N + secret.height * N); let o = 0;
    sig.set(u32(leaf), o); o += 4; sig.set(r, o); o += N;
    for (let i = 0; i < LEN; i++) { sig.set(chain(secret.seed, secretOf(secret.skSeed, secret.seed, leaf, i), leaf, i, 0, d[i]), o); o += N; }
    for (let h = 0, idx = leaf; h < secret.height; h++, idx >>= 1) { sig.set(secret.levels[h][idx ^ 1], o); o += N; }
    return sig;
  },
  async verify(publicKey, msg, sig) {
    if (!(publicKey instanceof Uint8Array) || publicKey.length !== 65) return false;
    const seed = publicKey.subarray(0, 32), root = publicKey.subarray(32, 64), height = publicKey[64];
    if (height < 1 || height > 16 || !(sig instanceof Uint8Array) || sig.length !== 4 + N + LEN * N + height * N) return false;
    const leaf = new DataView(sig.buffer, sig.byteOffset, 4).getUint32(0); if (leaf >= 1 << height) return false;
    const r = sig.subarray(4, 4 + N), d = digits(digestOf(r, seed, root, leaf, msg)), tops = []; let o = 4 + N;
    for (let i = 0; i < LEN; i++) { tops.push(chain(seed, sig.slice(o, o + N), leaf, i, d[i], WMAX - d[i])); o += N; }
    let node = leafOf(seed, leaf, tops);
    for (let h = 0, idx = leaf; h < height; h++, idx >>= 1) { const sib = sig.subarray(o, o + N); o += N; node = idx & 1 ? nodeOf(seed, h + 1, idx >> 1, sib, node) : nodeOf(seed, h + 1, idx >> 1, node, sib); }
    return eq(node, root);
  },
  /** The secret as JSON-safe text, counter included, and back. Store it before a signature leaves; never restore an older one. */
  exportSecret(s) { const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return JSON.stringify({ scheme: s.scheme, height: s.height, skSeed: hex(s.skSeed), seed: hex(s.seed), next: s.next }); },
  async importSecret(text) {
    const j = JSON.parse(text);
    if (!j || j.scheme !== 'QS-HASH-1') throw new Error('Not a QS-HASH-1 secret');
    nextOf(j);   // refuse a missing or damaged counter BEFORE the key can sign
    const seed64 = new Uint8Array(64); seed64.set(unhex(j.skSeed, 32), 0); seed64.set(unhex(j.seed, 32), 32);
    const k = await this.keygen({ height: j.height, seed: seed64 }); k.secret.next = j.next; return k.secret;
  },
};
// SPDX-License-Identifier: GPL-3.0-or-later
/* quantumsig: signatures that can change scheme without changing shape.
 *
 * A signature here is `bytes`: an envelope holding one or more parts, each made by a named scheme. A verifier asks
 * that EVERY part be good, so a hybrid (a classical part and a post-quantum part) is as strong as the stronger of
 * the two. New schemes are added with register(); nothing that holds a signature or a key has to change.
 *
 *   envelope  = "QSIG" | version(1) = 1 | parts(1) | part...
 *   key set   = "QPUB" | version(1) = 1 | parts(1) | part...
 *   part      = scheme id (2, big-endian) | length (4, big-endian) | bytes
 *
 * What a part signs is not the bare message: it is bound to this format, the purpose given (context) and the whole
 * key set, so a part cannot be lifted into another envelope, another use, or a set with a scheme taken away.
 *   signed    = "quantumsig/1\0" | len(context)(2) | context | sha256(key set) | message
 *
 * No dependencies. Runs in a browser and in Node 20 or later. Unaudited: see README.md. */

export const VERSION = 1;
const enc = new TextEncoder(), SIG = enc.encode('QSIG'), PUB = enc.encode('QPUB'), HEAD = enc.encode('quantumsig/1\0');
const schemes = new Map();

/** Ids kept for schemes not written yet, so they are never given to anything else. */
export const RESERVED = { 0x0201: 'ML-DSA-44 (FIPS 204)', 0x0202: 'ML-DSA-65 (FIPS 204)', 0x0203: 'ML-DSA-87 (FIPS 204)', 0x0301: 'SLH-DSA-SHA2-128s (FIPS 205)', 0x0401: 'Falcon-1024' };

/** Add a scheme: { id (1..65535), name, stateful, keygen(opts), sign(secret, msg), verify(publicKey, msg, sig) }. */
export function register(s) {
  for (const f of ['keygen', 'sign', 'verify']) if (typeof s[f] !== 'function') throw new Error('A scheme needs ' + f + '()');
  if (!Number.isInteger(s.id) || s.id < 1 || s.id > 0xffff) throw new Error('A scheme id is 1 to 65535');
  if (schemes.has(s.id) && schemes.get(s.id) !== s) throw new Error('Scheme id ' + s.id + ' is taken by ' + schemes.get(s.id).name);
  if (typeof s.name !== 'string' || !s.name) throw new Error('A scheme needs a name');
  for (const o of schemes.values()) if (o !== s && o.name === s.name) throw new Error('The name ' + s.name + ' is taken by scheme id ' + o.id);
  if (RESERVED[s.id] && !RESERVED[s.id].startsWith(s.name)) throw new Error('Scheme id ' + s.id + ' is kept for ' + RESERVED[s.id]);
  schemes.set(s.id, s); return s;
}
export const scheme = (idOrName) => schemes.get(idOrName) ?? [...schemes.values()].find((s) => s.name === idOrName);
export const list = () => [...schemes.values()].map((s) => ({ id: s.id, name: s.name, stateful: !!s.stateful, quantum: s.quantum ?? '' }));
register(ed25519); register(hash1);

function pack(magic, parts) {
  if (!parts.length || parts.length > 255) throw new Error('1 to 255 parts');
  const out = new Uint8Array(6 + parts.reduce((n, p) => n + 6 + p.bytes.length, 0)), v = new DataView(out.buffer);
  out.set(magic, 0); out[4] = VERSION; out[5] = parts.length; let o = 6;
  for (const p of parts) { v.setUint16(o, p.id); v.setUint32(o + 2, p.bytes.length); out.set(p.bytes, o + 6); o += 6 + p.bytes.length; }
  return out;
}
function unpack(magic, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 6) throw new Error('Too short');
  for (let i = 0; i < 4; i++) if (bytes[i] !== magic[i]) throw new Error('Not a quantumsig ' + (magic === SIG ? 'signature' : 'key set'));
  if (bytes[4] !== VERSION) throw new Error('Version ' + bytes[4] + ' is not known');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), parts = []; let o = 6;
  for (let i = 0; i < bytes[5]; i++) {
    if (o + 6 > bytes.length) throw new Error('Cut short');
    const id = v.getUint16(o), len = v.getUint32(o + 2); if (o + 6 + len > bytes.length) throw new Error('Cut short');
    parts.push({ id, bytes: bytes.subarray(o + 6, o + 6 + len) }); o += 6 + len;
  }
  if (o !== bytes.length || !parts.length) throw new Error('Bytes left over');
  return parts;
}
function bound(context, keySet, message) {
  const c = enc.encode(context ?? ''); if (c.length > 0xffff) throw new Error('The context is too long');
  const h = sha256(keySet), out = new Uint8Array(HEAD.length + 2 + c.length + 32 + message.length); let o = 0;
  out.set(HEAD, o); o += HEAD.length; out[o] = c.length >> 8; out[o + 1] = c.length & 255; o += 2; out.set(c, o); o += c.length; out.set(h, o); o += 32; out.set(message, o);
  return out;
}

/** Make a key of one or more schemes, e.g. keygen(['Ed25519', 'QS-HASH-1'], { 'QS-HASH-1': { height: 8 } }).
 *  Returns { publicKey: bytes (the key set), secret: { parts: [{ id, secret }], publicKey } }. Two parts of one scheme are refused. */
export async function keygen(names = ['Ed25519', 'QS-HASH-1'], opts = {}) {
  const made = [];
  for (const n of names) {
    const s = scheme(n); if (!s) throw new Error('No scheme ' + n);
    if (made.some((m) => m.id === s.id)) throw new Error(s.name + ' is asked for twice');
    const k = await s.keygen(opts[s.name] ?? opts[s.id] ?? {}); made.push({ id: s.id, publicKey: k.publicKey, secret: k.secret });
  }
  const publicKey = pack(PUB, made.map((m) => ({ id: m.id, bytes: m.publicKey })));
  return { publicKey, secret: { publicKey, parts: made.map((m) => ({ id: m.id, secret: m.secret })) } };
}
/** Sign with every part of the key. context names the use ('arweave-manifest', 'login', ...). Returns the envelope.
 *  With a stateful part, store the secret's new state before letting the signature out. */
export async function sign(secret, message, context = '') {
  const m = bound(context, secret.publicKey, message), parts = [];
  for (const p of secret.parts) parts.push({ id: p.id, bytes: await schemes.get(p.id).sign(p.secret, m) });
  return pack(SIG, parts);
}
/** True only if the envelope has exactly the key set's schemes, in its order, and every part is good.
 *  opts.need: names or ids the key set must hold, e.g. { need: ['QS-HASH-1'] }: refuses a key set without them. */
export async function verify(publicKey, message, signature, context = '', opts = {}) {
  let keys, sigs; try { keys = unpack(PUB, publicKey); sigs = unpack(SIG, signature); } catch (e) { return false; }
  if (keys.length !== sigs.length) return false;
  if (new Set(keys.map((k) => k.id)).size !== keys.length) return false;
  for (const n of opts.need ?? []) { const s = scheme(n); if (!s || !keys.some((k) => k.id === s.id)) return false; }
  const m = bound(context, publicKey, message);
  for (let i = 0; i < keys.length; i++) {
    const s = schemes.get(keys[i].id); if (!s || sigs[i].id !== keys[i].id) return false;
    let ok = false; try { ok = await s.verify(keys[i].bytes, m, sigs[i].bytes); } catch (e) { ok = false; }
    if (ok !== true) return false;
  }
  return true;
}
/** The whole secret as text, to keep in a file, and back. It carries each stateful part's counter: with such a
 *  part, save it again after EVERY signature, before the signature leaves, and never go back to an older copy.
 *  opts.atLeast { scheme name: n }: on the way back, a stateful part's counter is moved up to n if it is lower
 *  (what is known to have been signed already, e.g. from what is published). It is never moved down. */
export async function exportSecret(secret) {
  const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(''), parts = [];
  for (const p of secret.parts) { const s = schemes.get(p.id); if (!s.exportSecret) throw new Error(s.name + ' cannot be written out'); parts.push({ id: p.id, name: s.name, secret: await s.exportSecret(p.secret) }); }
  return JSON.stringify({ qsig: VERSION, publicKey: hex(secret.publicKey), fingerprint: fingerprint(secret.publicKey), parts });
}
export async function importSecret(text, opts = {}) {
  const j = JSON.parse(text); if (!j || j.qsig !== VERSION || !Array.isArray(j.parts) || typeof j.publicKey !== 'string' || !/^([0-9a-f]{2})+$/.test(j.publicKey)) throw new Error('Not a qsig key file');
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const publicKey = Uint8Array.from(j.publicKey.match(/../g).map((x) => parseInt(x, 16))), keys = unpack(PUB, publicKey), parts = [];
  if (keys.length !== j.parts.length) throw new Error('The key file does not match its public key');
  for (let i = 0; i < j.parts.length; i++) {
    const s = schemes.get(j.parts[i].id); if (!s || !s.importSecret || keys[i].id !== s.id) throw new Error('The key file names a scheme that is not known here');
    const secret = await s.importSecret(j.parts[i].secret), least = (opts.atLeast ?? {})[s.name];
    if (!s.publicOf || !same(await s.publicOf(secret), keys[i].bytes)) throw new Error('The key file does not match its public key');
    if (s.stateful && least !== undefined) s.moveTo(secret, least);
    parts.push({ id: s.id, secret });
  }
  return { publicKey, parts };
}
/** The counters a signature used, by scheme name: { 'QS-HASH-1': 4 }. Stateless parts are left out.
 *  The signature is VERIFIED first and refused if it is not good: a forged envelope could name any counter, and
 *  moving a key past a forged counter would spend the key. */
export async function counters(publicKey, message, signature, context = '') {
  if (await verify(publicKey, message, signature, context) !== true) throw new Error('The signature is not good; its counters are not to be believed');
  const out = {}; for (const p of unpack(SIG, signature)) { const s = schemes.get(p.id); if (s && s.stateful && s.counterOf) out[s.name] = s.counterOf(p.bytes); } return out;
}
/** Move a key past counters known to be used (from counters() of what it has published). Never moves one down,
 *  never past the key's end. */
export function advance(secret, used) {
  for (const p of secret.parts) { const s = schemes.get(p.id), n = used[s.name]; if (s.stateful && n !== undefined) s.moveTo(p.secret, n + 1); }
}
/** How many signatures a key has left: the least over its stateful parts, or Infinity. */
export function left(secret) { let n = Infinity; for (const p of secret.parts) { const s = schemes.get(p.id); if (s.stateful && s.left) n = Math.min(n, s.left(p.secret)); } return n; }
/** What a key set or an envelope holds: [{ id, name, bytes }]. For showing, not for trusting. */
export function describe(bytes) {
  const magic = bytes[1] === 0x53 ? SIG : PUB;   // "QSIG" or "QPUB"
  return unpack(magic, bytes).map((p) => ({ id: p.id, name: (schemes.get(p.id) ?? {}).name ?? RESERVED[p.id] ?? 'unknown', bytes: p.bytes.length }));
}
/** A short name for a key set: the first 16 bytes of its SHA-256, in hex. For showing and for finding a key, not
 *  for trusting: 16 bytes can be collided on purpose with about 2^64 work. Compare whole key sets to trust one. */
export const fingerprint = (publicKey) => [...sha256(publicKey).subarray(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');
export { sha256 };
