/* mint.js: choose a chain with the APChains connector, then mint an iNFT there through Agency.
 *
 * Direct mints on iNFT_7857 need MINTER_ROLE, which a visitor does not hold. Agency holds it and is open to anyone:
 *   Agency.createAgency({owner, 0, 0, label}, [one open agent])   value = 2 x quote, the rest is refunded
 *   Agency.releaseAgent(agencyId, tokenId)                         the token becomes the caller's
 *   ERC6551Registry.createAccount(iNFTAccount, 0, chainId, iNFT_7857, tokenId)
 * Each of the three is simulated from the connected address before the wallet opens. On Hedera the fee is quoted in
 * tinybar and msg.value travels in weibar, so the value is the quote x 10^10 (chains.json: valueScale).
 * Everything shown is read from the chain; nothing is sent until the visitor presses Mint, Release or Open.
 * Two pages load this file: mint.html (the form) and mint-recent.html (the newest tokens, and nothing else).
 * Explanations are not on the page: they are popup notes in mint.html and the questions in mint-faq.html.
 * Library: viem 2.58.8 pinned on esm.sh, as the other pages. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, keccak256, stringToHex, encodeFunctionData, decodeFunctionResult, formatUnits, getAddress, zeroAddress, zeroHash } from 'https://esm.sh/viem@2.58.8';

const ABI = parseAbi([
  'struct AgencyParams { address owner; address identity; address royaltyPolicy; string label; }',
  'struct AgentSpec { bytes32 contentRoot; string storageURI; bytes32 metadataRoot; uint256 dimensions; uint8 parallelUnits; string tokenURI; bool sealed_; bytes32 sealedKeyHash; bytes identityData; bool soulbound; }',
  'struct Payload { bytes32 contentRoot; string storageURI; bytes32 metadataRoot; uint256 dimensions; uint8 parallelUnits; uint40 mintedAt; bytes32 sealedKeyHash; bool verified; }',
  // Agency
  'function quote(uint256 seats, address identityAdapter) view returns (uint256 creationFee, uint256 seatFees, uint256 identityCost, uint256 total)',
  'function createAgency(AgencyParams p, AgentSpec[] agents) payable returns (uint256 agencyId, uint256[] tokenIds)',
  'function releaseAgent(uint256 agencyId, uint256 agentTokenId)',
  'function agencyCount() view returns (uint256)',
  'function agentsOf(uint256 agencyId) view returns (uint256[])',
  'function feeRecipient() view returns (address)',
  'function paused() view returns (bool)',
  // iNFT_7857
  'function MINTER_ROLE() view returns (bytes32)',
  'function hasRole(bytes32 role, address who) view returns (bool)',
  'function isRootUsed(bytes32 root) view returns (bool)',
  'function totalMinted() view returns (uint256)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function bondOf(uint256 tokenId) view returns (uint8)',
  'function getPayload(uint256 tokenId) view returns (Payload)',
  'function validDimensions() view returns (uint256[12])',
  // ERC6551Registry
  'function createAccount(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) returns (address)',
  'function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) view returns (address)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
  // the refusals a visitor can meet, so a dry run can say why in words
  'error Underpaid(uint256 sent, uint256 required)',
  'error EmptyAgency()',
  'error LabelTooLong(uint256 length, uint256 max)',
  'error SealedKeyMismatch(uint256 index)',
  'error FeeTransferFailed()',
  'error RefundFailed()',
  'error NotAgencyOwner(uint256 agencyId)',
  'error ParentListed(uint256 agencyId)',
  'error EnforcedPause()',
  'error ZeroBytes32()',
  'error EmptyString()',
  'error StringTooLong(uint256 length)',
  'error InvalidDimension(uint256 dimensions)',
  'error ContentRootAlreadyMinted(bytes32 root)',
  'error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)',
  'error AccountCreationFailed()',
]);
const WORDS = {
  Underpaid: 'The fee rose since it was read. Press compile again.',
  EnforcedPause: 'Minting is paused on this chain.',
  ContentRootAlreadyMinted: 'An iNFT already commits to exactly this text. Change the text: each agent must be its own.',
  InvalidDimension: 'The contract does not accept that vector size.',
  LabelTooLong: 'The agent name is too long for the contract: 64 bytes at most.',
  StringTooLong: 'An address or the record is over 2048 bytes.',
  EmptyString: 'The agent needs a data address or a record.',
  ZeroBytes32: 'The agent needs a content commitment. Paste the text under "What the agent is".',
  SealedKeyMismatch: 'The contract refused the open agent settings.',
  NotAgencyOwner: 'Your wallet does not own that agency, so it cannot release the token.',
  ParentListed: 'The agency token has an approval set, as when it is listed for sale. Clear the approval, then release.',
  AccessControlUnauthorizedAccount: 'That call needs a role your wallet does not hold.',
  RefundFailed: 'The contract could not return the unused part of the payment to your address.',
  FeeTransferFailed: 'The contract could not pay the fee to its recipient.',
  AccountCreationFailed: 'The account could not be created.',
};
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const HOME = 8453;         // Base: www/main/ is the production copy (deploy/build_main.py)
const RECENT = 5;          // how many tokens the "Recently minted" list reads
const SCAN = 20;           // how many of the newest agencies are checked for an unreleased token
// A part that is not on this page gets a stand-in that is never shown, so the parts that are here run unchanged.
const absent = {};
const has = (id) => !!document.getElementById(id);
const $ = (id) => {
  const e = document.getElementById(id); if (e) return e;
  if (!absent[id]) { absent[id] = document.createElement('table'); absent[id].appendChild(document.createElement('tbody')); absent[id].value = ''; }
  return absent[id];
};
const FORM = has('mt-form'), LIST = has('mt-recent');
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const bytes = (s) => new TextEncoder().encode(s).length;
const b64 = (s) => { let o = ''; for (const c of new TextEncoder().encode(s)) o += String.fromCharCode(c); return btoa(o); };
const okUrl = (u) => /^https:\/\/\S+$/.test(u) || /^ipfs:\/\/\S+$/.test(u);

let chosen = null, dep = null, account = null, pub = null, quoted = null, fee = null;
let busy = false, rootSeen = { root: null, used: null }, sent = null;
const touched = new Set();

function coin() { return chosen ? chosen.nativeCurrency.symbol : ''; }
function amount(wei, places) {
  const s = formatUnits(wei, 18), i = s.indexOf('.');
  return (i < 0 ? s : s.slice(0, i + 1 + (places || 4)).replace(/\.?0+$/, '')) + ' ' + coin();
}
function say(text, cls, id) { const m = $(id || 'mt-msg'); m.textContent = text || ''; m.className = 'jd-msg' + (cls ? ' ' + cls : ''); }
function reason(e) {
  let name = null;
  if (e && typeof e.walk === 'function') { const c = e.walk((x) => x && x.data && x.data.errorName); name = c && c.data && c.data.errorName; }
  if (name && WORDS[name]) return WORDS[name];
  const text = (e && (e.shortMessage || e.message)) || String(e);
  if ((e && e.code === 4001) || /user rejected|user denied|rejected the request/i.test(text)) return 'You closed the wallet without confirming. Nothing was sent.';
  return text.split('\n')[0];
}
function link(href, text, outside) { const a = el('a', text); a.href = href; if (outside) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
function tag(id, text, cls) { const t = $(id); t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); }
function kv(body, k, v) { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(...(Array.isArray(v) ? v : [v])); tr.append(td); body.append(tr); return td; }
function addr(a) { return el('code', a, 'addr'); }
function contract(a) { return link(dep.explorer + '/address/' + a, a, true); }
function step(text, href) { const li = el('li', text + ' '); if (href) li.appendChild(link(href, 'view the transaction', true)); $('mt-steps').appendChild(li); $('mt-progress').hidden = false; }
function provider() { return (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum || null; }
function read(address, functionName, args) { return pub.readContract({ address, abi: ABI, functionName, args: args || [] }); }
function stale() { quoted = null; $('mt-go').disabled = true; $('mt-go').classList.remove('primary'); $('mt-check').classList.add('primary'); }

/* ---------- the form is on the page from the start; this puts the cursor in it ---------- */

