/* overlord-names.js: mint an undername of the ar.io name "overlord" (label_overlord), for overlord-names.html.
 *
 * An ar.io name is run by its name token (ANT), an account on Solana. An undername is one record on that token:
 *   label -> a 43-character Arweave id, with a time-to-live. The token's program lets only the owner or a controller
 *   create a record (error OnlyOwnerOrControllerCanCreate otherwise); a record may be given its own owner.
 * The page reads the name, its token, its owner, its controllers, its slot limit and its records live (no wallet
 * needed), and on MINT does the whole job in order: makes and publishes the page if there is none yet, connects the
 * wallet, checks the mint as a simulation (nothing signed), and only then opens the wallet for the one signature. A name in the list can be changed or removed the same way: a dry run first, then the wallet.
 * It also: shows the slots used and free and what one more costs; looks a pasted Arweave id up on a gateway;
 * and after a mint asks the gateways until they open the name.
 * The page a name shows can be published from here (overlord-publish.js): files go to Arweave through Turbo and
 * the id comes back into the form. A file over the free size is paid in USDC on Base by x402 (overlord-x402.js),
 * or from the Solana wallet's Turbo credits. A wallet that is neither the owner nor a controller can buy a name:
 * it pays the name desk in USDC on Base by x402, and the desk mints the name and hands it over. ?turbo=test sends them to ar.io's test service instead, for trying it out. Wallets are found by the Wallet Standard; the wallet signs the transaction bytes and the
 * page sends them. Nothing is sent before the MINT button.
 * Library: vendor/ario-sdk.js (@ar.io/sdk 4.5.2 and @solana/kit, bundled; see deploy/arns-bundle). No CDN. */
import { ARIO, ANT, ANT_RECORD_BYTES, createSolanaRpc, createSolanaRpcSubscriptions, getTransactionEncoder, getTransactionDecoder, getBase64EncodedWireTransaction, address, isAddress } from './vendor/ario-sdk.js?v=5a90857fad';

// Behind the OVERLORD gate the page's own files come through gate.php under other names, and a module is loaded from its text.
const gated = typeof window.overlordGet === 'function';
const GATED = { 'arns-mint.json': 'mint.json', 'arns-records.json': 'mint-records.json', 'overlord-publish.js': 'mint-publish.js', 'overlord-x402.js': 'mint-x402.js', 'overlord-landing.js': 'mint-landing.js' };
const file = (n, opt) => (gated ? window.overlordGet(GATED[n]) : fetch(n, opt));
const PUB = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-publish.js')).text()], { type: 'text/javascript' }))) : await import('./overlord-publish.js?v=5f097546a7');
const X402 = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-x402.js')).text()], { type: 'text/javascript' }))) : await import('./overlord-x402.js?v=a1cff9a90e');
const LAND = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-landing.js')).text()], { type: 'text/javascript' }))) : await import('./overlord-landing.js?v=4720288a45');

const $ = (id) => document.getElementById(id);
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, TX = /^[A-Za-z0-9_-]{43}$/;
const maxLen = () => Math.min(61, 62 - name.length);   // the token takes 61; a host label takes 63, and label_name is one
const idOf = (v) => { v = v.trim(); if (TX.test(v)) return v; const m = /(?:^|[/:=])([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(v); return m ? m[1] : v; };
const short = (a) => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';
let cfg, rpc, subs, name, rec, owner = '', controllers = [], records = {}, wallets = [], wallet = null, account = null, busy = false, reader = null, listAt = '', added = {}, known = {}, seekT = 0, probeT = 0, probed = '', slotCost = 0, gone = {}, watchT = 0, rmLabel = '';
let turbo = null, testMode = false, limit = 107520, picked = [], pl = null, quote = null, publishing = false, publishedId = '';
let evmWallets = [], evm = null, evmBal = null;   // the Ethereum wallet that pays in USDC, and what it holds
let desk = null, deskCat = null, buying = false;   // the name desk (mindX): where a wallet that cannot mint buys a name
const payBy = () => (document.querySelector('input[name=on-payby]:checked') || {}).value || 'x402';

function say(text, bad) { const m = $('on-msg'); m.textContent = text || ''; m.className = 'tool-msg' + (bad ? ' bad' : ''); }
function tag(el, text, cls) { el.textContent = text; el.className = 'tag' + (cls ? ' ' + cls : ''); }
function el(t, text, attrs) { const e = document.createElement(t); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; }

/* ---------- reading ---------- */
async function read() {
  let last;
  for (let n = 0; n < 3; n++) {   // public endpoints refuse a call now and then
    try { rec = await ARIO.init({ rpc }).getArNSRecord({ name }); last = null; break; } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1200 * (n + 1))); }
  }
  if (last) throw last;
  if (!rec) throw new Error('The name ' + name + ' is not in the ar.io registry.');
  const ant = await ANT.init({ rpc, processId: rec.processId });
  reader = ant;
  [owner, controllers] = await Promise.all([ant.getOwner(), ant.getControllers().catch(() => [])]);
  try { records = await ant.getRecords(); listAt = ''; }
  catch (e) {   // the endpoint refuses the scan: use the list read at deploy time, and read each typed name live
    let snap = {}; try { snap = await (await file('arns-records.json', { cache: 'no-cache' })).json(); } catch (x) {}
    const mine = (snap.names && snap.names[name]) || (snap.name === name ? snap : { records: {}, readAt: '' });
    records = Object.assign({}, mine.records, added); Object.keys(gone).forEach((k) => { delete records[k]; }); listAt = mine.readAt || 'never';
  }
  draw(); drawCtl();
  // what one more slot costs today; the page works without it
  ARIO.init({ rpc }).getTokenCost({ intent: 'Increase-Undername-Limit', name, quantity: 1 }).then((c) => { slotCost = Number(c) / 1e6; slots(); }).catch(() => {});
}
function slots() {
  if (!rec) return;
  const n = used(), max = Number(rec.undernameLimit), free = Math.max(0, max - n);
  $('on-slots').hidden = false; $('on-fill').style.width = Math.min(100, max ? n / max * 100 : 0) + '%';
  $('on-meter').setAttribute('aria-label', n + ' of ' + max + ' slots used');
  $('on-slotline').textContent = free + ' free of ' + max + ' slots. ' + (free ? 'A new name takes one.' : 'Every slot is used: change an existing name, or the owner buys more.');
  document.querySelectorAll('.on-limit').forEach((e) => { e.textContent = max; });
  if (slotCost) $('on-slotcost').textContent = 'The owner can buy more with ARIO: about ' + slotCost.toFixed(2) + ' ARIO for one more today, read from the network.';
}
// what the pasted id is, asked of a gateway: found, or not yet. It never blocks the mint.
function probe() {
  const id = $('on-target').value.trim(), out = $('on-found'); clearTimeout(probeT);
  if (!TX.test(id)) { out.textContent = id.length > 43 ? 'That is not an Arweave id: an id is 43 characters.' : ''; out.className = 'tool-msg'; probed = ''; return; }
  if (id === probed) return;
  out.textContent = 'Looking for it on Arweave…'; out.className = 'tool-msg';
  probeT = setTimeout(async () => {
    let hit = null;
    for (const g of (cfg.probe || [cfg.gateway])) {
      try { const r = await fetch('https://' + g + '/raw/' + id, { method: 'HEAD' }); if (r.ok) { hit = r; break; } } catch (e) {}
    }
    if ($('on-target').value.trim() !== id) return;
    probed = id;
    if (!hit) { out.textContent = 'Not found on a gateway yet. A fresh upload can take a few minutes; check the id before you mint.'; out.className = 'tool-msg bad'; return; }
    const type = (hit.headers.get('content-type') || '').split(';')[0], size = Number(hit.headers.get('content-length') || 0);
    const what = /manifest/.test(type) ? 'a folder of files (a manifest)' : type === 'text/html' ? 'a web page' : type ? 'a file of type ' + type : 'a file';
    if (id === publishedId) { out.textContent = ''; return; }
    out.textContent = 'Found on Arweave: ' + what + (size && !/manifest/.test(type) ? ', ' + size.toLocaleString('en') + ' bytes' : '') + '. ';
    out.appendChild(el('a', 'Open it', { href: 'https://' + (cfg.probe || [cfg.gateway])[0] + '/' + id + '/', rel: 'noopener', target: '_blank' }));
  }, 400);
}
// one name, read live: the list may be a little old, this is not
function lookup() {
  const label = $('on-label').value.trim().toLowerCase(); clearTimeout(seekT);
  if (!reader || !LABEL.test(label) || label.length > maxLen()) return;
  seekT = setTimeout(async () => {
    try {
      const r = await reader.getRecord({ undername: label });
      if (r && r.transactionId) records[label] = r; else delete records[label];
      known[label] = true; if ($('on-label').value.trim().toLowerCase() === label) { draw(); }
    } catch (e) {}
  }, 350);
}
function used() { return Object.keys(records).filter((k) => k !== '@').length; }
function draw() {
  const n = used(), max = Number(rec.undernameLimit);
  tag($('on-state'), n + ' of ' + max + ' used', n >= max ? 'warn' : 'ok');
  $('on-token').textContent = rec.processId; $('on-owner').textContent = owner;
  const body = $('on-list').tBodies[0]; body.textContent = '';
  const keys = Object.keys(records).sort((a, b) => (a === '@' ? -1 : b === '@' ? 1 : a.localeCompare(b)));
  keys.forEach((k) => {
    const r = records[k], host = (k === '@' ? '' : k + '_') + name + '.' + cfg.gateway, tr = el('tr');
    const a = el('a', k === '@' ? name : k + '_' + name, { href: 'https://' + host + '/', rel: 'noopener' });
    const td = el('td'); td.appendChild(a); tr.appendChild(td);
    const id = el('td'); id.appendChild(el('a', r.transactionId, { class: 'mono', href: 'https://' + (cfg.probe || [cfg.gateway])[0] + '/' + r.transactionId + '/', rel: 'noopener', title: 'Open what it points at' })); tr.appendChild(id);
    tr.appendChild(el('td', r.owner ? short(String(r.owner)) : ''));
    const act = el('td', null, { style: 'white-space:nowrap;text-align:right' });
    if (k !== '@') {
      const c = el('button', 'Change', { type: 'button', class: 'on-act', 'aria-label': 'Change where ' + k + '_' + name + ' points' });
      c.addEventListener('click', () => { $('on-label').value = k; known[k] = true; $('on-update').checked = true; $('on-pubmsg').textContent = ''; take([]); $('on-page').scrollIntoView({ block: 'center' }); });
      const x = el('button', 'Remove', { type: 'button', class: 'on-act', 'aria-label': 'Remove ' + k + '_' + name });
      x.addEventListener('click', () => askRemove(k));
      act.appendChild(c); act.appendChild(document.createTextNode(' ')); act.appendChild(x);
    }
    tr.appendChild(act); body.appendChild(tr);
  });
  $('on-asof').textContent = listAt === 'never' ? 'This endpoint does not list the names. The name you type is read live.' : listAt ? 'List read ' + listAt.slice(0, 16).replace('T', ' ') + ' UTC. The name you type is read live.' : '';
  $('on-names').hidden = false; slots(); role(); check();
}
function may() { return !!account && (account.address === owner || controllers.indexOf(account.address) >= 0); }
function role() {
  const r = $('on-role'); if (!account) { r.hidden = true; return; }
  r.hidden = false;
  if (account.address === owner) tag(r, 'owner of ' + name, 'ok');
  else if (controllers.indexOf(account.address) >= 0) tag(r, 'controller of ' + name, 'ok');
  else tag(r, deskEntry() ? 'can buy' : 'cannot mint', deskEntry() ? 'ok' : 'warn');
}

