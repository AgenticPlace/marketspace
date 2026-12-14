<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/bridge.js: the OVERLORD places the bridge (Treasury, Troll, PAI, CreditWell, Drawbridge) on a live chain,
 * pins its verifiers, switches the lane on and funds the moat, from the wallet, one transaction at a time.
 * The transactions are not built here. They are read from bridge.json (written by deploy/publish_bridge.py from the
 * rehearsal on forks of the live chains), so what is signed is what was rehearsed. For every step the page reads the
 * chain to see whether it is done, dry-runs the next one from the connected address before the wallet opens, and reads
 * the chain again afterwards. The deployments must be signed by bankon.eth: any other signer gets other addresses.
 * Library: viem 2.58.8 on esm.sh. For a fork test set localStorage.overlordDeploy = {"rpc":{"8453":"http://127.0.0.1:8551"}}. */
import { createPublicClient, http, formatUnits, getAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordDeploy') || '{}'); } catch (e) { return {}; } })();
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const why = (e) => (e && (e.shortMessage || e.details || e.message) || String(e)).split('\n')[0].slice(0, 220);
const utc = (t) => new Date(Number(t) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const S = { M: null, chain: null, pub: null, account: null, walletChain: null, busy: false, st: [], next: -1, armed: -1, now: 0, price: 0n, balance: null, fare: null };

function tag(id, text, cls) { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); }
function say(text, bad) { $('bd-msg').textContent = text; $('bd-msg').className = bad ? 'bad' : 'muted'; }
function link(text, href) { const a = el('a', text, 'mono'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
const coin = (wei, dp) => { const s = formatUnits(wei, 18); const [a, b = ''] = s.split('.'); return (b ? a + '.' + b.slice(0, dp || 6).replace(/0+$/, '') : a).replace(/\.$/, '') + ' ' + S.chain.coin; };
// a value the contracts report (wei on Base, tinybar on Hedera) as the wire's 18-decimal amount
const wire = (v) => v * 10n ** BigInt(18 - S.chain.evmDecimals);
const word = (hex, i) => { const w = hex.slice(2 + 64 * i, 66 + 64 * i); return w.length === 64 ? BigInt('0x' + w) : null; };

/** true = done, false = not done, null = could not be read */
async function check(c) {
  try {
    if (c.any) { const r = await Promise.all(c.any.map(check)); return r.some((x) => x === true) ? true : r.some((x) => x === null) ? null : false; }
    if (c.kind === 'code') { const code = await S.pub.getCode({ address: c.at }); return !!code && code.length > 2; }
    let out; try { out = (await S.pub.call({ to: c.to, data: c.data })).data || '0x'; } catch (e) { out = '0x'; }
    if (c.kind === 'equals') return out.toLowerCase() === c.expect.toLowerCase();
    const w = word(out, c.word); if (w === null) return false;
    return c.expect === 'nonzero' ? w !== 0n : w === BigInt(c.expect);
  } catch (e) { return null; }
}
async function readWord(r) { try { const out = (await S.pub.call({ to: r.to, data: r.data })).data || '0x'; return word(out, r.word || 0); } catch (e) { return null; } }

async function read() {
  const c = S.chain, steps = c.steps;
  tag('bd-state', 'reading'); tag('bd-chain-state', 'reading');
  let id = null; try { id = await S.pub.getChainId(); } catch (e) { /* shown below */ }
  if (id !== c.chainId) { tag('bd-chain-state', 'not read', 'bad'); tag('bd-state', 'not read', 'bad'); $('bd-go').disabled = true; $('bd-go').textContent = 'The chain could not be read'; return say(id === null ? 'The chain did not answer. Try "Read the chain again".' : 'The RPC answered as chain ' + id + ', not ' + c.chainId + '.', true); }
  const [done, block, price, bal] = await Promise.all([Promise.all(steps.map((s) => check(s.check))), S.pub.getBlock(), S.pub.getGasPrice().catch(() => 0n), S.account ? S.pub.getBalance({ address: S.account }).catch(() => null) : null]);
  S.now = Number(block.timestamp); S.price = price; S.balance = bal;
  S.next = done.findIndex((d) => d !== true);
  const ready = await Promise.all(steps.map((s, i) => (s.readyAt && done[i] !== true ? readWord(s.readyAt) : null)));
  S.st = steps.map((s, i) => {
    if (done[i] === true) return { k: 'done', t: 'done', cls: 'ok' };
    if (done[i] === null && i === S.next) return { k: 'unread', t: 'not read', cls: 'bad' };
    if (i !== S.next) return { k: 'later', t: 'waits', cls: '' };
    const at = ready[i] ? Number(ready[i]) : 0;
    if (s.readyAt && at > S.now) return { k: 'wait', t: 'from ' + utc(at), cls: 'warn', at };
    return { k: 'next', t: 'next', cls: 'warn' };
  });
  S.fare = null;
  if (S.next >= 0 && steps[S.next].kind === 'fund') S.fare = await readWord(steps[S.next].fare);
  draw();
}

function draw() {
  const c = S.chain, steps = c.steps, tb = $('bd-steps'); tb.textContent = '';
  steps.forEach((s, i) => {
    const tr = el('tr'), st = S.st[i] || { t: '…', cls: '' };
    tr.append(el('td', String(s.n)), el('td', s.what), el('td', s.signer === 'owner' ? 'bankon.eth' : 'anyone'), el('td', s.gas.toLocaleString('en-US')), el('td', s.undo));
    const td = el('td'); td.append(el('span', st.t, 'tag ' + st.cls)); tr.append(td); tb.append(tr);
  });
  const left = steps.filter((_, i) => S.st[i] && S.st[i].k !== 'done');
  const gasLeft = left.reduce((a, s) => a + BigInt(s.gas), 0n), valueLeft = left.reduce((a, s) => a + BigInt(s.value), 0n);
  const fundAt = steps.find((s) => s.kind === 'fund'), fundDone = S.st[steps.indexOf(fundAt)]?.k === 'done';
  const fareWire = wire(S.fare !== null ? S.fare : BigInt(fundAt.rehearsedFare)), fares = BigInt(Math.max(1, Math.min(1000, Number($('bd-fares').value) || 25)));
  const need = gasLeft * S.price * 12n / 10n + valueLeft + (fundDone ? 0n : fareWire * fares);
  const tbF = $('bd-facts'); tbF.textContent = '';
  const row = (k, v, note) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v; if (note) td.append(el('span', ' ' + note, 'muted')); tr.append(td); tbF.append(tr); };
  row('Chain', c.name + ' (' + c.chainId + ')', S.walletChain && S.walletChain !== c.chainId ? 'your wallet is on chain ' + S.walletChain : '');
  row('Deployer of record', link(S.M.deployer, c.explorer + '/address/' + S.M.deployer), 'bankon.eth');
  row('Connected', S.account ? S.account : 'no wallet', S.account ? (same(S.account, S.M.deployer) ? 'is bankon.eth' : 'is not bankon.eth: it can sign the "anyone" steps only') : '');
  row('Gas price now', S.price ? coin(S.price * 1000000n, 8) + ' per million gas' : 'not read');
  row('Still to pay, about', coin(need, 5), '= gas left (' + gasLeft.toLocaleString('en-US') + ', plus a fifth) + amounts sent + ' + (fundDone ? 'nothing for the moat' : fares + ' return fares at ' + coin(fareWire, 6) + (S.fare !== null ? ', quoted now' : ', as rehearsed')));
  if (S.balance !== null) row('Wallet holds', coin(S.balance, 5), S.balance < need ? 'less than what is still to pay' : '');
  tag('bd-chain-state', 'read ' + utc(S.now), 'ok');
  const n = S.next, go = $('bd-go'); $('bd-fund').hidden = true;
  if (n < 0) { tag('bd-state', 'all ' + steps.length + ' done', 'ok'); go.disabled = true; go.textContent = 'Nothing left to sign on ' + c.name; return; }
  tag('bd-state', n + ' of ' + steps.length + ' done', n ? 'warn' : '');
  const s = steps[n], st = S.st[n];
  if (s.kind === 'fund') { $('bd-fund').hidden = false; $('bd-fund-note').textContent = S.fare === null ? 'The fare could not be read yet.' : 'One answer costs ' + coin(fareWire, 6) + ' now; ' + fares + ' cost ' + coin(fareWire * fares, 5) + '.'; }
  let block = '';
  if (st.k === 'unread') block = 'Step ' + s.n + ' could not be read from the chain';
  else if (st.k === 'wait') block = 'Step ' + s.n + ' opens ' + utc(st.at);
  else if (!S.account) block = 'Connect a wallet to sign step ' + s.n;
  else if (S.walletChain !== c.chainId) block = 'Switch your wallet to ' + c.name;
  else if (s.signer === 'owner' && !same(S.account, S.M.deployer)) block = 'Step ' + s.n + ' is signed by bankon.eth only';
  else if (s.kind === 'fund' && S.fare === null) block = 'The return fare could not be read';
  go.disabled = !!block && !(S.account && S.walletChain !== c.chainId && st.k !== 'wait' && st.k !== 'unread');
  go.dataset.switch = S.account && S.walletChain !== c.chainId ? '1' : '';
  go.textContent = block || (S.armed === n ? 'Sign step ' + s.n + ' on ' + c.name + ' now' : 'Step ' + s.n + ': ' + s.what.split(' (')[0].split(':')[0]);
}

async function act() {
  const c = S.chain, n = S.next; if (n < 0) return;
  if ($('bd-go').dataset.switch) { await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x' + c.chainId.toString(16) }] }); S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' })); return; }
  const s = c.steps[n];
  if (S.armed !== n) { S.armed = n; say('Armed: step ' + s.n + ' on ' + c.name + ' (' + s.undo.split('.')[0].toLowerCase().replace(/^no$/, 'cannot be undone').replace(/^yes.*/, 'can be undone') + '). Press again to sign, or pick another chain to stand down.'); return; }
  S.armed = -1;
  let value = BigInt(s.value);
  if (s.kind === 'fund') { const fares = BigInt(Math.max(1, Math.min(1000, Number($('bd-fares').value) || 25))); value = wire(S.fare) * fares; }
  const call = { account: S.account, to: s.to, data: s.data, value };
  say('Dry run of step ' + s.n + '…');
  try { await S.pub.call(call); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
  let gas = null; try { gas = await S.pub.estimateGas(call); } catch (e) { /* the wallet estimates */ }
  say('Confirm in your wallet: step ' + s.n + (gas ? ' (about ' + gas.toLocaleString('en-US') + ' gas)' : '') + (value ? ', sending ' + coin(value, 6) : '') + '.');
  const tx = { from: S.account, to: s.to, data: s.data }; if (value) tx.value = '0x' + value.toString(16); if (gas) tx.gas = '0x' + (gas * 12n / 10n).toString(16);
  const hash = await window.ethereum.request({ method: 'eth_sendTransaction', params: [tx] });
  say('Sent ' + short(hash) + '. Waiting for the chain…');
  const rc = await S.pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
  if (rc.status !== 'success') throw new Error('The transaction ' + hash + ' was reverted by the chain.');
  S.done = 'Step ' + s.n + ' is on ' + c.name + ': ' + hash + ' (' + rc.gasUsed.toLocaleString('en-US') + ' gas).';
}
function guard(f) { return async () => { if (S.busy) return; S.busy = true; S.done = ''; let failed = false; try { await f(); } catch (e) { failed = true; S.armed = -1; say(e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : why(e), true); } S.busy = false; await read().catch(() => {}); if (!failed && S.done) say(S.done); }; }

