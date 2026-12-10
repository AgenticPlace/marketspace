/* overlord-names.js: mint an undername of the ar.io name "overlord" (label_overlord), for overlord-names.html.
 *
 * An ar.io name is run by its name token (ANT), an account on Solana. An undername is one record on that token:
 *   label -> a 43-character Arweave id, with a time-to-live. The token's program lets only the owner or a controller
 *   create a record (error OnlyOwnerOrControllerCanCreate otherwise); a record may be given its own owner.
 * The page reads the name, its token, its owner, its controllers, its slot limit and its records live (no wallet
 * needed), runs the mint as a dry run from the connected address (testaMINT: a simulation, nothing signed), and only
 * then opens the wallet. Wallets are found by the Wallet Standard; the wallet signs the transaction bytes and the
 * page sends them. Nothing is sent before the MINT button.
 * Library: vendor/ario-sdk.js (@ar.io/sdk 4.5.2 and @solana/kit, bundled; see deploy/arns-bundle). No CDN. */
import { ARIO, ANT, ANT_RECORD_BYTES, createSolanaRpc, createSolanaRpcSubscriptions, getTransactionEncoder, getTransactionDecoder, getBase64EncodedWireTransaction, address, isAddress } from './ario-sdk.js?v=5a90857fad';

const $ = (id) => document.getElementById(id);
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, TX = /^[A-Za-z0-9_-]{43}$/;
const short = (a) => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';
let cfg, rpc, subs, name, rec, owner = '', controllers = [], records = {}, wallets = [], wallet = null, account = null, dryOk = '', busy = false, reader = null, listAt = '', added = {}, known = {}, seekT = 0;

function say(text, bad) { const m = $('on-msg'); m.textContent = text || ''; m.className = 'tool-msg' + (bad ? ' bad' : ''); }
function tag(el, text, cls) { el.textContent = text; el.className = 'tag' + (cls ? ' ' + cls : ''); }
function el(t, text, attrs) { const e = document.createElement(t); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; }

/* ---------- reading ---------- */
async function read() {
  rec = await ARIO.init({ rpc }).getArNSRecord({ name });
  if (!rec) throw new Error('The name ' + name + ' is not in the ar.io registry.');
  const ant = await ANT.init({ rpc, processId: rec.processId });
  reader = ant;
  [owner, controllers] = await Promise.all([ant.getOwner(), ant.getControllers().catch(() => [])]);
  try { records = await ant.getRecords(); listAt = ''; }
  catch (e) {   // the endpoint refuses the scan: use the list read at deploy time, and read each typed name live
    const snap = await (await fetch('arns-records.json', { cache: 'no-cache' })).json();
    records = Object.assign({}, snap.records, added); listAt = snap.readAt;
  }
  draw();
}
// one name, read live: the list may be a little old, this is not
function lookup() {
  const label = $('on-label').value.trim().toLowerCase(); clearTimeout(seekT);
  if (!reader || !LABEL.test(label) || label.length > 61) return;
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
    tr.appendChild(el('td', r.transactionId, { class: 'mono' })); tr.appendChild(el('td', r.owner ? short(String(r.owner)) : ''));
    body.appendChild(tr);
  });
  $('on-asof').textContent = listAt ? 'List read ' + listAt.slice(0, 16).replace('T', ' ') + ' UTC. The name you type is read live.' : '';
  $('on-names').hidden = false; role(); check();
}
function may() { return !!account && (account.address === owner || controllers.indexOf(account.address) >= 0); }
function role() {
  const r = $('on-role'); if (!account) { r.hidden = true; return; }
  r.hidden = false;
  if (account.address === owner) tag(r, 'owner of ' + name, 'ok');
  else if (controllers.indexOf(account.address) >= 0) tag(r, 'controller of ' + name, 'ok');
  else tag(r, 'cannot mint', 'warn');
}

