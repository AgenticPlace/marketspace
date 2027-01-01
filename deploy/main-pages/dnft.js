/* dnft.js: the evolution of one iNFT, read live from Base, at dnft.html?id=<iNFT tokenId> (default 1).
 *
 *   iNFTEvolution   versionCount, versionAt(1..n), current     the version history; version 0 is the iNFT's genesis
 *   dNFTEvolution   ownerOf, locked, versionOf, tokenURI       one locked token per iNFT, metadata built on chain
 *   iNFTAttributes  keysOf, get, hasFromHolder                 named attributes
 *
 * Who may write (iNFTEvolution._requireEvolver and iNFTAttributes._authorized, the same four callers): the iNFT's
 * holder, the iNFT's own account, the address approved for the token, or an operator approved for all the holder's
 * tokens. The page reads those four for the connected address and keeps the forms disabled for everyone else.
 * Each write is run as an eth_call from the connected address first; the wallet opens only from the second button.
 * Library: viem 2.58.8 pinned on esm.sh, as the other pages. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, keccak256, stringToHex, hexToBytes, decodeAbiParameters, getAddress, isAddress, zeroAddress, zeroHash } from 'https://esm.sh/viem@2.58.8';
import * as WH from './wallet-home.js?v=a417cf16b9';

const CHAIN = 8453;   // Base: www/main/ is the production copy (deploy/build_main.py)
const DEP = {   // used when chains.json cannot be read; the same addresses as main/chains.json
  network: 'Base', rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org',
  iNFT_7857: '0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88', iNFTEvolution: '0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6',
  dNFTEvolution: '0xd7857C2F393FE0cD100879e115C52F9997b30EAC', iNFTAttributes: '0xa78572B180EBD53B0e3A7Fc69c031827C3050e43',
};
const THOT = '0x88877Da0d977536504375DC79c9b36b3465ab888';
const MAX_VERSIONS = 40;   // the newest versions read in one go

const INFT = parseAbi([
  'struct Payload { bytes32 contentRoot; string storageURI; bytes32 metadataRoot; uint256 dimensions; uint8 parallelUnits; uint40 mintedAt; bytes32 sealedKeyHash; bool verified; }',
  'function exists(uint256 tokenId) view returns (bool)',
  'function totalMinted() view returns (uint256)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function getApproved(uint256 tokenId) view returns (address)',
  'function isApprovedForAll(address owner, address operator) view returns (bool)',
  'function openMint(uint256 tokenId) view returns (bool)',
  'function paused() view returns (bool)',
  'function getPayload(uint256 tokenId) view returns (Payload)',
]);
const EVO = parseAbi([
  'struct Evolution { bytes32 contentRoot; string storageURI; bytes32 sealedKeyHash; uint256 thotTokenId; bytes32 attestation; }',
  'struct Version { bytes32 contentRoot; bytes32 sealedKeyHash; address sealedFor; uint256 thotTokenId; bytes32 thotRoot; bytes32 attestation; uint40 evolvedAt; address evolvedBy; string storageURI; }',
  'function evolve(uint256 tokenId, Evolution e, uint256 deadline, bytes oracleSignature) returns (uint256 version)',
  'function versionCount(uint256 tokenId) view returns (uint256)',
  'function versionAt(uint256 tokenId, uint256 v) view returns (Version)',
  'function current(uint256 tokenId) view returns (uint256 version, bytes32 contentRoot, string storageURI, bytes32 sealedKeyHash, bool keyCurrent)',
  'function accountOf(uint256 tokenId) view returns (address)',
  'error ZeroRoot()', 'error RootAlreadyUsed(bytes32 root)', 'error BadURI(uint256 length)', 'error NotAuthorized(address caller)',
  'error InftPaused()', 'error OpenStaysOpen()', 'error SealedNeedsKey()', 'error OracleUnset()', 'error Expired(uint256 deadline)',
  'error BadOracleSignature()', 'error ThotNotHeldByAgent(uint256 thotTokenId, address holder, address agentAccount)',
  'error ERC721NonexistentToken(uint256 tokenId)',
]);
const DNFT = parseAbi([
  'function mint(uint256 tokenId)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function locked(uint256 tokenId) view returns (bool)',
  'function versionOf(uint256 tokenId) view returns (uint256)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'error Bound()', 'error NoSuchAgent(uint256 tokenId)', 'error ERC721NonexistentToken(uint256 tokenId)',
]);
const ATTR = parseAbi([
  'struct Attribute { uint8 kind; address source; uint256 id; uint40 setAt; address setBy; bytes value; }',
  'function set(uint256 tokenId, string key, uint8 kind, address source, uint256 id, bytes value)',
  'function keysOf(uint256 tokenId) view returns (string[])',
  'function get(uint256 tokenId, string key) view returns (bool counts, Attribute attribute, bytes current)',
  'function hasFromHolder(uint256 tokenId, string key) view returns (bool)',
  'error NotAuthorized()', 'error BadKey()', 'error BadAttribute()', 'error ValueTooLong()', 'error NotHeld()', 'error NoSuchAttribute()',
]);
const WORDS = {
  NotAuthorized: 'The contract refused this address. Only the holder, the iNFT\'s own account, or an address the holder approved may write.',
  ZeroRoot: 'The content root is empty.',
  RootAlreadyUsed: 'That content root was used before, here or as an iNFT genesis. Each version needs a root of its own: change the text.',
  BadURI: 'The storage link must be 1 to 2048 bytes long.',
  InftPaused: 'The iNFT contract is paused. No version can be recorded until it is unpaused.',
  OpenStaysOpen: 'An open iNFT cannot take a sealed key.',
  SealedNeedsKey: 'This iNFT is sealed. A new version needs a sealed key and the oracle\'s signature.',
  OracleUnset: 'The iNFT has no oracle set.', Expired: 'The oracle signature has expired.', BadOracleSignature: 'The oracle signature is not valid.',
  ThotNotHeldByAgent: 'The iNFT\'s account does not hold that THOT.',
  ERC721NonexistentToken: 'That token does not exist.',
  Bound: 'The dNFT of this iNFT is already minted. It can be minted once and never moves.',
  NoSuchAgent: 'That iNFT does not exist.',
  BadKey: 'The key must be 1 to 64 bytes, and an iNFT can have 256 keys at most.',
  BadAttribute: 'The contract refused the attribute: a kind other than Value takes no value and needs a contract address that is not the iNFT, the attribute registry or the account itself.',
  ValueTooLong: 'The value is over 1024 bytes.',
  NotHeld: 'The iNFT\'s account does not hold that now. A token must be held by the account, a contract must be owned by it, and a version must exist.',
  NoSuchAttribute: 'There is no attribute under that key.',
};
const KIND = ['none', 'value', 'THOT', 'held token (ERC-721)', 'held token (ERC-1155)', 'owned contract', 'version'];
const TOPIC_TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TOPIC_EVOLVED = keccak256(stringToHex('Evolved(uint256,uint256,bytes32,bytes32,uint256,bytes32,address)'));

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const byteLen = (s) => new TextEncoder().encode(s).length;
const isRoot = (s) => /^0x[0-9a-fA-F]{64}$/.test(s);
const topicOf = (n) => '0x' + BigInt(n).toString(16).padStart(64, '0');
function when(sec) { return new Date(Number(sec) * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC'); }
function link(href, text, outside) { const a = el('a', text); a.href = href; if (outside) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
function tag(id, text, cls) { const t = $(id); t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); }
function say(id, text, cls) { const m = $(id); m.textContent = text || ''; m.className = (m.classList.contains('dn-why') ? 'small dn-why' : 'jd-msg') + (cls ? ' ' + cls : ''); }
function sub(text) { return el('span', text, 'dn-sub'); }
function kv(body, k, ...v) { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(...v); tr.append(td); body.append(tr); return td; }
// The wallet in use here. Arriving from another page the sign-in is remembered but its wallet is not, and
// window.ethereum may be another wallet: wallet-home.js finds the one that holds the address, or opens the chooser.
let held = null;
function provider() { return (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || held || null; }
function use(p) { if (p !== held && p.on) p.on('accountsChanged', (a) => { if (p === held) setAccount(a && a[0]); }); held = p; return p; }
async function walletNow() { return use(provider() || await WH.wallet(account, null)); }
function reason(e) {
  let name = null;
  if (e && typeof e.walk === 'function') { const c = e.walk((x) => x && x.data && x.data.errorName); name = c && c.data && c.data.errorName; }
  if (name && WORDS[name]) return WORDS[name];
  const text = (e && (e.shortMessage || e.message)) || String(e);
  if ((e && e.code === 4001) || /user rejected|user denied|rejected the request/i.test(text)) return 'You closed the wallet without confirming. Nothing was sent.';
  return text.split('\n')[0];
}
function errName(e) { const c = e && typeof e.walk === 'function' && e.walk((x) => x && x.data && x.data.errorName); return (c && c.data && c.data.errorName) || null; }

let dep = DEP, pub = null, S = null, account = null, role = null, evoSim = null, setSim = null, mintSim = null, busy = false;
const qId = new URLSearchParams(location.search).get('id');
const idOk = qId === null || /^[1-9]\d{0,30}$/.test(qId);
const id = idOk && qId ? BigInt(qId) : 1n;

/* an address with what it is, linked to BaseScan */
function who(a) {
  const wrap = el('span');
  if (!a || same(a, zeroAddress)) { wrap.textContent = 'none'; return wrap; }
  const known = S && same(a, S.owner) ? 'the holder of iNFT #' + id : S && same(a, S.acct) ? 'the iNFT\'s own account'
    : same(a, dep.dNFTEvolution) ? 'dNFTEvolution' : same(a, dep.iNFTEvolution) ? 'iNFTEvolution' : same(a, dep.iNFT_7857) ? 'iNFT_7857'
    : same(a, dep.iNFTAttributes) ? 'iNFTAttributes' : same(a, THOT) ? 'THOT_v3' : '';
  const c = el('code', a, 'addr'); const l = link(dep.explorer + '/address/' + a, '', true); l.append(c); wrap.append(l);
  if (known) wrap.append(' ', el('span', '(' + known + ')', 'muted'));
  return wrap;
}
/* a holder-written link: only https becomes clickable */
function uri(u) {
  if (/^https:\/\/[^\s<>"]+$/.test(u)) return link(u, u, true);
  return el('code', u);
}
const read = (address, abi, functionName, args) => pub.readContract({ address, abi, functionName, args: args || [] });
const soft = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));

