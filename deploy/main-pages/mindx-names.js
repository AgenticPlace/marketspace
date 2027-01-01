/* mindx-names.js: mindx.html. yourname.mindx.eth, and the agent that hangs from it.
 *
 * Mint: SovereignNames (ens/contracts/src/sovereign_names.sol), an ENSv2 registrar in front of mindx.eth's own registry. Both
 * addresses are known before they exist (deploy/publish_mindx.py), so this page opens by itself once the holder of
 * mindx.eth has signed: it asks the chain whether the registry is attached and the registrar is there and open.
 * Workflow: name -> iNFT -> THOT -> dNFT -> THOT. Every mark is a contract's answer, never what was typed. Three text
 * records on the name's own resolver hold the token ids; the rest follows from them.
 *   agenticplace.inft           eip155:<chain>/erc721:<contract>/<id>
 *   agenticplace.thot.genesis   the first THOT
 *   agenticplace.thot.latest    a THOT whose parent root is the first one's root
 * Sovereign: the holder of mindx.eth can remove an ordinary name. Its owner pays a fee, at the mint or later, and that
 * right is destroyed. Offered only while the contract says mindx.eth is locked to its registry.
 * The holder of mindx.eth can also issue an ordinary name with no payment, and remove an ordinary one.
 * Requests: a signed-in wallet asks mindX for a name (login333 /mindx/request, agent/src/mindx-requests.ts). It waits
 * until a session the server recognises as mindx.eth's holder confirms it; that holder issues it here, and the server
 * marks it issued only when the registry shows the asker. The server decides who may confirm; this page only draws.
 * Records: the registry's events for everybody (feed), each step of this visit (trace), and the shared names ledger.
 * Each write is dry-run from the connected address, and the account and chain are read again just before the wallet opens.
 * Test override: localStorage.mindxNames = {"rpc": "...", "agentRpc": "..."}. */
import { createPublicClient, http, parseAbi, encodeFunctionData, keccak256, concat, stringToHex, toHex, decodeFunctionResult, formatEther, formatUnits, getAddress, isAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
import * as EX from './name-extras.js?v=3e5f7d3530';
import * as WP from './wallet-pick.js?v=95c847fb2f';
import * as SET from './mint-set.js?v=e8366af154';
import { names, snapshot } from './registrar/names-core.js?v=e0177c3a2b';

const ETH = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function getResolver(string label) view returns (address)', 'function getExpiry(uint256 anyId) view returns (uint64)', 'function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)']);
const MINT = parseAbi(['function issue(string label, address owner) returns (uint256 tokenId, address resolver)', 'function remove(string label)', 'function removable(string label) view returns (bool)', 'error NotHolder()', 'function locked() view returns (bool)', 'function isSovereign(string label) view returns (bool)', 'function sovereignFee() view returns (uint256)', 'function mintSovereign(string label, address owner) payable returns (uint256 tokenId, address resolver)', 'function makeSovereign(string label) payable returns (uint256 tokenId)', 'error NotOwner()', 'error NotLocked()', 'error AlreadySovereign()', 'function quote(string label) view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen)', 'function mint(string label, address owner) payable returns (uint256 tokenId, address resolver)', 'function serviceFee() view returns (uint256)', 'function dnsName(string label) view returns (bytes)', 
  'error Closed()', 'error Taken()', 'error BadLabel()', 'error BadOwner()', 'error IsReserved()', 'error NoPrice()', 'error WrongPayment()']);
const RES = parseAbi(['function setText(bytes name, string key, string value)', 'function multicall(bytes[] data) returns (bytes[])', 'function text(bytes32 node, string key) view returns (string)', 'function addr(bytes32 node) view returns (address)', 'function setAddress(bytes name, uint256 coinType, bytes value)', 'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)']);
// event bodies, read with the same decoder as a call's answer
const EV = parseAbi(['function registered() view returns (string label, address owner, uint64 expiry)', 'function minted() view returns (string label, address resolver, uint256 tokenId, uint256 price, uint64 expiry)']);
const INDEX = 'https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api', T_REG = keccak256(stringToHex('LabelRegistered(uint256,bytes32,string,address,uint64,address)')), T_MINT = keccak256(stringToHex('Minted(string,address,address,address,uint256,uint256,uint64)'));
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const INFT = parseAbi(['function ownerOf(uint256 tokenId) view returns (address)']);
const LIST = parseAbi(['function tokenURI(uint256 tokenId) view returns (string)']);   // the ERC-8004 entry's file
const EVO = parseAbi(['function accountOf(uint256 tokenId) view returns (address)', 'function versionCount(uint256 tokenId) view returns (uint256)']);
const THOT = parseAbi(['struct Reference { bytes32 hash; uint8 kind; uint8 policy; uint8 element; uint32[4] shape; bytes32 vectorRoot; bytes32 modelId; uint256 parentId; uint256 runId; bytes32 provenance; address node; address author; address guard; address pillar; uint40 timestamp; uint96 fixedWei; uint16 bps; }', 'function ownerOf(uint256 tokenId) view returns (address)', 'function referenceOf(uint256 id) view returns (Reference)']);   // THOT_v3
const WORDS = { Closed: 'Minting is closed.', Taken: 'That name is taken.', BadLabel: 'That label is not allowed.', IsReserved: 'That label is reserved.', NoPrice: 'No price is set for that length.', WrongPayment: 'The price has just changed. Check the name again.', BadOwner: 'That owner cannot be used.', NotHolder: 'Only the holder of mindx.eth can do that.', NotOwner: 'Only the owner of the name can do that.', NotLocked: 'Sovereign names are not on sale yet.', AlreadySovereign: 'That name is sovereign already.' };
const KEYS = { inft: 'agenticplace.inft', agent: 'agenticplace.erc8004', first: 'agenticplace.thot.genesis', last: 'agenticplace.thot.latest' };   // agent: its entry in the ERC-8004 list
const ZERO = '0x' + '0'.repeat(40), ZERO32 = '0x' + '0'.repeat(64);
const $ = (id) => document.getElementById(id);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const tag = (id, text, cls) => { $(id).textContent = text; $(id).className = 'tag' + (cls ? ' ' + cls : ''); };
const say = (id, text, bad) => { $(id).textContent = text || ''; $(id).className = 'tool-msg' + (bad ? ' bad' : ''); };
const S = { C: null, pub: null, agent: null, account: null, live: null, q: null, n: 0, m: 0, busy: false, flow: null, trace: [], seen: null, i: 0, to: null, issueTo: null, reqs: null, pay: { ok: true, to: 'owner' }, p: 0, left: null, lefts: [] };
let LEDGER = null;

