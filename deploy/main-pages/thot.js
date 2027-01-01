/* thot.js: mint a THOT, and look one up. For thot.html (the form) and thot-lookup.html (the reader).
 *
 * A THOT is one reasoning step anchored on chain by THOT_v1 (contracts/inft4/src/THOT_v1.sol):
 *   commit(author, rootHash, chatID, provider, parentRootHash)   only an address with PILLAR_ROLE may call it
 *   tokenId = keccak256(author ++ rootHash ++ chatID); the token goes to the author; the same three give the same token
 *   a parent root that no THOT carries is refused (UnknownParent)
 * The page reads the role of the connected wallet, works out the token id as the form is filled, runs the commit as a
 * dry run from the connected address (the testaMINT button), and only then opens the wallet. Nothing is sent before
 * the MINT button. The attestation may be made from a wallet signature over the root hash: see sign().
 * The contract's address comes from chains.json (inft.296.THOT_v1), through ap-chains.js.
 * www/main/: adapted to THOT_v3 on Base by deploy/build_main.py (anchor for yourself, commit as a pillar, sha256 roots).
 * Library: viem 2.58.8 pinned on esm.sh, as the other pages. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, keccak256, stringToHex, encodePacked, formatUnits, getAddress, isAddress, recoverMessageAddress, zeroAddress, zeroHash } from 'https://esm.sh/viem@2.58.8';
import * as WH from './wallet-home.js?v=a417cf16b9';

const ABI = parseAbi([
  'function PILLAR_ROLE() view returns (bytes32)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'struct Anchor { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; uint96 fixedWei; uint16 bps; address guard; string locator; }',
  'struct Reference { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; address author; address guard; address pillar; uint40 timestamp; uint96 fixedWei; uint16 bps; }',
  'function anchor(address holder, Anchor a) returns (uint256)',
  'function commit(address author, address holder, Anchor a) returns (uint256)',
  'function idOf(address author, address sender, bytes32 hash, bytes32 provenance, bytes32 vectorRoot, bytes32 modelId) view returns (uint256)',
  'function referenceOf(uint256 id) view returns (Reference)',
  'function hashIndex(bytes32 hash) view returns (uint256)',
  'error AlreadyAnchored(uint256 tokenId)', 'error UnknownThot(uint256 tokenId)', 'error BadShape()', 'error BadEmbedding()', 'error BadLocator()',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function balanceOf(address owner) view returns (uint256)',
  'error ZeroBytes32()', 'error ZeroAddress()',
  'error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)',
  'error ERC721NonexistentToken(uint256 tokenId)', 'error ERC721InvalidReceiver(address receiver)',
]);
const WORDS = {
  AccessControlUnauthorizedAccount: 'Only a pillar may mint for another author. Leave Author empty to mint a THOT of your own.',
  AlreadyAnchored: 'This THOT is on chain already: the same author, memory and attestation give the same token.',
  UnknownThot: 'No THOT has the parent given.',
  UnknownParent: 'No THOT carries that parent root. Leave the parent empty, or use the root of a THOT that exists.',
  ZeroBytes32: 'The root hash must be given.',
  ZeroAddress: 'The author cannot be the zero address.',
  ERC721InvalidReceiver: 'The author is a contract that cannot receive a token.',
};
const HOME = 8453; // Base: THOT_v3 (deploy/build_main.py)
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const isHash = (v) => /^0x[0-9a-fA-F]{64}$/.test(v);
const link = (href, text, outside) => { const a = el('a', text); a.href = href; if (outside) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
const kv = (body, k, v) => { const tr = el('tr'); tr.append(el('td', k, 'muted')); const td = el('td'); td.append(...(Array.isArray(v) ? v : [v])); tr.append(td); body.append(tr); return td; };
const code = (t) => el('code', t);
const tag = (id, text, cls) => { const t = $(id); if (!t) return; t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); t.hidden = false; };

let chain = null, dep = null, pub = null, THOT = null, account = null, role = null, pillar = null, quoted = null, busy = false, seq = 0;
let signed = null; // the attestation made by sign(): { root, chat, signature, signer, message }

function reason(e) {
  let name = null;
  if (e && typeof e.walk === 'function') { const c = e.walk((x) => x && x.data && x.data.errorName); name = c && c.data && c.data.errorName; }
  if (name && WORDS[name]) return WORDS[name];
  const text = (e && (e.shortMessage || e.message)) || String(e);
  if ((e && e.code === 4001) || /user rejected|user denied|rejected the request/i.test(text)) return 'You closed the wallet without confirming. Nothing was sent.';
  return text.split('\n')[0];
}
// The wallet in use on this page. Arriving from another page, the sign-in is remembered but its wallet is not, and
// window.ethereum may be another wallet altogether: wallet-home.js finds the one that holds the address, or asks.
let held = null, onChain = null;
const signedIn = () => (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || null;
function use(p) {
  if (p !== held) { held = p; if (p.on) { p.on('chainChanged', (c) => { if (p === held) { onChain = Number(c); label(); } }); p.on('accountsChanged', (a) => { if (p === held) setAccount(a && a[0] ? a[0] : null); }); } }
  return p;
}
async function provider() { return held || use(await WH.wallet(account, signedIn())); }
function label() {
  if (!$('th-connect')) return;
  const there = !!account && onChain === HOME;
  $('th-connect').textContent = !account ? 'Connect wallet' : there ? 'Change wallet' : 'Switch wallet to ' + dep.network;
  $('th-connect').classList.toggle('primary', !there);
  const c = $('th-chain'); if (c) { c.hidden = !account || onChain === null; c.textContent = there ? 'on ' + dep.network : 'not on ' + dep.network; c.className = 'tag ' + (there ? 'ok' : 'warn'); }
}
const read = (functionName, args) => pub.readContract({ address: THOT, abi: ABI, functionName, args: args || [] });
const tx = (h) => dep.explorer + '/tx/' + h;
const when = (t) => new Date(Number(t) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

async function start() {
  dep = await window.APChains.inft(HOME);
  chain = await window.APChains.get(HOME);
  if (!dep || !dep.THOT_v3 || !chain) { tag('th-state', 'not deployed', 'warn'); return false; }
  THOT = dep.THOT_v3;
  pub = createPublicClient({ transport: http(dep.rpc, { batch: true, timeout: 25000 }) });
  try { pillar = await read('PILLAR_ROLE'); tag('th-state', 'THOT live', 'ok'); }
  catch (e) { tag('th-state', 'not read', 'warn'); }
  return true;
}

/* ---------- the minter (thot.html) ---------- */

