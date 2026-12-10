/* bankon.js: the owner's page for minting yourname.bankon.eth on Ethereum, on the Names page's template.
 * It reads how bankon.eth is held (bankon-core.js) and offers what the connected wallet can really do:
 *   mint a name (through the Name Wrapper on ENSv1, through bankon.eth's registry on ENSv2), and
 *   move bankon.eth to ENSv2, for the wallet where the wrapped name sits.
 * Every transaction is dry-run from the connected address first; a step the chain would refuse never reaches the
 * wallet. After each step the plan is read again from the chain, so a stopped run continues where it left off.
 * Served on this machine only by deploy/local.py. On 127.0.0.1 a ?rpc= address replaces the network, for the fork test.
 * Library: viem 2.58.8 on esm.sh, as www/ens.js. */
import * as V from 'https://esm.sh/viem@2.58.8';
import { mainnet } from 'https://esm.sh/viem@2.58.8/chains';
import { make, validLabel, TERMS, DEFAULTS } from './bankon-core.js';

const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
const q = new URLSearchParams(location.search);
const cfg = Object.assign({}, DEFAULTS, local && q.get('rpc') ? { rpc: q.get('rpc'), fork: true } : {});
const pub = V.createPublicClient({ chain: mainnet, transport: V.http(cfg.rpc, { timeout: 25000 }) });
const core = make(V, pub, cfg);

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el('a', text); a.href = href; if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const reason = (e) => (e && (e.shortMessage || e.message) || String(e)).split('\n')[0];
// Wallets announce themselves (EIP-6963). With more than one installed, window.ethereum belongs to whichever grabbed it,
// so the page asks which wallet to use instead of taking that one.
const wallets = []; let eth = null;
window.addEventListener('eip6963:announceProvider', (e) => { if (e.detail && e.detail.provider && !wallets.some((w) => w.info.uuid === e.detail.info.uuid)) wallets.push(e.detail); });
window.dispatchEvent(new Event('eip6963:requestProvider'));
const anyWallet = () => wallets.length > 0 || !!window.ethereum;
const wallet = (method, params) => eth.request({ method, params: params || [] });
const who = (a) => same(a, S.s.self) ? "bankon.eth's address" : same(a, S.s.holder) ? 'the wallet where bankon.eth sits' : same(a, S.s.owner) ? "bankon.eth's owner" : short(a);
const say = (text) => text.replace(/0x[0-9a-fA-F]{40}/g, (a) => same(a, S.account) ? 'your wallet' : short(a));

const S = { account: null, s: null, look: null, plan: null, busy: false };
function tag(id, text, cls) { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); }
function msg(id, text, bad) { $(id).textContent = text; $(id).className = 'tool-msg' + (bad ? ' bad' : ''); }
function steps(id, list, done) { const ol = $(id); ol.textContent = ''; (done || []).forEach((t) => ol.append(el('li', say(t), 'done'))); list.forEach((x) => ol.append(el('li', say(x.say)))); }
function fact(k, v, href) { const d = el('div'); d.append(el('dt', k)); const dd = el('dd'); dd.append(href ? link(v, href) : v); d.append(dd); $('bk-facts').append(d); }

function draw() {
  const s = S.s, f = $('bk-facts'); f.textContent = '';
  fact('bankon.eth is', s.mode === 'v2' ? 'an ENSv2 name' : s.mode === 'v1' ? 'an ENSv1 name, in the Name Wrapper' : 'not found');
  // In the Name Wrapper the date carries 90 days of grace; the registration itself ends that much earlier.
  fact('Registered until', day(s.mode === 'v1' ? s.wrapperExpiry - 90 * 86400 : s.expiry));
  fact('Its address', s.self ? short(s.self) : 'not set', s.self ? cfg.explorer + '/address/' + s.self : null);
  if (s.mode === 'v1') fact('The name sits in', short(s.holder), cfg.explorer + '/address/' + s.holder);
  if (s.mode === 'v2') { fact('Owner', s.owner ? short(s.owner) : 'none', s.owner ? cfg.explorer + '/address/' + s.owner : null); fact('Its registry', s.registry ? short(s.registry) : 'none yet', s.registry ? cfg.explorer + '/address/' + s.registry : null); }
  tag('bk-net', cfg.fork ? 'A copy of Ethereum' : 'Ethereum', cfg.fork ? 'warn' : '');
  $('bk-term-f').hidden = s.mode !== 'v2';
  const w = $('bk-who');
  if (!S.account) { w.textContent = anyWallet() ? 'Connect ' + (s.holder && s.mode === 'v1' ? short(s.holder) + ', the wallet where bankon.eth sits.' : 'the wallet that owns bankon.eth.') : 'No browser wallet was found. Install one, or open this page in a wallet\'s browser.'; $('bk-connect').textContent = 'Connect wallet'; }
  else {
    $('bk-connect').textContent = short(S.account) + (S.walletName ? ' · ' + S.walletName : '');
    w.className = s.can.mint ? '' : 'bad';
    w.textContent = (same(S.account, s.self) ? "This is bankon.eth's address. " : same(S.account, s.holder) ? 'This is the wallet where bankon.eth sits. ' : same(S.account, s.owner) ? 'This wallet owns bankon.eth. ' : '')
      + (s.can.mint ? 'It can mint names.' : s.mode === 'v1' ? 'It cannot mint yet: the Name Wrapper takes no orders about bankon.eth from this wallet. Switch your wallet to ' + short(s.holder) + (same(S.account, s.self) ? ', the wallet that holds the name token. Only that wallet can mint, or approve this address to. bankon.eth points to this address, but pointing is not holding.' : '.')
        : !s.registry ? 'bankon.eth has no registry for names yet: finish the move below.' : "It holds no registrar role on bankon.eth's registry, so it cannot mint.");
  }
  // the one approval that lets bankon.eth's own address mint on ENSv1, offered to the wallet holding the token
  const ap = $('bk-approve-f'); ap.hidden = !(s.mode === 'v1' && S.account && same(S.account, s.holder) && s.self && !same(s.self, s.holder) && !s.selfApproved);
  if (!ap.hidden) $('bk-approve').textContent = 'Let ' + short(s.self) + " (bankon.eth's address) mint too";
  drawMove();
}