/* ---------- the transaction behind a record: the mirror node needs a time window to search by topic.
   It finds nothing for an all-zero topic, so the mint (Transfer from the zero address) is picked from the answer. ---------- */

async function findLog() { return null; }   // no index of events by time on Base's public node: the record shows without its transaction link
async function sender(hash) { try { const t = await pub.getTransaction({ hash }); return t && t.from ? getAddress(t.from) : null; } catch (e) { return null; } }

/* ---------- read ---------- */

async function load() {
  S = null; evoSim = setSim = mintSim = null;
  $('dn-id-h').textContent = String(id); $('dn-id').value = String(id);
  document.title = 'The dNFT of iNFT #' + id + ': its versions, its current state and its named attributes';
  tag('dn-state', 'reading…');
  const [ex, total] = await Promise.all([soft(read(dep.iNFT_7857, INFT, 'exists', [id])), soft(read(dep.iNFT_7857, INFT, 'totalMinted'))]);
  if (total.ok) $('dn-total').textContent = total.v === 0n ? 'No iNFT has been minted yet.' : total.v === 1n ? 'One iNFT is minted: id 1.' : total.v + ' iNFTs are minted: ids 1 to ' + total.v + '.';
  if (!ex.ok) return fail('Base could not be read just now (' + reason(ex.e) + '). The public RPC is slow at times. Reload the page to try again.');
  if (!ex.v) return fail('iNFT #' + id + ' does not exist on Base, so it has no versions, no dNFT and no attributes.' + (total.ok && total.v > 0n ? ' Try an id from 1 to ' + total.v + '.' : ''));

  const I = dep.iNFT_7857, E = dep.iNFTEvolution, D = dep.dNFTEvolution, A = dep.iNFTAttributes;
  const [owner, open, payload, paused, count, cur, acct, dOwner, keys] = await Promise.all([
    soft(read(I, INFT, 'ownerOf', [id])), soft(read(I, INFT, 'openMint', [id])), soft(read(I, INFT, 'getPayload', [id])), soft(read(I, INFT, 'paused')),
    soft(read(E, EVO, 'versionCount', [id])), soft(read(E, EVO, 'current', [id])), soft(read(E, EVO, 'accountOf', [id])),
    soft(read(D, DNFT, 'ownerOf', [id])), soft(read(A, ATTR, 'keysOf', [id])),
  ]);
  if (!owner.ok || !acct.ok) return fail('The holder of iNFT #' + id + ' could not be read just now (' + reason((owner.e || acct.e)) + '). Reload the page to try again.');
  S = { owner: owner.v, acct: acct.v, open: open.ok ? open.v : null, paused: paused.ok ? paused.v : null, payload: payload.ok ? payload.v : null,
    count: count.ok ? count.v : null, cur: cur.ok ? cur.v : null, minted: dOwner.ok, dOwner: dOwner.ok ? dOwner.v : null,
    dUnread: !dOwner.ok && errName(dOwner.e) !== 'ERC721NonexistentToken', keys: keys.ok ? keys.v : null, versions: [], attrs: {}, metaImage: null };
  tag('dn-state', 'read from chain ' + CHAIN + ' just now', 'ok');
  $('dn-fail').hidden = true;

  await Promise.all([drawDnft(), drawLine(), drawAttr(keys)].map((p) => p.catch((e) => console.warn(e))));
  drawLinks();
  permit().catch((e) => console.warn(e));
  for (const f of [drawMap, drawPics, drawPlay]) { try { f(); } catch (e) { console.warn(e); } }
  sig = sigOf(S.count, S.owner, S.minted, S.keys ? S.keys.length : null); tag('dn-live', 'watching ' + dep.network, 'ok');
}

function fail(text) {
  tag('dn-state', 'not shown', 'warn');
  const f = $('dn-fail'); f.textContent = text; f.hidden = false;
  for (const s of ['dn-s-dnft', 'dn-s-line', 'dn-s-attr', 'dn-s-act', 'dn-s-links']) $(s).hidden = true;
}

/* ---------- the dNFT ---------- */

