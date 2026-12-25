/* transfer.js: step 0, on this machine only. Moves mindx.eth from the wallet that holds it today to the wallet the plan
 * names as holder (mindx.json "holder"), with one safeTransferFrom on ENS's ETHRegistry: the call rehearsed on a copy
 * of Ethereum on 2026-12-24. Offered only to the account the chain names as owner, dry-run first, read back after.
 * It holds no key: the wallet signs. For a fork test: localStorage.overlordMindx = {"rpc": "http://127.0.0.1:8577"}. */
import { createPublicClient, http, encodeFunctionData, parseAbi, keccak256, stringToHex, getAddress, formatEther } from 'https://esm.sh/viem@2.58.8';

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordMindx') || '{}'); } catch (e) { return {}; } })();
const pub = createPublicClient({ transport: http(OVER.rpc || 'https://ethereum-rpc.publicnode.com', { timeout: 20000 }) });
const REG = parseAbi(['function findOwner(string label) view returns (address)', 'function getTokenId(uint256 anyId) view returns (uint256)', 'function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)']);
const $ = (id) => document.getElementById(id), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const wallet = (method, params) => { if (!window.ethereum) throw new Error('No Ethereum wallet was found in this browser.'); return window.ethereum.request({ method, params: params || [] }); };
const why = (e) => (e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : String((e && (e.shortMessage || e.message)) || e).split('\n')[0].slice(0, 220));
const say = (t, bad) => { $('mt-msg').textContent = t || ''; $('mt-msg').className = bad ? 'bad' : 'muted'; };
const S = { M: null, owner: null, account: null, busy: false };

async function read() {
  S.owner = getAddress(await pub.readContract({ address: S.M.ethRegistry, abi: REG, functionName: 'findOwner', args: [S.M.label] }));
  try { S.account = window.ethereum ? ((await wallet('eth_accounts'))[0] || null) : null; } catch (e) { S.account = null; }
  const moved = same(S.owner, S.M.holder), mine = same(S.account, S.owner);
  const bal = await pub.getBalance({ address: S.M.holder }).catch(() => null);
  $('mt-owner').textContent = S.owner; $('mt-new').textContent = S.M.holder; $('mt-bal').textContent = bal == null ? 'not read' : formatEther(bal) + ' ETH';
  $('mt-state').textContent = moved ? 'done' : 'not yet'; $('mt-state').className = 'tag ' + (moved ? 'ok' : '');
  $('mt-form').hidden = moved; $('mt-go').disabled = S.busy || moved || !mine || !$('mt-sure').checked;
  if (!S.busy && !$('mt-msg').classList.contains('bad')) say(moved ? 'mindx.eth is held by the new wallet. Go on with the steps below, signed by it.' : !S.account ? 'Connect the wallet that holds mindx.eth today (button in “The wallet”, below).' : !mine ? 'The connected account is not the one that holds mindx.eth. Switch to ' + S.owner + ' in the wallet.' : !$('mt-sure').checked ? 'Tick the box once the new wallet\'s key is imported and tested.' : 'Ready: one transaction, from ' + S.owner + '.');
}
async function go() {
  if (S.busy) return; S.busy = true; $('mt-msg').className = 'muted'; let err = null;
  try {
    await read();
    if (same(S.owner, S.M.holder)) throw new Error('mindx.eth is already held by the new wallet. Nothing was sent.');
    if (Number(await wallet('eth_chainId')) !== 1) { try { await wallet('wallet_switchEthereumChain', [{ chainId: '0x1' }]); } catch (e) { throw new Error('Switch the wallet to Ethereum, then try again. Nothing was sent.'); } if (Number(await wallet('eth_chainId')) !== 1) throw new Error('The wallet is not on Ethereum. Nothing was sent.'); }
    const from = getAddress((await wallet('eth_accounts'))[0] || '0x0000000000000000000000000000000000000000');
    if (!same(from, S.owner)) throw new Error('The connected account does not hold mindx.eth. Nothing was sent.');
    const id = await pub.readContract({ address: S.M.ethRegistry, abi: REG, functionName: 'getTokenId', args: [BigInt(keccak256(stringToHex(S.M.label)))] });
    const data = encodeFunctionData({ abi: REG, functionName: 'safeTransferFrom', args: [from, getAddress(S.M.holder), id, 1n, '0x'] });
    say('Dry run…'); try { await pub.call({ account: from, to: S.M.ethRegistry, data }); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
    say('Confirm in your wallet: transfer mindx.eth to ' + S.M.holder + '.');
    const hash = await wallet('eth_sendTransaction', [{ from, to: S.M.ethRegistry, data }]); say('Sent ' + hash + '. Waiting for Ethereum…');
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 600000, pollingInterval: 2000 });
    if (rc.status !== 'success') throw new Error('The chain reverted ' + hash + '. mindx.eth did not move.');
    await read(); if (!same(S.owner, S.M.holder)) throw new Error('The transaction went through, but the chain does not show the new holder yet. Reload before going on.');
    say('Done in block ' + rc.blockNumber + ': https://etherscan.io/tx/' + hash);
  } catch (e) { err = why(e); }
  S.busy = false; try { await read(); } catch (e) { err = err || why(e); } if (err) say(err, true);
}
async function start() {
  S.M = await (await fetch('mindx.json')).json();
  $('mt-go').addEventListener('click', go); $('mt-sure').addEventListener('change', () => { say(''); read(); });
  if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', () => { say(''); read().catch(() => {}); });
  $('mn-connect').addEventListener('click', () => setTimeout(() => read().catch(() => {}), 1500));
  await read(); setInterval(() => { if (!S.busy) read().catch(() => {}); }, 15000);
}
start().catch((e) => say('Ethereum could not be read: ' + why(e), true));
