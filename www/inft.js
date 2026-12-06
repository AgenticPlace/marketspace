/* inft.js: one iNFT, read live from Hedera testnet (chain 296). inft.html?id=<tokenId> or ?owner=<0x address>.
 *
 * Reads: iNFT_7857, ERC6551Registry, the token's account, iNFTEvolution, dNFTEvolution, iNFTAttributes, THOT_v1,
 * the ERC-8004 IdentityRegistry (Hashio JSON-RPC, batched) and the mirror node (account balance and tokens).
 * Writes, for the holder only, each simulated from the connected address before the wallet opens:
 *   transferFrom(owner, to, id)   setTokenURI(id, uri)   bind(id)
 * ABIs are written from contracts/inft4/src. Library: viem 2.58.8 pinned on esm.sh, as the other pages. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, getAddress, isAddress, hexToString, decodeAbiParameters, formatUnits, zeroAddress, zeroHash } from 'https://esm.sh/viem@2.58.8';

const CHAIN_ID = 296;
const C = {
  rpc: 'https://testnet.hashio.io/api',
  mirror: 'https://testnet.mirrornode.hedera.com/api/v1',
  explorer: 'https://hashscan.io/testnet',
  iNFT_7857: '0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953',
  Agency: '0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD',
  ERC6551Registry: '0xB326b72FCC6C241A80DB92B67DBe361E4858b788',
  iNFTAccount: '0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678',
  iNFTEvolution: '0xe740A0f4869032096d2A7F11a6F5C7495b74bA27',
  dNFTEvolution: '0xE261103BF53a5e7A8c35546D4Ae797a515ba93b9',
  iNFTAttributes: '0xA8407fD779f9C288EE4c6c9A67ef936983Dd4585',
  THOT_v1: '0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6',
  identity: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
};
const SCAN_MAX = 200; // owner lookup asks ownerOf for each id; above this many tokens the page says it cannot

const ABI = parseAbi([
  'struct IntelligencePayload { bytes32 contentRoot; string storageURI; bytes32 metadataRoot; uint256 dimensions; uint8 parallelUnits; uint40 mintedAt; bytes32 sealedKeyHash; bool verified; }',
  'struct RoyaltyTerms { address receiver; uint96 fixedWei; uint16 bps; }',
  'struct Attribute { uint8 kind; address source; uint256 id; uint40 setAt; address setBy; bytes value; }',
  // iNFT_7857
  'function exists(uint256) view returns (bool)',
  'function totalMinted() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function balanceOf(address) view returns (uint256)',
  'function tokenURI(uint256) view returns (string)',
  'function getPayload(uint256) view returns (IntelligencePayload)',
  'function openMint(uint256) view returns (bool)',
  'function locked(uint256) view returns (bool)',
  'function bondOf(uint256) view returns (uint8)',
  'function getAgentId(uint256) view returns (string)',
  'function thotRootOf(uint256) view returns (bytes32)',
  'function commitmentRegistry() view returns (address)',
  'function royaltyTermsOf(uint256) view returns (RoyaltyTerms)',
  'function royaltyInfo(uint256, uint256) view returns (address, uint256)',
  'function clonedFrom(uint256) view returns (uint256)',
  'function cloneCount(uint256) view returns (uint256)',
  'function getApproved(uint256) view returns (address)',
  'function isApprovedForAll(address, address) view returns (bool)',
  'function paused() view returns (bool)',
  'function transferFrom(address from, address to, uint256 tokenId)',
  'function setTokenURI(uint256 tokenId, string tokenURI_)',
  'function bind(uint256 tokenId)',
  'error NotAuthorized(address caller)',
  'error TransferRequiresSealedKey()',
  'error Soulbound(uint256 tokenId)',
  'error AlreadyBound(uint256 tokenId)',
  'error RoyaltyUnpaid(uint256 tokenId)',
  'error TokenDoesNotExist(uint256 tokenId)',
  'error EmptyString()',
  'error StringTooLong(uint256 len)',
  'error ZeroAddress()',
  'error EnforcedPause()',
  'error ERC721InsufficientApproval(address operator, uint256 tokenId)',
  'error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner)',
  'error ERC721InvalidReceiver(address receiver)',
  'error ERC721NonexistentToken(uint256 tokenId)',
  // ERC6551Registry and the account
  'function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) view returns (address)',
  'function owner() view returns (address)',
  'function state() view returns (uint256)',
  'function ownedContracts() view returns (address[])',
  // iNFTEvolution, dNFTEvolution
  'function versionCount(uint256) view returns (uint256)',
  'function current(uint256) view returns (uint256 version, bytes32 contentRoot, string storageURI, bytes32 sealedKeyHash, bool keyCurrent)',
  // iNFTAttributes
  'function keysOf(uint256) view returns (string[])',
  'function get(uint256 tokenId, string key) view returns (bool counts, Attribute attribute, bytes current)',
  // Agency
  'function agencyOfAgent(uint256) view returns (uint256)',
  // ERC-8004 IdentityRegistry
  'function getAgentWallet(uint256) view returns (address)',
]);
const KINDS = ['none', 'value', 'THOT', 'ERC-721 token', 'ERC-1155 token', 'owned contract', 'version'];

const pub = createPublicClient({ transport: http(C.rpc, { timeout: 25000, retryCount: 2, batch: { batchSize: 24, wait: 30 } }) });
const read = (address, functionName, args = []) => pub.readContract({ address, abi: ABI, functionName, args });
const soft = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const reason = (e) => (e && (e.shortMessage || e.message) || String(e)).split('\n')[0];
const when = (s) => new Date(Number(s) * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
function link(href, text) { const a = el('a', text); a.href = href; if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
function addr(a, kind) { const f = document.createDocumentFragment(); f.append(el('code', a, 'addr'), ' ', link(C.explorer + '/' + (kind || 'address') + '/' + a, 'HashScan')); return f; }
function uri(u) { return /^(https?:|ipfs:)/.test(u) ? link(u.replace(/^ipfs:\/\//, 'https://ipfs.io/ipfs/'), u) : el('code', u.length > 120 ? u.slice(0, 120) + '…' : u); }
function sub(text) { return el('span', text, 'in-sub'); }
function row(tbody, label, ...parts) {
  const tr = el('tr'), td = el('td'); tr.append(el('td', label), td);
  for (const p of parts) if (p !== null && p !== undefined) td.append(p);
  $(tbody).appendChild(tr); return td;
}
function tag(id, text, cls) { const t = $(id); t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); }
function say(text, bad) { const m = $('in-msg'); m.textContent = text || ''; m.className = 'jd-msg' + (bad ? ' bad' : ''); }

/* ---------- state ---------- */
let token = null;   // { id, owner, open, bond, locked, approved }
let account = null; // connected EVM address, checksummed

