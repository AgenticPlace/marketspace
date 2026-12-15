<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/inft.js: the OVERLORD places the iNFT4 suite (iNFT, THOT, Agency, token accounts, companions, THOT
 * commitment registry) and the BANKON PYTHAI and MASTERMIND (MIND) tokens, or SCIEN·TIFIC, on a live chain, from the wallet, one transaction at a time.
 * The transactions are not built here. They are read from inft.json (written by deploy/publish_inft.py from the
 * rehearsal on copies of the live chains), so what is signed is what was rehearsed.
 * Four acts, in order: LOAD (read the chain and mark what is done), VERIFY (the list is checked against itself and
 * the chain; nothing can be armed before it passes), ARM (first press), LAUNCH (second press: dry run, then wallet).
 * The deployments must be signed by bankon.eth: any other signer gets other addresses.
 * Library: viem 2.58.8 from ./viem.js, a local bundle (vendor-viem.sh): no other site is loaded. For a fork test set
 * localStorage.overlordDeploy = {"rpc":{"8453":"http://127.0.0.1:8590"}}. */
import { createPublicClient, http, formatUnits, getAddress, keccak256, concat, slice, size, pad, toHex } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';
// the records module (section 5): from a blob in the gated entrance, which has no file paths
const META = window.overlordGet ? await import(URL.createObjectURL(new Blob([await (await window.overlordGet('inft-meta.js')).text()], { type: 'text/javascript' }))) : await import('./inft-meta.js');

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordDeploy') || '{}'); } catch (e) { return {}; } })();
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const why = (e) => (e && (e.shortMessage || e.details || e.message) || String(e)).split('\n')[0].slice(0, 220);
const utc = (t) => new Date(Number(t) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const PROXY_HASH = keccak256('0x67363d3d37363d34f03d5260086018f3');
const S = { M: null, list: 'suite', chains: [], chain: null, pub: null, account: null, walletChain: null, busy: false, st: [], next: -1, armed: -1, now: 0, price: 0n, balance: null, verified: {}, signerCode: null };

function tag(id, text, cls) { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); }
function say(text, bad, id) { const p = $(id || 'nd-msg'); p.textContent = text; p.className = bad ? 'bad' : 'muted'; }
function link(text, href) { const a = el('a', text, 'mono'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
const coin = (wei, dp) => { const s = formatUnits(wei, 18); const [a, b = ''] = s.split('.'); return (b ? a + '.' + b.slice(0, dp || 6).replace(/0+$/, '') : a).replace(/\.$/, '') + ' ' + S.chain.coin; };
const word = (hex, i) => { const w = hex.slice(2 + 64 * i, 66 + 64 * i); return w.length === 64 ? BigInt('0x' + w) : null; };
const key = () => S.list + ':' + S.chain.chainId;

/** Create3d.addressOf(deployer, salt), computed here */
function landsAt(salt) {
  const ns = keccak256(concat([S.M.deployer, salt]));
  const proxy = slice(keccak256(concat(['0xff', S.M.factory, ns, PROXY_HASH])), 12);
  return getAddress(slice(keccak256(concat(['0xd694', proxy, '0x01'])), 12));
}
/** a CREATE2 proxy's address for a salt and creation bytes, computed here: one different byte is another address */
const landsAt2 = (salt, init) => getAddress(slice(keccak256(concat(['0xff', S.M.create2, salt, keccak256(init)])), 12));
/** the salt and creation bytes inside a deployment: Create3d's deploy(bytes32,bytes), or the CREATE2 proxy's salt and bytes */
function unpack(data, via) {
  if (via === 'create2') return { salt: slice(data, 0, 32), init: slice(data, 32) };
  const salt = slice(data, 4, 36), len = Number(BigInt(slice(data, 68, 100)));
  return { salt, init: slice(data, 100, 100 + len) };
}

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

/** VERIFY. Returns the list of faults; an empty list is a pass. Draws the proof table as it goes. */
async function verify() {
  const c = S.chain, faults = [], tb = $('nd-proof'); tb.textContent = '';
  for (const s of c.steps.filter((x) => x.source)) {
    const src = s.source, two = src.via === 'create2', u = unpack(s.data, src.via), tr = el('tr'), bad = [];
    if (keccak256(u.init) !== src.initHash) bad.push('the bytes do not hash to the recorded value');
    if (keccak256(slice(u.init, 0, src.bytes)) !== src.creationHash) bad.push('the creation code is not the recorded build');
    const tail = size(u.init) > src.bytes ? slice(u.init, src.bytes) : '0x'; // slice() refuses an empty tail
    if (tail !== src.args.toLowerCase()) bad.push('the constructor arguments differ');
    if (u.salt !== keccak256(new TextEncoder().encode(src.salt))) bad.push('the salt is not the label shown');
    if (!same(two ? landsAt2(u.salt, u.init) : landsAt(u.salt), s.at)) bad.push('it would not land at the address shown');
    if (!same(s.to, two ? S.M.create2 : S.M.factory)) bad.push('it is not sent to the ' + (two ? 'CREATE2 proxy' : 'factory'));
    // the whole call, rebuilt: deploy(bytes32,bytes) with this salt and these bytes, and not one byte more
    const whole = two ? concat([u.salt, u.init]) : concat(['0xcdcb760a', u.salt, pad('0x40'), pad(toHex(size(u.init))), u.init, toHex(new Uint8Array((32 - (size(u.init) % 32)) % 32))]);
    if (whole !== s.data.toLowerCase()) bad.push('the call is not exactly the salt and these bytes');
    if (BigInt(s.value) !== 0n) bad.push('it sends value');
    const at = el('td'); at.append(link(short(s.at), c.explorer + '/address/' + s.at));
    const args = el('td', src.args.length > 2 ? (src.args.length - 2) / 64 + ' words' : 'none'); args.title = src.args;
    const pf = el('td'); pf.append(el('span', bad.length ? bad[0] : 'holds', 'tag ' + (bad.length ? 'bad' : 'ok')));
    tr.append(el('td', s.id.replace('deploy-', '')), at, el('td', src.artifact + ' · salt ' + src.salt), el('td', src.bytes.toLocaleString('en-US') + ' · ' + short(src.creationHash)), args, pf);
    tb.append(tr); bad.forEach((b) => faults.push(s.id + ': ' + b));
  }
  const id = await S.pub.getChainId().catch(() => null);
  if (id !== c.chainId) faults.push('the RPC did not answer as chain ' + c.chainId);
  const proxied = c.steps.some((s) => s.source && s.source.via === 'create2'), notes = [];
  if (proxied) { // this list never touches Create3d: its factory is the CREATE2 proxy
    const px = await S.pub.getCode({ address: S.M.create2 }).catch(() => null);
    if (!px || keccak256(px) !== S.M.create2CodeHash) faults.push('the CREATE2 proxy on this chain is absent, unread or not the canonical one');
    else notes.push('The CREATE2 proxy on ' + c.name + ' is the canonical one.');
  } else {
  const code = await S.pub.getCode({ address: S.M.factory }).catch(() => null);
  const there = !!code && code.length > 2;
  if (there && keccak256(code) !== S.M.factoryCodeHash) faults.push('the code at the factory address is not the canonical Create3d');
  if (!there && c.steps[0].id !== 'create3d') faults.push('the factory is absent and the list does not place it');
  if (!there && c.steps[0].id === 'create3d' && !same(c.steps[0].check.at, S.M.factory)) faults.push('the first step does not place the factory');
  notes.push(there ? 'The factory on ' + c.name + ' is the canonical Create3d.' : 'The factory is not on ' + c.name + ' yet: step 1 places it, and it is checked again before every deployment.');
  }
  if (S.signerCode && S.signerCode.length > 2) notes.push('bankon.eth has delegated code on this chain (EIP-7702, ' + short(S.signerCode) + '). Whoever controls that delegate can act as bankon.eth, the admin of everything here. The handoff lists this as a decision to accept or clear.');
  S.verified[key()] = faults.length === 0;
  tag('nd-proof-state', faults.length ? 'failed' : 'verified', faults.length ? 'bad' : 'ok');
  say(faults.length ? 'Not verified: ' + faults.join('; ') + '. Nothing can be armed.' : 'Verified. ' + notes.join(' '), faults.length > 0, 'nd-proof-msg');
}

async function read() {
  if (S.meta) S.meta.refresh().catch(() => {});
  const c = S.chain, steps = c.steps;
  tag('nd-state', 'reading'); tag('nd-chain-state', 'reading');
  let id = null; try { id = await S.pub.getChainId(); } catch (e) { /* shown below */ }
  if (id !== c.chainId) { tag('nd-chain-state', 'not read', 'bad'); tag('nd-state', 'not read', 'bad'); $('nd-go').disabled = true; $('nd-go').textContent = 'The chain could not be read'; return say(id === null ? 'The chain did not answer. Try "Read the chain again".' : 'The RPC answered as chain ' + id + ', not ' + c.chainId + '.', true); }
  const [done, block, price, bal, sc] = await Promise.all([Promise.all(steps.map((s) => check(s.check))), S.pub.getBlock(), S.pub.getGasPrice().catch(() => 0n),
    S.account ? S.pub.getBalance({ address: S.account }).catch(() => null) : S.pub.getBalance({ address: S.M.deployer }).catch(() => null), S.pub.getCode({ address: S.M.deployer }).catch(() => null)]);
  S.now = Number(block.timestamp); S.price = price; S.balance = bal; S.signerCode = sc || '0x';
  S.next = done.findIndex((d) => d !== true);
  S.st = steps.map((s, i) => {
    if (done[i] === true) return { k: 'done', t: 'done', cls: 'ok' };
    if (done[i] === null && i === S.next) return { k: 'unread', t: 'not read', cls: 'bad' };
    if (i !== S.next) return { k: 'later', t: 'waits', cls: '' };
    return { k: 'next', t: 'next', cls: 'warn' };
  });
  draw();
}

function draw() {
  const c = S.chain, steps = c.steps, tb = $('nd-steps'); tb.textContent = '';
  steps.forEach((s, i) => {
    const tr = el('tr'), st = S.st[i] || { t: '…', cls: '' };
    tr.append(el('td', String(s.n)), el('td', s.what), el('td', s.signer === 'owner' ? 'bankon.eth' : 'anyone'), el('td', s.gas.toLocaleString('en-US')), el('td', s.undo));
    const td = el('td'); td.append(el('span', st.t, 'tag ' + st.cls)); tr.append(td); tb.append(tr);
  });
  const left = steps.filter((_, i) => S.st[i] && S.st[i].k !== 'done');
  const gasLeft = left.reduce((a, s) => a + BigInt(s.gas), 0n), need = gasLeft * S.price * 12n / 10n;
  const tbF = $('nd-facts'); tbF.textContent = '';
  const row = (k, v, note) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v; if (note) td.append(el('span', ' ' + note, 'muted')); tr.append(td); tbF.append(tr); };
  row('Chain', c.name + ' (' + c.chainId + ')', S.walletChain && S.walletChain !== c.chainId ? 'your wallet is on chain ' + S.walletChain : '');
  row('Deployer of record', link(S.M.deployer, c.explorer + '/address/' + S.M.deployer), 'bankon.eth' + (S.signerCode && S.signerCode.length > 2 ? '; it has delegated code on this chain (EIP-7702)' : ''));
  row('Connected', S.account ? S.account : 'no wallet', S.account ? (same(S.account, S.M.deployer) ? 'is bankon.eth' : 'is not bankon.eth: it can sign the "anyone" steps only') : '');
  row('Gas price now', S.price ? coin(S.price * 1000000n, 8) + ' per million gas' : 'not read');
  row('Still to pay, about', coin(need, 5), '= gas left (' + gasLeft.toLocaleString('en-US') + ') at the price now, plus a fifth');
  if (S.balance !== null) row(S.account ? 'Wallet holds' : 'bankon.eth holds', coin(S.balance, 5), S.balance < need ? 'less than what is still to pay' : '');
  if (c.launch) row('The Agency\'s launch', c.launch.agenciesPerDay + ' agencies a day, ' + c.launch.seatCap + ' agents each', 'fee priced at no less than ' + coin(BigInt(c.launch.gasPriceFloorWei) * 10n ** BigInt(18 - c.evmDecimals) * 1000000n, 8) + ' per million gas');
  tag('nd-chain-state', 'read ' + utc(S.now), 'ok');
  tag('nd-proof-state', S.verified[key()] === true ? 'verified' : S.verified[key()] === false ? 'failed' : 'not verified', S.verified[key()] === true ? 'ok' : S.verified[key()] === false ? 'bad' : '');
  const n = S.next, go = $('nd-go');
  if (n < 0) { tag('nd-state', 'all ' + steps.length + ' signed', 'ok'); go.disabled = true; go.textContent = 'Nothing left to sign on ' + c.name + '. Next: explorer verification'; return; }
  tag('nd-state', n + ' of ' + steps.length + ' done', n ? 'warn' : '');
  const s = steps[n], st = S.st[n];
  let block = '';
  if (st.k === 'unread') block = 'Step ' + s.n + ' could not be read from the chain';
  else if (S.verified[key()] !== true) block = 'Verify the list first (section 2)';
  else if (!S.account) block = 'Connect a wallet to sign step ' + s.n;
  else if (S.walletChain !== c.chainId) block = 'Switch your wallet to ' + c.name;
  else if (s.signer === 'owner' && !same(S.account, S.M.deployer)) block = 'Step ' + s.n + ' is signed by bankon.eth only';
  const canSwitch = S.verified[key()] === true && S.account && S.walletChain !== c.chainId && st.k !== 'unread';
  go.disabled = !!block && !canSwitch; go.dataset.switch = canSwitch ? '1' : '';
  go.textContent = block || (S.armed === n ? 'Sign step ' + s.n + ' on ' + c.name + ' now' : 'Step ' + s.n + ': ' + s.what.split(' (')[0].split(':')[0]);
}

async function act() {
  const c = S.chain, n = S.next; if (n < 0) return;
  if ($('nd-go').dataset.switch) {
    const id = '0x' + c.chainId.toString(16), to = () => window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
    try { await to(); } catch (e) { // 4902: the wallet does not know this chain (Injective, 0G, Hedera). Offer it, then switch
      if (!e || (e.code !== 4902 && !(e.data && e.data.originalError && e.data.originalError.code === 4902))) throw e;
      await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: c.name, rpcUrls: [c.rpc], blockExplorerUrls: [c.explorer], nativeCurrency: { name: c.coin, symbol: c.coin, decimals: 18 } }] });
      await to();
    }
    S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' })); return; }
  if (S.verified[key()] !== true) throw new Error('The list is not verified. Nothing was sent.');
  const s = c.steps[n];
  // asked again here, not only by the button: a deployment from any other signer lands at another address
  if (s.signer === 'owner' && !same(S.account, S.M.deployer)) throw new Error('Step ' + s.n + ' is signed by bankon.eth only. Nothing was sent.');
  if (!S.account || S.walletChain !== c.chainId) throw new Error('Connect a wallet on ' + c.name + ' first. Nothing was sent.');
  if (S.armed !== n) { S.armed = n; say('Armed: step ' + s.n + ' on ' + c.name + ' (' + s.undo.split('.')[0].split(':')[0].toLowerCase().replace(/^no$/, 'cannot be undone').replace(/^yes.*/, 'can be undone') + '). Press again to sign, or pick another chain to stand down.'); return; }
  S.armed = -1;
  if (s.source && s.source.via === 'create2') {
    const px = await S.pub.getCode({ address: S.M.create2 });
    if (!px || keccak256(px) !== S.M.create2CodeHash) throw new Error('The CREATE2 proxy on ' + c.name + ' is not the canonical one. Nothing was sent.');
  }
  if (same(s.to, S.M.factory)) { // a deployment: the factory is read again at the moment of signing
    const code = await S.pub.getCode({ address: S.M.factory });
    if (!code || keccak256(code) !== S.M.factoryCodeHash) throw new Error('The factory on ' + c.name + ' is not the canonical Create3d. Nothing was sent.');
  }
  const call = { account: S.account, to: s.to, data: s.data, value: BigInt(s.value) };
  say('Dry run of step ' + s.n + '…');
  try { await S.pub.call(call); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
  let gas = null; try { gas = await S.pub.estimateGas(call); } catch (e) { /* the wallet estimates */ }
  say('Confirm in your wallet: step ' + s.n + (gas ? ' (about ' + gas.toLocaleString('en-US') + ' gas)' : '') + '.');
  const tx = { from: S.account, to: s.to, data: s.data }; if (gas) tx.gas = '0x' + (gas * 12n / 10n).toString(16);
  const hash = await window.ethereum.request({ method: 'eth_sendTransaction', params: [tx] });
  say('Sent ' + short(hash) + '. Waiting for the chain…');
  const rc = await S.pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
  if (rc.status !== 'success') throw new Error('The transaction ' + hash + ' was reverted by the chain.');
  S.done = 'Step ' + s.n + ' is on ' + c.name + ': ' + hash + ' (block ' + rc.blockNumber + ', ' + rc.gasUsed.toLocaleString('en-US') + ' gas). Keep this line for the receipt.';
}
function guard(f) { return async () => { if (S.busy) return; S.busy = true; S.done = ''; let failed = false; try { await f(); } catch (e) { failed = true; S.armed = -1; say(e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : why(e), true); } S.busy = false; await read().catch(() => {}); if (!failed && S.done) say(S.done); }; }

