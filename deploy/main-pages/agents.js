/* agents.js: each agent's path from name to knowledge, read live. For every agent in agents.json it asks Ethereum for
 * the mindx.eth name and its records, Base for the iNFT, its account, its versions and its THOT, and the published list
 * of overlord names for its permanent page. Each step shows the chain's answer and, when it is not done, a link that
 * opens the right tool with the agent's values filled in. Nothing is sent from this page; it reads only. */
import { createPublicClient, http, parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, concat, stringToHex, toHex } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';
import { hashToText } from './manage.js';
const $ = (id) => document.getElementById(id), el = (t, x, a) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const k in (a || {})) e.setAttribute(k, a[k]); return e; };
const ZERO = '0x0000000000000000000000000000000000000000', short = (a) => a.slice(0, 6) + '\u2026' + a.slice(-4);
const REG = parseAbi(['function findOwner(string label) view returns (address)']);
const NAMES = parseAbi(['function isSovereign(string label) view returns (bool)']);
const RES = parseAbi(['function text(bytes32 node, string key) view returns (string)', 'function contenthash(bytes32 node) view returns (bytes)', 'function addr(bytes32 node) view returns (address)', 'function addr(bytes32 node, uint256 coinType) view returns (bytes)']);
const UR = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const NFT = parseAbi(['function ownerOf(uint256 tokenId) view returns (address)', 'function balanceOf(address owner) view returns (uint256)']);
const ACC = parseAbi(['function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) view returns (address)']);
const EVO = parseAbi(['function versionCount(uint256 tokenId) view returns (uint256)']);
const dns = (n) => concat([...n.split('.').map((l) => concat([toHex(l.length, { size: 1 }), stringToHex(l)])), '0x00']);
const namehash = (n) => n.split('.').reverse().reduce((h, l) => keccak256(concat([h, keccak256(stringToHex(l))])), '0x' + '0'.repeat(64));
const q = (o) => { const s = new URLSearchParams(o).toString(); return s ? '?' + s : ''; };

async function main() {
  const [A, M, N, CH, AR] = await Promise.all(['agents.json', 'manage.json', 'mindx-names.json', 'chains.json', '../arns-records.json'].map((f) => fetch(f).then((r) => r.json())));
  const D = CH.inft['8453'], eth = createPublicClient({ transport: http(M.rpc, { batch: true }) }), base = createPublicClient({ transport: http(D.rpc, { batch: true }) });
  const soft = (p) => p.then((v) => v, () => null);
  const rec = async (name, fn, args) => { try { const [out] = await eth.readContract({ address: M.universalResolver, abi: UR, functionName: 'resolve', args: [dns(name), encodeFunctionData({ abi: RES, functionName: fn, args })] }); return decodeFunctionResult({ abi: RES, functionName: fn, args, data: out }); } catch (e) { return null; } };
  const under = ((AR.names && AR.names[A.arns]) || AR).records || {}, asOf = (AR.readAt || '').slice(0, 10);
  const box = $('ag-list'); box.textContent = '';
  for (const a of A.agents) {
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
    const page = hashToText(hash || '0x'), opened = !!code && code !== '0x', u = under[a.label], text1 = name + ' begins. iNFT #' + a.inft + ' on Base.';
    // [step, done, what the chain says, the tool that does it, the link's words, who signs]
    const steps = [
      ['ENS name', named, named ? name + ', held by ' + short(owner) : 'not issued; the label is kept for it', 'index.html' + q({ issue: a.label, for: holder || '' }) + '#mx-issue', 'Issue ' + name, 'the holder of mindx.eth, on Ethereum'],
      ['Sovereign name', !!sovereign, sovereign ? 'nobody but its holder can remove, change or move it' : named ? 'ordinary: mindx.eth could still remove it' : 'needs the name first', 'index.html' + q({ name: a.label }) + '#mx-form', 'Make it sovereign', 'the name\u2019s holder, on Ethereum (a fee to bankon.eth)'],
      ['Permanent page', !!u, u ? a.label + '_' + A.arns + '.ar.io (list of ' + asOf + ')' : 'no ' + a.label + '_' + A.arns + '.ar.io in the list of ' + asOf, 'names.html' + q({ label: a.label }), 'Make its page', 'the owner of ' + A.arns + ', on ar.io'],
      ['iNFT', !!holder, holder ? '#' + a.inft + ' on Base, held by ' + short(holder) : 'not found', 'inft.html' + q({ id: a.inft }), 'Its token page', ''],
      ['Its own account', opened, account ? short(account) + (opened ? ', open' : ', not opened yet') : 'unknown', 'mint-recent.html', 'Open the account', 'anyone, on Base'],
      ['Name leads to its account', led, led ? 'on Base, ' + name + ' is ' + short(account) : named ? 'the name has another Base address, or none' : 'needs the name first', 'manage.html' + q({ name, base: account || '' }), 'Set its Base address', 'the name\u2019s holder, on Ethereum'],
      ['First THOT', !!rFirst, rFirst ? 'on the name: ' + rFirst.slice(0, 44) : thots ? 'the holder has ' + thots + ' THOT; none is on the name' : 'none yet', 'thot.html' + q({ text: text1 }), 'Anchor it', 'the iNFT\u2019s holder, on Base'],
      ['dNFT version', !!versions && versions > 0n, versions == null ? 'unknown' : versions > 0n ? versions + ' recorded' : 'genesis only', 'dnft.html' + q({ id: a.inft, name }), 'Record a version', 'the iNFT\u2019s holder, on Base'],
      ['Latest THOT', !!rLast, rLast ? 'on the name: ' + rLast.slice(0, 44) : 'none yet', 'thot.html' + q({ text: name + ', its state now.' }), 'Anchor it', 'the iNFT\u2019s holder, on Base'],
      ['Records on the name', !!rInft, rInft ? rInft.slice(0, 60) : named ? 'the name does not carry its iNFT yet' : 'needs the name first', 'index.html' + q({ name: a.label, id: a.inft }) + '#mx-flow', 'Write them', 'the name\u2019s holder, on Ethereum'],
      ['Name opens its page', /^ar:\/\//.test(page), page || (named ? 'no page on the name yet' : 'needs the name first'), 'manage.html' + q({ name }), 'Point the name at it', 'the name\u2019s holder, on Ethereum']
    ];
    let first = null, done = 0;
    for (const [what, ok, says, href, words, who] of steps) {
      const tr = el('tr'), td = el('td'); tr.append(el('th', (ok ? '\u2713 ' : '\u25cb ') + what, { scope: 'row' })); td.append(says + ' ');
      if (!ok || !who) td.append(el('a', words, { href })); tr.append(td); tb.append(tr);
      if (ok) done++; else if (!first) first = { what, href, words, who };
    }
    next.textContent = done + ' of ' + steps.length + ' done. ';
    if (first) { next.append('Next: ', el('a', first.words, { href: first.href, class: 'cta' }), ' Signed by ' + first.who + '.'); } else next.className = 'tool-msg ok';
  }
  $('ag-state').textContent = 'read just now'; $('ag-state').className = 'tag ok';
}
main().catch((e) => { $('ag-state').textContent = 'could not read'; $('ag-state').className = 'tag bad'; $('ag-msg').textContent = e.shortMessage || e.message; });