function openBuilder(yes, focus) {
  if (yes && focus && dep && FORM) { const f = $('mt-label').value ? $('mt-content') : $('mt-label'); f.focus({ preventScroll: true }); }
}

/* ---------- 1. the chain ---------- */

/* The same screen lives on another chain, on its own page. That chain is offered in the list beside this one. Choosing
 * it moves the wallet there at once when a wallet is connected, and opens that page; with no wallet yet, that page's
 * Connect button puts the wallet on its chain. */
const ELSEWHERE = { 296: { name: 'Hedera testnet', kind: 'test network', href: '../mint.html', chain: { chainId: 296, name: 'Hedera Testnet', nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 }, rpc: ['https://testnet.hashio.io/api'], explorers: [{ url: 'https://hashscan.io/testnet' }], testnet: true } } };
async function elsewhere(c) {
  const E = ELSEWHERE[c.chainId]; $('mt-count').textContent = 'Opening ' + E.name + '\u2026';
  if (account) { try { await window.APChains.connect(c.chainId, provider() || undefined); } catch (e) { $('mt-count').textContent = reason(e) + ' Opening ' + E.name + ' anyway: connect there to switch.'; await new Promise((r) => setTimeout(r, 1800)); } }
  location.href = E.href;
}

async function draw() {
  const q = $('mt-q').value.trim(), open = $('mt-other').open, AP = window.APChains;
  // the two cards: this page's chain, and the other one. One button each
  const two = [(await AP.get(HOME).catch(() => null))].filter(Boolean);
  for (const id of Object.keys(ELSEWHERE).map(Number)) two.push((await AP.get(id).catch(() => null)) || ELSEWHERE[id].chain);
  const ul = $('mt-chains'); ul.textContent = ''; ul.classList.add('mt-two');
  for (const c of two) {
    const far = ELSEWHERE[c.chainId], kind = far ? far.kind : HOME === 296 ? 'test network' : 'live network';
    const li = el('li'), who = el('span', '', 'who'); li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(!!chosen && chosen.chainId === c.chainId));
    who.append(el('span', far ? far.name : c.name, 'nm'), el('span', kind.charAt(0).toUpperCase() + kind.slice(1) + ' \u00b7 ' + c.nativeCurrency.symbol + ' \u00b7 chain ' + c.chainId, 'id'));
    const pick = el('button', far ? 'Switch' : account && chosen && chosen.chainId === c.chainId ? 'In use' : 'Connect'); pick.type = 'button';
    pick.onclick = far ? () => elsewhere(c) : async () => { if (!chosen || chosen.chainId !== c.chainId) await choose(c); try { setAccount(await AP.connect(c.chainId, provider() || undefined)); $('m-chain').hidePopover(); } catch (e) { $('mt-count').textContent = reason(e); } };
    li.append(who, pick); ul.appendChild(li);
  }
  // other chains, only those where the iNFT contracts are deployed; with none, the toggle is not offered at all
  const deployed = (c) => !!c.inft && c.chainId !== HOME && !ELSEWHERE[c.chainId]; $('mt-other').hidden = !(await AP.ranked('')).some(deployed);
  const all = $('mt-all'); all.textContent = ''; $('mt-all-n').textContent = '';
  if (!open || $('mt-other').hidden) return;
  const ranked = (await AP.ranked(q)).filter(deployed), list = ranked.slice(0, 60);
  if ($('mt-q').value.trim() !== q || !$('mt-other').open) return;   // typed on while the list was being read
  for (const c of list) {
    const li = el('li'), who = el('span', '', 'who'); if (chosen && chosen.chainId === c.chainId) li.className = 'on';
    who.append(el('span', c.name, 'nm'), el('span', c.nativeCurrency.symbol + ' \u00b7 chain ' + c.chainId + (c.inft ? ' \u00b7 iNFT live' : ''), 'id')); li.append(who);
    if (c.inft) { const use = el('button', 'Use'); use.type = 'button'; use.onclick = () => choose(c); li.append(use); }
    const add = el('button', 'Add'); add.type = 'button'; add.title = 'Add ' + c.name + ' to your wallet';
    add.onclick = () => AP.connect(c.chainId, provider() || undefined).then(
      (a) => { $('mt-all-n').textContent = 'Wallet ' + short(a) + ' is on ' + c.name + '.'; if (dep && chosen.chainId === c.chainId) setAccount(a); },
      (e) => { $('mt-all-n').textContent = reason(e); });
    li.append(add); all.appendChild(li);
  }
  $('mt-all-n').textContent = !list.length ? 'No chain matches. Try a chain id.' : list.length < ranked.length ? 'The first ' + list.length + ' of ' + ranked.length.toLocaleString('en-US') + '. Type a name or a chain id to narrow it.' : list.length + (list.length === 1 ? ' chain.' : ' chains.');
}

