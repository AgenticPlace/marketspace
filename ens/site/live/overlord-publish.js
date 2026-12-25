/* overlord-publish.js: put a page on Arweave from the browser, for the Names page (names.html).
 *
 * A page is one file or a folder of files. Each file becomes a signed data item (ANS-104) sent to Turbo, the
 * upload service of ar.io; then one more item, the manifest, lists every path and its item. The manifest's id
 * is the id a name points at.
 *
 * Who signs, and who pays:
 *   - An item of at most Turbo's free limit (107,520 bytes when read 2026-12-09, the whole signed item) costs
 *     nothing. These are signed by a key made in this browser for this one publish and then dropped: the
 *     signature only says who uploaded, it gives no control over the page, and no wallet is asked.
 *     Turbo also caps free uploads at 10 MiB for one address and for one network address, for good.
 *   - A larger item is paid in Turbo credits of whoever signs it, so it is signed by the connected wallet
 *     (one message to approve for each such file). The wallet signs the item's hash as text, never a
 *     transaction.
 *   - Or a larger item is paid in USDC on Base by x402 (overlord-x402.js): then it too is signed by the browser's
 *     key, and an Ethereum wallet signs the payment. opts.x402(raw, item) does the paid post.
 * The item format, the tag encoding and the hash are the ones in our own wallet code (Parsec,
 * src/lib/arweave/ans104.ts, turbo.ts, manifest.ts), written again here as plain JavaScript with no library. */

const enc = new TextEncoder();
const TYPES = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  txt: 'text/plain', md: 'text/markdown', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
  otf: 'font/otf', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf',
  wasm: 'application/wasm', webmanifest: 'application/manifest+json', map: 'application/json', csv: 'text/csv' };
export const MANIFEST_TYPE = 'application/x.arweave-manifest+json';
export const typeOf = (path) => TYPES[(/\.([a-z0-9]+)$/i.exec(path) || [])[1]?.toLowerCase()] || 'application/octet-stream';

/* ---------- bytes ---------- */
function concat(parts) { let n = 0; parts.forEach((p) => { n += p.length; }); const out = new Uint8Array(n); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; }); return out; }
function le(n, bytes) { const out = new Uint8Array(bytes); let v = BigInt(n); for (let i = 0; i < bytes; i++) { out[i] = Number(v & 255n); v >>= 8n; } return out; }
export function b64url(bytes) { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const sha = async (alg, bytes) => new Uint8Array(await crypto.subtle.digest(alg, bytes));

/* ---------- tags: an Avro array of {name, value}, one block and a closing zero ---------- */
function avroLong(n) { let v = (BigInt(n) << 1n) ^ (BigInt(n) >> 63n); const out = []; while (v >= 128n) { out.push(Number(v & 127n) | 128); v >>= 7n; } out.push(Number(v)); return new Uint8Array(out); }
function avroBytes(b) { return concat([avroLong(b.length), b]); }
export function encodeTags(tags) {
  if (!tags.length) return new Uint8Array(0);
  const parts = [avroLong(tags.length)];
  tags.forEach((t) => { parts.push(avroBytes(enc.encode(t.name)), avroBytes(enc.encode(t.value))); });
  parts.push(avroLong(0));
  return concat(parts);
}

/* ---------- the hash a data item's signature covers ---------- */
async function deepHash(x) {
  if (x instanceof Uint8Array) return sha('SHA-384', concat([await sha('SHA-384', enc.encode('blob' + x.length)), await sha('SHA-384', x)]));
  let acc = await sha('SHA-384', enc.encode('list' + x.length));
  for (const part of x) acc = await sha('SHA-384', concat([acc, await deepHash(part)]));
  return acc;
}
const SOLANA = 4;   // signature type 4: a 64-byte ed25519 signature over the hash written as hex text, a 32-byte owner
/** What the signer is handed: the item's hash as lowercase hex, in ASCII. */
export async function signingMessage(owner, tagsBytes, data) {
  const h = await deepHash([enc.encode('dataitem'), enc.encode('1'), enc.encode(String(SOLANA)), owner, new Uint8Array(0), new Uint8Array(0), tagsBytes, data]);
  let hex = ''; h.forEach((b) => { hex += b.toString(16).padStart(2, '0'); });
  return enc.encode(hex);
}
/** Bytes of the signed item for a payload, known before signing. */
export function itemSize(dataLength, tags) { return 2 + 64 + 32 + 1 + 1 + 8 + 8 + encodeTags(tags).length + dataLength; }

/** A signed data item. signer = { owner: 32 bytes, sign(message bytes) -> 64 bytes }. */
export async function dataItem(data, tags, signer) {
  const tagsBytes = encodeTags(tags);
  const signature = new Uint8Array(await signer.sign(await signingMessage(signer.owner, tagsBytes, data)));
  if (signature.length !== 64) throw new Error('The signature is ' + signature.length + ' bytes; 64 are needed.');
  const raw = concat([le(SOLANA, 2), signature, signer.owner, new Uint8Array([0]), new Uint8Array([0]), le(tags.length, 8), le(tagsBytes.length, 8), tagsBytes, data]);
  return { raw, id: b64url(await sha('SHA-256', signature)) };
}

/* ---------- signers ---------- */
/** A key made here, used for one publish and not kept. */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** A Solana address is the public key in base58. */
export function base58(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = '1' + s; else break; }
  return s;
}
/* One approval for a whole paid publish (Turbo's credit sharing). The wallet signs ONE small item that lets the key
   made in this page spend up to a stated amount of the wallet's credits, for a stated time. Every file is then
   signed by the page's key and sent with the wallet named as the payer. The page's key is never stored and is gone
   when the page closes; the permission ends on its own at the time given, and cannot pass the amount given. */
