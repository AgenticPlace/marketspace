/* unichain.js: the Unichain ↔ Ethereum testnet bridge review page (www/unichain.html). New work, 2026-12-03.
 *
 * Canonical OP Stack bridge, Ethereum Sepolia (11155111) ↔ Unichain Sepolia (1301). Contracts from viem's
 * unichainSepolia definition: portal, L1StandardBridge, DisputeGameFactory (checked live below), and the L2
 * predeploys L2ToL1MessagePasser 0x4200…0016 / L2StandardBridge 0x4200…0010.
 * Reads: getL2TransactionHashes (deposit → its L2 tx), getWithdrawalStatus, getTimeToProve / getTimeToFinalize,
 * the portal's proofMaturityDelaySeconds and disputeGameFinalityDelaySeconds.
 * Writes (the signed-in wallet only, each simulated first): depositETH on L1; initiateWithdrawal on L2; and, when the
 * status says so, proveWithdrawal / finalizeWithdrawal on L1. Library: viem 2.58.8 pinned on esm.sh.
 */
import { createPublicClient, createWalletClient, custom, http, formatEther, parseEther, parseAbi, getAddress } from 'https://esm.sh/viem@2.58.8';
import { sepolia, unichainSepolia } from 'https://esm.sh/viem@2.58.8/chains';
import { getL2TransactionHashes, publicActionsL1, publicActionsL2, walletActionsL1, getWithdrawals } from 'https://esm.sh/viem@2.58.8/op-stack';