async function choose(c) {
  chosen = c; fee = null; stale(); $('mt-steps').textContent = ''; $('mt-progress').hidden = true; say(''); say('', '', 'mt-sim');
  dep = await window.APChains.inft(c.chainId);
  $('mt-chain-name').textContent = dep ? dep.network : 'Base';
  $('mt-chain-sum').textContent = c.name + ' (chain ' + c.chainId + ')';
  tag('mt-chain-state', dep ? 'iNFT live' : 'no iNFT contracts on ' + c.name, dep ? 'ok' : 'warn');
  $('mt-on').hidden = !dep; $('mt-off').hidden = !!dep;
  draw();
  if (!dep) { openBuilder(true); return; }
  pub = createPublicClient({ transport: http(dep.rpc, { batch: true, timeout: 25000 }) });
  const t = $('mt-facts'); t.textContent = '';
  kv(t, 'Network', dep.network + ' (chain ' + c.chainId + ')');
  kv(t, 'Agency, the minter', contract(dep.Agency));
  kv(t, 'iNFT contract', contract(dep.iNFT_7857));
  kv(t, 'Audit', dep.audited ? 'audited' : 'not audited');
  preview();
  const here = dep;
  const guard = (p) => p.catch((e) => { if (dep === here) console.warn(e); });
  if (FORM) { guard(gate()); guard(readFee()); guard(dims()); guard(wallet()); guard(resume()); }
  guard(recent());
  const id = new URLSearchParams(location.search).get('id');
  if (id && /^\d+$/.test(id)) { openBuilder(true); guard(showToken(BigInt(id), null)); }
}

/* ---------- who can mint, read live ---------- */

async function gate() {
  const t = $('mt-gate-facts');
  try {
    const role = await read(dep.iNFT_7857, 'MINTER_ROLE');
    const [agencyMints, paused, to, mine] = await Promise.all([
      read(dep.iNFT_7857, 'hasRole', [role, dep.Agency]), read(dep.Agency, 'paused'), read(dep.Agency, 'feeRecipient'),
      account ? read(dep.iNFT_7857, 'hasRole', [role, account]) : null,
    ]);
    t.textContent = '';
    kv(t, 'Agency is a minter', agencyMints ? 'yes' : 'no: minting through Agency would be refused');
    kv(t, 'Your wallet is a minter', mine === null ? 'connect a wallet to read this' : mine ? 'yes: this wallet could also mint directly, which this page does not offer' : 'no: a direct mint from ' + short(account) + ' is refused, so the page goes through Agency');
    kv(t, 'Agency open to anyone', paused ? 'paused now: nobody can mint until it is unpaused' : 'yes, for the mint fee');
    kv(t, 'The fee is paid to', addr(to));
    tag('mt-gate-state', agencyMints && !paused ? 'open, read just now' : paused ? 'Agency is paused now' : 'Agency is not a minter now', agencyMints && !paused ? 'ok' : 'warn');
  } catch (e) {
    t.textContent = ''; kv(t, 'Roles', 'Could not be read from ' + dep.network + ' just now: ' + reason(e));
    tag('mt-gate-state', 'not read', 'warn');
  }
}

/* ---------- 2. the wallet ---------- */

async function setAccount(a) {
  const next = a && /^0x[0-9a-fA-F]{40}$/.test(a) ? getAddress(a) : null;
  if (next === account) return;
  account = next; stale(); preview();
  if (account) openBuilder(true);
  if (!dep) return;
  const here = dep;
  const guard = (p) => p.catch((e) => { if (dep === here) console.warn(e); });
  if (FORM) { guard(wallet()); guard(gate()); guard(resume()); }
  guard(recent());
}

/* The chain the wallet is on right now, beside the address: its name, then TESTNET or MAINNET in a solid badge, so
 * test money and real money cannot be confused. It is the wallet's own chain, which may differ from the chain picked
 * on this page; when it does, the badge says so. */
async function net() {
  const box = $('mt-net'), p = provider();
  if (!account || !p) { box.hidden = true; return; }
  let id; try { id = Number(await p.request({ method: 'eth_chainId' })); } catch (e) { box.hidden = true; return; }
  const c = await window.APChains.get(id).catch(() => null);
  const test = c ? !!c.testnet : null, name = c ? c.name : 'chain ' + id;
  box.textContent = '';
  box.append(el('span', name, 'nm'), el('span', test === null ? 'UNKNOWN CHAIN' : test ? 'TESTNET' : 'MAINNET', 'kind'));
  if (chosen && id !== chosen.chainId) box.append(el('span', 'not ' + chosen.name, 'off'));
  box.className = 'mt-net ' + (test === null ? 'unknown' : test ? 'testnet' : 'mainnet');
  box.title = test === null ? 'This page does not know chain ' + id + '.' : test ? 'A test network: the coins here have no value.' : 'A live network: transactions here spend real money.';
  box.hidden = false;
}

async function wallet() {
  $('mt-connect').classList.toggle('primary', !account);
  net().catch(() => {});
  if (!account) { tag('mt-wallet-state', 'not connected'); $('mt-who').textContent = ''; $('mt-connect').textContent = 'Connect wallet'; return; }
  tag('mt-wallet-state', short(account), 'ok');
  $('mt-connect').textContent = 'Switch wallet to ' + dep.network;
  $('mt-who').textContent = account + ': reading the balance…';
  try {
    const bal = await pub.getBalance({ address: account });
    $('mt-who').textContent = account + ' holds ' + amount(bal) + ' on ' + dep.network + '.' + (bal === 0n ? ' It needs some to pay the fee and gas.' : '');
  } catch (e) { $('mt-who').textContent = account + ': the balance could not be read just now.'; }
}