function decodeTokenURI(u) {
  const m = /^data:application\/json(;charset=[^;,]+)?(;base64)?,(.*)$/s.exec(u);
  if (!m) return null;
  let text;
  if (m[2]) { const bin = atob(m[3]); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); text = new TextDecoder().decode(b); }
  else text = decodeURIComponent(m[3]);
  return { text, json: JSON.parse(text) };
}
/* The dNFT's metadata is written by the contract and carries no image. When the iNFT's record is kept at a permaweb
   name (https://label_name.gateway/...), that name's own picture stands in, under the version number. It is read from
   where the iNFT points now (iNFTEvolution.current), so it follows the agent when a version moves the record. */
let artSeq = 0;
async function nameArt(id, art, v) {
  const mine = ++artSeq, cur = await soft(read(dep.iNFTEvolution, EVO, 'current', [id])); let u = cur.ok ? cur.v[2] : '';
  if (!u) { const p = await soft(read(dep.iNFT_7857, INFT, 'getPayload', [id])); u = p.ok ? p.v.storageURI : ''; }
  const m = /^https:\/\/(([a-z0-9][a-z0-9-]*)_[a-z0-9-]+\.[a-z0-9.-]+)\//.exec(u || ''); if (!m || mine !== artSeq) return;
  const img = el('img'); img.alt = 'The picture of ' + m[1];
  img.onload = () => { if (mine !== artSeq) return; art.textContent = ''; art.append(img, el('span', 'version ' + v + ' · the picture of ' + m[1] + ', where this agent\'s record is kept now', 'dn-cap')); };
  img.onerror = () => { img.onerror = null; img.src = 'https://' + m[1] + '/avatar.jpg'; };   // a page made before the picture took the name's prefix
  img.src = 'https://' + m[1] + '/' + m[2] + '.jpg';
}
function imageSrc(u) {
  if (typeof u !== 'string') return null;
  if (/^https:\/\/[^\s<>"]+$/.test(u) || /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/.test(u)) return u;
  if (/^ipfs:\/\/[^\s<>"]+$/.test(u)) return 'https://ipfs.io/ipfs/' + u.slice(7).replace(/^ipfs\//, '');
  return null;
}

async function drawDnft() {
  const t = $('dn-dnft'), art = $('dn-art'); t.textContent = '';
  const D = dep.dNFTEvolution;
  kv(t, 'Contract', who(D), sub('ERC-721 "iNFT Evolution" (dEVO). It has no owner and cannot be changed.'));
  if (!S.minted) {
    art.textContent = ''; art.append(el('span', 'no dNFT', 'dn-cap'));
    $('dn-traits-wrap').hidden = true; $('dn-raw-box').hidden = true;
    if (S.dUnread) { tag('dn-dnft-state', 'could not be read', 'warn'); $('dn-meta-note').textContent = 'The dNFT could not be read just now. Reload the page to try again.'; return; }
    tag('dn-dnft-state', 'not minted', 'warn');
    kv(t, 'Token id', 'dNFT #' + id + ' is not minted yet.');
    kv(t, 'Where it would go', who(S.acct), sub('The mint sends it to the iNFT\'s own account and it never moves from there.'));
    $('dn-meta-note').textContent = 'There is no metadata to show until the dNFT is minted.';
    $('dn-mint-box').hidden = false;
    return;
  }
  $('dn-mint-box').hidden = true;
  const [locked, version, tu] = await Promise.all([soft(read(D, DNFT, 'locked', [id])), soft(read(D, DNFT, 'versionOf', [id])), soft(read(D, DNFT, 'tokenURI', [id]))]);
  const inAcct = same(S.dOwner, S.acct);
  tag('dn-dnft-state', locked.ok && locked.v ? 'minted and locked' : 'minted', 'ok');
  kv(t, 'Token id', 'dNFT #' + id, sub('The same id as the iNFT it describes.'));
  kv(t, 'Held by', who(S.dOwner), sub(inAcct ? 'This is the account that iNFT #' + id + ' itself controls, so the dNFT goes wherever the iNFT goes.' : 'This is not the iNFT\'s own account, which the contract should make impossible. Treat it with care.'));
  kv(t, 'Locked', locked.ok ? (locked.v ? 'Yes (ERC-5192). Every transfer reverts with Bound(). Only the mint moved it.' : 'The contract answered no.') : 'could not be read');
  kv(t, 'Version it shows', version.ok ? (version.v === 0n ? '0, still the genesis' : String(version.v)) : 'could not be read');
  kv(t, 'iNFT held by', who(S.owner));

  art.textContent = '';
  if (!tu.ok) { $('dn-meta-note').textContent = 'The metadata could not be read just now (' + reason(tu.e) + ').'; art.append(el('span', 'metadata not read', 'dn-cap')); return; }
  let meta = null;
  try { meta = decodeTokenURI(tu.v); } catch (e) { meta = null; }
  if (!meta || !meta.json || typeof meta.json !== 'object') {
    $('dn-meta-note').textContent = 'tokenURI did not return on-chain JSON. It returned:'; $('dn-raw').textContent = tu.v; $('dn-raw-box').hidden = false; $('dn-raw-box').open = true;
    art.append(el('span', 'metadata not decoded', 'dn-cap')); return;
  }
  const j = meta.json, src = imageSrc(j.image);
  if (src) { S.metaImage = src; const img = el('img'); img.alt = typeof j.name === 'string' ? j.name : 'dNFT #' + id; img.src = src; img.onerror = () => { art.textContent = ''; art.append(el('span', 'The image in the metadata did not load.', 'dn-cap')); }; art.append(img); }
  else { art.append(el('span', 'version', 'dn-cap'), el('b', version.ok ? String(version.v) : '?'), el('span', j.image ? 'The metadata names an image this page will not load.' : 'The metadata carries no image.', 'dn-cap')); nameArt(id, art, version.ok ? String(version.v) : '?'); }
  $('dn-meta-note').textContent = 'tokenURI returns a data: link holding JSON. The contract writes it from iNFTEvolution.current on every read, so there is nothing stored to go stale.';
  const tb = $('dn-traits'); tb.textContent = '';
  const row = (k, v) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(v); tr.append(td); tb.append(tr); };
  if (typeof j.name === 'string') row('name', j.name);
  if (typeof j.description === 'string') row('description', j.description);
  if (Array.isArray(j.attributes)) for (const a of j.attributes) {
    if (!a || typeof a !== 'object') continue;
    const v = String(a.value);
    row(String(a.trait_type), /^0x[0-9a-fA-F]+$/.test(v) ? el('code', v) : /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? uri(v) : v);
  }
  $('dn-traits-wrap').hidden = false;
  $('dn-raw').textContent = JSON.stringify(j, null, 2); $('dn-raw-box').hidden = false;
}

/* ---------- version history ---------- */

function entry(title, now, v) {
  const li = el('li'); if (now) li.className = 'dn-now'; li.dataset.v = String(v);
  const h = el('h3', title); if (now) h.append(el('span', 'current', 'tag ok'));
  const at = el('p', '', 'dn-when'), ul = el('ul');
  li.append(h, at, ul); return { li, at, ul, add: (...n) => { const x = el('li'); x.append(...n); ul.append(x); return x; } };
}
function txLine(at, text, by, promise) {
  at.textContent = text + ' ';
  if (by) at.append('by ', by, ' ');
  const slot = el('span', '· looking up the transaction…'); at.append(slot);
  promise.then((r) => {
    slot.textContent = '';
    if (!r || !r.hash) { slot.append(''); return; }
    if (r.by) slot.append('by ', r.by, ' ');
    slot.append('· ', link(dep.explorer + '/tx/' + r.hash, 'view on BaseScan', true));
  }, () => { slot.textContent = ''; });
}

async function drawLine() {
  const ol = $('dn-line');
  if (S.count === null) { ol.textContent = ''; ol.append(el('li', 'The version count could not be read just now. Reload the page to try again.', 'dn-wait')); tag('dn-line-state', 'could not be read', 'warn'); return; }
  const n = Number(S.count), from = Math.max(1, n - MAX_VERSIONS + 1);
  const list = await Promise.all(Array.from({ length: n - from + 1 }, (_, i) => soft(read(dep.iNFTEvolution, EVO, 'versionAt', [id, BigInt(from + i)]))));
  ol.textContent = '';
  tag('dn-line-state', n === 0 ? 'genesis only' : n === 1 ? 'genesis and 1 version' : 'genesis and ' + n + ' versions', 'ok');

  // version 0: the genesis on the iNFT itself
  const g = entry('Version 0: genesis', n === 0, 0), p = S.payload;
  if (p) {
    txLine(g.at, 'Minted ' + when(p.mintedAt), null, findLog(dep.iNFT_7857, p.mintedAt, [TOPIC_TRANSFER, null, null, topicOf(id)], (l) => /^0x0*$/.test(l.topics[1] || '')).then(async (log) => {
      if (!log) return null;
      const by = await sender(log.transaction_hash).catch(() => null);
      return { hash: log.transaction_hash, by: by ? who(by) : null };
    }));
    g.add('Content root ', el('code', p.contentRoot));
    g.add('Stored at ', uri(p.storageURI));
    g.add(S.open === false ? 'Sealed: the content key is held under a sealed key hash.' : S.open ? 'Open: no sealed key.' : 'Open or sealed could not be read.');
    g.add('This record is on the iNFT and cannot be changed.');
  } else { g.at.textContent = 'The genesis could not be read just now.'; }
  ol.append(g.li);
  if (from > 1) ol.append(el('li', 'Versions 1 to ' + (from - 1) + ' are not shown. This page reads the newest ' + MAX_VERSIONS + '.', 'dn-wait'));

  let prev = from === 1 && p ? { contentRoot: p.contentRoot, storageURI: p.storageURI } : null;
  list.forEach((r, i) => {
    const v = from + i, e = entry('Version ' + v, v === n, v); S.versions.push({ n: v, ok: r.ok, v: r.ok ? r.v : null });
    if (!r.ok) { e.at.textContent = 'This version could not be read just now.'; ol.append(e.li); prev = null; return; }
    const x = r.v;
    txLine(e.at, 'Recorded ' + when(x.evolvedAt), who(x.evolvedBy), findLog(dep.iNFTEvolution, x.evolvedAt, [TOPIC_EVOLVED, topicOf(id), topicOf(v)]).then((log) => log && { hash: log.transaction_hash }));
    e.add('New content root ', el('code', x.contentRoot));
    if (prev && prev.storageURI === x.storageURI) e.add('Storage link unchanged: ', uri(x.storageURI));
    else e.add(prev ? 'Storage link changed to ' : 'Stored at ', uri(x.storageURI));
    if (x.thotTokenId === 0n) e.add('No THOT attached.');
    else e.add('THOT #' + x.thotTokenId + ' attached, root ', el('code', x.thotRoot));
    if (x.attestation === zeroHash) e.add('No attestation.'); else e.add('Attestation ', el('code', x.attestation));
    if (x.sealedKeyHash === zeroHash) e.add('Open: no sealed key.');
    else e.add('Sealed key hash ', el('code', x.sealedKeyHash), ', sealed for ', who(x.sealedFor), v === n && S.cur && !S.cur[4] ? '. The iNFT has changed hands since, so the key is not current.' : '');
    ol.append(e.li); prev = x;
  });
}

/* ---------- named attributes ---------- */

function printable(hex) {
  if (hex === '0x') return { text: '', empty: true };
  try { const s = new TextDecoder('utf-8', { fatal: true }).decode(hexToBytes(hex)); if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) return { text: s }; } catch (e) { /* not text */ }
  return { hex };
}
function valueNow(a, current) {
  const out = el('span'), k = a.kind;
  try {
    if (k === 1) {
      const p = printable(current);
      if (p.empty) out.append(el('span', 'empty', 'muted'));
      else if (p.hex) out.append(el('code', p.hex), sub((p.hex.length - 2) / 2 + ' bytes, not text'));
      else out.append(p.text, sub('text, ' + (current.length - 2) / 2 + ' bytes'));
    } else if (k === 6) {
      const [v, latest] = decodeAbiParameters([{ type: 'uint256' }, { type: 'bool' }], current);
      out.append('Version ' + v + (latest ? ', the latest' : ', not the latest any more'), sub('in iNFTEvolution'));
    } else if (k === 2 && current.length === 66) {
      out.append('THOT #' + a.id + ', root ', el('code', current));
    } else {
      const [src, tid] = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], current);
      if (k === 5) out.append(who(src), sub('a contract whose owner() or admin role is the iNFT\'s account'));
      else if (k === 2) out.append('THOT #' + tid + ' in ', who(src), sub('this THOT contract has no rootOf, so no root is shown'));
      else out.append('Token #' + tid + ' in ', who(src));
    }
  } catch (e) { out.textContent = ''; out.append(el('code', current)); }
  return out;
}