/* ---------- owner lookup ---------- */
async function showOwner(who) {
  $('in-body').hidden = true; $('in-title').textContent = '';
  say('Reading the tokens of ' + short(who) + '…');
  const [bal, total] = await Promise.all([read(C.iNFT_7857, 'balanceOf', [who]), read(C.iNFT_7857, 'totalMinted')]);
  const box = $('in-owned'), ul = $('in-owned-list'); box.hidden = false; ul.textContent = '';
  $('in-owned-h').textContent = 'iNFTs held by ' + who;
  if (bal === 0n) { say('This address holds no iNFT on Hedera testnet.'); $('in-owned-note').textContent = 'balanceOf returned 0. ' + total + ' tokens have been minted in all.'; return; }
  if (total > BigInt(SCAN_MAX)) {
    say('This address holds ' + bal + ' iNFT' + (bal === 1n ? '' : 's') + ', but this page cannot list them.');
    $('in-owned-note').textContent = 'The contract has no enumeration (no tokenOfOwnerByIndex), and ' + total + ' tokens is too many to ask one by one from a browser. Look up a token id instead.';
    return;
  }
  const ids = Array.from({ length: Number(total) }, (_, i) => BigInt(i + 1));
  const owners = await Promise.all(ids.map((i) => soft(read(C.iNFT_7857, 'ownerOf', [i]))));
  const mine = ids.filter((_, i) => owners[i].ok && same(owners[i].v, who));
  for (const i of mine) { const li = el('li'); li.append(link('inft.html?id=' + i, 'iNFT #' + i)); ul.appendChild(li); }
  say('This address holds ' + bal + ' iNFT' + (bal === 1n ? '' : 's') + '.');
  $('in-owned-note').textContent = 'The contract has no enumeration (no tokenOfOwnerByIndex). It has minted ' + total + ' token' + (total === 1n ? '' : 's') + ', so this page asked ownerOf for each one.' + (owners.some((o) => !o.ok) ? ' Burned tokens have no owner and are skipped.' : '');
}

