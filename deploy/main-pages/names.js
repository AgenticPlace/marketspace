/* names.js: the Names page (names.html). Mint a prefix of the ar.io name "overlord" (label_overlord), or of
 * another of our names with ?name=. Was overlord-names.js until 2026-12-10.
 *
 * An ar.io name is run by its name token (ANT), an account on Solana. A prefix (ar.io's own word for it is undername) is one record on that token:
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
 * Also (2026-12-10): a wallet that cannot mint submits the name to the OVERLORD on Arweave (names-submit.js); the owner's
 * page lists the submissions and fills one in; a name is bound to an iNFT and its THOT (names-bind.js); every cost is
 * shown in PAI, 1 PAI = 1 USDC (pai-oracle.js); and every transaction is recorded in this browser (names-ledger.js).
 * Library: vendor/ario-sdk.js (@ar.io/sdk 4.5.2 and @solana/kit, bundled; see deploy/arns-bundle). No CDN. */
import { ARIO, ANT, ANT_RECORD_BYTES, createSolanaRpc, createSolanaRpcSubscriptions, getTransactionEncoder, getTransactionDecoder, getBase64EncodedWireTransaction, address, isAddress } from '../vendor/ario-sdk.js?v=5a90857fad';

// Behind the OVERLORD gate the page's own files come through gate.php under other names, and a module is loaded from its text.
const gated = typeof window.overlordGet === 'function';
const GATED = { 'arns-mint.json': 'mint.json', 'arns-records.json': 'mint-records.json', 'overlord-publish.js': 'mint-publish.js', 'overlord-x402.js': 'mint-x402.js', 'overlord-landing.js': 'mint-landing.js', 'pai-oracle.js': 'mint-oracle.js', 'names-ledger.js': 'mint-ledger.js', 'names-submit.js': 'mint-submit.js', 'names-bind.js': 'mint-bind.js', 'qsig.js': 'mint-qsig.js' };
const file = (n, opt) => (gated ? window.overlordGet(GATED[n]) : fetch('../' + n, opt));
const PUB = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-publish.js')).text()], { type: 'text/javascript' }))) : await import('../overlord-publish.js?v=77c342e96a');
const X402 = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-x402.js')).text()], { type: 'text/javascript' }))) : await import('../overlord-x402.js?v=636f937e50');
const LAND = gated ? await import(URL.createObjectURL(new Blob([await (await file('overlord-landing.js')).text()], { type: 'text/javascript' }))) : await import('../overlord-landing.js?v=8c7bf1d5c1');
const blob = async (n) => import(URL.createObjectURL(new Blob([await (await file(n)).text()], { type: 'text/javascript' })));
const PAI = gated ? await blob('pai-oracle.js') : await import('../pai-oracle.js?v=e91bbdf0d0');        // PAI.oracle: 1 PAI = 1 USDC
const LEDGER = gated ? await blob('names-ledger.js') : await import('../names-ledger.js?v=481f60234b');  // every transaction, for the records
const SUB = gated ? await blob('names-submit.js') : await import('../names-submit.js?v=87b6968e65');     // submissions to the OVERLORD
const BIND = gated ? await blob('names-bind.js') : await import('../names-bind.js?v=691f4fc918');        // a name bound to an iNFT and its THOT
LEDGER.use(PAI); LEDGER.KINDS.submit = 'Submitted to the owner';

const $ = (id) => document.getElementById(id);
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, TX = /^[A-Za-z0-9_-]{43}$/;
const maxLen = () => Math.min(61, 62 - name.length);   // the token takes 61; a host label takes 63, and label_name is one
const idOf = (v) => { v = v.trim(); if (TX.test(v)) return v; const m = /(?:^|[/:=])([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(v); return m ? m[1] : v; };
const short = (a) => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';
let cfg, rpc, subs, name, rec, owner = '', controllers = [], records = {}, wallets = [], wallet = null, account = null, busy = false, reader = null, listAt = '', added = {}, known = {}, seekT = 0, probeT = 0, probed = '', slotCost = 0, gone = {}, watchT = 0, rmLabel = '';
let turbo = null, testMode = false, limit = 107520, picked = [], pl = null, quote = null, publishing = false, publishedId = '';
let liveOf = '', liveId = '', edPath = '', edT = 0, edOrig = {}, wantEdit = '';   // the name whose live page is loaded to edit, that page's id, the file in the editor, each file's text as loaded
let mine = [], stdWins = false, stdT = 0;   // the visitor's own files; whether the made page beats them where both have a file; the wait before the default files are made again
let evmWallets = [], evm = null, evmBal = null;   // the Ethereum wallet that pays in USDC, and what it holds
let desk = null, deskCat = null, buying = false;   // the name desk (mindX): where a wallet that cannot mint buys a name
let epoch = 0, SITE = null;   // epoch counts the names switched to: an answer that comes back for an earlier one is dropped
const stash = {};   // what this tab minted or removed under each name, kept while another is shown
let payOffer = new URLSearchParams(location.search).has('pay');   // the pay switch is shown once Turbo has refused a free publish, or with ?pay
const payBy = () => (document.querySelector('input[name=on-payby]:checked') || {}).value || 'x402';

function say(text, bad) { const m = $('on-msg'); m.textContent = text || ''; m.className = 'tool-msg' + (bad ? ' bad' : ''); }
function tag(el, text, cls) { el.textContent = text; el.className = 'tag' + (cls ? ' ' + cls : ''); }
function el(t, text, attrs) { const e = document.createElement(t); if (text != null) e.textContent = text; for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; }

/** Show a page in a frame. The frame is made anew each time: one that is only pointed elsewhere adds a step to the browser's
 *  history, and Back would go through the previews before it left the page. */
function frame(id, src, doc) { const old = $(id), f = old.cloneNode(false); f.removeAttribute('src'); f.removeAttribute('srcdoc'); if (doc != null) f.srcdoc = doc; else if (src) f.src = src; old.replaceWith(f); }

/* ---------- reading ---------- */
/** The list of the name's records where the endpoint will not give it: the copy a server keeps reading (cfg.recordsLive),
 *  if it answers and is the newer; else the one beside this page. Each carries the time it was read. */
let siteAt = 0;
async function siteRecords() {   // the lists kept beside the page, asked for again at most every 20 seconds
  if (!SITE || gated || Date.now() - siteAt < 20000) return; siteAt = Date.now();
  try { const j = await (await fetch('domains.json', { cache: 'no-cache' })).json(); if (j.records) SITE.records = j.records; } catch (e) {}
}
async function snapshot(name_) {
  const name = name_ || current(); await siteRecords();
  const own = SITE && SITE.records && SITE.records[name], mineAt = own ? String(own.readAt || '') : '';
  const get = async (u, opt) => { try { const r = await (/^https:/.test(u) ? fetch(u, opt) : file(u, opt)); return r.ok ? await r.json() : null; } catch (x) { return null; } };
  const at = (j) => { const m = j && ((j.names && j.names[name]) || (j.name === name ? j : null)); return m && m.records ? String(m.readAt || '') : ''; };
  const [far, near] = await Promise.all([cfg.recordsLive && !gated ? get(cfg.recordsLive, { cache: 'no-store' }) : null, get('arns-records.json', { cache: 'no-cache' })]);
  const best = at(far) > at(near) ? far : near || {}; return mineAt > at(best) ? { name, ...own } : best;
}
/** While the page is open the list is read again each minute, so the slots left and the names that exist keep up. */
async function reread() {
  if (!rec || !listAt || busy || publishing) return;
  const at = epoch, snap = await snapshot(); if (at !== epoch) return;
  const mine = (snap.names && snap.names[name]) || (snap.name === name ? snap : null);
  if (!mine || !mine.records || (mine.readAt || '') <= listAt) return;
  records = Object.assign({}, mine.records, added); Object.keys(gone).forEach((k) => { delete records[k]; }); listAt = mine.readAt;
  if (mine.undernameLimit) rec.undernameLimit = mine.undernameLimit;
  draw(); slots(); check();
}
async function read() {
  const at = epoch; let last, got = null;
  for (let n = 0; n < 3; n++) {   // public endpoints refuse a call now and then
    try { got = await ARIO.init({ rpc }).getArNSRecord({ name }); last = null; break; } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1200 * (n + 1))); }
  }
  if (at !== epoch) return;
  if (last) throw last;
  if (!got) throw new Error('The name ' + name + ' is not in the ar.io registry.');
  const ant = await ANT.init({ rpc, processId: got.processId }), [o, c] = await Promise.all([ant.getOwner(), ant.getControllers().catch(() => [])]);
  let all = null, snap = null; try { all = await ant.getRecords(); } catch (e) { snap = await snapshot(); }
  if (at !== epoch) return;   // another name was chosen while this one was read
  rec = got; reader = ant; owner = o; controllers = c;
  if (all) { records = all; listAt = ''; }
  else {   // the endpoint refuses the scan: use the list read at deploy time, and read each typed name live
    const mine = (snap.names && snap.names[name]) || (snap.name === name ? snap : { records: {}, readAt: '' });
    records = Object.assign({}, mine.records, added); Object.keys(gone).forEach((k) => { delete records[k]; }); listAt = mine.readAt || 'never';
  }
  draw(); drawCtl(); yours();
  if (!read.t) read.t = setInterval(reread, 60000);
  drawWho();
  // what one more slot costs today; the page works without it
  ARIO.init({ rpc }).getTokenCost({ intent: 'Increase-Undername-Limit', name, quantity: 1 }).then((c) => { if (at !== epoch) return; slotCost = Number(c) / 1e6; slots(); }).catch(() => {});
}
function slots() {
  if (!rec) return;
  const n = used(), max = Number(rec.undernameLimit), free = Math.max(0, max - n);
  $('on-slots').hidden = false; $('on-fill').style.width = Math.min(100, max ? n / max * 100 : 0) + '%';
  $('on-meter').setAttribute('aria-label', n + ' of ' + max + ' slots used');
  $('on-free').textContent = free;
  $('on-slotline').textContent = n + ' used of ' + max + '. ' + (free ? 'A new name takes one slot; changing a name already minted takes none.' : 'Every slot is used: change an existing name, or the owner buys more.');
  document.querySelectorAll('.on-limit').forEach((e) => { e.textContent = max; });
  if (slotCost) {
    const t = 'The owner can buy more: about ' + slotCost.toFixed(2) + ' ARIO a slot today';
    $('on-slotcost').textContent = t + '.';
    PAI.toPAI(slotCost, 'ARIO').then((q) => { if (q.state === 'value') $('on-slotcost').textContent = t + ' (about ' + PAI.format(q) + '; 1 PAI = 1 USDC, ' + q.source + ').'; });
  }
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
  const at = epoch, from = reader;
  seekT = setTimeout(async () => {
    try {
      const r = await from.getRecord({ undername: label }); if (at !== epoch) return;
      if (r && r.transactionId) records[label] = r; else delete records[label];
      known[label] = true; if ($('on-label').value.trim().toLowerCase() === label) { draw(); }
    } catch (e) {}
  }, 350);
}
/** The slots nobody holds, counted from the records on the chain; null until they are read. */
function slotsLeft() { return rec && listAt ? Math.max(0, Number(rec.undernameLimit) - used()) : null; }
function current() { return name; }
function used() { return Object.keys(records).filter((k) => k !== '@').length; }
/** A name is yours when the connected wallet owns the name token, is one of its controllers, or owns that record. */
function mineOf(k) { return !!account && (may() || String((records[k] || {}).owner || '') === account.address); }
let autoFor = '';
/** The line over the list: who is signed in and what of this is theirs, with the way to a new name. */
function drawYou(keys) {
  const p = $('on-you'); p.textContent = '';
  const n = keys.filter((k) => k !== '@' && mineOf(k)).length, all = keys.filter((k) => k !== '@').length;
  p.appendChild(document.createTextNode(!account ? 'Connect your wallet and the names it owns are marked "yours". '
    : may() ? 'Signed in as ' + short(account.address) + ', ' + (account.address === owner ? 'the owner' : 'a controller') + ' of ' + name + ': all ' + all + ' names are yours to edit, and ' + name + ' itself. '
      : n ? 'Signed in as ' + short(account.address) + ': ' + n + ' of these names ' + (n === 1 ? 'is' : 'are') + ' yours to edit. '
        : 'Signed in as ' + short(account.address) + ': none of these names is yours. '));
  const b = el('button', 'Mint a new name', { type: 'button', class: 'on-act' });
  b.addEventListener('click', () => { const i = $('on-label'); i.value = ''; $('on-update').checked = false; autoFor = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.scrollIntoView({ block: 'center' }); i.focus(); });
  p.appendChild(b);
}
function draw() {
  const n = used(), max = Number(rec.undernameLimit);
  tag($('on-state'), Math.max(0, max - n) + ' of ' + max + ' slots left', n >= max ? 'warn' : 'ok');
  $('on-token').textContent = rec.processId; $('on-owner').textContent = owner;
  const body = $('on-list').tBodies[0]; body.textContent = '';
  const keys = Object.keys(records).sort((a, b) => (a === '@' ? -1 : b === '@' ? 1 : a.localeCompare(b)));
  keys.forEach((k) => {
    const r = records[k], host = (k === '@' ? '' : k + '_') + name + '.' + cfg.gateway, tr = el('tr');
    const a = el('a', k === '@' ? name : k + '_' + name, { href: 'https://' + host + '/', rel: 'noopener' });
    const td = el('td'); td.appendChild(a); tr.appendChild(td);
    const id = el('td'); id.appendChild(el('a', r.transactionId, { class: 'mono', href: 'https://' + (cfg.probe || [cfg.gateway])[0] + '/' + r.transactionId + '/', rel: 'noopener', title: 'Open what it points at' })); tr.appendChild(id);
    tr.appendChild(el('td', r.owner ? short(String(r.owner)) : ''));
    const act = el('td', null, { style: 'white-space:nowrap;text-align:right' }), can = !account || mineOf(k);
    if (mineOf(k)) { td.appendChild(document.createTextNode(' ')); td.appendChild(el('span', 'yours', { class: 'tag ok' })); }
    if (k === '@' && can) { const c = el('button', 'Change', { type: 'button', class: 'on-act', 'aria-label': 'Change what ' + name + ' itself opens' }); c.addEventListener('click', askRoot); act.appendChild(c); }
    if (k !== '@' && can) {
      const c = el('button', 'Change', { type: 'button', class: 'on-act', 'aria-label': 'Change where ' + k + '_' + name + ' points' });
      c.addEventListener('click', () => editName(k));
      const x = el('button', 'Remove', { type: 'button', class: 'on-act', 'aria-label': 'Remove ' + k + '_' + name });
      x.addEventListener('click', () => askRemove(k));
      act.appendChild(c); act.appendChild(document.createTextNode(' ')); act.appendChild(x);
    }
    { const h = el('button', 'History', { type: 'button', class: 'on-act', 'aria-label': 'The pages ' + (k === '@' ? name : k + '_' + name) + ' has pointed at' }); h.addEventListener('click', () => showHistory(k)); if (act.childNodes.length) act.appendChild(document.createTextNode(' ')); act.appendChild(h); }
    tr.appendChild(act); body.appendChild(tr);
  });
  $('on-asof').textContent = listAt === 'never' ? 'This endpoint does not list the names. The name you type is read live.' : listAt ? 'List read ' + listAt.slice(0, 16).replace('T', ' ') + ' UTC. The name you type is read live.' : '';
  drawYou(keys);
  $('on-names').hidden = false; slots(); role(); check();
}
function may() { return !!account && (account.address === owner || controllers.indexOf(account.address) >= 0); }
function role() {
  drawBar();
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

/* ---------- www/main/: the name's page is shown first, with one large button under it, and every task is listed ----------
 * Added by deploy/build_main.py. It draws from the page's own state and calls the page's own publishNow() and mint();
 * it adds no way of sending anything. A task is ticked only from what the chain, the gateway or the wallet answered. */
var flow = { label: '', t: {} }, flowDoc = '', flowKey = '';
function flowDraw(f) {
  const box = $('nf-show'); if (!box || !cfg || !rec) return; f = f || form();
  const ok = LABEL.test(f.label) && f.label.length <= maxLen(); box.hidden = !ok; if (!ok) return;
  if (flow.label !== f.label) flow = { label: f.label, t: {} };
  const full = f.label + '_' + name + '.' + cfg.gateway, r = records[f.label], m = flow.minted, own = mine.length > 0, change = !!r && $('on-update').checked;
  const has = TX.test(f.target), free = !r && (known[f.label] || !listAt), can = may();
  // the picture: what is there, or what will be
  const show = (key, src, doc) => { $('nf-frame').hidden = false; if (flowKey === key && (!doc || doc === flowDoc)) return; flowKey = key; flowDoc = doc || ''; frame('nf-view', src, doc); };
  let what;
  $('nf-h').textContent = m ? full + ' is minted' : has ? 'The page is on Arweave' : 'What ' + full + ' will show';
  $('nf-addr').textContent = 'https://' + full + '/';
  if (m) { show('id:' + m.target, 'https://' + turbo.gateway + '/' + m.target + '/'); what = 'This is the page as it is on Arweave now. The name opens it once the gateways have read the mint.'; }
  else if (has) { show('id:' + f.target, 'https://' + turbo.gateway + '/' + f.target + '/'); what = publishedId ? 'Published: this is the page, read back from Arweave. It has no name yet.' : 'The page at the address given.'; }
  else if (r && !change) { show('id:' + r.transactionId, 'https://' + turbo.gateway + '/' + r.transactionId + '/'); what = full + ' exists. This is what it shows now.'; }
  else if (own || !$('on-idpane').hidden) { $('nf-frame').hidden = true; flowKey = ''; what = own ? 'Your own files are the page. “Preview my edit” below shows them.' : 'Paste the id of the page below.'; }
  else { const o = madePage(), p = $('on-mk-pic').checked ? picture() : null; show('made', '', LAND.landing(Object.assign({}, o, { avatar: p ? p.url : '', share: !!o.address, favicon: ownFav }))); what = 'The default page, made from the name: its picture, its card for shared links and its record for agents. Nothing is sent yet.'; }
  $('nf-what').textContent = what;
  // the tasks
  const T = [], task = (k, text, done, note, href) => T.push({ k, text, done: !!done, note: note || '', href });
  const short = (a) => String(a).slice(0, 4) + '…' + String(a).slice(-4);
  task('name', 'Name chosen', free || change || m, m ? full : r ? (change ? full + ' is yours: this changes what it shows' : full + ' is taken') : free ? full + ' is free' : 'checking…');
  task('page', 'Page made', has || (pl && !pl.problem), has && !pl ? 'given by its id' : pl ? (pl.problem || pl.items.length + (pl.items.length === 1 ? ' file, ' : ' files, ') + kb(pl.bytes) + (pl.paid.length ? ', ' + pl.paid.length + ' paid for' : ', free to publish') + (mine.length ? '' : ': the defaults')) : 'not yet');
  task('pub', 'Published to Arweave', has, has ? f.target : publishing ? 'sending…' : 'the button above does this: free for the default page, and no wallet is asked', has ? 'https://' + turbo.gateway + '/' + f.target + '/' : '');
  const sell = selling(), paid = sell && bought().filter((x) => x.name === f.label + '_' + name)[0], own2 = paid && paid.status === 'fulfilled';
  if (sell) {
    task('wallet', 'Paying wallet connected', evm || paid, evm ? short(evm.address) : 'an Ethereum wallet with USDC');
    task('paid', 'Name paid for', paid, paid ? 'payment ' + short(paid.settlement) : 'one signature, for the exact price');
    task('mint', 'Name minted by the desk', own2, own2 ? full : paid ? 'paid, not minted yet: see above' : 'straight after the payment');
  } else {
  task('wallet', 'Solana wallet connected', account || m, account ? short(account.address) + (can ? ': may mint under ' + name : ': cannot mint under ' + name + ' itself, and submits the name to ' + ask() + ' instead') : wallets.length ? 'asked for when the name is minted' : 'none found in this browser: the page can still be published');
  task('check', 'Mint checked, nothing signed', flow.checked || m, flow.checked || m ? 'the chain accepted the dry run' : 'a free call, before the wallet opens');
  task('mint', change ? 'Name changed' : 'Name minted', m, m ? 'transaction ' + short(m.sig) : flow.submitted ? 'submitted to ' + ask() + ', who mints it' : 'one signature', m && m.sig ? 'https://solscan.io/tx/' + m.sig : '');
  }
  task('live', 'Gateways open the name', flow.live, flow.gates || 'asked after the mint, every 20 seconds');
  task('thot', 'First THOT anchored on Base', flow.thot, flow.thot ? 'THOT ' + String(flow.thot).slice(0, 10) + '…, found on Base by the hash of its text' : has ? (flow.thotErr || 'not on Base yet: “Anchor its first THOT” below opens the minter with this text filled in') : 'after the page is published', flow.thot ? 'thot-lookup.html?id=' + flow.thot : '');
  const list = $('nf-tasks'); list.textContent = ''; let n = 0;
  T.forEach((x) => {
    if (x.done) { n++; if (!flow.t[x.k]) flow.t[x.k] = new Date().toISOString().slice(11, 19) + ' UTC'; } else delete flow.t[x.k];
    const li = el('li', null, { class: x.done ? 'done' : '' }); li.appendChild(el('b', (x.done ? '✓ ' : '○ ') + x.text));
    li.appendChild(document.createTextNode(' ')); li.appendChild(x.href ? el('a', x.note, { href: x.href, rel: 'noopener', target: '_blank', class: 'mono' }) : el('span', x.note));
    if (x.done) li.appendChild(el('time', flow.t[x.k])); list.appendChild(li);
  });
  $('nf-sum').textContent = n === T.length ? 'Completed successfully: all ' + n + ' tasks are done, each read back from where it happened.' : n + ' of ' + T.length + ' done.';
  $('nf-sum').className = 'tool-msg' + (n === T.length ? ' ok' : '');
  // the one large button: publish first, then the name
  const go = $('nf-go'), why = $('nf-why'); let label, off = false, note = '';
  if (m) { label = change ? 'CHANGED' : 'MINTED'; off = true; }
  else if (!has) { label = publishing ? 'PUBLISHING…' : 'PUBLISH'; off = publishing || busy || !pl || !!pl.problem || $('on-publish').disabled || (r && !change);
    note = r && !change ? $('on-need').textContent : !pl || pl.problem ? $('on-need').textContent : $('on-publish').disabled && !publishing ? $('on-plan').textContent : 'Publishing puts this page on Arweave for good: anyone can read it, and it cannot be changed or taken down.'; }
  else if (sell) { label = $('on-buygo').textContent; off = !!own2 || buying || !!r; note = $('on-buyneed').textContent; }
  else if (account && !can) { label = 'SUBMIT THE NAME'; off = $('on-submit').disabled || !!flow.submitted; note = $('on-subneed').textContent; }
  else { label = (change ? 'CHANGE ' : 'MINT ') + f.label + '_' + name; off = $('on-go').disabled; note = $('on-need').textContent; }
  go.textContent = label; go.disabled = off; why.textContent = note;
  // from the published page to its iNFT: the same links the page itself carries, to the minters on Base
  const nx = $('nf-next'); nx.hidden = !has; if (has && nx.dataset.key !== f.label + f.target) {
    nx.dataset.key = f.label + f.target; nx.textContent = '';
    const o = Object.assign(madePage(), { address: full }), withPic = picked.some((x) => x.path === LAND.avatarName(full)); o.avatar = withPic;
    const record = picked.some((x) => x.path === 'agent.json' && x.std) ? LAND.agentRecord(o) : '';
    LAND.followLinks(cfg.follow, full, $('on-mk-title').value.trim() || f.label, $('on-mk-text').value, record, withPic).forEach((l, i) => {
      const a = el('a', null, { href: l.href, class: 'cta' + (i ? ' alt' : ' nf-big'), 'aria-label': l.label }); a.appendChild(el('b', i === 0 ? 'MINT ITS iNFT ON BASE →' : i === 1 ? 'ANCHOR ITS FIRST THOT →' : l.head)); a.appendChild(el('span', l.note)); nx.appendChild(a);
      if (i === 1) { try { flow.thotText = new URL(l.href).searchParams.get('text') || ''; } catch (e) { flow.thotText = ''; } } });
    flowThot();
  }
}
/* The first THOT, confirmed from the chain: THOT_v3 names a memory by the sha256 of its bytes and keeps hashIndex(hash),
   so whether this name's first line is anchored is one free call to Base. No wallet, and nothing is sent. */
const FLOW_BASE = { rpc: 'https://mainnet.base.org', thot: '0x88877Da0d977536504375DC79c9b36b3465ab888', hashIndex: '0x6ca8c7cc' };
async function flowThot() {
  const text = flow.thotText, label = flow.label, at = epoch; if (!text || flow.thot) return;
  try {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const r = await fetch(FLOW_BASE.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: FLOW_BASE.thot, data: FLOW_BASE.hashIndex + hash }, 'latest'] }), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); if (flow.label !== label || at !== epoch) return; if (!j.result) throw new Error('no answer');
    const id = BigInt(j.result); flow.thot = id === 0n ? '' : id.toString(); flow.thotErr = '';
  } catch (e) { if (flow.label === label) flow.thotErr = 'Base could not be read just now; it is asked again in a moment'; }
  flowDraw();
}
async function flowGo() {
  const f = form();
  if (!TX.test(f.target)) { await publishNow(); flowDraw(); if (publishedId) $('nf-show').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (selling()) { if ($('on-buygo').disabled) lead(!evm && buyer() ? 'on-buyevm' : buyer() ? 'on-buygo' : 'on-buyfor'); else await buy(); return; }
  if (account && !may()) { lead('on-submit'); return; }
  await mint();
}
/* CLAIM MINT, under a name's opening words (domains.json "claim"): one press does all that is left, once every field it needs is
   filled: the page is published, then the name is minted, or bought where the desk sells it. Until then a press goes to the
   first field that is missing. It adds no way of sending anything: it calls publishNow(), mint() and buy(). */
let claiming = false;
function claimState(f) {
  const wait = (go, say) => ({ ready: false, go, say }), full = f.label + '_' + name, has = TX.test(f.target);
  if (claiming || busy || publishing || buying) { const m = [$('on-buymsg'), $('on-msg'), $('on-pubmsg')].filter((x) => x && x.textContent)[buying ? 0 : 1] || $('on-pubmsg'); return { off: true, say: (publishing ? $('on-pubmsg') : buying ? $('on-buymsg') : m).textContent || 'Working…' }; }
  if (!rec) return wait('on-label', 'Reading the name…');
  const left = slotsLeft(), slot = left ? 'slot ' + (used() + 1) + ' of ' + rec.undernameLimit : '';
  if (left === 0 && !(f.label && records[f.label])) return { off: true, say: 'All ' + rec.undernameLimit + ' slots under ' + name + ' are taken.' };
  if (!f.label) return wait('on-label', 'First, the name you want.' + (slot ? ' It takes ' + slot + '.' : ''));
  if (flow.minted && flow.label === f.label || bought().some((x) => x.name === full && x.status === 'fulfilled')) return { off: true, say: full + ' is minted.' };
  if (bought().some((x) => x.name === full)) return wait('on-buymsg', full + ' is paid for. What is left is shown below.');
  if (!LABEL.test(f.label) || f.label.length > maxLen() || records[f.label] && !(mineOf(f.label) && $('on-update').checked) || listAt && !known[f.label]) return wait('on-label', $('on-need').textContent);
  if (!has && $('on-go').disabled) return wait($('on-idpane').hidden ? 'on-label' : 'on-target', $('on-need').textContent);
  if (!selling()) {
    if (account && !may()) return wait('on-submit', 'This wallet cannot mint under ' + name + '. SUBMIT sends the name to its owner.');
    return $('on-go').disabled ? wait('on-to', $('on-need').textContent) : { ready: true, say: $('on-need').textContent.replace(/^(MINT|CHANGE) will/, 'This will') + (slot && !records[f.label] ? ' It takes ' + slot + '.' : '') };
  }
  const to = buyer(), price = priceOf(deskEntry(), f.label);
  if (testMode) return wait('on-label', 'A page on the test service is deleted in a few days, so a name cannot be bought for it.');
  if (!to || !isAddress(to)) return wait('on-buyfor', to ? 'The owner is not a Solana address.' : 'Next, the Solana address it will belong to.');
  if (!evm) return wait('on-buyevm', 'Next, the Ethereum wallet that pays.');
  if (evmBal != null && evmBal < price) return wait('on-buyevm', $('on-buyneed').textContent || 'This wallet does not hold enough USDC.');
  if (!has && pl && pl.paid.length) return wait('on-publish', 'Some files are over the free size. Publish the page first.');
  if (has && $('on-buygo').disabled) return wait('on-buygo', $('on-buyneed').textContent);
  return { ready: true, say: (has ? 'This will' : 'This will publish the page on Arweave for good, then') + ' ask your wallet to sign ' + X402.usdc(price) + ' USDC for ' + full + '.' + (slot ? ' It takes ' + slot + '.' : '') };
}
function drawClaim(f) {
  const c = claimState(f || form()), b = $('nd-claimgo'), s = $('on-claimslot'), left = slotsLeft();
  s.hidden = !left; s.disabled = !!c.off; s.textContent = 'CLAIM SLOT ' + (used() + 1);
  if ($('nd-claim').hidden) return;
  b.disabled = !!c.off; b.classList.toggle('wait', !c.ready && !c.off); if ($('nd-claimsay').textContent !== c.say) $('nd-claimsay').textContent = c.say;
}
async function claim() {
  const c = claimState(form()); if (c.off) return; if (!c.ready) { lead(c.go); return; }
  if (!selling()) { await mint(); return; }
  const at = epoch, l = form().label;
  if (!TX.test(form().target)) {
    claiming = true; check();
    try { if (!$('on-make').hidden) { await useMade(); pane(false); } await publishNow(); } catch (e) { const m = $('on-pubmsg'); m.className = 'tool-msg bad'; m.textContent = e.message || String(e); }
    claiming = false; check(); if (at !== epoch || form().label !== l) return;
    if (!TX.test(form().target)) { lead('on-pubmsg'); return; }   // the publisher has said why
  }
  if ($('on-buygo').disabled) { lead('on-buyneed'); return; }
  await buy(); lead('on-buymsg');
}
function wireFlow() {
  $('nd-claimgo').addEventListener('click', claim); $('on-claimslot').addEventListener('click', claim); ['on-buymsg', 'on-msg', 'on-pubmsg'].forEach((id) => new MutationObserver(() => drawClaim()).observe($(id), { childList: true, characterData: true, subtree: true }));
  $('nf-go').addEventListener('click', flowGo);
  setInterval(() => { if (!document.hidden && flow.thotText && !flow.thot) flowThot(); }, 20000);   // the minter opens in its own tab: on coming back, the answer is here
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flowThot(); });
  // every word the page says about the publish and the mint is repeated under the large button
  const echo = () => { const a = $('on-pubmsg'), b = $('on-msg'), s = $('nf-say'), src = b.textContent ? b : a; s.textContent = ''; s.className = 'tool-msg nf-say' + (/\bbad\b/.test(src.className) ? ' bad' : ''); src.childNodes.forEach((x) => s.appendChild(x.cloneNode(true))); flowDraw(); };
  [$('on-pubmsg'), $('on-msg'), $('on-plan'), $('on-submsg')].forEach((x) => new MutationObserver(() => { if (x.id === 'on-submsg' && /on Arweave|submitted|sent/i.test(x.textContent) && !/bad/.test(x.className)) flow.submitted = true; echo(); }).observe(x, { childList: true, characterData: true, subtree: true }));
  ['on-mk-title', 'on-mk-text', 'on-mk-accent', 'on-mk-pic', 'on-update', 'on-std'].forEach((id) => $(id).addEventListener('input', () => setTimeout(flowDraw, 300)));
}