async function drawAttr(keys) {
  const note = $('dn-attr-note'), body = $('dn-attr'); body.textContent = '';
  if (!keys.ok) { note.textContent = 'The attribute keys could not be read just now. Reload the page to try again.'; tag('dn-attr-state', 'could not be read', 'warn'); return; }
  const A = dep.iNFTAttributes;
  if (!keys.v.length) { note.textContent = 'iNFT #' + id + ' has no named attributes.'; $('dn-attr-wrap').hidden = true; tag('dn-attr-state', 'none set', ''); return; }
  const rows = await Promise.all(keys.v.map((k) => Promise.all([soft(read(A, ATTR, 'get', [id, k])), soft(read(A, ATTR, 'hasFromHolder', [id, k]))])));
  let counting = 0;
  rows.forEach(([g, h], i) => {
    const tr = el('tr'); tr.append(el('td', keys.v[i]));
    if (!g.ok) { const td = el('td', 'could not be read'); td.colSpan = 4; tr.append(td); body.append(tr); return; }
    const [counts, a, current] = g.v; S.attrs[keys.v[i]] = { a, current };
    if (counts) counting++;
    const v = el('td'); v.append(valueNow(a, current));
    const c = el('td'); c.append(el('span', counts ? 'yes' : 'no', counts ? 'ok' : 'bad'));
    if (counts && h.ok && !h.v) c.append(sub('set by an earlier holder'));
    const s = el('td'); s.append(when(a.setAt), sub('by '), who(a.setBy));
    tr.append(el('td', KIND[a.kind] || 'kind ' + a.kind), v, c, s); body.append(tr);
  });
  note.textContent = keys.v.length === 1 ? 'One key, in the order it was set.' : keys.v.length + ' keys, in the order the contract lists them.';
  $('dn-attr-wrap').hidden = false;
  tag('dn-attr-state', counting + ' of ' + keys.v.length + ' count', counting === keys.v.length ? 'ok' : 'warn');
}

/* ---------- links ---------- */