/* ---------- one token ---------- */
async function showToken(id) {
  $('in-owned').hidden = true; $('in-title').textContent = '#' + id; document.title = 'iNFT #' + id + ': one agent token, read live from Hedera testnet';
  say('Reading iNFT #' + id + ' from Hedera testnet…');
  const [ex, total] = await Promise.all([read(C.iNFT_7857, 'exists', [id]), read(C.iNFT_7857, 'totalMinted')]);
  if (!ex) {
    $('in-body').hidden = true;
    say(total === 0n ? 'No iNFT has been minted yet.' : 'There is no iNFT #' + id + '. ' + total + ' ha' + (total === 1n ? 's' : 've') + ' been minted, ids 1 to ' + total + ' (a burned id no longer exists).', true);
    return;
  }
  for (const t of ['in-owner', 'in-data', 'in-acct', 'in-thot', 'in-8004', 'in-attr', 'in-links']) $(t).textContent = '';
  $('in-body').hidden = false; $('in-sovereign').hidden = true;
  const I = C.iNFT_7857;
  const [owner, turi, payload, open, locked, bond, agentId, thotRoot, registry, terms, royalty, clonedFrom, cloneCount, approved, paused, acct, versions, cur, keys, dOwner, agency] = await Promise.all([
    read(I, 'ownerOf', [id]), soft(read(I, 'tokenURI', [id])), soft(read(I, 'getPayload', [id])), read(I, 'openMint', [id]), read(I, 'locked', [id]), read(I, 'bondOf', [id]),
    soft(read(I, 'getAgentId', [id])), soft(read(I, 'thotRootOf', [id])), soft(read(I, 'commitmentRegistry')), soft(read(I, 'royaltyTermsOf', [id])), soft(read(I, 'royaltyInfo', [id, 10000n])),
    soft(read(I, 'clonedFrom', [id])), soft(read(I, 'cloneCount', [id])), soft(read(I, 'getApproved', [id])), soft(read(I, 'paused')),
    read(C.ERC6551Registry, 'account', [C.iNFTAccount, zeroHash, BigInt(CHAIN_ID), I, id]),
    soft(read(C.iNFTEvolution, 'versionCount', [id])), soft(read(C.iNFTEvolution, 'current', [id])), soft(read(C.iNFTAttributes, 'keysOf', [id])),
    soft(read(C.dNFTEvolution, 'ownerOf', [id])), soft(read(C.Agency, 'agencyOfAgent', [id])),
  ]);
  token = { id, owner: getAddress(owner), open, bond: Number(bond), locked, approved: approved.ok ? approved.v : zeroAddress, operator: false };

  /* owner and status */
  const soul = token.bond === 2;
  row('in-owner', 'Owner', addr(token.owner));
  row('in-owner', 'Transferable', soul ? 'No. Soulbound: bound to its holder for good (bondOf = 2).'
    : locked ? 'Not now. An enforced royalty is unpaid, so the token is locked until it is paid.'
    : token.bond === 1 ? 'One more move. It is bound on delivery (bondOf = 1): it locks at its next transfer.'
    : open ? 'Yes. A plain transfer signed by the owner moves it (bondOf = 0).'
    : 'Only with the oracle. It is sealed: a move needs the sealed key handed over and the oracle\'s signature.');
  row('in-owner', 'Kind', open ? 'Open. It seals no key, so no oracle is needed to move or evolve it.' : 'Sealed. It carries a sealed key hash, and the oracle signs every transfer, clone and evolution.');
  if (terms.ok && !same(terms.v.receiver, zeroAddress)) row('in-owner', 'Enforced royalty', 'To ', addr(terms.v.receiver), sub('fixed ' + terms.v.fixedWei + ' (smallest unit) plus ' + Number(terms.v.bps) / 100 + '% of the declared price, paid before each move'));
  else if (royalty.ok) row('in-owner', 'Royalty', 'None enforced. The ERC-2981 hint for marketplaces is ' + Number(royalty.v[1]) / 100 + '% to ', addr(royalty.v[0]));
  if (clonedFrom.ok && clonedFrom.v > 0n) row('in-owner', 'Cloned from', link('inft.html?id=' + clonedFrom.v, 'iNFT #' + clonedFrom.v));
  if (cloneCount.ok && cloneCount.v > 0n) row('in-owner', 'Clones made', String(cloneCount.v));
  if (paused.ok && paused.v) row('in-owner', 'Contract', 'Paused. Transfers and changes are stopped by the contract\'s pauser.');
  tag('in-state', soul ? 'soulbound' : locked ? 'locked' : open ? 'transferable' : 'sealed', soul || locked ? 'lock' : open ? 'ok' : 'warn');
  if (same(token.owner, C.Agency)) {
    const n = $('in-sovereign'); n.hidden = false; n.textContent = '';
    n.append('This token is still held by the Agency contract' + (agency.ok && agency.v > 0n ? ', inside agency #' + agency.v : '') + '. Whoever owns that agency can release it to their own wallet with releaseAgent. See ', link('mint.html', 'the mint page'), '.');
  }

  /* intelligent data */
  if (payload.ok) {
    const p = payload.v;
    row('in-data', 'Content root', el('code', p.contentRoot), sub('the hash that names what this agent is; never reused by another token'));
    row('in-data', 'Stored at', uri(p.storageURI));
    row('in-data', 'Metadata root', el('code', p.metadataRoot));
    row('in-data', 'Dimensions', String(p.dimensions) + ', ' + p.parallelUnits + ' parallel unit' + (p.parallelUnits === 1 ? '' : 's'));
    row('in-data', 'Minted', when(p.mintedAt));
    row('in-data', 'Sealed key hash', p.sealedKeyHash === zeroHash ? 'None (open token)' : el('code', p.sealedKeyHash));
    row('in-data', 'Verified flag', p.verified ? 'true' : 'false', sub('a flag the contract set at mint; this page did not check the content behind the link'));
  } else row('in-data', 'Payload', 'Could not be read: ' + reason(payload.e));
  const meta = turi.ok ? row('in-data', 'Metadata link', turi.v.startsWith('data:') ? 'Stored on chain (a data: link), decoded below.' : uri(turi.v)) : row('in-data', 'Metadata link', 'Could not be read.');
  if (turi.ok) showMetadata(turi.v, meta);
  if (versions.ok && cur.ok) row('in-data', 'Version now', versions.v === 0n ? '0, still its genesis' : String(cur.v[0]) + (cur.v[0] === versions.v ? '' : ' of ' + versions.v), sub(versions.v === 0n ? 'no evolution has been recorded' : 'current content root ' + cur.v[1]), ' ', link('dnft.html?id=' + id, 'See its evolution'));

  /* links */
  const links = [
    ['dnft.html?id=' + id, 'Its evolution token and version history (dNFT #' + id + ')'],
    [C.explorer + '/contract/' + I, 'The iNFT contract on HashScan'],
    [C.explorer + '/contract/' + acct, 'This token\'s account on HashScan'],
    ['registry.html', 'The agent registry'], ['mint.html', 'Mint an iNFT'], ['contracts.html', 'Every live contract'],
  ];
  for (const [h, t] of links) { const li = el('li'); li.append(link(h, t)); $('in-links').appendChild(li); }

  say('iNFT #' + id + ' read from Hedera testnet at ' + new Date().toISOString().slice(11, 19) + ' UTC.');
  drawActions();
  // the slower parts fill in on their own
  showAccount(id, acct, dOwner).catch((e) => { tag('in-acct-state', 'not read', 'warn'); row('in-acct', 'Account', 'Could not be read: ' + reason(e)); });
  showThot(id, acct, thotRoot, registry).catch((e) => row('in-thot', 'THOT', 'Could not be read: ' + reason(e)));
  showIdentity(id, agentId).catch((e) => { tag('in-8004-state', 'not read', 'warn'); row('in-8004', 'Identity', 'Could not be read: ' + reason(e)); });
  showAttributes(id, keys).catch((e) => { $('in-attr-note').textContent = 'Attributes could not be read: ' + reason(e); });
  if (account) checkOperator();
}