async function connect() {
  if (!chosen) return;
  $('mt-who').textContent = 'Waiting for the wallet…';
  try { const a = await window.APChains.connect(chosen.chainId, provider() || undefined); await setAccount(a); wallet().catch(() => {}); }
  catch (e) { $('mt-who').textContent = reason(e); }
}

/* ---------- 3 and 4. the agent, and exactly what is written ---------- */

async function dims() {
  const list = await read(dep.iNFT_7857, 'validDimensions');
  const sel = $('mt-dim'), keep = sel.value || '1024'; sel.textContent = '';
  for (const d of list) { const o = el('option', String(d)); o.value = String(d); sel.appendChild(o); }
  sel.value = list.some((d) => String(d) === keep) ? keep : String(list[0]);
}

function spec() {
  const label = $('mt-label').value.trim(), desc = $('mt-desc').value.trim(), image = $('mt-image').value.trim();
  const uri = $('mt-uri').value.trim(), content = $('mt-content').value, soulbound = $('mt-soul').checked;
  const need = [], bad = {};
  const miss = (field, short, words) => { need.push(short); bad[field] = words; };
  if (!label) miss('label', 'an agent name', 'Give the agent a name.');
  else if (bytes(label) > 64) miss('label', 'a shorter name (64 bytes at most)', 'Too long: ' + bytes(label) + ' bytes, and the contract takes 64.');
  const len = content.trim().length;
  if (len < 20) miss('content', 'the text the token commits to (at least 20 characters)', len ? (20 - len) + ' more characters needed: 20 at least.' : 'Paste the text the token commits to: 20 characters at least.');
  else if (unfilled(content)) miss('content', 'every blank in the text filled in', 'Still blank: ' + unfilled(content) + '. Fill it in first, because the mint cannot be changed.');
  if (image && !okUrl(image)) miss('image', 'an image address starting https:// or ipfs://', 'Must start https:// or ipfs:// and hold no spaces.');
  if (uri && !okUrl(uri)) miss('uri', 'a record address starting https:// or ipfs://', 'Must start https:// or ipfs:// and hold no spaces.');
  const rec = { name: label }; if (desc) rec.description = desc; if (image) rec.image = image;
  const json = JSON.stringify(rec), hosted = !!uri && okUrl(uri);
  const pointer = hosted ? uri : 'data:application/json;base64,' + b64(json);
  if (bytes(pointer) > 2048) miss(hosted ? 'uri' : 'desc', hosted ? 'a shorter record address (2048 bytes at most)' : 'a shorter description: the record is ' + bytes(pointer) + ' bytes and the contract takes 2048',
    hosted ? 'Too long: ' + bytes(pointer) + ' bytes, and the contract takes 2048.' : 'Too long: the record comes to ' + bytes(pointer) + ' bytes and the contract takes 2048.');
  const root = len ? keccak256(stringToHex(content)) : null;
  if (root && rootSeen.root === root && rootSeen.used === true) miss('content', 'a text no other iNFT commits to', WORDS.ContentRootAlreadyMinted);
  return {
    need, bad, root, len, json, hosted, pointer, label, soulbound,
    params: { owner: account || zeroAddress, identity: zeroAddress, royaltyPolicy: zeroAddress, label },
    agents: [{ contentRoot: root || zeroHash, storageURI: pointer, metadataRoot: keccak256(stringToHex(json)), dimensions: BigInt($('mt-dim').value || '1024'), parallelUnits: 1,
      tokenURI: pointer, sealed_: false, sealedKeyHash: zeroHash, identityData: '0x', soulbound }],
  };
}

/** the first <placeholder> left in a persona file, or '' */
function unfilled(text) {
  let j; try { j = JSON.parse(text); } catch (e) { return ''; } if (!j || typeof j !== 'object' || !('persona' in j)) return '';
  const walk = (v) => (typeof v === 'string' ? (/^\s*<[^<>]+>\s*$/.exec(v) || [''])[0].trim() : v && typeof v === 'object' ? Object.values(v).map(walk).find(Boolean) || '' : ''); return walk(j);
}

function preview() {
  { const n = $('mt-label').value.trim(), b = $('mt-go'); b.textContent = n ? 'MINT ' + (n.length > 24 ? n.slice(0, 23) + '\u2026' : n) : 'MINT'; b.title = n ? 'Mint the iNFT ' + n : ''; }   // the button names what it mints
  if (!dep || !FORM) return;
  const s = spec(), a = s.agents[0], t = $('mt-preview'); t.textContent = '';
  const where = s.hosted ? el('code', s.pointer) : 'a record written on chain as a data address, ' + bytes(s.pointer) + ' bytes (shown below)';
  kv(t, 'Agency label', s.label || 'not given yet');
  kv(t, 'Agency owner', account ? addr(account) : 'the wallet you connect');
  kv(t, 'Token record (tokenURI)', where);
  kv(t, 'Agent data address (storageURI)', s.hosted ? el('code', s.pointer) : 'the same record');
  kv(t, 'Content commitment (contentRoot)', s.root ? addr(s.root) : 'appears when you paste the text');
  kv(t, 'Record commitment (metadataRoot)', addr(a.metadataRoot));
  kv(t, 'Vector size (dimensions)', String(a.dimensions) + ', with 1 parallel unit');
  kv(t, 'Sealed', 'no: an open agent, with no sealed key');
  kv(t, 'Bond', s.soulbound ? 'soulbound: the token locks when it is released to your wallet, and can never move again' : 'transferable');
  kv(t, 'Identity adapter', 'none');
  kv(t, 'Royalty policy', 'none set here; the contract default applies');
  if (s.need.length) kv(t, 'Still needed', s.need.join('; ') + '.').className = 'warn';
  $('mt-root').textContent = 'The content commitment is the keccak-256 hash of the text under "What the agent is". The record commitment is the hash of the record below. The chain stores the hashes, not the text: keep your own copy.';
  $('mt-record').textContent = JSON.stringify(JSON.parse(s.json), null, 2) + (s.hosted ? '\n\nNot written on chain: the token points at ' + s.pointer + ' instead. Only the hash of this record is written.' : '');
  $('mt-bond-note').textContent = s.soulbound ? 'Soulbound cannot be undone. The token will stay in the wallet that releases it.' : 'A transferable token can be made soulbound later. A soulbound token can never be undone.';
  fields(s); hint(s);
  return s;
}