function pick(id) {
  S.chain = S.chains.find((c) => c.chainId === id) || S.chains[0]; S.armed = -1; S.st = [];
  S.pub = createPublicClient({ transport: http((OVER.rpc && OVER.rpc[String(S.chain.chainId)]) || S.chain.rpc, { timeout: 30000 }) });
  const tb = $('nd-addr'); tb.textContent = '';
  Object.entries(S.chain.addresses).forEach(([k, a]) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); td.append(link(a, S.chain.explorer + '/address/' + a)); td.append(el('span', ' explorer verification: ' + S.chain.verify, 'muted')); tr.append(td); tb.append(tr); });
  $('nd-proof').textContent = ''; say('', false, 'nd-proof-msg'); say('');
}
function chooseList(name) {
  S.list = ['token', 'mind', 'scien'].includes(name) && S.M[name] ? name : 'suite'; $('nd-list').value = S.list;
  S.chains = S.list === 'suite' ? S.M.chains : S.M[S.list].chains;
  const sel = $('nd-chain'); sel.textContent = '';
  S.chains.forEach((c) => { const o = el('option', c.name + ' (' + c.steps.length + ' steps)'); o.value = c.chainId; sel.append(o); });
  drawReview();
}
/* ── 0. REVIEW: the files read before signing (review.json, deploy/publish_review.py) ── */
const R = { M: null };
function inline(parent, text) { // `code`, **bold**, [text](href) — built as nodes, never as HTML
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)\s]+\))/g; let at = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > at) parent.append(text.slice(at, m.index));
    const t = m[0];
    if (t[0] === '`') parent.append(el('code', t.slice(1, -1)));
    else if (t.startsWith('**')) parent.append(el('b', t.slice(2, -2)));
    else if (t[0] === '*') parent.append(el('i', t.slice(1, -1)));
    else { const k = t.indexOf(']('), href = t.slice(k + 2, -1), name = t.slice(1, k);
      if (/^https:\/\//.test(href)) parent.append(link(name, href));
      else { const f = Object.keys(R.M.files).find((n) => href.endsWith(R.M.files[n].path.split('/').pop()));
        if (f) { const a = el('a', name); a.href = '#'; a.addEventListener('click', (e) => { e.preventDefault(); openDoc(f); }); parent.append(a); } else parent.append(el('code', name)); } }
    at = m.index + t.length;
  }
  if (at < text.length) parent.append(text.slice(at));
}
function markdown(text) {
  const out = document.createDocumentFragment(), L = text.split('\n'); let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; out.append(el('pre', b.join('\n'), 'mono')); continue; }
    const h = /^(#{1,4})\s+(.*)/.exec(l);
    if (h) { const e = el('h' + Math.min(6, h[1].length + 2)); inline(e, h[2]); out.append(e); i++; continue; }
    if (/^\|/.test(l)) { const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++]);
      const tb = el('table', undefined, 'data'), cells = (r) => r.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      rows.forEach((r, k) => { if (k === 1 && /^[\s|:-]+$/.test(r)) return; const tr = el('tr'); cells(r).forEach((c) => { const td = el(k === 0 ? 'th' : 'td'); inline(td, c); tr.append(td); }); tb.append(tr); });
      const w = el('div', undefined, 'table'); w.append(tb); out.append(w); continue; }
    if (/^\s*[-*]\s+/.test(l)) { const ul = el('ul'); while (i < L.length && /^\s*[-*]\s+/.test(L[i])) { let t = L[i++].replace(/^\s*[-*]\s+/, ''); while (i < L.length && /^\s{2,}\S/.test(L[i]) && !/^\s*[-*]\s+/.test(L[i])) t += ' ' + L[i++].trim(); const li = el('li'); inline(li, t); ul.append(li); } out.append(ul); continue; }
    if (/^ {4}\S/.test(l)) { const b = []; while (i < L.length && /^ {4}/.test(L[i])) b.push(L[i++].slice(4)); out.append(el('pre', b.join('\n'), 'mono')); continue; }
    if (!l.trim()) { i++; continue; }
    const b = [l]; i++; while (i < L.length && L[i].trim() && !/^(#|```|\||\s*[-*]\s|    \S)/.test(L[i])) b.push(L[i++]);
    const p = el('p'); inline(p, b.join(' ')); out.append(p);
  }
  return out;
}
function openDoc(name) {
  const f = R.M.files[name]; if (!f) return;
  $('rv-doc-title').textContent = name; $('rv-doc-meta').textContent = f.path + ' · ' + f.lines + ' lines · sha256 ' + f.sha256;
  const body = $('rv-doc-body'); body.textContent = '';
  if (/\.md$/.test(name)) body.append(markdown(f.text));
  else { const pre = el('pre', undefined, 'mono'); pre.style.cssText = 'max-height:75vh;overflow:auto;font-size:.8rem;line-height:1.35';
    const w = String(f.lines + 1).length; pre.textContent = f.text.split('\n').map((t, k) => String(k + 1).padStart(w) + '  ' + t).join('\n'); body.append(pre); }
  $('rv-doc').hidden = false; $('rv-doc').scrollIntoView({ behavior: 'smooth' });
}
function drawReview() {
  if (!R.M) return;
  const g = R.M[S.list], tb = $('rv-files'); tb.textContent = '';
  g.files.forEach((n) => { const f = R.M.files[n], tr = el('tr'), td = el('td'), a = el('a', n, 'mono'); a.href = '#'; a.addEventListener('click', (e) => { e.preventDefault(); openDoc(n); });
    td.append(a); tr.append(td, el('td', f.what), el('td', String(f.lines)), el('td', f.sha256.slice(0, 16) + '…', 'mono')); tb.append(tr); });
  const ts = $('rv-salts'); ts.textContent = '';
  g.salts.forEach((r) => { const tr = el('tr'), st = el('td'), oc = el('td');
    st.append(el('span', r.state, 'tag ' + (r.state === 'chosen' ? 'ok' : 'warn'))); if (r.chosenAt) st.append(el('div', r.chosenAt + (r.shape ? ' · ' + r.shape : ''), 'muted'));
    if (r.record) st.append(el('div', r.record, 'muted mono'));
    if (r.candidates.length) r.candidates.forEach((c) => oc.append(el('div', c.label + ' → ' + c.address, 'mono'))); else oc.append(el('span', r.state === 'chosen' ? 'none: the choice is made' : 'none listed', 'muted'));
    tr.append(el('td', r.contract), el('td', r.label, 'mono'), el('td', r.address, 'mono'), st, oc); ts.append(tr); });
  $('rv-note').textContent = g.note || '';
  const gd = $('rv-grind'); gd.textContent = '';
  R.M.grinders.forEach((x) => { const d = el('div'); d.style.marginTop = '.6rem'; d.append(el('b', x.name)); const p = el('p', x.what, 'muted'); d.append(p, el('p', 'Found here: ' + x.used, 'muted'), el('pre', x.run, 'mono')); gd.append(d); });
  gd.append(el('p', 'Check any label against the live factory before choosing it:', 'muted'), el('pre', R.M.check, 'mono'));
  if (S.list === 'token') gd.append(el('p', 'BANKON PYTHAI: an address beginning 0x111111 turns up about once a minute on four cores. More 1s in all cost more: 12 about 1 in 57 such addresses, 13 about 1 in 223, 14 about 1 in 1,030. A new label means a new address, so the config, the list and the rehearsal are redone.', 'muted'));
}
async function startReview() {
  try {
    R.M = await (await (window.overlordGet ? window.overlordGet('review.json') : fetch('review.json', { cache: 'no-store' }))).json();
    $('rv-commit').textContent = R.M.commit || '?'; tag('rv-state', 'ready', 'ok'); drawReview();
  } catch (e) { tag('rv-state', 'not loaded', 'bad'); $('rv-note').textContent = 'The review files could not be loaded: ' + why(e); }
  $('rv-doc-close').addEventListener('click', () => { $('rv-doc').hidden = true; });
}