export const SHARE_SECONDS = 900;
export async function share(cfg, paidSigner, toAddress, capWinc, appName) {
  const tags = [{ name: 'x-approve-payment', value: toAddress }, { name: 'x-amount', value: String(capWinc) }, { name: 'x-expires-seconds', value: String(SHARE_SECONDS) }, { name: 'App-Name', value: appName }];
  const item = await dataItem(enc.encode(toAddress + String(capWinc) + Date.now()), tags, paidSigner);
  const receipt = await post(cfg, item.raw);
  if (receipt.id !== item.id) throw new Error('Turbo stored the permission under an id that is not the one signed here.');
  if (!receipt.createdApproval) throw new Error('Turbo took the item but made no permission from it. Nothing was spent.');
  return receipt.createdApproval;
}
export async function browserSigner() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const owner = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { owner, kind: 'browser', sign: async (m) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, m)) };
}
/** The connected wallet (Wallet Standard): it shows the message and the participant approves it. */
export function walletSigner(wallet, account) {
  const f = wallet.features['solana:signMessage'];
  if (!f) throw new Error(wallet.name + ' cannot sign a message, which a paid upload needs.');
  return { owner: new Uint8Array(account.publicKey), kind: 'wallet', sign: async (m) => { const out = await f.signMessage({ account, message: m }); return new Uint8Array((out[0] || out).signature); } };
}

/* ---------- Turbo ---------- */
export async function turboInfo(cfg) {
  try { const j = await (await fetch(cfg.upload + '/v1/info')).json(); return { limit: Number(j.freeUploadLimitBytes) || 107520, lifetime: Number(j.freeTier && j.freeTier.lifetimeBytes) || 0 }; }
  catch (e) { return { limit: 107520, lifetime: 0 }; }
}
/** Price of a paid item in credits (1 credit = 1e12 winc), or null when the price cannot be read. */
export async function priceCredits(cfg, bytes) {
  try { const j = await (await fetch(cfg.payment + '/v1/price/bytes/' + bytes)).json(); return Number(j.winc) / 1e12; } catch (e) { return null; }
}
export async function creditsOf(cfg, address) {
  try { const r = await fetch(cfg.payment + '/v1/account/balance/solana?address=' + encodeURIComponent(address)); if (!r.ok) return 0; const j = await r.json(); return Number(j.winc || 0) / 1e12; } catch (e) { return null; }
}
async function post(cfg, raw, paidBy) {
  let res, text = '';
  for (let n = 0; n < 3; n++) {   // a dropped connection is tried again; an answer from Turbo is not
    try { res = await fetch(cfg.upload + '/v1/tx/solana', { method: 'POST', headers: paidBy ? { 'content-type': 'application/octet-stream', 'x-paid-by': paidBy } : { 'content-type': 'application/octet-stream' }, body: raw }); break; }
    catch (e) { if (n === 2) throw new Error('The upload service could not be reached.'); await new Promise((r) => setTimeout(r, 1500 * (n + 1))); }
  }
  text = await res.text();
  if (res.status === 402) { const e = new Error('Turbo refused the item as unpaid: it is over the free allowance and the signer holds no credits.'); e.unpaid = true; throw e; }
  if (!res.ok) throw new Error('Turbo answered ' + res.status + (text ? ': ' + text.slice(0, 160) : ''));
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('Turbo\'s answer could not be read.'); }
  if (typeof j.id !== 'string') throw new Error('Turbo\'s answer had no id.');
  return j;
}