function decodeDataUri(u) {
  const m = /^data:application\/json(;charset=[^;,]+)?(;base64)?,(.*)$/s.exec(u);
  if (!m) return null;
  const text = m[2] ? new TextDecoder().decode(Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0))) : decodeURIComponent(m[3]);
  return JSON.parse(text);
}
async function showMetadata(u, td) {
  let j = null, note = '';
  try {
    if (u.startsWith('data:')) j = decodeDataUri(u);
    else if (/^https:/.test(u)) {
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) note = 'The link answered ' + r.status + '.'; else j = await r.json();
    }
  } catch (e) { note = 'The file behind the link could not be read from this page (' + (e.name === 'SyntaxError' ? 'it is not JSON' : 'the host did not answer or does not allow it') + ').'; }
  if (j && typeof j === 'object') {
    const bits = []; if (j.name) bits.push('name: ' + j.name); if (j.description) bits.push(String(j.description).slice(0, 220));
    td.append(sub(bits.length ? 'It says: ' + bits.join('. ') : 'It is JSON with the fields ' + Object.keys(j).slice(0, 8).join(', ') + '.'));
  } else if (note) td.append(sub(note));
}

async function showAccount(id, acct, dOwner) {
  tag('in-acct-state', 'reading…');
  const [code, m] = await Promise.all([pub.getCode({ address: acct }).catch(() => undefined), fetch(C.mirror + '/accounts/' + acct + '?transactions=false').then((r) => r.ok ? r.json() : null, () => null)]);
  const deployed = !!code && code !== '0x';
  row('in-acct', 'Address', addr(acct, deployed ? 'contract' : 'address'));
  row('in-acct', 'Deployed', deployed ? 'Yes' : 'Not yet. Anyone may deploy it with ERC6551Registry.createAccount; the address will be this one.');
  tag('in-acct-state', deployed ? 'deployed' : 'not deployed', deployed ? 'ok' : 'warn');
  if (deployed) {
    const [o, s, owned] = await Promise.all([soft(read(acct, 'owner')), soft(read(acct, 'state')), soft(read(acct, 'ownedContracts'))]);
    if (o.ok) row('in-acct', 'Controlled by', addr(o.v), sub(token && same(o.v, token.owner) ? 'the holder of this iNFT, as the account itself reports' : 'as the account itself reports'));
    if (s.ok) row('in-acct', 'State counter', String(s.v), sub('goes up each time the account acts'));
    if (owned.ok) {
      const td = row('in-acct', 'Contracts it owns', owned.v.length ? null : 'None');
      owned.v.forEach((a, i) => { if (i) td.append(el('br')); td.append(addr(a, 'contract')); });
    }
  }
  if (m && m.balance) {
    row('in-acct', 'Hedera account', link(C.explorer + '/account/' + m.account, m.account));
    row('in-acct', 'HBAR balance', formatUnits(BigInt(m.balance.balance), 8) + ' HBAR', sub('mirror node, as of ' + when(String(m.balance.timestamp).split('.')[0])));
    const toks = (m.balance.tokens || []).slice(0, 12);
    const td = row('in-acct', 'Hedera tokens', toks.length ? null : 'None');
    const info = await Promise.all(toks.map((t) => fetch(C.mirror + '/tokens/' + t.token_id).then((r) => r.ok ? r.json() : null, () => null)));
    toks.forEach((t, i) => {
      const k = info[i]; if (i) td.append(el('br'));
      td.append((k ? formatUnits(BigInt(t.balance), Number(k.decimals || 0)) + ' ' + (k.symbol || '') + ' ' : t.balance + ' units of '), link(C.explorer + '/token/' + t.token_id, t.token_id));
    });
  } else row('in-acct', 'HBAR balance', 'The mirror node has no Hedera account for this address yet, so it holds no HBAR and no Hedera tokens.');
  row('in-acct', 'Evolution token', dOwner.ok ? (same(dOwner.v, acct) ? 'Holds dNFT #' + id + ', which cannot be moved. ' : 'dNFT #' + id + ' exists, held by ' + dOwner.v + '. ') : 'No dNFT has been minted for this iNFT yet. ', link('dnft.html?id=' + id, 'Open it'));
}