function say(text, cls, id) { const m = $(id || 'th-msg'); m.textContent = text || ''; m.className = 'tool-msg' + (cls ? ' ' + cls : ''); }
function stale() { quoted = null; $('th-go').disabled = true; $('th-gas').textContent = 'after the dry run'; }

/* what the form says now: the five inputs of commit(), what is still needed, and the token id they give */
function spec() {
  const need = [];
  const authorIn = $('th-author').value.trim(), rootIn = $('th-root').value.trim(), chatIn = $('th-chat').value.trim();
  const providerIn = $('th-provider').value.trim(), parentIn = $('th-parent').value.trim();
  let author = null;
  if (authorIn) { if (isAddress(authorIn)) author = getAddress(authorIn); else need.push('an author that is a 0x address'); }
  else if (account) author = account;
  const root = isHash(rootIn) ? rootIn.toLowerCase() : null;
  if (!root) need.push(rootIn ? 'a root hash of 0x and 64 characters' : 'the memory, as text or as its root hash');
  else if (root === zeroHash) need.push('a root hash that is not zero');
  // an attestation is 32 bytes; anything else typed is hashed to 32 bytes
  const chat = !chatIn ? null : isHash(chatIn) ? chatIn.toLowerCase() : keccak256(stringToHex(chatIn));
  let prov = zeroAddress;
  if (providerIn) { if (isAddress(providerIn)) prov = getAddress(providerIn); else need.push('a provider that is a 0x address, or none'); }
  let parent = zeroHash;
  if (parentIn) { if (isHash(parentIn)) parent = parentIn.toLowerCase(); else need.push('a parent root of 0x and 64 characters, or none'); }
  const ok = !!(author && root && root !== zeroHash), prove = chat || zeroHash;
  const tokenId = null;   // asked of the contract (idOf): it depends on who sends
  // sane defaults for a memory: a dataset of bytes, free to move, no royalty, no embedding, no guard
  const anchor = (parentId) => ({ hash: root, kind: 0, policy: 1, element: 0, shape: [0, 0, 0, 0], vectorRoot: zeroHash, modelId: zeroHash, parentId, runId: 0n, provenance: prove, node: prov, fixedWei: 0n, bps: 0, guard: zeroAddress, locator: '' });
  return { need, author, root, chat, chatHashed: !!chatIn && !isHash(chatIn), prov, parent, tokenId, ok, prove, anchor };
}