/** The search under the name field: the names that exist and hold what was typed, each a link to what it opens. */
function drawFound(f) {
  const box = $('on-like'); box.textContent = '';
  const hits = f.label ? Object.keys(records).filter((k) => k !== '@' && k !== f.label && k.includes(f.label)).sort((a, b) => a.length - b.length || a.localeCompare(b)).slice(0, 6) : [];
  hits.forEach((k) => { const li = el('li'); li.appendChild(el('a', k + '_' + name, { class: 'mono', href: 'https://' + k + '_' + name + '.' + cfg.gateway + '/', rel: 'noopener', target: '_blank' })); box.appendChild(li); });
  box.hidden = !hits.length;
}
function check() {
  const f = form(), need = $('on-need'), go = $('on-go'); let why = '', todo = [];
  if (records[f.label] && mineOf(f.label)) { if (autoFor !== f.label) { autoFor = f.label; $('on-update').checked = true; } } else { if (autoFor) $('on-update').checked = false; autoFor = ''; }   // a name of yours opens ready to edit
  if (liveOf && f.label !== liveOf) { liveOf = ''; liveId = ''; edOrig = {}; $('on-std').checked = true; $('on-ed-frame').hidden = true; take([]); }   // another name: the loaded page is put down
  drawLive(f);
  const full = $('on-full'); full.textContent = '';
  if (f.label && LABEL.test(f.label)) { full.appendChild(el('span', 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/', { class: 'mono' })); full.appendChild(records[f.label] && mineOf(f.label) ? el('span', ' exists and is yours: give it a new page below', { class: 'yes' }) : records[f.label] ? el('span', ' exists: it cannot be minted', { class: 'no' }) : known[f.label] || !listAt ? el('span', selling() ? ' is free: it can be yours' : ' is free: it can be minted', { class: 'yes' }) : document.createTextNode(' …checking')); }
  drawFound(f); if ($('nd-ideas')) $('nd-ideas').hidden = !!f.label || !$('nd-ideas').children.length;
  if (!rec) why = 'Reading the name…';
  else if (!f.label) why = 'Type a name.';
  else if (!LABEL.test(f.label) || f.label.length > maxLen()) why = 'A name is 1 to ' + maxLen() + ' characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.';
  else if (listAt && !known[f.label]) why = 'Checking the name…';
  else if (records[f.label] && !$('on-update').checked) why = f.label + '_' + name + ' exists, so it cannot be minted. Search for another name. Its owner can tick "It is mine" to change where it points.';
  else if (!records[f.label] && used() >= Number(rec.undernameLimit)) why = 'All ' + rec.undernameLimit + ' slots are used.';
  else if (!TX.test(f.target)) {   // no page yet: MINT makes and publishes it first, when there is something to publish
    if (!$('on-idpane').hidden) why = 'Paste the id of the page: 43 characters.';
    else if (!$('on-make').hidden) todo.push('make the page', 'publish it');
    else if (pl && pl.problem) why = pl.problem;
    else if (pl && liveOf && !pl.items.some((i) => !i.keep)) why = 'Nothing is changed yet: edit a file below, or drop a new one in.';
    else if (pl) todo.push('publish the page');
    else why = 'Give the name its page: drop a file or a folder above, or make a simple one.';
  }
  else if (records[f.label] && records[f.label].transactionId === f.target && Number(records[f.label].ttlSeconds) === f.ttl && !f.to) why = f.label + '_' + name + ' already opens that.';
  else if (f.to && !isAddress(f.to)) why = 'The owner is not a Solana address.';
  const verb = records[f.label] && $('on-update').checked ? 'change' : 'mint';
  if (!why && !busy) {
    if (!account && !testMode) todo.push('connect your wallet');
    todo.push(testMode ? 'check the ' + verb + ' (test service: nothing is signed)' : 'sign the ' + verb);
    need.textContent = (verb === 'change' ? 'CHANGE' : 'MINT') + ' will ' + todo.join(', then ') + '.';
  } else if (why) { need.textContent = why; if (!f.label && rec) { need.textContent = 'First: '; const a = el('a', 'search for a name', { href: '#on-label' }); a.addEventListener('click', (e) => { e.preventDefault(); lead('on-label'); }); need.appendChild(a); need.appendChild(document.createTextNode('. Everything after it is filled in for you.')); } }
  go.disabled = (!!why && !(rec && !f.label)) || busy || publishing;
  drawSteps(f, why);
  $('on-hint').hidden = TX.test(f.target);
  $('on-taken').hidden = !(f.label && records[f.label]);
  go.textContent = (records[f.label] && $('on-update').checked ? 'CHANGE ' : 'MINT ') + (LABEL.test(f.label) ? f.label : 'name') + '_' + name;
  drawSubmit(f, why);
  drawBuy(f, why); flowDraw(f); drawClaim(f);
}

/* ---------- wallets (Wallet Standard) ---------- */
function found(w) {
  if (!w || !w.features || !w.features['standard:connect'] || !w.features['solana:signTransaction']) return;
  if ((w.chains || []).indexOf(cfg.chain) < 0 || wallets.some((x) => x.name === w.name)) return;
  wallets.push(w); wallets.sort((a, b) => walletRank(a.name) - walletRank(b.name));   // Solflare, Phantom, MetaMask, MetaMask Flask, then the rest as found
  $('on-connect').disabled = false; $('on-nowallet').hidden = true;
  if (!$('on-choose').hidden) drawChoose();   // a wallet that announces itself late joins the open list
}
const WALLET_ORDER = ['solflare', 'phantom', 'metamask', 'metamask flask'];
function walletRank(n) { const i = WALLET_ORDER.indexOf(String(n).trim().toLowerCase()); return i < 0 ? WALLET_ORDER.length : i; }
function discover() {
  const api = Object.freeze({ register: (...ws) => { ws.forEach(found); return () => {}; } });
  window.addEventListener('wallet-standard:register-wallet', (e) => { try { e.detail(api); } catch (x) {} });
  window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  setTimeout(() => { if (!wallets.length) $('on-nowallet').hidden = false; }, 1500);
}
/* Nothing about the wallet is kept in this browser, and no wallet is asked quietly: a wallet connects only when its
   row in the chooser is pressed. Leaving the page (closing the tab or the browser, or going elsewhere) disconnects it. */
try { localStorage.removeItem('names.solana'); localStorage.removeItem('overlordBought'); } catch (e) {}   // what earlier versions kept
let chosen = null;   // the one waiting on the chooser: called with nothing when it closes
function closeChoose() { $('on-choose').hidden = true; $('on-connect').setAttribute('aria-expanded', 'false'); if (chosen) { const f = chosen; chosen = null; f(); } }
/** The chooser: the Solana wallets this browser has, in order, each a row. Pressing a row connects that wallet and no other. */
function drawChoose() {
  const box = $('on-choose-list'); box.textContent = '';
  wallets.forEach((w) => {
    const b = el('button', null, { type: 'button', class: 'w' }), i = el('span', null, { class: 'i', 'aria-hidden': 'true' }), t = el('span', null, { class: 't' });
    if (typeof w.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg)[;,]/.test(w.icon)) i.appendChild(el('img', null, { src: w.icon, alt: '' })); else i.textContent = w.name.charAt(0).toUpperCase();
    t.appendChild(el('b', w.name)); t.appendChild(el('small', 'In this browser · Solana'));
    b.appendChild(i); b.appendChild(t); b.appendChild(el('span', null, { class: 'go', 'aria-hidden': 'true' }));
    b.addEventListener('click', async () => { t.lastChild.textContent = 'Approve in ' + w.name + '…'; await connect(w); if (account) closeChoose(); else t.lastChild.textContent = 'In this browser · Solana'; });
    box.appendChild(b);
  });
  $('on-choose-none').hidden = !!wallets.length;
}
/** Open the chooser and wait until a wallet is connected or the chooser is closed. */
function choose() {
  if (account) return Promise.resolve();
  drawChoose(); $('on-choose').hidden = false; $('on-connect').setAttribute('aria-expanded', 'true');
  const first = $('on-choose-list').querySelector('button'); (first || $('on-choose-x')).focus({ preventScroll: true });
  return new Promise((done) => { const before = chosen; chosen = () => { if (before) before(); done(); }; });
}
/** Log out, truly. What the wallet allowed ends at once: `session` moves on, and a connection or a signature that was still
 *  being asked for is dropped when it comes back. The wallets are told to disconnect, the header's sign-in ends with them,
 *  and the page then starts again at an address with no name, edit or target in it. So nothing of the participant is left
 *  to forget here: not the page loaded to edit, a check that passed, a key file, or a word typed.
 *  leaving: the page is being closed or left, so there is no time to wait. The browser may keep it for its Back button:
 *  it is hidden, and starts again if it is shown. */
let session = 0, signedOut = false;
const signedIn = () => !!(account || evm || bindProv);
function revoke(p) { try { if (p && p.request) p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }).catch(() => {}); } catch (e) {} }
function forget() {
  closeChoose(); wallet = null; account = null; evm = null; evmBal = null; bindProv = null; bindFrom = ''; lastBinding = null; qkey = null; rmLabel = '';
  try { sessionStorage.removeItem('apNamesLedger.v1'); const due = bought().filter((x) => x.status !== 'fulfilled'); if (due.length) bought(due); else sessionStorage.removeItem('overlordBought'); } catch (e) {}   // a payment whose name is still to come stays listed: its id is the buyer's only receipt
}
/** The address without the name, edit or target in it, and no word typed: a browser that puts either back after a reload finds none. */
function tidy() {
  const q = new URLSearchParams(location.search); [...q.keys()].forEach((k) => { if (['name', 'desk', 'turbo'].indexOf(k) < 0) q.delete(k); });
  document.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea').forEach((e) => { e.value = ''; });
  try { sessionStorage.setItem('namesLoggedOut', '1'); sessionStorage.removeItem('apFlow'); }   // apFlow: the name and the words flow.js carries between the pages
  catch (e) {}
  window.history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
}
function startAgain() { tidy(); location.reload(); }
async function logout(leaving) {
  if (!signedIn() && !wallet) return; session++; signedOut = true;
  const w = wallet, payers = [evm && evm.provider, bindProv]; forget(); payers.forEach(revoke);
  let off = null; try { const d = w && w.features['standard:disconnect']; if (d) off = Promise.resolve(d.disconnect()).catch(() => {}); } catch (e) {}
  if (leaving) { document.documentElement.style.visibility = 'hidden'; return; }
  document.querySelectorAll('main,header.shell').forEach((e) => { e.inert = true; }); tidy(); say('Logging out…');
  if (off) await Promise.race([off, new Promise((r) => setTimeout(r, 2500))]);
  try { if (window.APLogin && window.APLogin.state && window.APLogin.state()) await window.APLogin.cleanExit({ reload: false }); } catch (e) {}
  for (const end = Date.now() + 60000; Date.now() < end && (busy || publishing || buying || claiming || held);) await new Promise((r) => setTimeout(r, 200));   // what was already signed is let finish, so a payment's receipt is not lost
  startAgain();
}
document.addEventListener('aplogout', () => { logout(); });   // the header's Sign out ends this too
window.addEventListener('pagehide', () => { logout(true); });   // the tab or the browser is closed, or the page is left
window.addEventListener('pageshow', (e) => { if (e.persisted && signedOut) startAgain(); });   // come back to with the Back button
function saidOut() { try { if (!sessionStorage.getItem('namesLoggedOut')) return; sessionStorage.removeItem('namesLoggedOut'); } catch (e) { return; }
  say('Logged out. The wallet is disconnected and nothing here can be signed until one connects again. Pages this browser published stay listed under Publish. To also remove this site from the wallet\'s own list, use the wallet\'s settings.'); }