function pick(id) {
  S.chain = S.M.chains.find((c) => c.chainId === id) || S.M.chains[0]; S.armed = -1; S.st = [];
  S.pub = createPublicClient({ transport: http((OVER.rpc && OVER.rpc[String(S.chain.chainId)]) || S.chain.rpc, { timeout: 30000 }) });
  const tb = $('bd-addr'); tb.textContent = '';
  Object.entries(S.chain.addresses).forEach(([k, a]) => { const tr = el('tr'); tr.append(el('td', { treasury: 'Treasury', troll: 'Troll', pai: S.chain.chainId === 295 ? 'hbarPAI' : 'basePAI', creditwell: 'CreditWell', drawbridge: 'Drawbridge' }[k] || k)); const td = el('td'); td.append(link(a, S.chain.explorer + '/address/' + a)); tr.append(td); tb.append(tr); });
  say('');
}
async function start() {
  S.M = await (await (window.overlordGet ? window.overlordGet('bridge.json') : fetch('bridge.json', { cache: 'no-store' }))).json();
  $('bd-date').textContent = S.M.measured.date;
  const sel = $('bd-chain'); S.M.chains.forEach((c) => { const o = el('option', c.name + ' (' + c.steps.length + ' steps)'); o.value = c.chainId; sel.append(o); });
  const want = Number(new URLSearchParams(location.search).get('chain')); if (S.M.chains.some((c) => c.chainId === want)) sel.value = want;
  pick(Number(sel.value));
  sel.addEventListener('change', guard(async () => { pick(Number(sel.value)); }));
  $('bd-fares').addEventListener('input', () => { if (S.st.length) draw(); });
  $('bd-read').addEventListener('click', guard(async () => {}));
  $('bd-go').addEventListener('click', guard(act));
  $('bd-connect').addEventListener('click', guard(async () => {
    if (!window.ethereum) throw new Error('No wallet found in this browser.');
    const a = await window.ethereum.request({ method: 'eth_requestAccounts' });
    S.account = getAddress(a[0]); S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' }));
    $('bd-connect').textContent = 'Connected: ' + short(S.account);
  }));
  if (window.ethereum && window.ethereum.on) {
    window.ethereum.on('chainChanged', (h) => { S.walletChain = Number(h); S.armed = -1; read().catch(() => {}); });
    window.ethereum.on('accountsChanged', (a) => { S.account = a[0] ? getAddress(a[0]) : null; S.armed = -1; read().catch(() => {}); });
  }
  await read();
}
start().catch((e) => { tag('bd-state', 'not loaded', 'bad'); say('The deployment record could not be loaded: ' + why(e), true); });