function drawLinks() {
  const ul = $('dn-links'); ul.textContent = '';
  const add = (href, text, outside) => { const li = el('li'); li.append(link(href, text, outside)); ul.append(li); };
  add('inft.html?id=' + id, 'iNFT #' + id + ': the identity, its holder and its account');
  add('mint.html', 'Mint an iNFT of your own');
  add('index.html', 'Name, iNFT, THOT and dNFT on Base');
  add('contracts.html', 'Every contract address');
  add(dep.explorer + '/address/' + dep.iNFTEvolution, 'iNFTEvolution on BaseScan', true);
  add(dep.explorer + '/address/' + dep.dNFTEvolution, 'dNFTEvolution on BaseScan', true);
  add(dep.explorer + '/address/' + dep.iNFTAttributes, 'iNFTAttributes on BaseScan', true);
}

/* ---------- who may write ---------- */

const EVO_IDS = ['dn-text', 'dn-root', 'dn-uri', 'dn-att', 'dn-evo-check'], SET_IDS = ['dn-key', 'dn-kind', 'dn-val', 'dn-src', 'dn-num', 'dn-set-check'];
function enable(ids, yes) { for (const i of ids) $(i).disabled = !yes; }

async function permit() {
  if (!S) return;
  const rule = $('dn-rule'); rule.textContent = '';
  rule.append('Who can write for iNFT #' + id + ': its holder ', who(S.owner), ', an address the holder approved for this token or for all its tokens, or the iNFT\'s own account ', who(S.acct), '. The two contracts check the same four callers and refuse everyone else.');
  role = null; evoSim = setSim = null; $('dn-evo').disabled = true; $('dn-set').disabled = true;
  $('dn-connect').hidden = !!account; drawOwn();
  if (!account) {
    enable(EVO_IDS, false); enable(SET_IDS, false);
    $('dn-who').textContent = 'No wallet connected.'; tag('dn-act-state', 'read only', '');
    say('dn-evo-why', 'Disabled: connect the wallet that holds iNFT #' + id + ' to record a version.');
    say('dn-set-why', 'Disabled: connect the wallet that holds iNFT #' + id + ' to set an attribute.');
    return;
  }
  const me = account;
  if (same(me, S.owner)) role = 'It holds iNFT #' + id + '.';
  else if (same(me, S.acct)) role = 'It is the iNFT\'s own account.';
  else {
    $('dn-who').textContent = 'Wallet ' + short(me) + ' connected. Reading its approvals…';
    const [ap, all] = await Promise.all([soft(read(dep.iNFT_7857, INFT, 'getApproved', [id])), soft(read(dep.iNFT_7857, INFT, 'isApprovedForAll', [S.owner, me]))]);
    if (me !== account) return;
    if (ap.ok && same(ap.v, me)) role = 'The holder approved it for iNFT #' + id + '.';
    else if (all.ok && all.v) role = 'The holder approved it for all its iNFTs.';
    else if (!ap.ok || !all.ok) {
      enable(EVO_IDS, false); enable(SET_IDS, false); tag('dn-act-state', 'could not be read', 'warn');
      $('dn-who').textContent = 'Wallet ' + short(me) + ' connected. Its approvals could not be read just now, so the forms stay disabled. Reload to try again.';
      say('dn-evo-why', ''); say('dn-set-why', ''); return;
    }
  }
  if (!role) {
    enable(EVO_IDS, false); enable(SET_IDS, false); tag('dn-act-state', 'read only for this wallet', 'warn');
    $('dn-who').textContent = 'Wallet ' + short(me) + ' is connected and cannot write for iNFT #' + id + '.';
    const why = 'Disabled: ' + short(me) + ' is not the holder, not approved by the holder, and not the iNFT\'s account. The contract would revert with NotAuthorized. The holder is ' + S.owner + '.';
    say('dn-evo-why', why); say('dn-set-why', why);
    return;
  }
  $('dn-who').textContent = 'Wallet ' + short(me) + ' connected. ' + role + ' It may write.';
  tag('dn-act-state', 'this wallet may write', 'ok');
  enable(SET_IDS, true); say('dn-set-why', ''); kindFields();
  if (S.open === false) { enable(EVO_IDS, false); say('dn-evo-why', 'Disabled: iNFT #' + id + ' is sealed. Each new version of a sealed iNFT needs the oracle\'s signature, and this site runs no oracle service.'); }
  else if (S.open === null) { enable(EVO_IDS, false); say('dn-evo-why', 'Disabled: whether iNFT #' + id + ' is open or sealed could not be read. Reload to try again.'); }
  else if (S.paused) { enable(EVO_IDS, false); say('dn-evo-why', 'Disabled: the iNFT contract is paused, and evolve reverts while it is.'); }
  else { enable(EVO_IDS, true); say('dn-evo-why', 'This would be version ' + (S.count === null ? 'next' : String(S.count + 1n)) + '. No THOT is attached and no sealed key is set.'); }
}

function setAccount(a) {
  let next = null; try { next = a ? getAddress(a) : null; } catch (e) { next = null; }
  if (next === account) return;
  account = next; permit().then(() => { try { drawPics(); } catch (e) { console.warn(e); } }).catch((e) => console.warn(e));
}

/* ---------- who holds it, and signing in as that address ---------- */

function drawOwn() {
  const box = $('dn-s-own'); if (!box || !S) return; box.hidden = false;
  const line = $('dn-own-line'); line.textContent = '';
  line.append('iNFT #' + id + ' is held by ', who(S.owner), '. ', link(dep.explorer + '/token/' + dep.iNFT_7857 + '?a=' + S.owner, 'Its iNFTs on BaseScan', true), '.');
  const mine = same(account, S.owner), its = same(account, S.acct), you = $('dn-own-you'); you.textContent = '';
  tag('dn-own-state', !account ? 'not signed in' : mine ? 'you are the holder' : its ? 'you are its account' : 'you are not the holder', !account ? '' : mine || its ? 'ok' : 'warn');
  if (!account) you.append('No wallet is connected. Reading needs none. To change anything, sign in with the wallet that holds it.');
  else if (mine) you.append('You are signed in as ', who(account), '. You may record versions, set attributes and choose its picture.');
  else you.append('You are signed in as ', who(account), its ? '. That is the iNFT\'s own account, which may write.' : '. That is not the holder. You can read everything here; to write, sign in as the holder.');
  $('dn-owner-in').hidden = mine;
}
/* The wallet that already shares the holder's address is used if the browser has one; otherwise the page's chooser
   opens, and the wallet's own popup asks for its password and account. Then the wallet is put on Base. */
async function ownerIn() {
  if (!S) return; const msg = (t, c) => say('dn-own-msg', t, c);
  msg('Looking for the wallet that holds ' + short(S.owner) + '…');
  try {
    let p = await WH.find(S.owner, null); if (!p) p = (await WH.pick()).provider;
    use(p); let a = getAddress(await WH.home(p, CHAIN));
    if (!same(a, S.owner)) {   // the wallet answered with another of its accounts: its own chooser is asked for the holder's
      try { const hit = (await WH.accounts(p)).find((x) => same(x, S.owner)); if (hit) a = getAddress(hit); } catch (e) { /* declined: the message below says what to do */ }
    }
    setAccount(a);
    if (same(a, S.owner)) msg('Signed in as the holder, on ' + dep.network + '.', 'ok');
    else msg('That wallet shared ' + short(a) + '. The holder is ' + short(S.owner) + '. Choose that account in your wallet, then press the button again.', 'warn');
  } catch (e) { msg(e && e.closed ? '' : reason(e), 'bad'); }
}