/* live validation in words, under each field. A field is only called wrong once the visitor has been in it. */
function fields(s) {
  const good = {
    label: s.label ? bytes(s.label) + ' of 64 bytes.' : '',
    desc: '',
    content: s.root ? s.len + ' characters. Commitment ' + s.root.slice(0, 10) + '…' + s.root.slice(-6) + (rootSeen.root === s.root && rootSeen.used === false ? '. No iNFT commits to this text yet.' : rootSeen.root === s.root ? '.' : '. Checking it is new…') : '',
    image: '',
    uri: s.hosted ? 'The token will point at this address.' : '',
  };
  for (const f of ['label', 'desc', 'content', 'image', 'uri']) {
    const v = $('mt-' + f + '-v'), input = $('mt-' + f), wrong = s.bad[f] && (touched.has(f) || (f !== 'label' && f !== 'content') || input.value.length > 0);
    v.textContent = wrong ? s.bad[f] : s.bad[f] ? '' : good[f];
    v.className = 'mt-v' + (wrong ? ' bad' : good[f] && !s.bad[f] && f === 'content' && rootSeen.root === s.root && rootSeen.used === false ? ' ok' : '');
    input.closest('.mt-f').classList.toggle('is-bad', !!wrong);
    input.setAttribute('aria-invalid', String(!!wrong));
  }
  if (s.bad.uri) $('mt-more').open = true;
}

/* one line above the buttons: what is still needed, in words */
function hint(s) {
  const n = $('mt-need'); let text, cls = '';
  if (busy) return;
  if (s.need.length) text = 'Still needed: ' + s.need.join('; ') + '.';
  else if (!account) text = 'Connect a wallet, then press compile.';
  else if (!quoted) text = '';
  else text = '';
  n.textContent = text; n.className = 'mt-need' + cls;
}

/* is the text new? asked of the chain a moment after the visitor stops typing */
let rootTimer;
function askRoot() {
  clearTimeout(rootTimer);
  rootTimer = setTimeout(async () => {
    if (!dep) return;
    const s = spec(); if (!s.root || s.len < 20 || rootSeen.root === s.root) return;
    try { const used = await read(dep.iNFT_7857, 'isRootUsed', [s.root]); rootSeen = { root: s.root, used }; }
    catch (e) { rootSeen = { root: s.root, used: null }; }
    preview();
  }, 700);
}

/* ---------- 5. cost and dry run ---------- */

async function readFee() {
  tag('mt-fee-state', 'reading…');
  try {
    const gasPrice = await pub.getGasPrice();
    // quote() reads tx.gasprice, so the call has to carry one
    const out = await pub.call({ to: dep.Agency, gasPrice, data: encodeFunctionData({ abi: ABI, functionName: 'quote', args: [1n, zeroAddress] }) });
    const q = decodeFunctionResult({ abi: ABI, functionName: 'quote', data: out.data });
    const scale = BigInt(dep.valueScale || '1');
    fee = { gasPrice, total: q[3] * scale, creation: q[0] * scale, seat: q[1] * scale, raw: q[3] };
    $('mt-fee').textContent = amount(fee.total, 8);
    $('mt-send').textContent = amount(fee.total * 2n, 8);
    if (!quoted) { $('mt-gas').textContent = 'after compile'; $('mt-gas-l').textContent = 'Gas for the mint'; }
    $('mt-fee-note').textContent = 'The fee is ' + amount(fee.creation, 8) + ' for the agency plus ' + amount(fee.seat, 8) + ' for the agent' + (dep.feeUnit ? ' (' + fee.raw + ' ' + dep.feeUnit + ' in all)' : '') + ', set by the Agency from the gas price of the moment, ' + amount(fee.gasPrice * 1000000n, 4) + ' per million gas. It can change between compile and the send, so twice the fee is sent and the contract returns what it does not use in the same transaction.';
    tag('mt-fee-state', 'live', 'ok');
    return fee;
  } catch (e) {
    $('mt-fee').textContent = $('mt-send').textContent = 'not read';
    tag('mt-fee-state', 'not read', 'warn'); throw e;
  }
}

async function check() {
  if (busy) return;
  stale();
  const out = (t, c) => say(t, c, 'mt-sim');
  for (const f of ['label', 'content']) touched.add(f);
  busy = true; $('mt-check').disabled = true;
  try {
    if (!dep) throw new Error('Choose a chain marked iNFT live.');
    const s = preview();
    if (s.need.length) { const first = ['label', 'content', 'image', 'uri', 'desc'].find((f) => s.bad[f]); if (first) $('mt-' + first).focus(); for (const f of Object.keys(s.bad)) touched.add(f); out(''); busy = false; $('mt-check').disabled = false; preview(); $('mt-need').className = 'mt-need bad'; return; }
    if (!account) throw new Error('Connect a wallet first. Compile is asked from your address.');
    out('Reading the fee and asking ' + dep.network + '. This can take a few seconds…');
    const [paused, used] = await Promise.all([read(dep.Agency, 'paused'), read(dep.iNFT_7857, 'isRootUsed', [s.root])]);
    if (paused) throw new Error(WORDS.EnforcedPause);
    rootSeen = { root: s.root, used };
    if (used) throw new Error(WORDS.ContentRootAlreadyMinted);
    const f = await readFee(), value = f.total * 2n;
    const balance = await pub.getBalance({ address: account });
    if (balance < value) throw new Error('The wallet holds ' + amount(balance) + ' and the mint sends ' + amount(value, 8) + ' before gas. Add ' + coin() + ' and try again.');
    const call = { address: dep.Agency, abi: ABI, functionName: 'createAgency', args: [s.params, s.agents], account, value, gasPrice: f.gasPrice };
    const sim = await pub.simulateContract(call);
    const agencyId = sim.result[0], tokenId = sim.result[1][0];
    let gas = null;
    try { gas = await pub.estimateContractGas(call); } catch (e) { /* shown as not estimated */ }
    const gasCost = gas === null ? null : gas * f.gasPrice;
    $('mt-gas').textContent = gasCost === null ? 'not estimated' : 'about ' + amount(gasCost, 3);
    $('mt-gas-l').textContent = gas === null ? 'Gas: the chain gave no estimate' : 'Gas for the mint, ' + gas + ' units';
    if (gasCost !== null && balance < value + gasCost) throw new Error('Compile passes, but the wallet holds ' + amount(balance) + ' and the mint needs about ' + amount(value + gasCost, 3) + ' with gas. Add ' + coin() + '.');
    quoted = { s, value };
    out('Compile passed. Sent now, this mints iNFT #' + tokenId + ' inside agency #' + agencyId + ' for ' + amount(f.total, 8) + (gasCost === null ? '' : ' plus about ' + amount(gasCost, 3) + ' of gas') + '. Mint opens your wallet three times: mint, release, open the account. The last two cost gas too.', 'ok');
    $('mt-go').disabled = false; $('mt-go').classList.add('primary'); $('mt-check').classList.remove('primary');
  } catch (e) { out(reason(e), 'bad'); }
  busy = false; $('mt-check').disabled = false; preview();
}

