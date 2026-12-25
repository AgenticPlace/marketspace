<?php http_response_code(404); __halt_compiler(); ?>
/* mindx.js: the gated page that opens yourname.mindx.eth. The steps and their calldata are deploy/mindx-names.json
 * (deploy/publish_mindx.py), the ones ens/test/rehearse-mindx-mainnet.sh sends; only prices and payee are re-encoded from
 * the fields. Each step is read from the chain, offered only when the one before it is done, dry-run from the connected
 * account, and read back. Each names its signer: the wallet that holds mindx.eth, for
 * all of them. The page refuses any other account for a step.
 * For a fork test: localStorage.overlordMindx = {"rpc": "http://127.0.0.1:8545"}. */
import { createPublicClient, http, encodeFunctionData, parseAbi, keccak256, stringToHex, parseEther, formatEther, getAddress, isAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordMindx') || '{}'); } catch (e) { return {}; } })();
const RPC = OVER.rpc || 'https://ethereum-rpc.publicnode.com', EX = 'https://etherscan.io/';
const REG = parseAbi(['function findOwner(string label) view returns (address)', 'function getSubregistry(string label) view returns (address)', 'function roles(uint256 resource, address account) view returns (uint256)', 'function roleCount(uint256 resource) view returns (uint256)', 'function getParent() view returns (address parent, string label)']);
const AN = parseAbi(['function redeem() returns (uint256)', 'function locked() view returns (bool)', 'function REGISTRY() view returns (address)', 'function controller() view returns (address)', 'function payee() view returns (address)', 'function open() view returns (bool)', 'function prices(uint256) view returns (uint256)', 'function reserved(bytes32) view returns (bool)', 'function minted() view returns (uint256)', 'function setPrices(uint256[9] p)', 'function setPayee(address p)', 'function setOpen(bool o)']);
const TIERS = ['1 to 3', '4', '5', '6', '7', '8', '9', '10', '11 or 12'];   // the contract's last slot is 11 or more; it frees 13 or more itself (freeFrom)
// mindX's own ledger, in this browser: the same list as the mindX names page, apart from every other page's
const LEDGER = await import('https://agenticplace.pythai.net/marketspace/mindx-ledger.js?v=1b5e9ff5c7').catch(() => null);
const PAI = await import('https://agenticplace.pythai.net/marketspace/pai-oracle.js?v=e91bbdf0d0').catch(() => null);
if (LEDGER) { if (PAI) LEDGER.use(PAI); LEDGER.KINDS.setup = 'mindx.eth setup'; }
const $ = (id) => document.getElementById(id), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase(), short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const el = (t, text, cls) => { const e = document.createElement(t); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const why = (e) => (e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : String((e && (e.shortMessage || e.message)) || e).split('\n')[0].slice(0, 220));
const say = (t, bad) => { $('mn-msg').textContent = t || ''; $('mn-msg').className = bad ? 'bad' : 'muted'; };
const tag = (id, t, c) => { $(id).textContent = t; $(id).className = 'tag ' + (c || ''); };
const S = { M: null, account: null, done: {}, busy: false, holder: null };
const pub = createPublicClient({ transport: http(RPC, { timeout: 20000, batch: true }) });
const QUIET = { eth_accounts: 1, eth_chainId: 1 };   // answered without a prompt, so no answer means the wallet is asleep or locked
const wallet = (method, params) => { if (!window.ethereum) throw new Error('No Ethereum wallet was found in this browser.'); const r = window.ethereum.request({ method, params: params || [] });
  return QUIET[method] ? Promise.race([r, new Promise((_, no) => setTimeout(() => no(new Error('The wallet did not answer. Open and unlock it, then reload this page. Nothing was sent.')), 8000))]) : r; };
const TXS = (() => { try { return JSON.parse(localStorage.getItem('mindxStepTx') || '{}'); } catch (e) { return {}; } })();   // step id -> transaction signed on this page
const proven = {};   // step id -> hash, once the chain shows that transaction from the planned signer to the step's target, succeeded
async function prove(M) {
  const all = { ...(M.receipts || {}), ...TXS };
  await Promise.all(M.steps.filter((s) => all[s.id] && !proven[s.id]).map(async (s) => { try { const h = all[s.id], [x, rc] = await Promise.all([pub.getTransaction({ hash: h }), pub.getTransactionReceipt({ hash: h })]); if (same(x.from, s.from) && same(x.to, s.to) && rc.status === 'success') proven[s.id] = h; } catch (e) { /* no link rather than an unchecked one */ } }));
}

function prices() { return TIERS.map((t, i) => { const v = $('mn-p' + i).value.trim(); if (!/^\d+(\.\d{1,18})?$/.test(v) || parseEther(v) === 0n) throw new Error('The price for ' + t + ' characters must be a number above 0.'); return parseEther(v); }); }
function payee() { const v = $('mn-payee').value.trim(); if (!isAddress(v) || /^0x0+$/.test(v)) throw new Error('The payee must be an address.'); return getAddress(v); }
const want = (f) => { try { return f(); } catch (e) { return null; } };

async function read() {
  const M = S.M, reg = { address: M.registry, abi: REG }, an = { address: M.registrar, abi: AN }, eth = { address: M.ethRegistry, abi: REG };
  const [holder, sub, c1, c2, gas] = await Promise.all([pub.readContract({ ...eth, functionName: 'findOwner', args: [M.label] }), pub.readContract({ ...eth, functionName: 'getSubregistry', args: [M.label] }), pub.getCode({ address: M.registry }), pub.getCode({ address: M.registrar }), pub.getGasPrice()]);
  const has = (c) => !!c && c !== '0x', D = { registry: has(c1), registrar: false }; S.holder = holder; let minted = null;
  if (has(c2)) {
    const [r, ctl, pay, open, n, ...p] = await Promise.all([...['REGISTRY', 'controller', 'payee', 'open', 'minted'].map((functionName) => pub.readContract({ ...an, functionName })), ...TIERS.map((_, i) => pub.readContract({ ...an, functionName: 'prices', args: [BigInt(i)] }))]);
    if (!same(r, M.registry) || !same(ctl, M.deployer)) throw new Error('The contract at ' + M.registrar + ' is not the planned registrar. Stop here.');
    D.registrar = true; minted = n; const w = want(prices), y = want(payee);
    D.prices = !!w && p.every((x, i) => x === w[i]); D.payee = same(pay, y); D.open = open; D.lock = await pub.readContract({ ...an, functionName: 'locked' });
    D.reserve = (await Promise.all(M.reserved.map((l) => pub.readContract({ ...an, functionName: 'reserved', args: [keccak256(stringToHex(l))] })))).every(Boolean);
    S.now = { prices: p, payee: pay };
  }
  if (D.registry) { const right = (a) => pub.readContract({ ...reg, functionName: 'roles', args: [0n, a] }), [mine, its, count, par] = await Promise.all([right(M.holder), right(M.registrar), pub.readContract({ ...reg, functionName: 'roleCount', args: [0n] }), pub.readContract({ ...reg, functionName: 'getParent' })]);
    // before mindx.eth is attached, its holder must have exactly the planned rights and the registrar one; nobody else any
    if (!same(sub, M.registry) && (mine !== BigInt(M.holderRoles) || its !== 1n || count !== BigInt(M.holderRoles) + 1n)) throw new Error('The rights on the registry at ' + M.registry + ' are not the planned ones. Do not attach mindx.eth to it. Stop here.');
    S.allowed = (its & 1n) === 1n; D.parent = same(par[0], M.ethRegistry) && par[1] === M.label; }
  D.attach = same(sub, M.registry);
  // SignedMint: there, and built for this registrar. Anything else at that address is not it
  if (M.signedMint) { const qc = await pub.getCode({ address: M.signedMint }); if (has(qc)) { const n = await pub.readContract({ address: M.signedMint, abi: parseAbi(['function NAMES() view returns (address)']), functionName: 'NAMES' }).catch(() => null);
    if (!same(n, M.registrar)) throw new Error('The contract at ' + M.signedMint + ' is not the planned SignedMint. Stop here.'); D.quotes = true; } }
  S.done = D; prove(M).then(draw, () => {});
  const rows = [['mindx.eth is held by', holder, same(holder, M.holder) ? 'as planned' : 'NOT the planned holder: the addresses below no longer apply'], ['Registry', M.registry, D.registry ? 'there' : 'free'], ['Registrar', M.registrar, D.registrar ? 'there, for this registry' : 'free'], ...(M.signedMint ? [['SignedMint', M.signedMint, D.quotes ? 'there, for this registrar: names can be sold by signature' : 'free: step 10 places it']] : []), ['Gas price now', Number(gas) / 1e9 + ' gwei', 'left to pay, about: ' + [...new Set([M.deployer, M.holder])].map((a) => Number(formatEther(gas * BigInt(M.steps.filter((s) => !D[s.id] && same(s.from, a)).reduce((n, s) => n + s.gas, 0)))).toFixed(5) + ' ETH by ' + named(a)).join(', ')]];
  S.held = D.registrar ? await pub.getBalance({ address: M.registrar }) : 0n;
  if (minted !== null) rows.push(['Names minted', String(minted), ''], ['Held by the minter', formatEther(S.held) + ' ETH', 'every price and fee, redeemed to ' + S.now.payee]);
  if (D.registry && !S.allowed) rows.push(['Permission', 'withdrawn', 'mindx.eth\'s holder has taken the registrar\'s right away: nothing mints']);
  if (S.account) rows.push(['Connected', S.account, formatEther(await pub.getBalance({ address: S.account })).slice(0, 9) + ' ETH']);
  $('mn-facts').textContent = ''; for (const [k, v, n] of rows) { const tr = el('tr'), td = el('td'); if (isAddress(v)) { const a = el('a', v, 'mono'); a.href = EX + 'address/' + v; a.target = '_blank'; a.rel = 'noopener'; td.append(a); } else td.append(v); if (n) td.append(' ', el('span', n, 'muted')); tr.append(el('td', k), td); $('mn-facts').append(tr); }
  draw();
}
const named = (a) => (same(a, S.M.holder) ? 'mindx.eth' : 'another account');
const signs = (a) => same(S.account, a) && (!same(a, S.M.holder) || same(S.holder, a)); // the holder only while it still holds mindx.eth
function draw() {
  const M = S.M, D = S.done, next = M.steps.findIndex((s) => !D[s.id]), turn = next < 0 ? M.deployer : M.steps[next].from, ol = $('mn-steps'); ol.textContent = '';
  tag('mn-wallet-state', !S.account ? 'not connected' : signs(turn) ? named(turn) : 'not ' + named(turn), signs(turn) ? 'ok' : S.account ? 'bad' : '');
  tag('mn-state', next < 0 ? 'open and locked' : D.open && D.lock ? 'open and locked, ' + next + ' of ' + M.steps.length + ' done' : D.open ? 'open, not locked' : next + ' of ' + M.steps.length + ' done', next < 0 || (D.open && D.lock) ? 'ok' : '');
  M.steps.forEach((s, i) => { const li = el('li', s.what.charAt(0).toUpperCase() + s.what.slice(1) + ' '); const mark = el(D[s.id] && proven[s.id] ? 'a' : 'span', D[s.id] ? '\u2713 done' : i === next ? 'next' : 'later', 'tag ' + (D[s.id] ? 'ok' : ''));
    if (D[s.id] && proven[s.id]) { mark.href = EX + 'tx/' + proven[s.id]; mark.target = '_blank'; mark.rel = 'noopener'; mark.title = 'The transaction, on Etherscan: ' + proven[s.id]; mark.style.textDecoration = 'none'; }
    li.append(el('span', '(' + named(s.from) + ') ', 'muted'), mark);
    if (i === next) { const b = el('button', 'Sign step ' + (i + 1), 'cta'); b.type = 'button'; b.id = 'mn-go'; b.disabled = S.busy || !signs(s.from); b.addEventListener('click', () => act(s)); li.append(' ', b); } ol.append(li); });
  const rd = $('mn-redeem'); rd.hidden = !D.registrar || !S.held; rd.disabled = S.busy || !(signs(M.deployer) || (S.now && same(S.account, S.now.payee))); if (S.held) rd.textContent = 'Redeem ' + formatEther(S.held) + ' ETH to ' + short(S.now.payee);
  $('mn-close').hidden = !D.open; $('mn-close').disabled = S.busy || !signs(M.deployer);
  if (!S.busy && !$('mn-msg').classList.contains('bad')) say(next < 0 ? 'Names under mindx.eth are open, and can be made sovereign.' : !S.account ? 'Connect the wallet of ' + named(turn) + '.' : !signs(turn) ? 'Step ' + (next + 1) + ' is signed by ' + named(turn) + '. Switch to ' + turn + ' in the wallet.' : '');
}
function tx(s) {   // the planned calldata, except the two the fields decide
  if (s.id === 'prices') return encodeFunctionData({ abi: AN, functionName: 'setPrices', args: [prices()] });
  if (s.id === 'payee') return encodeFunctionData({ abi: AN, functionName: 'setPayee', args: [payee()] });
  return s.data;
}
async function same_wallet(from) {
  if (Number(await wallet('eth_chainId')) !== 1) { try { await wallet('wallet_switchEthereumChain', [{ chainId: '0x1' }]); } catch (e) { throw new Error('Switch the wallet to Ethereum, then try again. Nothing was sent.'); } if (Number(await wallet('eth_chainId')) !== 1) throw new Error('The wallet is not on Ethereum. Nothing was sent.'); }
  const a = (await wallet('eth_accounts'))[0]; if (!same(a, S.account)) { S.account = a ? getAddress(a) : null; throw new Error('The wallet is now on another account. Nothing was sent.'); }
  if (!signs(from)) throw new Error('This step is signed by ' + named(from) + '. Nothing was sent.');
}
async function act(s, override) {
  if (S.busy) return; S.busy = true; $('mn-msg').className = 'muted'; draw(); let err = null;
  try {
    const data = override || tx(s); await same_wallet(s.from); say('Dry run…');
    try { await pub.call({ account: S.account, to: s.to, data }); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
    await same_wallet(s.from); say('Confirm in your wallet: ' + s.what + '.');
    const hash = await wallet('eth_sendTransaction', [{ from: S.account, to: s.to, data }]); if (!override) { TXS[s.id] = hash; try { localStorage.setItem('mindxStepTx', JSON.stringify(TXS)); } catch (e) { /* the link is a convenience */ } } say('Sent ' + short(hash) + '. Waiting for Ethereum…');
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
  $('mn-payee').value = S.M.payee; $('mn-reserved').textContent = S.M.reserved.join(', ');
  const again = () => { say(''); read().catch((e) => say('Ethereum could not be read: ' + why(e), true)); };
  for (const id of [...TIERS.map((_, i) => 'mn-p' + i), 'mn-payee']) $(id).addEventListener('change', again);
  $('mn-connect').addEventListener('click', async () => { try { say('Waiting for the wallet. If nothing opens, look for a prompt in the wallet itself.'); if (S.account) await wallet('wallet_requestPermissions', [{ eth_accounts: {} }]).catch((e) => { if (e && e.code === 4001) throw e; }); /* a second press asks the wallet to choose again */ const a = await wallet('eth_requestAccounts'); S.account = a[0] ? getAddress(a[0]) : null; again(); } catch (e) { say(why(e), true); } });
  $('mn-redeem').addEventListener('click', () => act({ id: 'redeem', to: S.M.registrar, from: signs(S.M.deployer) ? S.M.deployer : S.now.payee, what: 'redeem the payments held by the minter' }, encodeFunctionData({ abi: AN, functionName: 'redeem', args: [] })));
  $('mn-close').addEventListener('click', () => act({ id: 'open', to: S.M.registrar, from: S.M.deployer, what: 'close minting' }, encodeFunctionData({ abi: AN, functionName: 'setOpen', args: [false] })));
  if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', (a) => { S.account = a && a[0] ? getAddress(a[0]) : null; again(); });
  if (window.ethereum) await wallet('eth_accounts').then((a) => { if (a && a[0]) S.account = getAddress(a[0]); }).catch(() => {});   // an account the wallet already shows this page: no prompt
  await read(); if (S.now) { S.now.prices.some((x) => x > 0n) && S.now.prices.forEach((x, i) => { $('mn-p' + i).value = formatEther(x); }); if (!/^0x0+$/.test(S.now.payee)) $('mn-payee').value = S.now.payee; await read(); }
}
start().catch((e) => { tag('mn-state', 'could not read', 'warn'); say('Ethereum could not be read: ' + why(e), true); });
