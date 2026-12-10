/* overlord/names.js: the OVERLORD mints yourlabel.bankon.eth by hand, from the wallet, on Ethereum.
 * The wallet is recognised by a signed message (free, nothing sent) and by what the chain says about it:
 *   - it is bankon.eth's own address (what the name resolves to), or
 *   - it is the wallet where the wrapped name sits in the ENS Name Wrapper, or
 *   - it is approved by that wallet on the Name Wrapper.
 * Only a wallet the Name Wrapper will obey gets live buttons. Calls go to the Name Wrapper and the name's resolver;
 * no contract of this project takes part. Each step is dry-run from the connected address before the wallet opens.
 * Library: viem 2.58.8 on esm.sh, as www/ens.js. */
import { createPublicClient, http, encodeFunctionData, namehash, labelhash, keccak256, encodePacked, verifyMessage, getAddress, stringToHex } from 'https://esm.sh/viem@2.58.8';
import { mainnet } from 'https://esm.sh/viem@2.58.8/chains';

const CFG = Object.assign({ parent: 'bankon.eth', rpc: 'https://ethereum-rpc.publicnode.com', chainId: 1, explorer: 'https://etherscan.io',
  wrapper: '0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401', registry: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e' },
  (() => { try { return JSON.parse(localStorage.getItem('overlordNames') || '{}'); } catch (e) { return {}; } })());
const pub = createPublicClient({ chain: mainnet, transport: http(CFG.rpc, { timeout: 20000 }) });
const P = namehash(CFG.parent), ZERO = '0x0000000000000000000000000000000000000000';
const WRAPPER = [
  { type: 'function', name: 'ownerOf', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'getData', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'address' }, { type: 'uint32' }, { type: 'uint64' }] },
  { type: 'function', name: 'canModifyName', stateMutability: 'view', inputs: [{ type: 'bytes32' }, { type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'isApprovedForAll', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'setApprovalForAll', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'bool' }], outputs: [] },
  { type: 'function', name: 'setSubnodeRecord', stateMutability: 'nonpayable', inputs: [{ type: 'bytes32' }, { type: 'string' }, { type: 'address' }, { type: 'address' }, { type: 'uint64' }, { type: 'uint32' }, { type: 'uint64' }], outputs: [{ type: 'bytes32' }] },
];
const REGISTRY = [
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [{ type: 'bytes32' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'resolver', stateMutability: 'view', inputs: [{ type: 'bytes32' }], outputs: [{ type: 'address' }] },
];
const RESOLVER = [
  { type: 'function', name: 'addr', stateMutability: 'view', inputs: [{ type: 'bytes32' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'setAddr', stateMutability: 'nonpayable', inputs: [{ type: 'bytes32' }, { type: 'address' }], outputs: [] },
];
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const S = { account: null, signed: false, holder: null, self: null, resolver: null, can: false, fuses: 0, expiry: 0n, label: '', free: false, busy: false };

function tag(id, text, cls) { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); }
function fact(k, v, href) { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); if (href) { const a = el('a', v, 'mono'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; td.append(a); } else td.append(v); tr.append(td); $('on-facts').append(tr); }
function reason(e) { return (e.shortMessage || e.message || String(e)).split('\n')[0]; }
const wallet = (method, params) => window.ethereum.request({ method, params: params || [] });

async function readChain() {
  const [data, self, resolver] = await Promise.all([
    pub.readContract({ address: CFG.wrapper, abi: WRAPPER, functionName: 'getData', args: [BigInt(P)] }),
    pub.getEnsAddress({ name: CFG.parent }).catch(() => null),
    pub.readContract({ address: CFG.registry, abi: REGISTRY, functionName: 'resolver', args: [P] }),
  ]);
  S.holder = data[0]; S.fuses = Number(data[1]); S.expiry = data[2]; S.self = self; S.resolver = resolver;
  S.can = S.account ? await pub.readContract({ address: CFG.wrapper, abi: WRAPPER, functionName: 'canModifyName', args: [P, S.account] }) : false;
  S.selfApproved = S.self && S.holder ? await pub.readContract({ address: CFG.wrapper, abi: WRAPPER, functionName: 'isApprovedForAll', args: [S.holder, S.self] }) : false;
}
function drawWho() {
  $('on-facts').textContent = '';
  fact(CFG.parent + "'s address", S.self || 'not set', S.self ? CFG.explorer + '/address/' + S.self : null);
  fact('The wrapped name sits in', S.holder, CFG.explorer + '/address/' + S.holder);
  fact('Name Wrapper state', (S.fuses & 1 ? 'Locked' : 'not Locked') + '; in the wrapper until ' + new Date(Number(S.expiry) * 1000).toISOString().slice(0, 10) + ' (that date includes 90 days of grace: renew before the registration ends)');
  fact(CFG.parent + "'s address may mint", S.selfApproved || same(S.self, S.holder) ? 'yes' : 'not yet: it needs one approval from the wallet where the name sits');
  if (!S.account) return;
  fact('Connected', S.account, CFG.explorer + '/address/' + S.account);
  const isSelf = same(S.account, S.self), isHolder = same(S.account, S.holder);
  const who = isSelf ? 'You are ' + CFG.parent + ': the OVERLORD.' : isHolder ? 'This wallet is where ' + CFG.parent + ' sits in the Name Wrapper.' : 'This wallet is neither ' + CFG.parent + "'s address nor the wallet where the name sits.";
  const can = S.can ? ' The Name Wrapper will take orders about ' + CFG.parent + ' from it: you can mint.' : ' The Name Wrapper will not take orders about ' + CFG.parent + ' from it.';
  $('on-who').textContent = (S.signed ? 'Signature checked. ' : '') + who + can; $('on-who').className = S.can ? '' : 'muted';
  tag('on-state', !S.signed ? 'connected, not signed' : S.can ? (isSelf ? 'OVERLORD · can mint' : 'recognised · can mint') : (isSelf ? 'OVERLORD · needs approval' : 'cannot mint'), S.signed && S.can ? 'ok' : 'warn');
  // the one approval that lets bankon.eth's own address mint
  const box = $('on-approve-box'); box.hidden = !(S.self && !same(S.self, S.holder) && !S.selfApproved);
  if (!box.hidden) {
    $('on-approve-why').textContent = isHolder
      ? 'One approval from this wallet lets ' + CFG.parent + "'s own address (" + short(S.self) + ') mint names from now on. It is setApprovalForAll on the Name Wrapper: it covers every wrapped name this wallet holds, and you can take it back at any time with the same call set to false.'
      : 'To mint as ' + CFG.parent + ' itself, connect the wallet where the name sits (' + short(S.holder) + ') once and approve ' + short(S.self) + ' here. Or move the name to ' + short(S.self) + '. Until then only ' + short(S.holder) + ' can mint.';
    $('on-approve').disabled = !(isHolder && S.signed);
  }
}

async function connect() {
  if (!window.ethereum) { $('on-who').textContent = 'No browser wallet was found. Install one, or open this page inside a wallet\'s browser.'; return; }
  try {
    tag('on-state', 'connecting…');
    const a = await wallet('eth_requestAccounts'); S.account = getAddress(a[0]); S.signed = false;
    await readChain(); drawWho();
    const message = 'AgenticPlace OVERLORD\n\nI control ' + S.account + ' and I am opening the page that mints names under ' + CFG.parent + '.\n\nThis signature is free. It sends no transaction and approves nothing.\n\nPage: ' + location.origin + location.pathname + '\nTime: ' + new Date().toISOString();
    tag('on-state', 'sign the message in your wallet…');
    const sig = await wallet('personal_sign', [stringToHex(message), S.account]);
    S.signed = await verifyMessage({ address: S.account, message, signature: sig }).catch(() => false);
    if (!S.signed) throw new Error('The signature does not match the connected address.');
    drawWho(); check();
  } catch (e) { tag('on-state', 'not recognised', 'warn'); $('on-who').textContent = e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : reason(e); }
}

function validLabel(l) { return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l); }
function owner() { const o = $('on-owner').value.trim(); return o ? (/^0x[0-9a-fA-F]{40}$/.test(o) ? getAddress(o) : null) : S.account; }
function plan() {
  const o = owner(), l = S.label, node = keccak256(encodePacked(['bytes32', 'bytes32'], [P, labelhash(l)])), me = S.account;
  const create = (to) => ({ to: CFG.wrapper, data: encodeFunctionData({ abi: WRAPPER, functionName: 'setSubnodeRecord', args: [P, l, to, S.resolver, 0n, 0, 0n] }) });
  const steps = [
    { say: 'Create ' + l + '.' + CFG.parent + ' in the Name Wrapper, held by your wallet', tx: create(me) },
    { say: 'Point it at ' + (o ? short(o) : '…') + ' on the resolver', tx: { to: S.resolver, data: encodeFunctionData({ abi: RESOLVER, functionName: 'setAddr', args: [node, o || ZERO] }) } },
  ];
  if (o && !same(o, me)) steps.push({ say: 'Hand the name to ' + short(o), tx: create(o) });
  return { steps, node, owner: o };
}
let seq = 0, t = null;
async function check() {
  const mine = ++seq, l = $('on-label').value.trim().toLowerCase(); S.label = l; S.free = false; $('on-out').textContent = '';
  const list = $('on-steps'); list.textContent = '';
  const off = (state, msg) => { tag('on-name-state', state, state === 'free' ? 'ok' : 'warn'); $('on-name-msg').textContent = msg; $('on-mint').disabled = true; $('on-mint').textContent = 'Mint'; };
  if (!l) return off('type a label', '');
  if (!validLabel(l)) return off('not a valid label', 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.');
  if ($('on-owner').value.trim() && !owner()) return off('check the owner', 'The owner must be a 0x address, or leave it empty to use your wallet.');
  tag('on-name-state', 'reading…');
  const node = keccak256(encodePacked(['bytes32', 'bytes32'], [P, labelhash(l)]));
  let cur; try { cur = await pub.readContract({ address: CFG.registry, abi: REGISTRY, functionName: 'owner', args: [node] }); } catch (e) { if (mine === seq) off('could not read', 'Ethereum could not be read (' + reason(e) + ').'); return; }
  if (mine !== seq) return;
  if (cur !== ZERO) return off('taken', l + '.' + CFG.parent + ' already exists.');
  S.free = true; tag('on-name-state', 'free', 'ok'); $('on-name-msg').textContent = l + '.' + CFG.parent + ' does not exist yet.';
  if (!S.account) { $('on-mint').disabled = true; $('on-msg').textContent = 'Connect and sign first.'; return; }
  const p = plan(); p.steps.forEach((s) => list.append(el('li', s.say)));
  const ready = S.signed && S.can && !S.busy;
  $('on-mint').disabled = !ready; $('on-mint').textContent = 'Mint ' + l + '.' + CFG.parent + ' (' + p.steps.length + ' wallet steps)';
  $('on-msg').textContent = ready ? 'You pay only gas. Each step is checked with a dry run before your wallet opens.' : !S.signed ? 'Sign the message in section 1 first.' : 'This wallet cannot mint under ' + CFG.parent + ': see section 1.';
}

async function onChain() { const hex = '0x' + CFG.chainId.toString(16); if ((await wallet('eth_chainId')) !== hex) await wallet('wallet_switchEthereumChain', [{ chainId: hex }]); }
async function send(tx, what) {
  const full = { from: S.account, to: tx.to, data: tx.data };
  try { await pub.call({ account: S.account, to: tx.to, data: tx.data }); } catch (e) { throw new Error('The dry run of "' + what + '" failed: ' + reason(e) + '. Nothing was sent for this step.'); }
  const hash = await wallet('eth_sendTransaction', [full]);
  if (!hash) throw new Error('The wallet returned no transaction. Nothing was sent for this step.');
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 300000 });
  if (rc.status !== 'success') throw new Error('The transaction reverted: ' + hash);
  return hash;
}
async function mint() {
  if (S.busy || !S.free || !S.can || !S.signed) return;
  S.busy = true; $('on-mint').disabled = true; const p = plan(), items = $('on-steps').children, name = S.label + '.' + CFG.parent, hashes = [];
  try {
    await onChain();
    for (let i = 0; i < p.steps.length; i++) {
      $('on-msg').textContent = 'Step ' + (i + 1) + ' of ' + p.steps.length + ': confirm in your wallet. ' + p.steps[i].say + '.';
      hashes.push(await send(p.steps[i].tx, p.steps[i].say)); items[i].textContent = '✓ ' + p.steps[i].say; 
    }
    const out = $('on-out'); out.textContent = ''; out.append(el('strong', name + ' is minted. '));
    [['Last transaction', CFG.explorer + '/tx/' + hashes[hashes.length - 1]], ['Open it in the ENS app', 'https://app.ens.domains/' + name], ['Look it up here', '../ens.html?name=' + name + '&net=mainnet']].forEach(([txt, href]) => { const a = el('a', txt); a.href = href; if (/^https/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } out.append(a, ' · '); });
    out.lastChild.remove(); $('on-msg').textContent = ''; tag('on-name-state', 'minted', 'ok'); $('on-mint').textContent = 'Minted';
  } catch (e) {
    $('on-msg').textContent = (e && e.code === 4001 ? 'You declined in the wallet. ' : reason(e) + ' ') + (hashes.length ? hashes.length + ' step(s) already went through: press Mint again after fixing this and the page continues from the chain\'s state, or finish in the ENS app.' : 'Nothing was sent.');
    $('on-mint').disabled = false;
  }
  S.busy = false;
}
async function approve() {
  $('on-approve').disabled = true; $('on-approve-msg').textContent = 'Confirm in your wallet…';
  try {
    await onChain();
    const h = await send({ to: CFG.wrapper, data: encodeFunctionData({ abi: WRAPPER, functionName: 'setApprovalForAll', args: [S.self, true] }) }, 'approve ' + CFG.parent + "'s address");
    $('on-approve-msg').textContent = 'Approved in ' + h.slice(0, 12) + '…. ' + CFG.parent + "'s address can mint now.";
    await readChain(); drawWho(); check();
  } catch (e) { $('on-approve-msg').textContent = e && e.code === 4001 ? 'You declined. Nothing was sent.' : reason(e); $('on-approve').disabled = false; }
}

$('on-connect').addEventListener('click', connect);
$('on-approve').addEventListener('click', approve);
$('on-mint').addEventListener('click', mint);
['on-label', 'on-owner'].forEach((id) => $(id).addEventListener('input', () => { clearTimeout(t); t = setTimeout(check, 400); }));
{ const q = new URLSearchParams(location.search).get('label'); if (q) $('on-label').value = q; }
readChain().then(() => { drawWho(); check(); }).catch((e) => { $('on-who').textContent = 'Ethereum could not be read (' + reason(e) + '). Reload to try again.'; });
if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', () => { S.account = null; S.signed = false; tag('on-state', 'not connected'); readChain().then(() => { drawWho(); check(); }); });
