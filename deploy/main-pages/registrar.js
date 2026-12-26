/* registrar.js: the office of the registry. Reads registrar.json, then Ethereum and Base. It sends nothing and asks
 * for no wallet: every line on the page is a read anyone can repeat. */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, concat, stringToHex, toHex, formatEther } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';

const $ = (id) => document.getElementById(id);
const REG = parseAbi(['function findOwner(string label) view returns (address)']);
const MINT = parseAbi(['function quote(string label) view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen)', 'function isSovereign(string label) view returns (bool)', 'function locked() view returns (bool)', 'function sovereignFee() view returns (uint256)', 'function serviceFee() view returns (uint256)']);
const RES = parseAbi(['function text(bytes32 node, string key) view returns (string)']);
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const NFT = parseAbi(['function ownerOf(uint256 tokenId) view returns (address)', 'function tokenURI(uint256 tokenId) view returns (string)', 'function name() view returns (string)']);
const ZERO = '0x0000000000000000000000000000000000000000';
let C, eth, base;

const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank', rel: 'noopener' });
const addr = (x, a) => link(x + '/address/' + a, a);
function row(dl, k, v) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.append(...(Array.isArray(v) ? v : [v])); dl.append(dt, dd); }
const tag = (id, text, cls) => { const t = $(id); t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); };
const why = (e) => (e && (e.shortMessage || e.message) || 'the chain did not answer').split('\n')[0].slice(0, 140);

const namehash = (name) => name.split('.').reverse().reduce((n, l) => keccak256(concat([n, keccak256(stringToHex(l))])), '0x' + '00'.repeat(32));
const dnsName = (name) => { const out = []; for (const l of name.split('.')) { const b = new TextEncoder().encode(l); out.push(b.length, ...b); } out.push(0); return toHex(Uint8Array.from(out)); };
async function text(name, key) {
  try {
    const [out] = await eth.readContract({ address: C.universalResolver, abi: UR, functionName: 'resolve', args: [dnsName(name), encodeFunctionData({ abi: RES, functionName: 'text', args: [namehash(name), key] })] });
    return decodeFunctionResult({ abi: RES, functionName: 'text', data: out });
  } catch (e) { return ''; }
}
const caip = (v) => { const m = /^eip155:(\d+)\/erc721:(0x[0-9a-fA-F]{40})\/(\d+)$/.exec(v || ''); return m ? { chain: Number(m[1]), contract: m[2], id: m[3] } : null; };

/* ---------- a launch step's own check: reads only ---------- */
async function check(c) {
  if (c.all) { for (const x of c.all) if (!(await check(x))) return false; return true; }
  if (c.kind === 'code') { const code = await eth.getCode({ address: c.at }); return !!code && code !== '0x'; }
  const out = await eth.call({ to: c.to, data: c.data }), d = (out.data || '0x').toLowerCase();
  if (c.kind === 'equals') return d === c.expect.toLowerCase();
  if (c.kind === 'word') { const w = d.slice(2 + 64 * (c.word || 0), 66 + 64 * (c.word || 0)); return c.expect === 'nonzero' ? /[1-9a-f]/.test(w) : '0x' + w === String(c.expect).toLowerCase(); }
  throw new Error('a check this page does not know: ' + c.kind);
}
async function launch() {
  const ol = $('rg-steps'); let yes = 0, unknown = 0;
  const lis = C.launch.map((s) => { const li = document.createElement('li'); li.textContent = s.n + '. ' + s.what.charAt(0).toUpperCase() + s.what.slice(1); if (s.undo) li.append(Object.assign(document.createElement('small'), { textContent: 'Can it be undone? ' + s.undo })); ol.append(li); return li; });
  await Promise.all(C.launch.map(async (s, i) => { try { const ok = await check(s.check); lis[i].dataset.ok = ok ? '1' : '0'; if (ok) yes++; } catch (e) { lis[i].dataset.ok = '?'; unknown++; lis[i].append(Object.assign(document.createElement('small'), { textContent: 'Not read: ' + why(e) })); } }));
  tag('rg-launch-tag', yes + ' of ' + C.launch.length + (unknown ? ', ' + unknown + ' not read' : ''), yes === C.launch.length ? 'ok' : 'warn');
  return yes === C.launch.length;
}