/** Send one signed data item to Turbo; the receipt's id is checked against the item's own. */
export async function postItem(cfg, item) {
  const receipt = await post(cfg, item.raw);
  if (receipt.id !== item.id) throw new Error('Turbo stored the item under an id that is not the one signed here.');
  return receipt;
}

/* ---------- the plan: what will be sent, as what, and what it costs ---------- */
export function cleanPath(p) {
  const parts = String(p).replace(/\\/g, '/').split('/').filter((s) => s && s !== '.');
  if (!parts.length || parts.indexOf('..') >= 0) throw new Error('Not a usable path: ' + p);
  return parts.join('/');
}
/** files: [{ path, size, bytes?: Uint8Array, file?: File }]. Returns the items in order, the index, and totals. */
/** payAll: every file sent is paid for, and the list of files too. It is for when the free allowance is used up.
 *  withQsig: a qsig.json will be added at publish (see publish). A qsig.json among the files is always left out:
 *  it signed another set of files, and would be false beside these. */
export const QSIG_FILE = 'qsig.json';
export function plan(files, limit, appName, payAll, withQsig) {
  let list = files.map((f) => ({ ...f, path: cleanPath(f.path) })).filter((f) => !/(^|\/)(\.DS_Store|Thumbs\.db|\.git\/.*|\.gitignore)$/.test(f.path));
  const top = list.length && list[0].path.split('/')[0];   // a chosen folder arrives with its own name in front of every path
  if (list.length > 1 && list.every((f) => f.path.indexOf('/') > 0 && f.path.split('/')[0] === top)) list = list.map((f) => ({ ...f, path: f.path.slice(top.length + 1) }));
  list = list.filter((f) => f.path !== QSIG_FILE);
  const seen = {}; list.forEach((f) => { if (seen[f.path]) throw new Error('Two files are both ' + f.path + '.'); seen[f.path] = true; });
  let index = seen['index.html'] ? 'index.html' : '';
  if (!index) { const pages = list.filter((f) => /\.html?$/i.test(f.path) && f.path.indexOf('/') < 0); if (pages.length === 1) index = pages[0].path; else if (list.length === 1) index = list[0].path; }
  const items = list.sort((a, b) => a.path.localeCompare(b.path)).map((f) => {
    const tags = [{ name: 'Content-Type', value: typeOf(f.path) }, { name: 'App-Name', value: appName }];
    if (f.keep) return { ...f, tags, itemBytes: 0, free: true };   // already on Arweave under this id: listed again, not sent again
    const size = itemSize(f.size, tags);
    return { ...f, tags, itemBytes: size, free: !payAll && size <= limit };
  });
  const paid = items.filter((i) => !i.free);
  // the list of files (the manifest) is an item too. Its size is known before any id is: every id is 43 characters.
  const fb = seen['404.html'] ? '404.html' : index, blank = 'A'.repeat(43), paths = {}; items.forEach((i) => { paths[i.path] = { id: blank }; });
  if (withQsig) paths[QSIG_FILE] = { id: blank };
  const mf = { manifest: 'arweave/paths', version: '0.2.0', index: { path: index }, paths }; if (fb) mf.fallback = { id: blank };
  const listItem = { path: 'the list of files', itemBytes: itemSize(enc.encode(JSON.stringify(mf)).length, [{ name: 'Content-Type', value: MANIFEST_TYPE }, { name: 'App-Name', value: appName }]) };
  // the qsig file is about 5 KB for a hybrid key, more with many files: the statement lists every path and id
  const qItem = { path: QSIG_FILE, itemBytes: itemSize(5200 + items.reduce((n, i) => n + i.path.length + 70, 0), [{ name: 'Content-Type', value: 'application/json' }, { name: 'App-Name', value: appName }]) };
  const extra = payAll && paid.length ? (withQsig ? [qItem, listItem] : [listItem]) : [];
  return { items, index, fallback: fb, paid, payAll: !!payAll && paid.length > 0, extra, qsig: !!withQsig, paidBytes: paid.concat(extra).reduce((n, i) => n + i.itemBytes, 0),
    bytes: items.reduce((n, i) => n + i.size, 0), freeBytes: items.filter((i) => i.free).reduce((n, i) => n + i.itemBytes, 0),
    problem: !items.length ? 'Choose a file or a folder.' : !index ? 'A folder needs a file named index.html at its top: it is the page that opens.' : '' };
}

