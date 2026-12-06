/* uniswap.js: the Uniswap judges' page. Reads AgentHolderFeeHook on Unichain Sepolia (addresses in hook.json) and
 * lets a visitor swap test tokens through HolderSwapRouter before and after minting an agent pass. Every send is
 * simulated first. Library: viem 2.58.8 on esm.sh. */
import { createPublicClient, createWalletClient, custom, http, parseAbi, isAddress, getAddress, maxUint256 } from 'https://esm.sh/viem@2.58.8';

const ABI = parseAbi([
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'function baseFee() view returns (uint24)', 'function holderFee() view returns (uint24)', 'function inft() view returns (address)',
  'function feeForSwapper(address swapper) view returns (uint24)', 'function isHolder(address account) view returns (bool)',
  'function isTrustedRouter(address router) view returns (bool)',
  'function swapExactIn(PoolKey key, bool zeroForOne, uint128 amountIn, uint128 minAmountOut, uint160 sqrtPriceLimitX96, uint256 deadline, bytes hookData) returns (uint256 amountOut)',
  'function mint() returns (uint256)', 'function mint(address to, uint256 amount)', 'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address) view returns (uint256)', 'function allowance(address owner, address spender) view returns (uint256)', 'function totalSupply() view returns (uint256)',
]);
const ONE = 10n ** 18n, DYNAMIC_FEE = 0x800000, MIN_PRICE = 4295128740n;
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const link = (href, text) => { const a = el('a', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const pct = (pips) => (Number(pips) / 10000).toFixed(4) + '%';
const reason = (e) => ((e && (e.shortMessage || e.message)) || String(e)).split('\n')[0];
const say = (t) => { $('un-msg').textContent = t || ''; };

let H, pub, account = null, chain;
const key = () => ({ currency0: H.token0, currency1: H.token1, fee: DYNAMIC_FEE, tickSpacing: H.tickSpacing, hooks: H.AgentHolderFeeHook });
const read = (address, functionName, args) => pub.readContract({ address, abi: ABI, functionName, args });
const tx = (h) => H.explorer + '/tx/' + h;
function log(text, hash) { const li = el('li', text + ' '); if (hash) li.append(link(tx(hash), 'view')); $('un-log').append(li); }
function row(tb, cells) { const tr = el('tr'); for (const c of cells) { const td = el('td'); td.append(c); tr.append(td); } $(tb).append(tr); }

async function ask() {
  const a = $('un-addr').value.trim();
  if (!isAddress(a)) { $('un-fee').textContent = ''; $('un-fee-why').textContent = 'Type an address starting 0x, 42 characters.'; return; }
  try {
    const [fee, holder] = await Promise.all([read(H.AgentHolderFeeHook, 'feeForSwapper', [getAddress(a)]), read(H.AgentHolderFeeHook, 'isHolder', [getAddress(a)])]);
    $('un-fee').textContent = pct(fee);
    $('un-fee-why').textContent = holder ? 'This address holds an agent pass, or is an agent\'s own account, so it pays the holder fee.' : 'This address holds no agent pass, so it pays the base fee. Mint a pass below and ask again.';
  } catch (e) { $('un-fee-why').textContent = reason(e); }
}

async function send(address, functionName, args) {
  await pub.simulateContract({ address, abi: ABI, functionName, args, account });
  const wallet = createWalletClient({ account, transport: custom(window.ethereum) });
  await window.APChains.connect(H.chainId);
  const hash = await wallet.writeContract({ chain, address, abi: ABI, functionName, args });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error('The transaction was refused on chain.');
  return r;
}
async function refresh() {
  const [bal, allow, holds] = await Promise.all([read(H.token0, 'balanceOf', [account]), read(H.token0, 'allowance', [account, H.HolderSwapRouter]), read(H.AgentPass, 'balanceOf', [account])]);
  $('un-tokens').disabled = false; $('un-swap').disabled = !(bal >= ONE && allow >= ONE); $('un-pass').disabled = holds > 0n;
  $('un-pass').textContent = holds > 0n ? 'You hold an agent pass' : 'Mint a free agent pass';
  $('un-addr').value = account; ask();
}
async function act(button, fn) {
  button.disabled = true;
  try { await fn(); } catch (e) { say(reason(e)); }
  if (account) refresh().catch(() => {});
}

$('un-ask').addEventListener('click', ask);
$('un-connect').addEventListener('click', () => act($('un-connect'), async () => {
  account = getAddress(await window.APChains.connect(H.chainId));
  $('un-connect').textContent = 'Connected: ' + account.slice(0, 6) + '…' + account.slice(-4); say('');
}).then(() => { if (!account) $('un-connect').disabled = false; }));
// Signed in through the tour and already on this chain: step 1 is done, and asking again would open no prompt.
let resumed = false;
async function resume() {
  if (resumed || account || !H || !window.ethereum || !(window.APTour && window.APTour.account())) return;
  if (parseInt(await window.ethereum.request({ method: 'eth_chainId' }), 16) !== H.chainId) return;
  resumed = true; $('un-connect').click();
}
document.addEventListener('aptour', () => { resume().catch(() => {}); });
resume().catch(() => {});
$('un-tokens').addEventListener('click', () => act($('un-tokens'), async () => {
  say('Confirm in your wallet: 100 test tokens…');
  const r1 = await send(H.token0, 'mint', [account, 100n * ONE]); log('Received 100 test tokens.', r1.transactionHash);
  if (await read(H.token0, 'allowance', [account, H.HolderSwapRouter]) < ONE) {
    say('Confirm once more: allow the router to take them when you swap…');
    const r2 = await send(H.token0, 'approve', [H.HolderSwapRouter, maxUint256]); log('The router may now swap your test tokens.', r2.transactionHash);
  }
  say('Ready to swap.');
}));
$('un-swap').addEventListener('click', () => act($('un-swap'), async () => {
  say('Confirm the swap in your wallet…');
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const r = await send(H.HolderSwapRouter, 'swapExactIn', [key(), true, ONE, 0n, MIN_PRICE, deadline, '0x']);
  // PoolManager's Swap event ends with the fee that was charged
  const ev = r.logs.find((l) => l.address.toLowerCase() === H.PoolManager.toLowerCase() && l.data.length >= 2 + 64 * 6);
  const fee = ev ? BigInt('0x' + ev.data.slice(-64)) : null;
  log('Swapped 1 test token. Fee charged: ' + (fee === null ? 'see the transaction' : pct(fee)) + '.', r.transactionHash);
  say(fee === null ? 'Swapped.' : 'You were charged ' + pct(fee) + '.');
}));
$('un-pass').addEventListener('click', () => act($('un-pass'), async () => {
  say('Confirm in your wallet: one free agent pass…');
  const r = await send(H.AgentPass, 'mint', []); log('You hold an agent pass. Swap again to see the lower fee.', r.transactionHash);
  say('Pass minted. Swap again.');
}));

(async () => {
  try {
    H = await (await fetch('hook.json')).json();
    pub = createPublicClient({ transport: http(H.rpc) });
    chain = { id: H.chainId, name: H.network, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [H.rpc] } } };
    const [base, holder, token, trusted, passes] = await Promise.all([
      read(H.AgentHolderFeeHook, 'baseFee'), read(H.AgentHolderFeeHook, 'holderFee'), read(H.AgentHolderFeeHook, 'inft'),
      read(H.AgentHolderFeeHook, 'isTrustedRouter', [H.HolderSwapRouter]), read(H.AgentPass, 'totalSupply'),
    ]);
    const a = (addr) => link(H.explorer + '/address/' + addr, addr);
    row('un-facts', ['Network', H.network + ' (chain ' + H.chainId + ')']);
    row('un-facts', ['The hook', a(H.AgentHolderFeeHook)]);
    row('un-facts', ['Uniswap\'s PoolManager', a(H.PoolManager)]);
    row('un-facts', ['Fee for everyone', pct(base)]);
    row('un-facts', ['Fee for agents and holders', pct(holder)]);
    row('un-facts', ['The agent token it checks', a(token)]);
    row('un-facts', ['Our router', a(H.HolderSwapRouter)]);
    row('un-facts', ['The hook trusts that router', trusted ? 'yes' : 'no']);
    row('un-facts', ['Agent passes minted so far', String(passes)]);
    for (const s of H.swaps) row('un-swaps', [s.who, pct(s.feePips), link(tx(s.hash), s.hash.slice(0, 18) + '…')]);
    $('un-state').textContent = 'live'; $('un-state').className = 'tag ok';
    $('un-addr').value = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0'; ask();
    resume().catch(() => {});
  } catch (e) { $('un-state').textContent = reason(e); $('un-state').className = 'tag warn'; }
})();
