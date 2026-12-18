<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/deploy.js: the OVERLORD places NameRegistry (our own registry for bankon.eth names) through the Create3d
 * factory and opens it, from the wallet, one step at a time.
 *   1. the wallet and the chain: is the factory there, what address will this wallet's deployment get, is it taken
 *   2. deploy: Create3d.deploy(salt, creation code + constructor arguments)
 *   3. set up: prices, payee, reserved labels, the parent's own resolver (Ethereum), open
 *   4. ENS (Ethereum only): the wallet where the wrapped bankon.eth sits points the name at the registry; undo beside it
 * Every step shows what the chain holds now, is dry-run from the connected address before the wallet opens, and is
 * read back afterwards. What is deployed comes from deploy/name-registry.json (written by deploy/publish.py).
 * Library: viem 2.58.8 on esm.sh, as overlord/names.js. For a fork test set localStorage.overlordDeploy = {"rpc":{"1":"http://127.0.0.1:8545"}}. */
import { createPublicClient, http, encodeFunctionData, encodeAbiParameters, keccak256, parseEther, formatEther, formatUnits, getAddress, isAddress, getContractAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordDeploy') || '{}'); } catch (e) { return {}; } })();
const ZERO = '0x0000000000000000000000000000000000000000';
const fn = (name, inputs, outputs, mut) => ({ type: 'function', name, stateMutability: mut || (outputs ? 'view' : 'nonpayable'), inputs: inputs.map((t) => ({ type: t })), outputs: (outputs || []).map((t) => ({ type: t })) });
const FACTORY = [fn('deploy', ['bytes32', 'bytes'], ['address'], 'payable'), fn('addressOf', ['address', 'bytes32'], ['address']), fn('isDeployed', ['address', 'bytes32'], ['bool'])];
const NR = [fn('owner', [], ['address']), fn('PARENT', [], ['bytes32']), fn('TOKEN', [], ['address']), fn('payee', [], ['address']), fn('open', [], ['bool']), fn('parentResolver', [], ['address']),
  fn('prices', ['uint256'], ['uint256']), fn('rate', [], ['address']), fn('setRate', ['address']), fn('reserved', ['bytes32'], ['bool']), fn('totalSupply', [], ['uint256']),
  fn('setPrices', ['uint256[9]']), fn('setPayee', ['address']), fn('reserve', ['string[]', 'bool']), fn('setParentResolver', ['address']), fn('setOpen', ['bool'])];
const WRAPPER = [fn('ownerOf', ['uint256'], ['address']), fn('setResolver', ['bytes32', 'address'])];
const REGISTRY = [fn('resolver', ['bytes32'], ['address'])];
const ERC20 = [fn('decimals', [], ['uint8']), fn('symbol', [], ['string']), fn('balanceOf', ['address'], ['uint256']), fn('allowance', ['address', 'address'], ['uint256']), fn('approve', ['address', 'uint256'], ['bool'], 'nonpayable')];
const RENEWER = [fn('isRenewable', ['string'], ['bool']), fn('getRenewPrice', ['string', 'uint64', 'address'], ['uint256']),
  { type: 'function', name: 'renew', stateMutability: 'nonpayable', outputs: [], inputs: [{ type: 'tuple', components: [{ type: 'string', name: 'label' }, { type: 'uint64', name: 'duration' }, { type: 'bytes32', name: 'referrer' }] }, { type: 'address' }] }];
const BASEREG = [fn('nameExpires', ['uint256'], ['uint256'])];
const YEAR = 31536000n, day = (t) => new Date(Number(t) * 1000).toISOString().slice(0, 10);
const TIERS = ['1 to 3', '4', '5', '6', '7', '8', '9', '10', '11 or more'];

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const S = { M: null, chain: null, pub: null, account: null, walletChain: null, at: null, live: false, busy: false, st: {}, unit: { symbol: 'ETH', decimals: 18 } };

function tag(id, text, cls) { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); }
function say(id, text, bad) { $(id).textContent = text; $(id).className = bad ? 'bad' : 'muted'; }
function link(text, href) { const a = el('a', text, 'mono'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
function facts(id, rows) { const tb = $(id); tb.textContent = ''; rows.forEach(([k, v, href, note]) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(href ? link(v, href) : v); if (note) td.append(el('span', ' ' + note, 'muted')); tr.append(td); tb.append(tr); }); }
function why(e) { return (e && (e.shortMessage || e.details || e.message) || String(e)).split('\n')[0].slice(0, 220); }
const ex = (path) => S.chain.explorer + '/' + path;

async function send(to, data, msgId, label) {
  // dry run from the connected address, then the wallet, then the receipt
  say(msgId, 'Dry run: ' + label + '…');
  try { await S.pub.call({ account: S.account, to, data }); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
  let gas; try { gas = await S.pub.estimateGas({ account: S.account, to, data }); } catch (e) { gas = null; }
  say(msgId, 'Confirm in your wallet: ' + label + (gas ? ' (about ' + gas.toLocaleString('en-US') + ' gas)' : '') + '.');
  const tx = { from: S.account, to, data }; if (gas) tx.gas = '0x' + (gas * 12n / 10n).toString(16);
  const hash = await window.ethereum.request({ method: 'eth_sendTransaction', params: [tx] });
  say(msgId, 'Sent ' + short(hash) + '. Waiting for the chain…');
  const rc = await S.pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
  if (rc.status !== 'success') throw new Error('The transaction ' + hash + ' was reverted by the chain.');
  return { hash, gas: rc.gasUsed };
}
function guard(msgId, f) { return async () => { if (S.busy) return; S.busy = true; try { await f(); } catch (e) { say(msgId, e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : why(e), true); } S.busy = false; await read(); }; }

function initCode(token, owner) {
  return S.M.creationCode + encodeAbiParameters([{ type: 'bytes32' }, { type: 'string' }, { type: 'address' }, { type: 'address' }], [S.M.parentNode, S.M.parent, token, owner]).slice(2);
}

async function read() {
  const M = S.M, c = S.chain, pub = S.pub;
  const rows = [['Chain', c.name + ' (' + c.chainId + ')'], ['Role', c.role]];
  try {
    const code = await pub.getCode({ address: M.factory });
    const okF = !!code && keccak256(code) === M.factoryCodeHash;
    rows.push(['Create3d factory', M.factory, ex('address/' + M.factory), okF ? 'present, code as recorded' : 'NOT at this address on this chain']);
    await readFactory(code, okF);
    // Once the planned deployer has placed the registry, that is the registry, whichever wallet is connected (the
    // wallet that signs the ENS step is a different one). Before that, show what the connected wallet would get.
    const planned = okF ? await pub.readContract({ address: M.factory, abi: FACTORY, functionName: 'isDeployed', args: [M.deployer, M.saltBytes32] }) : false;
    const who = planned ? M.deployer : (S.account || M.deployer);
    S.at = okF ? await pub.readContract({ address: M.factory, abi: FACTORY, functionName: 'addressOf', args: [who, M.saltBytes32] }) : null;
    S.live = planned || (okF ? await pub.readContract({ address: M.factory, abi: FACTORY, functionName: 'isDeployed', args: [who, M.saltBytes32] }) : false);
    rows.push(['Salt', '"' + M.salt + '"']);
    rows.push(['Deploying account', who, ex('address/' + who), planned ? "bankon.eth's address deployed it" : S.account ? (same(who, M.deployer) ? "bankon.eth's address, as planned" : 'NOT the planned deployer ' + short(M.deployer) + ': the address below differs from the plan on every chain') : 'the planned deployer; connect to check yours']);
    if (S.at) rows.push(['Registry address', S.at, ex('address/' + S.at), S.live ? 'deployed' : (same(S.at, M.address) ? 'free; the planned address' : 'free; not the planned address ' + short(M.address))]);
    const gp = await pub.getGasPrice(); S.gasPrice = gp;
    if (S.account) { const bal = await pub.getBalance({ address: S.account }); rows.push(['Wallet balance', formatEther(bal) + ' ' + c.coin]); S.bal = bal; }
    facts('dp-facts', rows);
    tag('dp-chain-state', !okF ? 'no factory here' : S.live ? 'deployed' : 'ready', !okF ? 'bad' : S.live ? 'ok' : '');
    $('dp-deploy').disabled = !(okF && S.account && !S.live && S.walletChain === c.chainId);
    tag('dp-deploy-state', S.live ? 'done' : 'not deployed', S.live ? 'ok' : '');
    if (!S.live && okF) {
      let est = null; try { est = await pub.estimateContractGas({ account: who, address: M.factory, abi: FACTORY, functionName: 'deploy', args: [M.saltBytes32, initCode(tokenArg(), ownerArg())] }); } catch (e) { est = null; }
      say('dp-deploy-msg', (est ? 'Estimated ' + est.toLocaleString('en-US') + ' gas, about ' + Number(formatEther(est * gp)).toFixed(6) + ' ' + c.coin + ' at the gas price now. ' : 'Could not estimate from ' + short(who) + '. ') + (S.account ? (S.walletChain === c.chainId ? '' : 'Switch the wallet to ' + c.name + ' to deploy.') : 'Connect the wallet to deploy.'));
    } else if (S.live) say('dp-deploy-msg', 'The registry is at ' + S.at + ' on ' + c.name + '. The salt is spent here: it cannot be deployed again.');
    await readSetup();
    await readEns();
    await readRenew();
  } catch (e) { facts('dp-facts', rows); tag('dp-chain-state', 'could not read', 'warn'); say('dp-deploy-msg', 'The chain could not be read: ' + why(e), true); }
}
const tokenArg = () => { const v = $('dp-token').value.trim(); return isAddress(v) ? getAddress(v) : ZERO; };
const ownerArg = () => { const v = $('dp-owner').value.trim(); return isAddress(v) ? getAddress(v) : S.M.owner; };

// The factory itself. Placed through the CREATE2 proxy with the fixed salt and the published creation code: the
// address follows from those three, so it is the recorded one or the page refuses. Anyone may place it.
async function readFactory(code, okF) {
  const M = S.M, C = M.create3d, has = !!code && code !== '0x';
  const via = await S.pub.getCode({ address: C.via }), viaOk = !!via && via !== '0x';
  const codeOk = keccak256(C.creationCode) === C.creationCodeKeccak;
  const predicted = getContractAddress({ opcode: 'CREATE2', from: C.via, salt: C.saltBytes32, bytecode: C.creationCode });
  S.fac = { okF, viaOk, can: !has && viaOk && codeOk && same(predicted, M.factory) };
  facts('dp-factory-facts', [['Factory address', M.factory, ex('address/' + M.factory), okF ? 'present on ' + S.chain.name + ', code as recorded: nothing to do' : has ? 'OTHER code is at this address on this chain: do not use it' : 'not on ' + S.chain.name + ' yet'],
    ['Placed through', C.via, ex('address/' + C.via), viaOk ? 'the CREATE2 proxy is on this chain' : 'the CREATE2 proxy is NOT on this chain: the factory cannot be placed at its address here'],
    ['Salt', '"' + C.salt + '"'], ['Published code', C.creationCodeKeccak, null, codeOk ? 'matches its recorded hash; it gives the factory address above' + (same(predicted, M.factory) ? '' : ' — NO: it gives ' + predicted) : 'does NOT match its recorded hash']]);
  tag('dp-factory-state', okF ? 'present' : has ? 'wrong code' : 'not placed', okF ? 'ok' : has ? 'bad' : '');
  $('dp-factory').disabled = !(S.fac.can && S.account && S.walletChain === S.chain.chainId);
  if (!S.busy) say('dp-factory-msg', okF ? '' : !S.fac.can ? 'It cannot be placed from this page on this chain.' : !S.account ? 'Connect a wallet to place it. Any funded wallet may: the address does not depend on who sends it.' : S.walletChain !== S.chain.chainId ? 'Switch the wallet to ' + S.chain.name + '.' : 'Ready. One transaction; about 300,000 gas.');
}
async function placeFactory() {
  const M = S.M, C = M.create3d;
  const data = C.saltBytes32 + C.creationCode.slice(2);
  const out = await S.pub.call({ account: S.account, to: C.via, data });
  if (!out.data || !same('0x' + out.data.slice(-40), M.factory)) throw new Error('The dry run did not give the factory address, so nothing was sent.');
  const r = await send(C.via, data, 'dp-factory-msg', 'place the Create3d factory');
  const code = await S.pub.getCode({ address: M.factory });
  if (!code || keccak256(code) !== M.factoryCodeHash) throw new Error('The code now at ' + M.factory + ' is not the recorded factory (' + short(r.hash) + '). Do not deploy through it.');
  say('dp-factory-msg', 'Placed: the Create3d factory is at ' + M.factory + ' on ' + S.chain.name + ' (' + r.gas.toLocaleString('en-US') + ' gas, ' + short(r.hash) + ').');
}

// Renewing bankon.eth itself (Ethereum only). Any wallet holding the USDC may pay; nothing about the name changes but its end date.
async function readRenew() {
  const E = S.M.ens, isEth = S.chain.chainId === 1;
  $('dp-renew-box').hidden = !isEth; if (!isEth) return;
  const years = BigInt($('dp-renew-years').value), dur = years * YEAR, id = BigInt(keccak256(new TextEncoder().encode(E.label)));
  const [ok, ends, price] = await Promise.all([S.pub.readContract({ address: E.renewer, abi: RENEWER, functionName: 'isRenewable', args: [E.label] }),
    S.pub.readContract({ address: E.baseRegistrar, abi: BASEREG, functionName: 'nameExpires', args: [id] }),
    S.pub.readContract({ address: E.renewer, abi: RENEWER, functionName: 'getRenewPrice', args: [E.label, dur, E.renewToken] })]);
  const rows = [['Registration ends', day(ends), null, ends - BigInt(Math.floor(Date.now() / 1000)) < 180n * 86400n ? 'less than six months away' : ''],
    ['After renewing', day(ends + dur)], ['Price', formatUnits(price, E.renewTokenDecimals) + ' ' + E.renewTokenSymbol + ' for ' + years + (years === 1n ? ' year' : ' years'), null, 'read from the renewer now'],
    ['Renewer', E.renewer, ex('address/' + E.renewer)]];
  let bal = 0n, allow = 0n;
  if (S.account) {
    [bal, allow] = await Promise.all([S.pub.readContract({ address: E.renewToken, abi: ERC20, functionName: 'balanceOf', args: [S.account] }), S.pub.readContract({ address: E.renewToken, abi: ERC20, functionName: 'allowance', args: [S.account, E.renewer] })]);
    rows.push(['Your ' + E.renewTokenSymbol, formatUnits(bal, E.renewTokenDecimals), null, bal >= price ? 'enough' : 'not enough for this renewal']);
  }
  S.renew = { price, dur, bal, allow, ok };
  facts('dp-renew-facts', rows); tag('dp-renew-state', 'ends ' + day(ends), '');
  const can = ok && S.account && S.walletChain === 1 && bal >= price;
  $('dp-renew').disabled = !can;
  if (!S.busy) say('dp-renew-msg', !ok ? 'The renewer says this name cannot be renewed now.' : !S.account ? 'Connect any wallet that holds the ' + E.renewTokenSymbol + '.' : S.walletChain !== 1 ? 'Switch the wallet to Ethereum.' : bal < price ? 'This wallet does not hold enough ' + E.renewTokenSymbol + '.' : allow >= price ? 'Ready: one wallet step.' : 'Ready: two wallet steps, approve then renew.');
}
async function renew() {
  const E = S.M.ens; await readRenew(); const R = S.renew;
  if (R.allow < R.price) await send(E.renewToken, encodeFunctionData({ abi: ERC20, functionName: 'approve', args: [E.renewer, R.price] }), 'dp-renew-msg', 'approve exactly ' + formatUnits(R.price, E.renewTokenDecimals) + ' ' + E.renewTokenSymbol + ' for the renewer');
  const r = await send(E.renewer, encodeFunctionData({ abi: RENEWER, functionName: 'renew', args: [{ label: E.label, duration: R.dur, referrer: '0x' + '0'.repeat(64) }, E.renewToken] }), 'dp-renew-msg', 'renew bankon.eth');
  say('dp-renew-msg', 'Renewed (' + r.gas.toLocaleString('en-US') + ' gas, ' + short(r.hash) + ').');
}

async function readSetup() {
  const box = $('dp-setup'), M = S.M;
  $('dp-setup-box').hidden = !S.live; if (!S.live) return;
  const r = (functionName, args) => S.pub.readContract({ address: S.at, abi: NR, functionName, args });
  const [owner, token, payee, open, pres, supply, rate] = await Promise.all([r('owner'), r('TOKEN'), r('payee'), r('open'), r('parentResolver'), r('totalSupply'), r('rate')]);
  // the chain's planned rate contract: names priced in its unit (dollars) and paid for in the chain's coin
  const D = same(token, ZERO) ? (M.defaults.byChain || {})[String(S.chain.chainId)] : null, rateOn = !!D && same(rate, D.rate.address);
  const prices = await Promise.all(TIERS.map((_, i) => r('prices', [BigInt(i)])));
  S.unit = { symbol: S.chain.coin, decimals: 18 };
  if (!same(token, ZERO)) { try { S.unit = { symbol: await S.pub.readContract({ address: token, abi: ERC20, functionName: 'symbol' }), decimals: Number(await S.pub.readContract({ address: token, abi: ERC20, functionName: 'decimals' })) }; } catch (e) { /* keep */ } }
  const resv = await Promise.all(M.defaults.reserved.map((l) => r('reserved', [keccak256(new TextEncoder().encode(l))])));
  if (rateOn) S.unit = { symbol: D.unit, decimals: D.unitDecimals };
  else if (!same(rate, ZERO)) S.unit = { symbol: 'units of the rate contract ' + short(rate), decimals: 0 };
  S.st = { owner, token, payee, open, pres, prices, resv, rate, D, rateOn, mine: same(owner, S.account) && S.walletChain === S.chain.chainId };
  facts('dp-setup-facts', [['Owner of the registry', owner, ex('address/' + owner), S.account ? (same(owner, S.account) ? 'your wallet' : 'not your wallet: the buttons below stay off') : ''],
    ['Priced in', same(token, ZERO) ? (same(rate, ZERO) ? S.chain.coin : S.unit.symbol + ', paid in ' + S.chain.coin + ' at the rate of ' + rate) : S.unit.symbol + ' ' + token], ['Names minted', String(supply)]]);
  const isEth = S.chain.chainId === 1, done = (b) => (b ? 'set' : 'not set');
  const pricesSet = prices.some((p) => p > 0n), resvSet = resv.every(Boolean);
  const steps = [];
  if (D) steps.push(['rate', 'Priced in ' + D.unit + ', paid in ' + S.chain.coin, rateOn ? 'rate contract ' + rate + ' (' + D.rate.feedName + ')' : same(rate, ZERO) ? 'not set: prices would be read as ' + S.chain.coin + '. Set this before the prices' : 'another rate contract: ' + rate, rateOn]);
  steps.push(
    ['prices', 'Prices by length', pricesSet ? prices.map((p, i) => TIERS[i] + ': ' + formatUnits(p, S.unit.decimals)).join(' · ') + ' ' + S.unit.symbol : 'none set: nothing can be bought', pricesSet],
    ['payee', 'Payee', same(payee, ZERO) ? 'none: minting stays closed' : payee, !same(payee, ZERO)],
    ['reserved', 'Reserved labels', resvSet ? M.defaults.reserved.length + ' reserved' : resv.filter(Boolean).length + ' of ' + M.defaults.reserved.length + ' reserved', resvSet]);
  if (isEth) steps.push(['parent', "bankon.eth's own resolver", same(pres, ZERO) ? 'not set: bankon.eth itself would stop resolving once ENS points here' : pres, same(pres, M.ens.currentResolver)]);
  steps.push(['open', 'Open for minting', open ? 'open' : 'closed', open]);
  $('dp-inputs').hidden = !S.st.mine;
  box.textContent = '';
  steps.forEach(([key, title, now, ok]) => {
    const li = el('li'); li.append(el('strong', title + ' '), el('span', ok ? 'done' : 'to do', 'tag ' + (ok ? 'ok' : '')), el('br'), el('span', now, 'muted'), el('br'));
    const b = el('button', key === 'open' ? (open ? 'Close minting' : 'Open minting') : (ok ? 'Set again' : 'Set'), 'cta alt'); b.type = 'button'; b.disabled = !S.st.mine;
    b.addEventListener('click', guard('dp-setup-msg', () => step(key))); li.append(b); box.append(li);
  });
  tag('dp-setup-state', pricesSet && (!D || rateOn) && !same(payee, ZERO) && open && (!isEth || same(pres, M.ens.currentResolver)) ? 'open' : 'not finished', open ? 'ok' : '');
}
async function step(key) {
  const M = S.M; let data, label;
  if (key === 'rate') {
    // place the rate contract through Create3d if it is not there yet (the same account, so the planned address), then point the registry at it
    const R = S.st.D.rate, code = await S.pub.getCode({ address: R.address });
    if (!code || code === '0x') {
      if (!same(S.account, M.deployer)) throw new Error('The rate contract is planned at ' + R.address + ', which only ' + short(M.deployer) + ' can deploy.');
      await send(M.factory, encodeFunctionData({ abi: FACTORY, functionName: 'deploy', args: [R.saltBytes32, R.init] }), 'dp-setup-msg', 'deploy the rate contract');
    }
    data = encodeFunctionData({ abi: NR, functionName: 'setRate', args: [R.address] }); label = 'price in ' + S.st.D.unit + ', paid in ' + S.chain.coin;
  } else if (key === 'prices') {
    if (S.st.D && !S.st.rateOn && !$('dp-price-0').dataset.typed) throw new Error('Set the rate first: these prices are in ' + S.st.D.unit + ' and would otherwise be read as ' + S.chain.coin + '.');
    const p = TIERS.map((_, i) => { const v = $('dp-price-' + i).value.trim(); if (!/^\d*\.?\d+$/.test(v)) throw new Error('Price ' + (i + 1) + ' is not a number.'); const [w, f = ''] = v.split('.'); if (f.length > S.unit.decimals) throw new Error('Price ' + (i + 1) + ' has more decimals than ' + S.unit.symbol + ' allows.'); return BigInt(w || '0') * 10n ** BigInt(S.unit.decimals) + BigInt((f + '0'.repeat(S.unit.decimals)).slice(0, S.unit.decimals) || '0'); });
    data = encodeFunctionData({ abi: NR, functionName: 'setPrices', args: [p] }); label = 'set the nine prices';
  } else if (key === 'payee') { const v = $('dp-payee').value.trim(); if (!isAddress(v)) throw new Error('The payee is not an address.'); data = encodeFunctionData({ abi: NR, functionName: 'setPayee', args: [getAddress(v)] }); label = 'set the payee to ' + short(v);
  } else if (key === 'reserved') { data = encodeFunctionData({ abi: NR, functionName: 'reserve', args: [M.defaults.reserved, true] }); label = 'reserve ' + M.defaults.reserved.length + ' labels';
  } else if (key === 'parent') { data = encodeFunctionData({ abi: NR, functionName: 'setParentResolver', args: [M.ens.currentResolver] }); label = "set bankon.eth's own resolver";
  } else { data = encodeFunctionData({ abi: NR, functionName: 'setOpen', args: [!S.st.open] }); label = S.st.open ? 'close minting' : 'open minting'; }
  const r = await send(S.at, data, 'dp-setup-msg', label);
  say('dp-setup-msg', 'Done: ' + label + ' (' + r.gas.toLocaleString('en-US') + ' gas, ' + short(r.hash) + ').');
}

async function readEns() {
  const M = S.M, isEth = S.chain.chainId === 1;
  $('dp-ens-box').hidden = !isEth; if (!isEth) return;
  const holder = await S.pub.readContract({ address: M.ens.nameWrapper, abi: WRAPPER, functionName: 'ownerOf', args: [BigInt(M.parentNode)] });
  const cur = await S.pub.readContract({ address: M.ens.registry, abi: REGISTRY, functionName: 'resolver', args: [M.parentNode] });
  const here = S.live && same(cur, S.at), canSign = same(holder, S.account) && S.walletChain === 1, ready = S.live && same(S.st.pres, M.ens.currentResolver);
  S.ens = { holder, cur, here };
  facts('dp-ens-facts', [['The wrapped name sits in', holder, ex('address/' + holder), S.account ? (same(holder, S.account) ? 'your wallet: you can sign this step' : 'not your wallet: only that wallet can sign this step') : ''],
    ["bankon.eth's resolver now", cur, ex('address/' + cur), here ? 'the registry: ENS resolves the names' : same(cur, M.ens.currentResolver) ? 'the resolver it has always used' : 'another contract']]);
  tag('dp-ens-state', here ? 'ENS points here' : 'not yet', here ? 'ok' : '');
  $('dp-ens-go').disabled = !(canSign && ready && !here); $('dp-ens-undo').disabled = !(canSign && here);
  say('dp-ens-msg', here ? 'Every name minted in the registry resolves in ENS. Undo returns bankon.eth to its old resolver; the names stay in the registry.'
    : !S.live ? 'Deploy the registry first.' : !ready ? "Set bankon.eth's own resolver in step 3 first, or bankon.eth itself would stop resolving." : canSign ? 'Ready. One call on the ENS Name Wrapper.' : 'Connect the wallet where the wrapped name sits (' + short(holder) + ') to sign this step.');
  $('dp-page').textContent = S.live ? '"address": "' + S.at.toLowerCase() + '"' : '';
  $('dp-page-box').hidden = !(S.live && here && S.st.open);
}

async function connect() {
  if (!window.ethereum) throw new Error('No wallet found in this browser.');
  const a = await window.ethereum.request({ method: 'eth_requestAccounts' });
  S.account = getAddress(a[0]); S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' }));
  $('dp-connect').textContent = 'Connected: ' + short(S.account);
  if (!$('dp-payee').value) $('dp-payee').value = S.M.defaults.payee;
}
async function switchChain() {
  const hex = '0x' + S.chain.chainId.toString(16);
  await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' }));
}
function pick(id) {
  S.chain = S.M.chains.find((c) => c.chainId === id) || S.M.chains[0];
  const rpc = (OVER.rpc && OVER.rpc[String(S.chain.chainId)]) || S.chain.rpc;
  S.pub = createPublicClient({ transport: http(rpc, { timeout: 25000 }) });
  $('dp-token-row').hidden = false;
  // the chain's default price currency and prices (deploy/name-registry.json "defaults"); typed values are kept
  const d = (S.M.defaults.byChain || {})[String(S.chain.chainId)], tok = $('dp-token');
  if (!tok.dataset.typed) { tok.value = ''; S.auto = d || null; }
  TIERS.forEach((_, i) => { const inp = $('dp-price-' + i); if (inp && !inp.dataset.typed) inp.value = (S.auto ? S.auto.prices : S.M.defaults.prices)[i]; });
}

async function start() {
  S.M = await (await (window.overlordGet ? window.overlordGet('name-registry.json') : fetch('name-registry.json', { cache: 'no-store' }))).json();
  const sel = $('dp-chain'); S.M.chains.forEach((c) => { const o = el('option', c.name + (c.chainId === 1 ? ' (start here)' : '')); o.value = String(c.chainId); sel.append(o); });
  TIERS.forEach((t, i) => { const lab = el('label', t + ' characters'); const inp = el('input'); inp.id = 'dp-price-' + i; inp.value = S.M.defaults.prices[i]; inp.inputMode = 'decimal'; inp.autocomplete = 'off'; inp.addEventListener('input', () => { inp.dataset.typed = '1'; }); lab.append(inp); $('dp-prices').append(lab); });
  $('dp-owner').placeholder = 'Owner of the registry: ' + S.M.owner + " (bankon.eth's address) if left empty";
  $('dp-reserved').textContent = S.M.defaults.reserved.join(', ');
  $('dp-token').addEventListener('input', () => { $('dp-token').dataset.typed = '1'; });
  pick(Number(OVER.chain || 1)); sel.value = String(S.chain.chainId);
  sel.addEventListener('change', async () => { pick(Number(sel.value)); if (S.account && S.walletChain !== S.chain.chainId) { try { await switchChain(); } catch (e) { /* the page says so */ } } read(); });
  $('dp-connect').addEventListener('click', guard('dp-deploy-msg', async () => { await connect(); if (S.walletChain !== S.chain.chainId) { try { await switchChain(); } catch (e) { /* stays read-only */ } } }));
  ['dp-token', 'dp-owner'].forEach((id) => $(id).addEventListener('change', read));
  $('dp-factory').addEventListener('click', guard('dp-factory-msg', placeFactory));
  $('dp-renew').addEventListener('click', guard('dp-renew-msg', renew));
  $('dp-renew-years').addEventListener('change', () => { readRenew().catch(() => {}); });
  $('dp-deploy').addEventListener('click', guard('dp-deploy-msg', async () => {
    const data = encodeFunctionData({ abi: FACTORY, functionName: 'deploy', args: [S.M.saltBytes32, initCode(tokenArg(), ownerArg())] });
    const r = await send(S.M.factory, data, 'dp-deploy-msg', 'deploy the registry through Create3d');
    const code = await S.pub.getCode({ address: S.at });
    if (!code || code === '0x') throw new Error('The transaction ' + r.hash + ' went through but there is no code at ' + S.at + '.');
    say('dp-deploy-msg', 'Deployed at ' + S.at + ' (' + r.gas.toLocaleString('en-US') + ' gas, ' + short(r.hash) + ').');
  }));
  const ens = (to, label) => guard('dp-ens-msg', async () => { const r = await send(S.M.ens.nameWrapper, encodeFunctionData({ abi: WRAPPER, functionName: 'setResolver', args: [S.M.parentNode, to()] }), 'dp-ens-msg', label); say('dp-ens-msg', 'Done: ' + label + ' (' + short(r.hash) + ').'); });
  $('dp-ens-go').addEventListener('click', ens(() => S.at, 'point bankon.eth at the registry'));
  $('dp-ens-undo').addEventListener('click', ens(() => S.M.ens.currentResolver, 'point bankon.eth back at its old resolver'));
  if (window.ethereum && window.ethereum.on) { window.ethereum.on('accountsChanged', (a) => { S.account = a[0] ? getAddress(a[0]) : null; read(); }); window.ethereum.on('chainChanged', (id) => { S.walletChain = Number(id); read(); }); }
  await read();
}
start().catch((e) => { say('dp-deploy-msg', 'This page could not start: ' + why(e), true); });
