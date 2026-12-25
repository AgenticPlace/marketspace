<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/launch.js: the OVERLORD's mainnet launch in three buttons. New work, 2026-12-15.
 *   1 Check    proves the list against itself and the chain; nothing is signed
 *   2 Deploy   walks every transaction up to, and not including, the one that opens public minting
 *   3 Open     that one transaction, once the chain shows everything in place and the sources are verified
 * The transactions are not built here: inft.json (deploy/publish_inft.py) and mindx.json (deploy/publish_mindx.py) are the
 * rehearsed lists. Proofs, reads and sending are deploy-core.js, shared with inft.js. Progress is always read from the
 * chain, so a closed tab resumes where the chain is. Fork test: localStorage.overlordDeploy = {"rpc":{"8453":"http://…"}}. */
import { createPublicClient, http, formatUnits, getAddress, encodeFunctionData, decodeFunctionResult, keccak256, pad, parseAbi, toHex } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';
const gated = async (name) => import(URL.createObjectURL(new Blob([await (await window.overlordGet(name)).text()], { type: 'text/javascript' })));
const CORE = window.overlordGet ? await gated('deploy-core.js') : await import('./deploy-core.js');
const { same, short, why } = CORE;
const load = async (name) => (await (window.overlordGet ? window.overlordGet(name) : fetch(name, { cache: 'no-store' }))).json();