/* ---------- the attestation from a signature ----------
 * The wallet signs a message that names the root hash, the contract and the chain (personal_sign: no gas, nothing
 * sent). The attestation is keccak256 of the signature. The chain holds only that hash, so the holder of the
 * signature can prove which address vouched for the memory: hash the signature, compare, recover the signer. */
const attestText = (root) => 'THOT attestation\nRoot hash: ' + root + '\nContract: ' + THOT + '\nChain: ' + HOME;
async function sign() {
  if (busy) return;
  const note = (t, c) => say(t, c, 'th-chat-v');
  const s = spec();
  if (!s.root || s.root === zeroHash) { note('Give the memory first. The signature is made over its root hash.', 'bad'); return; }
  if (!account) { note('Connect a wallet first. It signs the root hash.', 'bad'); return; }
  let p; try { p = await provider(); } catch (e) { note(reason(e), 'bad'); return; }
  $('th-sign').disabled = true; note('Sign the message in your wallet. No gas, nothing is sent…');
  try {
    const message = attestText(s.root);
    const signature = await createWalletClient({ account, transport: custom(p) }).signMessage({ message });
    // a plain key recovers to the wallet's address; a contract wallet's signature does not, and is checked with the wallet itself
    const signer = await recoverMessageAddress({ message, signature }).catch(() => null);
    signed = { root: s.root, chat: keccak256(signature), signature, signer: same(signer, account) ? account : null, account, message };
    $('th-chat').value = signed.chat;
    changed();
  } catch (e) { note(reason(e), 'bad'); }
  $('th-sign').disabled = false;
}
function signedNote() {
  const m = $('th-chat-v'); m.className = 'tool-msg ok'; m.textContent = '';
  const b = el('button', 'Copy signature', 'copy'); b.type = 'button';
  b.addEventListener('click', async () => {
    const proof = JSON.stringify({ message: signed.message, signature: signed.signature, signer: signed.account, attestation: signed.chat }, null, 1);
    try { await navigator.clipboard.writeText(proof); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Copy failed'; }
  });
  m.append(signed.signer ? 'Signed by ' + short(signed.signer) + '. ' : 'Signed with ' + short(signed.account) + ', a contract wallet: check it with that wallet. ', 'Keep the signature, it is the proof. ', b);
}

let timer;
function changed() {
  stale(); say('');
  // a signed attestation holds for one root: edited by hand it is no longer the signed one, and a new root clears it
  let cleared = '';
  if (signed) {
    const r = $('th-root').value.trim().toLowerCase(), c = $('th-chat').value.trim().toLowerCase();
    if (c !== signed.chat) signed = null;
    else if (r !== signed.root) { signed = null; $('th-chat').value = ''; cleared = 'The memory changed, so the signed attestation was cleared. Sign again.'; }
  }
  const s = spec();
  $('th-id').textContent = s.tokenId === null ? '…' : short('0x' + s.tokenId.toString(16).padStart(64, '0'));
  $('th-id').title = s.tokenId === null ? '' : s.tokenId.toString();
  if (signed) signedNote(); else say(cleared || (s.chatHashed ? 'Hashed to ' + short(s.chat) : ''), '', 'th-chat-v');
  say('', '', 'th-parent-v');
  say(busy ? '' : s.need.length ? 'Still needed: ' + s.need.join('; ') + '.' : !account ? 'Connect a wallet to run the dry run.' : '', '', 'th-need');
  clearTimeout(timer); timer = setTimeout(() => live(s), 600);
  return s;
}
/* asked of the chain a moment after typing stops: does this THOT exist already, and does the parent exist */
async function live(s) {
  if (!pub) return; const mine = ++seq;
  try {
    if (s.parent !== zeroHash) { const p = await read('hashIndex', [s.parent]); if (mine !== seq) return; say(p === 0n ? WORDS.UnknownParent : 'Parent found.', p === 0n ? 'bad' : '', 'th-parent-v'); if (p === 0n) $('th-more').open = true; }
    if (s.ok && account) { const id = await read('idOf', [s.author, account, s.root, s.prove, zeroHash, zeroHash]); if (mine !== seq) return;
      $('th-id').textContent = short('0x' + id.toString(16).padStart(64, '0')); $('th-id').title = id.toString();
      const o = await read('ownerOf', [id]).catch(() => null); if (mine !== seq) return; if (o) say('This THOT already exists, held by ' + short(o) + '. Minting again changes nothing.', '', 'th-need'); }
  } catch (e) { /* a read that fails here is asked again by the dry run */ }
}

async function setAccount(a) {
  const next = a && isAddress(a) ? getAddress(a) : null;
  if (next === account) return;
  account = next; role = null;
  if (!$('th-form')) return;
  if (!account) onChain = null; label();
  if (account && !held) WH.find(account, signedIn()).then(async (p) => { if (p && !held && same(account, next)) { await provider(); onChain = await WH.chainOf(p); label(); } }).catch(() => {});
  tag('th-wallet', account ? short(account) : 'not connected', account ? 'ok' : '');
  $('th-role').hidden = true; changed();
  if (!account || !pillar) return;
  const who = account;
  try { const r = await read('hasRole', [pillar, who]); if (who !== account) return; role = r; tag('th-role', r ? 'pillar' : 'author', 'ok'); }
  catch (e) { tag('th-role', 'role not read', 'warn'); }
}
async function connect() {
  say('Waiting for the wallet…');
  try {
    if (account && onChain === HOME) { const w = await WH.pick(); onChain = null; use(w.provider); }   // already there: the button changes the wallet
    const p = await provider(), a = await WH.home(p, HOME);
    onChain = HOME; await setAccount(a); label(); say('Your wallet is on ' + dep.network + '.', 'ok');
  } catch (e) { onChain = held ? await WH.chainOf(held) : null; label(); say(e && e.closed ? '' : reason(e) + ' Press the button to try again: the wallet opens and asks.', e && e.closed ? '' : 'bad'); }
}

async function check() {
  if (busy) return;
  const s = changed();
  if (s.need.length) { $('th-need').className = 'tool-msg bad'; return; }
  if (!account) { say('Connect a wallet first. The dry run is asked from your address.', 'bad'); return; }
  busy = true; $('th-check').disabled = true; say('Asking ' + dep.network + '…');
  try {
    const parentId = s.parent === zeroHash ? 0n : await read('hashIndex', [s.parent]);
    if (s.parent !== zeroHash && parentId === 0n) throw new Error(WORDS.UnknownParent);
    // your own THOT: anchor(holder, a), open to everyone. For another author: commit(author, holder, a), pillars only
    const call = same(s.author, account) ? { address: THOT, abi: ABI, functionName: 'anchor', args: [account, s.anchor(parentId)], account }
      : { address: THOT, abi: ABI, functionName: 'commit', args: [s.author, s.author, s.anchor(parentId)], account };
    const sim = await pub.simulateContract(call);
    let cost = null;
    try { const [gas, price] = await Promise.all([pub.estimateContractGas(call), pub.getGasPrice()]); cost = gas * price; } catch (e) { /* shown as not estimated */ }
    $('th-gas').textContent = cost === null ? 'not estimated' : 'about ' + formatUnits(cost, 18).slice(0, 8) + ' ' + chain.nativeCurrency.symbol;
    const exists = await read('ownerOf', [sim.result]).catch(() => null);
    quoted = { s, tokenId: sim.result, signed, call };
    say(exists ? 'The dry run passed. This THOT already exists, so a send would mint nothing new.' : 'The dry run passed. MINT sends one transaction: the THOT goes to ' + short(s.author) + '.', 'ok');
    $('th-go').disabled = false;
  } catch (e) { say(reason(e), 'bad'); }
  busy = false; $('th-check').disabled = false;
}

async function mint() {
  if (!quoted || busy) return;
  busy = true; $('th-go').disabled = true; $('th-check').disabled = true;
  const q = quoted;
  try {
    const p = await provider();
    const a = getAddress(await WH.home(p, HOME)); onChain = HOME; label();
    if (a !== account) { await setAccount(a); throw new Error('The wallet is now on ' + short(a) + ', not the address the dry run used. Press testaMINT again.'); }
    const wallet = createWalletClient({ account, transport: custom(p) });
    const ch = { id: HOME, name: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: { default: { http: [dep.rpc] } } };
    say('Confirm the mint in your wallet…');
    const hash = await wallet.writeContract({ chain: ch, address: THOT, abi: ABI, functionName: q.call.functionName, args: q.call.args });
    quoted = null; say('Sent. Waiting for ' + dep.network + ' to record it…');
    const r = await pub.waitForTransactionReceipt({ hash, timeout: 180000 });
    if (r.status !== 'success') throw new Error('The mint was refused on chain. See ' + tx(hash));
    say('Done.', 'ok');
    $('th-result').hidden = false; $('th-result-h').textContent = 'Your THOT';
    await show(q.tokenId, $('th-facts'), hash);
    if (q.signed) { kv($('th-facts'), 'Attestation signature', code(q.signed.signature)).style.overflowWrap = 'anywhere'; kv($('th-facts'), 'Signed message', el('pre', q.signed.message)); }
    const n = $('th-next'); n.textContent = '';
    const go = (href, text, alt) => { const x = link(href, text); x.className = 'cta' + (alt ? ' alt' : ''); n.append(x, ' '); };
    go('thot-lookup.html?id=' + q.tokenId, 'Its page'); if (q.signed) go('verify.html', 'Verify the signature', true); go('dnft.html', 'Name it on an iNFT', true);
    $('th-result').scrollIntoView({ block: 'nearest' });
  } catch (e) { say(reason(e), 'bad'); if (quoted) $('th-go').disabled = false; }
  busy = false; $('th-check').disabled = false;
}

/* ---------- one THOT, read back from the chain (both pages) ---------- */

async function show(tokenId, body, hash) {
  body.textContent = ''; kv(body, 'THOT', 'Reading ' + dep.network + '…');
  const [owner, m] = await Promise.all([read('ownerOf', [tokenId]).catch(() => null), read('referenceOf', [tokenId]).catch(() => null)]);
  body.textContent = '';
  if (!owner || !m) { kv(body, 'THOT', 'No THOT has this id on ' + dep.network + '.'); return false; }
  const root = m.hash, chat = m.provenance, prov = m.node, parent = m.parentId, ts = m.timestamp, by = m.pillar, author = m.author;
  kv(body, 'Token id', code(tokenId.toString()));
  kv(body, 'Held by', [code(owner), same(owner, account) ? ' (your wallet)' : '']);
  kv(body, 'Author', code(author));
  kv(body, 'Minted by', [code(by), same(by, author) ? ' (the author)' : ' (a pillar)']);
  kv(body, 'Root hash', code(root));
  kv(body, 'Attestation', chat === zeroHash ? 'none' : code(chat));
  kv(body, 'Provider', prov === zeroAddress ? 'none' : code(prov));
  kv(body, 'Parent', parent === 0n ? 'none: a root memory' : link('thot-lookup.html?id=' + parent, 'THOT ' + short('0x' + parent.toString(16).padStart(64, '0'))));
  kv(body, 'Minted', when(ts));
  kv(body, 'Contract', link(dep.explorer + '/address/' + THOT, THOT, true));
  if (hash) kv(body, 'Transaction', link(tx(hash), short(hash), true));
  return true;
}

/* ---------- the reader (thot-lookup.html) ---------- */

async function lookup() {
  const v = $('tl-q').value.trim(), out = $('tl-facts'), msg = (t, c) => say(t, c, 'tl-msg');
  out.textContent = ''; $('tl-card').hidden = true;
  if (!v) { msg(''); return; }
  if (!pub) { msg('The contract could not be reached.', 'bad'); return; }
  msg('Reading ' + dep.network + '…');
  try {
    if (isAddress(v) && v.length === 42) {
      const n = await read('balanceOf', [getAddress(v)]);
      $('tl-card').hidden = false; kv(out, 'Address', code(getAddress(v))); kv(out, 'THOTs held', String(n)); msg(''); return;
    }
    let id = null;
    if (isHash(v)) { const byRoot = await read('hashIndex', [v]); id = byRoot !== 0n ? byRoot : BigInt(v); }
    else if (/^[0-9]+$/.test(v)) id = BigInt(v);
    if (id === null) { msg('Type a token id, a root hash, or an address.', 'bad'); return; }
    $('tl-card').hidden = false;
    const found = await show(id, out);
    msg(found ? '' : 'Nothing found.', found ? '' : 'bad'); if (!found) $('tl-card').hidden = true;
  } catch (e) { msg(reason(e), 'bad'); }
}

/* ---------- wiring ---------- */

const live_ = await start();
if ($('th-form')) {
  for (const id of ['th-root', 'th-chat', 'th-author', 'th-provider', 'th-parent']) $(id).addEventListener('input', changed);
  // the memory typed as text is hashed into the root; a root may also be pasted directly
  const sha = async (t) => '0x' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const typed = async () => { const t = $('th-text').value, h = t ? await sha(t) : ''; if ($('th-text').value !== t) return; $('th-root').value = h; changed(); };
  $('th-text').addEventListener('input', typed);
  { const q = new URLSearchParams(location.search), text = q.get('text'), parent = (q.get('parent') || '').trim();   // from the name's page: the memory, and the root it follows
    if (parent && isHash(parent)) { $('th-parent').value = parent; $('th-more').open = true; }
    if (text) { $('th-text').value = text.slice(0, 20000); await typed(); } }
  $('th-connect').addEventListener('click', connect);
  $('th-sign').addEventListener('click', sign);
  $('th-check').addEventListener('click', check);
  $('th-go').addEventListener('click', mint);
  if (!live_) { $('th-check').disabled = true; $('th-sign').disabled = true; say('THOT is not deployed on this chain.', 'bad'); }
  else {
    changed();
    document.addEventListener('aplogin', (e) => { const d = e.detail; setAccount(d ? (d.evm || d.address) : null); });
    const st = window.APLogin && window.APLogin.state && window.APLogin.state();
    if (st) setAccount(st.evm || st.address);
    else if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0]) setAccount(a[0]); }).catch(() => {});
  }
}
if ($('tl-q')) {
  $('tl-form').addEventListener('submit', (e) => { e.preventDefault(); lookup(); });
  const id = new URLSearchParams(location.search).get('id');
  if (id) { $('tl-q').value = id; lookup(); }
}