async function showThot(id, acct, thotRoot, registry) {
  const [a, o] = await Promise.all([soft(read(C.THOT_v1, 'balanceOf', [acct])), soft(read(C.THOT_v1, 'balanceOf', [token.owner]))]);
  row('in-thot', 'THOT root attached', !thotRoot.ok ? 'Could not be read.' : thotRoot.v === zeroHash ? 'None' : el('code', thotRoot.v));
  row('in-thot', 'THOTs held by its account', a.ok ? String(a.v) : 'Could not be read.');
  row('in-thot', 'THOTs held by its owner', o.ok ? String(o.v) : 'Could not be read.');
  row('in-thot', 'THOT contract', addr(C.THOT_v1, 'contract'));
  const unset = registry.ok && same(registry.v, zeroAddress);
  $('in-thot-note').textContent = 'A THOT is one reasoning step anchored on chain. Only an address with the pillar role can commit one, so a visitor cannot. '
    + (unset ? 'The iNFT contract has no commitment registry set, so no THOT root can be attached to a token on this deployment. ' : '')
    + 'THOT_v1 has no enumeration, so this page shows counts and cannot list the tokens.';
}

async function showIdentity(id, agentId) {
  if (!agentId.ok) { tag('in-8004-state', 'not read', 'warn'); row('in-8004', 'Agent id', 'Could not be read.'); return; }
  if (!agentId.v) {
    tag('in-8004-state', 'not linked', 'warn'); row('in-8004', 'Agent id', 'None. The holder has not bound an agent id to this token (bindAgentId, once only).');
    $('in-8004-note').textContent = 'Without an agent id this page cannot tell whether the owner is the agent itself.'; noteSovereign(null); return;
  }
  row('in-8004', 'Agent id bound to the token', el('code', agentId.v));
  if (!/^\d{1,30}$/.test(agentId.v)) { tag('in-8004-state', 'not a registry id', 'warn'); $('in-8004-note').textContent = 'The bound id is not a number, so it was not looked up in the ERC-8004 registry.'; noteSovereign(null); return; }
  const n = BigInt(agentId.v);
  const [o, u, w] = await Promise.all([soft(read(C.identity, 'ownerOf', [n])), soft(read(C.identity, 'tokenURI', [n])), soft(read(C.identity, 'getAgentWallet', [n]))]);
  if (!o.ok) { tag('in-8004-state', 'not found', 'warn'); row('in-8004', 'Registry', 'The ERC-8004 registry has no agent ' + n + '.'); noteSovereign(null); return; }
  row('in-8004', 'Registry', addr(C.identity, 'contract'));
  row('in-8004', 'Agent ' + n + ' is owned by', addr(o.v), sub(same(o.v, token.owner) ? 'the same address that holds this iNFT' : 'not the address that holds this iNFT'));
  if (w.ok) row('in-8004', 'Agent wallet', same(w.v, zeroAddress) ? 'None set' : addr(w.v));
  if (u.ok) {
    let j = null; try { j = decodeDataUri(u.v); } catch (e) { /* not JSON */ }
    if (j) { if (j.name) row('in-8004', 'Name', String(j.name)); if (j.description) row('in-8004', 'Description', String(j.description).slice(0, 400)); }
    else row('in-8004', 'Registration file', uri(u.v));
  }
  const linked = same(o.v, token.owner) || (w.ok && same(w.v, token.owner));
  tag('in-8004-state', linked ? 'linked' : 'claimed only', linked ? 'ok' : 'warn');
  $('in-8004-note').textContent = linked ? 'The link is confirmed from both sides: the token names agent ' + n + ', and the registry names the token\'s holder for that agent.'
    : 'The token names agent ' + n + ', but the registry gives that agent to another address. Anyone holding a token can bind any id once, so treat this as a claim.';
  noteSovereign(w.ok && same(w.v, token.owner) ? n : null, o.ok && same(o.v, token.owner));
}
function noteSovereign(agentN) {
  const n = $('in-sovereign'); if (!token || same(token.owner, C.Agency)) return;
  n.hidden = false;
  n.textContent = agentN !== null
    ? 'The owner is the agent itself: the ERC-8004 registry names this address as the wallet of agent ' + agentN + '. This is a sovereign agent holding its own key. Only the agent can sign an exchange of this token.'
    : 'This page could not confirm that the owner is the agent\'s own wallet. Treat the owner as an outside holder: an exchange needs that owner\'s signature.';
}