/* Which wallet is where, in the guide at the top of the form. */
function drawWho() {
  const put = (id, t, ok) => { const e = $(id); if (e) tag(e, t, ok ? 'ok' : ''); };
  const s = window.APLogin && window.APLogin.state && window.APLogin.state();
  put('on-w-login', s ? (s.unverified ? 'connected, not signed in' : 'signed in') + ' ' + short(s.address) + (s.rung ? ' · ' + s.rung.label : '') : 'not signed in', s && !s.unverified);
  drawBar();
  put('on-w-sol', account ? short(account.address) + ' · Solana mainnet' : 'not connected', account);
  put('on-w-evm', evm ? short(evm.address) + (evmAt === turbo.x402.chainId ? ' · ' + turbo.x402.chainName : ' · on another chain; it is asked to switch when you pay') : 'not connected', evm && evmAt === turbo.x402.chainId);
}
/** The top bar: CONNECT, or CONNECTED and the address; and the details in the panel under it. */
function drawBar() {
  if ((account ? account.address : '') !== yoursFor) yours();
  const b = $('on-connect'), on = !!account; if (!$('nd-pick')) return;
  b.className = on ? 'on' : ''; b.textContent = on ? 'Connected' : 'Connect'; if (on) b.appendChild(el('small', short(account.address)));
  $('nd-h').textContent = on ? 'Connected' : 'Connect your wallet'; $('nd-pick').hidden = on; $('nd-solrow').hidden = !on; $('nd-rolerow').hidden = !on;
  $('nd-addr').textContent = on ? account.address : ''; $('on-logout').hidden = !signedIn();
  const n = on && rec ? Object.keys(records).filter((k) => k !== '@' && mineOf(k)).length : 0; $('nd-mine').textContent = on && rec ? n + (n === 1 ? ' name' : ' names') + ' yours to edit' : '';
  tag($('nd-evm'), evm ? short(evm.address) : 'not connected', evm ? 'ok' : ''); const g = $('nd-evmgo'); g.hidden = !!evm; g.disabled = !evmWallets.length; g.textContent = evmWallets.length ? 'Connect Ethereum wallet' : 'No Ethereum wallet found';
}
/* Your names: everything the connected wallet may edit, under all the names on this page, each with its Edit. Who owns each
   of the five is read from the chain; the lists are the freshest there are, with what this page itself changed on top. */