async function drawMove() {
  const s = S.s, box = $('bk-move'), show = s.mode === 'v1' || (s.mode === 'v2' && s.can.finish);
  box.hidden = !show; if (!show) return;
  const facts = $('bk-move-facts'); facts.textContent = '';
  const finishing = s.mode === 'v2';
  $('bk-move-why').textContent = finishing ? 'bankon.eth is on ENSv2 but its set-up is not complete. The remaining steps:' : 'Optional. bankon.eth mints names today as it is. On ENSv2 each name becomes a token in bankon.eth\'s own registry, with a resolver only its owner can edit.';
  $('bk-move-okf').hidden = finishing; $('bk-move-go').textContent = finishing ? 'Finish the set-up' : 'Move bankon.eth to ENSv2';
  if (!finishing) [
    'Only ' + short(s.holder) + ', the wallet where the name sits, can do it. That wallet becomes the owner on ENSv2 and the only one that can mint. To make another wallet the owner, send it the wrapped name first.',
    'It cannot be undone: the Name Wrapper token is given up for good.',
    'bankon.eth keeps its address and its records: the page reads them now and writes them to the new resolver.',
    'Names already minted under bankon.eth the old way do not move. They stop resolving until they are minted again here.',
    'Renew as before: on ENSv2 its end date reads ' + day(s.expiry) + ', the same registration with a shorter grace period after it.',
  ].forEach((t) => facts.append(el('li', t)));
  if (!S.account || !(s.can.migrate || s.can.finish)) { $('bk-move-steps').textContent = ''; $('bk-move-go').disabled = true; msg('bk-move-msg', !S.account ? 'Connect a wallet to see the steps.' : 'Connect ' + short(s.holder) + ' to move it.'); return; }
  try {
    const p = await core.migratePlan(S.account, s); S.movePlan = p; steps('bk-move-steps', p.steps, S.moveDone);
    if (p.records) { const t = Object.keys(p.records.texts); facts.append(el('li', 'Records that will be written again: address ' + (p.records.address ? short(p.records.address) : 'none') + (t.length ? '; ' + t.join(', ') : '') + '. Any other record must be added afterwards.')); }
    moveReady();
  } catch (e) { $('bk-move-go').disabled = true; msg('bk-move-msg', reason(e), true); }
}
function moveReady() { const ok = S.movePlan && S.movePlan.steps.length && !S.busy && (S.s.mode === 'v2' || $('bk-move-ok').checked); $('bk-move-go').disabled = !ok; if (!S.busy) msg('bk-move-msg', ok ? S.movePlan.steps.length + ' wallet steps. You pay only gas. Each is checked with a dry run before your wallet opens.' : S.s.mode === 'v1' && S.movePlan ? 'Tick the box to enable the button.' : ''); }