/* ---------- the registrar's own facts ---------- */
async function facts() {
  const dl = $('rg-facts'), X = C.explorer, A = { address: C.registrar.address, abi: MINT };
  const [q, locked, sov, svc] = await Promise.all([eth.readContract({ ...A, functionName: 'quote', args: ['a-name-nobody-has-taken-yet'] }).catch(() => null), eth.readContract({ ...A, functionName: 'locked' }).catch(() => null), eth.readContract({ ...A, functionName: 'sovereignFee' }).catch(() => null), eth.readContract({ ...A, functionName: 'serviceFee' }).catch(() => null)]);
  dl.replaceChildren();
  row(dl, 'Registrar', [addr(X, C.registrar.address), ' · ', link(C.registrar.source, 'its source'), '. ' + C.registrar.what]);
  row(dl, 'Registry', [addr(X, C.registry.address), '. ' + C.registry.what]);
  row(dl, 'Minting', q == null ? 'not read' : q[5] ? 'open' : 'closed');
  row(dl, 'Locked', locked == null ? 'not read' : locked ? 'yes: mindx.eth can never be given another registry, so a name can be made sovereign' : 'not yet');
  const fees = [svc ? 'A name with no price costs the service fee, ' + formatEther(svc) + ' ETH' : '', sov ? 'Making a name sovereign costs ' + formatEther(sov) + ' ETH' : ''].filter(Boolean);
  row(dl, 'Fees', fees.length ? fees.join('. ') + '. The price of a name is shown when you look it up.' : 'The price of a name is shown when you look it up.');
  row(dl, 'Paid to', [addr(X, C.payee.address), '. ' + C.payee.what]);
  row(dl, 'Held by', [addr(X, C.holder.address), '. ' + C.holder.what]);
  row(dl, 'Signed mint', [addr(X, C.signedMint.address), ' · ', link(C.signedMint.source, 'its source'), '. ' + C.signedMint.what]);
  return q ? q[5] : null;
}

/* ---------- one name ---------- */
let asked = 0;
async function findName() {
  const dl = $('rg-name-out'), nx = $('rg-name-next'), label = $('rg-name').value.trim().toLowerCase().replace(/\.mindx\.eth$/, ''), mine = ++asked;
  dl.replaceChildren(); nx.replaceChildren(); if (!label) return;
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return row(dl, 'Name', 'A name is letters a to z, digits and hyphens, and neither starts nor ends with a hyphen.');
  const name = label + '.' + C.parent; row(dl, 'Name', 'Reading ' + name + '…');
  try {
    const [owner, q] = await Promise.all([eth.readContract({ address: C.registry.address, abi: REG, functionName: 'findOwner', args: [label] }), eth.readContract({ address: C.registrar.address, abi: MINT, functionName: 'quote', args: [label] })]);
    if (mine !== asked) return; dl.replaceChildren();
    if (!owner || same(owner, ZERO)) {
      row(dl, 'Name', name);
      row(dl, 'Held by', 'nobody');
      row(dl, 'Status', q[4] ? 'reserved: not for sale' : !q[2] ? 'not a name this registrar mints' : !q[5] ? 'free, but minting is closed' : q[0] ? 'free to mint' + (q[1] > 0n ? ' for ' + formatEther(q[1]) + ' ETH, sovereign' : ', with no price beyond the service fee') : 'not mintable now');
      if (q[0]) nx.append(Object.assign(link('index.html?name=' + encodeURIComponent(name), 'Create the agent ' + name), { className: 'cta', target: '' }));
      return;
    }
    const [sov, inft, agent] = await Promise.all([eth.readContract({ address: C.registrar.address, abi: MINT, functionName: 'isSovereign', args: [label] }).catch(() => null), text(name, C.records.inft), text(name, C.records.agent)]);
    if (mine !== asked) return;
    row(dl, 'Name', [link(C.ensApp + name, name)]);
    row(dl, 'Held by', [addr(C.explorer, owner)]);
    row(dl, 'Kind', sov == null ? 'not read' : sov ? 'sovereign: nobody can remove it' : 'ordinary: the holder of mindx.eth can remove it');
    const i = caip(inft), a = caip(agent), B = C.agents;
    row(dl, 'Its iNFT', i ? [link(B.explorer + '/nft/' + i.contract + '/' + i.id, 'iNFT #' + i.id), same(i.contract, B.inft) && i.chain === B.chainId ? ' on Base' : ' (another contract or chain: ' + inft + ')'] : 'none written in the name');
    if (!a) row(dl, 'Its listing', 'none written in the name');
    else {
      let back = '';
      try { const f = await listed(a.id); back = f.name === name ? ', and the listing names ' + name + ' back' : f.name ? ', but the listing names ' + f.name : ', and the listing names no ENS name'; } catch (e) { back = ' (the listing was not read)'; }
      if (mine !== asked) return;
      row(dl, 'Its listing', [link(B.explorer + '/nft/' + a.contract + '/' + a.id, 'agentId ' + a.id), back]);
    }
    nx.append(Object.assign(link('registrar/profile.html?name=' + encodeURIComponent(label + '.mindx.eth'), 'Open its profile'), { className: 'cta', target: '' }), ' ');
    nx.append(Object.assign(link('agents.html?label=' + encodeURIComponent(label), 'Everything about it'), { className: 'cta alt', target: '' }));
  } catch (e) { if (mine !== asked) return; dl.replaceChildren(); row(dl, 'Name', name + ' could not be read: ' + why(e)); }
}