export const labelOf = (raw) => { let v = String(raw || '').trim().toLowerCase().replace(/\s+/g, '-'); if (v.endsWith('.mindx.eth')) v = v.slice(0, -10); return v; };
export const validLabel = (l) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith('-') && !l.endsWith('-');
export const namehash = (name) => name.split('.').reverse().reduce((n, l) => keccak256(concat([n, keccak256(stringToHex(l))])), ZERO32);
export const dnsName = (name) => concat([...name.split('.').map((l) => concat([toHex(l.length, { size: 1 }), stringToHex(l)])), '0x00']);
export const tokenId = (raw) => { const v = String(raw || '').trim().replace(/^#/, ''); return /^(\d{1,78}|0x[0-9a-fA-F]{1,64})$/.test(v) && BigInt(v) > 0n && BigInt(v) < 1n << 256n ? BigInt(v) : null; };
const caip = (contract, id) => `eip155:${S.C.agent.chainId}/erc721:${getAddress(contract)}/${id}`;
const uncaip = (v, contract) => { const m = /^eip155:(\d+)\/erc721:(0x[0-9a-fA-F]{40})\/(\d+)$/.exec(v || ''); return m && Number(m[1]) === S.C.agent.chainId && same(m[2], contract) ? BigInt(m[3]) : null; };
function why(e) {
  const c = e && typeof e.walk === 'function' && e.walk((x) => x && x.data && x.data.errorName), n = c && c.data && c.data.errorName;
  if (n && WORDS[n]) return WORDS[n];
  if ((e && e.code === 4001) || /user rejected|user denied/i.test((e && e.message) || '')) return 'You declined in the wallet. Nothing was sent.';
  return ((e && (e.shortMessage || e.message)) || String(e)).split('\n')[0].slice(0, 220);
}
const reverted = (e) => !!(e && typeof e.walk === 'function' && e.walk((x) => /Revert/.test((x && x.name) || ''))) || /revert/i.test((e && (e.shortMessage || e.message)) || '');

/* ---------- the wallet ---------- */
const provider = () => S.provider || (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum || null;
const request = (method, params) => { const p = provider(); if (!p) throw new Error('No Ethereum wallet was found in this browser.'); return p.request({ method, params: params || [] }); };
async function ready() {   // the same account, on Ethereum, asked for now
  if (!S.account) await connect();
  const want = '0x' + S.C.chainId.toString(16);
  if (Number(await request('eth_chainId')) !== S.C.chainId) {
    try { await request('wallet_switchEthereumChain', [{ chainId: want }]); } catch (e) { throw new Error(e && e.code === 4001 ? 'You declined the switch to ' + S.C.network + '. Nothing was sent.' : 'Switch your wallet to ' + S.C.network + ', then try again.'); }
    if (Number(await request('eth_chainId')) !== S.C.chainId) throw new Error('The wallet is still on another chain. Switch it to ' + S.C.network + ', then try again.');
  }
  const now = (await request('eth_accounts'))[0];
  if (!same(now, S.account)) { setAccount(now || null); throw new Error('The wallet is now on another account. Check the page, then try again.'); }
}
/** CONNECT: the page's popup to choose the wallet, then the wallet's own to choose the account (wallet-pick.js). */
async function connect() { const w = await WP.pick(); use(w.provider, w.name); setAccount(w.account); await toHome(true); }
const heard = new WeakSet();
function use(p, name) {
  S.provider = p; S.via = name || ''; if (!p || !p.on || heard.has(p)) return; heard.add(p);
  p.on('accountsChanged', (a) => { if (provider() === p) setAccount((a && a[0]) || null); }); p.on('chainChanged', () => { if (provider() === p) drawChain(); });
}
window.MindxWallet = () => provider();   // the listing step signs with the same wallet
/** The panel behind the address: the wallet, and the names it holds here. */
async function panel() {
  const me = S.account; if (!me) return; $('mx-p-addr').textContent = me; $('mx-p-switch').hidden = S.chain === S.C.chainId;
  const net = S.chain === S.C.chainId ? S.C.network : 'chain ' + S.chain, line = (eth) => { $('mx-p-line').textContent = (S.via ? S.via + ', on ' : 'On ') + net + '.' + (eth == null ? '' : ' It holds ' + Number(formatEther(eth)).toFixed(6) + ' ETH on Ethereum.'); }; line();
  const ul = $('mx-p-names'), words = (t) => { const li = document.createElement('li'); li.className = 'tool-msg'; li.textContent = t; ul.replaceChildren(li); }; words('Reading…');
  S.pub.getBalance({ address: me }).then((b) => { if (S.account === me) line(b); }, () => {});
  try {
    if (!S.live || !S.live.attached) return words('Names are not open yet.');
    const labels = [...new Set((await logs()).filter((l) => l.topics[0] === T_REG).map((l) => body('registered', l)[0]))].slice(-1000);
    const own = await S.pub.multicall({ multicallAddress: '0xcA11bde05977b3631167028862bE2a173976CA11', contracts: labels.map((l) => ({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [l] })) }); if (S.account !== me) return;
    const held = labels.filter((l, i) => same(own[i].result, me)); if (!held.length) return words('None yet. Type one, and it can be yours.');
    ul.replaceChildren(...held.map((l) => { const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'); b.textContent = l; a.append(b, '.mindx.eth'); a.href = 'registrar/profile.html?name=' + encodeURIComponent(l + '.mindx.eth') + '#edit'; li.append(a); return li; }));
    if (own.some((o) => o.status !== 'success') || !S.whole) { const li = document.createElement('li'); li.className = 'tool-msg'; li.textContent = 'Some names could not be read just now.'; ul.append(li); }
  } catch (e) { if (S.account === me) words('The names could not be read (' + why(e) + ').'); }
}
async function logout() {
  const p = provider(), address = S.account; $('mx-panel').hidePopover(); WP.forget();
  if (window.APLogin && window.APLogin.cleanExit) await window.APLogin.cleanExit({ address, provider: p, reload: false }).catch(() => {});
  else if (p) await p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {});
  S.provider = null; S.via = ''; setAccount(null);
}
/* The chain choice: one toggle beside the wallet. It shows the chain the wallet is on and, pressed, puts the wallet on
 * the chain the names live on. The wallet is also switched by itself: once on connecting, and again in ready() before
 * anything is sent, so a wallet left on another chain never signs for the wrong one. */
async function drawChain() {
  const el = $('mx-chain'); if (!el || !S.C) return;
  let id = null; try { if (S.account && provider()) id = Number(await request('eth_chainId')); } catch (e) {}
  if (S.chain !== id) { S.chain = id; drawMint(); }
  const on = id === S.C.chainId, net = S.C.network + (S.C.chainId === 1 ? ' mainnet' : '');
  el.hidden = id == null; el.setAttribute('aria-pressed', on ? 'true' : 'false'); el.classList.toggle('ok', on); el.classList.toggle('warn', !on);
  el.textContent = on ? net : 'chain ' + id + ': switch to ' + S.C.network;
}
async function toHome(quiet) {
  try { if (Number(await request('eth_chainId')) !== S.C.chainId) await request('wallet_switchEthereumChain', [{ chainId: '0x' + S.C.chainId.toString(16) }]); }
  catch (e) { if (!quiet) say('mx-msg', e && e.code === 4001 ? 'You declined the switch to ' + S.C.network + '. The wallet is switched again before anything is sent.' : 'Switch your wallet to ' + S.C.network + ' in the wallet itself.', true); }
  await drawChain(); if (!quiet && $('mx-chain').getAttribute('aria-pressed') === 'true') say('mx-msg', '');
}
function setAccount(a) { S.account = a ? getAddress(a) : null; tag('mx-wallet', S.account ? short(S.account) : 'not connected', S.account ? 'ok' : ''); $('mx-connect').hidden = !!S.account; if (!S.account && $('mx-panel').matches(':popover-open')) $('mx-panel').hidePopover(); drawChain(); you(); drawMint(); drawSave(); drawIssue(); }
/* ---------- the trace of this visit ---------- */
function step(text, bad) {
  const at = new Date(); S.trace.push({ at: at.toISOString(), text, ...(bad ? { failed: true } : {}) });
  const ol = $('mx-trace'); if (S.trace.length === 1) ol.textContent = '';
  const li = document.createElement('li'), t = document.createElement('time'); t.dateTime = at.toISOString(); t.textContent = at.toISOString().slice(11, 19) + ' UTC'; li.append(t, text); if (bad) li.className = 'bad'; ol.append(li); ol.scrollTop = ol.scrollHeight;
}
/** A refusal or failure, listed once however far up it is caught. */
function failed(e) { if (e && e.traced) return; step(why(e), true); try { e.traced = true; } catch (x) { /* a frozen error is listed twice at worst */ } }
const gasEth = (rc) => Number(formatEther(rc.gasUsed * (rc.effectiveGasPrice || 0n)));
/** One row in the shared names ledger. The record must never stop a transaction, so its own failure is only noted. */
async function book(row) { if (!LEDGER) return step('The ledger could not be loaded: this transaction is not in the list below. The chain has it.', true); try { await LEDGER.add({ chain: 'eip155:' + S.C.chainId, asset: 'ETH', from: S.account, url: S.C.explorer + '/tx/' + row.tx, ...row }); } catch (e) { step('The ledger could not record ' + row.tx + '.', true); } }

// The listing step (main-8004.js) writes to the same trace and the same ledger, so one record holds the whole build.
window.MindxTrace = { step, book: (row) => book(row) };

async function send(tx, msg, what, row) {
  const from = S.trace.length; step('Start: ' + what + '.');
  const done = (o) => book({ ...row, ...o, trace: S.trace.slice(from) });
  try {
    await ready(); step('Wallet ' + S.account + ' on ' + S.C.network + '.');
    say(msg, 'Dry run…');
    // run as the chain will: with a fee cap the node uses the block's real base fee (the service fee depends on it), and a
    // made-up balance keeps the cap from failing the run; the page checks the real balance where a price is paid
    const sim = { maxFeePerGas: (await baseFee()) * 2n + 10n ** 9n, gas: 1500000n, stateOverride: [{ address: S.account, balance: 10n ** 21n }] };
    try { await S.pub.call({ account: S.account, ...tx, ...sim }); } catch (e) { throw new Error('The dry run failed, so nothing was sent. ' + why(e)); }
    step('Dry run passed.');
    await ready();
    say(msg, 'Confirm in your wallet: ' + what + '.');
    const limit = await S.pub.estimateGas({ account: S.account, ...tx, maxFeePerGas: sim.maxFeePerGas, stateOverride: sim.stateOverride }).then((g) => g * 12n / 10n, () => 900000n);   // the estimate and a fifth; a plain cap when the node will not estimate, so the wallet does not have to
    const hash = await request('eth_sendTransaction', [{ from: S.account, to: tx.to, data: tx.data, ...(limit ? { gas: toHex(limit) } : {}), ...(tx.value ? { value: toHex(tx.value) } : {}) }]), t0 = Date.now();
    step('Signed and sent: ' + hash);
    say(msg, 'Sent ' + short(hash) + '. Waiting for ' + S.C.network + '…');
    let rc; try { rc = await S.pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 2000 }); }
    catch (e) { await done({ tx: hash, note: 'sent; no receipt seen within 5 minutes: look it up before trying again' }); throw new Error('No receipt yet for ' + hash + '. It may still land: look it up before trying again.'); }
    const gas = gasEth(rc), facts = 'block ' + rc.blockNumber + ', gas used ' + rc.gasUsed + ' (' + gas.toFixed(8) + ' ETH)';
    if (rc.status !== 'success') { await done({ tx: hash, amount: gas, note: 'FAILED: reverted; gas only; ' + facts }); throw new Error('The chain reverted the transaction ' + hash + '.'); }
    step('In ' + facts + ', after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s.');
    await done({ tx: hash, amount: (tx.value ? Number(formatEther(tx.value)) : 0) + gas, note: [row && row.note, (tx.value ? 'price ' + formatEther(tx.value) + ' ETH; ' : '') + facts].filter(Boolean).join('; ') });
    return hash;
  } catch (e) { failed(e); throw e; }
}
/** What the registry and ENS say after a name was made: the last word, not ours. */
async function confirmName(l, want) {
  const owner = await S.pub.readContract({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [l] }), ok = same(owner, want);
  step('Registry: ' + l + '.mindx.eth is held by ' + owner + '.', !ok); if (!ok) return false;
  const a = await addressOf(l + '.mindx.eth').catch(() => null); step(same(a, want) ? 'ENS: ' + l + '.mindx.eth resolves to ' + a + '.' : 'ENS does not resolve the name yet.', !same(a, want));
  return true;
}
async function addressOf(name) {
  const [out] = await S.pub.readContract({ address: S.C.universalResolver, abi: UR, functionName: 'resolve', args: [dnsName(name), encodeFunctionData({ abi: RES, functionName: 'addr', args: [namehash(name)] })] });
  const a = out && out !== '0x' ? decodeFunctionResult({ abi: RES, functionName: 'addr', data: out }) : null; return a && !same(a, ZERO) ? getAddress(a) : null;
}

/* ---------- names on the chain: the loop both sides watch ---------- */
async function logs() {   // registrar/names-core.js: an index of Ethereum, the node's newest day and a dated copy, counted against the registrar
  const C = S.C; S.list = S.list || names({ client: S.pub, index: S.local ? '' : INDEX, universalResolver: C.universalResolver, registrar: { parent: 'mindx.eth', registry: C.registry, address: C.registrar, since: 26700000 } }, snapshot());
  const E = await S.list.events(); S.whole = E.whole; return E.logs;
}
const body = (name, l) => decodeFunctionResult({ abi: EV, functionName: name, data: l.data }), who = (t) => getAddress('0x' + t.slice(-40));
async function feed() {
  if (!S.live || !S.live.attached) { $('mx-feed-msg').textContent = 'No names yet: minting has not been opened.'; return; }
  const all = await logs(), paid = new Map(all.filter((l) => l.topics[0] === T_MINT).map((l) => { const [label, , , price] = body('minted', l); return [l.transactionHash + label, { price, payer: who(l.topics[2]), owner: who(l.topics[1]) }]; }));
  const rows = all.filter((l) => l.topics[0] === T_REG).sort((a, b) => Number(BigInt(b.blockNumber) - BigInt(a.blockNumber)) || Number(b.logIndex) - Number(a.logIndex)).map((l) => { const [label, registered] = body('registered', l), m = paid.get(l.transactionHash + label), owner = m ? m.owner : registered; return { label, owner, by: who(l.topics[3]), tx: l.transactionHash, block: BigInt(l.blockNumber), paid: paid.get(l.transactionHash + label), at: l.time || null }; });
  for (const x of rows.slice(0, 50)) if (!x.at) { try { x.at = toHex((await S.pub.getBlock({ blockNumber: x.block })).timestamp); } catch (e) { x.at = null; } }
  const tb = $('mx-feed'); tb.textContent = '';
  for (const x of rows.slice(0, 50)) {
    const tr = document.createElement('tr'), td = (v) => { const c = document.createElement('td'); c.append(v); tr.append(c); }, a = document.createElement('a'); a.href = S.C.explorer + '/tx/' + x.tx; a.target = '_blank'; a.rel = 'noopener'; a.className = 'mono'; a.textContent = short(x.tx);
    const f = document.createElement('a'); f.href = '?name=' + x.label; f.textContent = x.label + '.mindx.eth';
    td(x.at ? new Date(Number(BigInt(x.at)) * 1000).toISOString().replace('T', ' ').slice(0, 16) : 'block ' + x.block); td(f);
    td(x.paid && x.paid.price ? 'Minted for ' + formatEther(x.paid.price) + ' ETH' + (same(x.paid.payer, x.owner) ? '' : ', paid by ' + short(x.paid.payer)) : same(x.by, S.live.holder) || (x.paid && same(x.paid.payer, S.live.holder)) ? 'Issued by mindX' : same(x.by, S.C.registrar) ? 'Made sovereign' : 'Registered by ' + short(x.by)); td(short(x.owner)); td(a); tb.append(tr);
  }
  const keys = new Set(rows.map((x) => x.tx + x.label)); if (S.seen) for (const x of rows) if (!S.seen.has(x.tx + x.label)) step('On the chain: ' + x.label + '.mindx.eth, ' + (x.paid && x.paid.price ? 'minted' : 'issued or made sovereign') + ' for ' + x.owner + '.'); S.seen = keys;
  $('mx-feed-msg').textContent = (rows.length ? rows.length + (rows.length === 1 ? ' name' : ' names') : 'No names yet') + (S.whole ? '' : ', and not all of them: some could not be read just now') + '. Read at ' + new Date().toISOString().slice(11, 19) + ' UTC.';
}
const refeed = () => feed().catch((e) => { $('mx-feed-msg').textContent = 'The names could not be read (' + why(e) + '). It is tried again every 20 seconds.'; });

/* ---------- mindX issues a name itself ---------- */
/** What still stands between this visitor and minting as mindX: a recognised sign-in, its wallet, the registry. '' = nothing. */
function mindxNeeds() {
  if (!S.live || !S.live.attached || !S.live.there) return 'registry';
  if (!holderSession()) return 'signin';
  return same(S.account, S.live.holder) && same(session().evm, S.live.holder) ? '' : 'wallet';
}
function drawIssue() {
  const need = mindxNeeds(); $('mx-issue').hidden = need === 'registry' || !holderSession();   // never offered: it appears once the server has recognised a sign-in as the holder of mindx.eth
  const t = S.issueTo, go = $('mx-i-go'); go.disabled = S.busy || (!need && !t);
  go.textContent = need === 'wallet' ? 'Connect the mindx.eth wallet' : t ? 'Mint ' + t.label + '.mindx.eth' : 'Mint';
  const x = S.removing, rm = $('mx-i-rm'); rm.hidden = !x || !!need; rm.disabled = S.busy; if (x) rm.textContent = x.sure ? 'Press again to remove ' + x.label + '.mindx.eth' : 'Remove ' + x.label + '.mindx.eth';
  $('mx-i-who').textContent = need === 'wallet' ? 'You are signed in as mindx.eth. Connect the same wallet to sign.' : 'Signed in and recognised as mindx.eth. No price, only gas.';
}
/** The button: whatever comes next. */
async function mindxGo() {
  const need = mindxNeeds();
  if (need === 'signin') { drawIssue(); return null; }   // signed out since it was drawn: the panel goes
  if (need === 'wallet') { try { await connect(); } catch (e) { say('mx-i-msg', why(e), true); } if (mindxNeeds()) say('mx-i-msg', 'The wallet is not on ' + S.live.holder + '. Switch accounts, then press again.', true); else { say('mx-i-msg', ''); await checkIssue(); } return null; }
  return issue();
}
/** Read again by the server at the moment of minting, not what this browser remembers. */
async function recognised() {
  const st = session(); if (!st) throw new Error('You are signed out. Nothing was sent.');
  const r = await fetch(window.APLogin.base + '/recognize', { headers: { authorization: 'Bearer ' + st.token }, signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error || 'The sign-in server answered ' + r.status + '.') + ' Nothing was sent.');
  if (!(j.recognized || []).some((h) => h.id === 'mindx-owner')) throw new Error('The server does not recognise this sign-in as the holder of mindx.eth. Nothing was sent.');
  if (mindxNeeds()) throw new Error('The connected wallet is not the one signed in as mindx.eth. Nothing was sent.');
  step('Signed in as ' + st.evm + ', recognised by the server as the holder of mindx.eth.');
}
async function checkIssue() {
  const mine = ++S.i, l = labelOf($('mx-i-label').value), to = $('mx-i-owner').value.trim(); S.issueTo = S.removing = null; drawIssue();
  if (!l) return say('mx-i-line', '');
  if (!validLabel(l)) return say('mx-i-line', 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.', true);
  say('mx-i-line', 'Reading…');
  try {
    const owner = !to ? S.live.holder : isAddress(to) ? getAddress(to) : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(to) ? await addressOf(to.toLowerCase()) : null; if (mine !== S.i) return;
    if (!owner || same(owner, ZERO)) return say('mx-i-line', 'Give a 0x address, or an ENS name that has one.', true);
    const held = await S.pub.readContract({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [l] }); if (mine !== S.i) return;
    if (!same(held, ZERO)) {
      const free = await S.pub.readContract({ address: S.C.registrar, abi: MINT, functionName: 'removable', args: [l] }); if (mine !== S.i) return;
      if (free) S.removing = { label: l, owner: held }; say('mx-i-line', l + '.mindx.eth is taken, by ' + held + (free ? '. It is an ordinary name: you can remove it.' : '. It is sovereign: nobody but its owner can remove it.'), true); return drawIssue();
    }
    S.issueTo = { label: l, owner }; say('mx-i-line', l + '.mindx.eth will go to ' + owner + '. No payment, only gas. It is an ordinary name: mindX can remove it until its owner makes it sovereign.'); drawIssue();
  } catch (e) { if (mine === S.i) say('mx-i-line', 'Ethereum could not be read (' + why(e) + ').', true); }
}
async function issue(t = S.issueTo, msg = 'mx-i-msg') {
  if (S.busy || !t) return null; S.busy = true; drawIssue(); drawMint(); drawReqs(); let done = false, reg = null;
  const { label, owner } = t, name = label + '.mindx.eth';
  try {
    await recognised();
    reg = await send({ to: S.C.registrar, data: encodeFunctionData({ abi: MINT, functionName: 'issue', args: [label, owner] }) }, msg, 'issue ' + name + ' to ' + owner, { kind: 'issue', name, target: owner, note: 'issued by mindX, no payment' });
    if (!(await confirmName(label, owner))) throw new Error('The transaction went through, but the registry does not show the new owner yet. Look the name up in a moment.');
    done = true;
  } catch (e) { failed(e); say(msg, why(e), true); }
  S.busy = false; drawMint(); drawReqs();
  if (msg === 'mx-i-msg') { if (done) { $('mx-i-label').value = ''; S.issueTo = null; say('mx-i-line', ''); say(msg, name + ' now belongs to ' + owner + '.'); } else await checkIssue(); }
  drawIssue(); await refeed(); return done ? reg : null;
}

/** mindx.eth takes an ordinary name back from a bad actor; the registry refuses for a sovereign one */
async function removeName() {
  const t = S.removing; if (S.busy || !t) return;
  if (!t.sure) { t.sure = true; say('mx-i-msg', t.owner + ' loses ' + t.label + '.mindx.eth, with no refund, and the label is reserved. Press again to go on.'); return drawIssue(); }
  S.busy = true; drawIssue(); drawMint();
  try {
    await recognised();
    await send({ to: S.C.registrar, data: encodeFunctionData({ abi: MINT, functionName: 'remove', args: [t.label] }) }, 'mx-i-msg', 'remove ' + t.label + '.mindx.eth from ' + t.owner, { kind: 'remove', name: t.label + '.mindx.eth', target: t.owner, note: 'removed by mindX' });
    if (!same(await S.pub.readContract({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [t.label] }), ZERO)) throw new Error('The transaction went through, but the registry still shows an owner. Look the name up in a moment.');
    S.removing = null; $('mx-i-label').value = ''; say('mx-i-line', ''); say('mx-i-msg', t.label + '.mindx.eth is removed, and its label is reserved.');
  } catch (e) { failed(e); t.sure = false; say('mx-i-msg', why(e), true); }
  S.busy = false; drawIssue(); drawMint(); await refeed();
}

/* ---------- asking mindX: requests wait until the holder of mindx.eth confirms them ---------- */
const OPEN = ['pending', 'confirmed'];
const WHERE = { pending: 'waiting for mindX', confirmed: 'confirmed by mindX, to be issued', issued: 'issued', declined: 'declined by mindX', withdrawn: 'withdrawn' };
const session = () => { const st = window.APLogin && window.APLogin.state && window.APLogin.state(); return st && st.token && !st.unverified && st.evm ? st : null; };
const holderSession = () => { const st = session(); return !!st && (st.recognized || []).some((h) => h.id === 'mindx-owner'); };
async function api(path, body) {
  const L = window.APLogin; if (!L || !L.base) throw new Error('The sign-in service is not on this page.');
  const st = session(), r = await fetch(L.base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(body && st ? { authorization: 'Bearer ' + st.token } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The sign-in server answered ' + r.status + '.'); return j;
}
async function reqs() {
  try { S.reqs = (await api('/mindx/requests')).requests || []; S.reqsAt = new Date(); } catch (e) { S.reqsErr = why(e); }
  drawReqs(); drawMint();
}
function drawReqs() {
  const tb = $('mx-req-rows'), st = session(), me = st && st.evm, boss = holderSession(), chain = S.live && S.live.attached && S.live.there, wallet = chain && !mindxNeeds();
  $('mx-req-who').textContent = boss ? 'You are signed in as the holder of mindx.eth: confirm or decline each request. ' + (chain ? (wallet ? 'Issuing sends one transaction from this wallet.' : 'Connect the wallet that holds mindx.eth to issue.') : 'Confirmed names are issued once mindx.eth has its registry on Ethereum.') : me ? 'Signed in as ' + short(me) + '. Your requests can be withdrawn until mindX confirms them.' : 'Sign in to ask. mindX confirms each request itself.';
  if (!S.reqs) { $('mx-req-msg').textContent = S.reqsErr ? 'The requests could not be read (' + S.reqsErr + '). They are read again every 20 seconds.' : 'reading…'; return; }
  const rows = [...S.reqs].sort((a, b) => (OPEN.includes(b.status) - OPEN.includes(a.status)) || String(b.at).localeCompare(String(a.at))).slice(0, 60);
  tb.textContent = '';
  for (const r of rows) {
    const tr = document.createElement('tr'), td = (...v) => { const c = document.createElement('td'); c.append(...v); tr.append(c); return c; };
    const btn = (text, f, off) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'on-act'; b.textContent = text; b.disabled = S.busy || !!off; b.addEventListener('click', f); return b; };
    td(String(r.at).replace('T', ' ').slice(0, 16)); td(r.label + '.mindx.eth'); td(same(r.owner, me) ? 'you' : short(r.owner));
    const w = td(WHERE[r.status] || r.status); if (r.tx) { const a = document.createElement('a'); a.href = S.C.explorer + '/tx/' + r.tx; a.target = '_blank'; a.rel = 'noopener'; a.className = 'mono'; a.textContent = ' ' + short(r.tx); w.append(a); }
    const act = td();
    if (boss && r.status === 'pending') act.append(btn('Confirm', () => decide(r, 'confirm')), ' ', btn('Decline', () => decide(r, 'decline')));
    else if (boss && r.status === 'confirmed') act.append(btn('Issue', () => issueReq(r), !wallet), ' ', btn('Decline', () => decide(r, 'decline')));
    else if (same(r.owner, me) && r.status === 'pending') act.append(btn('Withdraw', () => withdraw(r)));
    tb.append(tr);
  }
  const open = S.reqs.filter((r) => OPEN.includes(r.status)).length;
  if (!S.shown && rows.some((r) => OPEN.includes(r.status) && (boss || same(r.owner, me)))) { S.shown = true; $('mx-req').open = true; }   // folded away, unless one waits for this visitor
  if (!S.busy) say('mx-req-msg', (S.note ? S.note.text + ' ' : '') + (S.reqs.length ? open + ' waiting, ' + S.reqs.length + ' in all' : 'No requests yet') + '. Read at ' + S.reqsAt.toISOString().slice(11, 19) + ' UTC.', S.note && S.note.bad);
}
const note = (text, bad) => { S.note = text ? { text, bad: !!bad } : null; drawReqs(); };
async function asked(what, f) {
  if (S.busy) return { err: 'Another step is still running.' }; S.busy = true; S.note = null; drawReqs(); drawMint(); step('Start: ' + what + '.');
  try { const { request: r } = await f(); step('Done: ' + r.label + '.mindx.eth is ' + (WHERE[r.status] || r.status) + '.'); return { r }; }
  catch (e) { failed(e); return { err: why(e) }; }
  finally { S.busy = false; await reqs(); }
}
async function ask() {
  const l = labelOf($('mx-label').value); if (S.busy || !validLabel(l)) return;
  if (!session()) { say('mx-msg', 'Sign in with your wallet first: the request is made from your signature, and the name goes to that wallet.'); if (window.APLogin && window.APLogin.open) window.APLogin.open($('mx-signin'), $('mx-ask')); S.after = l; return; }
  const { r, err } = await asked('ask mindX for ' + l + '.mindx.eth', () => api('/mindx/request', { label: l }));
  if (r) { say('mx-msg', l + '.mindx.eth is asked for, for ' + r.owner + '. It waits until mindX confirms it; then mindX issues it to that wallet. Its place is in “Waiting for mindX” below.'); quote(); }
  else say('mx-msg', err, true);
}
async function decide(r, decision) { const { err } = await asked((decision === 'confirm' ? 'confirm ' : 'decline ') + r.label + '.mindx.eth', () => api('/mindx/decide', { label: r.label, decision })); note(err || '', !!err); }
async function withdraw(r) { const { err } = await asked('withdraw the request for ' + r.label + '.mindx.eth', () => api('/mindx/withdraw', { label: r.label })); note(err || '', !!err); }
async function issueReq(r) {
  const owner = getAddress(r.owner), held = await S.pub.readContract({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [r.label] }).catch(() => null);
  let tx = r.tx || null;
  if (!same(held, owner)) { tx = await issue({ label: r.label, owner }, 'mx-req-msg'); if (!tx) return note(r.label + '.mindx.eth was not issued: see the steps below.', true); }
  else if (!tx) { const l = (await logs()).filter((x) => x.topics[0] === T_REG && same(body('registered', x)[1], owner) && body('registered', x)[0] === r.label).pop(); tx = l && l.transactionHash; }
  if (!tx) return note(r.label + '.mindx.eth is already held by ' + owner + ', but its transaction was not found in the blocks read here.', true);
  const { err } = await asked('mark ' + r.label + '.mindx.eth issued', () => api('/mindx/issued', { label: r.label, tx }));
  note(err ? r.label + '.mindx.eth is on the chain, but the request could not be marked issued (' + err + '). Press Issue again: it will only mark it.' : r.label + '.mindx.eth now belongs to ' + owner + ', and the request is marked issued.', !!err);
}

/* ---------- who you are: mindX or VIP, from the chain and the signed-in session ---------- */
function you() {
  const st = window.APLogin && window.APLogin.state && window.APLogin.state(), signed = st && !st.unverified && (st.evm || st.address);
  const words = []; if (S.flow) $('mx-name').dataset.held = !S.account || same(S.flow.owner, S.account) ? S.flow.name : 'other';   // for flow.js: a name in another wallet is not this visitor's
  if (signed && ((S.live && same(signed, S.live.holder)) || holderSession())) words.push('mindX');
  if (signed && S.flow && same(signed, S.flow.owner)) words.push('VIP');
  $('mx-you').textContent = words.join(' · '); $('mx-you').hidden = !words.length;
}

/* ---------- is it open ---------- */
async function readLive() {
  const { C, pub } = S, L = C.parent.split('.')[0], at = { address: C.ethRegistry, abi: ETH };
  const [holder, sub, until, code] = await Promise.all([pub.readContract({ ...at, functionName: 'findOwner', args: [L] }), pub.readContract({ ...at, functionName: 'getSubregistry', args: [L] }),
    pub.readContract({ ...at, functionName: 'getExpiry', args: [BigInt(keccak256(stringToHex(L)))] }), pub.getCode({ address: C.registrar })]);
  const there = !!code && code !== '0x', attached = same(sub, C.registry);
  const open = there && attached ? (await pub.readContract({ address: C.registrar, abi: MINT, functionName: 'quote', args: ['a'] }))[5] : false;
  const locked = there && attached ? await pub.readContract({ address: C.registrar, abi: MINT, functionName: 'locked' }) : false;
  S.live = { holder, attached, there, open, locked };
  $('mx-go').hidden = !open || !SET.on('name');
  drawIssue(); drawMint();
  tag('mx-state', open ? 'open' : there && attached ? 'mindX mints' : 'not open yet', open ? 'ok' : 'warn');
  $('mx-mindx-line').textContent = open ? 'Open: minted live, in one transaction.' : there && attached ? 'mindX mints the names itself for now. Ask for yours: mindX confirms it and mints it to your wallet.' : 'Not open yet: the registry is not linked to mindx.eth on Ethereum.';
  $('mx-until').textContent = $('mx-until2').textContent = new Date(Number(until) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  you();
}

/* ---------- mint ---------- */
function drawMint() {
  const l = labelOf($('mx-label').value), q = S.q && S.q.label === l ? S.q : null, go = $('mx-go');
  // one button, always the next thing: what stands in the way is its label
  const name = l + '.mindx.eth', two = $('mx-store').checked || S.pay.to !== 'owner', away = !!(S.account && S.chain && S.chain !== S.C.chainId); S.away = false;
  const [text, stop] = S.busy ? ['Working… see your wallet', true] : !l ? ['Choose your prefix', true] : !validLabel(l) ? ['That prefix is not allowed', true] : !q ? ['Checking ' + name + '…', true] : q.mine ? [name + ' is yours', true] : q.reserved ? [name + ' is reserved', true] : !q.free ? [name + ' is taken', true] : !q.can ? [name + ' cannot be minted now', true]
    : !S.pay.ok ? [S.pay.wait ? 'Checking the receive key…' : 'Fix the receive key', true] : away ? ((S.away = true), ['Switch wallet to ' + S.C.network, false]) : ['Mint ' + name + (two ? ' (2 wallet steps)' : ''), false];
  go.textContent = text; go.disabled = stop; go.classList.toggle('quiet', !S.account); drawExtras(q); $('mx-pre').textContent = l && validLabel(l) ? l : 'prefix';
  const ask = $('mx-ask'), mine = l && S.reqs && S.reqs.find((r) => r.label === l && OPEN.includes(r.status));
  ask.textContent = l && validLabel(l) ? 'Ask mindX for ' + l + '.mindx.eth' : 'Ask mindX for it';
  { const open = !!(S.live && S.live.open); ask.className = open ? 'link' : 'tool-go push'; }   // while anyone can mint, asking is the side door
  ask.disabled = S.busy || !(l && validLabel(l)) || !!mine || !!(S.live && S.live.attached && !(q && q.free && !q.reserved));
  const fee = q && q.fee, extra = !!(q && q.can && fee && q.price === 0n);   /* a priced name is sovereign from its mint: the option is a free name's */
  $('mx-sov-box').hidden = !extra;
  const up = $('mx-sov-go'); up.hidden = !(q && q.mine && fee); up.disabled = S.busy; if (!up.hidden) up.textContent = 'Make ' + l + '.mindx.eth sovereign for ' + formatEther(fee + (S.service || 0n)) + ' ETH';   /* the whole cost: the fee and the service fee */
  if (!up.hidden && S.service == null && !S.asking) { S.asking = true; service().then((f) => { S.service = f; S.asking = false; drawMint(); }, () => { S.asking = false; }); }
  go.hidden = !(S.live && S.live.open) || !SET.on('name'); ask.hidden = !SET.on('name');
  const ok = l && validLabel(l), n = l.length; SET.show({ typed: l, label: q && q.can ? l : '', name: ok ? name : '', busy: S.busy, length: n + (n === 1 ? ' letter' : ' letters') + (q && q.price ? ', sovereign from its mint' : ', no price'), gratis: !q || q.price === 0n, price: q ? q.price : 0n, service: S.service, sovFee: q && q.can ? fee || 0n : null, pay: S.pay.to,
    gone: q && !q.can && !q.mine && !SET.done('name') ? (q.reserved ? 'That prefix is reserved' : q.free ? 'That prefix cannot be minted now' : 'That prefix is taken') + ': choose another for a total, or switch the name off.' : '' });
}
async function quote() {
  const l = labelOf($('mx-label').value), mine = ++S.n; S.q = null; drawMint();
  if (!l) return say('mx-line', '');
  if (!validLabel(l)) return say('mx-line', 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.', true);
  if (!S.live) return say('mx-line', 'Reading the chain…');
  const asked = S.reqs && S.reqs.find((r) => r.label === l && OPEN.includes(r.status));
  const askedNote = asked ? ' It was also asked for, by ' + short(asked.owner) + ' (' + WHERE[asked.status] + '): minting is open, so whoever mints it first has it.' : '';
  if (asked && (!S.live.there || !S.live.attached)) return say('mx-line', l + '.mindx.eth has been asked for already, by ' + short(asked.owner) + ': ' + WHERE[asked.status] + '.');
  if (!S.live.there || !S.live.attached) return say('mx-line', 'Minting is not open yet, so nothing is paid here. You can ask mindX for ' + l + '.mindx.eth: the request waits until mindX confirms it.');
  say('mx-line', 'Reading…');
  try {
    const [can, price, , free, reserved, open] = await S.pub.readContract({ address: S.C.registrar, abi: MINT, functionName: 'quote', args: [l] });
    if (mine !== S.n) return;
    let fee = 0n, mineNow = false, sovereign = false;
    if (S.live.locked && (can || !free)) {
      const A = { address: S.C.registrar, abi: MINT, args: [l] }; let owner = null;
      [fee, sovereign, owner] = await Promise.all([S.pub.readContract({ ...A, functionName: 'sovereignFee', args: [] }), S.pub.readContract({ ...A, functionName: 'isSovereign' }), S.pub.readContract({ address: S.C.registry, abi: ETH, functionName: 'findOwner', args: [l] })]);
      if (mine !== S.n) return; mineNow = !sovereign && same(owner, S.account);
    }
    S.q = { label: l, can, price, free, reserved, fee, mine: mineNow };
    say('mx-line', can ? l + '.mindx.eth is free: mint it now' + (asked ? '.' : ', or ask mindX for it.') + askedNote + (price === 0n ? ' A name of this length has no price: you pay the gas and the service fee. It is an ordinary name, and sovereign is an option.' : ' It is sovereign from its mint: nobody but you can remove it.') : reserved ? 'That label is reserved by the holder of mindx.eth.' : !free ? (mineNow ? l + '.mindx.eth is yours, an ordinary name.' : l + '.mindx.eth is taken' + (sovereign ? ', and sovereign.' : '.')) : !open ? 'Paid minting is closed for now. You can ask mindX for it.' : price !== 0n && !S.live.locked ? 'A name of this length is sovereign from its mint, so it is sold once mindx.eth is locked to its registry. You can ask mindX for it.' : 'No price is set for names of this length. You can ask mindX for it.', !can && !(free && !reserved) && !mineNow);
    drawMint();
    if (can && price === 0n) { S.service = await service(); if (mine === S.n) drawMint(); }
  } catch (e) { if (mine === S.n) say('mx-line', 'Ethereum could not be read (' + why(e) + '). Try again in a moment.', true); }
}
/* A name with no price is minted for exactly the service fee, which the minter holds with the prices for bankon.eth, its payee: the golden ratio's digits, 1618…, one
 * decimal place right of the first digit of the mint's gas fee (600,000 gas at the block's base fee). The contract takes
 * that amount exactly and returns nothing: if the base fee moves the fee a decimal place before the transaction is in a
 * block, the mint does not go through, and it is asked for again here. */
/* The service fee is the registrar's phiFee(SERVICE_GAS x the block's base fee), and a mint must pay it exactly. A free read
 * of serviceFee() answers 0 on most nodes (they run it with a base fee of zero), so the page works it out from the latest
 * block, as the contract does. It is steady within a power of ten of the gas fee and steps tenfold at the edge: when the
 * edge is near, a strict ask refuses rather than risk a mint that pays the wrong amount. */
const PHI_WAD = 1618033988749894848n, SERVICE_GAS = 600000n;
const phi = (g) => { if (g === 0n) return 0n; let place = 1n; while (g / place >= 10n) place *= 10n; return place >= 10n ** 19n ? PHI_WAD * (place / 10n ** 19n) : PHI_WAD * place / 10n ** 19n; };
const baseFee = async () => (await S.pub.getBlock()).baseFeePerGas || 0n;
const service = async (strict) => {
  const g = SERVICE_GAS * await baseFee();
  if (strict && phi(g * 8n / 10n) !== phi(g * 125n / 100n)) throw new Error('The service fee follows the gas price, and it is about to step up or down. Wait a minute and press again. Nothing was sent.');
  return phi(g);
};
async function mint() {
  const l = labelOf($('mx-label').value); const q = S.q; if (S.busy || !q || q.label !== l || !q.can) return;   // the quote on the button when it was pressed: connecting reads a new one meanwhile
  S.busy = true; drawMint(); let done = false;
  try {
    await ready();
    const after = { page: $('mx-store').checked, pay: same(S.pay.to, S.account) ? 'owner' : S.pay.to };   // as it stood when the button was pressed
    const gratis = q.price === 0n, fee1 = gratis ? await service(true) : 0n, sov = gratis && !!q.fee && $('mx-sov').checked, whole = sov || !gratis;   /* whole: sovereign once minted */
    const price = q.price + (sov ? q.fee : 0n) + fee1, bal = await S.pub.getBalance({ address: S.account });
    if (bal < price) throw new Error('This wallet holds ' + Number(formatUnits(bal, 18)).toFixed(6) + ' ETH on Ethereum. The name costs ' + formatEther(price) + ' ETH, plus gas.');
    await send({ to: S.C.registrar, data: encodeFunctionData({ abi: MINT, functionName: sov ? 'mintSovereign' : 'mint', args: [l, S.account] }), value: price }, 'mx-msg', 'mint ' + l + '.mindx.eth' + (whole ? ', sovereign,' : '') + (gratis ? ' with no price, for ' + formatEther(price) + ' ETH: ' + formatEther(fee1) + ' ETH is the service fee to bankon.eth' : ' for ' + formatEther(price) + ' ETH'), { kind: 'mint', name: l + '.mindx.eth', target: S.account, note: gratis ? 'no price; service fee ' + formatEther(fee1) + ' ETH held for bankon.eth by the minter ' + S.C.registrar : 'paid to the minter ' + S.C.registrar });
    if (!(await confirmName(l, S.account))) throw new Error('The transaction went through, but the registry does not show your wallet as the owner yet. Look the name up in a moment.');
    done = true; if (after.page || after.pay !== 'owner') keep({ label: l, owner: S.account, ...after }); say('mx-msg', l + '.mindx.eth is yours' + (whole ? ', and sovereign' : '') + '. Its agent starts below. '); $('mx-msg').append(Object.assign(document.createElement('a'), { href: 'registrar/profile.html?name=' + encodeURIComponent(l + '.mindx.eth') + '#edit', textContent: 'Set up its profile' }));
    $('mx-name').value = l;
  } catch (e) { failed(e); say('mx-msg', why(e), true); }
  S.busy = false; drawIssue(); await quote(); refeed(); if (done && S.left) await finish(); if (done) { await flow(); if (!S.left) $('mx-flow').scrollIntoView && $('mx-flow').scrollIntoView({ behavior: 'smooth' }); }
}

/* ---------- with the name: storage and payments (name-extras.js) ----------
 * What is still to be written is kept in this browser until it is, so a declined signature or a closed tab loses nothing. */
const LEFT = 'mindxNameLeft';
const leftOk = (w) => !!w && validLabel(String(w.label || '')) && /^(owner|none|0x[0-9a-fA-F]{40})$/.test(w.pay) && (!w.id || /^[A-Za-z0-9_-]{43}$/.test(w.id));
/** keep(v) puts a name first; keep(null) takes the first one off. Another name that is still unfinished stays in the list. */
function keep(v) { const gone = v || S.left; S.lefts = [...(v ? [v] : []), ...S.lefts.filter((w) => w.label !== gone.label)]; S.left = S.lefts[0] || null; try { localStorage.setItem(LEFT, JSON.stringify(S.lefts)); } catch (e) { /* a private window: it is kept while the page is open */ } drawExtras(); }
function drawExtras(q = S.q) {
  const on = $('mx-store').checked, paid = $('mx-pay').checked, me = S.account ? short(S.account) : 'the wallet that mints', other = S.pay.ok && /^0x/.test(S.pay.to);
  $('mx-store-line').textContent = on ? 'Free. Public, and cannot be deleted.' : 'Off. You can add a page later.';
  $('mx-pay-now').textContent = !paid ? 'Off. Nobody can pay it by name.' : other ? 'To ' + short(S.pay.to) : 'To ' + me + ', its owner';
  $('mx-payee').hidden = !paid;
  say('mx-pay-line', S.pay.say || (other ? 'Payments to the name go to ' + S.pay.to + (S.pay.contract ? ', a contract: ETH on Ethereum only.' : ', for ETH and every EVM chain.') : ''), !S.pay.ok && !S.pay.wait);
  const b = $('mx-finish'), W = S.left; b.hidden = !W; b.disabled = S.busy; if (W) b.textContent = 'Finish ' + W.label + '.mindx.eth';
}
async function readPayee() {
  const mine = ++S.p, f = $('mx-payee'), done = (o) => { if (mine === S.p) { S.pay = o; drawMint(); } };
  if (!$('mx-pay').checked) return done({ ok: true, to: 'none' });
  const t = EX.payee(f.value);
  if (t.secret) { f.value = ''; return done({ ok: false, say: 'That looks like a private key or recovery words. It was cleared, and it was not sent anywhere. Never paste it into a page: give the public address.' }); }
  if (t.empty) return done({ ok: true, to: 'owner' });
  if (t.bad) return done({ ok: false, say: t.bad });
  done({ ok: false, wait: true, say: 'Reading…' });
  try {
    const to = t.address || await addressOf(t.ens); if (!to) return done({ ok: false, say: t.ens + ' has no address in ENS.' });
    done({ ok: true, to, contract: EX.isContract(await S.pub.getCode({ address: to })) });
  } catch (e) { done({ ok: false, say: 'The address could not be checked (' + why(e) + '). Try again in a moment.' }); }
}
/** Stores the page, then writes what is left in one transaction signed by the name's owner. */
async function finish() {
  const W = S.left; if (!W || S.busy) return; S.busy = true; drawMint(); const name = W.label + '.mindx.eth'; let trouble = '';
  try {
    await ready();
    const at = { address: S.C.registry, abi: ETH }, [owner, resolver] = await Promise.all([S.pub.readContract({ ...at, functionName: 'findOwner', args: [W.label] }), S.pub.readContract({ ...at, functionName: 'getResolver', args: [W.label] })]);
    if (!same(owner, S.account)) throw new Error('Connect the wallet that owns ' + name + ', ' + owner + ', to finish it.');
    let pay = W.pay, contract = false;
    if (/^0x/.test(pay)) contract = EX.isContract(await S.pub.getCode({ address: pay }));
    if (W.page && !W.id) {
      say('mx-msg', 'Storing the page of ' + name + ' on Arweave…');
      try { W.id = await EX.store(EX.page({ name, owner: getAddress(owner), pay: pay === 'none' ? '' : pay === 'owner' ? getAddress(owner) : pay, network: S.C.network, registry: S.C.registry, at: new Date().toISOString().slice(0, 10) }), name); keep(W); step('Stored on Arweave: ' + W.id + '.'); }
      catch (e) { failed(e); trouble = 'The page could not be stored (' + why(e) + '). '; }
    }
    const data = EX.records(name, { page: W.id || '', pay }, contract);
    if (data) {
      const what = [W.id && 'its page', pay !== 'owner' && 'its payment address'].filter(Boolean).join(' and ');
      await send({ to: resolver, data }, 'mx-msg', 'write ' + what + ' to ' + name, { kind: 'records', name, target: resolver, note: [W.id && 'page ar://' + W.id, pay !== 'owner' && 'payments: ' + pay].filter(Boolean).join('; ') });
      if (pay !== 'owner') { const now = await addressOf(name); if (pay === 'none' ? now : !same(now, pay)) throw new Error('The transaction went through, but ENS still answers ' + (now || 'no address') + '. Look the name up in a moment.'); step('ENS: ' + name + (now ? ' is paid at ' + now + '.' : ' has no payment address.')); }
    }
    if (trouble) { keep({ ...W, pay: 'owner' }); say('mx-msg', trouble + (data ? 'The payment address is written. ' : '') + 'The name is yours. Press Finish to try the page again.', true); }
    else { keep(null); say('mx-msg', name + ' is finished. ' + (pay === 'owner' ? '' : pay === 'none' ? 'It has no payment address. ' : 'Payments go to ' + pay + '. ')); if (W.id) $('mx-msg').append(Object.assign(document.createElement('a'), { href: 'https://' + EX.TURBO.gateway + '/' + W.id, target: '_blank', rel: 'noopener', textContent: 'Its permanent page' }), ' (it can take a minute to appear)'); }
  } catch (e) { failed(e); say('mx-msg', name + ' is yours, but not finished: ' + why(e), true); }
  S.busy = false; drawMint();
}

/** the owner of an ordinary name pays the fee and the service fee, exactly, and mindx.eth's right to remove it is gone for good */
async function makeSovereign() {
  const l = labelOf($('mx-label').value), q = S.q; if (S.busy || !q || q.label !== l || !q.mine || !q.fee) return;
  S.busy = true; drawMint();
  try {
    await ready();
    const fee1 = await service(true), due = q.fee + fee1, bal = await S.pub.getBalance({ address: S.account });
    if (bal < due) throw new Error('This wallet holds ' + Number(formatUnits(bal, 18)).toFixed(6) + ' ETH on Ethereum. The fee is ' + formatEther(due) + ' ETH, plus gas.');
    await send({ to: S.C.registrar, data: encodeFunctionData({ abi: MINT, functionName: 'makeSovereign', args: [l] }), value: due }, 'mx-msg', 'make ' + l + '.mindx.eth sovereign for ' + formatEther(due) + ' ETH: ' + formatEther(fee1) + ' ETH is the service fee to bankon.eth', { kind: 'sovereign', name: l + '.mindx.eth', target: S.account, note: 'fee ' + formatEther(q.fee) + ' ETH paid to the minter ' + S.C.registrar + '; service fee ' + formatEther(fee1) + ' ETH held for bankon.eth' });
    if (!(await S.pub.readContract({ address: S.C.registrar, abi: MINT, functionName: 'isSovereign', args: [l] }))) throw new Error('The transaction went through, but the chain does not show the name as sovereign yet. Look it up in a moment.');
    say('mx-msg', l + '.mindx.eth is sovereign. Only you can remove, change or move it.');
  } catch (e) { failed(e); say('mx-msg', why(e), true); }
  S.busy = false; await quote(); refeed();
}

/* ---------- the agent under a name ---------- */
async function record(name, key) {
  const [out] = await S.pub.readContract({ address: S.C.universalResolver, abi: UR, functionName: 'resolve', args: [dnsName(name), encodeFunctionData({ abi: RES, functionName: 'text', args: [namehash(name), key] })] });
  return out && out !== '0x' ? decodeFunctionResult({ abi: RES, functionName: 'text', data: out }) : '';
}
function link(id, page, params) { const q = new URLSearchParams(params).toString(); $(id).href = page + (q ? '?' + q : ''); }
function mark(n, ok, word) { tag('mx-t' + n, word || (ok ? 'done' : 'not yet'), ok ? 'ok' : ''); $('mx-s' + n).classList.toggle('done', !!ok); }

async function flow() {
  const l = labelOf($('mx-name').value), mine = ++S.m; S.flow = null; $('mx-name').dataset.held = '';
  // the numbers this tab already made for the name (flow.js), until the name's own records say more
  const kept = (l && window.ApFlow && window.ApFlow.known(l)) || {}; if (S.of !== l) { S.of = l; S.told = null; $('mx-inft').value = kept.inft || ''; $('mx-agent').value = kept.agent || ''; $('mx-thot1').value = kept.first || ''; $('mx-thot2').value = kept.last || ''; }   // only for another name: numbers typed for this one stay when it is read again
  you(); await steps(mine);
  if (!l) return say('mx-name-line', 'Type a name to see its agent.');
  if (!validLabel(l)) return say('mx-name-line', 'That is not a name under mindx.eth.', true);
  if (!S.live) return;
  if (!S.live.attached) return say('mx-name-line', 'Names under mindx.eth are not open yet, so no name can be read. You can still mint the iNFT and the THOTs, and save them to the name later.');
  say('mx-name-line', 'Reading…');
  try {
    const name = l + '.mindx.eth', R = { address: S.C.registry, abi: ETH };
    const [owner, resolver] = await Promise.all([S.pub.readContract({ ...R, functionName: 'findOwner', args: [l] }), S.pub.readContract({ ...R, functionName: 'getResolver', args: [l] })]);
    if (mine !== S.m) return;
    if (same(owner, ZERO)) return say('mx-name-line', name + ' is not minted yet.');
    const was = {}; for (const [k, key] of Object.entries(KEYS)) was[k] = await record(name, key);
    if (mine !== S.m) return;
    S.flow = { label: l, name, owner, resolver, was }; you();
    const A = S.C.agent, i = uncaip(was.inft, A.inft), g = A.identity ? uncaip(was.agent, A.identity) : null, a = uncaip(was.first, A.thot), b = uncaip(was.last, A.thot);
    const first = S.told !== l; S.told = l; for (const [f, v] of [['mx-inft', i], ['mx-agent', g], ['mx-thot1', a], ['mx-thot2', b]]) if (v && (first || !$(f).value.trim())) $(f).value = v;
    const odd = ['inft', 'agent', 'first', 'last'].filter((k) => was[k] && !{ inft: i, agent: g, first: a, last: b }[k]);
    say('mx-name-line', name + ' is held by ' + owner + '.' + (odd.length ? ' It also records something this page does not know: ' + odd.map((k) => was[k]).join(', ') + '.' : ''));
    await steps(mine);
  } catch (e) { if (mine === S.m) say('mx-name-line', 'The name could not be read (' + why(e) + '). Try again in a moment.', true); }
}

async function steps(mine = ++S.m) {
  const A = S.C.agent, l = labelOf($('mx-name').value), name = validLabel(l) ? l + '.mindx.eth' : 'yourname.mindx.eth', P = S.agent;
  const ids = { inft: tokenId($('mx-inft').value), agent: tokenId($('mx-agent').value), first: tokenId($('mx-thot1').value), last: tokenId($('mx-thot2').value) }, F = { ids, ok: {} }; S.found = null;
  const text = name + ' begins.' + (ids.inft ? ' iNFT #' + ids.inft + ' on ' + A.network + '.' : '');
  $('mx-text1').textContent = text; $('mx-parent').textContent = "the first THOT's root appears here";
  for (const n of [1, 2, 3, 4, 5]) { mark(n, false); say('mx-m' + n, ''); } $('mx-proof').hidden = true;   // 5 is the listing, shown second
  link('mx-a1', 'mint.html', validLabel(l) ? { name } : {});   // the persona is written on the mint page (templates.js)
  link('mx-a2', 'thot.html', { text }); link('mx-a3', 'dnft.html', ids.inft ? { id: String(ids.inft) } : {}); link('mx-a4', 'thot.html', S.found && S.found.root ? { text: name + ', its state now.', parent: S.found.root } : { text: name + ', its state now.' });
  drawSave();
  const read = async (address, abi, functionName, args) => { try { return await P.readContract({ address, abi, functionName, args }); } catch (e) { if (reverted(e)) return null; throw e; } };
  const down = (n, e) => { mark(n, false, 'could not read'); say('mx-m' + n, A.network + ' could not be read (' + why(e) + ').', true); };
  let owner = null, account = null;
  if (ids.inft) try {
    owner = await read(A.inft, INFT, 'ownerOf', [ids.inft]); if (mine !== S.m) return;
    if (!owner) say('mx-m1', 'There is no iNFT #' + ids.inft + '.', true);
    else {
      account = await read(A.evolution, EVO, 'accountOf', [ids.inft]); if (mine !== S.m) return;
      const yours = !S.flow || same(owner, S.flow.owner);   // the name and the agent must be in one hand for a step to count
      F.ok.inft = yours; mark(1, yours, yours ? '' : 'another holder'); say('mx-m1', 'iNFT #' + ids.inft + ' is held by ' + owner + (yours ? '.' : ', not by the holder of ' + name + '.'), !yours);
      const dn = await read(A.dnft, INFT, 'ownerOf', [ids.inft]); if (mine !== S.m) return;
      if (dn) { const v = await read(A.evolution, EVO, 'versionCount', [ids.inft]); if (mine !== S.m) return; mark(3, yours, yours ? '' : 'another holder'); say('mx-m3', 'dNFT #' + ids.inft + ' is there, ' + (v ? 'on version ' + v : 'on the genesis state: no version recorded yet') + '.'); }
      else say('mx-m3', 'Not minted yet. Anyone may mint it for the iNFT, once.');
    }
  } catch (e) { if (mine !== S.m) return; down(1, e); }
  // the listing (ERC-8004): it counts when the entry is held by the agent's own account, or by the agent's holder
  if (ids.agent && A.identity) try {
    const by = await read(A.identity, INFT, 'ownerOf', [ids.agent]); if (mine !== S.m) return;
    if (!by) say('mx-m5', 'There is no agentId ' + ids.agent + ' in the list.', true);
    else if (!owner) { mark(5, false, 'needs the iNFT'); say('mx-m5', 'agentId ' + ids.agent + ' is held by ' + by + '. Put the iNFT in step 1 to check it is this agent\'s.'); }
    if (by && owner && (same(by, account) || same(by, owner))) {   // what the listed file says its name is: the agent's own claim
      F.listedBy = same(by, account) ? 'account' : 'holder';
      const uri = await read(A.identity, LIST, 'tokenURI', [ids.agent]); if (mine !== S.m) return;
      const m = /^data:application\/json;base64,([A-Za-z0-9+/=]+)$/.exec(uri || '');
      if (!m) F.file = uri ? 'elsewhere' : 'none';
      else try { const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); const e = (Array.isArray(j.services) ? j.services : []).find((x) => x && x.name === 'ENS'); F.file = 'read'; F.fileName = e && typeof e.endpoint === 'string' ? e.endpoint.toLowerCase() : ''; } catch (x) { F.file = 'broken'; }
    }
    if (!by || !owner) { /* said above */ }
    else if (same(by, account)) { F.ok.agent = F.ok.inft; mark(5, F.ok.inft, F.ok.inft ? '' : 'another holder'); say('mx-m5', 'agentId ' + ids.agent + ' is held by the agent\'s own account, ' + account + '. It goes wherever the iNFT goes.'); }
    else if (same(by, owner)) { F.ok.agent = F.ok.inft; mark(5, F.ok.inft, F.ok.inft ? '' : 'another holder'); say('mx-m5', 'agentId ' + ids.agent + ' is held by the holder\'s wallet, not by the agent\'s account: it stays behind if the iNFT is sold.'); }
    else { mark(5, false, 'another holder'); say('mx-m5', 'agentId ' + ids.agent + ' is held by ' + by + ', which is neither this agent\'s account nor its holder.', true); }
  } catch (e) { if (mine !== S.m) return; down(5, e); }
  const memory = async (n, id) => {
    const m = await read(A.thot, THOT, 'referenceOf', [id]); if (mine !== S.m) return null;
    if (!m) { say('mx-m' + n, 'There is no THOT with that id.', true); return null; }
    const by = m.author; if (owner && ![owner, account].some((x) => same(x, by))) { mark(n, false, 'another author'); say('mx-m' + n, 'That THOT was written by ' + by + ', not by this agent or its holder.', true); return null; }
    return m;
  };
  let root = null;
  if (ids.first) try { const m = await memory(2, ids.first); if (mine !== S.m) return; if (m) { root = m.hash; F.ok.first = !!owner; mark(2, !!owner, owner ? '' : 'needs the iNFT'); $('mx-parent').textContent = root; say('mx-m2', 'Written by ' + m.author + ' on ' + new Date(Number(m.timestamp) * 1000).toISOString().slice(0, 10) + '.'); } } catch (e) { if (mine !== S.m) return; down(2, e); }
  if (ids.last) try { const m = await memory(4, ids.last); if (mine !== S.m) return; if (m) { const child = !!root && m.parentId === ids.first; F.ok.last = child && !!owner; mark(4, F.ok.last, child ? '' : 'not linked'); say('mx-m4', child ? 'Its parent is the first THOT.' : root ? 'Its parent root is not the first THOT: the chain of memory is broken here.' : 'The first THOT is needed to check its parent.', !child); } } catch (e) { if (mine !== S.m) return; down(4, e); }
  F.root = root; S.found = F; drawSave(); drawProof(name);
  if (root) link('mx-a4', 'thot.html', { text: name + ', its state now.', parent: root });   // the second THOT opens with its parent filled in
}
/* Confirmed both ways. Anyone can write any name into a file they list; only the holder of a name can write its
 * records. So an agent is this name's agent only when the two point at each other: the name names the iNFT and the
 * listing, the listing is held by the iNFT's own account, and the listed file names the name. Every line is a read
 * from the chains; nothing here is taken on anybody's word. */
function drawProof(name) {
  const box = $('mx-proof'), F = S.found, W = S.flow, A = S.C.agent; if (!F || !F.ids.inft || !F.ids.agent || !A.identity) { box.hidden = true; return; }
  const minted = !!W, rows = [
    ['The name names the iNFT', minted && uncaip(W.was.inft, A.inft) === F.ids.inft, !minted ? name + ' is not minted yet' : 'not yet: “Save to the name” writes it'],
    ['The iNFT\'s own account holds the listing', F.listedBy === 'account', F.listedBy === 'holder' ? 'the holder\'s wallet holds it, so it stays behind if the iNFT is sold' : 'the listing is not this agent\'s'],
    ['The listed file names the name', F.file === 'read' && F.fileName === name, F.file === 'read' ? (F.fileName ? 'the file says ' + F.fileName : 'the file names no ENS name') : F.file === 'elsewhere' ? 'the file is kept off the chain and is not read here' : !F.listedBy ? 'not read, because the listing is not this agent\'s' : 'the file could not be read'],
    ['The name names the listing', minted && uncaip(W.was.agent, A.identity) === F.ids.agent, !minted ? name + ' is not minted yet' : 'not yet: “Save to the name” writes it'],
  ], yes = rows.filter((r) => r[1]).length, claim = rows[1][1] && rows[2][1];
  const h = document.createElement('h3'), t = document.createElement('span'); t.className = 'tag' + (yes === 4 ? ' ok' : ''); t.textContent = yes === 4 ? 'confirmed both ways' : yes + ' of 4';
  h.append('Is this the agent of ' + name + '? ', t);
  const ul = document.createElement('ul'); for (const [what, ok, why] of rows) { const li = document.createElement('li'); li.dataset.ok = ok ? '1' : '0'; li.textContent = what + (ok ? '' : ': ' + why); ul.append(li); }
  const p = document.createElement('p'); p.className = 'tool-msg';
  p.textContent = yes === 4 ? 'Yes. The name and the agent point at each other, and the listing goes wherever the iNFT goes.' : claim ? 'The agent says it is ' + name + '. The name has not said so back, and only its holder can.' : 'Not confirmed. A name written in a listing proves nothing by itself.';
  box.replaceChildren(h, ul, p); box.hidden = false;
}
const typed = () => ({ inft: $('mx-inft').value.trim(), agent: $('mx-agent').value.trim(), first: $('mx-thot1').value.trim(), last: $('mx-thot2').value.trim() });
function changes() {   // only what the chain confirmed, and only what differs from the name's records
  const F = S.found, W = S.flow; if (!F || !W) return [];
  const A = S.C.agent, at = { inft: A.inft, agent: A.identity, first: A.thot, last: A.thot };
  return Object.keys(KEYS).filter((k) => F.ok[k] && W.was[k] !== caip(at[k], F.ids[k])).map((k) => [KEYS[k], caip(at[k], F.ids[k])]);
}
function drawSave() {
  const W = S.flow, c = changes(), mine = W && same(W.owner, S.account), b = $('mx-save');
  b.disabled = S.busy || !c.length || !mine; b.textContent = W ? 'Save to ' + W.name : 'Save to the name';
  if (!S.busy) say('mx-save-msg', !W ? '' : !c.length ? (Object.values(typed()).some(Boolean) && Object.values(W.was).some(Boolean) ? 'The name already records this.' : '') : !S.account ? 'Connect the wallet that holds ' + W.name + ' to save.' : !mine ? 'Only the holder of ' + W.name + ' can write its records.' : c.length + (c.length === 1 ? ' record' : ' records') + ' to write, in one transaction on Ethereum.');
}
async function save() {
  const W = S.flow, c = changes(); if (S.busy || !W || !c.length) return;
  S.busy = true; drawSave(); let ok = false;
  try {
    const dns = dnsName(W.name), calls = c.map(([k, v]) => encodeFunctionData({ abi: RES, functionName: 'setText', args: [dns, k, v] }));
    await send({ to: W.resolver, data: encodeFunctionData({ abi: RES, functionName: 'multicall', args: [calls] }) }, 'mx-save-msg', 'write ' + c.length + (c.length === 1 ? ' record' : ' records') + ' to ' + W.name, { kind: 'records', name: W.name, target: W.resolver, note: c.map(([k, v]) => k + ' = ' + v).join('; ') });
    for (const [k, v] of c) if ((await record(W.name, k)) !== v) throw new Error('The transaction went through, but ENS does not show the records yet. Read the name again in a moment.');
    step('ENS shows the records on ' + W.name + '.'); ok = true;
  } catch (e) { failed(e); S.busy = false; drawSave(); say('mx-save-msg', why(e), true); return; }
  S.busy = false; await flow(); if (ok) say('mx-save-msg', 'Saved. Anyone who has ' + W.name + ' can now find its agent.');
}

/* ---------- start ---------- */
async function start() {
  const over = (() => { try { return JSON.parse(localStorage.getItem('mindxNames') || '{}'); } catch (e) { return {}; } })();
  S.local = !!over.rpc; try { const [L, P] = await Promise.all([import('../mindx-ledger.js?v=1b5e9ff5c7'), import('../pai-oracle.js?v=e91bbdf0d0')]); LEDGER = L; L.use(P); const draw = () => L.render($('nl-rows'), $('nl-total')); window.addEventListener('mindx-ledger', draw); draw(); $('nl-csv').addEventListener('click', () => L.download('csv')); $('nl-json').addEventListener('click', () => L.download('json')); } catch (e) { $('nl-total').textContent = 'The ledger could not be loaded. Transactions made now are not listed here; the chain has them.'; }
  S.C = await (await fetch('mindx-names.json?v=' + CONFIG)).json();
  S.pub = createPublicClient({ transport: http(over.rpc || S.C.rpc, { timeout: 20000 }) }); S.agent = createPublicClient({ transport: http(over.agentRpc || S.C.agent.rpc, { timeout: 25000 }) });
  const later = (f, ms = 450) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
  $('mx-label').addEventListener('input', () => { S.q = null; S.n++; drawMint(); }); $('mx-label').addEventListener('input', later(quote)); $('mx-go').addEventListener('click', () => (S.away ? toHome(false) : mint())); $('mx-sov').addEventListener('change', drawMint); $('mx-sov-go').addEventListener('click', makeSovereign); $('mx-store').addEventListener('change', () => drawMint()); $('mx-pay').addEventListener('change', readPayee); $('mx-payee').addEventListener('input', () => { S.p++; S.pay = { ok: false, wait: true, say: 'Reading…' }; drawMint(); }); $('mx-payee').addEventListener('input', later(readPayee)); $('mx-finish').addEventListener('click', finish);
  try { S.lefts = JSON.parse(localStorage.getItem(LEFT) || '[]').filter(leftOk); S.left = S.lefts[0] || null; } catch (e) { S.lefts = []; } readPayee(); $('mx-ask').addEventListener('click', ask);
  SET.start({ pub: S.pub, agent: S.agent, registrar: S.C.registrar, changed: () => drawMint(), mine: () => !!S.flow && same(S.flow.owner, S.account) && S.flow.label === (labelOf($('mx-label').value) || S.flow.label), names: async () => { if (!S.live || !S.live.attached) return []; const l = [...new Set((await logs()).filter((x) => x.topics[0] === T_REG).map((x) => body('registered', x)[0]))]; return S.whole ? l : null; } });
  service().then((f) => { S.service = f; drawMint(); }, () => {});
  $('mx-name').addEventListener('input', later(flow));
  for (const id of ['mx-inft', 'mx-agent', 'mx-thot1', 'mx-thot2']) { $(id).addEventListener('input', () => { S.found = null; drawSave(); }); $(id).addEventListener('input', later(() => steps())); }
  $('mx-connect').addEventListener('click', () => connect().then(() => say('mx-msg', ''), (e) => say('mx-msg', e.closed ? '' : why(e), true))); $('mx-save').addEventListener('click', save);
  for (const id of ['mx-i-label', 'mx-i-owner']) { $(id).addEventListener('input', () => { S.issueTo = null; S.i++; drawIssue(); }); $(id).addEventListener('input', later(checkIssue)); } $('mx-i-go').addEventListener('click', () => mindxGo()); $('mx-i-rm').addEventListener('click', removeName);
  const copy = (b, c) => $(b).addEventListener('click', () => navigator.clipboard && navigator.clipboard.writeText($(c).textContent)); copy('mx-copy1', 'mx-text1'); copy('mx-copy2', 'mx-parent');
  document.addEventListener('aplogin', (e) => { const d = e.detail; if (d && d.evm && d.provider) use(d.provider, d.via); if (d && d.evm) setAccount(d.evm); else you(); drawIssue(); drawReqs(); if (S.after && session() && labelOf($('mx-label').value) === S.after) { S.after = null; if (window.APLogin.close) window.APLogin.close(); ask(); } });
  document.addEventListener('aplogout', () => { S.provider = null; setAccount(null); drawReqs(); });
  $('mx-wallet').addEventListener('click', () => { if (!S.account) return connect().catch((e) => say('mx-msg', why(e), !e.closed)); $('mx-panel').showPopover(); panel(); });
  $('mx-p-copy').addEventListener('click', () => { const b = $('mx-p-copy'); if (navigator.clipboard) navigator.clipboard.writeText(S.account).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); }, () => {}); });
  $('mx-p-switch').addEventListener('click', async () => { await toHome(false); panel(); }); $('mx-p-out').addEventListener('click', logout);
  $('mx-p-account').addEventListener('click', async () => { try { const a = await WP.accountsOf(provider()); setAccount(a[0]); panel(); } catch (e) { $('mx-p-line').textContent = why(e); } });
  $('mx-chain').addEventListener('click', () => toHome(false));
  const st = window.APLogin && window.APLogin.state && window.APLogin.state();
  if (st && st.evm) setAccount(st.evm); else { const w = WP.last(); if (w) w.provider.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0] && !S.account) { use(w.provider, w.info.name); setAccount(a[0]); } }).catch(() => {}); }
  const named = labelOf(new URLSearchParams(location.search).get('name')); if (validLabel(named)) { $('mx-name').value = named; $('mx-label').value = named; }
  try { await readLive(); } catch (e) { tag('mx-state', 'could not read', 'warn'); $('mx-mindx-line').textContent = 'Ethereum could not be read (' + why(e) + '). Reload to try again.'; }
  await reqs(); await Promise.all([quote(), flow(), refeed()]);
  setInterval(() => { if (!document.hidden && !S.busy) readLive().then(refeed).then(reqs).catch(() => {}); }, 20000);
}
const CONFIG = '55ac1c7a04';
if (typeof document !== 'undefined' && $('mx-form')) start();
