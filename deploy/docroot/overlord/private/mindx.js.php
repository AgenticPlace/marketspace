<?php http_response_code(404); __halt_compiler(); ?>
/* mindx.js: the gated page that opens yourname.mindx.eth. The steps and their calldata are deploy/mindx-names.json
 * (deploy/publish_mindx.py), the ones ens/test/rehearse-mindx-mainnet.sh sends; only prices and payee are re-encoded from
 * the fields. Each step is read from the chain, offered only when the one before it is done, dry-run from the connected
 * account, and read back. Only the holder of mindx.eth can sign them; the page refuses any other account.
 * For a fork test: localStorage.overlordMindx = {"rpc": "http://127.0.0.1:8545"}. */
import { createPublicClient, http, encodeFunctionData, parseAbi, keccak256, stringToHex, parseEther, formatEther, getAddress, isAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordMindx') || '{}'); } catch (e) { return {}; } })();
const RPC = OVER.rpc || 'https://ethereum-rpc.publicnode.com', EX = 'https://etherscan.io/';
const REG = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)', 'function getParent() view returns (address parent, string label)', 'function roleCount(uint256 resource) view returns (uint256)', 'function getResource(uint256 anyId) view returns (uint256)']);
// Roles (docs.ens.domains/ensv2/permissioned-registry): the same constants as AgentNamesV2 and deploy/publish_mindx.py.
const PARENT_POWERS = (1n << 12n) | (1n << 20n) | (1n << 24n), SUBREG = (1n << 20n) | (1n << 148n);
const AN = parseAbi(['function REGISTRY() view returns (address)', 'function controller() view returns (address)', 'function payee() view returns (address)', 'function open() view returns (bool)', 'function prices(uint256) view returns (uint256)', 'function reserved(bytes32) view returns (bool)', 'function minted() view returns (uint256)', 'function setPrices(uint256[9] p)', 'function setPayee(address p)', 'function setOpen(bool o)', 'function exclusiveFee() view returns (uint256)', 'function guarded() view returns (bool)', 'function held() view returns (uint256)', 'function setExclusiveFee(uint256 fee)']);
const TIERS = ['1 to 3', '4', '5', '6', '7', '8', '9', '10', '11 or more'];
// the names pages' own ledger, in this browser: same site, same list as both minters
const LEDGER = await import('https://agenticplace.pythai.net/marketspace/names-ledger.js?v=a52cbb7aae').catch(() => null);
const PAI = await import('https://agenticplace.pythai.net/marketspace/pai-oracle.js?v=e91bbdf0d0').catch(() => null);
if (LEDGER) { if (PAI) LEDGER.use(PAI); LEDGER.KINDS.setup = 'mindx.eth setup'; }
const $ = (id) => document.getElementById(id), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase(), short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const el = (t, text, cls) => { const e = document.createElement(t); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const why = (e) => (e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : String((e && (e.shortMessage || e.message)) || e).split('\n')[0].slice(0, 220));
const say = (t, bad) => { $('mn-msg').textContent = t || ''; $('mn-msg').className = bad ? 'bad' : 'muted'; };
const tag = (id, t, c) => { $(id).textContent = t; $(id).className = 'tag ' + (c || ''); };
const S = { M: null, account: null, done: {}, busy: false, holder: null };
const pub = createPublicClient({ transport: http(RPC, { timeout: 20000, batch: true }) });
const wallet = (method, params) => { if (!window.ethereum) throw new Error('No Ethereum wallet was found in this browser.'); return window.ethereum.request({ method, params: params || [] }); };

function prices() { return TIERS.map((t, i) => { const v = $('mn-p' + i).value.trim(); if (!/^\d+(\.\d{1,18})?$/.test(v) || parseEther(v) === 0n) throw new Error('The price for ' + t + ' characters must be a number above 0.'); return parseEther(v); }); }
function fee() { const v = $('mn-fee').value.trim(); if (!/^\d+(\.\d{1,18})?$/.test(v) || parseEther(v) === 0n) throw new Error('The exclusive fee must be a number above 0.'); return parseEther(v); }
function payee() { const v = $('mn-payee').value.trim(); if (!isAddress(v) || /^0x0+$/.test(v)) throw new Error('The payee must be an address.'); return getAddress(v); }
const want = (f) => { try { return f(); } catch (e) { return null; } };

async function read() {
  const M = S.M, reg = { address: M.registry, abi: REG }, an = { address: M.registrar, abi: AN }, eth = { address: M.ethRegistry, abi: REG };
  const [holder, sub, c1, c2, gas] = await Promise.all([pub.readContract({ ...eth, functionName: 'findOwner', args: [M.label] }), pub.readContract({ ...eth, functionName: 'getSubregistry', args: [M.label] }), pub.getCode({ address: M.registry }), pub.getCode({ address: M.registrar }), pub.getGasPrice()]);
  const has = (c) => !!c && c !== '0x', D = { registry: has(c1), registrar: false }; S.holder = holder; let minted = null;
  if (has(c2)) {
    const [r, ctl, pay, open, n, ...p] = await Promise.all([...['REGISTRY', 'controller', 'payee', 'open', 'minted'].map((functionName) => pub.readContract({ ...an, functionName })), ...TIERS.map((_, i) => pub.readContract({ ...an, functionName: 'prices', args: [BigInt(i)] }))]);
    if (!same(r, M.registry) || !same(ctl, holder)) throw new Error('The contract at ' + M.registrar + ' is not the planned registrar. Stop here.');
    D.registrar = true; minted = n; const w = want(prices), y = want(payee);
    D.prices = !!w && p.every((x, i) => x === w[i]); D.payee = same(pay, y); D.open = open;
    D.reserve = (await Promise.all(M.reserved.map((l) => pub.readContract({ ...an, functionName: 'reserved', args: [keccak256(stringToHex(l))] })))).every(Boolean);
    const [fx, gd] = await Promise.all([pub.readContract({ ...an, functionName: 'exclusiveFee' }), pub.readContract({ ...an, functionName: 'guarded' })]);
    const f = want(fee); D.exclusive = fx > 0n && (!f || fx === f); D.guard = gd;
    S.now = { prices: p, payee: pay, fee: fx };
  }
  if (D.registry) { const [g, par] = await Promise.all([pub.readContract({ ...reg, functionName: 'hasRootRoles', args: [1n, M.registrar] }), pub.readContract({ ...reg, functionName: 'getParent' })]); D.grant = g; D.parent = same(par[0], M.ethRegistry) && par[1] === M.label; }
  if (D.registry && D.registrar) D.powers = await pub.readContract({ ...reg, functionName: 'hasRootRoles', args: [PARENT_POWERS, M.registrar] });
  { const res = await pub.readContract({ ...eth, functionName: 'getResource', args: [BigInt(keccak256(stringToHex(M.label)))] }); const n = await pub.readContract({ ...eth, functionName: 'roleCount', args: [res] }); D.lock = (n & (SUBREG * 15n)) === 0n; }
  D.attach = same(sub, M.registry); S.done = D;
  const rows = [['mindx.eth is held by', holder, same(holder, M.holder) ? 'as planned' : 'NOT the planned holder: the addresses below no longer apply'], ['Registry', M.registry, D.registry ? 'there' : 'free'], ['Registrar', M.registrar, D.registrar ? 'there, for this registry' : 'free'], ['Gas price now', Number(gas) / 1e9 + ' gwei', 'the nine required steps took 4.6 million gas in rehearsal, about ' + Number(formatEther(gas * 4600000n)).toFixed(5) + ' ETH; the four optional ones about 0.22 million more']];
  if (minted !== null) rows.push(['Names minted', String(minted), '']);
  if (S.account) rows.push(['Connected', S.account, formatEther(await pub.getBalance({ address: S.account })).slice(0, 9) + ' ETH']);
  $('mn-facts').textContent = ''; for (const [k, v, n] of rows) { const tr = el('tr'), td = el('td'); if (isAddress(v)) { const a = el('a', v, 'mono'); a.href = EX + 'address/' + v; a.target = '_blank'; a.rel = 'noopener'; td.append(a); } else td.append(v); if (n) td.append(' ', el('span', n, 'muted')); tr.append(el('td', k), td); $('mn-facts').append(tr); }
  draw();
}
const isHolder = () => same(S.account, S.holder) && same(S.holder, S.M.holder);
function draw() {
  const M = S.M, D = S.done, next = M.steps.findIndex((s) => !D[s.id]), ol = $('mn-steps'); ol.textContent = '';
  tag('mn-wallet-state', !S.account ? 'not connected' : isHolder() ? 'the holder' : 'not the holder', isHolder() ? 'ok' : S.account ? 'bad' : '');
  const req = M.steps.filter((s) => !s.optional), rd = req.filter((s) => D[s.id]).length, od = M.steps.filter((s) => s.optional && D[s.id]).length;
  tag('mn-state', rd === req.length ? 'open' + (od ? ' · ' + od + ' of ' + (M.steps.length - req.length) + ' optional' : '') : rd + ' of ' + req.length + ' done', rd === req.length ? 'ok' : '');
  M.steps.forEach((s, i) => { const li = el('li', s.what.charAt(0).toUpperCase() + s.what.slice(1) + ' '); li.append(el('span', D[s.id] ? 'done' : i === next ? 'next' : 'later', 'tag ' + (D[s.id] ? 'ok' : '')));
    if (i === next) { const b = el('button', 'Sign step ' + (i + 1), 'cta'); b.type = 'button'; b.id = 'mn-go'; b.disabled = S.busy || !isHolder(); b.addEventListener('click', () => act(s)); li.append(' ', b);
      if (/permanent/.test(s.what)) {   // one-way: the button waits for an explicit tick
        const l = el('label', ' I understand this cannot be undone'), x = el('input'); x.type = 'checkbox'; x.id = 'mn-sure'; b.disabled = true;
        x.addEventListener('change', () => { b.disabled = !x.checked || S.busy || !isHolder(); }); l.prepend(x); li.append(' ', l); } }
    ol.append(li); });
  $('mn-close').hidden = !D.open; $('mn-close').disabled = S.busy || !isHolder();
  if (!S.busy && !$('mn-msg').classList.contains('bad')) say(next < 0 ? 'Names under mindx.eth are open.' : !S.account ? 'Connect the wallet that holds mindx.eth.' : !isHolder() ? 'This account does not hold mindx.eth. Switch to ' + M.holder + ' in the wallet.' : '');
}
function tx(s) {   // the planned calldata, except the two the fields decide
  if (s.id === 'prices') return encodeFunctionData({ abi: AN, functionName: 'setPrices', args: [prices()] });
  if (s.id === 'payee') return encodeFunctionData({ abi: AN, functionName: 'setPayee', args: [payee()] });
  if (s.id === 'exclusive') return encodeFunctionData({ abi: AN, functionName: 'setExclusiveFee', args: [fee()] });
  return s.data;
}
async function same_wallet() {
  if (Number(await wallet('eth_chainId')) !== 1) { try { await wallet('wallet_switchEthereumChain', [{ chainId: '0x1' }]); } catch (e) { throw new Error('Switch the wallet to Ethereum, then try again. Nothing was sent.'); } if (Number(await wallet('eth_chainId')) !== 1) throw new Error('The wallet is not on Ethereum. Nothing was sent.'); }
  const a = (await wallet('eth_accounts'))[0]; if (!same(a, S.account)) { S.account = a ? getAddress(a) : null; throw new Error('The wallet is now on another account. Nothing was sent.'); }
  if (!isHolder()) throw new Error('This account does not hold mindx.eth. Nothing was sent.');
}
async function act(s, override) {
  if (S.busy) return; S.busy = true; $('mn-msg').className = 'muted'; draw(); let err = null;
  try {
    const data = override || tx(s); await same_wallet(); say('Dry run…');
    try { await pub.call({ account: S.account, to: s.to, data }); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
    await same_wallet(); say('Confirm in your wallet: ' + s.what + '.');
    const hash = await wallet('eth_sendTransaction', [{ from: S.account, to: s.to, data }]); say('Sent ' + short(hash) + '. Waiting for Ethereum…');
    const book = (amount, note) => LEDGER && LEDGER.add({ kind: 'setup', name: 'mindx.eth', chain: 'eip155:1', tx: hash, url: EX + 'tx/' + hash, from: S.account, target: s.to, amount, asset: 'ETH', note }).catch(() => {});
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 600000, pollingInterval: 2000 }).catch(async (e) => { await book(null, s.what + '; sent, no receipt seen: look it up before trying again'); throw e; });
    await book(Number(formatEther(rc.gasUsed * rc.effectiveGasPrice)), (rc.status === 'success' ? '' : 'FAILED: reverted; gas only; ') + s.what + '; block ' + rc.blockNumber + ', gas used ' + rc.gasUsed);
    if (rc.status !== 'success') throw new Error('The chain reverted ' + hash + '.');
    await read(); if (!override && !S.done[s.id]) throw new Error('The transaction went through, but the chain does not show the step as done yet. Reload before going on.');
  } catch (e) { err = why(e); }
  S.busy = false; try { await read(); } catch (e) { err = err || why(e); } if (err) say(err, true);
}
async function start() {
  S.M = await (window.overlordGet ? (await window.overlordGet('mindx.json')).json() : (await fetch('mindx.json')).json());
  TIERS.forEach((t, i) => { const l = el('label', t + ' characters'), x = el('input'); x.id = 'mn-p' + i; x.inputMode = 'decimal'; x.value = S.M.pricesEth[i]; l.append(x); $('mn-prices').append(l); });
  $('mn-payee').value = S.M.payee; $('mn-fee').value = S.M.exclusiveFeeEth; $('mn-reserved').textContent = S.M.reserved.join(', ');
  const again = () => { say(''); read().catch((e) => say('Ethereum could not be read: ' + why(e), true)); };
  for (const id of [...TIERS.map((_, i) => 'mn-p' + i), 'mn-payee', 'mn-fee']) $(id).addEventListener('change', again);
  $('mn-connect').addEventListener('click', async () => { try { await wallet('wallet_requestPermissions', [{ eth_accounts: {} }]).catch((e) => { if (e && e.code === 4001) throw e; }); const a = await wallet('eth_requestAccounts'); S.account = a[0] ? getAddress(a[0]) : null; again(); } catch (e) { say(why(e), true); } });
  $('mn-close').addEventListener('click', () => act({ id: 'open', to: S.M.registrar, what: 'close minting' }, encodeFunctionData({ abi: AN, functionName: 'setOpen', args: [false] })));
  if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', (a) => { S.account = a && a[0] ? getAddress(a[0]) : null; again(); });
  await read(); if (S.now) { S.now.prices.some((x) => x > 0n) && S.now.prices.forEach((x, i) => { $('mn-p' + i).value = formatEther(x); }); if (!/^0x0+$/.test(S.now.payee)) $('mn-payee').value = S.now.payee; if (S.now.fee > 0n) $('mn-fee').value = formatEther(S.now.fee); await read(); }
}
start().catch((e) => { tag('mn-state', 'could not read', 'warn'); say('Ethereum could not be read: ' + why(e), true); });