// While transactions are going out nothing on the form can change, and neither button can be pressed twice.
function busy(on) { S.busy = on; ['bk-label', 'bk-owner', 'bk-term', 'bk-connect', 'bk-move-ok', 'bk-approve'].forEach((id) => { $(id).disabled = on; }); if (on) { $('bk-go').disabled = true; $('bk-move-go').disabled = true; } }
function owner() { const o = $('bk-owner').value.trim(); return o ? (/^0x[0-9a-fA-F]{40}$/.test(o) ? V.getAddress(o) : null) : S.account; }
function term() { return Number($('bk-term').value); }
let seq = 0, timer = null;
async function check() {
  if (S.busy) return;
  const mine = ++seq, l = $('bk-label').value.trim().toLowerCase(), s = S.s; S.plan = null; $('bk-out').textContent = ''; $('bk-steps').textContent = '';
  const off = (state, text, cls) => { tag('bk-state', state, cls || 'warn'); msg('bk-msg', text || ''); $('bk-go').disabled = true; $('bk-go').textContent = 'Mint'; };
  if (!s) return;
  if (!l) return off('type a name', '', '');
  if (!validLabel(l)) return off('not a valid name', 'Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.');
  if ($('bk-owner').value.trim() && !owner()) return off('check the owner', 'The owner must be a 0x address, or leave it empty to use your wallet.');
  tag('bk-state', 'reading…');
  let look; try { look = await core.lookup(l, s); } catch (e) { if (mine === seq) off('could not read', 'Ethereum could not be read (' + reason(e) + ').'); return; }
  if (mine !== seq) return; S.look = look;
  if (look.noRegistry) return off('not yet', 'bankon.eth has no registry for names yet: finish the move below.');
  if (!look.free) return off('taken', look.name + ' exists' + (look.owner ? ', held by ' + who(look.owner) : '') + (look.address ? '. It points to ' + short(look.address) : '') + (look.expiry ? ', until ' + day(look.expiry) : '') + '.');
  tag('bk-state', 'free', 'ok');
  if (!S.account) return off('free', 'Connect a wallet to mint it.', 'ok');
  if (!s.can.mint) { off('free', '', 'ok'); $('bk-go').textContent = s.mode === 'v1' ? 'Switch your wallet to ' + short(s.holder) + ' to mint' : 'This wallet cannot mint'; return msg('bk-msg', look.name + ' is free, but ' + short(S.account) + ' cannot mint under bankon.eth. The reason is under the Connect button.', true); }
  const o = owner(), t = term(); let plan;
  try { plan = await core.mintPlan(S.account, l, o, t, s); } catch (e) { if (mine === seq) off('could not read', reason(e)); return; }
  if (mine !== seq || S.busy) return;
  S.plan = Object.assign(plan, { label: l, owner: o, term: t });
  steps('bk-steps', S.plan.steps);
  $('bk-go').disabled = S.busy; $('bk-go').textContent = 'Mint ' + look.name;
  msg('bk-msg', S.plan.steps.length + ' wallet step' + (S.plan.steps.length === 1 ? '' : 's') + (S.plan.expiry ? ', registered until ' + day(S.plan.expiry) : '') + '. Each is checked with a dry run before your wallet opens.');
}

async function onChain() { const hex = '0x' + cfg.chainId.toString(16); if ((await wallet('eth_chainId')) !== hex) await wallet('wallet_switchEthereumChain', [{ chainId: hex }]); }
async function send(step) {
  try { await pub.call({ account: S.account, to: step.to, data: step.data }); }
  catch (e) { throw new Error('The dry run of this step failed: ' + reason(e) + ' Nothing was sent for it.'); }
  const hash = await wallet('eth_sendTransaction', [{ from: S.account, to: step.to, data: step.data }]);
  if (!hash) throw new Error('The wallet returned no transaction.');
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 600000 });
  if (rc.status !== 'success') throw new Error('The transaction reverted: ' + hash);
  return hash;
}
// Sends the first outstanding step, reads the plan again from the chain, and repeats until nothing is left.
async function run(plan, replan, ids, done) {
  let last = null, n = 0;
  await onChain();
  while (plan.steps.length) {
    if (++n > 8) throw new Error('More steps than expected. Stopped; reload the page to read the state again.');
    const step = plan.steps[0];
    msg(ids.msg, 'Confirm in your wallet: ' + say(step.say) + '.');
    last = await send(step); done.push(step.say);
    msg(ids.msg, 'Confirmed. Reading the chain…');
    S.s = await core.state(S.account); plan = await replan();
    steps(ids.steps, plan.steps, done);
  }
  return last;
}
async function mint() {
  if (S.busy || !S.plan) return;
  const { label: l, owner: o, term: t, name } = S.plan, done = []; busy(true);
  try {
    const last = await run(S.plan, async () => { const lk = await core.lookup(l, S.s); return lk.free || S.s.mode === 'v1' ? core.mintPlan(S.account, l, o, t, S.s) : { steps: [] }; }, { msg: 'bk-msg', steps: 'bk-steps' }, done);
    const out = $('bk-out'); out.textContent = ''; out.append(el('strong', name + ' is minted. '), el('br'));
    out.append(link('The transaction', cfg.explorer + '/tx/' + last), link('In the ENS app', cfg.ensApp + name), link('Look it up here', '../ens.html?name=' + name + '&net=mainnet'));
    busy(false); S.plan = null; msg('bk-msg', ''); tag('bk-state', 'minted', 'ok'); $('bk-go').textContent = 'Minted'; $('bk-go').disabled = true;
    return;
  } catch (e) {
    msg('bk-msg', (e && e.code === 4001 ? 'You declined in the wallet. ' : reason(e) + ' ') + (done.length ? done.length + ' step(s) went through. Press Mint again and the page continues from the chain\'s state.' : 'Nothing was sent.'), true);
    const text = $('bk-msg').textContent; busy(false); await check(); msg('bk-msg', text, true);
  }
}
async function move() {
  if (S.busy || !S.movePlan) return;
  busy(true); $('bk-move-go').disabled = true; S.moveDone = S.moveDone || [];
  try {
    await run(S.movePlan, async () => (S.movePlan = await core.migratePlan(S.account, S.s)), { msg: 'bk-move-msg', steps: 'bk-move-steps' }, S.moveDone);
    busy(false); S.moveDone = null; msg('bk-move-msg', ''); draw(); await check();
    msg('bk-msg', 'bankon.eth is on ENSv2. Names are now minted in its own registry.');
  } catch (e) {
    busy(false); msg('bk-move-msg', (e && e.code === 4001 ? 'You declined in the wallet. ' : reason(e) + ' ') + (S.moveDone.length ? S.moveDone.length + ' step(s) went through. Press the button again to continue.' : 'Nothing was sent.'), true);
    moveReady(); $('bk-move-msg').className = 'tool-msg bad';
  }
}