const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordDeploy') || '{}'); } catch (e) { return {}; } })();
const SOURCIFY = OVER.sourcify || 'https://sourcify.dev/server';
const DELEGATOR = '0xef010063c0c19a282a1b52b07dd5a65b58948a07dae32b'; // EIP7702StatelessDeleGator (MetaMask), checked in DeltaVerse 2026-12-01
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el('a', text, 'mono'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const tag = (id, text, cls) => { $(id).textContent = text; $(id).className = 'tag ' + (cls || ''); };
const say = (text, bad) => { $('ln-msg').textContent = text || ''; $('ln-msg').className = bad ? 'bad' : 'muted'; };
const num = (n) => Number(n).toLocaleString('en-US');
const coin = (wei, c, dp = 6) => { const [a, b = ''] = formatUnits(wei, 18).split('.'); const f = b.slice(0, dp).replace(/0+$/, ''); return (f ? a + '.' + f : b.replace(/0/g, '') && a === '0' ? 'under 0.' + '0'.repeat(dp - 1) + '1' : a) + ' ' + c.coin; };
const ERC8004 = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432'; // the standard's own identity registry, one address on every mainnet that has it; not ours
const OPENS = new Set(['open-agency', 'open']);
const ABI = parseAbi(['function ownerOf(uint256) view returns (address)', 'function feeRecipient() view returns (address)', 'function paused() view returns (bool)', 'function oracle() view returns (address)', 'function treasury() view returns (address)', 'function platform() view returns (address)', 'function thot() view returns (address)', 'function hasRole(bytes32,address) view returns (bool)', 'function findOwner(string) view returns (address)', 'function getVersion() view returns (string)']);

const S = { targets: [], t: null, account: null, busy: false, done: [], checked: null, facts: {}, ready: null, run: 0, log: [], rec: {} };

/* ── what can be launched ── */
function targets(I, N) {
  const suite = (id) => { const c = I.chains.find((x) => x.chainId === id); return { id: 'suite:' + id, kind: 'suite', title: 'iNFT, dNFT, THOT and Agency', who: 'bankon.eth', L: I, c, verify: c.addresses }; };
  const one = (k, title) => { const c = I[k].chains[0]; return { id: k + ':' + c.chainId, kind: 'token', title, who: 'bankon.eth', L: I, c, verify: c.addresses, token: k }; };
  const names = { id: 'names:1', kind: 'names', title: 'yourname.mindx.eth', who: 'mindx.eth', c: N, N, verify: { SovereignNames: N.registrar },
    L: { deployer: N.deployer, factory: N.create3d, factoryCodeHash: N.create3dCodeHash } };
  return [suite(8453), names, one('token', 'BANKON PYTHAI token'), one('mind', 'MASTERMIND token (MIND)'), suite(1), suite(16661), suite(295)];
}
const locker = (t) => t.c.steps.find((s) => s.id === 'lock'); // after opening: what cannot be undone comes last
const pre = (t) => t.c.steps.filter((s) => !OPENS.has(s.id) && s.id !== 'lock');
const opener = (t) => t.c.steps.find((s) => OPENS.has(s.id));
/* who signs a step: its own account when it names one, else the list's. A names launch has two, in two wallets. */
const by = (t, s) => (s && s.from) || t.L.deployer;
const signers = (t) => t.c.steps.map((s) => by(t, s)).filter((a, i, all) => all.findIndex((x) => same(x, a)) === i);
const who = (t, a) => (t.N && same(a, t.N.holder) ? 'mindx.eth' : 'bankon.eth');
const upNext = (t, list = pre(t)) => list.find((s) => S.done[s.n - 1] !== true);
function client(c) { const own = OVER.rpc && OVER.rpc[String(c.chainId)]; return createPublicClient({ transport: http(own || c.rpc, { timeout: 30000, retryCount: 4, retryDelay: 400 }) }); }

/* ── what is accepted: shown in full, ticked one by one, kept in the receipt ── */
function decisions(t) {
  const c = t.c, out = [['audit', 'No outside audit has been done. I accept that.']];
  if (t.kind === 'suite') {
    const floor = coin(BigInt(c.launch.gasPriceFloorWei) * 10n ** BigInt(18 - c.evmDecimals) * 1000000n, c, 9);
    out.push(['addresses', 'These addresses are final. Six were picked by the salt search and THlNK has a plain one; I did not choose those seven.'],
      ['launch', 'The Agency opens at ' + c.launch.agenciesPerDay + ' agencies a day and ' + c.launch.seatCap + ' agents each. I can raise both later, never lower them; pausing is the brake. The fee follows the gas price and is never worked out on a gas price below ' + floor + ' per million gas. That last figure is permanent.'],
      ['thot', 'On every paid move of a THOT or a THlNK, bankon.eth is owed the φ fee on the gas: the golden ratio\'s digits one decimal place after the first digit of the gas cost. 0.001 ' + c.coin + ' of gas adds 0.000161803398874989. Whoever pays the gas pays it. It takes nothing from the sale price, and is never worked out on a gas price below the figure above. I can change who is paid, never the rule. Evolutions, attributes and THlNK are tied to this THOT contract for good.'],
      ['canonical', 'savante, jaimla and luvai are minted to bankon.eth as tokens 1, 2 and 3, transferable, with no record yet.']);
  }
  if (t.kind === 'names') out.push(['prices', 'Prices are ' + t.N.pricesEth.join(', ') + ' ETH for names of 1 to 3, 4, 5, 6, 7, 8, 9, 10, and 11 or more characters. I can change them later.'],
    ['payee', 'Payments stay in the minter until they are redeemed, to ' + t.N.payee + ' (' + who(t, t.N.payee) + ') and nowhere else. mindx.eth can change that address at any time.'],
    ['two', 'The mindx.eth wallet signs everything here: it deploys the minter, runs it, is paid by it, can mint names itself, and can stop it at any time. bankon.eth has no part in it. Nobody gets a right over all names to remove, redirect or upgrade them.'],
    ['sovereign', 'The holder of mindx.eth can remove an ordinary name. Its owner can pay the φ fee, ' + t.N.sovereignFeeEth + ' ETH, to end that for good. This is sold only after the last transaction, which locks mindx.eth to this registry and cannot be undone while mindx.eth stays registered. I sign that one separately, after opening.']);
  if (t.kind === 'token') { out.push(['supply', 'The whole supply is minted once to bankon.eth, on Ethereum only. It cannot be repeated or changed.']);
    out.push(['address', 'The address ' + Object.values(c.addresses)[0] + ' is final' + (t.token === 'mind' ? '. It is the salt search\'s pick, not one I chose' : '') + '.']); }
  for (const [i, a] of signers(t).entries()) if (S.facts.who && same((S.facts.who[a] || {}).code, DELEGATOR)) out.push([i ? 'delegate-' + i : 'delegate', who(t, a).replace('the ', 'The ') + ' has MetaMask\'s smart-account code on ' + c.name + '. Whoever controls that code can act as the owner of these contracts.']);
  return out;
}

/* ── kept in this browser, per launch; a test keeps its own ── */
const key = () => 'overlordLaunch:' + (OVER.rpc ? 'test:' : '') + S.t.id;
function book() { try { return { accepted: {}, txs: [], pending: null, ...JSON.parse(localStorage.getItem(key()) || '{}') }; } catch (e) { return { accepted: {}, txs: [], pending: null }; } }
function keep(f) { const b = book(); f(b); localStorage.setItem(key(), JSON.stringify(b)); return b; }
const accepted = () => { const b = book(); return decisions(S.t).every(([id, text]) => b.accepted[id] && b.accepted[id].text === text); };

/* ── reading the chain ── */
const ask = async (pub, to, functionName, args = []) => decodeFunctionResult({ abi: ABI, functionName, data: (await pub.call({ to, data: encodeFunctionData({ abi: ABI, functionName, args }) })).data });
async function readSteps(t, pub) { // a few at a time: public nodes refuse bursts
  const out = []; for (let i = 0; i < t.c.steps.length; i += 4) out.push(...await Promise.all(t.c.steps.slice(i, i + 4).map((s) => CORE.check(pub, s.check)))); return out;
}
async function read() {
  const t = S.t, run = ++S.run, pub = client(t.c); tag('ln-state', 'reading');
  const [done, price, accounts, erc8004] = await Promise.all([readSteps(t, pub), pub.getGasPrice().catch(() => null), Promise.all(signers(t).map(async (a) => [a, { balance: await pub.getBalance({ address: a }).catch(() => null), code: await pub.getCode({ address: a }).then((x) => x || '0x', () => null) }])),
    t.kind === 'suite' ? pub.getCode({ address: ERC8004 }).then((x) => (x && x !== '0x' ? ask(pub, ERC8004, 'getVersion').catch(() => '') : false), () => null) : undefined]);
  if (run !== S.run) return; // another launch was chosen meanwhile
  S.done = done; S.facts = { price, who: Object.fromEntries(accounts), erc8004 };
  S.ready = pre(t).every((s) => done[s.n - 1] === true) ? await readiness(t, pub) : null;
  if (run === S.run) { draw(); history(t).catch(() => {}); }
}
/** is the source public? true, false, or null when Sourcify did not answer */
async function published(c, a) {
  const r = await fetch(SOURCIFY + '/v2/contract/' + c.chainId + '/' + a); if (r.status === 404) return false; if (!r.ok) return null;
  return /match/.test((await r.json()).match || '');
}
const MINTED = keccak256(new TextEncoder().encode('Minted(string,address,address,address,uint256,uint256,uint64)'));
/** has this account minted a name through the minter? Read from its events, newest first */
async function minted(pub, minter, sender, since) {
  const tip = await pub.getBlockNumber(), start = since ? BigInt(since) : tip > 9900n ? tip - 9900n : 0n;
  for (let to = tip, i = 0; to >= start && i < 60; i++) { const a = to > 9900n ? to - 9900n : 0n, from = a > start ? a : start;
    const l = await pub.request({ method: 'eth_getLogs', params: [{ address: minter, topics: [MINTED, null, pad(sender).toLowerCase()], fromBlock: toHex(from), toBlock: toHex(to) }] }); if (l.length) return true;
    if (from === 0n) break; to = from - 1n; }
  return false;
}
/** everything that must hold before public minting opens: [what, true | false | null, note] */
async function readiness(t, pub) {
  const A = t.c.addresses, rows = [], OV = t.L.deployer, row = async (what, f, note) => rows.push([what, await f().catch(() => null), note || '']);
  if (t.kind === 'suite') {
    for (const [i, n] of ['savante', 'jaimla', 'luvai'].entries()) await row('Token ' + (i + 1) + ', ' + n + ', is held by bankon.eth', async () => same(await ask(pub, A.iNFT_7857, 'ownerOf', [BigInt(i + 1)]), OV));
    await row('bankon.eth is the admin of the iNFT, the Agency and THOT', async () => (await Promise.all([A.iNFT_7857, A.Agency, A.THOT_v3].map((a) => ask(pub, a, 'hasRole', ['0x' + '00'.repeat(32), OV])))).every(Boolean));
    await row('THOT owes the φ fee to bankon.eth', async () => same(await ask(pub, A.THOT_v3, 'platform'), OV));
    await row('THlNK reads this THOT', async () => same(await ask(pub, A.THlNK, 'thot'), A.THOT_v3));
    await row('The Agency pays its fee to bankon.eth', async () => same(await ask(pub, A.Agency, 'feeRecipient'), OV));
    await row('The iNFT\'s treasury is bankon.eth', async () => same(await ask(pub, A.iNFT_7857, 'treasury'), OV));
    await row('The iNFT\'s oracle is the kairos-oracle', async () => same(await ask(pub, A.iNFT_7857, 'oracle'), t.L.oracle));
    await row('Nothing is paused', async () => !(await ask(pub, A.Agency, 'paused')) && !(await ask(pub, A.iNFT_7857, 'paused')));
  }
  if (t.kind === 'names') await row('mindx.eth is still held by ' + short(t.N.holder), async () => same(await ask(pub, t.N.ethRegistry, 'findOwner', [t.N.label]), t.N.holder));
  if (t.kind === 'names') await row('mindx.eth has minted a name itself', () => minted(pub, t.N.registrar, t.N.holder, (book().txs.find((x) => x.id === 'registrar') || {}).block), 'On the mindX names page, signed in as mindx.eth. Public minting waits for it');
  for (const [name, a] of Object.entries(t.verify)) await row('Source of ' + name + ' is published', () => published(t.c, a), 'Sourcify');
  return rows;
}
async function overview() { // one quiet pass: is each launch untouched, started or open?
  for (const t of S.targets) { const pub = client(t.c), dep = t.c.steps.filter((s) => s.at), o = opener(t);
    const [first, last, open] = await Promise.all([CORE.check(pub, dep[0].check), CORE.check(pub, pre(t)[pre(t).length - 1].check), o ? CORE.check(pub, o.check) : false]);
    t.now = open ? ['open', 'ok'] : last ? [o ? 'deployed, not open' : 'deployed', o ? 'warn' : 'ok'] : first ? ['started', 'warn'] : first === false ? ['not started', ''] : ['not read', 'bad']; drawOrder(); }
}

/* ── drawing ── */
function drawOrder() {
  const tb = $('ln-order'); tb.textContent = '';
  S.targets.forEach((t, i) => { const tr = el('tr', undefined, t === S.t ? 'on' : ''), st = el('td'), go = el('td'), b = el('button', t === S.t ? 'Chosen' : 'Choose', 'cta alt');
    b.type = 'button'; b.disabled = S.busy || t === S.t; b.addEventListener('click', () => choose(t.id));
    st.append(el('span', t.now ? t.now[0] : '…', 'tag ' + (t.now ? t.now[1] : ''))); if (t.handoff) st.append(' ', el('span', '✓ handoff', 'tag ok')); go.append(b);
    tr.append(el('td', String(i + 1)), el('td', t.title), el('td', t.c.name), el('td', t.who), st, go); tb.append(tr); });
}
function needed(a) { const t = S.t, left = t.c.steps.filter((s) => S.done[s.n - 1] !== true && same(by(t, s), a)); return S.facts.price === null || S.facts.price === undefined ? null : left.reduce((a, s) => a + BigInt(s.gas), 0n) * S.facts.price * 12n / 10n; }
function draw() {
  const t = S.t, c = t.c, p = pre(t), o = opener(t), left = p.filter((s) => S.done[s.n - 1] !== true).length, isOpen = !!o && S.done[o.n - 1] === true, b = book();
  drawOrder(); $('ln-title').textContent = t.title + ' on ' + c.name;
  tag('ln-state', isOpen ? 'open' : !left ? (o ? 'deployed, not open' : 'deployed') : (p.length - left) + ' of ' + p.length + ' deployed', isOpen || (!left && !o) ? 'ok' : left === p.length ? '' : 'warn');
  // facts
  const f = $('ln-facts'); f.textContent = '';
  const row = (k, v, note, bad) => { const tr = el('tr'), td = el('td'); td.append(v); if (note) td.append(' ', el('span', note, bad ? 'bad' : 'muted')); tr.append(el('td', k), td); f.append(tr); };
  const turn = by(t, upNext(t, c.steps)), many = signers(t).length > 1;
  for (const a of signers(t)) { const need = needed(a), has = (S.facts.who[a] || {}).balance, n = c.steps.filter((s) => same(by(t, s), a)).map((s) => s.n);
    row('Signed by', link(a, c.explorer + '/address/' + a), who(t, a) + (many ? ', ' + (n.length === 1 ? 'transaction ' : 'transactions ') + n.join(', ') : ''));
    row('Holds', has === null || has === undefined ? 'not read' : coin(has, c), need !== null && has !== null && has !== undefined && has < need ? 'less than what is left to pay' : '', true);
    row('Left to pay, about', need === null ? 'not read' : coin(need, c), 'at the gas price now, plus a fifth'); }
  row('Your wallet', S.account || 'not connected', S.account && !same(S.account, turn) ? 'the next transaction is signed by ' + who(t, turn) + ': switch accounts' : '', true);
  Object.entries(c.addresses || { Registry: t.N.registry, Registrar: t.N.registrar }).forEach(([k, a]) => row(k, link(a, c.explorer + '/address/' + a)));
  if (S.facts.erc8004 !== undefined) row('ERC-8004 registry', S.facts.erc8004 === false ? 'not on ' + c.name : link(ERC8004, c.explorer + '/address/' + ERC8004),
    S.facts.erc8004 === false ? 'agents made here cannot register until it is' : S.facts.erc8004 === null ? 'not read' : 'already there, version ' + S.facts.erc8004 + '. Not ours and not deployed here: an agent registers in it after it is made', S.facts.erc8004 === null);
  // steps
  const tb = $('ln-steps'); tb.textContent = ''; const next = c.steps.find((s) => S.done[s.n - 1] !== true);
  c.steps.forEach((s) => { const tr = el('tr'), st = el('td'), d = S.done[s.n - 1], x = b.txs.find((y) => y.id === s.id);
    st.append(el('span', d === true ? 'done' : d === null ? 'not read' : s === next ? 'next' : 'waits', 'tag ' + (d === true ? 'ok' : d === null ? 'bad' : s === next ? 'warn' : '')));
    if (x) st.append(' ', link(short(x.hash), c.explorer + '/tx/' + x.hash));
    tr.append(el('td', String(s.n)), el('td', s.what.charAt(0).toUpperCase() + s.what.slice(1) + (many ? '. Signed by ' + who(t, by(t, s)) : '')), el('td', num(s.gas)), el('td', s.undo), st); tb.append(tr); });
  // what is accepted
  $('ln-accept-box').hidden = !left; const ac = $('ln-accept'); ac.textContent = '';
  decisions(t).forEach(([id, text]) => { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.id = 'ln-ok-' + id; i.disabled = S.busy; i.checked = !!(b.accepted[id] && b.accepted[id].text === text);
    i.addEventListener('change', () => { keep((k) => { if (i.checked) k.accepted[id] = { text, at: new Date().toISOString() }; else delete k.accepted[id]; }); buttons(); }); l.append(i, text); ac.append(l); });
  // before it can open
  $('ln-ready-box').hidden = !S.ready || isOpen; $('ln-ready').textContent = '';
  (S.ready || []).forEach(([what, ok, note]) => { const tr = el('tr'), td = el('td'); td.append(el('span', ok === true ? 'yes' : ok === null ? 'not read' : 'not yet', 'tag ' + (ok === true ? 'ok' : ok === null ? 'bad' : 'warn'))); tr.append(el('td', what), el('td', note, 'muted'), td); $('ln-ready').append(tr); });
  drawLog(); drawRecord(); buttons();
}
function buttons() {
  const t = S.t, p = pre(t), o = opener(t), left = p.filter((s) => S.done[s.n - 1] !== true).length, isOpen = !!o && S.done[o.n - 1] === true, ready = !!S.ready && S.ready.every((r) => r[1] === true), pass = S.checked === t.id;
  const set = (n, on, text) => { const x = $('ln-' + n); x.disabled = S.busy || !on; x.textContent = n + ' · ' + text; $('ln-a' + n).className = on && !S.busy ? 'on' : ''; };
  set(1, true, pass ? 'Checked' : 'Check');
  set(2, left > 0 && pass && accepted(), !left ? 'Deployed' : left < p.length ? 'Deploy, ' + left + ' left' : 'Deploy, ' + left + ' transactions');
  set(3, !!o && !isOpen && !left && ready && pass, isOpen ? 'Open' : 'Open to the public');
  const k = locker(t), lockLeft = !!k && isOpen && S.done[k.n - 1] !== true;
  if (lockLeft) set(3, pass, 'Lock mindx.eth');
  $('ln-a3').hidden = !o;
  $('ln-2-what').textContent = !left ? 'Everything is on ' + t.c.name + '.' : !pass ? 'Press Check first.' : !accepted() ? 'Tick each line below first.' : (signers(t).length > 1 ? 'Now: ' + who(t, by(t, upNext(t))) + '. ' : '') + 'One wallet confirmation each.' + (o ? ' Stops before public minting.' : '');
  if (o) $('ln-3-what').textContent = lockLeft ? 'Anyone can mint. To sell sovereign names, mindx.eth signs one more. It cannot be undone.' : isOpen ? 'Anyone can mint.' + (k ? ' Names can be made sovereign.' : '') : left ? 'Waits until everything is deployed.' : !ready ? 'Waits for the list below.' : !pass ? 'Press Check first.' : 'One transaction. Anyone can mint after it.';
  $('ln-again').disabled = S.busy;
}

/* ── 1 CHECK ── */
async function connect() {
  if (!window.ethereum) throw new Error('No wallet was found in this browser.');
  const a = await window.ethereum.request({ method: 'eth_requestAccounts' }); S.account = a && a[0] ? getAddress(a[0]) : null;
}
async function prove(t, pub) {
  const faults = [];
  for (const s of t.c.steps.filter((x) => x.source)) CORE.faultsOf(t.L, s).forEach((b) => faults.push(s.id + ': ' + b));
  const ch = await CORE.chainFaults(t.L, t.c, pub); faults.push(...ch.faults);
  for (const s of t.c.steps) { // a deployment another factory makes: ask that factory where it would land
    if (!s.returns || S.done[s.n - 1] === true) continue;
    const out = await pub.call({ account: by(t, s), to: s.to, data: s.data }).catch(() => null);
    if (!out || !same(out.data, s.returns)) faults.push(s.id + ': its factory does not answer with the address shown');
  }
  if (S.done.some((d) => d === null)) faults.push('some steps could not be read from the chain');
  if (t.kind === 'names' && !same(await ask(pub, t.N.ethRegistry, 'findOwner', [t.N.label]).catch(() => null), t.N.holder)) faults.push('mindx.eth is not held by the planned account');
  for (const a of signers(t)) { const name = signers(t).length > 1 ? who(t, a) : 'the signer', { code, balance } = S.facts.who[a], need = needed(a);
    if (code === null) faults.push(name + ': the account could not be read');
    else if (code !== '0x' && !same(code, DELEGATOR)) faults.push(name + ' has unknown code on this chain (' + short(code) + ')');
    if (need === null || balance === null) faults.push('the gas price or the balance of ' + name + ' could not be read');
    else if (balance < need) faults.push(name + ' holds ' + coin(balance, t.c) + ' and needs about ' + coin(need, t.c)); }
  return { faults, notes: ch.notes };
}
async function checkAll() {
  const t = S.t; S.checked = null; say('Checking…'); let wallet = '', on = true;
  try { await connect(); } catch (e) { on = false; wallet = 'No wallet is connected yet.'; }
  await read(); const turn = by(t, upNext(t, t.c.steps)); if (on && !same(S.account, turn)) wallet = 'Your wallet is on ' + short(S.account || '0x0000000000') + '. Switch to ' + short(turn) + ' (' + who(t, turn) + ') before signing.';
  const r = await prove(t, client(t.c));
  if (r.faults.length) throw new Error('Not passed: ' + r.faults.join('; ') + '. Nothing can be signed.');
  S.checked = t.id; return 'Passed. ' + r.notes.join(' ') + (wallet ? ' ' + wallet : '');
}

/* ── 2 DEPLOY and 3 OPEN ── */
async function signer(t, s) { // the wallet itself, asked again before every transaction
  const a = (await window.ethereum.request({ method: 'eth_accounts' }))[0]; S.account = a ? getAddress(a) : null;
  if (!same(a, by(t, s))) throw new Error('Your wallet is not on ' + by(t, s) + ' (' + who(t, by(t, s)) + '). Nothing was sent.');
  if (Number(await window.ethereum.request({ method: 'eth_chainId' })) !== t.c.chainId) throw new Error('Your wallet is not on ' + t.c.name + '. Nothing was sent.');
}
/** ready to sign the first of these steps that is not done: the launch is checked, nothing is in flight, the wallet is its signer */
async function arm(t, pub, list) {
  if (S.checked !== t.id) throw new Error('Press Check first. Nothing was sent.');
  await connect(); await CORE.onChain(window.ethereum, t.c);
  const b = book(); // a transaction sent before the page was closed
  if (b.pending) {
    say('Waiting for the transaction sent earlier, ' + short(b.pending.hash) + '…');
    const known = await pub.getTransaction({ hash: b.pending.hash }).catch(() => null), s = t.c.steps.find((x) => x.id === b.pending.id);
    if (known) record(t, s, await CORE.mined(pub, b.pending.hash).catch((e) => { if (/reverted by the chain/.test(e.message)) keep((k) => { k.pending = null; }); throw e; }));
    else { await idle(t, pub, by(t, s)); keep((k) => { k.pending = null; }); }
  }
  await read(); const s = upNext(t, list); if (s) { await signer(t, s); await idle(t, pub, by(t, s)); }
}
async function idle(t, pub, a) {
  const [sent, mined] = await Promise.all(['pending', 'latest'].map((blockTag) => pub.getTransactionCount({ address: a, blockTag })));
  if (sent > mined) throw new Error('This wallet has a transaction still waiting on ' + t.c.name + '. Let it finish, or cancel it in the wallet, then press again.');
}
function record(t, s, rc) {
  keep((k) => { k.pending = null; k.txs = k.txs.filter((x) => x.id !== s.id); k.txs.push({ n: s.n, id: s.id, hash: rc.transactionHash, block: String(rc.blockNumber), gasUsed: String(rc.gasUsed), gasPrice: String(rc.effectiveGasPrice || 0), at: new Date().toISOString() }); });
  if (!S.log.includes(s.id)) S.log.push(s.id); drawLog(); history(t).catch(() => {});
}
async function one(t, s, pub, label) {
  const rc = await CORE.send({ L: t.L, c: t.c, s, pub, eth: window.ethereum, account: getAddress(by(t, s)), retry: 30000, before: () => signer(t, s), on: (k, x) => {
    if (k === 'dry') say(label + ': trying it without sending…');
    if (k === 'sign') say(label + ': confirm in your wallet. ' + s.what.charAt(0).toUpperCase() + s.what.slice(1) + '.');
    if (k === 'sent') { keep((b) => { b.pending = { id: s.id, hash: x }; }); drawLog(); say(label + ': sent, waiting for ' + t.c.name + '…'); }
  } }).catch((e) => { if (/reverted by the chain/.test(e.message)) keep((b) => { b.pending = null; }); throw e; });
  record(t, s, rc);
  if (!await CORE.settled(pub, s.check)) throw new Error('Transaction ' + s.n + ' went through, but the chain does not show its result yet. Press Check, then go on.');
}
async function deploy() {
  const t = S.t, pub = client(t.c), p = pre(t);
  if (!accepted()) throw new Error('Tick each line first. Nothing was sent.');
  await arm(t, pub, p);
  const r = await prove(t, pub); if (r.faults.length) { S.checked = null; throw new Error('Not passed: ' + r.faults.join('; ') + '. Nothing was sent.'); }
  for (const s of p) {
    const d = await CORE.check(pub, s.check); if (d === true) { S.done[s.n - 1] = true; continue; }
    if (d === null) throw new Error('Transaction ' + s.n + ' could not be read from the chain. Press Check, then go on.');
    S.done[s.n - 1] = false; draw();
    if (!same(S.account, by(t, s))) return 'Done so far: ' + (s.n - 1) + ' of ' + p.length + '. The next transaction is signed by ' + who(t, by(t, s)) + '. Switch your wallet to ' + by(t, s) + ', then press Deploy again.';
    await one(t, s, pub, s.n + ' of ' + p.length); S.done[s.n - 1] = true; draw();
  }
  return 'Deployed on ' + t.c.name + '. Save the record. ' + (opener(t) ? 'Public minting is still closed.' : '');
}
async function open() {
  const t = S.t, pub = client(t.c), o = opener(t), k = locker(t); if (!o) return '';
  const s = k && S.done[o.n - 1] === true ? k : o; // once open, the same button locks
  await arm(t, pub, [s]);
  if (!S.ready || !S.ready.every((r) => r[1] === true)) throw new Error('Not everything is in place yet. Nothing was sent.');
  if (S.done[s.n - 1] === true) return s === k ? 'Already locked.' : 'Already open.';
  await one(t, s, pub, s === k ? 'Locking' : 'Opening'); if (s === k) return 'Locked. Names under mindx.eth can now be made sovereign. Save the record.'; return 'Open on ' + t.c.name + '. Save the record.';
}
/* ── the deployment record: what this launch did, read back from the chain ──
 * The browser keeps the hashes. Everything else here comes from the chain each time: that the transaction succeeded, that
 * the signer sent it, that it carried exactly the rehearsed call, its block, time and cost, and the code at each address. */
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const utc = (sec) => new Date(Number(sec) * 1000).toISOString().slice(0, 19).replace('T', ' ');
const recOf = (t) => S.rec[t.id] || (S.rec[t.id] = { txs: {}, contracts: {} });
const places = (t) => Object.entries(t.c.addresses || { Registry: t.N.registry, Registrar: t.N.registrar });
const verified = (t, a) => Object.values(t.verify).some((v) => same(v, a));
const txUrl = (c, h) => c.explorer + '/tx/' + h, atUrl = (c, a) => c.explorer + '/address/' + a, srcUrl = (c, a) => 'https://repo.sourcify.dev/' + c.chainId + '/' + a;
async function proveTx(t, pub, s, hash) {
  const [tx, rc] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]), bl = await pub.getBlock({ blockNumber: rc.blockNumber }), bad = [];
  if (rc.status !== 'success') bad.push('it failed');
  if (s.signer !== 'anyone' && !same(tx.from, by(t, s))) bad.push('another account sent it');
  if (!same(tx.to, s.to) || !same(tx.input, s.data)) bad.push('it is not the rehearsed call');
  return { hash: rc.transactionHash, from: getAddress(tx.from), to: getAddress(tx.to), block: String(rc.blockNumber), blockHash: rc.blockHash, time: utc(bl.timestamp), gasUsed: String(rc.gasUsed),
    paid: String(rc.gasUsed * (rc.effectiveGasPrice || 0n) + BigInt(rc.l1Fee || 0)), bad }; // on Base the data posted to Ethereum is charged apart
}
let reading = null, again = false;
function history(t) { // one reading at a time; a second request while it runs makes it run once more
  if (reading) { again = true; return reading; }
  reading = (async () => { do { again = false; await readHistory(S.t); } while (again); })().finally(() => { reading = null; if (S.done.length) drawRecord(); });
  return reading;
}
async function readHistory(t) {
  const pub = client(t.c), R = recOf(t), b = book(), todo = b.txs.filter((x) => !R.txs[x.id] || !same(R.txs[x.id].hash, x.hash));
  for (let i = 0; i < todo.length; i += 3) { await Promise.all(todo.slice(i, i + 3).map(async (x) => { const s = t.c.steps.find((y) => y.id === x.id); const p = s && await proveTx(t, pub, s, x.hash).catch(() => null); if (p) R.txs[x.id] = p; })); if (S.t === t) drawRecord(); }
  for (const [name, a] of places(t)) { const k = R.contracts[name] || (R.contracts[name] = { address: a, code: null, source: null });
    if (!k.code) k.code = await pub.getCode({ address: a }).then((x) => (x && x !== '0x' ? { hash: keccak256(x), bytes: x.length / 2 - 1 } : false), () => null);
    if (k.code && k.source !== true && verified(t, a)) k.source = await published(t.c, a).catch(() => null); }
  if (S.t === t) drawRecord();
}
/** steps the chain shows as done whose transaction this record does not hold */
const missing = (t) => { const b = book(); return t.c.steps.filter((s) => S.done[s.n - 1] === true && s.signer !== 'anyone' && !b.txs.some((x) => x.id === s.id)); };
function full(text, href) { // a whole hash or address, linked, with a copy button
  const w = el('span', undefined, 'ln-full'), c = el('button', 'Copy', 'ln-copy'); c.type = 'button'; c.setAttribute('aria-label', 'Copy ' + text);
  c.addEventListener('click', () => { const ok = () => { c.textContent = 'Copied'; setTimeout(() => { c.textContent = 'Copy'; }, 1500); }; navigator.clipboard.writeText(text).then(ok, () => { c.textContent = 'Select it'; }); });
  w.append(link(text, href), ' ', c); return w;
}
const badge = (text, cls) => el('span', text, 'tag ' + (cls || ''));
/** under the buttons, as on the iNFT minter: one line per transaction of this visit, with its links */
function drawLog() {
  const t = S.t, b = book(), ol = $('ln-log'); ol.textContent = '';
  for (const id of S.log) { const s = t.c.steps.find((x) => x.id === id), x = b.txs.find((y) => y.id === id); if (!s || !x) continue;
    const li = el('li'); li.value = s.n; li.append(cap(s.what) + '. Block ' + num(x.block) + ', ' + num(x.gasUsed) + ' gas. ', link('view the transaction', txUrl(t.c, x.hash)));
    if (s.at) li.append(' · ', link('view the contract', atUrl(t.c, s.at))); ol.append(li); }
  if (b.pending) { const s = t.c.steps.find((x) => x.id === b.pending.id), li = el('li'); if (s) { li.value = s.n; li.append(cap(s.what) + '. Sent, not confirmed yet. ', link('view the transaction', txUrl(t.c, b.pending.hash))); ol.append(li); } }
  ol.hidden = !ol.children.length;
}
function drawRecord() {
  const t = S.t, c = t.c, b = book(), R = recOf(t), K = $('ln-contracts'), H = $('ln-history'); if (!S.done.length) return;
  const td = (label, ...kids) => { const x = el('td'); x.dataset.l = label; x.append(...kids); return x; };
  K.textContent = ''; H.textContent = ''; let live = 0, src = 0, need = 0, good = 0, paid = 0n;
  for (const [name, a] of places(t)) { const k = R.contracts[name] || {}, s = c.steps.find((x) => x.at && same(x.at, a)), v = verified(t, a); if (v) need++; if (k.code) live++; if (k.source === true) src++;
    const so = !v ? el('span', 'not ours to publish', 'muted') : k.source === true ? el('span') : badge(!k.code ? 'after deployment' : k.source === false ? 'not published yet' : 'not read', k.code ? 'warn' : '');
    if (v && k.source === true) { const g = link('✓ verified', srcUrl(c, a)); g.className = 'tag ok ln-ver'; g.title = 'The source is published and matches the code on the chain. Open it on Sourcify'; so.append(g, ' ', link('on the explorer', atUrl(c, a) + '#code')); }
    const tr = el('tr'); tr.append(td('Contract', el('b', name), s ? el('div', 'Transaction ' + s.n, 'muted') : ''), td('Address', full(a, atUrl(c, a)), k.code ? el('div', num(k.code.bytes) + ' bytes, code hash ' + k.code.hash, 'mono muted ln-hash') : ''),
      td('On chain', badge(k.code ? 'yes' : k.code === false ? 'not yet' : 'not read', k.code ? 'ok' : '')), td('Source', so)); K.append(tr); }
  for (const x of [...b.txs].sort((p, q) => p.n - q.n)) { const s = c.steps.find((y) => y.id === x.id), r = R.txs[x.id]; if (!s) continue; if (r && !r.bad.length) { good++; paid += BigInt(r.paid); }
    const tr = el('tr'); tr.append(td('#', String(s.n)), td('Transaction', el('b', cap(s.what)), el('div'), full(x.hash, txUrl(c, x.hash))), td('Block', num(x.block)), td('Time, UTC', r ? r.time : '…'), td('Gas used', num(x.gasUsed)), td('Paid', r ? coin(BigInt(r.paid), c, 9) : '…'),
      td('Confirmed', badge(!r ? 'not read' : r.bad.length ? 'no: ' + r.bad.join(', ') : 'yes', !r ? 'warn' : r.bad.length ? 'bad' : 'ok'))); H.append(tr); }
  if (!H.children.length) { const tr = el('tr'), x = el('td', 'Nothing sent yet. Each transaction appears here as soon as the chain confirms it.', 'muted'); x.colSpan = 7; tr.append(x); H.append(tr); }
  const lost = missing(t), total = b.txs.length;
  $('ln-sum').textContent = live + ' of ' + places(t).length + ' contracts on ' + c.name + ' · ' + src + ' of ' + need + ' sources verified · ' + good + ' of ' + total + ' transactions confirmed' + (good ? ' · ' + coin(paid, c, 9) + ' paid' : '');
  const o = opener(t), isOpen = !!o && S.done[o.n - 1] === true, all = places(t).length, done = live === all && src === need && total > 0 && good === total && !lost.length, hb = $('ln-handoff');
  const lack = [live < all ? (all - live) + ' of ' + all + ' contracts not on ' + c.name : '', src < need ? (need - src) + ' of ' + need + ' sources not verified' : '', !total ? 'this browser holds no transaction of this launch' : good < total ? (total - good) + ' of ' + total + ' transactions not confirmed' : '', lost.length ? 'a transaction hash is missing' : ''].filter(Boolean);
  hb.textContent = ''; hb.className = 'ln-handoff' + (done ? ' ok' : ''); hb.hidden = !total && !live;
  hb.append(badge(done ? '✓ OVERLORD handoff: success' : 'OVERLORD handoff: in progress', done ? 'ok' : 'warn'), ' ', done ? 'Every contract is on ' + c.name + ', every source is verified and every transaction is confirmed.' + (o && !isOpen ? ' Public minting is still closed: button 3 opens it.' : isOpen ? ' Public minting is open.' : '') : cap(lack.join(', ')) + '.');
  if (t.handoff !== done) { t.handoff = done; drawOrder(); }
  $('ln-verify').disabled = !live;
  $('ln-lost').hidden = !lost.length; $('ln-lost-what').textContent = lost.length ? 'The chain shows ' + (lost.length === 1 ? 'transaction ' : 'transactions ') + lost.map((s) => s.n).join(', ') + ' done, but this browser does not have ' + (lost.length === 1 ? 'its hash.' : 'their hashes.') : '';
  $('ln-save').disabled = $('ln-text').disabled = !total;
}
/** take a hash in: it must be, on the chain, one of this launch's own transactions */
async function addHash(t, pub, hash) {
  const tx = await pub.getTransaction({ hash }).catch(() => null); if (!tx) throw new Error(short(hash) + ' was not found on ' + t.c.name + '.');
  const s = t.c.steps.find((x) => same(x.to, tx.to) && same(x.data, tx.input)); if (!s) throw new Error(short(hash) + ' is not one of the transactions of this launch.');
  const p = await proveTx(t, pub, s, hash); if (p.bad.length) throw new Error(short(hash) + ': ' + p.bad.join(', ') + '.');
  recOf(t).txs[s.id] = p;
  keep((k) => { k.txs = k.txs.filter((x) => x.id !== s.id); k.txs.push({ n: s.n, id: s.id, hash: p.hash, block: p.block, gasUsed: p.gasUsed, at: p.time.replace(' ', 'T') + 'Z' }); if (k.pending && same(k.pending.hash, hash)) k.pending = null; });
}
async function restore(hashes, acc) {
  const t = S.t, pub = client(t.c), bad = []; let n = 0;
  for (const h of hashes) try { await addHash(t, pub, h); n++; } catch (e) { bad.push(why(e)); }
  // what was accepted comes back only once there is nothing left for it to unlock
  if (acc && pre(t).every((s) => S.done[s.n - 1] === true)) keep((k) => { for (const [id, v] of Object.entries(acc)) if (!k.accepted[id] && v && typeof v.text === 'string') k.accepted[id] = { text: v.text, at: String(v.at || '') }; });
  if (bad.length) throw new Error((n ? n + ' added. ' : '') + bad.join(' ')); return n + (n === 1 ? ' transaction' : ' transactions') + ' found on ' + t.c.name + ' and added to the record.';
}
async function addTyped() { const hs = $('ln-hash').value.match(/0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/g); if (!hs) throw new Error('Paste a transaction hash: 0x and 64 characters.'); const m = await restore([...new Set(hs)]); $('ln-hash').value = ''; return m; }
async function addFile() {
  const f = $('ln-file').files[0]; $('ln-file').value = ''; if (!f) return '';
  let d; try { d = JSON.parse(await f.text()); } catch (e) { throw new Error('That file is not a saved record.'); }
  if (d.kind !== 'overlord-launch-receipt' || !Array.isArray(d.transactions)) throw new Error('That file is not a saved record.');
  if (d.launch !== S.t.id) throw new Error('That record is for ' + (d.title || d.launch) + ' on ' + (d.network || d.chainId) + '. Choose that launch first.');
  return restore(d.transactions.map((x) => String(x.hash)).filter((h) => /^0x[0-9a-fA-F]{64}$/.test(h)), d.accepted);
}
function whole() { // the whole record, as saved
  const t = S.t, b = book(), R = recOf(t);
  return { kind: 'overlord-launch-receipt', test: !!OVER.rpc, launch: t.id, title: t.title, chainId: t.c.chainId, network: t.c.name, signer: t.L.deployer, signers: signers(t), savedAt: new Date().toISOString(), handoff: t.handoff ? 'success' : 'in progress', accepted: b.accepted,
    contracts: places(t).map(([name, a]) => { const k = R.contracts[name] || {}, s = t.c.steps.find((x) => x.at && same(x.at, a)); return { name, address: a, explorer: atUrl(t.c, a), transaction: s ? s.id : null, artifact: s && s.source ? s.source.artifact : null, constructorArgs: s && s.source ? s.source.args : null, runtimeHash: k.code ? k.code.hash : null, runtimeBytes: k.code ? k.code.bytes : null, sourcePublished: verified(t, a) ? k.source : 'not ours to publish' }; }),
    transactions: [...b.txs].sort((x, y) => x.n - y.n).map((x) => { const r = R.txs[x.id], s = t.c.steps.find((y) => y.id === x.id); return { ...x, what: s ? s.what : '', explorer: txUrl(t.c, x.hash), confirmed: !!r && !r.bad.length, ...(r ? { from: r.from, to: r.to, blockHash: r.blockHash, timeUTC: r.time, paidWei: r.paid } : {}) }; }) };
}
function asText(d, c) { // the same record, to read or to keep in a repository
  const at = d.savedAt.slice(0, 16).replace('T', ' ') + ' UTC', cell = (x) => String(x).replace(/\|/g, '\\|');
  return ['# ' + d.title + ' on ' + d.network, '', (d.test ? '**A test on a local copy. Not a live deployment.** ' : '') + 'Read from the chain ' + at + '. Chain ' + d.chainId + ', signed by ' + d.signers.map((a) => '`' + a + '`').join(' and ') + '.', '', 'OVERLORD handoff: ' + (d.handoff || 'not read') + '.', '', '## Contracts', '', '| Contract | Address | Code hash | Source |', '|---|---|---|---|',
    ...d.contracts.map((k) => '| ' + k.name + ' | [`' + k.address + '`](' + k.explorer + ') | ' + (k.runtimeHash ? '`' + k.runtimeHash + '`' : 'not on chain') + ' | ' + (k.sourcePublished === true ? '[verified](' + srcUrl(c, k.address) + ')' : k.sourcePublished === false ? 'not published' : k.sourcePublished || 'not read') + ' |'),
    '', '## Transactions', '', '| # | What | Transaction | Block | Time, UTC | Gas used | Paid, ' + c.coin + ' | Confirmed |', '|---|---|---|---|---|---|---|---|',
    ...d.transactions.map((x) => '| ' + [x.n, cell(cap(x.what)), '[`' + x.hash + '`](' + x.explorer + ')', x.block, x.timeUTC || 'not read', x.gasUsed, x.paidWei ? formatUnits(BigInt(x.paidWei), 18) : 'not read', x.confirmed ? 'yes' : 'not read'].join(' | ') + ' |'),
    '', '## Accepted before deploying', '', ...Object.values(d.accepted).map((v) => '- ' + v.text + ' (' + String(v.at).slice(0, 16).replace('T', ' ') + ' UTC)'), ''].join('\n');
}
async function save(text) {
  await history(S.t); const d = whole(), a = el('a'); // everything read before it is written
  a.href = URL.createObjectURL(new Blob([text ? asText(d, S.t.c) : JSON.stringify(d, null, 1) + '\n'], { type: text ? 'text/plain;charset=utf-8' : 'application/json' })); a.download = 'launch-' + S.t.id.replace(':', '-') + (text ? '.txt' : '.json'); document.body.append(a); a.click(); a.remove();
  const unread = d.transactions.filter((x) => !x.confirmed).length; return 'Saved.' + (unread ? ' ' + unread + ' could not be confirmed on the chain just now: save it again later.' : '');
}