function attrValue(kind, a, cur) {
  try {
    if (kind === 1) { const s = hexToString(a.value); return /^[\x20-\x7e -￿]*$/.test(s) && s.length ? s : a.value; }
    if (kind === 6) { const [v, latest] = decodeAbiParameters([{ type: 'uint256' }, { type: 'bool' }], cur); return 'version ' + v + (latest ? ', the latest' : ', not the latest'); }
    if (kind === 5) return 'contract ' + a.source;
    return 'token #' + a.id + ' of ' + a.source;
  } catch (e) { return cur; }
}
async function showAttributes(id, keys) {
  if (!keys.ok) { $('in-attr-note').textContent = 'Attributes could not be read.'; return; }
  if (!keys.v.length) { $('in-attr-note').textContent = 'None set. The holder can name things the agent holds (iNFTAttributes).'; return; }
  const got = await Promise.all(keys.v.map((k) => soft(read(C.iNFTAttributes, 'get', [id, k]))));
  keys.v.forEach((k, i) => {
    const tr = el('tr'); tr.append(el('td', k));
    if (!got[i].ok) { tr.append(el('td', ''), el('td', 'could not be read'), el('td', '')); }
    else {
      const [counts, a, cur] = got[i].v, kind = Number(a.kind);
      tr.append(el('td', KINDS[kind] || String(kind)), el('td', String(attrValue(kind, a, cur))), el('td', counts ? 'yes' : 'no'));
    }
    $('in-attr').appendChild(tr);
  });
  $('in-attr-wrap').hidden = false;
  $('in-attr-note').textContent = 'Set by the holder in iNFTAttributes. "Counts" is yes while the thing named is still held and the attribute was set under the current holder.';
}

