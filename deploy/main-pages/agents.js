/* agents.js: each agent's path from name to knowledge, read live. For every agent in agents.json it asks Ethereum for
 * the mindx.eth name and its records, Base for the iNFT, its account, its versions and its THOT, and the published list
 * of overlord names for its permanent page. Each step shows the chain's answer and who signs it.
 * The simple steps are done here: issue the name, open the account, and join the name to its agent (its iNFT record,
 * its Base address and its page, in one transaction). A connected wallet is offered, one at a time, the steps it can
 * sign across all the agents. Each is tried as a free call first. The other steps open their tool, filled in. */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, concat, stringToHex, toHex, getAddress } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
import { hashToText, hashFromText } from './manage.js?v=d297fa1e16';
import * as WH from './wallet-home.js?v=a417cf16b9';
const $ = (id) => document.getElementById(id), el = (t, x, a) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const k in (a || {})) e.setAttribute(k, a[k]); return e; };
const ZERO = '0x0000000000000000000000000000000000000000', short = (a) => a.slice(0, 6) + '\u2026' + a.slice(-4);
const REG = parseAbi(['function findOwner(string label) view returns (address)']);
const NAMES = parseAbi(['function isSovereign(string label) view returns (bool)']);
const RES = parseAbi(['function text(bytes32 node, string key) view returns (string)', 'function contenthash(bytes32 node) view returns (bytes)', 'function addr(bytes32 node) view returns (address)', 'function addr(bytes32 node, uint256 coinType) view returns (bytes)']);
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const DN = parseAbi(['function mint(uint256 tokenId)', 'function ownerOf(uint256 tokenId) view returns (address)']);
const AT = parseAbi(['struct Attribute { uint8 kind; address source; uint256 id; uint40 setAt; address setBy; bytes value; }', 'function get(uint256 tokenId, string key) view returns (bool counts, Attribute a, bytes current)']);
const ROOT = parseAbi(['function isRootUsed(bytes32 root) view returns (bool)', 'function hashIndex(bytes32 hash) view returns (uint256)', 'function ownerOf(uint256 id) view returns (address)']);
const RAW = 'https://raw.githubusercontent.com/', HF = 'https://huggingface.co/';
const NFT = parseAbi(['function ownerOf(uint256 tokenId) view returns (address)', 'function balanceOf(address owner) view returns (uint256)']);
const WR = parseAbi(['function issue(string label, address owner) returns (uint256, address)', 'function holder() view returns (address)', 'function getResolver(string label) view returns (address)',
  'function createAccount(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) returns (address)',
  'function setAddress(bytes name, uint256 coinType, bytes value)', 'function setText(bytes name, string key, string value)', 'function setContenthash(bytes name, bytes hash)', 'function multicall(bytes[] data) returns (bytes[])']);
const BASE_COIN = 2147492101n, SALT0 = '0x' + '0'.repeat(64), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
/** the three changes this page makes itself, as { chain, to, data }: kept apart so they can be rehearsed without a browser */
export const actions = {
  issue: (registrar, label, owner) => ({ chain: 1, to: registrar, data: encodeFunctionData({ abi: WR, functionName: 'issue', args: [label, owner] }) }),
  dnft: (D, id) => ({ chain: 8453, to: D.dNFTEvolution, data: encodeFunctionData({ abi: DN, functionName: 'mint', args: [id] }) }),
  open: (D, id) => ({ chain: 8453, to: D.ERC6551Registry, data: encodeFunctionData({ abi: WR, functionName: 'createAccount', args: [D.iNFTAccount, SALT0, 8453n, D.iNFT_7857, id] }) }),
  /** one transaction on the name's resolver: only the records that are missing */
  join: (resolver, name, w) => { const d = dns(name), c = [];
    for (const [k, v] of Object.entries(w.texts || {})) if (v) c.push(encodeFunctionData({ abi: WR, functionName: 'setText', args: [d, k, v] }));
    if (w.first) c.push(encodeFunctionData({ abi: WR, functionName: 'setText', args: [d, 'agenticplace.thot.genesis', w.first] }));
    if (w.inft) c.push(encodeFunctionData({ abi: WR, functionName: 'setText', args: [d, 'agenticplace.inft', w.inft] }));
    if (w.base) c.push(encodeFunctionData({ abi: WR, functionName: 'setAddress', args: [d, BASE_COIN, w.base] }));
    if (w.page) c.push(encodeFunctionData({ abi: WR, functionName: 'setContenthash', args: [d, hashFromText(w.page)] }));
    return { chain: 1, to: resolver, data: encodeFunctionData({ abi: WR, functionName: 'multicall', args: [c] }), count: c.length }; }
};
const ACC = parseAbi(['function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) view returns (address)']);
const EVO = parseAbi(['function versionCount(uint256 tokenId) view returns (uint256)', 'function current(uint256 tokenId) view returns (uint256 version, bytes32 contentRoot, string storageURI, bytes32 sealedKeyHash, bool keyCurrent)']);
const dns = (n) => concat([...n.split('.').map((l) => concat([toHex(l.length, { size: 1 }), stringToHex(l)])), '0x00']);
const namehash = (n) => n.split('.').reverse().reduce((h, l) => keccak256(concat([h, keccak256(stringToHex(l))])), '0x' + '0'.repeat(64));
const q = (o) => { const s = new URLSearchParams(o).toString(); return s ? '?' + s : ''; };