async function approve() {
  if (S.busy) return; busy(true); $('bk-approve').disabled = true;
  try { await onChain(); msg('bk-approve-msg', 'Confirm in your wallet.'); await send(core.approveStep(S.s.self, true)); busy(false); msg('bk-approve-msg', ''); await refresh(); }
  catch (e) { busy(false); $('bk-approve').disabled = false; msg('bk-approve-msg', e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : reason(e), true); }
}
async function refresh() { S.s = await core.state(S.account); draw(); await check(); }
function listen(p) { if (p && p.on) p.on('accountsChanged', (a) => { if (S.busy || p !== eth) return; S.account = a && a[0] ? V.getAddress(a[0]) : null; S.moveDone = null; refresh(); }); }
async function use(provider, name) {
  eth = provider; S.walletName = name || ''; $('bk-wallets').hidden = true; listen(provider);
  try { $('bk-who').className = ''; $('bk-who').textContent = 'Approve the connection in ' + (name || 'your wallet') + '…'; const a = await wallet('eth_requestAccounts'); S.account = V.getAddress(a[0]); S.moveDone = null; await refresh(); }
  catch (e) { $('bk-who').className = 'bad'; $('bk-who').textContent = (e && e.code === 4001 ? 'The connection was declined in the wallet.' : 'The wallet did not connect: ' + reason(e)) + ' Press Connect to try again.'; }
}
function connect() {
  if (S.busy) return;
  if (!anyWallet()) return draw();
  if (wallets.length < 2) return use(wallets[0] ? wallets[0].provider : window.ethereum, wallets[0] ? wallets[0].info.name : '');
  const box = $('bk-wallets'); box.textContent = ''; box.hidden = false;
  wallets.forEach((w) => { const b = el('button', w.info.name, 'tool-go second'); b.type = 'button'; b.style.width = 'auto'; b.addEventListener('click', () => use(w.provider, w.info.name)); box.append(b); });
  $('bk-who').className = ''; $('bk-who').textContent = 'Which wallet holds bankon.eth?';
}

TERMS.forEach(([text, secs]) => { const o = el('option', text); o.value = secs; $('bk-term').append(o); }); $('bk-term').value = TERMS[2][1];
$('bk-connect').addEventListener('click', connect);
$('bk-go').addEventListener('click', mint);
$('bk-approve').addEventListener('click', approve);
$('bk-move-go').addEventListener('click', move);
$('bk-move-ok').addEventListener('change', moveReady);
['bk-label', 'bk-owner', 'bk-term'].forEach((id) => $(id).addEventListener('input', () => { S.plan = null; $('bk-go').disabled = true; clearTimeout(timer); timer = setTimeout(check, 350); }));
{ const l = q.get('label'); if (l) $('bk-label').value = l; }
refresh().catch((e) => { $('bk-who').textContent = 'Ethereum could not be read (' + reason(e) + '). Reload to try again.'; });
window.__bankon = { S, core }; // for the fork test