/* ---------- owner actions ---------- */
function provider() { return (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum || null; }
function setAccount(a) {
  try { account = a ? getAddress(a) : null; } catch (e) { account = null; }
  drawActions(); if (account && token) checkOperator();
}
async function checkOperator() {
  const t = token, a = account; if (!t || !a || same(t.owner, a)) return;
  const r = await soft(read(C.iNFT_7857, 'isApprovedForAll', [t.owner, a]));
  if (token === t && account === a && r.ok && r.v) { t.operator = true; drawActions(); }
}
function gate(key, enabled, why, inputs) {
  $('in-' + key).disabled = !enabled; for (const i of inputs || []) $(i).disabled = !enabled;
  const w = $('in-' + key + '-why'); w.textContent = why; w.className = 'small in-why ' + (enabled ? 'muted' : 'warn');
}
function drawActions() {
  if (!token) return;
  const t = token, isOwner = same(t.owner, account), isOp = !!account && (isOwner || same(t.approved, account) || t.operator);
  $('in-who').textContent = !account ? 'No wallet connected. These actions are for the owner, ' + short(t.owner) + '.'
    : isOwner ? 'Your wallet ' + short(account) + ' owns this token.'
    : isOp ? 'Your wallet ' + short(account) + ' is approved by the owner to act on this token.'
    : 'Your wallet ' + short(account) + ' is not the owner. The owner is ' + short(t.owner) + ', so the contract would refuse these calls.';
  $('in-connect').hidden = !!account;
  const notYou = !account ? 'Connect the owner\'s wallet first.' : 'Disabled: only the owner or an address the owner approved can do this.';
  gate('transfer', isOp && t.open && t.bond !== 2 && !t.locked,
    !t.open ? 'Disabled: this token is sealed. A move needs the sealed key and the oracle\'s signature, and this page has no oracle service.'
    : t.bond === 2 ? 'Disabled: this token is soulbound. The contract refuses every transfer.'
    : t.locked ? 'Disabled: an enforced royalty is unpaid. The contract refuses the transfer until it is paid.'
    : !isOp ? notYou
    : t.bond === 1 ? 'This token is bound on delivery: after this one move it locks with the receiver.' : 'The receiver becomes the owner of the agent and of its account.', ['in-to']);
  gate('seturi', isOp, isOp ? 'Up to 2048 bytes.' : notYou, ['in-uri']);
  gate('bind', isOwner && t.bond === 0, t.bond !== 0 ? 'Disabled: this token is already bound.' : !account ? 'Connect the owner\'s wallet first.' : !isOwner ? 'Disabled: only the owner can bind. An approved address cannot.' : 'Tick the box, then press the button.', ['in-bind-ok']);
}
function act(text, bad) { const m = $('in-act-msg'); m.textContent = ''; m.className = 'jd-msg' + (bad ? ' bad' : ''); if (text) m.append(text); }
function explain(e) {
  const n = e && e.cause && e.cause.data && e.cause.data.errorName;
  const words = {
    NotAuthorized: 'the contract says this address is not the owner or an approved address', ERC721InsufficientApproval: 'the contract says this address is not the owner or an approved address',
    ERC721IncorrectOwner: 'the owner changed since this page was read', TransferRequiresSealedKey: 'the token is sealed and needs the oracle', Soulbound: 'the token is soulbound',
    AlreadyBound: 'the token is already bound', RoyaltyUnpaid: 'an enforced royalty is unpaid', EmptyString: 'the link is empty', StringTooLong: 'the link is longer than 2048 bytes',
    EnforcedPause: 'the contract is paused', ERC721InvalidReceiver: 'the receiver address is not valid',
  };
  return n ? (words[n] || n) + ' (' + n + ')' : reason(e);
}
async function send(functionName, args, done) {
  const t = token; if (!t || !account) return;
  act('Checking with a dry call from ' + short(account) + '…');
  let request;
  try { ({ request } = await pub.simulateContract({ address: C.iNFT_7857, abi: ABI, functionName, args, account })); }
  catch (e) { act('The dry call failed, so nothing was sent: ' + explain(e) + '.', true); return; }
  try {
    act('The dry call passed. Confirm in your wallet…');
    const p = provider(); const who = await window.APChains.connect(CHAIN_ID, p);
    if (!same(who, account)) { setAccount(who); act('The wallet is on another address (' + short(who) + '). Nothing was sent. Press the button again if this address may act.', true); return; }
    const chain = { id: CHAIN_ID, name: 'Hedera Testnet', nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 }, rpcUrls: { default: { http: [C.rpc] } } };
    const hash = await createWalletClient({ account, chain, transport: custom(p) }).writeContract(request);
    if (!hash) throw new Error('the wallet returned no transaction.');
    const f = document.createDocumentFragment(); f.append('Sent. Waiting for Hedera to confirm… ', link(C.explorer + '/transaction/' + hash, 'view')); act(f);
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 90000 });
    const g = document.createDocumentFragment(); g.append(rc.status === 'success' ? done + ' ' : 'The transaction was mined but reverted. ', link(C.explorer + '/transaction/' + hash, 'view'));
    act(g, rc.status !== 'success');
    if (rc.status === 'success') showToken(t.id).catch(() => {});
  } catch (e) { act('Not completed: ' + reason(e), true); }
}