/* ---------- the flow, as the chain shows it for this iNFT ---------- */

function attrText(key) { const x = S && S.attrs[key]; if (!x || x.a.kind !== 1) return ''; const p = printable(x.current); return p.text || ''; }
function drawMap() {
  const ol = $('dn-map'); if (!ol || !S) return; ol.textContent = ''; $('dn-s-map').hidden = false;
  const given = (new URLSearchParams(location.search).get('name') || '').trim().toLowerCase();
  const name = /^[a-z0-9-]{1,63}\.mindx\.eth$/.test(given) ? given : '', q = name ? '&name=' + encodeURIComponent(name) : '';
  const thots = S.versions.filter((x) => x.ok && x.v.thotTokenId !== 0n), n = S.count === null ? null : Number(S.count);
  const step = (no, title, state, cls, ...body) => { const li = el('li', undefined, cls === 'ok' ? 'done' : ''); const h = el('h3'); h.append(el('b', String(no)), ' ' + title + ' ', el('span', state, 'tag ' + cls)); const p = el('p', undefined, 'small'); p.append(...body); li.append(h, p); ol.append(li); };
  if (name) step(1, 'Name', 'as given', '', link('profile.html?name=' + encodeURIComponent(name), name), ' is named in the address of this page. Names live on Ethereum, which this page does not read: open the name to see its holder.');
  else step(1, 'Name', 'not given', '', 'No name came with this page. ', link('index.html', 'Mint or look up a name'), '.');
  step(2, 'iNFT', 'on Base', 'ok', link('inft.html?id=' + id + q, 'iNFT #' + id), ' held by ', who(S.owner), S.payload ? ', minted ' + when(S.payload.mintedAt) + '.' : '.');
  if (thots.length) step(3, 'THOT', 'attached', 'ok', link('thot-lookup.html?id=' + thots[0].v.thotTokenId, 'THOT #' + thots[0].v.thotTokenId), ' is attached to version ' + thots[0].n + '.');
  else step(3, 'THOT', 'none attached', '', 'No version of this iNFT carries a THOT. A THOT minted by a wallet is that wallet\'s own until a version attaches it. ', link('thot.html?' + q.slice(1), 'Mint a THOT'), '.');
  if (S.minted) step(4, 'dNFT', 'minted', 'ok', 'dNFT #' + id + ' is minted and held by the iNFT\'s own account. It shows ', n ? 'version ' + n : 'the genesis', '.');
  else step(4, 'dNFT', 'not minted', '', 'Anyone may mint it, once: ', link('#dn-s-dnft', 'the dry run is below'), '.');
  const last = thots.length > 1 ? thots[thots.length - 1] : null;
  if (last) step(5, 'The next THOT', 'attached', 'ok', link('thot-lookup.html?id=' + last.v.thotTokenId, 'THOT #' + last.v.thotTokenId), ' is attached to version ' + last.n + '.');
  else step(5, 'The next THOT', 'not yet', '', thots.length ? 'One THOT so far. ' : '', link('thot.html?' + (thots.length ? 'parent=' + thots[0].v.thotRoot + q : q.slice(1)), thots.length ? 'Mint the THOT that follows it' : 'Mint a THOT'), n ? '. Each new version can carry one.' : '. Then record a version here, so the dNFT moves on.');
}

/* ---------- its picture: any picture from the earlier steps can stand as the dNFT's ----------
   The dNFT's own metadata is written by the contract and carries no image. The holder can name one on chain, as the
   attribute "avatar". Until then the page shows the first of these that loads: the attribute, the metadata's image,
   the picture of the permanent page each version is kept at (newest first), and a picture carried from the earlier
   steps in this tab or in the address. Pictures are only shown, never sent anywhere. */
