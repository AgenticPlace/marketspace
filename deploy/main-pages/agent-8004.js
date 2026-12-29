// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* agent-8004.js: the whole agent-8004.json, the file an agent has in the public list (ERC-8004), and how an agent that is
 * already in the list comes into the suite.
 *
 * Every part of the file is a toggle, on until it is switched off. A part that is on goes into the file when there is
 * something true to say: a THOT once it is anchored, a service once its address is typed. Until then it waits, and says
 * so; "Update the listing" writes it later. The file is made here and shown whole. main-8004.js sends it.
 *
 * Bringing one in: when a wallet is connected, our registry service is asked which entries that wallet holds, and the
 * chain is asked whether that is so. Only the holder of an entry can bring it in. Signs nothing. */
(() => {
  'use strict';
  const TYPE = 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', CHAIN = 8453, LIST = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
  const SITE = 'https://agenticplace.pythai.net/marketspace/main/', SERVICE = 'https://agenticplace.pythai.net/api', KEEP = 'apFile';
  /** [id, the word on the toggle, what it waits for]. The words are the page's; the names in the file are the standard's */
  const PARTS = [
    ['ens', 'Name'], ['wallet', 'Its wallet', 'the iNFT'], ['inft', 'iNFT', 'the iNFT'], ['web', 'Web page'], ['skills', 'Skills', 'a template'], ['image', 'Picture', 'an address'],
    ['mcp', 'MCP', 'an address'], ['a2a', 'A2A', 'an address'], ['x402', 'x402 payments', 'a service address'], ['thot', 'THOT', 'its first memory'], ['dnft', 'dNFT', 'its first state'], ['trust', 'Reputation'], ['self', 'Its own number', 'the listing']];
  const FIELDS = [['web', 'Web page', 'https://… (else its profile page here)'], ['image', 'Picture', 'https://…/picture.png'], ['mcp', 'MCP address, for other agents to use its tools', 'https://…/mcp'], ['a2a', 'A2A card, for other agents to talk to it', 'https://…/.well-known/agent-card.json']];
  const OURS = { ens: 'ENS', wallet: 'agentWallet', inft: 'iNFT', web: 'web', mcp: 'MCP', a2a: 'A2A', thot: 'THOT', dnft: 'dNFT' };
  const $ = (id) => document.getElementById(id), make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
  const line = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const url = (v) => { v = String(v || '').trim(); if (!v || v.length > 300 || /\s/.test(v)) return ''; try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? v : ''; } catch (e) { return ''; } };
  const pic = (v) => url(v) || (/^(ipfs|ar):\/\/[^\s]{10,200}$/.test(String(v || '').trim()) ? String(v).trim() : '');

  /** the file. f: the facts {name, id, account, inft, about, agentId, web, image, mcp, a2a, skills, thot, dnft}; want(part): is it on;
   *  old: the file that is there now, whose other entries are kept */
  function file(f, want, old) {
    const S = [], at = 'eip155:' + CHAIN, was = old && Array.isArray(old.services) ? old.services.filter((s) => s && typeof s === 'object') : [];
    const keep = (name, endpoint) => was.find((s) => s.name === name && s.endpoint === endpoint);   // the same address: whatever else was said about it stays
    const put = (part, endpoint, more) => { if (want(part) && endpoint) S.push(keep(OURS[part], endpoint) || { name: OURS[part], endpoint, ...more }); };
    put('web', url(f.web) || SITE + 'registrar/profile.html?name=' + encodeURIComponent(f.name)); put('mcp', url(f.mcp)); put('a2a', url(f.a2a)); put('ens', f.name, { version: 'v1' });
    put('wallet', f.account && at + ':' + f.account); put('inft', f.id && f.inft && at + '/erc721:' + f.inft + '/' + f.id); put('dnft', f.dnft && at + '/erc721:' + f.dnft + '/' + f.id); put('thot', f.thot && at + '/erc721:' + f.thot);
    const names = Object.values(OURS), here = at + ':'; S.push(...was.filter((s) => !names.includes(s.name) || (s.name === 'agentWallet' && !String(s.endpoint).startsWith(here))));   // what we do not know, and wallets on other chains
    const service = !!((want('web') && url(f.web)) || (want('mcp') && url(f.mcp)) || (want('a2a') && url(f.a2a))), skills = (f.skills || []).map((s) => line(s, 160)).filter(Boolean).slice(0, 12);
    const own = f.agentId ? { agentId: Number(f.agentId), agentRegistry: at + ':' + LIST } : null, others = (old && Array.isArray(old.registrations) ? old.registrations : []).filter((r) => r && r.agentRegistry && String(r.agentRegistry).toLowerCase() !== (at + ':' + LIST).toLowerCase());
    const J = { ...(old && typeof old === 'object' && !Array.isArray(old) ? old : {}), type: TYPE, name: f.name, description: (f.about ? f.about + (/[.!?]$/.test(f.about) ? ' ' : '. ') : 'The agent at ' + f.name + '. ') + 'Its identity is iNFT #' + f.id + ' on Base; this entry is held by that token\'s own account.',
      image: want('image') ? pic(f.image) : '', services: S, x402Support: want('x402') && service, active: true, registrations: [...others, ...(want('self') && own ? [own] : [])], supportedTrust: want('trust') ? ['reputation'] : [] };
    if (want('skills') && skills.length) J.capabilities = skills; else delete J.capabilities; return J;
  }
  /** read a file that is on the chain; null when it is kept elsewhere or cannot be read */
  function parse(uri) {
    const m = /^data:application\/json[^,]*,/i.exec(uri || ''); if (!m) return null; const t = uri.slice(m[0].length);
    try { const j = JSON.parse(/;base64,$/i.test(m[0]) ? new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0))) : decodeURIComponent(t)); return j && typeof j === 'object' && !Array.isArray(j) ? j : null; } catch (e) { return null; }
  }
  /** what an entry says that the forms can use */
  function take(j) {
    const s = j && Array.isArray(j.services) ? j.services : j && Array.isArray(j.endpoints) ? j.endpoints : [], of = (n) => { const x = s.find((e) => e && typeof e.name === 'string' && e.name.toLowerCase() === n); return x && typeof x.endpoint === 'string' ? x.endpoint : ''; };
    const web = url(of('web')); return { name: line(j && j.name, 80), about: line(j && j.description, 400).replace(/ ?Its identity is iNFT #\d+ on Base; this entry is held by that token's own account\.$/, ''), ens: line(of('ens'), 80).toLowerCase(), web: web.startsWith(SITE) ? '' : web, mcp: url(of('mcp')), a2a: url(of('a2a')), image: pic(j && j.image) };
  }
  /** a prefix made of the agent's own name */
  const prefix = (t) => (/\.mindx\.eth$/.test(t.ens) ? t.ens.slice(0, -10) : t.name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/, '');
  window.Agent8004 = { PARTS, file, parse, take, prefix, LIST };

  /* ---------- the panel ---------- */
  const box = $('a8-box'); let K = {}; try { K = JSON.parse(sessionStorage.getItem(KEEP) || '{}') || {}; } catch (e) { /* a private window */ } if (typeof K !== 'object') K = {};
  let off = new Set(Array.isArray(K.off) ? K.off : []), old = null, chain = {};
  const store = () => { try { sessionStorage.setItem(KEEP, JSON.stringify({ off: [...off], for: K.for, ...Object.fromEntries(FIELDS.map(([k]) => [k, K[k] || ''])) })); } catch (e) { /* kept while the page is open */ } };
  const on = (id) => !off.has(id), val = (id) => (($(id) || {}).value || '').trim();
  function facts() {
    const l = val('mx-name').toLowerCase().replace(/\.mindx\.eth$/, ''), F = window.ApFlow || {}, id = val('mx-inft').replace(/^#/, '');
    return { name: (l || 'yourname') + '.mindx.eth', id: id || '…', about: val('mx-about').slice(0, 400), skills: F.skills ? F.skills() : [], agentId: chain.agentId || '', account: chain.id === id ? chain.account : '', inft: chain.inft, thot: chain.id === id ? chain.thot : '', dnft: chain.id === id ? chain.dnft : '', image: K.image || (F.seen && F.seen().img) || val('mt-image'), web: K.web, mcp: K.mcp, a2a: K.a2a };
  }
  /** which parts are in the file now, and which are on but wait */
  const waits = (f) => ({ wallet: !f.account, inft: f.id === '…', skills: !(f.skills || []).length, image: !pic(f.image), mcp: !url(f.mcp), a2a: !url(f.a2a), x402: !(url(f.web) || url(f.mcp) || url(f.a2a)), thot: !f.thot, dnft: !f.dnft, self: !f.agentId });
  function draw() {
    if (!box || !box.firstChild) return; const f = facts(), w = waits(f), J = file(f, on, old), n = PARTS.filter(([id]) => on(id)).length, in_ = PARTS.filter(([id]) => on(id) && !w[id]).length;
    for (const [id, , need] of PARTS) { const i = $('a8-' + id), l = i.closest('label'); i.checked = on(id); l.classList.toggle('waits', on(id) && !!w[id]); l.title = !on(id) ? 'Left out' : w[id] ? 'On. It waits for ' + need : 'In the file'; const s = l.querySelector('small'); s.textContent = on(id) && w[id] ? 'waits for ' + need : ''; }
    for (const [k] of FIELDS) { const i = $('a8-f-' + k), bad = !!i.value.trim() && !(k === 'image' ? pic : url)(i.value); i.setAttribute('aria-invalid', String(bad)); }
    $('a8-pre').textContent = JSON.stringify(J, null, 1); $('a8-say').textContent = in_ + ' of ' + n + ' parts are in the file now' + (in_ < n ? '; the others join when they exist, with “Update the listing”.' : '.');
  }
  function panel() {
    if (!box) return;
    const pills = make('div', { className: 'ms-pills', role: 'group' }); pills.setAttribute('aria-label', 'What the file carries');
    for (const [id, word] of PARTS) { const i = make('input', { type: 'checkbox', id: 'a8-' + id, checked: on(id) }); i.addEventListener('change', () => { if (i.checked) off.delete(id); else off.add(id); store(); draw(); }); pills.append(make('label', {}, i, word, make('small'))); }
    const more = make('details', {}, make('summary', { textContent: 'Its addresses, if it has any' })), inner = make('div', { className: 'a8-f' });
    for (const [k, word, eg] of FIELDS) { const i = make('input', { id: 'a8-f-' + k, type: 'url', maxLength: 300, autocomplete: 'off', placeholder: eg, value: K[k] || '' }); i.spellcheck = false; i.addEventListener('input', () => { i.dataset.mine = '1'; K[k] = i.value.trim(); store(); draw(); }); inner.append(make('label', { htmlFor: i.id, textContent: word }), i); } more.append(inner);
    const save = make('button', { type: 'button', className: 'on-act', id: 'a8-get', textContent: 'Download agent-8004.json' }); save.addEventListener('click', () => { const a = make('a', { href: URL.createObjectURL(new Blob([$('a8-pre').textContent + '\n'], { type: 'application/json' })), download: 'agent-8004.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); });
    box.replaceChildren(make('p', { className: 'a8-h', textContent: 'What its file carries' }), pills, make('p', { className: 'tool-msg', id: 'a8-say' }), more, make('details', {}, make('summary', { textContent: 'See agent-8004.json' }), make('pre', { id: 'a8-pre', tabIndex: 0 }), make('p', {}, save))); draw();
  }
  /** what main-8004.js has read from the chain, and the file that is there now */
  function know(c, now) { chain = { ...chain, ...c }; if (now !== undefined) { old = now; if (now) fill(take(now)); } draw(); }
  function fill(t, force) { for (const [k] of FIELDS) { const i = $('a8-f-' + k); if (t[k] && (force || !K[k]) && !(i && i.dataset.mine)) { K[k] = t[k]; if (i) i.value = t[k]; } } store(); draw(); }
  Object.assign(window.Agent8004, { on, facts, know, fill, build: (f) => file({ ...facts(), ...f }, on, old), forget: () => { chain = {}; old = null; draw(); } });
  panel(); if (box) { document.addEventListener('input', (e) => { if (e.target && /^(mx-|mt-)/.test(e.target.id || '')) draw(); }); window.addEventListener('apflow', draw); }

  /* ---------- bring in an agent that is listed already ---------- */
  const form = $('a8-in'); if (!form) return; const say = (t, bad) => { const p = $('a8-in-say'); p.textContent = t || ''; p.classList.toggle('bad', !!bad); };
  let node = 'https://mainnet.base.org', me = '', busy = false; fetch('chains.json').then((r) => r.json()).then((c) => { node = c.inft[String(CHAIN)].rpc; try { node = JSON.parse(localStorage.getItem('mindxNames') || '{}').agentRpc || node; } catch (e) { /* no test override */ } }).catch(() => {});
  const call = async (data) => { const j = await (await fetch(node, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: LIST, data }, 'latest'] }), signal: AbortSignal.timeout(20000) })).json(); if (j.error) { const e = new Error(j.error.message || 'refused'); e.no = /revert/i.test(e.message); throw e; } return j.result; };
  const word = (id) => BigInt(id).toString(16).padStart(64, '0'), str = (h) => { const b = h.slice(2), n = parseInt(b.slice(64, 128), 16) || 0; return new TextDecoder().decode(Uint8Array.from((b.slice(128, 128 + n * 2).match(/../g) || []), (x) => parseInt(x, 16))); };
  const wallet = () => (window.MindxWallet && window.MindxWallet()) || null;
  async function account(ask) { const p = wallet(); if (!p) return ''; try { return String((await p.request({ method: ask ? 'eth_requestAccounts' : 'eth_accounts' }))[0] || ''); } catch (e) { return ''; } }
  async function bring(id) {
    if (busy) return; if (!/^(0|[1-9][0-9]{0,30})$/.test(id)) return say('Type the number the agent has in the list, its agentId.', true); busy = true; say('Reading agentId ' + id + ' on Base…');
    try {
      const who = await account(true); if (!who) { say('Connect the wallet that holds the entry first.', true); const c = $('mx-connect'); if (c && !c.hidden) { $('a8-id').value = id; c.click(); } return; }
      let by; try { by = '0x' + (await call('0x6352211e' + word(id))).slice(-40); } catch (e) { if (e.no) return say('There is no agentId ' + id + ' on Base.', true); throw e; }
      if (by.toLowerCase() !== who.toLowerCase()) return say('agentId ' + id + ' is held by ' + by + ', not by the wallet you connected. Only its holder can bring it in.', true);
      const uri = str(await call('0xc87b56dd' + word(id))), j = parse(uri); let t = take(j);
      if (!j) { const r = await fetch(SERVICE + '/agents?chain=8453&sort=created_at&dir=desc&limit=200&q=' + who, { signal: AbortSignal.timeout(15000) }).then((x) => x.json()).catch(() => null), a = ((r && r.data) || []).find((x) => x && x.chain_id === CHAIN && String(x.token_id) === id && String(x.agent_id).toLowerCase().includes(LIST.toLowerCase())); if (a) t = take({ name: a.name, description: a.description }); }
      const label = prefix(t); if (window.ApFlow && window.ApFlow.bring) window.ApFlow.bring({ name: label, agent: id, about: t.about, img: t.image }); fill(t, true);
      say((t.name ? t.name + ', ' : '') + 'agentId ' + id + ', is in.' + (label ? ' Its prefix is ' + label + '.' : ' Choose its prefix.') + ' Mint its iNFT, then one signature moves the entry into the iNFT\'s account: the number and its feedback stay.' + (j ? '' : ' Its file is kept elsewhere, so look over what was filled in.'));
      const f = $('mx-label'); if (f) f.scrollIntoView({ block: 'center' });
    } catch (e) { say('It could not be read just now. Try again in a moment.', true); } finally { busy = false; }
  }
  /** the entries of the connected wallet, each one press away */
  async function mine() {
    const who = await account(false); if (!who || who === me) return; me = who; const out = $('a8-mine'); out.replaceChildren();
    try {
      if (BigInt(await call('0x70a08231' + who.slice(2).toLowerCase().padStart(64, '0'))) === 0n) return; const typed = $('a8-id').value.trim(); if (typed) say('Connected. Press “Bring it in”.');
      const r = await (await fetch(SERVICE + '/agents?chain=8453&sort=created_at&dir=desc&limit=6&q=' + who, { signal: AbortSignal.timeout(15000) })).json(); if (who !== me) return;
      for (const a of (r.data || []).filter((a) => a && a.chain_id === CHAIN && String(a.owner_address).toLowerCase() === who.toLowerCase() && String(a.agent_id).toLowerCase().includes(LIST.toLowerCase()))) { const id = String(a.token_id), b = make('button', { type: 'button', className: 'cta', textContent: 'Bring in ' + (line(a.name, 40) || 'agent') + ', ' + id }); b.addEventListener('click', () => bring(id)); out.append(b); }
      if (out.firstChild) out.prepend(make('span', { textContent: 'Your wallet holds:' }));
    } catch (e) { /* the number can still be typed */ }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); bring($('a8-id').value.trim().replace(/^#/, '')); }); document.addEventListener('aplogin', () => setTimeout(mine, 300)); setInterval(() => { if (!document.hidden) mine(); }, 3000);
  Object.assign(window.Agent8004, { bring });
})();