const whose = {}; let yoursAt = 0, yoursFor = '';
async function yours() {
  const box = $('nd-yours'), a = account && account.address, at = ++yoursAt; if (!box) return;
  if (!a || !SITE) { box.hidden = true; yoursFor = ''; $('nd-yourslist').textContent = ''; return; }
  if (yoursFor !== a) { yoursFor = a; $('nd-yourslist').textContent = ''; $('nd-yourssay').textContent = 'Looking for them on the chain…'; } box.hidden = false;
  const got = []; let missed = 0;
  await Promise.all(SITE.order.map(async (n, i) => {
    if (n === name && rec) whose[n] = { owner, controllers };
    for (let t = 0; t < 3 && !whose[n]; t++) { await new Promise((r) => setTimeout(r, 250 * i + 1200 * t)); try { const r = await ARIO.init({ rpc }).getArNSRecord({ name: n }), ant = await ANT.init({ rpc, processId: r.processId }), [o, c] = await Promise.all([ant.getOwner(), ant.getControllers().catch(() => [])]); whose[n] = { owner: String(o), controllers: c.map(String) }; } catch (e) {} }
    if (!whose[n]) missed++;
    const s = await snapshot(n), m = (s.names && s.names[n]) || (s.name === n ? s : null), kept = n === name ? { added, gone } : stash[n] || {}, all = Object.assign({}, m && m.records, kept.added); if (n === name) Object.assign(all, records); Object.keys(kept.gone || {}).forEach((k) => { delete all[k]; });
    const rules = whose[n] && (whose[n].owner === a || whose[n].controllers.indexOf(a) >= 0);
    Object.keys(all).sort().forEach((k) => { if (k === '@' ? rules : rules || String(all[k].owner || '') === a) got.push([i, n, k]); });
  }));
  if (at !== yoursAt || !account || account.address !== a) return;
  got.sort((x, y) => (x[2] === '@') - (y[2] === '@') || x[0] - y[0] || x[2].localeCompare(y[2])); const names = got.filter((x) => x[2] !== '@').length, ul = $('nd-yourslist'); ul.textContent = '';
  got.forEach(([, n, k]) => { const full = k === '@' ? n : k + '_' + n, li = el('li', null, { 'data-name': n }), b = el('button', 'Edit', { type: 'button', class: 'on-act', 'aria-label': 'Edit ' + full }); li.appendChild(el('a', full + '.' + cfg.gateway, { href: 'https://' + full + '.' + cfg.gateway + '/', rel: 'noopener', target: '_blank' })); b.addEventListener('click', () => editYours(n, k, b)); li.appendChild(b); ul.appendChild(li); });
  const main = got.length - names;
  $('nd-yourssay').textContent = (got.length ? names + (names === 1 ? ' name' : ' names') + (main ? ', and ' + main + ' main ' + (main === 1 ? 'name' : 'names') : '') + '. Edit opens the live page; nothing changes until you sign.' : 'This wallet holds no names here yet. Choose one below.') + (missed ? ' ' + missed + ' could not be read just now.' : '');
}
async function editYours(n, k, b) {
  b.disabled = true; try { if (!(await switchTo(n, true)) || name !== n || !rec) return; if (k === '@') { askRoot(); $('on-rm').scrollIntoView({ block: 'center', behavior: 'smooth' }); $('on-rootid').focus({ preventScroll: true }); } else await editName(k); } finally { b.disabled = false; }
}
function wireBar() {
  $('nd-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(account.address); $('nd-copy').textContent = 'Copied'; } catch (e) { $('nd-copy').textContent = 'Select and copy'; } setTimeout(() => { $('nd-copy').textContent = 'Copy'; }, 1500); });
  $('nd-evmgo').addEventListener('click', () => $('on-evm-connect').click());
  new MutationObserver(drawBar).observe($('on-evm-connect'), { attributes: true, attributeFilter: ['disabled'] });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('on-choose').hidden && !document.querySelector(':popover-open')) { closeChoose(); $('on-connect').focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!$('on-choose').hidden && !chosen && !e.target.closest('.nd-wallet,[popover]')) closeChoose(); });   // while MINT waits for a wallet the panel stays until it is closed
}
let evmAt = 0;
document.addEventListener('aplogin', drawWho);
function evmHeard(p) {   // the paying wallet changed chain or account: say so, and never pay from an account it left
  if (!p.on || p.__names) return; p.__names = true;
  p.on('chainChanged', (h) => { evmAt = Number(h); drawWho(); });
  p.on('accountsChanged', (a) => {
    if (!evm || (a[0] || '').toLowerCase() === evm.address.toLowerCase()) return;
    evm = null; evmBal = null; $('on-evm-connect').textContent = 'Connect Ethereum wallet'; $('on-evm-state').textContent = 'The wallet changed account. Connect it again to pay from it.'; drawWho(); drawPlan(); check();
  });
}
async function connect(w) {
  if (!w) return choose();   // no wallet named: the chooser is shown, and this waits for it
  const quiet = false, at = session; wallet = w;
  try {
    const out = await w.features['standard:connect'].connect();
    if (at !== session) { try { const d = w.features['standard:disconnect']; if (d) d.disconnect().catch(() => {}); } catch (e) {} return; }   // logged out while the wallet was asking
    account = (out.accounts || wallet.accounts || []).filter((a) => (a.chains || []).indexOf(cfg.chain) >= 0)[0] || null;
    if (!account) throw new Error('That wallet shared no Solana mainnet account. A page cannot move a Solana wallet: choose mainnet in the wallet\'s own settings (turn off testnet or developer mode), then connect again.');
    tag($('on-wallet'), wallet.name + ' ' + short(account.address), 'ok'); $('on-connect').textContent = 'Connected'; $('on-logout').hidden = false;
    const ev = wallet.features['standard:events'];
    if (ev && !wallet._onHeard) { wallet._onHeard = true; const mine = wallet; ev.on('change', () => {
      if (wallet !== mine) return;   // logged out, or another wallet was chosen
      const next = (mine.accounts || []).filter((a) => (a.chains || []).indexOf(cfg.chain) >= 0)[0] || null, was = account && account.address;
      if (!next) return void logout(); account = next;
      if (next.address !== was) { session++; rmLabel = ''; rmSay(''); $('on-ctlgo').disabled = true; delete $('on-ctlgo').dataset.key; }
      if (account) tag($('on-wallet'), wallet.name + ' ' + short(account.address), 'ok'); else { tag($('on-wallet'), 'not connected'); $('on-connect').textContent = 'Connect wallet'; $('on-logout').hidden = true; }
      drawWho(); if (rec) draw(); else { role(); check(); } say(account ? 'The wallet changed account.' : 'The wallet disconnected.');
    }); }
    if (pl && pl.paid.length) price();
    drawWho(); if (rec) draw(); else { role(); check(); } if (!quiet) say(may() ? '' : 'Only the owner or a controller of ' + name + ' can mint. This wallet is neither' + (deskEntry() ? '; it can buy a name below.' : '.'));
  } catch (e) { if (at !== session) return; wallet = null; account = null; say(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing is connected.' : (e.message || 'The wallet did not connect.'), true); }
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
  const enc = getTransactionEncoder(), dec = getTransactionDecoder(), at = session, w = wallet, who = account;
  const here = () => { if (at !== session) throw new Error('You logged out or changed account. Nothing was sent.'); };
  return { address: address(account.address), async modifyAndSignTransactions(txs) {
    const out = [];
    for (const tx of txs) {
      here(); const res = await w.features['solana:signTransaction'].signTransaction({ account: who, chain: cfg.chain, transaction: new Uint8Array(enc.encode(tx)) });
      here(); const signed = dec.decode((res[0] || res).signedTransaction);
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
let rentSol = null, rentPai = null;
async function readCost() {
  try { rentSol = Number(await rpc.getMinimumBalanceForRentExemption(BigInt(ANT_RECORD_BYTES)).send()) / 1e9; } catch (e) { rentSol = null; }
  drawCost();
  if (rentSol) { rentPai = await PAI.toPAI(rentSol, 'SOL'); drawCost(); }
}
function drawCost() {
  const f = form(), change = !!records[f.label];
  $('on-fee').textContent = change ? 'a fee under 0.001 SOL; no new slot' : (rentSol ? rentSol.toFixed(5) + ' SOL deposit' + (rentPai && rentPai.state === 'value' ? ' (about ' + PAI.format(rentPai) + ')' : '') + ', returned if the name is removed, and ' : '') + 'a fee under 0.001 SOL';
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
  if (!form().label) { lead('on-label'); return; }   // no name yet: MINT leads to the first field
  busy = true; check();
  try {
    if (!TX.test(form().target)) {
      if (!$('on-make').hidden) { step(1, 'Making the page…'); await useMade(); pane(false); }
      if (!pl || pl.problem) throw new Error((pl && pl.problem) || 'There is no page to publish.');
      if (pl.paid.length && payBy() !== 'x402' && !account) { step(3, 'These files are paid for with credits: choose your wallet…'); await connect(); if (!account) { say('No wallet was chosen. Nothing was sent.'); throw new Stop(); } }
      step(2, 'Publishing the page to Arweave…'); await publishNow();
      if (!TX.test(form().target)) throw new Stop();   // the publisher has said why
    }
    if (!account && !testMode) {
      if (!wallets.length) throw new Error('The page is published. No Solana wallet was found in this browser: open this page where the owner\'s wallet is, and press MINT again.');
      step(3, 'Choose your wallet…'); await connect(); if (!account) { say('No wallet was chosen. Nothing was sent.'); throw new Stop(); }
    }
    const f = form(), was = !!records[f.label];
    step(4, 'Checking the ' + (was ? 'change' : 'mint') + '. Nothing is signed yet.');
    try { await send(drySigner(account ? account.address : owner)); throw new Error('The check returned nothing.'); }
    catch (e) { if (!(e instanceof Dry)) throw e; if (e.v.err) throw new Error(refusal(e.v)); }
    flow.checked = true; flowDraw();
    if (testMode) {
      stepNow = 0; say('Test service: the page is on the test service and the ' + (was ? 'change' : 'mint') + ' passed its check' + (account ? '' : ', as the owner') + '. Nothing was signed: a permanent name cannot point at a test page. Open this page without ?turbo=test to mint.');
      return;
    }
    say('Confirm in your wallet…');
    const res = await send(walletSigner()), sig = res && (res.id || res.signature || res.txSignature) || '';
    say(was ? 'Changed.' : 'Minted.'); delete gone[f.label]; flow.minted = { target: f.target, sig: String(sig) }; flowDraw();
    LEDGER.add({ kind: was ? 'change' : 'mint', name: f.label + '_' + name, chain: cfg.chain, tx: String(sig), url: sig ? 'https://solscan.io/tx/' + sig : '', from: account.address, target: f.target, amount: was ? null : rentSol, asset: was ? null : 'SOL', note: was ? 'network fee only' : 'record deposit, returned on removal; network fee not included' });
    bindOffer(f.label, f.target);
    const facts = $('on-facts'); facts.textContent = '';
    [['Name', f.label + '_' + name], ['Opens', 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/'], ['Target', f.target], ['Transaction', String(sig)]].forEach((r) => {
      const tr = el('tr'); tr.appendChild(el('th', r[0]));
      const td = el('td'); const link = r[0] === 'Opens' ? r[1] : r[0] === 'Transaction' && sig ? 'https://solscan.io/tx/' + sig : '';
      if (link) td.appendChild(el('a', r[1], { href: link, rel: 'noopener' })); else { td.textContent = r[1]; td.className = 'mono'; }
      tr.appendChild(td); facts.appendChild(tr);
    });
    { const tr = el('tr'), td = el('td'), u = editLink(f.label); tr.appendChild(el('th', 'Edit it')); td.appendChild(el('a', u, { href: u })); tr.appendChild(td); facts.appendChild(tr);
      const tr2 = el('tr'), td2 = el('td'), u2 = fillLink(f.label, f.target); tr2.appendChild(el('th', 'This version')); td2.appendChild(el('a', u2, { href: u2, title: 'Opens this page with the name and this address filled in, to point the name back at this version' })); tr2.appendChild(td2); facts.appendChild(tr2); }
    $('on-result').hidden = false; $('on-next').textContent = was ? 'A gateway shows the change within the time to live the name had before.' : 'A gateway shows a new name within a few minutes.';
    watch(f.label, f.target); followUp(f.label); delivered(f.label, f.target);
    added[f.label] = { transactionId: f.target, ttlSeconds: f.ttl }; known[f.label] = true;
    if (liveOf === f.label) { liveOf = ''; liveId = ''; edOrig = {}; mine = []; $('on-ed').hidden = true; }   // the edit is live: the next edit starts from the new page
    $('nf-show').scrollIntoView({ block: 'start', behavior: 'smooth' });   // straight to the picture of what was made
    await read().catch(() => {});
  } catch (e) {
    if (!(e instanceof Stop)) say(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true);
  } finally { stepNow = 0; busy = false; check(); }
}

/* ---------- controllers: the owner lets another key mint (the name desk's key, to sell names) ----------
 * A controller can make, change and remove records. It cannot transfer the name. The owner can remove it again. */
/* Delivery: the new name is handed over with its avatar, the picture that is also its page's favicon. The picture
   made here is shown at once; for any other page the gateway is asked for the picture (tv.jpg for tv_overlord), and nothing shows if it has none. */
function delivered(label, target) {
  const img = $('on-avatar'), full = label + '_' + name + '.' + cfg.gateway, av = LAND.avatarName(full), src = 'https://' + full + '/' + av, own = picked.some((f) => f.path === av && f.std);
  $('on-yourname').textContent = full;
  img.hidden = true; img.onload = () => { img.hidden = false; }; img.onerror = () => { img.hidden = true; $('on-avline').hidden = true; };
  img.src = own ? picture().url : 'https://' + turbo.gateway + '/' + target + '/' + av;
  if (!own) img.onerror = () => { img.onerror = () => { img.hidden = true; $('on-avline').hidden = true; }; img.src = 'https://' + turbo.gateway + '/' + target + '/avatar.jpg'; };   // a page made before the picture took the name's prefix
  const line = $('on-avline'); line.textContent = 'Avatar and favicon: '; line.appendChild(el('a', src, { href: src, rel: 'noopener', target: '_blank' })); line.hidden = false;
}
function followUp(label) {   // the name is minted: the same two next steps the made page carries, as cards
  const box = $('on-follow'); if (!box || !cfg.follow) return; box.textContent = '';
  const o = Object.assign(madePage(), { address: label + '_' + name + '.' + cfg.gateway });
  const withPic = picked.some((f) => f.path === LAND.avatarName(o.address)); o.avatar = withPic;
  const record = picked.some((f) => f.path === 'agent.json' && f.std) ? LAND.agentRecord(o) : '';   // only when the made page, with its record, is what was published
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
let held = 0;   // signatures and sends under way outside mint, publish and buy: the name is not switched under them
async function ctl(real, removing) {
  const a = $('on-ctl').value.trim(), m = $('on-ctlmsg'), out = (t, bad) => { m.textContent = t; m.className = 'tool-msg' + (bad ? ' bad' : ''); };
  if (!isAddress(a)) return out('Paste the Solana address of the key.', true);
  if (!removing && controllers.indexOf(a) >= 0) return out('That key is already a controller.', true);
  if (removing && controllers.indexOf(a) < 0) return out('That key is not a controller.', true);
  if (real && !(account && account.address === owner)) return out('Connect the owner\'s wallet: only the owner changes controllers.', true);
  const act = removing ? 'removeController' : 'addController', word = removing ? 'remove' : 'add';
  out(real ? 'Confirm in your wallet…' : 'Running it as a dry run, as the owner. Nothing is signed.');
  held++; try {
    const ant = await ANT.init({ rpc, rpcSubscriptions: subs, processId: rec.processId, signer: real ? walletSigner() : drySigner(owner) });
    const res = await ant[act]({ controller: a });
    out((removing ? 'Removed. ' : 'Added. ') + short(a) + (removing ? ' can no longer mint.' : ' can now mint names under ' + name + '.')); const sig = res && (res.id || res.signature) || '';
    if (sig) { m.appendChild(document.createTextNode(' ')); m.appendChild(el('a', 'Transaction', { href: 'https://solscan.io/tx/' + sig, rel: 'noopener', target: '_blank' })); }
    if (real) LEDGER.add({ kind: removing ? 'controller-remove' : 'controller-add', name, chain: cfg.chain, tx: String(sig), url: sig ? 'https://solscan.io/tx/' + sig : '', from: account.address, target: a });
    $('on-ctlgo').disabled = true; await read().catch(() => {}); drawCtl();
  } catch (e) {
    if (e instanceof Dry) { if (e.v.err) { $('on-ctlgo').disabled = true; out(refusal(e.v), true); } else { $('on-ctlgo').disabled = !(account && account.address === owner); $('on-ctlgo').dataset.key = act + a; out('The dry run passed. ' + (account && account.address === owner ? 'The button beside it opens your wallet to ' + word + ' the controller.' : 'Connect the owner\'s wallet to ' + word + ' it.')); } }
    else out(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true);
  } finally { held--; }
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
/** The price of a label, in millionths of a USDC, as the desk works it out (tools/arns_desk.py price): by its length, or what
 *  the desk says a name costs now. The desk's own offer is checked against this before anything is signed. */
function priceOf(e, label) {
  const p = e.pricing || {};
  if (p.kind === 'length' && label) { const t = p.tiers.slice().sort((a, b) => a.max - b.max).filter((x) => label.length <= x.max)[0]; if (t) return BigInt(t.price_microusd); }
  return BigInt(e.priceMicrousd);
}
function drawPrices(e, label) {   // every price there is, with the one that applies marked
  const ul = $('nd-price'), p = e.pricing || {}, usd = (v) => '$' + X402.usdc(BigInt(v)).replace(/\.00$/, ''), out = [], now = priceOf(e, label); ul.textContent = '';
  if (p.kind === 'length') {
    let from = 1; p.tiers.slice().sort((a, b) => a.max - b.max).forEach((t) => { out.push([(from >= t.max ? t.max : from + ' to ' + t.max) + (t.max === 1 ? ' letter: ' : ' letters: ') + usd(t.price_microusd), label && label.length >= from && label.length <= t.max]); from = t.max + 1; });
    out.push([from + ' letters or more: ' + usd(e.priceMicrousd), label && label.length >= from]);
    if (out.length > 8) { const gap = ['then about half for each letter more', false]; out.splice(0, out.length, ...out.filter((x, i) => i < 6 || x[1] || i === out.length - 1)); out.splice(6, 0, gap); }   // a long list: the first six, the one that applies, and the last
  } else if (p.kind === 'steps') {
    let from = 0; p.steps.slice().sort((a, b) => a.until - b.until).forEach((s, i, all) => { const here = e.sold < s.until && e.sold >= from || (i === all.length - 1 && e.sold >= s.until); out.push([(from === 0 ? 'First ' + s.until : 'Then to ' + s.until) + ': ' + usd(s.price_microusd), here]); from = s.until; });
  }
  out.forEach(([t, here]) => ul.appendChild(el('li', t, here ? { class: 'now', 'aria-current': 'true' } : null))); return now;
}
/* The page sells: the desk is open and this wallet cannot mint. Then BUY stands where MINT did; the owner still sees MINT. */
function selling() { return !!desk && !may() && !!deskEntry(); }
const pageOf = (f) => TX.test(f.target);
function buyer() { return (account && account.address) || $('on-to').value.trim(); }
function drawBuy(f, why) {
  const box = $('on-buy'); if (!box) return;
  const e = deskEntry(), on = selling(); box.hidden = !on;
  box.closest('form').classList.toggle('selling', on); $('on-factmint').hidden = on; $('on-factsell').hidden = !on;
  if (!on) return;
  const price = drawPrices(e, LABEL.test(f.label) ? f.label : ''), to = buyer(), open = (e.pricing || {}).kind === 'length' && !LABEL.test(f.label); let need = '';   // open: priced by length, and no name typed yet
  $('on-buyprice').textContent = (open ? 'Priced by length, paid once' : '$' + X402.usdc(price) + ' (' + X402.usdc(price) + ' PAI), paid once in USDC') + (e.leftToSell != null ? ' · ' + Math.min(e.leftToSell, slotsLeft() ?? e.leftToSell) + ' left' : '');
  $('on-factsell').textContent = 'Publish your page free, then buy the name' + (open ? ', priced by its length and' : ' for ' + X402.usdc(price) + ' USDC,') + ' paid once. It is yours for good. If you own ' + name + ', connect its wallet to mint.';
  const done = bought().filter((x) => x.status === 'fulfilled' && x.name === f.label + '_' + name)[0];
  if (done) need = ' ';
  else if (records[f.label]) need = 'That name is taken. Choose another.';
  else if (why && !(TX.test(f.target) === false && f.label && known[f.label])) need = why;
  else if (publishing) need = 'Publishing your page…';
  else if (!pageOf(f)) need = 'First, the page it opens: PUBLISH below puts it on Arweave, free. Or paste the id of one you have.';
  else if (testMode) need = 'A page on the test service is deleted in a few days, so a name cannot be bought for it.';
  else if (!to) need = 'Put the Solana address the name will belong to, or connect that wallet at the top.';
  else if (!isAddress(to)) need = 'The owner is not a Solana address.';
  else if (!evm) need = 'Connect the Ethereum wallet that pays.';
  else if (evmBal != null && evmBal < price) need = 'This wallet holds ' + X402.usdc(evmBal) + ' USDC on ' + desk.x402.chainName + ', which is not enough.';
  $('on-buyneed').textContent = need.trim(); $('on-buyto').textContent = to && !isAddress(to) ? 'That is not a Solana address.' : account ? 'Your connected Solana wallet.' : '';
  const bf = $('on-buyfor'); bf.readOnly = !!account; if (document.activeElement !== bf) bf.value = to;
  const b = $('on-buygo'); b.disabled = !!need || buying || busy; b.textContent = done ? 'BOUGHT' : 'BUY ' + (LABEL.test(f.label) ? f.label : 'name') + '_' + name + (open ? '' : ' · ' + X402.usdc(price) + ' USDC');
  $('on-buyevm').textContent = evm ? 'Paying from ' + short(evm.address) : 'Connect Ethereum wallet'; $('on-buyevm').disabled = !evmWallets.length || !!evm;
  const w = $('on-buywal'); if (w.options.length !== evmWallets.length) { w.textContent = ''; evmWallets.forEach((x, i) => w.appendChild(el('option', x.name, { value: String(i) }))); } w.hidden = evmWallets.length < 2 || !!evm;
  if (!evmWallets.length) $('on-buyevm').textContent = 'No Ethereum wallet found';
}
function bought(list) { try { if (list) sessionStorage.setItem('overlordBought', JSON.stringify(list.slice(-20))); return JSON.parse(sessionStorage.getItem('overlordBought') || '[]'); } catch (e) { return list || []; } }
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
function remember(r) { const l = bought().filter((x) => x.settlement !== r.settlement); l.push({ settlement: r.settlement, status: r.status, name: (r.requested || {}).undername + '_' + (r.requested || {}).base }); bought(l); }
async function buy() {
  const f = form(), e = deskEntry(), to = buyer(); if (!e || !evm || buying) return;
  const m = $('on-buymsg'), price = priceOf(e, f.label); buying = true; check(); m.className = 'tool-msg'; m.textContent = 'Asking the desk…';
  try {
    const r = await X402.buy(desk.url + '/names/arns/undername', { base: name, undername: f.label, target: f.target, owner: to }, evm, desk.x402, price,
      (a) => { m.textContent = 'Sign the payment of ' + X402.usdc(a) + ' USDC for ' + f.label + '_' + name + ' in your Ethereum wallet. It is a signature for that exact amount; you send nothing and need no ETH.'; });
    remember(r); showBought(r); loadDesk();
    LEDGER.add({ kind: 'buy', name: f.label + '_' + name, chain: 'eip155:' + ((desk.x402 && desk.x402.chainId) || 8453), tx: String(r.settlement || ''), url: /^0x[0-9a-fA-F]{64}$/.test(r.settlement || '') && desk.x402 && desk.x402.explorer ? desk.x402.explorer + '/tx/' + r.settlement : '', from: evm.address, target: f.target, amount: Number(price) / 1e6, asset: 'USDC', note: 'paid to the name desk: ' + r.status });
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
  $('on-buyevm').addEventListener('click', () => { $('on-evm-wallets').value = $('on-buywal').value || '0'; $('on-evm-connect').click(); });
  new MutationObserver(() => { if (selling() && !evm && $('on-evm-state').textContent) $('on-buyneed').textContent = $('on-evm-state').textContent; }).observe($('on-evm-state'), { childList: true });
  $('on-buyfor').addEventListener('input', () => { $('on-to').value = $('on-buyfor').value.trim(); check(); });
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
    const res = await sendRemove(walletSigner(), label), sig = res && (res.id || res.signature || res.txSignature) || '';
    LEDGER.add({ kind: 'remove', name: label + '_' + name, chain: cfg.chain, tx: String(sig), url: sig ? 'https://solscan.io/tx/' + sig : '', from: account.address, amount: rentSol ? -rentSol : null, asset: rentSol ? 'SOL' : null, note: 'record deposit returned' });
    gone[label] = true; delete added[label]; delete records[label]; rmSay(label + '_' + name + ' is removed. Gateways stop opening it within its time to live.');
    await read().catch(() => { draw(); });
  } catch (e) { rmSay(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true); }
  busy = false; check();
}

/* ---------- the owner changes what the name itself opens (its root record); it takes no slot ---------- */
async function sendRoot(signer, target) {
  const ant = await ANT.init({ rpc, rpcSubscriptions: subs, processId: rec.processId, signer });
  return ant.setBaseNameRecord({ transactionId: target, ttlSeconds: Number((records['@'] || {}).ttlSeconds) || cfg.ttlSeconds });
}
function askRoot() {
  if (busy) return; rmLabel = '@';
  const box = $('on-rm'); box.hidden = false; box.className = 'tool-msg'; box.textContent = 'What ' + name + '.' + cfg.gateway + ' itself opens. Paste the id of the new page, 43 characters, or a link that holds it: ';
  const i = el('input', null, { id: 'on-rootid', maxlength: '160', size: '46', spellcheck: 'false', autocomplete: 'off', class: 'mono', 'aria-label': 'The Arweave id ' + name + ' will open' });
  const go = el('button', 'Check it', { type: 'button', class: 'on-act' }), no = el('button', 'Leave it', { type: 'button', class: 'on-act' });
  go.addEventListener('click', () => checkRoot(idOf(i.value))); no.addEventListener('click', () => rmSay(''));
  i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); checkRoot(idOf(i.value)); } });
  box.appendChild(i); box.appendChild(document.createTextNode(' ')); box.appendChild(go); box.appendChild(document.createTextNode(' ')); box.appendChild(no);
  box.scrollIntoView({ block: 'nearest' }); i.focus();
}
async function checkRoot(target) {
  if (busy) return;
  if (!TX.test(target)) { rmSay('That is not an Arweave id: an id is 43 characters.', true, [['Try again', askRoot]]); return; }
  if (records['@'] && records['@'].transactionId === target) { rmSay(name + ' already opens that.', false, [['Another id', askRoot]]); return; }
  busy = true; check(); rmSay('Running the change of ' + name + ' as a dry run. Nothing is signed.');
  try { await sendRoot(drySigner(account ? account.address : owner), target); rmSay('The dry run returned nothing.', true); }
  catch (e) {
    if (!(e instanceof Dry)) rmSay(e.message || String(e), true);
    else if (e.v.err) rmSay(refusal(e.v), true);
    else if (!account) rmSay('The dry run passed as the owner. Connect the owner\'s or a controller\'s wallet, then press Change again.', false, [['Change', () => checkRoot(target)]]);
    else rmSay('Point ' + name + '.' + cfg.gateway + ' at ' + target + '? What it opened before stays on Arweave.', false, [['Change now', () => changeRoot(target)], ['Leave it', () => rmSay('')]]);
  }
  busy = false; check();
}
async function changeRoot(target) {
  if (busy || rmLabel !== '@' || !account) return; busy = true; check(); rmSay('Confirm in your wallet…');
  try {
    const res = await sendRoot(walletSigner(), target), sig = res && (res.id || res.signature || res.txSignature) || '';
    LEDGER.add({ kind: 'change', name, chain: cfg.chain, tx: String(sig), url: sig ? 'https://solscan.io/tx/' + sig : '', from: account.address, target, note: 'root record' });
    added['@'] = { transactionId: target, ttlSeconds: Number((records['@'] || {}).ttlSeconds) || cfg.ttlSeconds }; records['@'] = added['@'];
    rmSay(name + '.' + cfg.gateway + ' now points at ' + target + '. Gateways follow within its time to live.');
    await read().catch(() => { draw(); });
  } catch (e) { rmSay(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true); }
  busy = false; check();
}

/* ---------- after a mint: ask the gateways until they open the name at its new target ---------- */
function watch(label, target) {
  const hosts = cfg.watch || [cfg.gateway], out = $('on-live'); let tries = 0; clearInterval(watchT); const at = epoch;
  const tick = async () => {
    tries++;
    const seen = await Promise.all(hosts.map(async (g) => {
      try { const r = await fetch('https://' + label + '_' + name + '.' + g + '/', { method: 'HEAD', cache: 'no-store' }); return r.headers.get('x-arns-resolved-id') === target; } catch (e) { return false; }
    }));
    if (at !== epoch) return;
    out.textContent = 'On the gateways: ' + hosts.map((g, i) => g + (seen[i] ? ' opens it' : ' not yet')).join(', ') + '.';
    flow.live = seen.every(Boolean); flow.gates = out.textContent.replace('On the gateways: ', ''); flowDraw();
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
const linkTyped = {}, seoTyped = {};   // a share field the visitor has changed is theirs; the others follow the page   // a link row the visitor has changed is theirs and is no longer filled in
/* The default page is made to fit Turbo's free size with room to spare, whatever picture is given: each picture is
   saved under its own budget (the quality, or for the favicon the size, comes down until it fits), so a new name's
   whole page is about 60 KB and never more than 80 KB, and no file of it comes near the free size of one item. */
const BUDGET = { avatar: 16 * 1024, share: 40 * 1024, favicon: 16 * 1024 };
const dataSize = (url) => Math.floor((url.length - url.indexOf(',') - 1) * 3 / 4);
function jpegUnder(c, max, q0) { let url = ''; for (const q of [q0, 0.78, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2]) { url = c.toDataURL('image/jpeg', q); if (dataSize(url) <= max) break; } return url; }
function pattern(g, label, hex, x0, y0, side) {   // five by five, mirrored left to right; the same name always gives the same picture
  let h = 2166136261; for (const ch of label || name) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const k = side / 256, cell = 36 * k, off = 38 * k;
  g.fillStyle = '#0d1014'; g.fillRect(x0, y0, side, side); g.fillStyle = hex;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0;
    if (h & 1 || (x === 2 && y === 2)) { g.fillRect(x0 + off + x * cell, y0 + off + y * cell, cell + .5, cell + .5); g.fillRect(x0 + off + (4 - x) * cell, y0 + off + y * cell, cell + .5, cell + .5); }
  }
}
function drawnPic(label, hex) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256;
  pattern(g, label, hex, 0, 0, 256);
  return jpegUnder(c, BUDGET.avatar, 0.82);
}
/* The share card: the picture a link to the page shows when it is posted or sent. 1200 by 630, a JPEG made here from
   the name's picture, the title, the first words and the address. */
let card = null, cardKey = '', ownCanvas = null;
function shareCard() {
  const label = $('on-label').value.trim().toLowerCase(), o = madePage(), hex = LAND.accentHex(o.accent), text = o.seo.desc.trim() || o.text.trim().split(/\n\s*\n/)[0] || '';
  o.title = o.seo.title.trim() || o.title;
  const key = [label, o.title, text, o.accent, $('on-mk-pic').checked, ownPic.length].join('|');
  if (card && cardKey === key) return card;
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1200; c.height = 630;
  g.fillStyle = '#0a0c0f'; g.fillRect(0, 0, 1200, 630);
  const glow = g.createRadialGradient(240, 315, 40, 240, 315, 760); glow.addColorStop(0, hex + '55'); glow.addColorStop(1, hex + '00'); g.fillStyle = glow; g.fillRect(0, 0, 1200, 630);
  g.fillStyle = hex; g.fillRect(0, 0, 1200, 10); g.fillRect(0, 620, 1200, 10);
  const withPic = $('on-mk-pic').checked, left = withPic ? 470 : 90, wide = 1200 - left - 80;
  if (withPic) { if (ownPic && ownCanvas) g.drawImage(ownCanvas, 90, 165, 300, 300); else pattern(g, label, hex, 90, 165, 300); g.strokeStyle = hex; g.lineWidth = 4; g.strokeRect(90, 165, 300, 300); }
  const wrap = (t, font, max) => { g.font = font; const out = []; let line = ''; t.replace(/\s+/g, ' ').split(' ').forEach((w) => { const next = line ? line + ' ' + w : w; if (g.measureText(next).width > wide && line) { out.push(line); line = w; } else line = next; }); if (line) out.push(line); if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].replace(/.{0,2}$/, '…'); } return out; };
  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size = o.title.length > 28 ? 60 : 78;
  const head = wrap(o.title, '800 ' + size + 'px ' + sans, 2), body = wrap(text, '400 30px ' + sans, head.length > 1 ? 2 : 3);
  let y = 315 - (head.length * size * 1.1 + body.length * 42 + 70) / 2 + size;
  g.textBaseline = 'alphabetic'; g.fillStyle = '#eceef1'; g.font = '800 ' + size + 'px ' + sans; head.forEach((l) => { g.fillText(l, left, y, wide); y += size * 1.1; });
  g.fillStyle = '#9aa1ab'; g.font = '400 30px ' + sans; y += 4; body.forEach((l) => { g.fillText(l, left, y, wide); y += 42; });
  g.fillStyle = hex; g.font = '600 32px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'; g.fillText(o.address || name + '.' + cfg.gateway, left, y + 30, wide);
  g.fillStyle = '#6b727c'; g.font = '400 24px ' + sans; g.fillText('A permanent name on ar.io · the page is kept on Arweave', 90, 580, 1020);
  const url = jpegUnder(c, BUDGET.share, 0.86), bin = atob(url.split(',')[1]), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  cardKey = key; card = { url, blob: new Blob([bytes], { type: 'image/jpeg' }) }; return card;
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
  ownCanvas = c; ownPic = jpegUnder(c, BUDGET.avatar, 0.82);
}
function madePage() {
  const label = $('on-label').value.trim().toLowerCase(), links = [];
  [1, 2, 3].forEach((n) => { const href = $('on-mk-l' + n).value.trim(); if (href) links.push({ href, label: $('on-mk-t' + n).value }); });
  return { title: $('on-mk-title').value.trim() || label || name, text: $('on-mk-text').value, links, accent: $('on-mk-accent').value,
    address: label && LABEL.test(label) ? label + '_' + name + '.' + cfg.gateway : '', follow: cfg.follow || '', steps: false,
    seo: { title: seoTyped.st ? $('on-mk-st').value : '', desc: seoTyped.sd ? $('on-mk-sd').value : '', alt: seoTyped.sa ? $('on-mk-sa').value : '', site: seoTyped.ss ? $('on-mk-ss').value : '' } };
}
let ownFav = '';   // the visitor's own favicon: a PNG, 128 by 128 or smaller, as a data address; empty when the picture is the favicon
const dataBlob = (url) => { const bin = atob(url.split(',')[1]), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new Blob([bytes], { type: url.slice(5, url.indexOf(';')) }); };
async function ownFavicon(file) {   // any image the browser reads, cropped square; PNG, so a clear background stays clear
  const bmp = await createImageBitmap(file), side = Math.min(bmp.width, bmp.height), c = document.createElement('canvas'), g = c.getContext('2d');
  for (const px of [128, 96, 64, 48, 32]) {   // the largest that fits the favicon's budget
    c.width = c.height = px; g.clearRect(0, 0, px, px); g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, px, px);
    ownFav = c.toDataURL('image/png'); if (dataSize(ownFav) <= BUDGET.favicon) break;
  }
}
function madeFiles() { return LAND.landingFiles(madePage(), $('on-mk-pic').checked ? picture().blob : null, madePage().address ? shareCard().blob : null, ownFav ? dataBlob(ownFav) : null); }
function drawMake() {
  if ($('on-make').hidden) return;
  if (!titleTyped) $('on-mk-title').value = $('on-label').value.trim().toLowerCase();   // the chosen name, until a title is typed
  // the three links, filled in from the name: its iNFT minter, its THOT minter, and the address the name opens at
  { const withPic0 = $('on-mk-pic').checked, o0 = madePage(), url = o0.address ? 'https://' + o0.address + '/' : '';
    const next = LAND.followLinks(o0.follow, o0.address, o0.title, o0.text, o0.follow ? LAND.agentRecord(Object.assign({}, o0, { avatar: withPic0 })) : '', withPic0);
    const fill = [next[0] ? [next[0].href, next[0].head] : ['', ''], next[1] ? [next[1].href, next[1].head] : ['', ''], url ? [url, o0.address] : ['', '']];
    fill.forEach((f, n) => { if (!linkTyped[n + 1]) { $('on-mk-l' + (n + 1)).value = f[0]; $('on-mk-t' + (n + 1)).value = f[1]; } }); }
  { const o1 = madePage(), first = (o1.text.trim().split(/\n\s*\n/)[0] || o1.title).replace(/\s+/g, ' ').slice(0, 200);   // the share fields, filled in from the page until they are typed in
    const d = { st: o1.title, sd: first, sa: o1.title + (o1.address ? ', at ' + o1.address : ''), ss: o1.address };
    Object.keys(d).forEach((k) => { if (!seoTyped[k]) $('on-mk-' + k).value = d[k]; });
    $('on-mk-avname').textContent = o1.address ? LAND.avatarName(o1.address) : 'the name, then .jpg'; }
  const o = madePage(), withPic = $('on-mk-pic').checked, p = withPic ? picture() : null, files = madeFiles(), bad = o.links.filter((l) => !LAND.cleanLink(l.href));
  $('on-mk-follownote').textContent = o.address ? '' : 'Type the name above: the three links are filled in from it.';
  $('on-mk-addr').textContent = o.address ? 'https://' + o.address + '/' : 'the name you type above';
  frame('on-mk-view', '', LAND.landing(Object.assign({}, o, { avatar: p ? p.url : '', share: !!o.address, favicon: ownFav })));   // sandboxed: the preview runs nothing and opens nothing
  $('on-mk-thumb').hidden = !p; if (p) $('on-mk-thumb').src = p.url;
  $('on-mk-cardbox').hidden = !o.address; if (o.address) $('on-mk-card').src = shareCard().url;
  $('on-mk-picback').hidden = !ownPic;
  $('on-mk-favthumb').hidden = !(ownFav || p); if (ownFav || p) $('on-mk-favthumb').src = ownFav || p.url; $('on-mk-favback').hidden = !ownFav;
  $('on-mk-favsay').textContent = ownFav ? 'Your own favicon, shipped as favicon.png.' : p ? 'The favicon is the picture.' : 'No favicon: tick the picture, or choose your own.';
  const names = files.map((f) => f.name), total = files.reduce((n, f) => n + f.size, 0);
  $('on-mk-note').textContent = bad.length ? 'Not a link, and left out: ' + bad.map((l) => l.href).join(', ') + '. A link starts with https:// or is an address like example.com.'
    : (names.length > 1 ? names.length + ' files (' + names.join(', ') + '), ' : 'One file, ') + kb(total) + ', nothing outside ' + (names.length > 1 ? 'themselves' : 'itself') + '. '
      + (files.some((f) => f.size + 400 > limit) ? 'Not free: ' + files.filter((f) => f.size + 400 > limit).map((f) => f.name).join(', ') + ' is over the free size of ' + kb(limit) + '. Shorten the words.' : 'Free to publish: every file is far under the free size of ' + kb(limit) + '.');
  $('on-mk-note').className = 'tool-msg' + (bad.length ? ' bad' : '');
  $('on-mk-title').placeholder = $('on-label').value.trim() || name;
}
function wireMake() {
  LAND.accents.forEach((a) => $('on-mk-accent').appendChild(el('option', a, { value: a })));
  brandAccent(name); $('on-mk-accent').addEventListener('input', () => { accentTyped = true; });
  $('on-mk-title').addEventListener('input', () => { titleTyped = $('on-mk-title').value.trim() !== ''; });   // before the redraw, so the first letter typed is kept
  ['on-mk-title', 'on-mk-text', 'on-mk-accent', 'on-mk-pic', 'on-mk-l1', 'on-mk-t1', 'on-mk-l2', 'on-mk-t2', 'on-mk-l3', 'on-mk-t3'].forEach((id) => $(id).addEventListener('input', drawMake));
  [1, 2, 3].forEach((n) => ['on-mk-l' + n, 'on-mk-t' + n].forEach((id) => $(id).addEventListener('input', () => { linkTyped[n] = true; })));
  ['st', 'sd', 'sa', 'ss'].forEach((k) => $('on-mk-' + k).addEventListener('input', () => { seoTyped[k] = $('on-mk-' + k).value.trim() !== ''; drawMake(); restd(); }));
  $('on-label').addEventListener('input', drawMake);
  $('on-tab-make').addEventListener('click', () => pane('make'));
  $('on-mk-picown').addEventListener('click', () => $('on-mk-picfile').click());
  $('on-mk-picfile').addEventListener('change', async () => {
    const f = $('on-mk-picfile').files[0]; $('on-mk-picfile').value = ''; if (!f) return;
    try { await ownPicture(f); $('on-mk-pic').checked = true; $('on-mk-picmsg').textContent = ''; } catch (e) { $('on-mk-picmsg').textContent = 'That file is not an image this browser can read.'; }
    drawMake();
  });
  $('on-mk-picback').addEventListener('click', () => { ownPic = ''; drawMake(); });
  $('on-mk-favown').addEventListener('click', () => $('on-mk-favfile').click());
  $('on-mk-favfile').addEventListener('change', async () => {
    const f = $('on-mk-favfile').files[0]; $('on-mk-favfile').value = ''; if (!f) return;
    try { await ownFavicon(f); } catch (e) { $('on-mk-favsay').textContent = 'That file is not an image this browser can read.'; return; }
    drawMake(); restd();
  });
  $('on-mk-favback').addEventListener('click', () => { ownFav = ''; drawMake(); restd(); });
  $('on-mk-use').addEventListener('click', async () => { await useMade(); pane(false); $('on-pubmsg').className = 'tool-msg'; $('on-pubmsg').textContent = 'The page is ready. Publish puts it on Arweave, then MINT gives it the name.'; lead('on-publish'); });
  $('on-mk-save').addEventListener('click', () => {   // one file, the picture inside it
    const f = LAND.landingFile(Object.assign({}, madePage(), { avatar: $('on-mk-pic').checked ? picture().url : '', favicon: ownFav }));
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
      const ref = m[1].trim(); if (!ref || seen[ref] || /[${}()\s<>+]/.test(ref) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue; seen[ref] = true;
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
/* ---------- qsig: an optional post-quantum signature beside a publish ----------
   The network's own signatures (Ed25519 here) fall to a large quantum computer. qsig is a second signature, by a
   key of the publisher's own (Ed25519 and the hash-based QS-HASH-1, both), over the list of what was published:
   every path and its Arweave id. It is one more file of the page, qsig.json, checked by this page and by anyone's
   own tools; the network ignores it. It is OPTIONAL and OFF unless ticked.
   The key is kept in a FILE by its holder, never by this page. It is stateful: each signature uses a place in the
   key that must never be used twice, so the file is saved again at every signature, and an older copy of the file
   is moved past what the live page shows was already used. See github.com/cypherpunk4096/quantumsig. */
let QS = null, qkey = null;
const QCTX = 'overlord-publish';
const b64u = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function qsigLib() { if (!QS) QS = gated ? await blob('qsig.js') : await import('../qsig.js?v=6d7ac7828f'); return QS; }
function qSay(text, bad) { const m = $('on-qsig-say'); m.textContent = text || ''; m.className = 'tool-msg' + (bad ? ' bad' : ''); }
async function qSave() {   // the key file as it is now, counter and all, handed to the holder
  const text = await QS.exportSecret(qkey), a = $('on-qsig-save');
  if (a.href && /^blob:/.test(a.href)) URL.revokeObjectURL(a.href);
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'overlord-qsig-' + QS.fingerprint(qkey.publicKey).slice(0, 8) + '-next' + (256 - QS.left(qkey)) + '.json'; a.hidden = false;
  a.textContent = 'Save the key file (' + QS.left(qkey) + ' signatures left)'; a.click();
}
function qDraw() {
  const on = $('on-qsig').checked; $('on-qsig-pane').hidden = !on;
  if (on && qkey) qSay('Key ' + QS.fingerprint(qkey.publicKey) + ': ' + QS.left(qkey) + ' signatures left. This publish will carry qsig.json.');
  else if (on) qSay('Make a key, or load the key file you saved. Without a key the publish is not signed.');
}
async function qNew() {
  try { qSay('Making a key… about two seconds.'); await new Promise((r) => setTimeout(r, 30)); await qsigLib(); qkey = (await QS.keygen(['Ed25519', 'QS-HASH-1'])).secret; await qSave(); qDraw(); compose(false);
    qSay('Key ' + QS.fingerprint(qkey.publicKey) + ' made: 256 signatures. Its file was handed to you to save: without the file the key is gone, and whoever holds the file can sign as you.'); }
  catch (e) { qSay('The key could not be made: ' + (e.message || e), true); }
}
async function qLoad(f) {
  try { qSay('Reading the key file… about two seconds.'); await qsigLib(); qkey = await QS.importSecret(await f.text()); qDraw(); compose(false); }
  catch (e) { qkey = null; qSay('That is not a qsig key file: ' + (e.message || e), true); }
}
/** What a publish carries as qsig.json, if any: { statement, publicKey, signature, ... } or null. */
async function qFetch(id) {
  try { const r = await fetch(gw() + id + '/' + PUB.QSIG_FILE, { cache: 'no-store' }); if (!r.ok) return null; const j = await r.json(); return j && j.qsig === 1 && typeof j.statement === 'string' ? j : null; } catch (e) { return null; }
}
/** Sign what was published. Before signing, a key is moved past the place the live page of this name shows it used. */
async function qSign(got) {
  const label = $('on-label').value.trim().toLowerCase(), live = LABEL.test(label) && records[label] ? await qFetch(records[label].transactionId) : null;
  if (live && live.fingerprint === QS.fingerprint(qkey.publicKey)) {   // counters are read only from a signature that checks under THIS key
    try { QS.advance(qkey, await QS.counters(qkey.publicKey, new TextEncoder().encode(live.statement), unb64u(live.signature), live.context || QCTX)); } catch (e) {}
  }
  if (QS.left(qkey) < 1) throw new Error('This qsig key has signed all it can. Make a new key.');
  const statement = JSON.stringify({ qsig: 1, app: appName(), name: LABEL.test(label) ? label + '_' + name : '', index: got.index, files: got.files.slice().sort((a, b) => a.path.localeCompare(b.path)), at: new Date().toISOString() });
  const signature = await QS.sign(qkey, new TextEncoder().encode(statement), QCTX);
  await qSave();   // the key's new state is handed over before the signature leaves this page
  return new TextEncoder().encode(JSON.stringify({ qsig: 1, context: QCTX, fingerprint: QS.fingerprint(qkey.publicKey), schemes: QS.describe(qkey.publicKey).map((p) => p.name), statement, publicKey: b64u(qkey.publicKey), signature: b64u(signature) }));
}
/** Check a publish's qsig against what it really holds. Returns { state: 'none' | 'good' | 'bad', text }. */
async function qCheck(id) {
  const j = await qFetch(id); if (!j) return { state: 'none', text: 'No qsig: this publish carries no qsig.json.' };
  try {
    await qsigLib();
    const man = await (await fetch(gw() + 'raw/' + id, { cache: 'no-store' })).json(), st = JSON.parse(j.statement);
    const held = Object.keys(man.paths || {}).filter((p) => p !== PUB.QSIG_FILE).sort().map((p) => p + ' ' + man.paths[p].id).join('\n');
    const said = (st.files || []).map((f) => f.path + ' ' + f.id).sort().join('\n');
    if (held !== said || ((man.index || {}).path || '') !== (st.index || '')) return { state: 'bad', text: 'qsig does not match: it signs a different set of files than this publish holds.' };
    const pub = unb64u(j.publicKey), ok = await QS.verify(pub, new TextEncoder().encode(j.statement), unb64u(j.signature), j.context || QCTX, { need: ['QS-HASH-1'] });
    if (!ok) return { state: 'bad', text: 'qsig is not good: the signature does not hold for this key.' };
    return { state: 'good', fingerprint: QS.fingerprint(pub), text: 'qsig holds: every file here was signed by key ' + QS.fingerprint(pub) + (st.name ? ' for ' + st.name : '') + ', ' + String(st.at || '').slice(0, 16).replace('T', ' ') + ' UTC. It says who held that key, not who owns the name.' };
  } catch (e) { return { state: 'bad', text: 'qsig could not be checked: ' + (e.message || e) }; }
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
    li.appendChild(left); const right = el('span'); if (x.name && !x.test) { right.appendChild(el('a', 'Link for ' + x.name + '_' + name, { href: fillLink(x.name, x.id) })); right.appendChild(document.createTextNode(' ')); }
    if (!x.test || testMode) right.appendChild(use); li.appendChild(right); ul.appendChild(li);
  });
}
/* The default files and the visitor's own, as one page. The default files are the made page: index.html, the picture (named for the name), share.jpg and
   agent.json, from the name and the "Make a simple page" form. They fill what the visitor's files leave out, so there is
   always a page to publish; a file the visitor brings takes the place of the default one of the same name. */
function rooted(files) {   // paths as the plan will read them: a chosen folder's own name taken off the front
  let list = files.map((f) => Object.assign({}, f, { path: PUB.cleanPath(f.path) }));
  const top = list.length && list[0].path.split('/')[0];
  if (list.length && list.every((f) => f.path.indexOf('/') > 0 && f.path.split('/')[0] === top)) list = list.map((f) => Object.assign({}, f, { path: f.path.slice(top.length + 1) }));
  return list;
}
function withStd(own) {
  if (!$('on-std').checked) return own;
  let list; try { list = rooted(own); } catch (e) { return own; }   // a path that cannot be used: the plan says which
  const std = madeFiles().map((f) => ({ path: f.name, size: f.size, file: f, std: true })), isStd = {}, have = {};
  std.forEach((f) => { isStd[f.path] = true; }); list.forEach((f) => { have[f.path] = true; });
  return stdWins ? list.filter((f) => !isStd[f.path]).concat(std) : list.concat(std.filter((f) => !have[f.path]));
}
async function take(files) {   // the visitor chose files (or none): theirs come first
  if (publishing) return;
  if (liveOf && files.length) { let add; try { add = rooted(files); } catch (e) { add = files; } const has = {}; add.forEach((f) => { has[f.path] = true; }); mine = mine.filter((f) => !has[f.path]).concat(add).slice(0, 2000); }   // a live page is loaded: new files join it, and take the place of a file of the same name
  else { mine = files.slice(0, 2000); if (!files.length && liveOf) { liveOf = ''; liveId = ''; edOrig = {}; $('on-std').checked = true; $('on-ed-frame').hidden = true; } }
  stdWins = false; await compose(true);
}
async function useMade() {   // the made page is the page: it replaces a file of the same name, and the visitor's other files stay
  if (publishing) return;
  stdWins = true; $('on-std').checked = true; await compose(true);
}
async function compose(fresh) {   // fresh: the files changed by the visitor's hand, so what was published before is no longer the page
  if (publishing) return;
  picked = withStd(mine); quote = null;
  if (fresh) { publishedId = ''; $('on-target').value = ''; probe(); }
  try { pl = picked.length ? PUB.plan(picked, limit, appName(), $('on-payall').checked, $('on-qsig').checked && !!qkey) : null; } catch (e) { pl = { items: [], paid: [], problem: e.message, bytes: 0 }; }
  drawPlan(); drawWarn([]);
  if (pl && !pl.problem) { const mine2 = pl; lint(mine2).then((w) => { if (pl === mine2) drawWarn(w); }).catch(() => {}); }
  if (pl && pl.paid.length) price();
  drawEd();
}
function restd() {   // the name or the made page changed: the default files are made again, unless a page is already published
  clearTimeout(stdT); stdT = setTimeout(() => { if (!publishing && !publishedId && $('on-std').checked) compose(false); }, 250);
}
// what the large files cost, each way of paying, and what the wallets hold
async function price() {
  const mine = pl; if (!mine || !mine.paid.length) return;
  const [credits, have, offers] = await Promise.all([PUB.priceCredits(turbo, mine.paidBytes), account ? PUB.creditsOf(turbo, account.address) : null,
    Promise.all(mine.paid.concat(mine.extra || []).map((i) => X402.quote(turbo, i.itemBytes, (account && account.address) || owner).then((o) => X402.check(o, turbo.x402)))).catch(() => null)]);
  if (pl !== mine) return;
  const total = offers ? offers.reduce((n, a) => n + a, 0n) : null;
  quote = { price: credits, have, usdc: total, cap: total == null ? null : total + total / 10n + 1n };
  if (evm) { try { evmBal = await evm.balance(); } catch (e) { evmBal = null; } }
  if (pl === mine) drawPlan();
}
function drawPlan() {
  const list = $('on-filelist'), say2 = $('on-plan'), btn = $('on-publish'); list.textContent = '';
  $('on-pay').hidden = !(pl && pl.paid && pl.paid.length) || !!publishedId; $('on-evm').hidden = payBy() !== 'x402';
  $('on-payall-row').hidden = !(pl && !pl.problem) || !!publishedId || (!$('on-payall').checked && !payOffer);
  $('on-pay-lead').textContent = pl && pl.payAll ? 'Pay for the files with' : 'Pay for the large files with';
  $('on-qsig-row').hidden = !(pl && !pl.problem) || !!publishedId;
  $('on-clear').hidden = !mine.length; $('on-perm').hidden = !(pl && !pl.problem) || !!publishedId;
  if (!pl) { list.hidden = true; say2.textContent = ''; btn.disabled = true; $('on-pubmsg').textContent = ''; check(); return; }
  pl.items.forEach((i) => { const li = el('li'); li.appendChild(el('span', i.path + (i.path === pl.index ? '  (opens first)' : '') + (i.std ? '  · default' : mine.length && $('on-std').checked ? '  · yours' : ''))); li.appendChild(el('span', i.keep ? 'live, not sent again' : kb(i.size) + (i.free ? '' : ' · paid'))); list.appendChild(li); });
  const signs = pl.paid.length + (pl.extra || []).length;
  list.hidden = !pl.items.length;
  let text = '', bad = false, can = !pl.problem;
  if (pl.problem) { text = pl.problem; bad = true; }
  else {
    const nStd = pl.items.filter((i) => i.std).length;
    const nKeep = pl.items.filter((i) => i.keep).length;
    text = pl.items.length + (pl.items.length === 1 ? ' file' : ' files') + (nKeep ? ': ' + (pl.items.length - nKeep) + ' to send (' + kb(pl.bytes) + '), ' + nKeep + ' kept from the live page. ' : ', ' + kb(pl.bytes) + '. ');
    if (nStd) text += !mine.length ? 'These are the default files, made from the name. Add your own and they take their place where the names match. ' : nStd + (nStd === 1 ? ' is a default file' : ' are default files') + ', filling what yours leave out. ';
    if (!pl.paid.length) text += 'Free: every file is under ' + kb(limit) + '. No wallet is asked.';
    else {
      text += pl.payAll ? 'Every file sent is paid for, as you chose: ' + pl.paid.length + (pl.paid.length === 1 ? ' file' : ' files') + ' and the list of them, ' + kb(pl.paidBytes) + ' in all. '
        : pl.paid.length + (pl.paid.length === 1 ? ' file is' : ' files are') + ' over the free size of ' + kb(limit) + ' and paid for. ';
      if (payBy() === 'x402') {
        text += quote && quote.usdc != null ? 'In USDC on ' + turbo.x402.chainName + ': ' + X402.usdc(quote.usdc) + ' USDC. ' : 'Reading the price in USDC… ';
        if (!evm) { text += 'Connect the Ethereum wallet that pays.'; can = false; }
        else if (quote && quote.usdc != null && evmBal != null && evmBal < quote.usdc) { text += 'This wallet holds ' + X402.usdc(evmBal) + ' USDC on ' + turbo.x402.chainName + ', which is not enough.'; can = false; bad = true; }
        else if (!quote || quote.usdc == null) can = false;
        else text += (evmBal != null ? 'The wallet holds ' + X402.usdc(evmBal) + '. ' : '') + 'It asks you to sign ' + signs + (signs === 1 ? ' payment' : ' payments, one for each paid item') + ', and shows the amount. Nothing above ' + X402.usdc(quote.cap) + ' USDC in all is signed. No ETH is needed.';
      } else {
        text += quote && quote.price != null ? 'In Turbo credits: about ' + quote.price.toFixed(6) + '. ' : '';
        if (!account) { text += 'Connect the Solana wallet that holds the credits.'; can = false; }
        else if (quote && quote.have != null && quote.price != null && quote.have < quote.price) { text += 'This wallet holds ' + quote.have.toFixed(6) + ', which is not enough. Credits are bought on console.ar.io.'; can = false; bad = true; }
        else text += (quote && quote.have != null ? 'This wallet holds ' + quote.have.toFixed(6) + '. ' : '') + (signs === 1 ? 'The wallet asks you to approve one message.' : quote && quote.price != null ? 'The wallet asks you to approve one message: it lets this page spend up to ' + (Number(shareCap(signs)) / 1e12).toFixed(6) + ' of its credits for ' + PUB.SHARE_SECONDS / 60 + ' minutes, and this page then pays for all ' + signs + ' items. What is not used stays in the wallet.' : 'The wallet asks you to approve ' + signs + ' messages, one for each paid item.');
      }
    }
    if (testMode) text += ' Test service: the page is deleted after a few days and a name cannot be pointed at it.';
  }
  say2.textContent = text; say2.className = 'tool-msg' + (bad ? ' bad' : ''); btn.disabled = !can || publishing || !!publishedId; check();
}
/** The most one approval lets the page spend, in winc: the price read, a tenth more for a price that moves, and Turbo's small fee for each item. */
function shareCap(items) { return BigInt(Math.ceil(quote.price * 1.1 * 1e12)) + BigInt(items) * 20000000n; }
async function publishNow() {
  if (!pl || pl.problem || publishing || publishedId) return;
  const msg = $('on-pubmsg'); publishing = true; drawPlan(); msg.className = 'tool-msg';
  try {
    const nPaid = pl.paid.length + (pl.extra || []).length;
    const shareOn = pl.paid.length && payBy() !== 'x402' && nPaid > 1 && quote && quote.price != null;
    const byX = pl.paid.length && payBy() === 'x402', budget = { left: byX ? quote.cap : 0n }; let paidUsdc = 0n; const settled = [];
    const out = await PUB.publish(pl, { cfg: turbo, appName: appName(), paidSigner: pl.paid.length && !byX ? PUB.walletSigner(wallet, account) : null,
      qsig: pl.qsig && qkey ? qSign : null,
      share: pl.paid.length && !byX && nPaid > 1 && quote && quote.price != null ? { capWinc: shareCap(nPaid), payer: account.address } : null,
      x402: byX ? async (raw, it) => { const r = await X402.post(turbo, raw, evm, budget, (a) => { msg.textContent = 'Sign the payment of ' + X402.usdc(a) + ' USDC for ' + it.path + ' in your Ethereum wallet.'; }); paidUsdc += r.paidMicro; if (r.settlement) settled.push(r.settlement); return r; } : null,
      progress: (d, t, path) => { msg.textContent = d < t ? 'Sending ' + (d + 1) + ' of ' + t + ': ' + path + (pl.paid.length && (d === 0 || !shareOn) ? '. Approve in your wallet when it asks.' : '') : 'Sent.'; } });
    publishedId = out.id; $('on-target').value = out.id; probed = '';
    msg.textContent = 'Published' + (paidUsdc ? ' for ' + X402.usdc(paidUsdc) + ' USDC' : out.paidCredits ? ' for ' + out.paidCredits.toFixed(6) + ' credits' : ', free') + '. ';
    if (settled.length) { msg.appendChild(el('a', 'Payment', { href: turbo.x402.explorer + '/tx/' + settled[settled.length - 1], rel: 'noopener', target: '_blank' })); msg.appendChild(document.createTextNode(' · ')); } msg.appendChild(el('a', 'Open it', { href: 'https://' + turbo.gateway + '/' + out.id + '/', rel: 'noopener', target: '_blank' }));
    msg.appendChild(document.createTextNode(' Its id is ')); msg.appendChild(el('span', out.id, { class: 'mono' })); msg.appendChild(document.createTextNode('.'));
    if (out.files.some((f) => f.path === PUB.QSIG_FILE)) { msg.appendChild(document.createTextNode(' Signed with qsig, key ' + QS.fingerprint(qkey.publicKey) + ': save the new key file now, and do not use the older one again.')); qDraw(); }
    { const lb = $('on-label').value.trim().toLowerCase(); if (!testMode && LABEL.test(lb)) { msg.appendChild(document.createTextNode(' ')); msg.appendChild(el('a', 'Link with the name and this address filled in', { href: fillLink(lb, out.id), title: 'Open it where your wallet is, to sign' })); msg.appendChild(document.createTextNode('.')); } }
    history({ id: out.id, at: new Date().toISOString(), files: out.files.length, index: out.index, gateway: turbo.gateway, test: testMode, name: LABEL.test($('on-label').value.trim().toLowerCase()) ? $('on-label').value.trim().toLowerCase() : '' });
    LEDGER.add({ kind: 'publish', name: $('on-label').value.trim() ? $('on-label').value.trim() + '_' + name : '', chain: 'arweave', tx: out.id, url: 'https://' + turbo.gateway + '/' + out.id + '/', from: paidUsdc ? evm.address : account ? account.address : '', amount: paidUsdc ? Number(paidUsdc) / 1e6 : out.paidCredits || null, asset: paidUsdc ? 'USDC' : out.paidCredits ? 'CREDIT' : null, note: out.files.length + ' file' + (out.files.length === 1 ? '' : 's') + (paidUsdc || out.paidCredits ? '' : ', free') + (testMode ? ', test service' : '') });
    publishing = false; drawPlan(); probe();
    if (!busy) { check(); if (!$('on-go').disabled) { say('Published. ' + (selling() ? 'BUY' : 'MINT') + ' gives the page its name.'); lead(selling() ? 'on-buygo' : 'on-go'); } }   // hand over to the mint
    fetch('https://' + turbo.gateway + '/' + out.id + '/', { cache: 'no-store' }).then((r) => { if (publishedId === out.id) msg.appendChild(document.createTextNode(r.ok ? ' Checked: it opens.' : ' The gateway is not showing it yet; give it a minute.')); }).catch(() => {});
  } catch (e) {
    publishing = false; drawPlan(); msg.className = 'tool-msg bad';
    if (e.unpaid && !pl.payAll) {   // the free allowance of this connection is used up: offer to pay, and wait for the client to say yes
      payOffer = true; drawPlan(); msg.textContent = 'Turbo did not take this as free: the free allowance of this connection is used up. Nothing points at what was sent. To publish anyway, tick "Pay for this publish" below, choose how to pay, and press Publish again.'; $('on-payall-row').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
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
  $('on-qsig').addEventListener('change', () => { if (publishing || publishedId) return; qDraw(); compose(false); });
  $('on-qsig-new').addEventListener('click', qNew);
  $('on-qsig-load').addEventListener('click', () => $('on-qsig-file').click());
  $('on-qsig-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) qLoad(f); });
  $('on-payall').addEventListener('change', () => { if (publishing || publishedId) return; $('on-pubmsg').textContent = ''; compose(false); });
  X402.evmWallets((w) => { evmWallets.push(w); const sel = $('on-evm-wallets'); sel.appendChild(el('option', w.name, { value: String(evmWallets.length - 1) })); sel.hidden = evmWallets.length < 2; $('on-evm-connect').disabled = false; $('on-evm-state').textContent = ''; });
  setTimeout(() => { if (!evmWallets.length) $('on-evm-state').textContent = 'No Ethereum wallet was found in this browser.'; }, 1500);
  $('on-evm-connect').addEventListener('click', async () => { const at = session;
    const w = evmWallets[Number($('on-evm-wallets').value) || 0], st = $('on-evm-state'); if (!w) return;
    try { st.textContent = 'Connect in your wallet…'; { const got = await X402.connect(w.provider, turbo.x402); if (at !== session) return revoke(w.provider); evm = got; } evm.provider = w.provider; evmAt = turbo.x402.chainId; evmHeard(w.provider); evmBal = await evm.balance().catch(() => null);
      st.textContent = w.name + ' ' + short(evm.address) + (evmBal != null ? ', ' + X402.usdc(evmBal) + ' USDC on ' + turbo.x402.chainName : ''); $('on-evm-connect').textContent = 'Connected'; drawWho(); drawPlan(); check(); }
    catch (e) { evm = null; st.textContent = /reject|denied/i.test(e.message || '') ? 'You closed the wallet.' : (e.message || 'The wallet did not connect.'); drawPlan(); }
  });
  history();
  $('on-std').addEventListener('change', () => compose(true));
  ['on-label', 'on-mk-title', 'on-mk-text', 'on-mk-accent', 'on-mk-pic', 'on-mk-l1', 'on-mk-t1', 'on-mk-l2', 'on-mk-t2', 'on-mk-l3', 'on-mk-t3'].forEach((id) => $(id).addEventListener('input', restd));
  $('on-mk-picback').addEventListener('click', restd); $('on-mk-picfile').addEventListener('change', () => setTimeout(restd, 300));
  compose(false);   // the default files are in the list from the start
  PUB.turboInfo(turbo).then((i) => { limit = i.limit; if (pl) compose(false); });
}


/* ---------- edit what is live: a name's page is read back from Arweave, changed here, and published as a new version ----------
 * A page on Arweave is never altered. An edit is a new list of files (a manifest): the files that were changed are sent,
 * the files left alone are listed again under the ids they already have, and the name is pointed at the new list. */
const TEXT = /\.(html?|css|m?js|json|txt|md|svg|xml|webmanifest)$/i;
const gw = () => 'https://' + cfg.turbo.gateway + '/';   // names are on mainnet, so the live page is read from the mainnet gateway, in test mode too
const here_ = () => location.origin + location.pathname;
function editLink(label) { return here_() + '?edit=' + label + '&name=' + name; }
/** A link that opens this page with a name and the Arweave address of its page already filled in: publish in one
 *  place, sign in another. label '@' is the name itself (overlord.ar.io). Nothing is sent by opening it. */
function fillLink(label, id) { return location.origin + location.pathname + (label === '@' ? '?root=' + id : '?edit=' + label + '&target=' + id) + '&name=' + name; }
function fillIn(k, id) {   // the link was opened: the name and the address go into the form, and nothing else happens
  $('on-label').value = k; known[k] = true; $('on-update').checked = !!records[k]; $('on-pubmsg').textContent = ''; pane(true);
  $('on-target').value = id; probed = ''; check(); probe(); lookup();
  $('on-page').scrollIntoView({ block: 'center', behavior: 'smooth' });
  say('Filled in from the link: ' + k + '_' + name + ' and the address of its page. Check both, then press ' + (records[k] ? 'CHANGE' : 'MINT') + '. Nothing has been sent.');
}
/* ---------- history: every page a name has pointed at, for review and for pointing back ----------
   The server that reads the records keeps the list (cfg.historyLive): an entry is added each time a name is seen
   pointing somewhere new. It is what was SEEN, read about every five minutes: a page that was pointed at and replaced
   within that time is not in it, and an entry marked first is older than its date. To it are added the pages
   published from this browser for the name, which may never have been pointed at. A page on Arweave is never
   deleted, so every one of them can be opened, and the owner can point the name back at it. */
let histFor = '';
async function showHistory(k) {
  const box = $('on-past'); if (histFor === k && !box.hidden) { box.hidden = true; histFor = ''; return; }
  histFor = k; box.hidden = false; box.textContent = 'Reading the history of ' + (k === '@' ? name : k + '_' + name) + '…'; box.scrollIntoView({ block: 'nearest' });
  let seen = null; try { const r = cfg.historyLive ? await fetch(cfg.historyLive, { cache: 'no-store' }) : null; if (r && r.ok) seen = (((await r.json()).names || {})[name] || {})[k] || []; } catch (e) {}
  if (histFor !== k) return;
  const now = records[k] && records[k].transactionId, rows = (seen || []).slice().reverse().map((x) => ({ id: x.id, at: x.from, first: !!x.first, kind: 'seen' }));
  if (now && !(rows[0] && rows[0].id === now)) rows.unshift({ id: now, at: '', kind: 'now' });
  let here = []; try { here = JSON.parse(localStorage.getItem('overlordPublished') || '[]'); } catch (e) {}
  here.forEach((x) => { if (x.name === k && !x.test && TX.test(x.id) && !rows.some((r) => r.id === x.id)) rows.push({ id: x.id, at: x.at, kind: 'here' }); });
  box.textContent = ''; const full = k === '@' ? name : k + '_' + name, can = !account || mineOf(k);
  const head = el('p'); head.appendChild(el('b', 'History of ' + full)); head.appendChild(document.createTextNode(' ')); const shut = el('button', 'Close', { type: 'button', class: 'on-act' }); shut.addEventListener('click', () => { box.hidden = true; histFor = ''; }); head.appendChild(shut); box.appendChild(head);
  if (!rows.length) { box.appendChild(el('p', 'No page is recorded for this name yet.')); return; }
  const ul = el('ul', null, { class: 'on-files' });
  rows.forEach((x, i) => {
    const li = el('li'), left = el('span'), right = el('span');
    if (!x.id) { left.appendChild(document.createTextNode('Removed: the name pointed nowhere from ' + when(x.at))); li.appendChild(left); ul.appendChild(li); return; }
    left.appendChild(el('a', x.id, { class: 'mono', href: gw() + x.id + '/', target: '_blank', rel: 'noopener', title: 'Open this version' }));
    left.appendChild(el('br'));
    left.appendChild(document.createTextNode(x.kind === 'here' ? 'Published from this browser ' + when(x.at) + '; not seen pointed at' : x.kind === 'now' ? 'What the name opens now' : (x.first ? 'Pointed at since before ' : 'Pointed at from ') + when(x.at)));
    if (x.id === now) { right.appendChild(el('span', 'now', { class: 'tag ok' })); }
    else if (can) { const b = el('button', x.kind === 'here' ? 'Point at it' : 'Point back', { type: 'button', class: 'on-act', 'aria-label': 'Point ' + full + ' at ' + x.id }); b.addEventListener('click', () => pointAt(k, x.id)); right.appendChild(b); }
    { const q = el('button', 'qsig', { type: 'button', class: 'on-act', 'aria-label': 'Check the qsig of ' + x.id }), note = el('div', null, { class: 'tool-msg' });
      q.addEventListener('click', async () => { q.disabled = true; note.textContent = 'Checking…'; const r = await qCheck(x.id); note.textContent = r.text; note.className = 'tool-msg' + (r.state === 'bad' ? ' bad' : ''); q.disabled = false; });
      right.appendChild(document.createTextNode(' ')); right.appendChild(q); left.appendChild(note); }
    li.appendChild(left); li.appendChild(right); ul.appendChild(li);
  });
  box.appendChild(ul);
  box.appendChild(el('p', (seen == null ? 'The kept history could not be read just now; this is what this browser knows. ' : '') + 'The list is what a reader saw, about every five minutes, since it began keeping it. Every page stays on Arweave. Point back is checked as a dry run and signed by the owner\'s wallet, like any change.', { class: 'tool-msg' }));
}
const when = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') + ' UTC' : 'an unknown time');
function pointAt(k, id) {
  if (busy) return;
  if (k === '@') { askRoot(); const i = $('on-rootid'); if (i) { i.value = id; i.focus(); } return; }
  fillIn(k, id);
}
function drawLive(f) {
  const r = f.label && records[f.label], box = $('on-ed-live'); box.hidden = !r; if (!r) return;
  $('on-ed-name').textContent = f.label + '_' + name + '.' + cfg.gateway;
  $('on-ed-open').href = 'https://' + f.label + '_' + name + '.' + cfg.gateway + '/';
  const stranger = !!account && !mineOf(f.label);
  $('on-ed-load').hidden = stranger || liveOf === f.label; $('on-ed-link').hidden = stranger; $('on-ed-link').href = editLink(f.label);
  if (stranger) $('on-ed-say').textContent = 'This name belongs to another wallet: you can look at it, and its owner can edit it.';
  else if (/another wallet/.test($('on-ed-say').textContent)) $('on-ed-say').textContent = '';
}
/** Change in the list, or ?edit=name: the name is put in the form, and its live page is loaded into the editor. */
async function editName(k) {
  $('on-label').value = k; known[k] = true; $('on-update').checked = true; $('on-pubmsg').textContent = ''; pane(false);
  $('on-page').scrollIntoView({ block: 'start', behavior: 'smooth' });
  await loadLive(k);
}
async function loadLive(label) {
  const r = records[label], out = $('on-ed-say'); if (!r || publishing) return;
  out.className = 'tool-msg'; out.textContent = 'Reading the live page from Arweave…';
  try {
    const id = r.transactionId, res = await fetch(gw() + 'raw/' + id, { cache: 'no-store' });
    if (!res.ok) throw new Error('The gateway answered ' + res.status + ' for the live page.');
    let files;
    if (/manifest/.test(res.headers.get('content-type') || '')) {
      const m = await res.json(), paths = m.paths || {};
      files = Object.keys(paths).filter((p) => paths[p] && TX.test(paths[p].id)).map((p) => ({ path: p, size: 0, keep: paths[p].id }));
      if (m.index && m.index.path && m.index.path !== 'index.html' && !paths['index.html'] && paths[m.index.path]) files.push({ path: 'index.html', size: 0, keep: paths[m.index.path].id });
    } else files = [{ path: 'index.html', size: 0, keep: id }];   // one file, not a folder: it is the page
    if (testMode) files = await Promise.all(files.map(async (f) => { const b = await (await fetch(gw() + f.keep)).blob(); return { path: f.path, size: b.size, file: new File([b], f.path.split('/').pop()) }; }));   // the test service does not hold the live files, so all of them are sent to it
    if (!files.length) throw new Error('The live page lists no files.');
    if ($('on-label').value.trim().toLowerCase() !== label) return;
    liveOf = label; liveId = id; edOrig = {}; edPath = ''; $('on-std').checked = false; mine = files; stdWins = false;
    await compose(true);
    out.textContent = 'Loaded ' + files.length + (files.length === 1 ? ' file' : ' files') + ' from the live page. Edit below, or drop a file in to add or replace one. Nothing changes for visitors until you press CHANGE.';
  } catch (e) { out.className = 'tool-msg bad'; out.textContent = (e.message || String(e)) + ' Try again in a moment.'; }
}
function drawEd() {
  const box = $('on-ed'), sel = $('on-ed-file'), list = mine.filter((f) => TEXT.test(f.path) && (f.keep || f.size <= 600000)).map((f) => f.path).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
  box.hidden = !list.length || !!publishedId; if (box.hidden) return;
  if (Array.from(sel.options).map((o) => o.value).join('|') !== list.join('|')) { sel.textContent = ''; list.forEach((p) => sel.appendChild(el('option', p, { value: p }))); }
  if (list.indexOf(edPath) < 0) { edPath = list[0]; sel.value = edPath; edOpen(); } else sel.value = edPath;
}
async function edText(f) { return f.file ? await f.file.text() : await (await fetch(gw() + f.keep, { cache: 'force-cache' })).text(); }
async function edOpen() {
  const path = edPath, f = mine.filter((x) => x.path === path)[0], ta = $('on-ed-text'); if (!f) return;
  ta.disabled = true; ta.value = 'Reading ' + path + '…';
  try { const t = await edText(f); if (edPath !== path) return; if (!(path in edOrig)) edOrig[path] = { text: t, keep: f.keep || '', file: f.file || null, size: f.size }; ta.value = t; ta.disabled = false; edNote(); }
  catch (e) { if (edPath === path) ta.value = path + ' could not be read: ' + (e.message || e); }
}
function edNote() {
  const o = edOrig[edPath], changed = !!o && $('on-ed-text').value !== o.text;
  $('on-ed-undo').hidden = !changed;
  $('on-ed-note').textContent = !o ? '' : changed ? edPath + ' is changed: ' + kb(new Blob([$('on-ed-text').value]).size) + (new Blob([$('on-ed-text').value]).size + 300 > limit ? ', over the free size of ' + kb(limit) : ', free to publish') + '.' : edPath + ' is as it was.';
}
function edPut() {   // what is typed becomes the file
  const path = edPath, o = edOrig[path], text = $('on-ed-text').value; if (!o || publishing) return;
  const same = text === o.text, blob = new Blob([text]);
  const next = same ? Object.assign({ path, size: o.size }, o.keep ? { keep: o.keep } : { file: o.file }) : { path, size: blob.size, file: new File([blob], path.split('/').pop()) };
  mine = mine.map((f) => (f.path === path ? next : f)); stdWins = false; compose(true); edNote();
}
async function edShow(live) {
  const fr = $('on-ed-view'), bar = $('on-ed-addr'); $('on-ed-frame').hidden = false;
  if (live) { const f = form(), r = records[f.label]; if (!r) return; frame('on-ed-view', gw() + r.transactionId + '/'); bar.textContent = 'live now: ' + f.label + '_' + name + '.' + cfg.gateway; }
  else {
    const f = mine.filter((x) => x.path === (/\.html?$/i.test(edPath) ? edPath : 'index.html'))[0] || mine.filter((x) => /\.html?$/i.test(x.path))[0]; if (!f) return;
    let t = f.path === edPath ? $('on-ed-text').value : await edText(f);
    if (liveId && !/<base\b/i.test(t)) t = /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, (h) => h + '<base href="' + gw() + liveId + '/">') : '<base href="' + gw() + liveId + '/">' + t;   // the files left alone are read from the live page
    frame('on-ed-view', '', t); bar.textContent = 'your edit, not published: ' + f.path;
  }
  $('on-ed-frame').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function wireEd() {
  $('on-ed-load').addEventListener('click', () => editName(form().label));
  $('on-ed-hist').addEventListener('click', () => { const k = form().label; if (records[k]) { if (histFor === k && !$('on-past').hidden) histFor = ''; showHistory(k); } });
  $('on-ed-see').addEventListener('click', () => edShow(true));
  $('on-ed-prev').addEventListener('click', () => edShow(false));
  $('on-ed-hide').addEventListener('click', () => { $('on-ed-frame').hidden = true; frame('on-ed-view'); });
  $('on-ed-file').addEventListener('change', () => { clearTimeout(edT); edPath = $('on-ed-file').value; edOpen(); });
  $('on-ed-text').addEventListener('input', () => { edNote(); clearTimeout(edT); edT = setTimeout(edPut, 500); });
  $('on-ed-undo').addEventListener('click', () => { const o = edOrig[edPath]; if (!o) return; $('on-ed-text').value = o.text; clearTimeout(edT); edPut(); });
}

/* ---------- submit to the OVERLORD: a wallet that cannot mint asks the owner, on Arweave, signed ---------- */
let subsAt = 0, subsBusy = false;
function drawSubmit(f, why) {
  const can = may(), box = $('on-subbox');
  box.hidden = !(account && !can && rec);
  if (!box.hidden) {
    const ok = !why || /^(MINT|Only the owner)/.test(why);
    $('on-submit').disabled = !ok || !TX.test(f.target) || busy || publishing || !LABEL.test(f.label) || !!records[f.label];
    $('on-subneed').textContent = records[f.label] ? f.label + '_' + name + ' is taken: choose another name to submit.' : !TX.test(f.target) ? 'Publish the page first (above): the submission names the page the name will open.' : 'The owner of ' + name + ' sees this request on their page and can mint it with one press. Signed by your wallet; free; public and permanent.';
  }
  $('on-subs').hidden = !can;
  if (can && Date.now() - subsAt > 60000) loadSubs();
}
async function submitNow() { held++; try { await submitNow1(); } finally { held--; } }
async function submitNow1() {
  const f = form(), m = $('on-submsg'); if (!account || !TX.test(f.target)) return;
  const owner = f.to && isAddress(f.to) ? f.to : account.address;
  m.className = 'tool-msg'; m.textContent = wallet.features['solana:signMessage'] ? 'Approve the message in your wallet: it signs the request, it sends nothing on chain.' : 'This wallet cannot sign a message; the request goes up unsigned.';
  try {
    const signer = wallet.features['solana:signMessage'] ? PUB.walletSigner(wallet, account) : await PUB.browserSigner();
    const r = SUB.record({ base: name, label: f.label, target: f.target, owner, note: $('on-subnote').value.trim(), binding: lastBinding || undefined });
    const out = await SUB.submit(PUB, turbo, appName(), r, signer);
    m.textContent = 'Submitted to ' + ask() + (out.signed ? ', signed by ' + short(account.address) : ', unsigned') + '. ';
    m.appendChild(el('a', 'The request on Arweave', { href: 'https://' + turbo.gateway + '/' + out.id, rel: 'noopener', target: '_blank' }));
    m.appendChild(document.createTextNode(' It reaches the owner\'s list within minutes to an hour, as gateways index it.'));
    LEDGER.add({ kind: 'submit', name: f.label + '_' + name, chain: 'arweave', tx: out.id, url: 'https://' + turbo.gateway + '/' + out.id, from: account.address, target: f.target, note: (out.signed ? 'signed' : 'unsigned') + '; owner asked: ' + owner + (testMode ? '; test service' : '') });
  } catch (e) { m.className = 'tool-msg bad'; m.textContent = /reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)); }
}
async function loadSubs() {
  if (subsBusy) return; subsBusy = true; subsAt = Date.now(); const at = epoch;
  const body = $('on-sublist').tBodies[0], m = $('on-subsmsg'); m.textContent = 'Reading the submissions…';
  try {
    const list = await SUB.list(name, cfg.graphql), seen = {}; if (at !== epoch) { subsBusy = false; subsAt = 0; return; }
    body.textContent = '';
    list.filter((s) => { const k = s.label + '|' + s.target + '|' + s.owner; if (seen[k]) return false; seen[k] = true; return true; }).forEach((s) => {
      const st = SUB.status(s, records), tr = el('tr');
      tr.appendChild(el('td', s.label + '_' + name, { class: 'mono' }));
      const t = el('td'); t.appendChild(el('a', s.target.slice(0, 6) + '…', { href: 'https://' + cfg.gateway + '/' + s.target, rel: 'noopener', target: '_blank', class: 'mono' })); tr.appendChild(t);
      tr.appendChild(el('td', short(s.owner) + (s.signed ? ' · signed' : ' · unsigned'), { class: 'mono', title: s.owner }));
      const a = el('td');
      if (st === 'open') { const b = el('button', 'Fill in', { type: 'button', class: 'on-act' }); b.addEventListener('click', () => fillFrom(s)); a.appendChild(b); }
      else a.textContent = st === 'minted' ? 'minted' : 'name taken';
      tr.appendChild(a); body.appendChild(tr);
    });
    m.textContent = list.length ? list.length + ' submission' + (list.length === 1 ? '' : 's') + ' under ' + name + ', read from Arweave. Fill in puts one into the form above; MINT then runs it as a dry run first, as always.' : 'No submissions under ' + name + ' yet.';
  } catch (e) { m.textContent = 'The submissions could not be read: ' + (e.message || e); }
  subsBusy = false;
}
function fillFrom(s) {
  $('on-tab-id').click(); $('on-label').value = s.label; $('on-target').value = s.target; $('on-to').value = s.owner; $('on-update').checked = false;
  $('on-label').dispatchEvent(new Event('input')); $('on-target').dispatchEvent(new Event('input'));
  say('Filled in from the submission of ' + short(s.owner) + (s.signed ? ' (signed)' : ' (unsigned: check it is who you think)') + '. The name will belong to that address.');
  lead('on-go');
}
function wireSubmit() {
  $('on-submit').addEventListener('click', submitNow);
  $('on-subsload').addEventListener('click', () => { subsAt = 0; loadSubs(); });
}

/* ---------- bind the name to an iNFT and its THOT ---------- */
let bindChains = [], bindFacts = null, lastBinding = null, bindEvm = [], bindFrom = '', bindProv = null;
const BIND_AS = { 8453: ['BASE', 'The live network: real ETH.'], 84532: ['BASE TESTNET', 'For trying it first: test ETH, which has no value.'] };   // in this order, before any other chain
/** MINT iNFT: the minter on the chain chosen, with the name, its page's record and its description filled in. */
function bindMint() {
  const d = bindDeploy(), a = $('nb-mint'); if (!d || !a) return;
  $('nb-arns').textContent = bindName() || '(type a name above)';
  const l = $('on-label').value.trim().toLowerCase(), ok = LABEL.test(l), full = l + '_' + name + '.' + cfg.gateway, q = new URLSearchParams();
  if (ok) try { const o = Object.assign(madePage(), { address: full }), record = picked.some((x) => x.path === 'agent.json' && x.std) ? LAND.agentRecord(o) : '';
    new URL(LAND.followLinks(cfg.follow, full, $('on-mk-title').value.trim() || l, $('on-mk-text').value, record, false)[0].href).searchParams.forEach((v, k) => q.set(k, v)); } catch (e) { q.set('name', l); }
  q.set('chain', String(d.chainId)); a.href = 'mint.html?' + q; const as = BIND_AS[d.chainId] || [d.network, ''];
  $('nb-chainsay').textContent = as[1]; $('nb-mintsay').textContent = (ok ? 'for ' + l + '_' + name + ', ' : '') + 'on ' + as[0];
}
function bindDeploy() { return bindChains[Number($('nb-chain').value) || 0]; }
function bindName() { const l = $('on-label').value.trim().toLowerCase(); return LABEL.test(l) ? l + '_' + name : ''; }
function bindOffer(label) { $('nb').open = true; $('nb-arns').textContent = label + '_' + name; }
function bindSay(t, bad) { const m = $('nb-msg'); m.textContent = t || ''; m.className = 'tool-msg' + (bad ? ' bad' : ''); }
function showFact(tb, k, f, link) {
  const tr = el('tr'); tr.appendChild(el('th', k)); const td = el('td');
  if (f.state === 'value') { if (link) td.appendChild(el('a', f.value, { href: link, rel: 'noopener', target: '_blank' })); else { td.textContent = f.value; td.className = 'mono'; } }
  else td.textContent = { none: 'none', unavailable: 'no contract there', unreachable: 'no answer from the chain' }[f.state] || f.state;
  tr.appendChild(td); tb.appendChild(tr);
}
async function bindRead() {
  const d = bindDeploy(), id = $('nb-id').value.trim(), tb = $('nb-facts'); tb.textContent = ''; bindFacts = null; lastBinding = null;
  if (!d || !/^\d+$/.test(id)) return bindSay('Type the token number of the iNFT.', true);
  bindSay('Reading iNFT #' + id + ' on ' + d.network + '…');
  const f = await BIND.read(d, id);
  if (f.state !== 'value') return bindSay(f.state === 'unavailable' ? 'There is no iNFT contract on ' + d.network + '.' : f.state === 'unreachable' ? 'The chain did not answer. Try again.' : 'iNFT #' + id + ' does not exist on ' + d.network + '.', true);
  bindFacts = f; const ex = d.explorer || '';
  showFact(tb, 'Holder', f.owner, ex && f.owner.value ? ex + '/address/' + f.owner.value : ''); showFact(tb, 'Its account (ERC-6551)', f.account);
  showFact(tb, 'Agent id (ERC-8004)', f.agentId); showFact(tb, 'THOT root', f.thotRoot); showFact(tb, 'THOT memory (THOT_v1)', f.thot);
  showFact(tb, 'ENS', f.ens); showFact(tb, 'ar.io name now', f.arns); showFact(tb, 'Binding now', f.binding, f.binding.state === 'value' ? 'https://' + cfg.gateway + '/' + f.binding.value.replace(/^ar:\/\//, '') : ''); showFact(tb, 'Token URI', f.uri);
  $('nb-arns').textContent = bindName() || '(type a name above)';
  bindSay('Read live. The THOT root is the agent\'s memory commitment; a new memory is committed on the THOT page.'); drawBind();
}
function drawBind() {
  bindMint();
  const ok = !!bindFacts && !!bindName();
  $('nb-pub').disabled = !ok; $('nb-write').disabled = !ok || !lastBinding || !bindProv;
  $('nb-evm').disabled = !bindEvm.length || !!bindProv; $('nb-evm').textContent = bindProv ? 'Holder wallet ' + short(bindFrom) : 'Connect the holder\'s Ethereum wallet';
  const v = bindFacts && bindFacts.owner.state === 'value' ? bindFacts.owner.value.toLowerCase() : '';
  $('nb-who').textContent = bindProv && v && bindFrom !== v ? 'This wallet is not the holder of the iNFT; the dry run will refuse it.' : '';
}
async function bindPublish() { held++; try { await bindPublish1(); } finally { held--; } }
async function bindPublish1() {
  const d = bindDeploy(), arns = bindName(); if (!bindFacts || !arns) return;
  const r = BIND.record(d, $('nb-id').value.trim(), bindFacts, arns, idOf($('on-target').value) || null);
  bindSay('Putting the binding on Arweave (free)…');
  try {
    const signer = account && wallet && wallet.features['solana:signMessage'] ? PUB.walletSigner(wallet, account) : await PUB.browserSigner();
    const id = await BIND.publish(PUB, turbo, appName(), r, signer); lastBinding = id;
    const m = $('nb-msg'); m.className = 'tool-msg'; m.textContent = 'The binding is on Arweave: '; m.appendChild(el('a', id, { href: 'https://' + turbo.gateway + '/' + id, rel: 'noopener', target: '_blank', class: 'mono' }));
    m.appendChild(document.createTextNode('. Next: write it to the iNFT from the holder\'s wallet. A submission to ' + ask() + ' now carries it too.'));
    LEDGER.add({ kind: 'binding-publish', name: arns, chain: 'arweave', tx: id, url: 'https://' + turbo.gateway + '/' + id, from: account ? account.address : '', note: r.inft });
  } catch (e) { bindSay(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. Nothing was sent.' : (e.message || String(e)), true); }
  drawBind();
}
async function bindWrite() { held++; try { await bindWrite1(); } finally { held--; } }
async function bindWrite1() {
  const d = bindDeploy(), id = $('nb-id').value.trim(), arns = bindName(); if (!bindProv || !lastBinding || !arns) return;
  const steps = [['arns', arns], ['binding', 'ar://' + lastBinding]];
  try {
    for (const [k, v] of steps) {
      bindSay('Checking "' + k + '" as a dry run…'); await BIND.write(bindProv, d, bindFrom, d.iNFTAttributes, BIND.setAttr(id, k, v), true);
      bindSay('Confirm "' + k + '" in your wallet…'); const tx = await BIND.write(bindProv, d, bindFrom, d.iNFTAttributes, BIND.setAttr(id, k, v));
      LEDGER.add({ kind: 'bind-attribute', name: arns, chain: 'eip155:' + d.chainId, tx, url: d.explorer ? d.explorer + '/tx/' + tx : '', from: bindFrom, target: k + ' = ' + v, note: 'iNFT #' + id });
    }
    if ($('nb-uri').checked) {
      const uri = 'https://' + arns + '.' + cfg.gateway + '/agent.json';
      bindSay('Checking the token URI as a dry run…'); await BIND.write(bindProv, d, bindFrom, d.iNFT_7857, BIND.setURI(id, uri), true);
      bindSay('Confirm the token URI in your wallet…'); const tx = await BIND.write(bindProv, d, bindFrom, d.iNFT_7857, BIND.setURI(id, uri));
      LEDGER.add({ kind: 'bind-uri', name: arns, chain: 'eip155:' + d.chainId, tx, url: d.explorer ? d.explorer + '/tx/' + tx : '', from: bindFrom, target: uri, note: 'iNFT #' + id });
    }
    bindSay('Bound: iNFT #' + id + ' on ' + d.network + ' now names ' + arns + '. Reading it back…'); setTimeout(bindRead, 6000);
  } catch (e) { bindSay(/reject|denied|cancel/i.test(e.message || '') ? 'You closed the wallet. What was already confirmed stays.' : (e.message || String(e)), true); }
}
async function wireBind() {
  try { bindChains = await BIND.chains(gated ? '/marketspace/' : ''); } catch (e) { bindChains = []; }
  { const at = (d) => { const i = Object.keys(BIND_AS).indexOf(String(d.chainId)); return i < 0 ? 99 : i; }; bindChains.sort((a, b) => at(a) - at(b)); }
  const sel = $('nb-chain'), want = Number(new URLSearchParams(location.search).get('chain')) || 0;
  bindChains.forEach((d, i) => { sel.appendChild(el('option', (BIND_AS[d.chainId] || [d.network])[0], { value: String(i) })); if (d.chainId === want) sel.value = String(i); });
  if (!bindChains.length) { bindSay('No chain with the iNFT suite is listed yet.', true); return; }
  bindMint(); { const n = new URLSearchParams(location.search).get('inft') || ''; if (/^[1-9]\d{0,77}$/.test(n)) { $('nb-id').value = n; $('nb').open = true; bindRead(); $('nb').scrollIntoView({ block: 'start' }); } }   // back from the minter, with what it made
  sel.addEventListener('change', () => { bindProv = null; lastBinding = null; bindSay(''); bindFacts = null; $('nb-facts').textContent = ''; drawBind(); });
  $('nb-read').addEventListener('click', bindRead); $('nb-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); bindRead(); } });
  $('nb-pub').addEventListener('click', bindPublish); $('nb-write').addEventListener('click', bindWrite);
  $('on-label').addEventListener('input', () => { if (bindFacts) $('nb-arns').textContent = bindName() || '(type a name above)'; drawBind(); });
  BIND.evmWallets((w) => { if (!bindEvm.some((x) => x.name === w.name)) bindEvm.push(w); drawBind(); });
  $('nb-evm').addEventListener('click', async () => {
    const w = bindEvm[0]; if (!w) return;
    try { bindSay('Connect in your wallet…'); bindFrom = await BIND.connect(w.provider, bindDeploy()); bindProv = w.provider; bindSay('Connected on ' + bindDeploy().network + '.'); }
    catch (e) { bindProv = null; bindSay(/reject|denied/i.test(e.message || '') ? 'You closed the wallet.' : (e.message || String(e)), true); }
    drawBind();
  });
  drawBind();
}

/* ---------- the ledger: every transaction from this page, for accounting ---------- */
function wireLedger() {
  const draw = () => LEDGER.render($('nl-rows'), $('nl-total'));
  window.addEventListener('names-ledger', draw); draw();
  $('nl-csv').addEventListener('click', () => LEDGER.download('csv')); $('nl-json').addEventListener('click', () => LEDGER.download('json'));
  $('nl-clear').addEventListener('click', () => {
    const b = $('nl-clear');
    if (b.dataset.armed) { LEDGER.clear(); delete b.dataset.armed; b.textContent = 'Clear'; return; }
    b.dataset.armed = '1'; b.textContent = 'Press again to clear this browser\'s list'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Clear'; }, 5000);
  });
}

/* ---------- the names, one tab each ----------
 * Each name is its own page (bankon.html, …) for search engines and shared links. Pressing a tab does not load it: the
 * name is changed here, so the wallet stays connected and what was typed stays typed. Everything read or made for the
 * name before is put down first, and nothing is switched while something is being signed, sent or paid. */
const pageOfName = (n) => n + '.html';
/* The name is ready to type on a wide screen. The page is not scrolled to it, and a phone's keyboard stays down, so the opening words are seen first. */
if (matchMedia('(min-width:861px)').matches && document.activeElement === document.body) $('on-label').focus({ preventScroll: true });
const ask = () => (SITE && SITE.domains[name] && SITE.domains[name].ask) || 'the owner of ' + name;   // who a visitor asks for a name
const appName = () => (name === 'overlord' ? cfg.appName || 'OVERLORD-Names' : name.toUpperCase() + '-Names');   // the App-Name tag of what is published here. Requests are found by Type and Base-Name, not by it
let accentTyped = false;
function brandAccent(n) { const d = SITE && SITE.domains[n]; if (!accentTyped && d && LAND.accents.includes(d.accent)) $('on-mk-accent').value = d.accent; }
function dress(n) {   // the words and the colours of a name
  const root = document.documentElement, d = SITE && SITE.domains[n]; root.setAttribute('data-name', n);
  if (d) {   // the opening words: the name's own lines, or "Mint a <name> name" (deploy/build_domains.py headline writes the same)
    const h = $('nd-h1'), mark = () => el('span', n, { class: 'on-name' }); h.textContent = '';
    if (d.headline) d.headline.forEach((t, i) => { const l = el('span', null, { class: 'nd-l' }); t.split('{name}').forEach((x, j) => { if (j) l.appendChild(mark()); l.append(x); }); if (i) h.append(' '); h.appendChild(l); });
    else h.append('Mint ', el('span', 'a', { class: 'on-a' }), ' ', mark(), ' name');
  }
  document.querySelectorAll('.on-name').forEach((e) => { e.textContent = n; });
  document.querySelectorAll('.on-a').forEach((e) => { e.textContent = /^[aeiou]/.test(n) ? 'an' : 'a'; });
  document.querySelectorAll('.on-ask').forEach((e) => { e.textContent = (d && d.ask) || 'the owner of ' + n; });
  document.querySelectorAll('a.nd-guide').forEach((a) => { const v = new URLSearchParams(location.search).get('desk'); a.setAttribute('href', n + '-docs.html' + (v ? '?desk=' + encodeURIComponent(v) : '') + a.hash); });
  { const b = document.querySelector('header.shell .brand'), m = b && b.querySelector('.nd-mark'); if (m) { m.src = 'gfx/icon-' + n + '.svg'; b.href = n + '.html'; b.setAttribute('aria-label', n + ', a name on ar.io'); b.querySelector('.nd-word').textContent = n.toUpperCase(); }
    const f = document.querySelector('link[rel=icon][type="image/svg+xml"]'); if (f) f.href = 'gfx/icon-' + n + '.svg'; }
  brandAccent(n);
  $('on-console').href = 'https://console.ar.io/domains/' + n; $('on-label').maxLength = maxLen();
  document.querySelectorAll('.on-max').forEach((e) => { e.textContent = maxLen(); });
  document.querySelectorAll('.nd-tabs [data-n]').forEach((a) => { if (a.dataset.n === n) { a.setAttribute('aria-current', 'page'); const t = a.parentNode; if (t.scrollWidth > t.clientWidth) t.scrollLeft = a.offsetLeft - t.clientWidth / 2 + a.offsetWidth / 2; } else a.removeAttribute('aria-current'); });
  $('nd-claim').hidden = !(d && d.claim); if (d && d.claim) $('nd-claimgo').textContent = d.claim;
  if (!d) return;
  document.title = d.title; $('nd-tagline').textContent = d.tagline; $('nd-for').textContent = 'For: ' + d.for.charAt(0).toLowerCase() + d.for.slice(1);
  const w = $('nd-words'); w.textContent = ''; d.about.forEach((t) => w.appendChild(el('p', t)));
  const box = $('nd-ideas'); box.textContent = 'Try '; d.ideas.forEach((t) => { const b = el('button', t, { type: 'button', class: 'on-act' }); b.addEventListener('click', () => { const i = $('on-label'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); }); box.appendChild(b); });
}
async function switchTo(n, push) {
  if (n === name) return true;
  if (busy || publishing || buying || claiming || held) { say('Something is still being signed or sent under ' + name + '. Let it finish, then change the name.', true); return false; }
  const i = $('on-label'), typed = i.value, input = () => i.dispatchEvent(new Event('input', { bubbles: true }));
  i.value = ''; input();   // the page loaded for editing, the found names and the default files are put down with the label
  stash[name] = { added, known, gone };
  epoch++; clearTimeout(seekT); clearInterval(watchT); clearTimeout(probeT);
  name = n; rec = null; reader = null; owner = ''; controllers = []; records = {}; listAt = ''; slotCost = 0; autoFor = ''; subsAt = 0; histFor = ''; lastBinding = null;
  ({ added, known, gone } = stash[n] || { added: {}, known: {}, gone: {} });
  flow = { label: '', t: {} }; flowDoc = ''; flowKey = ''; picKey = ''; cardKey = ''; delete $('nf-next').dataset.key;
  if (publishedId) { publishedId = ''; $('on-target').value = ''; probe(); $('on-pubmsg').textContent = ''; }   // that page was made for the other name; it is still listed under what this browser published
  ['on-rm', 'on-result', 'on-follow', 'on-slots', 'on-past'].forEach((id) => { if ($(id)) $(id).hidden = true; }); $('on-list').tBodies[0].textContent = ''; $('on-sublist').tBodies[0].textContent = '';
  $('on-ctlgo').disabled = true; delete $('on-ctlgo').dataset.key; ['on-ctlmsg', 'on-subsmsg', 'on-submsg', 'on-buymsg', 'on-live'].forEach((id) => { if ($(id)) $(id).textContent = ''; }); drawCtl();
  if (push) { const q = new URLSearchParams(location.search); ['name', 'label', 'edit', 'target', 'root', 'inft', 'chain'].forEach((k) => q.delete(k)); if (typed) q.set('label', typed); history_.pushState({ name: n }, '', pageOfName(n) + (q.size ? '?' + q : '')); }
  history(); dress(n); say(''); tag($('on-state'), 'reading…'); role(); i.value = typed.slice(0, maxLen()); input();
  const at = epoch;
  try { await read(); if (at === epoch) { check(); lookup(); } }
  catch (e) { if (at === epoch) { tag($('on-state'), 'not read', 'bad'); say('The name could not be read: ' + (e.message || e) + ' Press its tab again, or reload.', true); } }
  return true;
}
const history_ = window.history;   // this file has a function called history
function nameAsked() {
  const q = new URLSearchParams(location.search), all = cfg.names || [cfg.name], ok = (n) => (n && all.indexOf(n) >= 0 ? n : ''), file_ = (/([a-z0-9-]+)\.html$/.exec(location.pathname) || [])[1];
  return ok(q.get('name')) || ok(file_) || (['label', 'edit', 'target', 'root', 'inft'].some((k) => q.has(k)) || !SITE ? cfg.name : ok(SITE.order[0]) || cfg.name);   // links made before the tabs named no name: they meant overlord
}
function wireTabs() {
  document.querySelectorAll('.nd-tabs [data-n]').forEach((a) => a.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (a.dataset.n === name && !rec) { read().then(check).catch(() => {}); return; } switchTo(a.dataset.n, true); }));
  window.addEventListener('popstate', async () => { const n = nameAsked(), was = name; if (!(await switchTo(n, false))) history_.pushState({ name: was }, '', pageOfName(was) + location.search); });
}
/** permascalp.html left a site here (this browser's own storage): its files are the visitor's files. */
async function fromScalp() {
  if (gated || !new URLSearchParams(location.search).has('scalp')) return;
  const kept = await (await import('./scalp-files.js')).load(); if (!kept) return say('The imported site is not in this browser any more. Import it again.', true);
  pane(false); await take(kept.files.map((f) => ({ path: f.path, size: f.size, file: new File([f.blob], f.path.split('/').pop(), { type: f.type }) })));
  say('Brought in from ' + kept.source + ': ' + kept.files.length + ' files, ' + kb(kept.files.reduce((n, f) => n + f.size, 0)) + '. Check the preview, then PUBLISH. Nothing has been sent.');
}

/* ---------- start ---------- */
(async function () {
  try {
    cfg = await (await file('arns-mint.json', { cache: 'no-cache' })).json(); cfg.follow = 'https://agenticplace.pythai.net/marketspace/main/';   // www/main/: the page's next steps are the minters on Base   // asked of the server each time: a kept copy would hide a new setting
    if (!gated) try { SITE = await (await fetch('domains.json', { cache: 'no-cache' })).json(); SITE.order = SITE.order.filter((n) => cfg.names.indexOf(n) >= 0 && SITE.domains[n]); } catch (e) { SITE = null; }
    name = nameAsked();
    testMode = new URLSearchParams(location.search).get('turbo') === 'test' && !!cfg.turboTest; turbo = testMode ? cfg.turboTest : cfg.turbo;
    if (testMode) cfg.probe = [turbo.gateway];
    let own = null; try { own = localStorage.getItem('solanaRpc'); } catch (e) {}
    rpc = createSolanaRpc(own || cfg.rpc); subs = createSolanaRpcSubscriptions(own ? own.replace(/^http/, 'ws') : cfg.ws);
    dress(name); $('on-ttl').value = cfg.ttlSeconds;
    $('on-rpc').value = own || ''; $('on-rpc').placeholder = cfg.rpc;
    $('on-rpc').addEventListener('change', () => { const v = $('on-rpc').value.trim(); try { if (/^https:\/\//.test(v)) localStorage.setItem('solanaRpc', v); else localStorage.removeItem('solanaRpc'); } catch (e) {} say(v && !/^https:\/\//.test(v) ? 'An endpoint starts with https://. The usual one is kept.' : 'Reload the page to read through ' + (v || 'the usual endpoint') + '.'); });
    ['on-to', 'on-ttl', 'on-update'].forEach((id) => $(id).addEventListener('input', check));
    $('on-label').addEventListener('input', () => { const i = $('on-label'), v = i.value.toLowerCase().replace(/[\s._]+/g, '-'); if (v !== i.value) i.value = v; check(); lookup(); });
    $('on-target').addEventListener('input', () => { const i = $('on-target'), id = idOf(i.value); if (id !== i.value && TX.test(id)) i.value = id; check(); probe(); });
    $('on-connect').addEventListener('click', () => { if (!$('on-choose').hidden) return closeChoose(); if (!account) return void choose(); $('on-choose').hidden = false; $('on-connect').setAttribute('aria-expanded', 'true'); $('on-choose-x').focus({ preventScroll: true }); });
    wireBar();
    $('on-choose-x').addEventListener('click', closeChoose); $('on-logout').addEventListener('click', () => logout()); drawWho(); $('on-go').addEventListener('click', mint); wireFlow(); $('on-label').addEventListener('input', drawCost); readCost();
    desk = cfg.desk || null;
    if (cfg.deskLocal && /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && new URLSearchParams(location.search).get('desk') === 'local') desk = cfg.deskLocal;   // a desk on this computer, for testing
    wantEdit = (new URLSearchParams(location.search).get('edit') || '').toLowerCase().replace(/(_[a-z0-9-]+)?(\.ar\.io)?$/, '');   // ?edit=: a name's own editing link
    const pre = (wantEdit || new URLSearchParams(location.search).get('label') || '').toLowerCase().replace(/(_[a-z0-9-]+)?(\.ar\.io)?$/, '').replace(/[\s._]+/g, '-');   // ?label=: a name chosen elsewhere on the site
    if (pre && LABEL.test(pre)) $('on-label').value = pre.slice(0, maxLen());
    wirePublish(); wireEd(); wireCtl(); discover(); wireSubmit(); wireBind(); wireLedger(); check(); wireBuy(); wireTabs();
    const at = epoch; await read(); if (at !== epoch) return;   // a tab was pressed before the first name was read
    await fromScalp();
    if (pre) { check(); lookup(); }
    const wantTarget = idOf(new URLSearchParams(location.search).get('target') || ''), wantRoot = idOf(new URLSearchParams(location.search).get('root') || '');
    if (wantEdit && TX.test(wantTarget)) fillIn(wantEdit, wantTarget);
    else if (TX.test(wantRoot)) { askRoot(); const i = $('on-rootid'); if (i) { i.value = wantRoot; $('on-rm').scrollIntoView({ block: 'center' }); } }
    else if (wantEdit && records[wantEdit]) editName(wantEdit);
    else if (wantEdit) say(wantEdit + '_' + name + ' is not minted yet, so there is nothing to edit. It can be minted here.');
    saidOut();
    if (location.hash === '#on-names') $('on-names').scrollIntoView({ block: 'start' });
  } catch (e) { tag($('on-state'), 'not read', 'bad'); say('The name could not be read: ' + (e.message || e) + ' Reload to try again.', true); }
})();