/* ---------- one listed agent ---------- */
async function listed(id) {
  const B = C.agents, [owner, uri] = await Promise.all([base.readContract({ address: B.identity, abi: NFT, functionName: 'ownerOf', args: [BigInt(id)] }), base.readContract({ address: B.identity, abi: NFT, functionName: 'tokenURI', args: [BigInt(id)] }).catch(() => '')]);
  const m = /^data:application\/json;base64,([A-Za-z0-9+/=]+)$/.exec(uri || ''); let file = null, name = '';
  if (m) try { file = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); const e = (Array.isArray(file.services) ? file.services : []).find((x) => x && x.name === 'ENS'); name = e && typeof e.endpoint === 'string' ? e.endpoint.toLowerCase() : ''; } catch (e) { file = null; }
  return { owner, uri, file, name, onChain: !!m };
}
let askedA = 0;
async function findAgent() {
  const dl = $('rg-agent-out'), id = $('rg-agent').value.trim().replace(/^#/, ''), mine = ++askedA, B = C.agents;
  dl.replaceChildren(); if (!id) return;
  if (!/^[0-9]{1,20}$/.test(id)) return row(dl, 'agentId', 'An agentId is a whole number.');
  row(dl, 'agentId', 'Reading Base…');
  try {
    const f = await listed(id); if (mine !== askedA) return; dl.replaceChildren();
    row(dl, 'agentId', [link(B.explorer + '/nft/' + B.identity + '/' + id, id)]);
    row(dl, 'Held by', [addr(B.explorer, f.owner)]);
    row(dl, 'Its file', f.onChain ? (f.file ? 'on the chain, whole' + (f.file.name ? ': “' + String(f.file.name).slice(0, 80) + '”' : '') : 'on the chain, but it is not valid JSON') : f.uri ? 'kept elsewhere, not read here: ' + f.uri.slice(0, 90) : 'none');
    if (!f.name) return row(dl, 'Name', 'The file names no ENS name.');
    if (!f.name.endsWith('.' + C.parent)) return row(dl, 'Name', 'The file says ' + f.name + '. This office keeps ' + C.parent + ' names only, so it cannot say whether that is true.');
    const a = caip(await text(f.name, C.records.agent)); if (mine !== askedA) return;
    row(dl, 'Name', a && a.id === id && same(a.contract, B.identity) ? [link(C.ensApp + f.name, f.name), ': the name names this listing back. Confirmed both ways.'] : 'The file says ' + f.name + '. The name does not say so back, so this is a claim only.');
  } catch (e) { if (mine !== askedA) return; dl.replaceChildren(); row(dl, 'agentId', /revert|nonexistent|invalid token|ERC721/i.test(String(e && e.message)) ? 'There is no agentId ' + id + ' in the list.' : 'agentId ' + id + ' could not be read: ' + why(e)); }
}

async function start() {
  C = await (await fetch('registrar.json', { cache: 'no-cache' })).json();
  eth = createPublicClient({ transport: http(C.rpc) }); base = createPublicClient({ transport: http(C.agents.rpc) });
  const dl = $('rg-agents'); row(dl, 'The list', [addr(C.agents.explorer, C.agents.identity), ' on Base']);
  base.readContract({ address: C.agents.identity, abi: NFT, functionName: 'name' }).then((n) => row(dl, 'It calls itself', n)).catch(() => {});
  $('rg-find').addEventListener('click', findName); $('rg-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') findName(); });
  $('rg-agent-find').addEventListener('click', findAgent); $('rg-agent').addEventListener('keydown', (e) => { if (e.key === 'Enter') findAgent(); });
  const q = new URLSearchParams(location.search), n = (q.get('name') || q.get('label') || '').toLowerCase(); if (n) { $('rg-name').value = n.replace(/\.mindx\.eth$/, ''); findName(); }
  if (/^\d+$/.test(q.get('agent') || '')) { $('rg-agent').value = q.get('agent'); findAgent(); }
  const [open, whole] = await Promise.all([facts().catch(() => null), launch().catch(() => false)]);
  tag('rg-state', open == null ? 'not read' : open && whole ? 'open' : open ? 'open, launch not whole' : 'closed', open && whole ? 'ok' : 'warn');
}
start().catch((e) => { tag('rg-state', 'not read', 'warn'); $('rg-facts').replaceChildren(); row($('rg-facts'), 'Reading', 'The registrar file or the chain could not be read: ' + why(e)); });
