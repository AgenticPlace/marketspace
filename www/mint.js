/* mint.js: choose a chain with the APChains connector, then mint an iNFT there through Agency.
 *
 * The three sends, as hedera/agentmint.py does them for agent-8004:
 *   Agency.createAgency({owner, 0, 0, label}, [one open agent])   value = 2 x quote, the rest is refunded
 *   Agency.releaseAgent(agencyId, tokenId)                         the token becomes the caller's
 *   ERC6551Registry.createAccount(iNFTAccount, 0, chainId, iNFT_7857, tokenId)
 * Each is simulated from the connected address before the wallet opens. On Hedera the fee is quoted in tinybar and
 * msg.value travels in weibar, so the value is the quote x 10^10 (chains.json: valueScale).
 * Library: viem 2.58.8 pinned on esm.sh, as the other pages. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, keccak256, stringToHex, encodeFunctionData, decodeFunctionResult, formatUnits, zeroAddress, zeroHash } from 'https://esm.sh/viem@2.58.8';

const ABI = parseAbi([
  'struct AgencyParams { address owner; address identity; address royaltyPolicy; string label; }',
  'struct AgentSpec { bytes32 contentRoot; string storageURI; bytes32 metadataRoot; uint256 dimensions; uint8 parallelUnits; string tokenURI; bool sealed_; bytes32 sealedKeyHash; bytes identityData; bool soulbound; }',
  'function quote(uint256 seats, address identityAdapter) view returns (uint256 creationFee, uint256 seatFees, uint256 identityCost, uint256 total)',
  'function createAgency(AgencyParams p, AgentSpec[] agents) payable returns (uint256 agencyId, uint256[] tokenIds)',
  'function releaseAgent(uint256 agencyId, uint256 agentTokenId)',
  'function paused() view returns (bool)',
  'function isRootUsed(bytes32 root) view returns (bool)',
  'function createAccount(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) returns (address)',
  'function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId) view returns (address)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
]);
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const DIMENSIONS = 1024n;
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);

let chosen = null, dep = null, account = null, pub = null, quoted = null;

function say(text, bad) { const m = $('mt-msg'); m.textContent = text || ''; m.className = bad ? 'bad' : ''; }
function reason(e) { return (e && (e.shortMessage || e.message) || String(e)).split('\n')[0]; }
function link(href, text) { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
function step(text, href) { const li = el('li', text + ' '); if (href) li.appendChild(link(href, 'view')); $('mt-steps').appendChild(li); }

async function draw() {
  const q = $('mt-q').value, only = $('mt-only').checked && !q.trim();
  const all = await window.APChains.ranked(q);
  const list = (only ? all.filter((c) => c.inft) : all).slice(0, 60);
  const ul = $('mt-chains'); ul.textContent = '';
  for (const c of list) {
    const li = el('li'); li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(!!chosen && chosen.chainId === c.chainId));
    const nm = el('span', c.name, 'nm');
    li.append(nm, el('span', c.nativeCurrency.symbol + ' · chain ' + c.chainId, 'id'));
    if (c.inft) li.appendChild(el('span', 'iNFT live', 'mt-live'));
    const pick = el('button', 'Choose'); pick.type = 'button'; pick.onclick = () => choose(c);
    const add = el('button', 'Add to wallet'); add.type = 'button';
    add.onclick = () => window.APChains.connect(c.chainId).then((a) => { account = a; say('Wallet ' + short(a) + ' is on ' + c.name + '.'); }, (e) => say(reason(e), true));
    li.append(pick, add); ul.appendChild(li);
  }
  if (!list.length) ul.appendChild(el('li', 'No chain matches. Try a chain id.'));
  $('mt-count').textContent = only ? 'Showing the chains where you can mint. Untick the box or search to see all ' + all.length + '.' : list.length + ' of ' + all.length + ' shown.';
}

async function choose(c) {
  chosen = c; quoted = null; $('mt-go').disabled = true; $('mt-steps').textContent = ''; say('');
  dep = await window.APChains.inft(c.chainId);
  $('mt-chain-name').textContent = c.name;
  $('mt-on').hidden = !dep; $('mt-off').hidden = !!dep;
  draw();
  if (!dep) return;
  pub = createPublicClient({ transport: http(dep.rpc) });
  const t = $('mt-facts'); t.textContent = '';
  const row = (k, v, href) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(href ? link(href, v) : v); tr.append(td); t.append(tr); };
  row('Network', dep.network + ' (chain ' + c.chainId + ')');
  row('Agency (the minter)', dep.Agency, dep.explorer + '/contract/' + dep.Agency);
  row('iNFT contract', dep.iNFT_7857, dep.explorer + '/contract/' + dep.iNFT_7857);
  row('Audit', dep.audited ? 'audited' : 'not audited: use a test network wallet');
}

function spec() {
  const label = $('mt-label').value.trim(), uri = $('mt-uri').value.trim(), content = $('mt-content').value;
  if (!label) throw new Error('Give the agent a name.');
  if (!/^https:\/\/\S+$/.test(uri) && !/^ipfs:\/\/\S+$/.test(uri)) throw new Error('Give a public address for the description, starting https:// or ipfs://');
  if (content.trim().length < 20) throw new Error('Paste what the agent is (at least a few lines). The token commits to its hash.');
  const root = keccak256(stringToHex(content));
  $('mt-root').textContent = 'The token will commit to ' + root + ' (keccak-256 of the text above).';
  return {
    root,
    params: { owner: account, identity: zeroAddress, royaltyPolicy: zeroAddress, label },
    agents: [{ contentRoot: root, storageURI: uri, metadataRoot: keccak256(stringToHex('metadata/' + content)), dimensions: DIMENSIONS, parallelUnits: 1,
      tokenURI: uri, sealed_: false, sealedKeyHash: zeroHash, identityData: '0x', soulbound: $('mt-soul').checked }],
  };
}

async function connect() {
  if (!chosen) return say('Choose a chain first.', true);
  try { account = await window.APChains.connect(chosen.chainId); say('Wallet ' + short(account) + ' is on ' + chosen.name + '.'); }
  catch (e) { say(reason(e), true); }
}

async function check() {
  $('mt-go').disabled = true; quoted = null;
  try {
    if (!dep) throw new Error('Choose a chain marked iNFT live.');
    if (!account) throw new Error('Connect a wallet first.');
    const s = spec();
    say('Reading the fee and running a dry run…');
    if (await pub.readContract({ address: dep.Agency, abi: ABI, functionName: 'paused' })) throw new Error('Minting is paused on this chain.');
    if (await pub.readContract({ address: dep.iNFT_7857, abi: ABI, functionName: 'isRootUsed', args: [s.root] })) throw new Error('An iNFT already commits to exactly this text. Change the text: each agent must be its own.');
    const gasPrice = await pub.getGasPrice();
    // quote() reads tx.gasprice, so the call has to carry one
    const out = await pub.call({ to: dep.Agency, account, gasPrice, data: encodeFunctionData({ abi: ABI, functionName: 'quote', args: [1n, zeroAddress] }) });
    const total = decodeFunctionResult({ abi: ABI, functionName: 'quote', data: out.data })[3];
    const value = 2n * total * BigInt(dep.valueScale || '1');
    const balance = await pub.getBalance({ address: account });
    const coin = chosen.nativeCurrency.symbol;
    if (balance < value) throw new Error('You need ' + formatUnits(value, 18) + ' ' + coin + ' for the fee and have ' + formatUnits(balance, 18) + '.');
    await pub.simulateContract({ address: dep.Agency, abi: ABI, functionName: 'createAgency', args: [s.params, s.agents], account, value, gasPrice });
    quoted = { s, value };
    say('Ready. The fee is about ' + formatUnits(value / 2n, 18) + ' ' + coin + '; ' + formatUnits(value, 18) + ' is sent and the rest comes back. Gas is extra.');
    $('mt-go').disabled = false;
  } catch (e) { say(reason(e), true); }
}

async function mint() {
  if (!quoted) return;
  $('mt-go').disabled = true; $('mt-steps').textContent = '';
  const tx = (h) => dep.explorer + '/transaction/' + h;
  try {
    await window.APChains.connect(chosen.chainId);
    const wallet = createWalletClient({ account, transport: custom(window.ethereum) });
    const chain = { id: chosen.chainId, name: chosen.name, nativeCurrency: chosen.nativeCurrency, rpcUrls: { default: { http: [dep.rpc] } } };
    say('Confirm the mint in your wallet…');
    const h1 = await wallet.writeContract({ chain, address: dep.Agency, abi: ABI, functionName: 'createAgency', args: [quoted.s.params, quoted.s.agents], value: quoted.value });
    const r1 = await pub.waitForTransactionReceipt({ hash: h1 });
    if (r1.status !== 'success') throw new Error('The mint was refused on chain.');
    const minted = (addr) => r1.logs.filter((l) => l.address.toLowerCase() === addr.toLowerCase() && l.topics[0] === TRANSFER && BigInt(l.topics[1]) === 0n).map((l) => BigInt(l.topics[3]));
    const agencyId = minted(dep.Agency)[0], tokenId = minted(dep.iNFT_7857)[0];
    if (agencyId === undefined || tokenId === undefined) throw new Error('Minted, but the token number could not be read from the receipt. See the transaction: ' + tx(h1));
    step('Minted iNFT #' + tokenId + ' inside agency #' + agencyId + '.', tx(h1));

    say('Confirm the release in your wallet: it moves the token to you…');
    await pub.simulateContract({ address: dep.Agency, abi: ABI, functionName: 'releaseAgent', args: [agencyId, tokenId], account });
    const h2 = await wallet.writeContract({ chain, address: dep.Agency, abi: ABI, functionName: 'releaseAgent', args: [agencyId, tokenId] });
    if ((await pub.waitForTransactionReceipt({ hash: h2 })).status !== 'success') throw new Error('The release was refused on chain. The token is still inside your agency #' + agencyId + '.');
    step('iNFT #' + tokenId + ' is now held by ' + short(account) + '.', tx(h2));

    say('Confirm once more: this opens the token\'s own account…');
    const args = [dep.iNFTAccount, zeroHash, BigInt(chosen.chainId), dep.iNFT_7857, tokenId];
    const tba = await pub.readContract({ address: dep.ERC6551Registry, abi: ABI, functionName: 'account', args });
    const h3 = await wallet.writeContract({ chain, address: dep.ERC6551Registry, abi: ABI, functionName: 'createAccount', args });
    if ((await pub.waitForTransactionReceipt({ hash: h3 })).status !== 'success') throw new Error('The account was not opened. The token is yours; you can open its account later.');
    step('Its account is ' + tba + '.', tx(h3));
    say('Done. iNFT #' + tokenId + ' on ' + chosen.name + ' is yours.');
    quoted = null;
  } catch (e) { say(reason(e), true); $('mt-go').disabled = !quoted; }
}

let timer;
$('mt-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
$('mt-only').addEventListener('change', draw);
$('mt-connect').addEventListener('click', connect);
$('mt-check').addEventListener('click', check);
$('mt-go').addEventListener('click', mint);
for (const id of ['mt-label', 'mt-uri', 'mt-content', 'mt-soul']) $(id).addEventListener('input', () => { quoted = null; $('mt-go').disabled = true; });

window.APChains.load().then(async (d) => {
  $('mt-source').textContent = d.source === 'live' ? d.chains.length + ' chains, read live' : 'built-in list (the chain registry could not be reached)';
  const first = (await window.APChains.ranked('')).find((c) => c.inft);
  if (first) await choose(first); else draw();
});