/* ---------- the form ---------- */
function form() {
  const label = $('on-label').value.trim().toLowerCase(), target = idOf($('on-target').value), to = $('on-to').value.trim();
  const ttl = Math.min(86400, Math.max(60, Number($('on-ttl').value) || cfg.ttlSeconds));
  return { label, target, to, ttl, key: [label, target, to, ttl, account && account.address].join('|') };
}
function check() {
  const f = form(), need = $('on-need'), go = $('on-go'); let why = '', todo = [];
  const full = $('on-full'); full.textContent = '';
  if (f.label && LABEL.test(f.label)) { full.appendChild(el('span', 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/', { class: 'mono' })); full.appendChild(document.createTextNode(records[f.label] ? ' is taken' : known[f.label] || !listAt ? ' is free' : '')); }
  if (!rec) why = 'Reading the name…';
  else if (!f.label) why = 'Type a name.';
  else if (!LABEL.test(f.label) || f.label.length > maxLen()) why = 'A name is 1 to ' + maxLen() + ' characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.';
  else if (listAt && !known[f.label]) why = 'Checking the name…';
  else if (records[f.label] && !$('on-update').checked) why = f.label + '_' + name + ' is taken. Tick "Change an existing name" to point it somewhere else.';
  else if (!records[f.label] && used() >= Number(rec.undernameLimit)) why = 'All ' + rec.undernameLimit + ' slots are used.';
  else if (!TX.test(f.target)) {   // no page yet: MINT makes and publishes it first, when there is something to publish
    if (!$('on-idpane').hidden) why = 'Paste the id of the page: 43 characters.';
    else if (!$('on-make').hidden) todo.push('make the page', 'publish it');
    else if (pl && pl.problem) why = pl.problem;
    else if (pl) todo.push('publish the page');
    else why = 'Give the name its page: drop a file or a folder above, or make a simple one.';
  }
  else if (records[f.label] && records[f.label].transactionId === f.target && Number(records[f.label].ttlSeconds) === f.ttl && !f.to) why = f.label + '_' + name + ' already opens that.';
  else if (f.to && !isAddress(f.to)) why = 'The owner is not a Solana address.';
  const verb = records[f.label] && $('on-update').checked ? 'change' : 'mint';
  if (!why && !busy) {
    if (!account && !testMode) todo.push('connect your wallet');
    todo.push(testMode ? 'check the ' + verb + ' (test service: nothing is signed)' : 'sign the ' + verb);
    need.textContent = 'MINT will ' + todo.join(', then ') + '.';
  } else if (why) need.textContent = why;
  go.disabled = !!why || busy || publishing;
  drawSteps(f, why);
  $('on-hint').hidden = TX.test(f.target);
  $('on-taken').hidden = !(f.label && records[f.label]);
  go.textContent = records[f.label] && $('on-update').checked ? 'CHANGE' : 'MINT';
  drawBuy(f, why);
}

/* ---------- wallets (Wallet Standard) ---------- */
function found(w) {
  if (!w || !w.features || !w.features['standard:connect'] || !w.features['solana:signTransaction']) return;
  if ((w.chains || []).indexOf(cfg.chain) < 0 || wallets.some((x) => x.name === w.name)) return;
  wallets.push(w);
  const sel = $('on-wallets'); sel.appendChild(el('option', w.name, { value: String(wallets.length - 1) })); sel.hidden = wallets.length < 2;
  $('on-connect').disabled = false; $('on-nowallet').hidden = true;
}
function discover() {
  const api = Object.freeze({ register: (...ws) => { ws.forEach(found); return () => {}; } });
  window.addEventListener('wallet-standard:register-wallet', (e) => { try { e.detail(api); } catch (x) {} });
  window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  setTimeout(() => { if (!wallets.length) $('on-nowallet').hidden = false; }, 1500);
}
async function connect() {
  wallet = wallets[Number($('on-wallets').value) || 0]; if (!wallet) return;
  try {
    const out = await wallet.features['standard:connect'].connect();
    account = (out.accounts || wallet.accounts || []).filter((a) => (a.chains || []).indexOf(cfg.chain) >= 0)[0] || null;
    if (!account) throw new Error('That wallet shared no Solana mainnet account.');
    tag($('on-wallet'), wallet.name + ' ' + short(account.address), 'ok'); $('on-connect').textContent = 'Connected';
    const ev = wallet.features['standard:events'];
    if (ev && !wallet._onHeard) { wallet._onHeard = true; ev.on('change', () => {
      account = (wallet.accounts || []).filter((a) => (a.chains || []).indexOf(cfg.chain) >= 0)[0] || null;
      if (account) tag($('on-wallet'), wallet.name + ' ' + short(account.address), 'ok'); else { tag($('on-wallet'), 'not connected'); $('on-connect').textContent = 'Connect wallet'; }
      role(); check(); say(account ? 'The wallet changed account.' : 'The wallet disconnected.');
    }); }
    if (pl && pl.paid.length) price();
    role(); check(); say(may() ? '' : 'Only the owner or a controller of ' + name + ' can mint. This wallet is neither' + (deskEntry() ? '; it can buy a name below.' : '.'));
  } catch (e) { say(e.message || 'The wallet did not connect.', true); }
}

/* ---------- dry run and mint: one code path, two signers ---------- */
class Dry extends Error { constructor(v) { super('dry run'); this.v = v; } }
function drySigner(addr) {   // never signs: simulates what it is handed, then stops
  return { address: address(addr), async modifyAndSignTransactions(txs) {
    const sim = await rpc.simulateTransaction(getBase64EncodedWireTransaction(txs[0]), { sigVerify: false, replaceRecentBlockhash: true, encoding: 'base64' }).send();
    throw new Dry(sim.value);
  } };
}
function walletSigner() {    // the wallet signs the bytes; the SDK sends them
  const enc = getTransactionEncoder(), dec = getTransactionDecoder();
  return { address: address(account.address), async modifyAndSignTransactions(txs) {
    const out = [];
    for (const tx of txs) {
      const res = await wallet.features['solana:signTransaction'].signTransaction({ account, chain: cfg.chain, transaction: new Uint8Array(enc.encode(tx)) });
      const signed = dec.decode((res[0] || res).signedTransaction);
      out.push(Object.freeze({ ...tx, ...signed, lifetimeConstraint: tx.lifetimeConstraint }));
    }
    return out;
  } };
}
async function send(signer) {
  const f = form(), ant = await ANT.init({ rpc, rpcSubscriptions: subs, processId: rec.processId, signer });
  const p = { undername: f.label, transactionId: f.target, ttlSeconds: f.ttl }; if (f.to) p.owner = f.to;
  return ant.setUndernameRecord(p);
}
function refusal(v) {
  const log = (v.logs || []).join('\n'), m = /Error Message: ([^\n]+)/.exec(log);
  if (/OnlyOwnerOrController/.test(log)) return 'The name token refuses: only the owner or a controller of ' + name + ' can mint.';
  if (m) return 'The name token refuses: ' + m[1];
  if (/insufficient lamports|InsufficientFunds/i.test(log + JSON.stringify(v.err, (k, x) => typeof x === 'bigint' ? String(x) : x))) return 'This wallet has too little SOL for the fee and the record\'s deposit.';
  return 'The dry run failed: ' + JSON.stringify(v.err, (k, x) => typeof x === 'bigint' ? String(x) : x);
}
/* What a new name costs, read once: the deposit for the record's account, and the network's fee. */
let rentSol = null;
async function readCost() {
  try { rentSol = Number(await rpc.getMinimumBalanceForRentExemption(BigInt(ANT_RECORD_BYTES)).send()) / 1e9; } catch (e) { rentSol = null; }
  drawCost();
}
function drawCost() {
  const f = form(), change = !!records[f.label];
  $('on-fee').textContent = change ? 'a fee under 0.001 SOL; no new slot' : (rentSol ? rentSol.toFixed(5) + ' SOL deposit, and ' : '') + 'a fee under 0.001 SOL';
}
/* The four steps of a mint, shown under the button: done, now, or still to come. */
let stepNow = 0;
function drawSteps(f, why) {
  const box = $('on-steps'); if (!box) return;
  const done = [TX.test(f.target) || !!pl, TX.test(f.target), !!account || testMode, false];
  ['Page', 'Published', 'Wallet', testMode ? 'Checked' : 'Signed'].forEach((t, i) => {
    const li = box.children[i] || box.appendChild(el('li'));
    li.textContent = t; const first = done.indexOf(false); li.className = stepNow === i + 1 ? 'now' : (stepNow > i + 1 || (!stepNow && done[i])) ? 'done' : (!stepNow && !why && i === first) ? 'next' : '';
  });
}
function step(n, text) { stepNow = n; drawSteps(form(), ''); if (text) say(text); }
class Stop extends Error {}
/* Lead on: bring the next button into view and ring it, so one step hands over to the next. */
function lead(id) { const b = $(id); if (!b) return; b.classList.remove('on-lead'); void b.offsetWidth; b.classList.add('on-lead'); b.scrollIntoView({ block: 'center', behavior: 'smooth' }); try { b.focus({ preventScroll: true }); } catch (e) {} }
/* MINT: everything in order. The page is made and published if the name has none yet, the wallet is connected, the
   mint is checked as a simulation (nothing signed), and only then does the wallet open for the one signature. */
async function mint() {
  if (busy || publishing) return;
  busy = true; check();
  try {
    if (!TX.test(form().target)) {
      if (!$('on-make').hidden) { step(1, 'Making the page…'); await take(madeFiles().map((x) => ({ path: x.name, size: x.size, file: x }))); pane(false); }
      if (!pl || pl.problem) throw new Error((pl && pl.problem) || 'There is no page to publish.');
      if (pl.paid.length && payBy() !== 'x402' && !account) { step(3, 'These files are paid for with credits: connect your wallet…'); await connect(); if (!account) throw new Stop(); }
      step(2, 'Publishing the page to Arweave…'); await publishNow();
      if (!TX.test(form().target)) throw new Stop();   // the publisher has said why
    }
    if (!account && !testMode) {
      if (!wallets.length) throw new Error('The page is published. No Solana wallet was found in this browser: open this page where the owner\'s wallet is, and press MINT again.');
      step(3, 'Connect in your wallet…'); await connect(); if (!account) throw new Stop();
    }
    const f = form(), was = !!records[f.label];
    step(4, 'Checking the ' + (was ? 'change' : 'mint') + '. Nothing is signed yet.');
    try { await send(drySigner(account ? account.address : owner)); throw new Error('The check returned nothing.'); }
    catch (e) { if (!(e instanceof Dry)) throw e; if (e.v.err) throw new Error(refusal(e.v)); }
    if (testMode) {
      stepNow = 0; say('Test service: the page is on the test service and the ' + (was ? 'change' : 'mint') + ' passed its check' + (account ? '' : ', as the owner') + '. Nothing was signed: a permanent name cannot point at a test page. Open this page without ?turbo=test to mint.');
      return;
    }
    say('Confirm in your wallet…');
    const res = await send(walletSigner()), sig = res && (res.id || res.signature || res.txSignature) || '';
    say(was ? 'Changed.' : 'Minted.'); delete gone[f.label];
    const facts = $('on-facts'); facts.textContent = '';
    [['Name', f.label + '_' + name], ['Opens', 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/'], ['Target', f.target], ['Transaction', String(sig)]].forEach((r) => {
      const tr = el('tr'); tr.appendChild(el('th', r[0]));
      const td = el('td'); const link = r[0] === 'Opens' ? r[1] : r[0] === 'Transaction' && sig ? 'https://solscan.io/tx/' + sig : '';
      if (link) td.appendChild(el('a', r[1], { href: link, rel: 'noopener' })); else { td.textContent = r[1]; td.className = 'mono'; }
      tr.appendChild(td); facts.appendChild(tr);
    });
    $('on-result').hidden = false; $('on-next').textContent = was ? 'A gateway shows the change within the time to live the name had before.' : 'A gateway shows a new name within a few minutes.';
    watch(f.label, f.target); followUp(f.label); delivered(f.label, f.target);
    added[f.label] = { transactionId: f.target, ttlSeconds: f.ttl }; known[f.label] = true;
    $('on-result').scrollIntoView({ block: 'center', behavior: 'smooth' });
    await read().catch(() => {});
  } catch (e) {
    if (!(e instanceof Stop)) say(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true);
  } finally { stepNow = 0; busy = false; check(); }
}

/* ---------- controllers: the owner lets another key mint (the name desk's key, to sell names) ----------
 * A controller can make, change and remove records. It cannot transfer the name. The owner can remove it again. */
/* Delivery: the new name is handed over with its avatar, the picture that is also its page's favicon. The picture
   made here is shown at once; for any other page the gateway is asked for avatar.jpg, and nothing shows if it has none. */
function delivered(label, target) {
  const img = $('on-avatar'), full = label + '_' + name + '.' + cfg.gateway, src = 'https://' + full + '/avatar.jpg', own = picked.some((f) => f.path === 'avatar.jpg');
  $('on-yourname').textContent = full;
  img.hidden = true; img.onload = () => { img.hidden = false; }; img.onerror = () => { img.hidden = true; $('on-avline').hidden = true; };
  img.src = own ? picture().url : 'https://' + turbo.gateway + '/' + target + '/avatar.jpg';
  const line = $('on-avline'); line.textContent = 'Avatar and favicon: '; line.appendChild(el('a', src, { href: src, rel: 'noopener', target: '_blank' })); line.hidden = false;
}
function followUp(label) {   // the name is minted: the same two next steps the made page carries, as cards
  const box = $('on-follow'); if (!box || !cfg.follow) return; box.textContent = '';
  const o = Object.assign(madePage(), { address: label + '_' + name + '.' + cfg.gateway });
  const withPic = picked.some((f) => f.path === 'avatar.jpg'); o.avatar = withPic;
  const record = picked.some((f) => f.path === 'agent.json') ? LAND.agentRecord(o) : '';   // only when the made page, with its record, is what was published
  LAND.followLinks(cfg.follow, o.address, $('on-mk-title').value.trim() || label, $('on-mk-text').value, record, withPic).forEach((l) => {
    const a = el('a', null, { href: l.href, rel: 'noopener', target: '_blank', 'aria-label': l.label }); a.appendChild(el('b', l.head)); a.appendChild(el('span', l.note)); box.appendChild(a);
  });
  box.hidden = false;
}
function drawCtl() {
  const l = $('on-ctllist'); if (!l) return; l.textContent = '';
  if (!controllers.length) l.textContent = 'none';
  controllers.forEach((c, i) => { if (i) l.appendChild(document.createTextNode(', ')); l.appendChild(el('span', c === owner ? short(c) + ' (the owner)' : short(c), { class: 'mono', title: c })); });
}
async function ctl(real, removing) {
  const a = $('on-ctl').value.trim(), m = $('on-ctlmsg'), out = (t, bad) => { m.textContent = t; m.className = 'tool-msg' + (bad ? ' bad' : ''); };
  if (!isAddress(a)) return out('Paste the Solana address of the key.', true);
  if (!removing && controllers.indexOf(a) >= 0) return out('That key is already a controller.', true);
  if (removing && controllers.indexOf(a) < 0) return out('That key is not a controller.', true);
  if (real && !(account && account.address === owner)) return out('Connect the owner\'s wallet: only the owner changes controllers.', true);
  const act = removing ? 'removeController' : 'addController', word = removing ? 'remove' : 'add';
  out(real ? 'Confirm in your wallet…' : 'Running it as a dry run, as the owner. Nothing is signed.');
  try {
    const ant = await ANT.init({ rpc, rpcSubscriptions: subs, processId: rec.processId, signer: real ? walletSigner() : drySigner(owner) });
    const res = await ant[act]({ controller: a });
    out((removing ? 'Removed. ' : 'Added. ') + short(a) + (removing ? ' can no longer mint.' : ' can now mint names under ' + name + '.')); const sig = res && (res.id || res.signature) || '';
    if (sig) { m.appendChild(document.createTextNode(' ')); m.appendChild(el('a', 'Transaction', { href: 'https://solscan.io/tx/' + sig, rel: 'noopener', target: '_blank' })); }
    $('on-ctlgo').disabled = true; await read().catch(() => {}); drawCtl();
  } catch (e) {
    if (e instanceof Dry) { if (e.v.err) { $('on-ctlgo').disabled = true; out(refusal(e.v), true); } else { $('on-ctlgo').disabled = !(account && account.address === owner); $('on-ctlgo').dataset.key = act + a; out('The dry run passed. ' + (account && account.address === owner ? 'The button beside it opens your wallet to ' + word + ' the controller.' : 'Connect the owner\'s wallet to ' + word + ' it.')); } }
    else out(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true);
  }
}
function wireCtl() {
  if (!$('on-ctl')) return;
  const removing = () => $('on-ctlrm').checked;
  $('on-ctl').addEventListener('input', () => { $('on-ctlgo').disabled = true; });
  $('on-ctlrm').addEventListener('change', () => { $('on-ctlgo').disabled = true; $('on-ctlgo').textContent = removing() ? 'REMOVE' : 'ADD'; });
  $('on-ctldry').addEventListener('click', () => ctl(false, removing()));
  $('on-ctlgo').addEventListener('click', () => { if ($('on-ctlgo').dataset.key === (removing() ? 'removeController' : 'addController') + $('on-ctl').value.trim()) ctl(true, removing()); });
}

/* ---------- buy: a wallet that is not the owner's pays the desk, and the desk mints the name ----------
 * The desk (mindX, /names/arns/*) checks the name before it names a price, takes USDC on Base by x402, mints the
 * name to the page with its controller key, and hands the record to the buyer's Solana address. */
function deskEntry() { return deskCat && deskCat.open ? (deskCat.names || []).filter((n) => n.baseName === name && n.forSale && n.priceMicrousd && n.leftToSell !== 0)[0] : null; }
function buyer() { return (account && account.address) || $('on-to').value.trim(); }
function drawBuy(f, why) {
  const box = $('on-buy'); if (!box) return;
  const e = deskEntry(); box.hidden = !desk || may() || !e;
  if (box.hidden) return;
  const price = BigInt(e.priceMicrousd), to = buyer(); let need = '';
  $('on-buyprice').textContent = X402.usdc(price) + ' USDC, paid once' + (e.leftToSell != null ? '. ' + e.leftToSell + ' left to sell' : '');
  if (why) need = why;
  else if (records[f.label]) need = 'That name is taken.';
  else if (testMode) need = 'A page on the test service is deleted in a few days, so a name cannot be bought for it.';
  else if (!to) need = 'Connect your Solana wallet, or put your Solana address under More options: the name is handed to it.';
  else if (!isAddress(to)) need = 'The owner is not a Solana address.';
  else if (!evm) need = 'Connect the Ethereum wallet that pays.';
  else if (evmBal != null && evmBal < price) need = 'This wallet holds ' + X402.usdc(evmBal) + ' USDC on ' + desk.x402.chainName + ', which is not enough.';
  $('on-buyneed').textContent = need; $('on-buyto').textContent = to && isAddress(to) ? 'The name will belong to ' + short(to) + '.' : '';
  const b = $('on-buygo'); b.disabled = !!need || buying || busy; b.textContent = 'BUY for ' + X402.usdc(price) + ' USDC';
  $('on-buyevm').textContent = evm ? 'Paying from ' + short(evm.address) : 'Connect Ethereum wallet'; $('on-buyevm').disabled = !evmWallets.length || !!evm;
}
function bought(list) { try { if (list) localStorage.setItem('overlordBought', JSON.stringify(list.slice(-20))); return JSON.parse(localStorage.getItem('overlordBought') || '[]'); } catch (e) { return list || []; } }
function showBought(r) {
  const m = $('on-buymsg'), req = r.requested || {}, full = req.undername + '_' + req.base; m.className = 'tool-msg'; m.textContent = '';
  if (r.status === 'fulfilled') {
    m.textContent = 'Bought and minted. '; m.appendChild(el('a', 'https://' + full + '.' + cfg.gateway + '/', { href: 'https://' + full + '.' + cfg.gateway + '/', rel: 'noopener', target: '_blank' }));
    m.appendChild(document.createTextNode(r.transferred ? ' It belongs to ' + short(req.owner) + '. ' : r.transferError ? ' It is minted, but handing it to your address failed (' + r.transferError + '); the desk still holds it for you. ' : ' '));
    if (r.txSignature) m.appendChild(el('a', 'Minting transaction', { href: 'https://solscan.io/tx/' + r.txSignature, rel: 'noopener', target: '_blank' }));
    if (req.base === name) { added[req.undername] = { transactionId: req.target, ttlSeconds: cfg.ttlSeconds }; known[req.undername] = true; watch(req.undername, req.target); followUp(req.undername); delivered(req.undername, req.target); $('on-result').hidden = false; $('on-facts').textContent = ''; $('on-next').textContent = 'A gateway shows a new name within a few minutes.'; read().catch(() => {}); }
  } else if (r.status === 'refund_due') { m.className = 'tool-msg bad'; m.textContent = 'You paid, and ' + full + ' was taken by someone else before it could be minted. Your ' + X402.usdc(r.paid_microusd || 0) + ' USDC is owed back. Keep this payment id: ' + r.settlement; }
  else if (r.status === 'queued') m.textContent = 'Paid. ' + full + ' is in the queue the operator mints by hand. Payment id: ' + r.settlement;
  else {
    m.textContent = 'Paid. ' + full + ' is not minted yet (' + String(r.fulfilment || '').replace(/^paid, not minted yet: /, '') + '). You will not be charged again. ';
    const b = el('button', 'Try the mint again', { type: 'button', class: 'on-act' }); m.appendChild(b);
    b.addEventListener('click', async () => { b.disabled = true; try { const x = await fetch(desk.url + '/names/arns/retry/' + encodeURIComponent(r.settlement), { method: 'POST' }); const j = await x.json(); if (x.ok) { remember(j); showBought(j); } else { b.disabled = false; b.textContent = x.status === 429 ? 'Wait half a minute, then try again' : 'Try the mint again'; } } catch (e) { b.disabled = false; } });
  }
}
function remember(r) { const l = bought().filter((x) => x.settlement !== r.settlement); l.push({ settlement: r.settlement, status: r.status }); bought(l); }
async function buy() {
  const f = form(), e = deskEntry(), to = buyer(); if (!e || !evm || buying) return;
  const m = $('on-buymsg'); buying = true; check(); m.className = 'tool-msg'; m.textContent = 'Asking the desk…';
  try {
    const r = await X402.buy(desk.url + '/names/arns/undername', { base: name, undername: f.label, target: f.target, owner: to }, evm, desk.x402, BigInt(e.priceMicrousd),
      (a) => { m.textContent = 'Sign the payment of ' + X402.usdc(a) + ' USDC for ' + f.label + '_' + name + ' in your Ethereum wallet. It is a signature for that exact amount; you send nothing and need no ETH.'; });
    remember(r); showBought(r); loadDesk();
  } catch (x) { m.className = 'tool-msg bad'; m.textContent = /reject|denied|cancel/i.test(x.message || '') ? 'You closed the wallet. Nothing was paid.' : (x.message || String(x)); }
  buying = false; check();
}
async function loadDesk() {
  if (!desk) return;
  try { const r = await fetch(desk.url + '/names/arns/catalog'); deskCat = r.ok ? await r.json() : null; } catch (e) { deskCat = null; }
  role(); check();
}
async function wireBuy() {
  if (!desk || !$('on-buy')) return;
  $('on-buygo').addEventListener('click', buy);
  $('on-buyevm').addEventListener('click', () => $('on-evm-connect').click());
  await loadDesk();
  const open = bought().filter((x) => x.status === 'reserved' || x.status === 'queued').slice(-1)[0];   // a purchase still waiting: show where it stands
  if (open) { try { const r = await fetch(desk.url + '/names/reservations/' + encodeURIComponent(open.settlement)); if (r.ok) { const j = await r.json(); remember(j); $('on-buy').hidden = false; showBought(j); } } catch (e) {} }
}

/* ---------- remove: the same two steps, a dry run and then the wallet ---------- */
async function sendRemove(signer, label) {
  const ant = await ANT.init({ rpc, rpcSubscriptions: subs, processId: rec.processId, signer });
  return ant.removeUndernameRecord({ undername: label });
}
function rmSay(text, bad, buttons) {
  const box = $('on-rm'); box.hidden = !text; box.textContent = text || ''; box.className = 'tool-msg' + (bad ? ' bad' : '');
  (buttons || []).forEach((b) => { box.appendChild(document.createTextNode(' ')); const e = el('button', b[0], { type: 'button', class: 'on-act' }); e.addEventListener('click', b[1]); box.appendChild(e); });
  if (text) box.scrollIntoView({ block: 'nearest' });
}
async function askRemove(label) {
  if (busy) return; busy = true; check(); rmLabel = label; rmSay('Running the removal of ' + label + '_' + name + ' as a dry run. Nothing is signed.');
  try { await sendRemove(drySigner(account ? account.address : owner), label); rmSay('The dry run returned nothing.', true); }
  catch (e) {
    if (!(e instanceof Dry)) rmSay(e.message || String(e), true);
    else if (e.v.err) rmSay(refusal(e.v), true);
    else if (!account) rmSay('The dry run passed as the owner. Connect the owner\'s or a controller\'s wallet, then press Remove again.');
    else rmSay('Remove ' + label + '_' + name + '? It stops opening, its slot is freed and its deposit comes back. What it pointed at stays on Arweave.', false, [['Remove now', () => remove(label)], ['Keep it', () => rmSay('')]]);
  }
  busy = false; check();
}
async function remove(label) {
  if (busy || rmLabel !== label || !account) return; busy = true; check(); rmSay('Confirm in your wallet…');
  try {
    await sendRemove(walletSigner(), label);
    gone[label] = true; delete added[label]; delete records[label]; rmSay(label + '_' + name + ' is removed. Gateways stop opening it within its time to live.');
    await read().catch(() => { draw(); });
  } catch (e) { rmSay(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true); }
  busy = false; check();
}

/* ---------- after a mint: ask the gateways until they open the name at its new target ---------- */
function watch(label, target) {
  const hosts = cfg.watch || [cfg.gateway], out = $('on-live'); let tries = 0; clearInterval(watchT);
  const tick = async () => {
    tries++;
    const seen = await Promise.all(hosts.map(async (g) => {
      try { const r = await fetch('https://' + label + '_' + name + '.' + g + '/', { method: 'HEAD', cache: 'no-store' }); return r.headers.get('x-arns-resolved-id') === target; } catch (e) { return false; }
    }));
    out.textContent = 'On the gateways: ' + hosts.map((g, i) => g + (seen[i] ? ' opens it' : ' not yet')).join(', ') + '.';
    if (seen.every(Boolean) || tries > 60) { clearInterval(watchT); if (!seen.every(Boolean)) out.textContent += ' Stopped checking; gateways differ in how soon they read a name.'; }
  };
  out.textContent = 'Asking the gateways…'; tick(); watchT = setInterval(tick, 20000);
}

/* ---------- publish: the page goes onto Arweave from here, and its id becomes the name's target ---------- */
const kb = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
function pane(id) {   // false: publish files; true: paste an id; 'make': make a simple page here
  const make = id === 'make'; id = id === true;
  $('on-pub').hidden = id || make; $('on-idpane').hidden = !id; $('on-make').hidden = !make;
  $('on-tab-pub').setAttribute('aria-pressed', String(!id && !make)); $('on-tab-id').setAttribute('aria-pressed', String(id)); $('on-tab-make').setAttribute('aria-pressed', String(make));
  if (id) $('on-target').focus(); if (make) drawMake(); check();
}
/* ---------- make a simple page: a minimal landing, built here, then published like any other file ---------- */
/* The avatar: a small JPEG made here, 256 by 256. By default a pattern drawn from the name in the page's colour
   (the same name always gives the same picture); or the visitor's own image, cropped square and made small. */
let ownPic = '', picKey = '', pic = null, titleTyped = false;
const linkTyped = {};   // a link row the visitor has changed is theirs and is no longer filled in
function drawnPic(label, hex) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256;
  let h = 2166136261; for (const ch of label || name) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  g.fillStyle = '#0d1014'; g.fillRect(0, 0, 256, 256); g.fillStyle = hex;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {   // five by five, mirrored left to right
    h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0;
    if (h & 1 || (x === 2 && y === 2)) { g.fillRect(38 + x * 36, 38 + y * 36, 36, 36); g.fillRect(38 + (4 - x) * 36, 38 + y * 36, 36, 36); }
  }
  return c.toDataURL('image/jpeg', 0.82);
}
function picture() {   // { url: data address, blob: the JPEG }
  const label = $('on-label').value.trim().toLowerCase(), key = ownPic ? 'own' : label + '|' + $('on-mk-accent').value;
  if (pic && picKey === key) return pic;
  const url = ownPic || drawnPic(label, LAND.accentHex($('on-mk-accent').value)), bin = atob(url.split(',')[1]), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  picKey = key; pic = { url, blob: new Blob([bytes], { type: 'image/jpeg' }) }; return pic;
}
async function ownPicture(file) {   // any image the browser reads, cropped to a square and saved as a small JPEG
  const bmp = await createImageBitmap(file), side = Math.min(bmp.width, bmp.height), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 256; g.fillStyle = '#0d1014'; g.fillRect(0, 0, 256, 256);
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  ownPic = c.toDataURL('image/jpeg', 0.82);
}
function madePage() {
  const label = $('on-label').value.trim().toLowerCase(), links = [];
  [1, 2, 3].forEach((n) => { const href = $('on-mk-l' + n).value.trim(); if (href) links.push({ href, label: $('on-mk-t' + n).value }); });
  return { title: $('on-mk-title').value.trim() || label || name, text: $('on-mk-text').value, links, accent: $('on-mk-accent').value,
    address: label && LABEL.test(label) ? label + '_' + name + '.' + cfg.gateway : '', follow: cfg.follow || '', steps: false };
}
function madeFiles() { return LAND.landingFiles(madePage(), $('on-mk-pic').checked ? picture().blob : null); }
function drawMake() {
  if ($('on-make').hidden) return;
  if (!titleTyped) $('on-mk-title').value = $('on-label').value.trim().toLowerCase();   // the chosen name, until a title is typed
  // the three links, filled in from the name: its iNFT minter, its THOT minter, and the address the name opens at
  { const withPic0 = $('on-mk-pic').checked, o0 = madePage(), url = o0.address ? 'https://' + o0.address + '/' : '';
    const next = LAND.followLinks(o0.follow, o0.address, o0.title, o0.text, o0.follow ? LAND.agentRecord(Object.assign({}, o0, { avatar: withPic0 })) : '', withPic0);
    const fill = [next[0] ? [next[0].href, next[0].head] : ['', ''], next[1] ? [next[1].href, next[1].head] : ['', ''], url ? [url, o0.address] : ['', '']];
    fill.forEach((f, n) => { if (!linkTyped[n + 1]) { $('on-mk-l' + (n + 1)).value = f[0]; $('on-mk-t' + (n + 1)).value = f[1]; } }); }
  const o = madePage(), withPic = $('on-mk-pic').checked, p = withPic ? picture() : null, files = madeFiles(), bad = o.links.filter((l) => !LAND.cleanLink(l.href));
  $('on-mk-follownote').textContent = o.address ? '' : 'Type the name above: the three links are filled in from it.';
  $('on-mk-addr').textContent = o.address ? 'https://' + o.address + '/' : 'the name you type above';
  $('on-mk-view').srcdoc = LAND.landing(Object.assign({}, o, { avatar: p ? p.url : '' }));   // sandboxed: the preview runs nothing and opens nothing
  $('on-mk-thumb').hidden = !p; if (p) $('on-mk-thumb').src = p.url;
  $('on-mk-picback').hidden = !ownPic;
  const names = files.map((f) => f.name), total = files.reduce((n, f) => n + f.size, 0);
  $('on-mk-note').textContent = bad.length ? 'Not a link, and left out: ' + bad.map((l) => l.href).join(', ') + '. A link starts with https:// or is an address like example.com.'
    : (names.length > 1 ? names.length + ' files (' + names.join(', ') + '), ' : 'One file, ') + kb(total) + ', nothing outside ' + (names.length > 1 ? 'themselves' : 'itself') + '. Free to publish.';
  $('on-mk-note').className = 'tool-msg' + (bad.length ? ' bad' : '');
  $('on-mk-title').placeholder = $('on-label').value.trim() || name;
}
function wireMake() {
  LAND.accents.forEach((a) => $('on-mk-accent').appendChild(el('option', a, { value: a })));
  ['on-mk-title', 'on-mk-text', 'on-mk-accent', 'on-mk-pic', 'on-mk-l1', 'on-mk-t1', 'on-mk-l2', 'on-mk-t2', 'on-mk-l3', 'on-mk-t3'].forEach((id) => $(id).addEventListener('input', drawMake));
  $('on-mk-title').addEventListener('input', () => { titleTyped = $('on-mk-title').value.trim() !== ''; });
  [1, 2, 3].forEach((n) => ['on-mk-l' + n, 'on-mk-t' + n].forEach((id) => $(id).addEventListener('input', () => { linkTyped[n] = true; })));
  $('on-label').addEventListener('input', drawMake);
  $('on-tab-make').addEventListener('click', () => pane('make'));
  $('on-mk-picown').addEventListener('click', () => $('on-mk-picfile').click());
  $('on-mk-picfile').addEventListener('change', async () => {
    const f = $('on-mk-picfile').files[0]; $('on-mk-picfile').value = ''; if (!f) return;
    try { await ownPicture(f); $('on-mk-pic').checked = true; $('on-mk-picmsg').textContent = ''; } catch (e) { $('on-mk-picmsg').textContent = 'That file is not an image this browser can read.'; }
    drawMake();
  });
  $('on-mk-picback').addEventListener('click', () => { ownPic = ''; drawMake(); });
  $('on-mk-use').addEventListener('click', async () => { await take(madeFiles().map((f) => ({ path: f.name, size: f.size, file: f }))); pane(false); $('on-pubmsg').className = 'tool-msg'; $('on-pubmsg').textContent = 'The page is ready. Publish puts it on Arweave, then MINT gives it the name.'; lead('on-publish'); });
  $('on-mk-save').addEventListener('click', () => {   // one file, the picture inside it
    const f = LAND.landingFile(Object.assign({}, madePage(), { avatar: $('on-mk-pic').checked ? picture().url : '' }));
    const u = URL.createObjectURL(f), a = el('a', null, { href: u, download: 'index.html' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  });
}
async function fromDrop(dt) {   // files and folders dropped together; the entries are taken before anything waits
  const out = [], entries = Array.from(dt.items || []).map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const walk = async (e, pre) => {
    if (e.isFile) { const f = await new Promise((res, rej) => e.file(res, rej)); out.push({ path: pre + e.name, size: f.size, file: f }); }
    else if (e.isDirectory) { const rd = e.createReader(); for (;;) { const batch = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!batch.length) break; for (const x of batch) await walk(x, pre + e.name + '/'); } }
  };
  for (const e of entries) await walk(e, '');
  if (!entries.length) Array.from(dt.files || []).forEach((f) => out.push({ path: f.name, size: f.size, file: f }));
  return out;
}
// what would break once the page is on Arweave: links that start with /, and files a page asks for that are not here
async function lint(mine) {
  const have = {}, out = []; mine.items.forEach((i) => { have[i.path] = true; });
  for (const it of mine.items) {
    if (!/\.html?$/i.test(it.path) || it.size > 600000 || !it.file) continue;
    const text = await it.file.text(), dir = it.path.indexOf('/') >= 0 ? it.path.slice(0, it.path.lastIndexOf('/') + 1) : '', seen = {};
    const re = /(?:src|href)\s*=\s*["']([^"'#?]+)[^"']*["']/gi; let m;
    while ((m = re.exec(text)) && out.length < 12) {
      const ref = m[1].trim(); if (!ref || seen[ref] || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue; seen[ref] = true;
      if (ref[0] === '/') { out.push(it.path + ' links to ' + ref + '. A link that starts with / breaks when the page is opened by its id; write it without the first /.'); continue; }
      const parts = (dir + ref).split('/'), st = []; parts.forEach((q) => { if (q === '..') st.pop(); else if (q && q !== '.') st.push(q); });
      const path = st.join('/'); if (!have[path] && !have[path + '/index.html'] && path) out.push(it.path + ' asks for ' + ref + ', which is not among the files.');
    }
  }
  return out;
}
function drawWarn(list) {
  const w = $('on-warn'); w.textContent = ''; w.hidden = !list.length;
  list.forEach((t) => w.appendChild(el('li', t)));
}
/* what this browser has published, kept here so an id is not lost before its name is minted */
function history(add) {
  let h = []; try { h = JSON.parse(localStorage.getItem('overlordPublished') || '[]'); } catch (e) {}
  if (add) { h.unshift(add); h = h.slice(0, 30); try { localStorage.setItem('overlordPublished', JSON.stringify(h)); } catch (e) {} }
  const box = $('on-hist'), ul = $('on-histlist'); ul.textContent = ''; box.hidden = !h.length;
  h.forEach((x) => {
    const li = el('li'), left = el('span'); left.appendChild(el('a', x.index + (x.files > 1 ? ' and ' + (x.files - 1) + ' more' : ''), { href: 'https://' + x.gateway + '/' + x.id + '/', rel: 'noopener', target: '_blank' }));
    left.appendChild(document.createTextNode(' · ' + String(x.at).slice(0, 16).replace('T', ' ') + ' UTC' + (x.test ? ' · test service' : '')));
    const use = el('button', 'Use', { type: 'button', class: 'on-act', 'aria-label': 'Use the page published ' + x.at });
    use.addEventListener('click', () => { pane(true); $('on-target').value = x.id; probed = ''; check(); probe(); });
    li.appendChild(left); if (!x.test || testMode) li.appendChild(use); ul.appendChild(li);
  });
}
async function take(files) {
  if (publishing) return;
  picked = files.slice(0, 2000); publishedId = ''; quote = null; $('on-target').value = ''; probe();
  try { pl = picked.length ? PUB.plan(picked, limit, cfg.appName || 'OVERLORD-Names') : null; } catch (e) { pl = { items: [], paid: [], problem: e.message, bytes: 0 }; }
  drawPlan(); drawWarn([]);
  if (pl && !pl.problem) { const mine = pl; lint(mine).then((w) => { if (pl === mine) drawWarn(w); }).catch(() => {}); }
  if (pl && pl.paid.length) price();
}
// what the large files cost, each way of paying, and what the wallets hold
async function price() {
  const mine = pl; if (!mine || !mine.paid.length) return;
  const [credits, have, offers] = await Promise.all([PUB.priceCredits(turbo, mine.paidBytes), account ? PUB.creditsOf(turbo, account.address) : null,
    Promise.all(mine.paid.map((i) => X402.quote(turbo, i.itemBytes, (account && account.address) || owner).then((o) => X402.check(o, turbo.x402)))).catch(() => null)]);
  if (pl !== mine) return;
  const total = offers ? offers.reduce((n, a) => n + a, 0n) : null;
  quote = { price: credits, have, usdc: total, cap: total == null ? null : total + total / 10n + 1n };
  if (evm) { try { evmBal = await evm.balance(); } catch (e) { evmBal = null; } }
  if (pl === mine) drawPlan();
}
function drawPlan() {
  const list = $('on-filelist'), say2 = $('on-plan'), btn = $('on-publish'); list.textContent = '';
  $('on-pay').hidden = !(pl && pl.paid && pl.paid.length) || !!publishedId; $('on-evm').hidden = payBy() !== 'x402';
  $('on-clear').hidden = !picked.length; $('on-perm').hidden = !(pl && !pl.problem) || !!publishedId;
  if (!pl) { list.hidden = true; say2.textContent = ''; btn.disabled = true; $('on-pubmsg').textContent = ''; check(); return; }
  pl.items.forEach((i) => { const li = el('li'); li.appendChild(el('span', i.path + (i.path === pl.index ? '  (opens first)' : ''))); li.appendChild(el('span', kb(i.size) + (i.free ? '' : ' · paid'))); list.appendChild(li); });
  list.hidden = !pl.items.length;
  let text = '', bad = false, can = !pl.problem;
  if (pl.problem) { text = pl.problem; bad = true; }
  else {
    text = pl.items.length + (pl.items.length === 1 ? ' file, ' : ' files, ') + kb(pl.bytes) + '. ';
    if (!pl.paid.length) text += 'Free: every file is under ' + kb(limit) + '. No wallet is asked.';
    else {
      text += pl.paid.length + (pl.paid.length === 1 ? ' file is' : ' files are') + ' over the free size of ' + kb(limit) + ' and paid for. ';
      if (payBy() === 'x402') {
        text += quote && quote.usdc != null ? 'In USDC on ' + turbo.x402.chainName + ': ' + X402.usdc(quote.usdc) + ' USDC. ' : 'Reading the price in USDC… ';
        if (!evm) { text += 'Connect the Ethereum wallet that pays.'; can = false; }
        else if (quote && quote.usdc != null && evmBal != null && evmBal < quote.usdc) { text += 'This wallet holds ' + X402.usdc(evmBal) + ' USDC on ' + turbo.x402.chainName + ', which is not enough.'; can = false; bad = true; }
        else if (!quote || quote.usdc == null) can = false;
        else text += (evmBal != null ? 'The wallet holds ' + X402.usdc(evmBal) + '. ' : '') + 'It asks you to sign one payment for each paid file, and shows the amount. Nothing above ' + X402.usdc(quote.cap) + ' USDC in all is signed. No ETH is needed.';
      } else {
        text += quote && quote.price != null ? 'In Turbo credits: about ' + quote.price.toFixed(6) + '. ' : '';
        if (!account) { text += 'Connect the Solana wallet that holds the credits.'; can = false; }
        else if (quote && quote.have != null && quote.price != null && quote.have < quote.price) { text += 'This wallet holds ' + quote.have.toFixed(6) + ', which is not enough. Credits are bought on console.ar.io.'; can = false; bad = true; }
        else text += (quote && quote.have != null ? 'This wallet holds ' + quote.have.toFixed(6) + '. ' : '') + 'The wallet asks you to approve one message for each paid file.';
      }
    }
    if (testMode) text += ' Test service: the page is deleted after a few days and a name cannot be pointed at it.';
  }
  say2.textContent = text; say2.className = 'tool-msg' + (bad ? ' bad' : ''); btn.disabled = !can || publishing || !!publishedId; check();
}
async function publishNow() {
  if (!pl || pl.problem || publishing || publishedId) return;
  const msg = $('on-pubmsg'); publishing = true; drawPlan(); msg.className = 'tool-msg';
  try {
    const byX = pl.paid.length && payBy() === 'x402', budget = { left: byX ? quote.cap : 0n }; let paidUsdc = 0n; const settled = [];
    const out = await PUB.publish(pl, { cfg: turbo, appName: cfg.appName || 'OVERLORD-Names', paidSigner: pl.paid.length && !byX ? PUB.walletSigner(wallet, account) : null,
      x402: byX ? async (raw, it) => { const r = await X402.post(turbo, raw, evm, budget, (a) => { msg.textContent = 'Sign the payment of ' + X402.usdc(a) + ' USDC for ' + it.path + ' in your Ethereum wallet.'; }); paidUsdc += r.paidMicro; if (r.settlement) settled.push(r.settlement); return r; } : null,
      progress: (d, t, path) => { msg.textContent = d < t ? 'Sending ' + (d + 1) + ' of ' + t + ': ' + path + (pl.paid.length ? '. Approve in your wallet when it asks.' : '') : 'Sent.'; } });
    publishedId = out.id; $('on-target').value = out.id; probed = '';
    msg.textContent = 'Published' + (paidUsdc ? ' for ' + X402.usdc(paidUsdc) + ' USDC' : out.paidCredits ? ' for ' + out.paidCredits.toFixed(6) + ' credits' : ', free') + '. ';
    if (settled.length) { msg.appendChild(el('a', 'Payment', { href: turbo.x402.explorer + '/tx/' + settled[settled.length - 1], rel: 'noopener', target: '_blank' })); msg.appendChild(document.createTextNode(' · ')); } msg.appendChild(el('a', 'Open it', { href: 'https://' + turbo.gateway + '/' + out.id + '/', rel: 'noopener', target: '_blank' }));
    msg.appendChild(document.createTextNode(' Its id is ')); msg.appendChild(el('span', out.id, { class: 'mono' })); msg.appendChild(document.createTextNode('.'));
    history({ id: out.id, at: new Date().toISOString(), files: out.files.length, index: out.index, gateway: turbo.gateway, test: testMode });
    publishing = false; drawPlan(); probe();
    if (!busy) { check(); if (!$('on-go').disabled) { say('Published. MINT gives the page its name.'); lead('on-go'); } }   // hand over to the mint
    fetch('https://' + turbo.gateway + '/' + out.id + '/', { cache: 'no-store' }).then((r) => { if (publishedId === out.id) msg.appendChild(document.createTextNode(r.ok ? ' Checked: it opens.' : ' The gateway is not showing it yet; give it a minute.')); }).catch(() => {});
  } catch (e) {
    publishing = false; drawPlan(); msg.className = 'tool-msg bad';
    msg.textContent = /reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Files already sent stay on Arweave, unused; nothing points at them.' : (e.message || String(e)) + ' Nothing points at what was sent. You can press Publish again.';
  }
}
function wirePublish() {
  const drop = $('on-drop');
  $('on-tab-pub').addEventListener('click', () => pane(false)); $('on-tab-id').addEventListener('click', () => pane(true)); wireMake();
  if (!$('on-target').value.trim()) pane('make');   // the default for every name: its own page, avatar, record and next steps
  $('on-pick-files').addEventListener('click', () => $('on-files').click()); $('on-pick-dir').addEventListener('click', () => $('on-dir').click());
  ['on-files', 'on-dir'].forEach((id) => $(id).addEventListener('change', (e) => { take(Array.from(e.target.files).map((f) => ({ path: f.webkitRelativePath || f.name, size: f.size, file: f }))); e.target.value = ''; }));
  $('on-clear').addEventListener('click', () => { $('on-pubmsg').textContent = ''; take([]); });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', async (e) => { take(await fromDrop(e.dataTransfer)); });
  $('on-publish').addEventListener('click', publishNow);
  document.querySelectorAll('input[name=on-payby]').forEach((r) => r.addEventListener('change', drawPlan));
  X402.evmWallets((w) => { evmWallets.push(w); const sel = $('on-evm-wallets'); sel.appendChild(el('option', w.name, { value: String(evmWallets.length - 1) })); sel.hidden = evmWallets.length < 2; $('on-evm-connect').disabled = false; $('on-evm-state').textContent = ''; });
  setTimeout(() => { if (!evmWallets.length) $('on-evm-state').textContent = 'No Ethereum wallet was found in this browser.'; }, 1500);
  $('on-evm-connect').addEventListener('click', async () => {
    const w = evmWallets[Number($('on-evm-wallets').value) || 0], st = $('on-evm-state'); if (!w) return;
    try { st.textContent = 'Connect in your wallet…'; evm = await X402.connect(w.provider, turbo.x402); evmBal = await evm.balance().catch(() => null);
      st.textContent = w.name + ' ' + short(evm.address) + (evmBal != null ? ', ' + X402.usdc(evmBal) + ' USDC on ' + turbo.x402.chainName : ''); $('on-evm-connect').textContent = 'Connected'; drawPlan(); check(); }
    catch (e) { evm = null; st.textContent = /reject|denied/i.test(e.message || '') ? 'You closed the wallet.' : (e.message || 'The wallet did not connect.'); drawPlan(); }
  });
  history();
  PUB.turboInfo(turbo).then((i) => { limit = i.limit; if (pl) take(picked); });
}

/* ---------- start ---------- */
(async function () {
  try {
    cfg = await (await file('arns-mint.json')).json();
    const asked = new URLSearchParams(location.search).get('name');   // ?name=bankon: another of our names, if listed in arns-mint.json
    name = asked && (cfg.names || []).indexOf(asked) >= 0 ? asked : cfg.name;
    testMode = new URLSearchParams(location.search).get('turbo') === 'test' && !!cfg.turboTest; turbo = testMode ? cfg.turboTest : cfg.turbo;
    if (testMode) cfg.probe = [turbo.gateway];
    let own = null; try { own = localStorage.getItem('solanaRpc'); } catch (e) {}
    rpc = createSolanaRpc(own || cfg.rpc); subs = createSolanaRpcSubscriptions(own ? own.replace(/^http/, 'ws') : cfg.ws);
    document.querySelectorAll('.on-name').forEach((e) => { e.textContent = name; });
    document.querySelectorAll('.on-a').forEach((e) => { e.textContent = /^[aeiou]/.test(name) ? 'an' : 'a'; });
    $('on-console').href = 'https://console.ar.io/domains/' + name; $('on-ttl').value = cfg.ttlSeconds; $('on-label').maxLength = maxLen();
    document.querySelectorAll('.on-max').forEach((e) => { e.textContent = maxLen(); });
    $('on-rpc').value = own || ''; $('on-rpc').placeholder = cfg.rpc;
    $('on-rpc').addEventListener('change', () => { const v = $('on-rpc').value.trim(); try { if (/^https:\/\//.test(v)) localStorage.setItem('solanaRpc', v); else localStorage.removeItem('solanaRpc'); } catch (e) {} say(v && !/^https:\/\//.test(v) ? 'An endpoint starts with https://. The usual one is kept.' : 'Reload the page to read through ' + (v || 'the usual endpoint') + '.'); });
    ['on-to', 'on-ttl', 'on-update'].forEach((id) => $(id).addEventListener('input', check));
    $('on-label').addEventListener('input', () => { const i = $('on-label'), v = i.value.toLowerCase().replace(/[\s._]+/g, '-'); if (v !== i.value) i.value = v; check(); lookup(); });
    $('on-target').addEventListener('input', () => { const i = $('on-target'), id = idOf(i.value); if (id !== i.value && TX.test(id)) i.value = id; check(); probe(); });
    $('on-connect').addEventListener('click', connect); $('on-go').addEventListener('click', mint); $('on-label').addEventListener('input', drawCost); readCost();
    desk = cfg.desk || null;
    if (cfg.deskLocal && /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && new URLSearchParams(location.search).get('desk') === 'local') desk = cfg.deskLocal;   // a desk on this computer, for testing
    wirePublish(); wireCtl(); discover(); check(); wireBuy();
    await read();
  } catch (e) { tag($('on-state'), 'not read', 'bad'); say('The name could not be read: ' + (e.message || e) + ' Reload to try again.', true); }
})();