const AGENT = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0';
// agent-8004's test crossings (testnet/proof.json; test/logs/2026-12-03/unichain-bridge.log)
const TESTS = [
  { kind: 'deposit', hash: '0x776adad530f1c365401837cc551d138cd345d9fabe7c375cb228bb9de89da62e', what: '0.001 ETH, Ethereum Sepolia → Unichain Sepolia' },
  { kind: 'withdraw', hash: '0x5a345e5706ba5c467353a57e2833e67ee9c9a950a3e96ae50c32fc1fbfcf098a', what: '0.001 ETH, Unichain Sepolia → Ethereum Sepolia' },
];
const C = unichainSepolia.contracts;
const PORTAL = C.portal[11155111].address, L1BRIDGE = C.l1StandardBridge[11155111].address, DGF = C.disputeGameFactory[11155111].address;
const PASSER = C.l2ToL1MessagePasser.address;
const EXP = { l1: 'https://sepolia.etherscan.io', l2: 'https://unichain-sepolia.blockscout.com' };
const l1 = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') }).extend(publicActionsL1());
const l2 = createPublicClient({ chain: unichainSepolia, transport: http('https://sepolia.unichain.org') }).extend(publicActionsL2());
const ABI = parseAbi([
  'function depositETH(uint32 minGasLimit, bytes extraData) payable',
  'function initiateWithdrawal(address target, uint256 gasLimit, bytes data) payable',
  'function proofMaturityDelaySeconds() view returns (uint256)',
  'function disputeGameFinalityDelaySeconds() view returns (uint256)',
  'function OTHER_BRIDGE() view returns (address)',
  'function version() view returns (string)',
]);

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f); else n.setAttribute(k, v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined) n.append(k instanceof Node ? k : String(k));
  return n;
}
const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;
const tx = (side, h) => el('a', { href: `${EXP[side]}/tx/${h}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(h));
const ad = (side, a) => el('a', { href: `${EXP[side]}/address/${a}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(a));
function log(m, cls = '', link = null) { $('log').prepend(el('div', { class: cls }, `${new Date().toLocaleTimeString()}  ${m}`, link ? ' ' : null, link)); }
const dur = (s) => { s = Number(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return [d && `${d}d`, h && `${h}h`, `${m}m`].filter(Boolean).join(' '); };
function fill(id, rows) { const dl = $(id); dl.replaceChildren(); for (const [k, v] of rows) dl.append(el('dt', {}, k), el('dd', {}, v ?? '—')); }

async function contracts() {
  try {
    const [cp, cb, cg, other, ver, mat, fin] = await Promise.all([l1.getCode({ address: PORTAL }), l1.getCode({ address: L1BRIDGE }), l1.getCode({ address: DGF }),
      l1.readContract({ address: L1BRIDGE, abi: ABI, functionName: 'OTHER_BRIDGE' }), l1.readContract({ address: PORTAL, abi: ABI, functionName: 'version' }),
      l1.readContract({ address: PORTAL, abi: ABI, functionName: 'proofMaturityDelaySeconds' }), l1.readContract({ address: PORTAL, abi: ABI, functionName: 'disputeGameFinalityDelaySeconds' })]);
    const ok = (c) => (c && c !== '0x' ? el('span', { class: 'ok' }, ' live') : el('span', { class: 'bad' }, ' no code'));
    fill('contracts', [['OptimismPortal', el('span', {}, ad('l1', PORTAL), ok(cp), ` v${ver}`)], ['L1StandardBridge', el('span', {}, ad('l1', L1BRIDGE), ok(cb), ` → ${short(other)}`)],
      ['DisputeGameFactory', el('span', {}, ad('l1', DGF), ok(cg))], ['L2 message passer', el('span', {}, ad('l2', PASSER))],
      ['Proof maturity', dur(mat)], ['Game finality', dur(fin)]]);
  } catch (e) { fill('contracts', [['Error', el('span', { class: 'bad' }, e.shortMessage || e.message)]]); }
}
async function balances() {
  const [a, b] = await Promise.all([l1.getBalance({ address: AGENT }), l2.getBalance({ address: AGENT })]).catch(() => [null, null]);
  fill('balances', [['Ethereum Sepolia', a === null ? null : `${formatEther(a)} ETH`], ['Unichain Sepolia', b === null ? null : `${formatEther(b)} ETH`], ['Account', ad('l1', AGENT)]]);
}

// ---- status of one crossing, as a row of nodes
async function depositView(hash) {
  const r1 = await l1.getTransactionReceipt({ hash });
  const [h2] = getL2TransactionHashes(r1);
  if (!h2) return el('div', { class: 'bad' }, 'that Ethereum transaction made no deposit');
  const r2 = await l2.getTransactionReceipt({ hash: h2 }).catch(() => null);
  return el('div', { class: 'lane' }, el('span', { class: 'node' }, 'Ethereum ', tx('l1', hash), ` · block ${r1.blockNumber}`), el('span', { class: 'arrow' }, '→'),
    el('span', { class: 'node' }, 'Unichain ', tx('l2', h2), r2 ? el('span', { class: r2.status === 'success' ? 'ok' : 'bad' }, ` · ${r2.status === 'success' ? 'landed' : 'failed'} in block ${r2.blockNumber}`) : el('span', { class: 'warn' }, ' · waiting for the sequencer')));
}
const STEP = { 'waiting-to-prove': 'started; waiting for a dispute game to cover it', 'ready-to-prove': 'ready to prove on Ethereum', 'waiting-to-finalize': 'proven; maturing', 'ready-to-finalize': 'ready to finalize on Ethereum', finalized: 'finalized: the ETH is on Ethereum' };
async function withdrawView(hash, withActions) {
  const r2 = await l2.getTransactionReceipt({ hash });
  const status = await l1.getWithdrawalStatus({ receipt: r2, targetChain: unichainSepolia });
  let when = '';
  try {
    if (status === 'waiting-to-prove') { const t = await l1.getTimeToProve({ receipt: r2, targetChain: unichainSepolia }); when = ` · about ${dur(t.seconds)} to go`; }
    if (status === 'waiting-to-finalize') { const [w] = getWithdrawals(r2); const t = await l1.getTimeToFinalize({ withdrawalHash: w.withdrawalHash, targetChain: unichainSepolia }); when = ` · about ${dur(t.seconds)} to go`; }
  } catch { /* the estimate is optional */ }
  const actions = [];
  if (withActions && status === 'ready-to-prove') actions.push(el('button', { class: 'primary', on: { click: () => prove(r2) } }, 'Prove on Ethereum'));
  if (withActions && status === 'ready-to-finalize') actions.push(el('button', { class: 'primary', on: { click: () => finalize(r2) } }, 'Finalize on Ethereum'));
  return el('div', { class: 'lane' }, el('span', { class: 'node' }, 'Unichain ', tx('l2', hash), ` · block ${r2.blockNumber}`), el('span', { class: 'arrow' }, '→'),
    el('span', { class: 'node' }, 'Ethereum: ', el('span', { class: status === 'finalized' ? 'ok' : status.startsWith('ready') ? 'warn' : '' }, STEP[status] || status), when), ...actions);
}
async function tests() {
  const box = $('tests'); box.className = ''; box.replaceChildren();
  for (const t of TESTS) {
    const row = el('div', {}, el('div', { class: 'muted' }, t.kind === 'deposit' ? 'Deposit · ' : 'Withdrawal · ', t.what));
    box.append(row);
    try { row.append(t.kind === 'deposit' ? await depositView(t.hash) : await withdrawView(t.hash, true)); } catch (e) { row.append(el('div', { class: 'bad' }, e.shortMessage || e.message)); }
  }
}

// ---- writes, by the signed-in wallet
let me = null, provider = null;
document.addEventListener('aplogin', (e) => {
  const d = e.detail; me = d ? getAddress(d.address) : null; provider = d?.provider || null;
  $('depositBtn').disabled = $('withdrawBtn').disabled = !provider;
  $('mine').replaceChildren(!d ? 'Sign in (top right) with a browser wallet first.' : provider ? el('span', {}, 'Signed in as ', ad('l1', me), '. Your wallet will be asked to switch network for each step.') : 'Restored session: sign in again to attach a wallet.');
});
async function onChain(chain) {
  const id = await provider.request({ method: 'eth_chainId' });
  if (Number(id) === chain.id) return;
  try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x' + chain.id.toString(16) }] }); }
  catch (e) {
    if (e?.code !== 4902) throw e;
    await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x' + chain.id.toString(16), chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls.default.http, blockExplorerUrls: [chain.blockExplorers?.default?.url].filter(Boolean) }] });
  }
}
async function send(chain, pub, args, label) {
  try {
    await onChain(chain);
    const w = createWalletClient({ account: me, chain, transport: custom(provider) });
    const { request } = await pub.simulateContract({ account: me, ...args });
    const hash = await w.writeContract(request);
    log(`${label} sent`, '', tx(chain.id === 1301 ? 'l2' : 'l1', hash));
    const r = await pub.waitForTransactionReceipt({ hash });
    log(`${label} ${r.status === 'success' ? 'confirmed' : 'reverted'}`, r.status === 'success' ? 'ok' : 'bad', tx(chain.id === 1301 ? 'l2' : 'l1', hash));
    return hash;
  } catch (e) { log(`${label}: ${e?.code === 4001 ? 'declined in the wallet' : (e.shortMessage || e.message)}`, 'bad'); }
}
const amount = () => parseEther(String($('amount').value || '0'));
$('depositBtn').addEventListener('click', async () => {
  const h = await send(sepolia, l1, { address: L1BRIDGE, abi: ABI, functionName: 'depositETH', args: [200000, '0x'], value: amount() }, 'deposit');
  if (h) { $('kind').value = 'deposit'; $('hash').value = h; lookup(); }
});
$('withdrawBtn').addEventListener('click', async () => {
  const h = await send(unichainSepolia, l2, { address: PASSER, abi: ABI, functionName: 'initiateWithdrawal', args: [me, 100000n, '0x'], value: amount() }, 'withdrawal start');
  if (h) { $('kind').value = 'withdraw'; $('hash').value = h; lookup(); }
});
async function prove(receipt) {
  if (!provider) return log('sign in with a wallet to prove', 'bad');
  try {
    await onChain(sepolia);
    // portal v6 uses fault proofs: the proof is built against the dispute game that covers the withdrawal's block
    const { game, withdrawal } = await l1.waitToProve({ receipt, targetChain: unichainSepolia });
    const args = await l2.buildProveWithdrawal({ withdrawal, game });
    const w = createWalletClient({ account: me, chain: sepolia, transport: custom(provider) }).extend(walletActionsL1());
    const hash = await w.proveWithdrawal({ ...args, account: me, targetChain: unichainSepolia });
    log('prove sent', '', tx('l1', hash));
  } catch (e) { log(`prove: ${e?.code === 4001 ? 'declined in the wallet' : (e.shortMessage || e.message)}`, 'bad'); }
}
async function finalize(receipt) {
  if (!provider) return log('sign in with a wallet to finalize', 'bad');
  try {
    await onChain(sepolia);
    const [withdrawal] = getWithdrawals(receipt);
    const w = createWalletClient({ account: me, chain: sepolia, transport: custom(provider) }).extend(walletActionsL1());
    const hash = await w.finalizeWithdrawal({ targetChain: unichainSepolia, withdrawal });
    log('finalize sent', '', tx('l1', hash));
  } catch (e) { log(`finalize: ${e?.code === 4001 ? 'declined in the wallet' : (e.shortMessage || e.message)}`, 'bad'); }
}
async function lookup() {
  const h = $('hash').value.trim(), box = $('lookup');
  if (!/^0x[0-9a-fA-F]{64}$/.test(h)) { box.replaceChildren(el('span', { class: 'bad' }, 'a 32-byte transaction hash, please')); return; }
  box.replaceChildren(el('span', { class: 'muted' }, 'reading…'));
  try { box.replaceChildren($('kind').value === 'deposit' ? await depositView(h) : await withdrawView(h, true)); }
  catch (e) { box.replaceChildren(el('span', { class: 'bad' }, e.shortMessage || e.message)); }
}
$('lookupBtn').addEventListener('click', lookup);
contracts(); balances(); tests();
setInterval(() => { balances(); tests(); }, 30000);