async function start() {
  S.M = await (await (window.overlordGet ? window.overlordGet('inft.json') : fetch('inft.json', { cache: 'no-store' }))).json();
  $('nd-date').textContent = S.M.measured.date;
  const q = new URLSearchParams(location.search), sel = $('nd-chain');
  for (const t of ['token', 'mind', 'scien']) if (!S.M[t]) $('nd-list').querySelector('[value=' + t + ']').disabled = true;
  chooseList(q.get('list'));
  const want = Number(q.get('chain')); if (S.chains.some((c) => c.chainId === want)) sel.value = want;
  pick(Number(sel.value));
  sel.addEventListener('change', guard(async () => { pick(Number(sel.value)); }));
  $('nd-list').addEventListener('change', guard(async () => { chooseList($('nd-list').value); pick(Number(sel.value)); }));
  $('nd-read').addEventListener('click', guard(async () => {}));
  $('nd-verify').addEventListener('click', guard(verify));
  $('nd-go').addEventListener('click', guard(act));
  $('nd-connect').addEventListener('click', guard(async () => {
    if (!window.ethereum) throw new Error('No wallet found in this browser.');
    const a = await window.ethereum.request({ method: 'eth_requestAccounts' });
    S.account = getAddress(a[0]); S.walletChain = Number(await window.ethereum.request({ method: 'eth_chainId' }));
    $('nd-connect').textContent = 'Connected: ' + short(S.account);
  }));
  if (window.ethereum && window.ethereum.on) {
    window.ethereum.on('chainChanged', (h) => { S.walletChain = Number(h); S.armed = -1; read().catch(() => {}); });
    window.ethereum.on('accountsChanged', (a) => { S.account = a[0] ? getAddress(a[0]) : null; S.armed = -1; read().catch(() => {}); });
  }
  await read();
}
startReview();
S.meta = META.mountRecords({ S, $, el, link, short, same, why });
start().catch((e) => { tag('nd-state', 'not loaded', 'bad'); say('The deployment record could not be loaded: ' + why(e), true); });