/* ---------- publish ---------- */
/** Sends every item, then the manifest. opts: { cfg, appName, paidSigner? | x402?, progress(done, total, path) }.
 *  Returns { id, files: [{ path, id }], index, paidCredits }. Throws on the first failure; nothing is half-pointed,
 *  because no name is touched here. */
export async function publish(pl, opts) {
  if (pl.problem) throw new Error(pl.problem);
  if (pl.paid.length && !opts.paidSigner && !opts.x402) throw new Error('A file over the free size needs a way to pay: USDC on Base, or a wallet with Turbo credits.');
  const free = await browserSigner(), done = [], total = pl.items.length + 1 + (opts.qsig ? 1 : 0); let spent = 0;
  // opts.share { capWinc, payer }: the wallet approves once, and the page's key signs every paid item with the wallet as payer
  const sh = opts.share && opts.paidSigner && !opts.x402 && pl.paid.length ? opts.share : null;
  if (sh) { opts.progress && opts.progress(0, total, 'the permission to pay'); await share(opts.cfg, opts.paidSigner, base58(free.owner), sh.capWinc, opts.appName); }
  for (const it of pl.items) {
    opts.progress && opts.progress(done.length, total, it.path);
    if (it.keep) { done.push({ path: it.path, id: it.keep }); continue; }
    const data = it.bytes || new Uint8Array(await it.file.arrayBuffer());
    const byX402 = !it.free && !!opts.x402;   // paid in USDC: the item is signed here, the payment by the Ethereum wallet
    const item = await dataItem(data, it.tags, it.free || byX402 || sh ? free : opts.paidSigner);
    const receipt = byX402 ? await opts.x402(item.raw, it) : await post(opts.cfg, item.raw, !it.free && sh ? sh.payer : '');
    if (receipt.id !== item.id) throw new Error('Turbo stored ' + it.path + ' under an id that is not the one signed here.');
    spent += Number(receipt.winc || 0) / 1e12; done.push({ path: it.path, id: item.id });
  }
  if (opts.qsig) {   // optional: a signature over what was just published, as one more file beside it
    opts.progress && opts.progress(done.length, total, QSIG_FILE);
    const bytes = await opts.qsig({ index: pl.index, files: done.map((d) => ({ path: d.path, id: d.id })) });
    const tags = [{ name: 'Content-Type', value: 'application/json' }, { name: 'App-Name', value: opts.appName }];
    const qX = pl.payAll && !!opts.x402, q = await dataItem(bytes, tags, pl.payAll && !qX && !sh ? opts.paidSigner : free);
    const r = qX ? await opts.x402(q.raw, { path: QSIG_FILE }) : await post(opts.cfg, q.raw, pl.payAll && sh ? sh.payer : '');
    if (r.id !== q.id) throw new Error('Turbo stored ' + QSIG_FILE + ' under an id that is not the one signed here.');
    spent += Number(r.winc || 0) / 1e12; done.push({ path: QSIG_FILE, id: q.id });
  }
  opts.progress && opts.progress(done.length, total, 'the list of files');
  const paths = {}; done.forEach((d) => { paths[d.path] = { id: d.id }; });
  const manifest = { manifest: 'arweave/paths', version: '0.2.0', index: { path: pl.index }, paths };
  if (pl.fallback) manifest.fallback = { id: paths[pl.fallback].id };
  const mX = pl.payAll && !!opts.x402;
  const m = await dataItem(enc.encode(JSON.stringify(manifest)), [{ name: 'Content-Type', value: MANIFEST_TYPE }, { name: 'App-Name', value: opts.appName }], pl.payAll && !mX && !sh ? opts.paidSigner : free);
  const receipt = mX ? await opts.x402(m.raw, { path: 'the list of files' }) : await post(opts.cfg, m.raw, pl.payAll && sh ? sh.payer : '');
  spent += Number(receipt.winc || 0) / 1e12;
  if (receipt.id !== m.id) throw new Error('Turbo stored the list of files under an id that is not the one signed here.');
  opts.progress && opts.progress(total, total, '');
  return { id: m.id, files: done, index: pl.index, paidCredits: spent, shared: !!sh };
}