function act(f) { return async () => { if (S.busy) return; S.busy = true; buttons(); drawOrder(); let msg = '', bad = false;
  try { msg = await f() || ''; } catch (e) { bad = true; msg = e && e.code === 4001 ? 'You declined in the wallet. Nothing more was sent. Press again to go on.' : why(e); }
  S.busy = false; await read().catch(() => {}); if (S.done.length) draw(); say(msg, bad); const o = S.t; o.now = undefined; overview().catch(() => {}); }; }
async function choose(id) { if (S.busy) return; S.t = S.targets.find((t) => t.id === id) || S.targets[0]; S.checked = null; S.done = []; S.ready = null; S.facts = {}; S.log = []; say(''); $('ln-log').hidden = true; drawOrder(); $('ln-title').textContent = S.t.title + ' on ' + S.t.c.name; $('ln-1').disabled = $('ln-2').disabled = $('ln-3').disabled = true; await read(); }

try {
  S.targets = targets(await load('inft.json'), await load('mindx.json')); $('ln-test').hidden = !OVER.rpc;
  $('ln-1').addEventListener('click', act(checkAll)); $('ln-2').addEventListener('click', act(deploy)); $('ln-3').addEventListener('click', act(open));
  $('ln-again').addEventListener('click', act(async () => '')); $('ln-save').addEventListener('click', act(() => save(false))); $('ln-text').addEventListener('click', act(() => save(true)));
  $('ln-verify').addEventListener('click', async () => { const t = S.t, b = $('ln-verify'), R = recOf(t); b.disabled = true; b.textContent = 'Reading Sourcify…';
    for (const k of Object.values(R.contracts)) if (k) k.source = null;
    await history(t).catch(() => {}); if (S.t !== t) return; b.textContent = 'Verify the sources'; drawRecord();
    const n = Object.values(R.contracts).filter((k) => k && k.source === true).length; $('ln-verified-at').textContent = n + ' verified, read from Sourcify at ' + new Date().toISOString().slice(11, 16) + ' UTC.';
    if (!$('ln-ready-box').hidden && !S.busy) $('ln-again').click(); });
  $('ln-add').addEventListener('click', act(addTyped)); $('ln-file').addEventListener('change', act(addFile));
  if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', (a) => { S.account = a && a[0] ? getAddress(a[0]) : null; if (!S.busy && S.done.length) draw(); });
  const q = new URLSearchParams(location.search), list = q.get('list'); // the handoff's own links say ?list=…&chain=…
  await choose(q.get('launch') || (['names', 'token', 'mind'].includes(list) ? list : 'suite') + ':' + (q.get('chain') || 8453)); overview().catch(() => {});
} catch (e) { tag('ln-state', 'not loaded', 'bad'); say('The launch lists could not be loaded: ' + why(e), true); }
