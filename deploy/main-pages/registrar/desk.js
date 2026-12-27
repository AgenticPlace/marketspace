/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* desk.js: the parts of profile.html that go beyond the profile itself: the health report, shared editing, the agents below a name,
 * and complete control. profile.js opens names and talks to the wallet; this draws and asks it to send. */
import { TEXTS, COINS, addrIn, addrOut, same, ZERO } from './profile-core.js?v=52994c5b14';
import { control, rolesIn, RESOLVER_ROLES, REGISTRY_ROLES, RAW, FULL, callName } from './control-core.js?v=5941b41142';
import { diagnose, sum, ranked, report } from './health-core.js?v=ff219b3a1e';
import { agents, basket, PAID_IN, WHY, INCLUDED, callName as agentCall } from './agents-core.js?v=4dd12af377';
import { chainlog } from './names-core.js?v=e0177c3a2b';

export function desk(h) {
  const { S, $, el, out, say, plain, short, send, work, go, fieldOf, another, touched, reveal } = h, R = S.R, C = S.C, logs = chainlog(C, R.client), X = control(C, R, logs), A = agents(C, R, logs);
  let D = {}; const li = (title, small, ...acts) => { const x = el('li'), d = el('div'); d.append(title && title.nodeType ? title : el('b', title)); for (const s of [].concat(small || [])) d.append(s.nodeType ? s : el('small', s)); x.append(d, ...acts.filter(Boolean)); return x; };
  const btn = (text, f, cls) => { const b = el('button', text, { type: 'button', ...(cls ? { class: cls } : {}), 'data-act': '' }); b.disabled = S.busy; b.addEventListener('click', f); return b; };
  const acc = (a) => out(short(a), C.explorer + '/address/' + a, { title: a }), day = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : ''), holds = () => !!(S.me && S.P && same(S.P.owner, S.me.wallet)), v2 = () => !!(S.P && S.P.version === 2);
  const coin = (n) => { const k = Object.keys(COINS).find((x) => BigInt(COINS[x].type) === BigInt(n)); return k ? COINS[k].label : 'coin type ' + n; }, soft = (p, v = null) => Promise.resolve(p).catch(() => v);
  const recName = (r) => (r.kind === 'text' ? r.key : r.kind === 'address' ? coin(r.key) + ' address' : r.kind === 'contenthash' ? 'the page' : r.kind === 'abi' ? 'ABI ' + r.key : r.kind === 'interface' ? 'interface ' + r.key : r.kind === 'data' ? 'data ' + r.key : r.kind === 'name' ? 'reverse name' : r.kind), cut = (v, n = 120) => { v = String(v || ''); return v.length > n ? v.slice(0, n) + '…' : v; };
  const scopeWords = (s) => { if (s.all) return 'everything on this resolver'; if (s.number !== null && s.number !== undefined) return coin(s.number) + ' address, or ABI ' + s.number; if (s.text) return 'the record “' + s.text + '”'; return s.hex ? 'interface ' + s.hex : 'one record'; };

  // ---- reading everything about a name ----
  async function open(run) {
    const P = S.P, mine = () => S.P === P && S.run === run; D = { run }; drawReport(); drawChain(); who(); say('dk-open-say', 'Reading its events…');
    const parent = P.name.split('.').slice(1).join('.'), sub = parent.split('.').length === 2, eth = addrOut('eth', P.addrs.eth);
    const F = D.F = { P, parent: sub ? parent : '', parentExpiry: null, kind: null, may: null, code: null, there: null, shown: null, access: null, whole: true, resolverOk: null, shares: [], picture: null, gateway: null };
    const put = (p, k) => soft(p, null).then((v) => { F[k] = v; });
    const first = [sub ? put(R.client.readContract({ address: C.ethRegistry, abi: [{ type: 'function', name: 'getExpiry', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'uint64' }] }], functionName: 'getExpiry', args: [BigInt(R.hash(parent.split('.')[0]))] }).then(Number), 'parentExpiry') : 0, put(R.kind(P).then((k) => k || undefined), 'kind'), put(P.owner ? R.may(P, P.owner) : 0, 'may'), put(P.owner ? R.shownAs(P.owner) : '', 'shown'),
      eth ? R.codeAt(1, eth).then((c) => { F.code = c ? 'contract' : 'wallet'; return c ? R.codeAt(8453, eth).then((b) => { F.there = !!b; }) : 0; }).catch(() => 0) : ((F.code = undefined), 0), put(P.texts.avatar ? loads(C.services.image + 'avatar/' + encodeURIComponent(P.name)) : undefined, 'picture'), put(P.page !== '0x' ? opens(P.name) : undefined, 'gateway'), put(seat(P), 'seat'), put(token(P), 'inft')];
    const deep = (async () => {
      const noRes = !P.resolver || P.resolver === ZERO; if (P.version !== 2 || noRes) { F.access = undefined; F.resolverOk = undefined; D.why = noRes ? 'It has no resolver, so it has no records.' : 'It is on the first version of ENS. Its events are at ENS’s own explorer.'; return; }
      const kind = await soft(X.ours(P)); F.resolverOk = kind; if (kind === false) { F.access = undefined; D.why = 'Its records are kept by a contract other than ENS’s own resolver, so they cannot be listed here.'; return; } if (kind === null) { D.why = 'Ethereum did not answer. Press “Check again”.'; return; }
      const [W, T, space] = await Promise.all([soft(X.discover(P)), soft(X.tokenAccess(P)), soft(X.space(P))]); D.W = W; D.T = T; D.space = space; if (W) { F.access = W.access; F.whole = W.whole; F.shares = W.shares; } else D.why = 'Its events could not be read just now. Press “Check again”.';
      if (W && !W.whole) D.why = 'Not every event could be read just now, so this list may be short.';
    })(), below = A.open && sub && parent === C.registrar.parent && P.version === 2 ? A.read(P).then((g) => { D.G = g; }, () => { D.G = null; }) : null;
    first.concat(deep, below || []).forEach((p) => Promise.resolve(p).then(() => { if (mine()) { drawReport(true); } })); await Promise.all([deep, below]); if (!mine()) return; drawChain(); who(); await Promise.all(first); if (mine()) { D.done = true; drawReport(); }
  }
  const loads = (src) => new Promise((ok) => { const i = new Image(), t = setTimeout(() => ok(null), 15000), end = (v) => { clearTimeout(t); ok(v); }; i.referrerPolicy = 'no-referrer'; i.onload = () => end(true); i.onerror = () => end(navigator.onLine === false ? null : false); i.src = src; });
  /** the gateway lets a page read its answer when the name opens something. When it only refuses that, it is up and has no page */
  async function opens(name) { const u = 'https://' + name + C.services.web, o = { credentials: 'omit', referrerPolicy: 'no-referrer' }; try { return (await fetch(u, { ...o, signal: AbortSignal.timeout(15000) })).ok; } catch (e) { return fetch(u, { ...o, mode: 'no-cors', signal: AbortSignal.timeout(15000) }).then(() => false, () => null); } }
  async function seat(P) { const r = R.refOf(P.texts['agenticplace.erc8004']); if (!r) return undefined; if (!C.agents.chains[r.chain] || !same(r.contract, C.agents.registry)) return { bad: 'The record does not point at the public list on a chain this page reads.' }; try { const L = await R.listing(r.chain, r.id); return { back: L.file ? L.file.ens === P.name : null }; } catch (e) { return /^There is no agentId/.test(e.message) ? { bad: e.message } : null; } }
  async function token(P) { const r = R.refOf(P.texts['agenticplace.inft']); if (!r) return undefined; const o = await R.tokenHolder(r); return o ? { owner: o } : { bad: 'Token ' + r.id + ' was not found at ' + short(r.contract) + '.' }; }

  // ---- the report ----
  function drawReport(part) {
    const list = D.F && S.P ? diagnose(D.F) : [], n = sum(list), line = $('dk-line-a'), wait = !D.done, bad = ranked(list).filter((c) => c.state !== 'good' && !(wait && c.state === 'unread')), good = list.filter((c) => c.state === 'good');
    const words = n.problem ? n.problem + (n.problem === 1 ? ' problem' : ' problems') : n.attention ? n.attention + ' to look at' : n.unread ? n.unread + ' not read' : 'all good'; $('dk-sum').textContent = wait ? 'reading…' : words; $('dk-sum').className = 'tag' + (wait ? '' : n.state === 'good' && !n.unread ? ' ok' : n.state === 'problem' ? ' warn' : '');
    $('dk-line').hidden = !list.length; const top = bad.find((c) => c.state === 'problem') || (!wait && bad.find((c) => c.state === 'attention')); line.dataset.s = top ? top.state : wait ? 'unread' : n.unread ? 'unread' : 'good'; line.textContent = top ? top.what + (bad.length > 1 && !wait ? ', and ' + (bad.length - 1) + ' more' : '') : wait ? 'Checking the name…' : n.unread ? n.unread + ' checks could not be read' : n.good + ' checks, all good';
    const row = (c) => { const x = el('li', null, { 'data-s': c.state }), d = el('div'); d.append(el('b', c.what)); if (c.why) d.append(el('span', c.why)); x.append(d); if (c.fix && can(c.fix)) x.append(btn(c.fix.words, () => fix(c.fix))); return x; };
    $('dk-checks').replaceChildren(...bad.map(row)); $('dk-good').replaceChildren(...good.map(row)); $('dk-fine').hidden = !good.length; $('dk-fine-n').textContent = good.length + (good.length === 1 ? ' check is good' : ' checks are good'); D.list = list;
  }
  const can = (f) => (f.at === 'pf-take' || f.at === 'sovereign' || f.at === 'pf-show' ? holds() : f.at === '#agent' ? true : !!S.form);
  /** a fix opens the field it is about, filled in. Nothing is sent until the holder saves */
  async function fix(f) {
    if (f.at === '#agent') { const r = R.refOf(S.P.texts['agenticplace.erc8004']); if (r) { $('pf-chain').value = r.chain; $('pf-agent').value = r.id; $('pf-look').requestSubmit(); } return go('agent'); }
    if (f.at === 'sovereign') { location.href = '../index.html?name=' + encodeURIComponent(S.P.name); return; } go('edit');
    if (f.at.startsWith('text:')) { const k = f.at.slice(5); if (!fieldOf(k)) return another(k); return reveal(fieldOf(k)); }
    const e = $(f.at); if (f.set !== undefined && 'value' in e) { e.value = f.set; touched(); } reveal(e);
  }

  // ---- what the chain has, for everybody ----
  function drawChain() {
    const W = D.W; say('dk-open-say', W ? (W.whole ? '' : D.why) : D.why || 'Reading its events…'); const none = (t) => [el('li', t)];
    $('dk-recs').replaceChildren(...(W ? (W.records.length ? W.records.map((r) => li(recName(r), [el('code', cut(show(r))), 'since ' + day(r.time)], out('Transaction', C.explorer + '/tx/' + r.tx))) : none('None.')) : []));
    $('dk-who').replaceChildren(...rights(false)); $('dk-log').replaceChildren(...(W ? W.changes.slice(0, 300).map((c) => li(change(c), day(c.time), out('Transaction', C.explorer + '/tx/' + c.tx))) : []));
  }
  const show = (r) => { if (r.kind !== 'address') return r.value; const k = Object.keys(COINS).find((x) => String(COINS[x].type) === r.key); return k ? addrOut(k, r.value) || r.value : r.value; };
  function change(c) {
    if (c.kind === 'access') { const a = rolesIn(c.now, RESOLVER_ROLES).may.length; return short(c.account) + (c.now === 0n ? ' lost access' : c.now === FULL ? ' was given complete control' : ' was given ' + a + (a === 1 ? ' right' : ' rights')); }
    if (c.kind === 'linked') return c.key + ' was put on this resolver'; if (c.kind === 'code') return 'The resolver runs the code at ' + short(c.value); if (c.kind === 'cleared') return 'Every record was emptied'; return recName(c) + (c.value && c.value !== '0x' ? ': ' + cut(show(c), 80) : c.kind === 'abi' ? ' was set' : ' was emptied');
  }
  /** every account with a role: on the records, on the name, on the registry the name is in */
  function rights(acts) {
    const rows = []; if (D.W) for (const x of D.W.access) { const own = same(x.account, S.P.owner), w = x.bits === FULL ? 'complete control' : rolesIn(x.bits, RESOLVER_ROLES).may.join(', ') || 'only the right to give access'; rows.push(li(acc(x.account), [(own ? 'The holder: ' : '') + w, 'Covers ' + scopeWords(x.scope)], acts && btn('Take it back', () => take(x, 'dk-roles-say')))); }
    if (D.T) { for (const x of D.T.list) { const r = rolesIn(x.bits, REGISTRY_ROLES); rows.push(li(acc(x.account), [(x.root ? 'On every name in the registry: ' : same(x.account, S.P.owner) ? 'The holder, on this name: ' : 'On this name: ') + (r.may.join(', ') || 'only the right to give access'), x.root ? 'Set by the registry, not by you' : 'In the registry of ' + S.P.name.split('.').slice(1).join('.')])); } if (!D.T.whole) rows.push(el('li', 'Not every role could be read just now.')); } return rows;
  }
  const take = (x, at) => work(at, async () => { const n = S.P.name; if (same(x.account, S.me.wallet) && !sure()) throw new Error('That is your own access. Without it you may not be able to change ' + n + ' again. Type the name under “What cannot be undone” first.'); const link = await send(X.revoke(S.P, x), at, 'take back the access of ' + short(x.account), at === 'dk-roles-say'); return [short(x.account) + ' can no longer change it.', link]; });

  // ---- who is looking: what they may use ----
  function who() {
    const P = S.P, own = holds(), ok = !!(D.F && D.F.resolverOk), can2 = own && v2(), W = D.W; if (!P) return;
    $('pf-access').hidden = !(S.form && ok); $('dk-raw-box').hidden = $('dk-roles-box').hidden = !(S.form && ok); $('dk-danger').hidden = !can2;
    say('dk-deep-is', ok || !D.F ? '' : v2() ? D.why || 'Reading its resolver…' : 'This name is on the first version of ENS. The roles and records below belong to the second.');
    const other = W ? W.access.filter((x) => !same(x.account, P.owner)) : []; $('dk-shared').replaceChildren(...other.map((x) => li(acc(x.account), 'Can change ' + (x.resource ? scopeWords(x.scope) : x.bits === FULL ? 'everything, and give access to others' : 'every record'), btn('Take it back', () => take(x, 'dk-share-say'))))); $('dk-share-is').textContent = (other.length ? '' : 'Only you can change these records.') + (W && W.shares.length ? ' This resolver also serves ' + W.shares.join(', ') + ': whatever you share covers ' + (W.shares.length > 1 ? 'those names' : 'that name') + ' too.' : '');
    $('dk-all').replaceChildren(...(W ? W.records.map((r) => li(recName(r), el('code', cut(show(r))), btn('Edit', () => raw(r)))) : [])); $('dk-roles').replaceChildren(...rights(true)); if (!W) $('dk-roles').append(el('li', 'Reading…'));
    $('dk-res-is').replaceChildren('Now: ', P.resolver && P.resolver !== ZERO ? acc(P.resolver) : 'none', W ? '. It serves ' + W.names.length + (W.names.length === 1 ? ' name.' : ' names.') : '.'); $('dk-sub-is').replaceChildren('Now: ', D.space ? acc(D.space) : D.space === '' ? 'none' : 'not read', D.G && D.G.space ? '. It is the space of the agents minted here. If you attach another, those agents stop resolving and their slots stop counting.' : '.'); $('dk-sub-off').hidden = !D.space;
    $('dk-tos').replaceChildren(...[P.resolver, P.registry].filter((a) => a && a !== ZERO).map((a) => el('option', null, { value: a }))); drawAgents(); if (D.F) drawReport();
  }

  // ---- agents ----
  function drawAgents() {
    const P = S.P, G = D.G, sub = v2() && P.name.endsWith('.' + C.registrar.parent) && P.name.split('.').length === 3, on = holds() && sub; $('dk-new').hidden = $('dk-agents').hidden = $('dk-slots').hidden = !on; if (!on) return;
    $('dk-suffix').textContent = '.' + P.name; const foreign = A.open && D.space && G && !G.space, full = G && G.used >= G.limit; for (const x of $('dk-mint').querySelectorAll('input')) x.disabled = !A.open; $('dk-mint-go').disabled = !A.open || !G || S.busy || !!foreign; $('dk-buy-go').disabled = !A.open || !G || !G.space || S.busy;
    $('dk-new-tag').textContent = !A.open ? 'not open yet' : G ? G.used + ' of ' + G.limit + ' used' : G === null ? 'not read' : 'reading…'; $('dk-used').textContent = A.open && G ? G.used + ' of ' + G.limit : '';
    $('dk-new-is').textContent = 'Give an agent a name below yours, such as agent.' + P.name + '. ' + INCLUDED + ' are included.' + (A.open ? '' : ' The contract that mints them is built and tested, and is not on Ethereum yet.') + (foreign ? ' The names below this one are kept by another registry. Detach it under Complete control first.' : '');
    $('dk-mint-go').textContent = G && G.waiting ? 'Finish setting up its space' : full ? 'Every slot is taken' : 'Mint the agent'; if (full && !G.waiting) $('dk-mint-go').disabled = true;
    $('dk-list').replaceChildren(...(G && G.list.length ? G.list.map((a) => li(el('a', a.name, { href: '?name=' + encodeURIComponent(a.name) }), a.owner === ZERO ? 'ended' : ['Held by ' + short(a.owner), day(a.time)], btn('Remove', (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Press again to remove'; return; } retire(a); }))) : [el('li', A.open ? 'None yet.' : 'Not open yet.')])); cost();
  }
  const mint = () => work('dk-mint-say', async () => {
    const P = S.P, at = 'dk-mint-say', G = D.G; let link; if (G.waiting) { link = await send(A.attach(P, G.waiting), at, 'point ' + P.name + ' at the space of its agents'); return ['Its space is ready, and the first agent answers to its name.', link]; }
    const a = A.okay($('dk-agent').value), t = $('dk-agent-to').value.trim(), to = t ? addrOut('eth', addrIn('eth', t)) : S.me.wallet, n = a + '.' + P.name; if (await R.deadEnd(to)) throw new Error('Stopped: ' + short(to) + ' is a contract on Base and nothing on Ethereum. A name sent there could never move again.');
    if (G.space) { const m = await A.mint(P, a, to); link = await send(m, at, 'mint ' + n + ' for a PHIfee of ' + eth(m.fee)); } else { const m = await A.first(P, a, to); await send(m, at, 'make a space for your agents and mint ' + n + ', for a PHIfee of ' + eth(m.fee) + ', 1 of 2'); link = await send(A.attach(P, await A.newest(P)), at, 'point ' + P.name + ' at that space, 2 of 2'); }
    $('dk-agent').value = $('dk-agent-to').value = ''; return [n + ' is minted.', link];
  });
  const retire = (a) => work('dk-agents-say', async () => { const link = await send(A.retire(S.P, a.agent), 'dk-agents-say', 'remove ' + a.name + ' and free its slot'); return [a.name + ' is removed.', link]; });
  const units = (v, d) => { const s = v.toString().padStart(d + 1, '0'), f = s.slice(-d).replace(/0+$/, ''); return s.slice(0, -d) + (f ? '.' + f : ''); }, eth = (v) => units(v, 18) + ' ETH';
  const amounts = () => { const n = (id, max) => { const t = $(id).value.trim() || '0'; if (!/^\d{1,6}$/.test(t) || Number(t) > max) throw new Error('Write a whole number, up to ' + max.toLocaleString('en') + '.'); return Number(t); }; return { singles: n('dk-singles', 100000), packs: n('dk-packs', 100), pay: PAID_IN[$('dk-coin').selectedIndex] || PAID_IN[0] }; };
  let ticket = 0; async function cost() {
    const my = ++ticket, box = $('dk-cost'), hint = (x, k) => say('dk-hint', x, k), put = (rows) => box.replaceChildren(...rows.map(([k, v]) => { const d = el('div'); d.append(el('dt', k), el('dd', v)); return d; })); let q; try { q = amounts(); } catch (e) { hint(e.message, 'bad'); put([]); return; }
    const b = basket(q.packs, q.singles), base = [['Slots', b.slots.toLocaleString('en')], ['In dollars', '$' + b.usd.toFixed(b.usd < 1 ? 4 : 2)]]; put(base); hint([b.hint, !A.open ? 'Not open yet: the contract is not on Ethereum.' : D.G && !D.G.space ? 'Mint the first agent before you buy more slots.' : ''].filter(Boolean).join(' ')); if (!A.open || !b.slots) return;
    try { const [p, f] = await Promise.all([A.price(q.packs, q.singles, q.pay[1]), A.feeNow()]); if (my === ticket) put([...base, ['You pay', units(p, q.pay[2]) + ' ' + q.pay[0]], ['PHIfee', eth(f)]]); } catch (e) { if (my === ticket) hint(reason(e, plain), 'bad'); }
  }
  const buy = () => work('dk-buy-say', async () => {
    const P = S.P, at = 'dk-buy-say', q = amounts(), n = basket(q.packs, q.singles).slots; if (!n) throw new Error('Choose at least one slot.'); if (D.G.limit + n > 100000 && (q.singles || D.G.limit + n - 100000 >= 1000)) throw new Error('A name can have up to 100,000 slots. This one has ' + D.G.limit.toLocaleString('en') + '.');
    let B = await A.buy(P, S.me.wallet, q.packs, q.singles, q.pay[1]); for (const a of B.approve) await send(a, at, 'let the slots contract take exactly ' + units(B.price, q.pay[2]) + ' ' + q.pay[0]); if (B.approve.length) B = await A.buy(P, S.me.wallet, q.packs, q.singles, q.pay[1]);
    const link = await send(B.buy, at, 'buy ' + n.toLocaleString('en') + (n === 1 ? ' slot' : ' slots') + ' for ' + units(B.price, q.pay[2]) + ' ' + q.pay[0] + ' and a PHIfee of ' + eth(B.fee)); return [n.toLocaleString('en') + (n === 1 ? ' slot is' : ' slots are') + ' yours, for good.', link];
  });

  // ---- shared editing ----
  const share = () => work('dk-share-say', async () => {
    const at = 'dk-share-say', t = $('dk-share-to').value.trim(), kind = $('dk-share-what').value; if (!t) throw new Error('Write the wallet to share with.'); let to; if (/^0x/i.test(t)) to = addrOut('eth', addrIn('eth', t)); else { const Q = await R.read(R.clean(t)); to = addrOut('eth', Q.addrs.eth); if (!to) throw new Error(Q.name + ' leads to no Ethereum address.'); }
    if (same(to, S.P.owner)) throw new Error('That is the holder, who can change everything already.'); const key = kind === 'text' ? $('dk-share-key').value : kind === 'address' ? String(COINS[$('dk-share-addr').value].type) : '', words = kind === 'all' ? 'every record, where it pays included' : kind === 'address' ? 'the ' + COINS[$('dk-share-addr').value].label + ' address' : 'the record “' + key.trim() + '”';
    const link = await send(X.grant(S.P, { kind, key }, to), at, 'let ' + to + ' change ' + words + ' of ' + S.P.name); $('dk-share-to').value = $('dk-share-key').value = ''; return [short(to) + ' can change ' + words + '.', link];
  });
  const scope = () => { const k = $('dk-share-what').value; $('dk-share-text').hidden = k !== 'text'; $('dk-share-coin').hidden = k !== 'address'; };

  // ---- complete control ----
  const sure = () => $('dk-sure').value.trim().toLowerCase() === (S.P ? S.P.name : '');
  const danger = (words, make, after) => work('dk-danger-say', async () => { if (!sure()) throw new Error('Type ' + S.P.name + ' above first. This cannot be undone.'); const link = await send(make(S.P), 'dk-danger-say', words(S.P), true); $('dk-sure').value = ''; return [after, link]; });
  function kind() { const [, , label] = RAW.find(([k]) => k === $('dk-kind').value); $('dk-key-f').hidden = !label; $('dk-key-l').textContent = label; $('dk-key').placeholder = { address: '60', abi: '1', interface: '0x01ffc9a7', text: 'com.example', data: 'com.example' }[$('dk-kind').value] || ''; $('dk-value').placeholder = { text: '', name: 'name.eth', interface: '0x…', data: '0x… or text', abi: '0x… or text' }[$('dk-kind').value] ?? '0x…'; }
  function raw(r) { $('dk-kind').value = r.kind; kind(); $('dk-key').value = r.key; $('dk-value').value = r.value; say('dk-raw-say', ''); reveal($('dk-value')); }
  const write = () => work('dk-raw-say', async () => { const k = $('dk-kind').value, key = $('dk-key').value, v = $('dk-value').value, tx = X.write(S.P, k, key, v), words = recName({ kind: k, key: key.trim() }), link = await send(tx, 'dk-raw-say', (v ? 'write ' : 'empty ') + words + ' of ' + S.P.name, true); return [words + (v ? ' is written.' : ' is empty.'), link]; });
  async function readRaw() { const P = S.P; if (!P) return; say('dk-raw-say', 'Reading…'); try { const v = await X.ask(P, $('dk-kind').value, $('dk-key').value.trim()); if (P !== S.P) return; $('dk-value').value = v === '0x' || v === ZERO ? '' : v; say('dk-raw-say', $('dk-value').value ? 'This is what it says now.' : 'It is empty now.'); } catch (e) { say('dk-raw-say', plain(e), 'bad'); } }

  // ---- a transaction, in full ----
  const peek = () => { try { return localStorage.getItem('apPeek') === '1'; } catch (e) { return false; } };
  function showTx(tx, words) {
    const d = $('dk-show'), fn = callName(tx.data) || agentCall(tx.data); $('dk-show-is').textContent = 'You are about to ' + words + '. The trial went through.'; const rows = [['Contract', el('dd', tx.to)], ['Function', el('dd', fn || 'not known here: ' + tx.data.slice(0, 10))], ['ETH sent with it', el('dd', eth(tx.value || 0n))], ['Call data, ' + (tx.data.length - 2) / 2 + ' bytes', el('dd', tx.data, { class: 'mono', tabindex: '0' })]]; $('dk-show-tx').replaceChildren(...rows.map(([k, v]) => { const x = el('div'); x.append(el('dt', k), v); return x; }));
    return new Promise((ok) => { const end = (v) => { d.onclose = null; if (d.open) d.close(); ok(v); }; $('dk-show-go').onclick = () => end(true); $('dk-show-no').onclick = () => end(false); d.onclose = () => end(false); d.showModal(); $('dk-show-no').focus(); });
  }
  /** a refusal in words: the slots contract's own reasons, or what the node said */
  const reason = (e, other) => { const t = String((e && e.message) || ''), k = Object.keys(WHY).find((s) => t.includes(s)); return k ? WHY[k] : other(e); };

  // ---- the page's controls, once ----
  for (const [k, , ] of TEXTS) $('dk-keys').append(el('option', null, { value: k })); for (const k in COINS) $('dk-share-addr').append(el('option', COINS[k].label, { value: k })); for (const [sym] of PAID_IN) $('dk-coin').append(el('option', sym)); for (const [k, label] of RAW) $('dk-kind').append(el('option', label, { value: k })); kind(); scope();
  const on = (id, f, ev = 'click') => $(id).addEventListener(ev, (e) => { if (ev === 'submit') e.preventDefault(); f(e); });
  on('dk-again', () => { if (S.P && !S.busy) open(S.run); }); on('dk-save', () => { if (!D.list || !S.P) return; const u = URL.createObjectURL(new Blob([JSON.stringify(report(S.P, D.list), null, 1) + '\n'], { type: 'application/json' })), a = el('a', null, { href: u, download: S.P.name + '-health.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
  on('dk-mint', mint, 'submit'); on('dk-buy', buy, 'submit'); for (const i of ['dk-singles', 'dk-packs']) on(i, cost, 'input'); on('dk-coin', cost, 'change'); on('dk-share', share, 'submit'); on('dk-share-what', scope, 'change'); on('dk-kind', kind, 'change'); on('dk-raw', write, 'submit'); on('dk-read', readRaw); $('dk-peek').checked = peek(); on('dk-peek', (e) => { try { localStorage.setItem('apPeek', e.target.checked ? '1' : '0'); } catch (x) { /* private mode */ } }, 'change');
  on('dk-res-go', () => danger((P) => 'point ' + P.name + ' at the resolver ' + $('dk-res').value.trim(), (P) => X.setResolver(P, $('dk-res').value.trim() || 'x'), 'The name has another resolver.')); on('dk-link-go', () => danger((P) => 'make ' + P.name + ' say what ' + $('dk-link').value.trim() + ' says', (P) => X.link(P, R.clean($('dk-link').value)), 'Linked.')); on('dk-wipe', () => danger((P) => 'empty every record of ' + P.name, (P) => X.link(P, ''), 'Every record is empty.'));
  on('dk-full-go', () => danger((P) => 'give ' + $('dk-full').value.trim() + ' complete control of the records of ' + P.name, (P) => X.grant(P, { kind: 'full' }, $('dk-full').value.trim()), 'Complete control given.')); on('dk-code-go', () => danger(() => 'replace the resolver’s code with ' + $('dk-code').value.trim(), (P) => X.upgrade(P, $('dk-code').value.trim()), 'The resolver runs the new code.'));
  on('dk-sub-go', () => danger((P) => 'attach the registry ' + $('dk-sub').value.trim() + ' to ' + P.name, (P) => X.setSpace(P, $('dk-sub').value.trim() || 'x'), 'The registry is attached.')); on('dk-sub-off', () => danger((P) => 'detach the registry of the names below ' + P.name, (P) => X.setSpace(P, ''), 'No registry is attached.')); on('dk-call-go', () => danger(() => 'send this call', () => X.raw($('dk-call-to').value.trim(), $('dk-call-data').value), 'The call went through.'));
  return { open, who, peek, showTx, reason };
}