const S = { account: null, busy: false, queue: [] };
// Each step has its own signer, and they are often different wallets: the name's holder on Ethereum, the iNFT's holder
// on Base. wallet-home.js finds the wallet that holds the address a step needs among those the browser announces, or
// opens the chooser, and puts it on the step's chain.
let held = null;
const provider = () => held || null;
function use(p) { if (p !== held && p.on) p.on('accountsChanged', (x) => { if (p === held) { S.account = x && x[0] ? getAddress(x[0]) : null; drawQueue(); } }); held = p; return p; }
async function connect(as) {
  const w = use((as && await WH.find(as, null)) || await WH.wallet(as || S.account, null));
  let a = await w.request({ method: 'eth_requestAccounts' }); if (!a || !a[0]) throw new Error('The wallet gave no account.');
  if (as && !same(a[0], as)) { try { const hit = (await WH.accounts(w)).find((x) => same(x, as)); if (hit) a = [hit]; } catch (e) { /* declined: the caller says which account is needed */ } }
  S.account = getAddress(a[0]); return S.account;
}
const why = (e) => e && e.code === 4001 ? 'You declined it in the wallet. Nothing was sent.' : (e && (e.shortMessage || e.message)) || 'It did not go through.';
/** try it for free, move the wallet to the step's chain, send, and wait for the receipt */
async function send(step, at) {
  if (S.busy) return false; S.busy = true; drawQueue();
  const say = (x, k) => { at.textContent = x; at.className = 'tool-msg' + (k ? ' ' + k : ''); };
  try {
    if (!S.account || (step.by && !same(S.account, step.by)) || !held) await connect(step.by || null);
    if (!step.can(S.account)) throw new Error('This step is signed by ' + short(step.by) + '. The wallet answered as ' + short(S.account) + '. Choose that account in your wallet, then press again. Nothing was sent.');
    const tx = step.act(), pub = S.clients[tx.chain], net = tx.chain === 1 ? 'Ethereum' : 'Base';
    say('Trying it for free first\u2026');
    try { await pub.call({ account: S.account, to: tx.to, data: tx.data }); } catch (e) { throw new Error(net + ' refuses this for ' + short(S.account) + ': ' + (e.shortMessage || e.message) + ' Nothing was sent.'); }
    const w = provider();
    if ((await WH.chainOf(w)) !== tx.chain) { say('Confirm the switch to ' + net + ' in your wallet\u2026'); await WH.home(w, tx.chain); }
    say('Confirm in your wallet: ' + step.words + '.');
    const hash = await w.request({ method: 'eth_sendTransaction', params: [{ from: S.account, to: tx.to, data: tx.data }] });
    say('Sent. Waiting for ' + net + '\u2026'); let rc = null;
    for (let i = 0; i < 120 && !rc; i++) { await new Promise((r) => setTimeout(r, 2500)); rc = await pub.getTransactionReceipt({ hash }).catch(() => null); }
    if (!rc) throw new Error('No receipt yet. Look it up: ' + S.explorer[tx.chain] + '/tx/' + hash);
    if (rc.status !== 'success' && rc.status !== '0x1') throw new Error('The transaction was reverted: ' + S.explorer[tx.chain] + '/tx/' + hash);
    S.last = { words: step.words, href: S.explorer[tx.chain] + '/tx/' + hash };
    S.busy = false; await main(); return true;
  } catch (e) { say(why(e), 'bad'); S.busy = false; drawQueue(); return false; }
}
/** the steps the connected wallet can sign now, across every agent, in order: one button works through them */
function drawQueue() {
  const box = $('ag-queue'); if (!box) return; box.textContent = '';
  const p = el('p', null, { class: 'tool-msg' }), mine = S.account ? S.queue.filter((s) => s.can(S.account)) : [];
  if (S.last) { const d = el('p', null, { class: 'tool-msg ok' }); d.append(el('a', '\u2713 Done: ' + S.last.words + '. The transaction', { href: S.last.href, target: '_blank', rel: 'noopener' })); box.append(d); }
  if (!S.account) { p.append(S.queue.length + (S.queue.length === 1 ? ' step' : ' steps') + ' can be signed on this page. '); const b = el('button', 'Connect wallet', { type: 'button', class: 'cta' }); b.addEventListener('click', async () => { try { await connect(); drawQueue(); } catch (e) { p.textContent = why(e); } }); p.append(b); box.append(p); return; }
  p.append('Your wallet: ' + short(S.account) + '. ');
  const others = [...new Set(S.queue.filter((s) => s.by && !s.can(S.account)).map((s) => s.by.toLowerCase()))];
  const swap = () => { if (!others.length) return; const o = el('p', (mine.length ? 'Other steps are' : 'They are') + ' signed by another address: ', { class: 'tool-msg' });
    for (const a of others) { const n = S.queue.filter((s) => s.by && same(s.by, a)).length, b = el('button', 'Sign in as ' + short(getAddress(a)) + ' (' + n + (n === 1 ? ' step)' : ' steps)'), { type: 'button' }); b.addEventListener('click', async () => { try { await connect(getAddress(a)); drawQueue(); } catch (e) { o.textContent = e && e.closed ? '' : why(e); } }); o.append(b, ' '); } box.append(o); };
  if (!mine.length) { p.append(S.queue.length ? 'It cannot sign any of the ' + S.queue.length + ' steps waiting on this page: each row below says who signs it.' : 'Nothing is waiting to be signed on this page.'); box.append(p); swap(); return; }
  p.append(mine.length + (mine.length === 1 ? ' step' : ' steps') + ' for this wallet. Next: ');
  const at = el('p', null, { class: 'tool-msg', role: 'status', 'aria-live': 'polite' }), b = el('button', mine[0].words + ' \u2192', { type: 'button', class: 'cta' }); b.disabled = S.busy;
  b.addEventListener('click', () => send(mine[0], at)); p.append(b, ' on ' + (mine[0].chain === 1 ? 'Ethereum' : 'Base') + '.'); box.append(p, at);
  if (mine.length > 1) box.append(el('p', 'Then: ' + mine.slice(1, 6).map((s) => s.words).join('; ') + (mine.length > 6 ? '; and ' + (mine.length - 6) + ' more' : '') + '.', { class: 'tool-msg' }));
  swap();
}