/* ---------- 6. the sends ---------- */

async function signer() {
  const p = provider();
  if (!p) throw new Error('No browser wallet found. Install one, then reload this page.');
  const a = getAddress(await window.APChains.connect(chosen.chainId, p));
  if (a !== account) { await setAccount(a); throw new Error('The wallet is now on ' + short(a) + ', not the address compile used. Press compile again.'); }
  return {
    wallet: createWalletClient({ account, transport: custom(p) }),
    chain: { id: chosen.chainId, name: chosen.name, nativeCurrency: chosen.nativeCurrency, rpcUrls: { default: { http: [dep.rpc] } } },
  };
}
const tx = (h) => dep.explorer + '/tx/' + h;
async function landed(hash, refused) {
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 180000 });
  if (r.status !== 'success') throw new Error(refused + ' See ' + tx(hash));
  return r;
}

async function release(w, agencyId, tokenId) {
  await pub.simulateContract({ address: dep.Agency, abi: ABI, functionName: 'releaseAgent', args: [agencyId, tokenId], account });
  const h = await w.wallet.writeContract({ chain: w.chain, address: dep.Agency, abi: ABI, functionName: 'releaseAgent', args: [agencyId, tokenId] });
  await landed(h, 'The release was refused on chain. The token is still inside your agency #' + agencyId + '.');
  return h;
}

async function openAccount(w, tokenId) {
  const args = [dep.iNFTAccount, zeroHash, BigInt(chosen.chainId), dep.iNFT_7857, tokenId];
  const tba = await read(dep.ERC6551Registry, 'account', args);
  const code = await pub.getCode({ address: tba });
  if (code && code !== '0x') return { tba, hash: null };
  await pub.simulateContract({ address: dep.ERC6551Registry, abi: ABI, functionName: 'createAccount', args, account });
  const hash = await w.wallet.writeContract({ chain: w.chain, address: dep.ERC6551Registry, abi: ABI, functionName: 'createAccount', args });
  await landed(hash, 'The account was not opened. The token is yours; open its account on the recently minted page.');
  return { tba, hash };
}

async function mint() {
  if (!quoted || busy) return;
  busy = true; $('mt-go').disabled = true; $('mt-check').disabled = true; $('mt-steps').textContent = '';
  $('mt-progress').hidden = false; $('mt-progress').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const q = quoted; let stage = 0, tokenId, agencyId; sent = null;
  try {
    const w = await signer();
    say('Confirm the mint in your wallet…');
    const h1 = await w.wallet.writeContract({ chain: w.chain, address: dep.Agency, abi: ABI, functionName: 'createAgency', args: [q.s.params, q.s.agents], value: q.value });
    quoted = null;
    say('Sent. Waiting for ' + dep.network + ' to record it…');
    const r1 = await landed(h1, 'The mint was refused on chain.');
    const minted = (a) => r1.logs.filter((l) => same(l.address, a) && l.topics[0] === TRANSFER && BigInt(l.topics[1]) === 0n).map((l) => BigInt(l.topics[3]));
    agencyId = minted(dep.Agency)[0]; tokenId = minted(dep.iNFT_7857)[0];
    if (agencyId === undefined || tokenId === undefined) throw new Error('Minted, but the token number could not be read from the receipt. See the transaction: ' + tx(h1));
    sent = { tokenId, mint: h1 };
    stage = 1; step('Minted iNFT #' + tokenId + ' inside agency #' + agencyId + '.', tx(h1));

    say('Confirm the release in your wallet: it moves the token to you…');
    const h2 = await release(w, agencyId, tokenId);
    sent.release = h2;
    stage = 2; step('iNFT #' + tokenId + ' is now held by ' + short(account) + '.', tx(h2));

    say('Confirm once more: this opens the token\'s own account…');
    const o = await openAccount(w, tokenId);
    sent.account = o.hash;
    stage = 3; step('Its account is ' + o.tba + '.', o.hash ? tx(o.hash) : null);
    say('Done. iNFT #' + tokenId + ' on ' + chosen.name + ' is yours.' + (chosen.chainId === HOME ? ' One part is left, below: list it so it can be found.' : ''), 'ok');
  } catch (e) {
    const left = stage === 1 ? ' iNFT #' + tokenId + ' is minted and still inside your agency #' + agencyId + ': release it under "Finish an earlier mint" below.'
      : stage === 2 ? ' iNFT #' + tokenId + ' is yours; its account is not open yet. Open it on the recently minted page.' : '';
    say(reason(e) + left, 'bad');
    if (stage === 0 && quoted) $('mt-go').disabled = false; else stale();
  }
  busy = false; $('mt-check').disabled = false; preview();
  if (stage > 0) { showToken(tokenId, true).catch(() => {}); resume().catch(() => {}); recent().catch(() => {}); wallet().catch(() => {}); }
}

/* ---------- the result, read back from the chain ---------- */