const hostPic = (u) => { const m = /^https:\/\/(([a-z0-9][a-z0-9-]*)_[a-z0-9-]+\.[a-z0-9.-]+)\//.exec(u || ''); return m ? { host: m[1], srcs: ['https://' + m[1] + '/' + m[2] + '.jpg', 'https://' + m[1] + '/avatar.jpg'] } : null; };
let PICS = [], picSeq = 0, shown = null, frameAt = 0;
function drawPics() {
  const box = $('dn-pics'); if (!box || !S) return; const mine = ++picSeq; artSeq++;   // the older single lookup is not needed once these load
  box.textContent = ''; PICS = []; shown = null; const seen = new Set();
  const add = (srcs, from, v, chosen) => { srcs = [].concat(srcs).map(imageSrc).filter(Boolean); if (!srcs.length || seen.has(srcs[0])) return; seen.add(srcs[0]); PICS.push({ srcs, from, v: v === undefined ? null : v, chosen: !!chosen, ok: false, src: null }); };
  const av = attrText('avatar') || attrText('image'); if (av) add(av, 'the avatar the holder set on chain', undefined, true);
  if (S.metaImage) add(S.metaImage, 'the dNFT\'s own metadata');
  const recs = S.versions.filter((x) => x.ok).map((x) => ({ u: x.v.storageURI, v: x.n })).reverse(); if (S.payload) recs.push({ u: S.payload.storageURI, v: 0 });
  for (const r of recs) { const h = hostPic(r.u); if (h) add(h.srcs, 'the page of ' + h.host + ', where version ' + r.v + ' is kept', r.v); else if (/\.(png|jpe?g|gif|webp)$/i.test(r.u || '')) add(r.u, 'the file version ' + r.v + ' points at', r.v); }
  const F = window.ApFlow && window.ApFlow.seen ? window.ApFlow.seen() : {}; if (F && F.img) add(F.img, 'the earlier steps, kept in this tab');
  const qi = new URLSearchParams(location.search).get('image'); if (qi) add(qi, 'the address of this page');
  $('dn-pics-note').textContent = PICS.length ? 'Looking for pictures from the earlier steps…' : 'No picture was found in the earlier steps: no avatar attribute, no image in the metadata, and no version is kept at a page with a picture.';
  PICS.forEach((p, i) => { const img = el('img'); let k = 0; img.alt = 'A picture from ' + p.from;
    img.onerror = () => { k++; if (k < p.srcs.length) { img.src = p.srcs[k]; return; } p.failed = true;
      if (mine === picSeq && PICS.every((x) => x.ok || x.failed) && !PICS.some((x) => x.ok)) $('dn-pics-note').textContent = 'No picture could be loaded. Looked at: ' + PICS.map((x) => x.from).join('; ') + '.'; };
    img.onload = () => { if (mine !== picSeq) return; p.ok = true; p.src = p.srcs[k];
      const b = el('button', undefined, 'dn-pic'); b.type = 'button'; b.title = 'From ' + p.from; b.append(img, el('span', p.chosen ? 'avatar' : p.v === null ? 'earlier' : 'v' + p.v)); b.addEventListener('click', () => stage(i, true)); p.btn = b;
      box.append(...PICS.filter((x) => x.btn).map((x) => x.btn));
      const n = PICS.filter((x) => x.ok).length; $('dn-pics-note').textContent = (n === 1 ? 'One picture' : n + ' pictures') + ' from the earlier steps. Press one to see it as the dNFT\'s picture.';
      if (shown === null || (!PICS[shown].picked && i < shown)) stage(i, false); };
    img.src = p.srcs[0]; });
}
/* put one picture on the dNFT's stage, under the version it is shown for */
function stage(i, picked) {
  const p = PICS[i], art = $('dn-art'); if (!p || !p.ok) return; shown = i; p.picked = !!picked;
  const img = el('img'); img.alt = 'The picture of dNFT #' + id; img.src = p.src; img.className = 'dn-in';
  const f = frames()[frameAt] || { n: S.count === null ? '?' : Number(S.count) };
  art.textContent = ''; art.append(img, el('b', 'v' + f.n, 'dn-badge'), el('span', 'from ' + p.from, 'dn-cap'));
  for (const x of PICS) if (x.btn) x.btn.classList.toggle('on', x === p);
  const use = $('dn-pic-use'); use.hidden = !role || p.chosen || /^data:/.test(p.src) && p.src.length > 1024;
  use.onclick = () => { $('dn-key').value = 'avatar'; $('dn-kind').value = '1'; kindFields(); $('dn-val').value = p.src; $('dn-key').scrollIntoView({ block: 'center' }); setCheck().catch((e) => say('dn-set-msg', reason(e), 'bad')); };
}

/* ---------- the versions, played ---------- */

function frames() { const f = []; if (!S) return f; f.push({ n: 0, x: S.payload, at: S.payload ? S.payload.mintedAt : null }); for (const v of S.versions) if (v.ok) f.push({ n: v.n, x: v.v, at: v.v.evolvedAt }); return f; }
let playing = null;
function drawPlay() {
  const f = frames(), box = $('dn-play'); if (!box) return; stop();
  box.hidden = f.length < 2; $('dn-scrub').max = String(Math.max(0, f.length - 1)); frame(f.length - 1, false);
}
function frame(i, move) {
  const f = frames(); if (!f.length) return; frameAt = Math.max(0, Math.min(f.length - 1, i)); const x = f[frameAt];
  $('dn-scrub').value = String(frameAt); $('dn-prev').disabled = frameAt === 0; $('dn-next').disabled = frameAt === f.length - 1;
  const line = $('dn-verline'); line.textContent = '';
  line.append(el('b', x.n === 0 ? 'Version 0, the genesis' : 'Version ' + x.n), frameAt === f.length - 1 ? ' · current' : '', x.at ? ' · ' + when(x.at) : '');
  if (x.x) { line.append(' · root ', el('code', x.x.contentRoot.slice(0, 10) + '…' + x.x.contentRoot.slice(-6))); if (x.n && x.x.thotTokenId !== 0n) line.append(' · THOT #' + x.x.thotTokenId); }
  // the picture kept with this version, or with the nearest one before it; a picture the visitor pressed stays
  if (!(shown !== null && PICS[shown] && PICS[shown].picked)) { let best = -1; PICS.forEach((p, k) => { if (p.ok && p.v !== null && p.v <= x.n && (best < 0 || p.v > PICS[best].v)) best = k; }); if (best < 0) best = PICS.findIndex((p) => p.ok); if (best >= 0) stage(best, false); }
  const b = $('dn-art').querySelector('.dn-badge'); if (b) { b.textContent = 'v' + x.n; b.classList.remove('dn-pop'); void b.offsetWidth; b.classList.add('dn-pop'); }
  for (const li of $('dn-line').children) li.classList.toggle('dn-sel', li.dataset.v === String(x.n));
  if (move) { const li = [...$('dn-line').children].find((l) => l.dataset.v === String(x.n)); if (li) li.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
}
function stop() { if (playing) clearInterval(playing); playing = null; const b = $('dn-auto'); if (b) { b.textContent = 'Play'; b.setAttribute('aria-pressed', 'false'); } }
function play() {
  if (playing) return stop(); const f = frames(); if (f.length < 2) return;
  $('dn-auto').textContent = 'Stop'; $('dn-auto').setAttribute('aria-pressed', 'true'); let i = 0; frame(0, false);
  playing = setInterval(() => { i++; if (i >= f.length) return stop(); frame(i, false); }, 1600);
}

/* ---------- watching: the page reads again by itself when the agent changes ----------
   Four cheap reads every twenty seconds while the tab is in view and nothing is waiting to be sent. */
let sig = '';
const sigOf = (count, owner, minted, keys) => [count, owner, minted, keys].join('|');
async function watch() {
  if (document.hidden || busy || !S || evoSim || setSim || mintSim || playing) return;
  const [c, o, d, k] = await Promise.all([soft(read(dep.iNFTEvolution, EVO, 'versionCount', [id])), soft(read(dep.iNFT_7857, INFT, 'ownerOf', [id])), soft(read(dep.dNFTEvolution, DNFT, 'ownerOf', [id])), soft(read(dep.iNFTAttributes, ATTR, 'keysOf', [id]))]);
  if (!c.ok || !o.ok || !k.ok || (!d.ok && errName(d.e) !== 'ERC721NonexistentToken')) { tag('dn-live', 'not read just now', 'warn'); return; }
  const now = sigOf(c.v, o.v, d.ok, k.v.length);
  if (now === sig) { tag('dn-live', 'watching ' + dep.network, 'ok'); return; }
  await load(); tag('dn-live', 'changed on chain just now', 'ok'); $('dn-s-dnft').classList.remove('dn-flash'); void $('dn-s-dnft').offsetWidth; $('dn-s-dnft').classList.add('dn-flash');
}

/* ---------- write: dry run, then the wallet ---------- */

const homeChain = () => ({ id: CHAIN, name: dep.network, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [dep.rpc] } } });

async function send(sim, msgId, done) {
  if (busy || !sim) return; busy = true;
  try {
    say(msgId, 'Opening the wallet on ' + dep.network + '…');
    const p = await walletNow();
    const a = getAddress(await WH.home(p, CHAIN));
    if (!same(a, sim.from)) { say(msgId, 'The wallet is now on ' + short(a) + ', not the address the dry run used. Run the dry run again.', 'warn'); setAccount(a); return; }
    const wallet = createWalletClient({ account: a, chain: homeChain(), transport: custom(p) });
    const hash = await wallet.writeContract(sim.request);
    const m = $(msgId); m.className = 'jd-msg'; m.textContent = 'Sent. Waiting for Base to confirm… '; m.append(link(dep.explorer + '/tx/' + hash, 'view on BaseScan', true));
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120000 });
    if (rc.status !== 'success') { m.className = 'jd-msg bad'; m.textContent = 'The transaction was mined and reverted. Nothing changed. '; m.append(link(dep.explorer + '/tx/' + hash, 'view on BaseScan', true)); return; }
    m.className = 'jd-msg ok'; m.textContent = done + ' '; m.append(link(dep.explorer + '/tx/' + hash, 'view on BaseScan', true));
    await load();
  } catch (e) { say(msgId, reason(e), 'bad'); }
  finally { busy = false; }
}