/* ---------- the form ---------- */
function form() {
  const label = $('on-label').value.trim().toLowerCase(), target = $('on-target').value.trim(), to = $('on-to').value.trim();
  const ttl = Math.min(86400, Math.max(60, Number($('on-ttl').value) || cfg.ttlSeconds));
  return { label, target, to, ttl, key: [label, target, to, ttl, account && account.address].join('|') };
}
function check() {
  const f = form(), need = $('on-need'), go = $('on-go'), test = $('on-check'); let why = '';
  $('on-full').textContent = f.label ? f.label + '_' + name + '.' + cfg.gateway : '';
  if (!rec) why = 'Reading the name…';
  else if (!f.label) why = 'Type a name.';
  else if (!LABEL.test(f.label) || f.label.length > 61) why = 'A name is 1 to 61 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.';
  else if (listAt && !known[f.label]) why = 'Checking the name…';
  else if (records[f.label] && !$('on-update').checked) why = f.label + '_' + name + ' is taken. Tick "Change an existing name" to point it somewhere else.';
  else if (!records[f.label] && used() >= Number(rec.undernameLimit)) why = 'All ' + rec.undernameLimit + ' slots are used.';
  else if (!TX.test(f.target)) why = 'Paste the Arweave id the name should open: 43 characters.';
  else if (f.to && !isAddress(f.to)) why = 'The owner is not a Solana address.';
  need.textContent = why; test.disabled = !!why || busy;
  go.disabled = !!why || busy || !account || dryOk !== f.key;
  if (dryOk && dryOk !== f.key) { dryOk = ''; $('on-fee').textContent = 'after the dry run'; }
  $('on-taken').hidden = !(f.label && records[f.label]);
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
    role(); check(); say(may() ? '' : 'Only the owner or a controller of ' + name + ' can mint. This wallet is neither; the dry run will show the refusal.');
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
async function dry() {
  const f = form(), as = account ? account.address : owner;
  busy = true; check(); say('Running the mint as a dry run' + (account ? '' : ', as the owner') + '. Nothing is signed.');
  try { await send(drySigner(as)); say('The dry run returned nothing.', true); }
  catch (e) {
    if (!(e instanceof Dry)) { say(e.message || String(e), true); }
    else if (e.v.err) { dryOk = ''; say(refusal(e.v), true); }
    else {
      let rent = 0n; if (!records[f.label]) { try { rent = await rpc.getMinimumBalanceForRentExemption(BigInt(ANT_RECORD_BYTES)).send(); } catch (x) {} }
      $('on-fee').textContent = (rent ? (Number(rent) / 1e9).toFixed(5) + ' SOL deposit for the record, and ' : '') + 'a network fee under 0.001 SOL';
      if (account) { dryOk = f.key; say('The dry run passed. MINT opens your wallet.'); }
      else say('The dry run passed as the owner. Connect the owner\'s or a controller\'s wallet to mint.');
    }
  }
  busy = false; check();
}
async function mint() {
  const f = form(); if (dryOk !== f.key || !account) return;
  busy = true; check(); say('Confirm in your wallet…');
  try {
    const res = await send(walletSigner()), sig = res && (res.id || res.signature || res.txSignature) || '';
    say('Minted.'); dryOk = '';
    const facts = $('on-facts'); facts.textContent = '';
    [['Name', f.label + '_' + name], ['Opens', 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/'], ['Target', f.target], ['Transaction', String(sig)]].forEach((r) => {
      const tr = el('tr'); tr.appendChild(el('th', r[0]));
      const td = el('td'); const link = r[0] === 'Opens' ? r[1] : r[0] === 'Transaction' && sig ? 'https://solscan.io/tx/' + sig : '';
      if (link) td.appendChild(el('a', r[1], { href: link, rel: 'noopener' })); else { td.textContent = r[1]; td.className = 'mono'; }
      tr.appendChild(td); facts.appendChild(tr);
    });
    $('on-result').hidden = false; $('on-next').textContent = 'A gateway shows a new name within its time-to-live, ' + Math.round(f.ttl / 60) + ' minutes here.';
    added[f.label] = { transactionId: f.target, ttlSeconds: f.ttl }; known[f.label] = true;
    await read().catch(() => {});
  } catch (e) { say(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true); }
  busy = false; check();
}

/* ---------- start ---------- */
(async function () {
  try {
    cfg = await (await fetch('arns-mint.json')).json(); name = cfg.name;
    let own = null; try { own = localStorage.getItem('solanaRpc'); } catch (e) {}
    rpc = createSolanaRpc(own || cfg.rpc); subs = createSolanaRpcSubscriptions(own ? own.replace(/^http/, 'ws') : cfg.ws);
    document.querySelectorAll('.on-name').forEach((e) => { e.textContent = name; });
    $('on-console').href = cfg.console; $('on-ttl').value = cfg.ttlSeconds;
    ['on-label', 'on-target', 'on-to', 'on-ttl', 'on-update'].forEach((id) => $(id).addEventListener('input', check));
    $('on-label').addEventListener('input', lookup);
    $('on-connect').addEventListener('click', connect); $('on-check').addEventListener('click', dry); $('on-go').addEventListener('click', mint);
    discover(); check();
    await read();
  } catch (e) { tag($('on-state'), 'not read', 'bad'); say('The name could not be read: ' + (e.message || e) + ' Reload to try again.', true); }
})();