async function main() {
  const [A, M, N, CH, AR] = await Promise.all(['agents.json', 'manage.json', 'mindx-names.json', 'chains.json', '../arns-records.json'].map((f) => fetch(f).then((r) => r.json())));
  const D = CH.inft['8453'], eth = createPublicClient({ transport: http(M.rpc, { batch: true }) }), base = createPublicClient({ transport: http(D.rpc, { batch: true }) });
  S.clients = { 1: eth, 8453: base }; S.explorer = { 1: N.explorer || 'https://etherscan.io', 8453: D.explorer }; S.queue = [];
  const parentHolder = await eth.readContract({ address: N.registrar, abi: WR, functionName: 'holder' }).catch(() => null);
  const soft = (p) => p.then((v) => v, () => null);
  const rec = async (name, fn, args) => { try { const [out] = await eth.readContract({ address: M.universalResolver, abi: UR, functionName: 'resolve', args: [dns(name), encodeFunctionData({ abi: RES, functionName: fn, args })] }); return decodeFunctionResult({ abi: RES, functionName: fn, args, data: out }); } catch (e) { return null; } };
  const under = ((AR.names && AR.names[A.arns]) || AR).records || {}, asOf = (AR.readAt || '').slice(0, 10);
  const U = new URLSearchParams(location.search); let one = (U.get('label') || U.get('name') || '').trim().toLowerCase().replace(/\.mindx\.eth$/, ''), num = (U.get('inft') || U.get('id') || '').trim(), filled = '';
  // one of the two is enough: the name carries its iNFT's number (agenticplace.inft), and the iNFT carries its name (the attribute "name")
  if (/^[a-z0-9-]{1,63}$/.test(one) && !/^\d+$/.test(num)) { const r = await rec(one + '.' + A.parent, 'text', [namehash(one + '.' + A.parent), 'agenticplace.inft']), m = /\/(\d+)$/.exec(r || ''); if (m) { num = m[1]; filled = 'iNFT #' + num + ' was read from the name.'; } else filled = one + '.' + A.parent + ' does not carry an iNFT number yet. Give the number too.'; }
  else if (/^\d+$/.test(num) && !one) { const g = await soft(base.readContract({ address: D.iNFTAttributes, abi: AT, functionName: 'get', args: [BigInt(num), 'name'] })); let n = ''; try { n = g ? new TextDecoder().decode(Uint8Array.from((g[2].slice(2).match(/../g) || []).map((x) => parseInt(x, 16)))).trim().toLowerCase() : ''; } catch (e) { n = ''; }
    const m = /^([a-z0-9-]{1,63})\.mindx\.eth$/.exec(n); if (m) { one = m[1]; filled = one + '.' + A.parent + ' was read from the iNFT.'; } else filled = 'iNFT #' + num + ' does not carry a name yet. Give the name too.'; }
  const client = /^[a-z0-9-]{1,63}$/.test(one) && /^\d+$/.test(num);
  if ($('ag-a-label') && one) $('ag-a-label').value = one; if ($('ag-a-inft') && /^\d+$/.test(num)) $('ag-a-inft').value = num; if (filled && $('ag-msg')) $('ag-msg').textContent = filled;
  const list = client ? [{ label: one, inft: Number(num) }] : A.agents;
  if (client && $('ag-lead')) $('ag-lead').textContent = one + '.' + A.parent + ' and iNFT #' + num + ': the same path the first agents took, read from the chains.';
  const box = $('ag-list'); box.textContent = '';
  for (const a of list) {
    const name = a.label + '.' + A.parent, id = BigInt(a.inft), node = namehash(name), card = el('section', null, { class: 'tool-card' });
    card.append(el('h2', a.label)); const tb = el('tbody'); const t = el('table'); t.append(tb); card.append(t); const next = el('p', null, { class: 'tool-msg' }); card.append(next); box.append(card);
    const [owner, holder, account] = await Promise.all([soft(eth.readContract({ address: N.registry, abi: REG, functionName: 'findOwner', args: [a.label] })), soft(base.readContract({ address: D.iNFT_7857, abi: NFT, functionName: 'ownerOf', args: [id] })),
      soft(base.readContract({ address: D.ERC6551Registry, abi: ACC, functionName: 'account', args: [D.iNFTAccount, '0x' + '0'.repeat(64), 8453n, D.iNFT_7857, id] }))]);
    const named = !!owner && owner !== ZERO;
    const sovereign = named ? await soft(eth.readContract({ address: N.registrar, abi: NAMES, functionName: 'isSovereign', args: [a.label] })) : false;
    const [code, versions, thots, rInft, rFirst, rLast, hash] = await Promise.all([account ? soft(base.getCode({ address: account })) : null, soft(base.readContract({ address: D.iNFTEvolution, abi: EVO, functionName: 'versionCount', args: [id] })),
      holder ? soft(base.readContract({ address: D.THOT_v3, abi: NFT, functionName: 'balanceOf', args: [holder] })) : null,
      named ? rec(name, 'text', [node, 'agenticplace.inft']) : '', named ? rec(name, 'text', [node, 'agenticplace.thot.genesis']) : '', named ? rec(name, 'text', [node, 'agenticplace.thot.latest']) : '', named ? rec(name, 'contenthash', [node]) : null]);
    const onBase = named ? await rec(name, 'addr', [node, 2147492101n]) : null, led = !!account && !!onBase && onBase.toLowerCase() === account.toLowerCase();
    // the agent's published definition: its THOT manifest on GitHub, and the mirror on Hugging Face when there is one
    const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [man, mir] = await Promise.all([a.github && a.manifest ? get(RAW + a.github + '/HEAD/' + a.manifest) : null, a.hf && a.hfPath ? get(HF + a.hf + '/resolve/main/' + a.hfPath) : null]);
    const mRoot = man && man.identity && /^0x[0-9a-f]{64}$/i.test(man.identity.contentRoot || '') ? man.identity.contentRoot : '', mThot = man && man.identity && /^thot:[0-9a-f]{64}$/.test(man.identity.thot || '') ? '0x' + man.identity.thot.slice(5) : '';
    const rootUsed = mRoot ? await soft(base.readContract({ address: D.iNFT_7857, abi: ROOT, functionName: 'isRootUsed', args: [mRoot] })) : null, now = mRoot && versions ? await soft(base.readContract({ address: D.iNFTEvolution, abi: EVO, functionName: 'current', args: [id] })) : null, isNow = !!now && same(now[1], mRoot), mirRoot = mir && mir.identity ? mir.identity.contentRoot : '';
    const [dHeld, listed, listedBy] = await Promise.all([soft(base.readContract({ address: D.dNFTEvolution, abi: DN, functionName: 'ownerOf', args: [id] })), account && D.identity ? soft(base.readContract({ address: D.identity, abi: NFT, functionName: 'balanceOf', args: [account] })) : null, holder && D.identity ? soft(base.readContract({ address: D.identity, abi: NFT, functionName: 'balanceOf', args: [holder] })) : null]);
    const [tAbout, tUrl, tAvatar] = named ? await Promise.all(['description', 'url', 'avatar'].map((k) => rec(name, 'text', [node, k]))) : ['', '', ''];
    const wantUrl = a.github ? 'https://github.com/' + a.github : '', wantAvatar = a.github && a.image ? RAW + a.github + '/HEAD/' + a.image : '';
    const resolver = named ? await soft(eth.readContract({ address: N.registry, abi: WR, functionName: 'getResolver', args: [a.label] })) : null;
    const host = a.label + '_' + A.arns + '.ar.io', live = await fetch('https://' + host + '/', { method: 'HEAD', cache: 'no-store' }).then((r) => (r.ok ? { id: r.headers.get('x-arns-resolved-id') || '' } : r.status === 404 ? { id: '' } : null)).catch(() => null);
    // its manifest's hash, when someone has anchored it: the first THOT, if the iNFT's holder holds it
    const tId = mThot ? await soft(base.readContract({ address: D.THOT_v3, abi: ROOT, functionName: 'hashIndex', args: [mThot] })) : null, tOwner = tId ? await soft(base.readContract({ address: D.THOT_v3, abi: ROOT, functionName: 'ownerOf', args: [tId] })) : null;
    const wantFirst = tId && holder && same(tOwner, holder) ? 'eip155:8453/erc721:' + D.THOT_v3 + '/' + tId : '';
    const wantInft = 'eip155:8453/erc721:' + D.iNFT_7857 + '/' + a.inft, uPage = live ? (live.id ? 'ar://' + live.id : '') : under[a.label] && under[a.label].transactionId ? 'ar://' + under[a.label].transactionId : '';
    const page = hashToText(hash || '0x'), opened = !!code && code !== '0x', u = live ? !!live.id : !!under[a.label], text1 = name + ' begins. iNFT #' + a.inft + ' on Base.';
    // the profile the name still lacks: read before the steps, which report it
    const texts = {}; if (named) { if (a.about && tAbout !== a.about) texts.description = a.about; if (wantUrl && tUrl !== wantUrl) texts.url = wantUrl; if (wantAvatar && tAvatar !== wantAvatar) texts.avatar = wantAvatar; }
    // [step, done, what the chain says, the tool that does it, the link's words, who signs]
    const steps = [
      ['Published definition', !!mRoot, man ? (mRoot ? 'generation ' + man.bundle.generation + ', ' + man.facets.length + ' parts, in ' + a.github + (mir ? (mirRoot === mRoot ? '; the copy on Hugging Face is the same' : '; the copy on Hugging Face differs') : '') : 'the manifest in ' + a.github + ' has no identity') : a.github ? 'the manifest could not be read from ' + a.github : 'no repository listed for it', a.github ? 'https://github.com/' + a.github : 'agents.json', a.github ? 'Its repository' : 'List one', 'its author, on GitHub'],
      ['iNFT is that definition', rootUsed === true || isNow, !mRoot ? 'needs the published definition' : isNow ? 'the manifest\u2019s root is version ' + now[0] + ', the latest recorded on Base' : rootUsed === true ? 'the manifest\u2019s root is the one minted on Base' : rootUsed === false ? 'the root of the published manifest is not on Base: it is neither the generation minted nor the latest version recorded, so publish that one, or record this one as a version' : 'Base could not be asked', a.github ? 'https://github.com/' + a.github + '/blob/HEAD/' + a.manifest : 'agents.json', 'Its manifest', 'its author, on GitHub'],
      ['ENS name', named, named ? name + ', held by ' + short(owner) : 'not issued; the label is kept for it', client ? 'index.html' + q({ name: a.label }) + '#mx-form' : 'index.html' + q({ issue: a.label, for: holder || '' }) + '#mx-issue', client ? 'Mint ' + name : 'Issue ' + name, client ? 'you, on Ethereum' : 'the holder of mindx.eth, on Ethereum'],
      ['Sovereign name', !!sovereign, sovereign ? 'nobody but its holder can remove, change or move it' : named ? 'ordinary: mindx.eth could still remove it' : 'needs the name first', 'index.html' + q({ name: a.label }) + '#mx-form', 'Make it sovereign', 'the name\u2019s holder, on Ethereum (a fee to bankon.eth)'],
      ['Permanent page', u, live ? (u ? host + ', answering now' : host + ' does not answer yet') : u ? host + ' (list of ' + asOf + '; the gateway could not be asked)' : 'no ' + host + ' in the list of ' + asOf, 'names.html' + q({ label: a.label }), 'Make its page', 'the owner of ' + A.arns + ', on ar.io'],
      ['iNFT', !!holder, holder ? '#' + a.inft + ' on Base, held by ' + short(holder) : 'not found', 'inft.html' + q({ id: a.inft }), 'Its token page', ''],
      ['Its own account', opened, account ? short(account) + (opened ? ', open' : ', not opened yet') : 'unknown', 'mint-recent.html', 'Open the account', 'anyone, on Base'],
      ['Listed among agents', !!listed && listed > 0n, listed == null ? 'the list could not be asked' : listed > 0n ? 'its own account holds ' + (listed === 1n ? 'an entry' : listed + ' entries') + ' in ERC-8004 on Base, so the entry is sold with the agent' : listedBy ? 'its holder\u2019s wallet holds ' + (listedBy === 1n ? 'an entry' : listedBy + ' entries') + ', its own account none' : 'no entry in ERC-8004 on Base yet', 'index.html' + q({ name: a.label, id: a.inft }) + '#mx-s5', 'List it', 'the iNFT\u2019s holder, on Base'],
      ['Name leads to its account', led, led ? 'on Base, ' + name + ' is ' + short(account) : named ? 'the name has another Base address, or none' : 'needs the name first', 'manage.html' + q({ name, base: account || '' }), 'Set its Base address', 'the name\u2019s holder, on Ethereum'],
      ['First THOT', !!rFirst, rFirst ? 'on the name: ' + rFirst.slice(0, 44) : wantFirst ? 'its manifest is anchored as THOT #' + tId + '; not on the name yet' : tId ? 'its manifest is anchored as THOT #' + tId + ', held by ' + short(tOwner) + ', not by the iNFT\u2019s holder' : thots ? 'the holder has ' + thots + ' THOT; none is on the name' : 'none yet', 'thot.html' + q(mThot && rootUsed === true ? { root: mThot } : { text: text1 }), mThot && rootUsed === true ? 'Anchor its manifest' : 'Anchor it', 'the iNFT\u2019s holder, on Base'],
      ['dNFT', !!dHeld, dHeld ? 'minted, and held by ' + (same(dHeld, account) ? 'its own account' : short(dHeld)) : 'not minted yet; anyone may mint it, once', 'dnft.html' + q({ id: a.inft, name }), 'Mint its dNFT', 'anyone, on Base'],
      ['dNFT version', !!versions && versions > 0n, versions == null ? 'unknown' : versions > 0n ? versions + ' recorded' : 'genesis only', 'dnft.html' + q({ id: a.inft, name }), 'Record a version', 'the iNFT\u2019s holder, on Base'],
      ['Latest THOT', !!rLast, rLast ? 'on the name: ' + rLast.slice(0, 44) : 'none yet', 'thot.html' + q({ text: name + ', its state now.' }), 'Anchor it', 'the iNFT\u2019s holder, on Base'],
      ['Profile on the name', named && !Object.keys(texts).length, !named ? 'needs the name first' : Object.keys(texts).length ? 'missing: ' + Object.keys(texts).join(', ') : 'description, link' + (wantAvatar ? ' and picture' : ''), 'manage.html' + q({ name }), 'Write its profile', 'the name\u2019s holder, on Ethereum'],
      ['Records on the name', !!rInft, rInft ? rInft.slice(0, 60) : named ? 'the name does not carry its iNFT yet' : 'needs the name first', 'index.html' + q({ name: a.label, id: a.inft }) + '#mx-flow', 'Write them', 'the name\u2019s holder, on Ethereum'],
      ['Name opens its page', /^ar:\/\//.test(page), page || (named ? 'no page on the name yet' : 'needs the name first'), 'manage.html' + q({ name }), 'Point the name at it', 'the name\u2019s holder, on Ethereum']
    ];
    // a client's agent needs no published repository: those two steps are for the agents listed in agents.json
    if (client && !a.github) steps.splice(0, 2);
    // what the name still lacks, written together: its iNFT record, its Base address, and its page when one is published
    const missing = { texts, first: named && wantFirst && rFirst !== wantFirst ? wantFirst : '', inft: named && rInft !== wantInft ? wantInft : '', base: named && account && !led ? account : '', page: named && uPage && page !== uPage ? uPage : '' }, nMissing = Object.keys(texts).length + [missing.first, missing.inft, missing.base, missing.page].filter(Boolean).length;
    const doIt = { dNFT: !dHeld && holder ? { chain: 8453, words: 'Mint the dNFT of ' + a.label, by: null, can: () => true, act: () => actions.dnft(D, id) } : null,
      'ENS name': !client && !named && holder && parentHolder ? { chain: 1, words: 'Issue ' + name + ' to ' + short(holder), by: parentHolder, can: (w) => same(w, parentHolder), act: () => actions.issue(N.registrar, a.label, holder) } : null,
      'Its own account': !opened && account ? { chain: 8453, words: 'Open the account of ' + a.label, by: null, can: () => true, act: () => actions.open(D, id) } : null,
      join: named && resolver && nMissing ? { chain: 1, words: 'Join ' + name + ' to its agent (' + nMissing + (nMissing === 1 ? ' record' : ' records') + ')', by: owner, can: (w) => same(w, owner), act: () => actions.join(resolver, name, missing) } : null };
    const joined = ['Name leads to its account', 'Records on the name', 'Name opens its page', 'Profile on the name', 'First THOT'];
    let first = null, done = 0, joinShown = false;
    for (const [what, ok, says, href, words, who] of steps) {
      const tr = el('tr'), td = el('td'); tr.append(el('th', (ok ? '\u2713 ' : '\u25cb ') + what, { scope: 'row' })); td.append(says + ' ');
      const here = !ok && (doIt[what] || (joined.includes(what) && doIt.join && ((what === 'Name leads to its account' && missing.base) || (what === 'Records on the name' && missing.inft) || (what === 'Name opens its page' && missing.page) || (what === 'Profile on the name' && Object.keys(texts).length) || (what === 'First THOT' && missing.first)) ? doIt.join : null));
      if (here) { if (here !== doIt.join || !joinShown) { S.queue.push(here); if (here === doIt.join) joinShown = true; } td.append(el('span', here === doIt.join ? 'One transaction with the name\u2019s other records, from the button above. ' : 'From the button above. ', { class: 'opt' })); }
      if (!ok || !who || /^https:/.test(href)) td.append(el('a', here ? 'or its tool' : words, /^https:/.test(href) ? { href, target: '_blank', rel: 'noopener' } : { href })); if (!ok && who) td.append(el('span', ' Signed by ' + who + '.', { class: 'opt' })); tr.append(td); tb.append(tr);
      if (ok) done++; else if (!first) first = { what, href, words, who, here };
    }
    { const h = el('h3', 'Who can change what'), tb2 = el('tbody'), t2 = el('table'); t2.append(tb2); const row = (what, who, href, words) => { const tr = el('tr'), td = el('td'); tr.append(el('th', what, { scope: 'row' })); td.append(who + ' '); if (href) td.append(el('a', words, { href })); tr.append(td); tb2.append(tr); };
      const self = (x) => !!account && same(x, account);
      row('The name and its records', named ? (self(owner) ? 'the agent itself: its own account holds the name' : 'its holder, ' + short(owner)) + (sovereign ? '; sovereign, so nobody else' : '; ordinary, so mindx.eth could still remove it') : 'nobody yet: the name is not minted', named ? 'registrar/profile.html' + q({ name }) + '#edit' : 'index.html' + q({ name: a.label }) + '#mx-form', named ? 'Edit its profile' : 'Mint it');
      row('Its versions and attributes', holder ? 'the iNFT\u2019s holder, ' + short(holder) : 'unknown', 'dnft.html' + q({ id: a.inft, name }), 'Edit them');
      row('Its entry in the list', listed && listed > 0n ? 'the agent itself: its own account holds the entry, and the iNFT\u2019s holder signs through it' : listedBy ? 'its holder\u2019s wallet, ' + short(holder) : 'nobody yet: it is not listed', 'index.html' + q({ name: a.label, id: a.inft }) + '#mx-s5', listed || listedBy ? 'Update it' : 'List it');
      row('Its permanent page', 'the owner of ' + A.arns + ' on ar.io points the name; the page itself cannot be changed by anyone', 'names.html' + q({ label: a.label }), 'Its page');
      const own = [['name', named && self(owner) && !!sovereign], ['entry in the list', !!listed && listed > 0n], ['dNFT', !!dHeld && self(dHeld)]], n = own.filter((x) => x[1]).length;
      const p2 = el('p', null, { class: 'tool-msg' + (n === own.length ? ' ok' : '') }); p2.append(el('b', n === own.length ? 'This agent owns itself. ' : 'What the agent holds itself: ' + n + ' of ' + own.length + '. '), own.map((x) => (x[1] ? '\u2713 ' : '\u25cb ') + x[0]).join(', ') + '. ', 'What its own account holds goes with the iNFT when it is sold, and is changed only by whoever holds the iNFT. A sovereign name held by that account is an agent nobody else can rename.');
      card.append(h, t2, p2); }
    next.textContent = done + ' of ' + steps.length + ' done. ';
    if (first) { next.append('Next: ', first.here ? el('b', first.here.words) : el('a', first.words, { href: first.href, class: 'cta' }), first.here ? ', from the button at the top.' : '', ' Signed by ' + first.who + '.'); } else next.className = 'tool-msg ok';
  }
  S.queue.sort((x, y) => x.chain - y.chain);
  $('ag-state').textContent = 'read just now'; $('ag-state').className = 'tag ok'; drawQueue();
}
if (typeof document !== 'undefined' && document.getElementById('ag-list')) WH.find(null, null).then((w) => { if (!w) return; use(w); return w.request({ method: 'eth_accounts' }).then((x) => { if (x && x[0]) { S.account = getAddress(x[0]); drawQueue(); } }); }).catch(() => {});
if (typeof document !== 'undefined' && document.getElementById('ag-list')) main().catch((e) => { $('ag-state').textContent = 'could not read'; $('ag-state').className = 'tag bad'; $('ag-msg').textContent = e.shortMessage || e.message; });