function evoStale() { evoSim = null; $('dn-evo').disabled = true; $('dn-evo').classList.remove('primary'); }
async function evoCheck() {
  evoStale();
  const root = $('dn-root').value.trim(), link_ = $('dn-uri').value.trim(), att = $('dn-att').value.trim();
  if (!isRoot(root)) return say('dn-evo-msg', 'Write the text of the new version, or paste a content root of 32 bytes (0x and 64 hex digits).', 'warn');
  if (root === zeroHash) return say('dn-evo-msg', WORDS.ZeroRoot, 'warn');
  const n = byteLen(link_);
  if (n < 1 || n > 2048) return say('dn-evo-msg', WORDS.BadURI, 'warn');
  if (att && !isRoot(att)) return say('dn-evo-msg', 'The attestation must be 32 bytes (0x and 64 hex digits), or left empty.', 'warn');
  const from = account;
  say('dn-evo-msg', 'Running the dry call from ' + short(from) + '…');
  try {
    const sim = await pub.simulateContract({ address: dep.iNFTEvolution, abi: EVO, functionName: 'evolve', account: from,
      args: [id, { contentRoot: root, storageURI: link_, sealedKeyHash: zeroHash, thotTokenId: 0n, attestation: att || zeroHash }, 0n, '0x'] });
    if (from !== account) return;
    evoSim = { request: { ...sim.request, chain: homeChain() }, from };
    $('dn-evo').disabled = false; $('dn-evo').classList.add('primary');
    say('dn-evo-msg', 'The dry call passed: the contract would record version ' + sim.result + ' of iNFT #' + id + '. Nothing has been sent yet.', 'ok');
  } catch (e) { say('dn-evo-msg', 'The dry call was refused. ' + reason(e), 'bad'); }
}

function kindFields() {
  const k = $('dn-kind').value;
  for (const n of document.querySelectorAll('.dn-form [data-for]')) n.hidden = !n.getAttribute('data-for').split(' ').includes(k);
  $('dn-num-label').textContent = k === '6' ? 'Version number (1 to ' + (S && S.count !== null ? S.count : 'the latest') + ')' : k === '2' ? 'THOT token id' : 'Token id';
}
function setStale() { setSim = null; $('dn-set').disabled = true; $('dn-set').classList.remove('primary'); }
async function setCheck() {
  setStale();
  const key = $('dn-key').value, k = Number($('dn-kind').value), src = $('dn-src').value.trim(), num = $('dn-num').value.trim();
  const kn = byteLen(key);
  if (kn < 1 || kn > 64) return say('dn-set-msg', 'The key must be 1 to 64 bytes.', 'warn');
  let source = zeroAddress, tid = 0n, value = '0x';
  if (k === 1) {
    value = stringToHex($('dn-val').value);
    if ((value.length - 2) / 2 > 1024) return say('dn-set-msg', WORDS.ValueTooLong, 'warn');
  } else {
    if (k === 3 || k === 4 || k === 5) { if (!isAddress(src)) return say('dn-set-msg', 'Write the contract address (0x and 40 hex digits).', 'warn'); source = getAddress(src); }
    if (k !== 5) { if (!/^\d+$/.test(num)) return say('dn-set-msg', k === 6 ? 'Write the version number.' : 'Write the token id.', 'warn'); tid = BigInt(num); }
  }
  const from = account;
  say('dn-set-msg', 'Running the dry call from ' + short(from) + '…');
  try {
    const sim = await pub.simulateContract({ address: dep.iNFTAttributes, abi: ATTR, functionName: 'set', account: from, args: [id, key, k, source, tid, value] });
    if (from !== account) return;
    setSim = { request: { ...sim.request, chain: homeChain() }, from };
    $('dn-set').disabled = false; $('dn-set').classList.add('primary');
    say('dn-set-msg', 'The dry call passed: the contract would set "' + key + '" as a ' + KIND[k] + '. Nothing has been sent yet.', 'ok');
  } catch (e) { say('dn-set-msg', 'The dry call was refused. ' + reason(e), 'bad'); }
}

async function connect() {
  try { setAccount(await WH.home(await walletNow(), CHAIN)); }
  catch (e) { $('dn-who').textContent = reason(e); }
}
async function mintCheck() {
  mintSim = null; $('dn-mint').disabled = true;
  if (!account) { say('dn-mint-msg', 'Connect a wallet first. Any address may mint it.', 'warn'); return connect(); }
  const from = account;
  say('dn-mint-msg', 'Running the dry call from ' + short(from) + '…');
  try {
    const sim = await pub.simulateContract({ address: dep.dNFTEvolution, abi: DNFT, functionName: 'mint', account: from, args: [id] });
    mintSim = { request: { ...sim.request, chain: homeChain() }, from };
    $('dn-mint').disabled = false; $('dn-mint').classList.add('primary');
    say('dn-mint-msg', 'The dry call passed: dNFT #' + id + ' would be minted to ' + S.acct + '. Nothing has been sent yet.', 'ok');
  } catch (e) { say('dn-mint-msg', 'The dry call was refused. ' + reason(e), 'bad'); }
}

/* ---------- start ---------- */

$('dn-pick').addEventListener('submit', (e) => { e.preventDefault(); const v = $('dn-id').value.trim(); if (/^[1-9]\d*$/.test(v)) location.search = '?id=' + v; });
$('dn-text').addEventListener('input', () => { const t = $('dn-text').value; $('dn-root').value = t ? keccak256(stringToHex(t)) : ''; evoStale(); });
$('dn-root').addEventListener('input', () => { $('dn-text').value = ''; evoStale(); });
for (const i of ['dn-uri', 'dn-att']) $(i).addEventListener('input', evoStale);
for (const i of ['dn-key', 'dn-val', 'dn-src', 'dn-num']) $(i).addEventListener('input', setStale);
$('dn-kind').addEventListener('change', () => { kindFields(); setStale(); });
$('dn-evo-check').addEventListener('click', () => evoCheck().catch((e) => say('dn-evo-msg', reason(e), 'bad')));
$('dn-set-check').addEventListener('click', () => setCheck().catch((e) => say('dn-set-msg', reason(e), 'bad')));
$('dn-evo').addEventListener('click', () => send(evoSim, 'dn-evo-msg', 'The new version is recorded. The page has read the chain again.'));
$('dn-set').addEventListener('click', () => send(setSim, 'dn-set-msg', 'The attribute is set. The page has read the chain again.'));
$('dn-mint-check').addEventListener('click', () => mintCheck().catch((e) => say('dn-mint-msg', reason(e), 'bad')));
$('dn-mint').addEventListener('click', () => send(mintSim, 'dn-mint-msg', 'The dNFT is minted. The page has read the chain again.'));
$('dn-connect').addEventListener('click', connect);
$('dn-owner-in').addEventListener('click', ownerIn);
$('dn-prev').addEventListener('click', () => { stop(); frame(frameAt - 1, true); });
$('dn-next').addEventListener('click', () => { stop(); frame(frameAt + 1, true); });
$('dn-scrub').addEventListener('input', () => { stop(); frame(Number($('dn-scrub').value), true); });
$('dn-auto').addEventListener('click', play);
setInterval(() => { watch().catch(() => {}); }, 20000);
kindFields();

document.addEventListener('aplogin', (e) => { setAccount(e.detail && (e.detail.evm || e.detail.address)); });

(async () => {
  try { const d = window.APChains && await window.APChains.inft(CHAIN); if (d && d.iNFTEvolution && d.dNFTEvolution && d.iNFTAttributes) dep = { ...DEP, ...d }; } catch (e) { /* the built-in addresses are used */ }
  pub = createPublicClient({ transport: http(dep.rpc, { batch: true, timeout: 25000 }) });
  const st = window.APLogin && window.APLogin.state && window.APLogin.state();
  if (st) setAccount(st.evm || st.address);
  else if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0]) setAccount(a[0]); }).catch(() => {});
  if (!idOk) return fail('"' + qId + '" is not a token id. Use a whole number from 1, for example dnft.html?id=1.');
  await load();
})().catch((e) => fail('The page could not read Base (' + reason(e) + '). Reload to try again.'));