$('in-connect').onclick = () => window.APChains.connect(CHAIN_ID, provider()).then(setAccount, (e) => act(reason(e), true));
$('in-transfer').onclick = () => {
  const to = $('in-to').value.trim();
  if (!isAddress(to) || same(to, zeroAddress)) { act('Enter the receiver\'s 0x address.', true); return; }
  send('transferFrom', [token.owner, getAddress(to), token.id], 'Transferred. The page was read again.');
};
$('in-seturi').onclick = () => {
  const u = $('in-uri').value.trim();
  if (!/^(https:\/\/|ipfs:\/\/)\S+$/.test(u)) { act('Enter a link that starts with https:// or ipfs://.', true); return; }
  send('setTokenURI', [token.id, u], 'The metadata link was changed. The page was read again.');
};
$('in-bind').onclick = () => {
  if (!$('in-bind-ok').checked) { act('Tick the box first: binding cannot be undone.', true); return; }
  send('bind', [token.id], 'The token is now soulbound. The page was read again.');
};

/* ---------- start ---------- */
$('in-find').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('in-q').value.trim();
  if (/^\d{1,30}$/.test(q) && BigInt(q) > 0n) location.search = '?id=' + BigInt(q);
  else if (isAddress(q, { strict: false })) location.search = '?owner=' + q;
  else say('Enter a token id (a number from 1) or a 0x address.', true);
});
document.addEventListener('aplogin', (e) => setAccount(e.detail && (e.detail.evm || e.detail.address)));
const st = window.APLogin && window.APLogin.state && window.APLogin.state();
if (st && (st.evm || st.address)) setAccount(st.evm || st.address);
else if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0]) setAccount(a[0]); }).catch(() => {});
if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', (a) => setAccount(a && a[0]));

const qs = new URLSearchParams(location.search), qOwner = qs.get('owner'), qId = qs.get('id');
const fail = (e) => say('Hedera testnet could not be read: ' + reason(e) + ' Reload to try again.', true);
if (qOwner && isAddress(qOwner, { strict: false })) { $('in-q').value = qOwner; showOwner(getAddress(qOwner.toLowerCase())).catch(fail); }
else if (qOwner) say('That is not a 0x address.', true);
else if (qId !== null && !(/^\d{1,30}$/.test(qId) && BigInt(qId) > 0n)) say('That is not a token id. Enter a number from 1.', true);
else { const id = BigInt(qId || '1'); $('in-q').value = String(id); showToken(id).catch(fail); }