async function showToken(tokenId, fresh) {
  const box = $('mt-result'), t = $('mt-result-facts'); box.hidden = false; t.textContent = '';
  $('mt-result-h').textContent = (fresh ? 'Your iNFT #' : 'iNFT #') + tokenId;
  $('mt-next').textContent = '';
  kv(t, 'Token', 'Reading ' + dep.network + '…');
  let owner, bond, tba, code;
  try {
    const args = [dep.iNFTAccount, zeroHash, BigInt(chosen.chainId), dep.iNFT_7857, tokenId];
    [owner, bond, tba] = await Promise.all([read(dep.iNFT_7857, 'ownerOf', [tokenId]), read(dep.iNFT_7857, 'bondOf', [tokenId]), read(dep.ERC6551Registry, 'account', args)]);
    code = await pub.getCode({ address: tba });
  } catch (e) {
    t.textContent = ''; kv(t, 'Token', 'iNFT #' + tokenId + ' could not be read on ' + dep.network + '. It may not exist: ' + reason(e)); return;
  }
  const open = !!code && code !== '0x';
  t.textContent = '';
  kv(t, 'Token', ['iNFT #' + tokenId + ' on ' + dep.network + ', contract ', contract(dep.iNFT_7857)]);
  kv(t, 'Held by', [addr(owner), same(owner, account) ? ' (your wallet)' : same(owner, dep.Agency) ? ' (the Agency contract: not released yet)' : '']);
  kv(t, 'Bond', bond === 2 ? 'soulbound and locked: it can never move' : bond === 1 ? 'soulbound: it locks when it reaches its holder' : 'transferable');
  kv(t, 'Its own account', open ? [link(dep.explorer + '/address/' + tba, tba, true), ' (open)'] : [addr(tba), ' (address reserved; the account is not opened yet)']);
  if (sent && sent.tokenId === tokenId) {
    const row = [];
    for (const [k, label] of [['mint', 'mint'], ['release', 'release'], ['account', 'account']]) if (sent[k]) { if (row.length) row.push(' · '); row.push(link(tx(sent[k]), label, true)); }
    kv(t, 'Transactions', row);
  }
  const n = $('mt-next'), id = String(tokenId);
  if (chosen.chainId !== HOME) {   // a try on another chain: the token page, the evolution and the listing read Base, where this number is another token
    const nameOf = /^([a-z0-9-]{1,61})_([a-z0-9-]+)\.ar\.io$/.exec((new URLSearchParams(location.search).get('from') || '').toLowerCase());
    const a = link('names.html?' + new URLSearchParams({ ...(nameOf ? { label: nameOf[1], name: nameOf[2] } : {}), chain: String(chosen.chainId), inft: id }), 'Bind it to ' + (nameOf ? nameOf[0] : 'an ar.io name')); a.className = 'cta'; n.append(a);
    if ($('mt-list')) $('mt-list').hidden = true; if (fresh) box.scrollIntoView({ block: 'nearest' }); return;
  }
  const go = (href, text, alt) => { const a = link(href, text); a.className = 'cta' + (alt ? ' alt' : ''); n.append(a, ' '); };
  go('inft.html?id=' + id, 'Its token page');
  go('dnft.html?id=' + id, 'Its evolution', true);
  const ls = $('mt-list');   // the listing is the mint's last part; main-8004.js does the work and checks the holder itself
  if (ls) { ls.hidden = same(owner, dep.Agency); const i = $('mx-inft'), nm = $('mx-name'), lb = ($('mt-label').value || '').trim().toLowerCase().replace(/\.mindx\.eth$/, '');
    if (!nm.value && /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(lb)) nm.value = lb;
    if (i.value !== id) { i.value = id; $('mx-agent').value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } }
    if (fresh) box.scrollIntoView({ block: 'nearest' });
}

/* ---------- finish an earlier mint: tokens still inside the wallet's agencies ---------- */

async function resume() {
  const box = $('mt-resume-box'), ul = $('mt-resume');
  if (!account) { box.hidden = true; return; }
  const who = account, count = await read(dep.Agency, 'agencyCount');
  const ids = []; for (let i = count; i >= 1n && ids.length < SCAN; i--) ids.push(i);
  const owners = await Promise.all(ids.map((i) => read(dep.Agency, 'ownerOf', [i]).catch(() => null)));
  const mine = ids.filter((_, k) => same(owners[k], who));
  const held = await Promise.all(mine.map((i) => read(dep.Agency, 'agentsOf', [i]).catch(() => [])));
  if (who !== account) return;
  ul.textContent = '';
  mine.forEach((agencyId, k) => held[k].forEach((tokenId) => {
    const li = el('li'); li.append(el('span', 'iNFT #' + tokenId + ' is inside your agency #' + agencyId + '.'));
    const b = el('button', 'Release to my wallet'); b.type = 'button';
    const note = el('span', '', 'muted small');
    b.onclick = async () => {
      b.disabled = true; note.textContent = 'Compile, then confirm in your wallet…';
      try { const w = await signer(); const h = await release(w, agencyId, tokenId); note.textContent = ''; note.append('Released. ', link(tx(h), 'view the transaction', true)); showToken(tokenId, true).catch(() => {}); recent().catch(() => {}); }
      catch (e) { note.textContent = reason(e); b.disabled = false; }
    };
    li.append(b, note); ul.append(li);
  }));
  box.hidden = !ul.children.length;
}

/* ---------- recently minted, read live ---------- */

async function recent() {
  if (!LIST) return;
  const body = $('mt-recent');
  tag('mt-recent-state', 'reading…');
  try {
    const total = await read(dep.iNFT_7857, 'totalMinted');
    const ids = []; for (let i = total; i >= 1n && ids.length < RECENT; i--) ids.push(i);
    const rows = await Promise.all(ids.map(async (id) => {
      const args = [dep.iNFTAccount, zeroHash, BigInt(chosen.chainId), dep.iNFT_7857, id];
      const [owner, payload, tba] = await Promise.all([
        read(dep.iNFT_7857, 'ownerOf', [id]).catch(() => null), read(dep.iNFT_7857, 'getPayload', [id]).catch(() => null), read(dep.ERC6551Registry, 'account', args).catch(() => null)]);
      const code = tba ? await pub.getCode({ address: tba }).catch(() => null) : null;
      return { id, owner, payload, tba, open: !!code && code !== '0x' };
    }));
    body.textContent = '';
    for (const r of rows) {
      const tr = el('tr'), cell = (label, ...kids) => { const td = el('td'); td.dataset.l = label; td.append(...kids); tr.append(td); return td; };
      cell('Token', link('inft.html?id=' + r.id, 'iNFT #' + r.id));
      if (!r.owner) cell('Held by', 'burned or not readable');
      else cell('Held by', addr(r.owner), same(r.owner, account) ? ' (your wallet)' : same(r.owner, dep.Agency) ? ' (inside an agency, not released)' : '');
      cell('Minted', r.payload ? new Date(Number(r.payload.mintedAt) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'not read');
      const acct = cell('Its account', r.tba ? addr(r.tba) : 'not read', r.tba ? (r.open ? ' (open)' : ' (not opened)') : '');
      if (r.tba && !r.open && r.owner) {
        const b = el('button', 'Open it', 'mini'); b.type = 'button'; b.title = 'Anyone may open a token\'s account. It costs gas.';
        b.onclick = async () => {
          b.disabled = true;
          try { if (!account) await connect(); if (!account) throw new Error('Connect a wallet first.'); const w = await signer(); await openAccount(w, r.id); recent().catch(() => {}); }
          catch (e) { b.disabled = false; acct.append(el('div', reason(e), 'bad small')); }
        };
        acct.append(' ', b);
      }
      const last = el('td'); last.append(link('inft.html?id=' + r.id, 'token page'), ' · ', link('dnft.html?id=' + r.id, 'evolution')); tr.append(last);
      body.append(tr);
    }
    if (!rows.length) { const tr = el('tr'), td = el('td', 'No iNFT has been minted on this contract yet.', 'muted'); td.colSpan = 5; tr.append(td); body.append(tr); }
    $('mt-recent-note').textContent = total + ' minted in all on ' + dep.network + '. The next mint will be iNFT #' + (total + 1n) + '. The list shows the newest ' + RECENT + ' at most.';
    tag('mt-recent-state', 'read just now', 'ok');
  } catch (e) {
    body.textContent = ''; const tr = el('tr'), td = el('td', 'The list could not be read from ' + dep.network + ' just now: ' + reason(e), 'muted'); td.colSpan = 5; tr.append(td); body.append(tr);
    tag('mt-recent-state', 'not read', 'warn');
  }
}

/* ---------- wiring ---------- */

let timer;
$('mt-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
$('mt-other').addEventListener('toggle', draw);
$('mt-connect').addEventListener('click', connect);
$('mt-check').addEventListener('click', check);
$('mt-go').addEventListener('click', mint);
{ const p0 = provider(); if (p0 && p0.on) p0.on('chainChanged', () => { net().catch(() => {}); }); }
$('mt-back').addEventListener('click', async () => { const c = await window.APChains.get(HOME); if (c) choose(c); });
/** under the agent's text: how much is there, between the least and the most the field takes */
function sized() {
  const n = $('mt-content').value.length, f = (x) => x.toLocaleString('en-US'), o = $('mt-content-n');
  o.textContent = !n ? 'From 20 characters to 100,000.' : n < 20 ? f(n) + ' of at least 20 characters: ' + (20 - n) + ' more.' : f(n) + ' of 100,000 characters' + (n >= 100000 ? ': the most this field takes.' : n > 90000 ? ': ' + f(100000 - n) + ' left.' : '.');
}
for (const id of ['mt-label', 'mt-desc', 'mt-uri', 'mt-image', 'mt-content', 'mt-soul', 'mt-free', 'mt-dim']) {
  const on = () => { stale(); say('', '', 'mt-sim'); preview(); if (id === 'mt-content') { askRoot(); sized(); } };
  $(id).addEventListener('input', on);
  $(id).addEventListener('change', on);
  $(id).addEventListener('blur', () => { touched.add(id.slice(3)); if (dep) preview(); });
}

const named = (new URLSearchParams(location.search).get('name') || '').trim();
if (named) { $('mt-label').value = named.slice(0, 48); touched.add('label'); openBuilder(true); }
// handed over with the name (the ar.io names page and the landing pages it makes do): the name's agent.json as the
// record address, that file's text as what the token commits to, a description, and the name it is for
{ const q = new URLSearchParams(location.search), uri = (q.get('uri') || '').trim(), desc = (q.get('desc') || '').trim(), content = q.get('content') || '', image = (q.get('image') || '').trim(), from = (q.get('from') || '').trim().toLowerCase();
  if (/^https:\/\/[^\s<>"']+$/.test(uri)) { $('mt-uri').value = uri.slice(0, 300); touched.add('uri'); }
  if (desc) { $('mt-desc').value = desc.slice(0, 400); touched.add('desc'); }
  if (/^https:\/\/[^\s<>"']+$/.test(image)) { $('mt-image').value = image.slice(0, 300); touched.add('image'); }
  if (content.trim()) { $('mt-content').value = content.slice(0, 100000); touched.add('content'); sized(); }
  if (/^[a-z0-9_-]{1,63}(\.[a-z0-9-]{1,63}){1,3}$/.test(from)) {
    const p = el('p', 'For the name ', 'tool-msg'), a = el('a', from); a.href = 'https://' + from + '/'; a.rel = 'noopener'; a.target = '_blank';
    p.appendChild(a); p.appendChild(document.createTextNode('. Its name, record and description are filled in: check them, then press compile.'));
    const h = document.querySelector('.tool-head'); if (h) h.after(p);
  } }

document.addEventListener('aplogin', (e) => { const d = e.detail; setAccount(d ? (d.evm || d.address) : null); });

window.APChains.load().then(async (d) => {
  $('mt-source').textContent = d.source === 'live' ? d.chains.length + ' chains, read live' : 'built-in list (the chain registry could not be reached)';
  const asked = Number(new URLSearchParams(location.search).get('chain')) || 0, there = asked && await window.APChains.inft(asked) ? await window.APChains.get(asked) : null;   // ?chain=84532: opened to try a mint on Base testnet
  const first = there || (await window.APChains.get(HOME)) || (await window.APChains.ranked('')).find((c) => c.inft);
  if (first) await choose(first); else draw();
  if ($('mt-content').value) askRoot();   // text handed over in the address: ask the chain whether its root is used
  // a wallet that is already connected is read without a prompt
  const st = window.APLogin && window.APLogin.state && window.APLogin.state();
  if (st) setAccount(st.evm || st.address);
  else if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0]) setAccount(a[0]); }).catch(() => {});
});
