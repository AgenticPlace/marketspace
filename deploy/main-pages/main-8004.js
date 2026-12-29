/* main-8004.js: the listing step. Puts the agent in the ERC-8004 registry on Base, held by the agent's own account.
 *
 * ERC-8004 is a public list of agents: a number (agentId) and one file saying what the agent is and where its wallet
 * is. It holds no money and gives no rights. Here the file goes on the chain whole, as a data: address, so no web
 * host can change what the list says.
 *
 * The transaction is sent THROUGH the iNFT's own account (ERC-6551): iNFTAccount.execute(registry, register(file)).
 * The agentId is then held by that account, not by the person, so it moves with the iNFT when the iNFT is sold or
 * given away. Rehearsed on a copy of Base, 2026-12-25: the listing was owned by the token's account, and after a
 * transfer only the new holder could act for it.
 *
 * No library: the call data is written out. Addresses come from chains.json. The wallet is asked for one signature,
 * or two when the iNFT's account has not been created yet. Every call is tried as a free dry run first. */
(() => {
  'use strict';
  const CHAIN = 8453, HEX = '0x' + CHAIN.toString(16);
  const SEL = { execute: '0x51945447', create: '0x8a54c52f', account: '0x246a0021', register: '0xf2c298be', ownerOf: '0x6352211e' };
  const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const TYPE = 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', MAX = 8192;
  const $ = (id) => document.getElementById(id);
  const btn = $('mx-list'), out = $('mx-list-msg'); if (!btn || !out) return;
  const say = (t, bad) => { out.textContent = t || ''; out.classList.toggle('bad', !!bad); };
  // What the visitor sees being built: each part of the work, as it starts and as the chain confirms it.
  const WORK = [['account', 'The agent\'s own account'], ['file', 'The file that is listed'], ['dry', 'A free dry run'], ['sign', 'Your signature'], ['chain', 'On Base'], ['back', 'Read back from the list']];
  const work = $('mx-list-work');
  function plan() { if (!work) return; work.hidden = false; work.replaceChildren(...WORK.map(([k, t]) => { const li = document.createElement('li'); li.id = 'mx-w-' + k; li.dataset.state = 'waiting'; const b = document.createElement('b'); b.textContent = t; const sp = document.createElement('span'); li.append(b, sp); return li; })); }
  // href: where anyone can see that part of the work for themselves, on the public explorer
  function at(k, state, text, href) {
    const li = $('mx-w-' + k); if (!li) return; li.dataset.state = state; const sp = li.lastChild; sp.textContent = text ? ' ' + text : '';
    if (href && /^https:\/\//.test(href)) { const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'public record'; sp.append(' · ', a); }
  }
  // the same trace and ledger as the rest of the page (mindx-names.js), so the whole build is one record
  const trace = (t, bad) => { try { window.MindxTrace && window.MindxTrace.step(t, bad); } catch (e) { /* the record never stops the work */ } };
  const book = (row) => { try { return window.MindxTrace ? window.MindxTrace.book(row) : null; } catch (e) { return null; } };
  // what was sent is kept in this browser, so a closed tab or a reload goes on from the chain instead of starting again
  const KEEP = 'apListing', kept = () => { try { const j = JSON.parse(localStorage.getItem(KEEP) || '{}'); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; } };
  const keep = (id, v) => { try { const j = kept(); j[id] = { ...(j[id] || {}), ...v }; localStorage.setItem(KEEP, JSON.stringify(j)); } catch (e) { /* a private window: nothing is kept */ } };

  // ------------------------------------------------------------ bytes
  const word = (v) => BigInt(v).toString(16).padStart(64, '0'), addr = (a) => a.slice(2).toLowerCase().padStart(64, '0');
  const hex = (bytes) => { let s = ''; for (const b of bytes) s += b.toString(16).padStart(2, '0'); return s; };
  const padded = (h) => h + '0'.repeat((64 - (h.length % 64)) % 64);
  const dyn = (h) => word(h.length / 2) + padded(h);                                   // a bytes or string value
  const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
  const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || ''), same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

  /** the file that is listed: what the agent is, its name, its token and its wallet */
  function file(name, id, account, inft, about) {
    return { type: TYPE, name, description: (about ? about + (/[.!?]$/.test(about) ? ' ' : '. ') : 'The agent at ' + name + '. ') + 'Its identity is iNFT #' + id + ' on Base; this entry is held by that token\'s own account.', image: '',
      services: [{ name: 'ENS', endpoint: name, version: 'v1' }, { name: 'agentWallet', endpoint: 'eip155:' + CHAIN + ':' + account }, { name: 'iNFT', endpoint: 'eip155:' + CHAIN + '/erc721:' + inft + '/' + id }],
      x402Support: false, active: true, registrations: [], supportedTrust: ['reputation'] };
  }
  const dataUri = (f) => 'data:application/json;base64,' + b64(new TextEncoder().encode(JSON.stringify(f)));
  const registerData = (uri) => SEL.register + word(32) + dyn(hex(new TextEncoder().encode(uri)));
  const executeData = (to, data) => SEL.execute + addr(to) + word(0) + word(128) + word(0) + dyn(data.slice(2));
  const tokenArgs = (D, id) => addr(D.iNFTAccount) + word(0) + word(CHAIN) + addr(D.iNFT_7857) + word(id);

  // ------------------------------------------------------------ the chain
  let D = null, n = 0;
  async function rpc(method, params) {
    const r = await fetch(D.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }), signal: AbortSignal.timeout(25000) });
    const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'refused'); e.data = j.error.data; throw e; } return j.result;
  }
  const call = (to, data, from) => rpc('eth_call', [from ? { to, data, from } : { to, data }, 'latest']);
  const wallet = () => (window.MindxWallet && window.MindxWallet()) || (window.APLogin && window.APLogin.provider && window.APLogin.provider()) || window.ethereum || null;
  async function receipt(hash) {
    for (let i = 0; i < 90; i++) { const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null); if (r) return r; await new Promise((ok) => setTimeout(ok, 2000)); }
    throw new Error('The transaction was sent but Base has not shown it yet. Look it up: ' + D.explorer + '/tx/' + hash);
  }
  const cost = (r) => Number(BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || '0x0')) / 1e18;
  const why = (e) => (e && e.code === 4001) ? 'You declined in the wallet. Nothing was sent.' : (e && (e.shortMessage || e.message)) || 'It did not go through.';

  async function load() {
    if (!D) { const c = await (await fetch('chains.json', { cache: 'no-cache' })).json(); D = c.inft && c.inft[String(CHAIN)]; try { const o = JSON.parse(localStorage.getItem('mindxNames') || '{}'); if (D && o.agentRpc) D = { ...D, rpc: o.agentRpc }; } catch (e) { /* no test override */ } }
    if (!D || !isAddr(D.identity) || !isAddr(D.ERC6551Registry) || !isAddr(D.iNFTAccount) || !isAddr(D.iNFT_7857)) throw new Error('This page has no ERC-8004 registry for Base in chains.json.');
  }
  /** the listing in a receipt: the registry's own Transfer to the agent's account */
  function found(r, account) { const log = (r.logs || []).find((l) => same(l.address, D.identity) && l.topics[0] === TRANSFER && l.topics.length === 4 && same('0x' + l.topics[2].slice(-40), account)); return log ? BigInt(log.topics[3]).toString() : null; }
  /** the last word is the list's: who holds the entry now */
  async function finish(id, agentId, account) {
    at('back', 'working', 'asking the list who holds agentId ' + agentId + '…');
    const by = '0x' + (await call(D.identity, SEL.ownerOf + word(agentId))).slice(-40), ok = same(by, account);
    at('back', ok ? 'done' : 'failed', 'agentId ' + agentId + ' is held by ' + by + (ok ? ', the agent\'s own account' : ''), D.explorer + '/nft/' + D.identity + '/' + agentId);
    trace('The list: agentId ' + agentId + ' is held by ' + by + '.', !ok); keep(id, { agentId, pending: null });
    const f = $('mx-agent'); f.value = agentId; f.dispatchEvent(new Event('input', { bubbles: true }));   // the page reads it back too
    if (ok) say('Built. Your agent is listed as agentId ' + agentId + ', held by its own account. It goes wherever the iNFT goes. Next: its first memory.');
  }
  async function list() {
    const id = ($('mx-inft').value || '').trim().replace(/^#/, ''), label = ($('mx-name').value || '').trim().toLowerCase().replace(/\.mindx\.eth$/, '');
    if (!/^[1-9][0-9]{0,77}$/.test(id)) return say('The iNFT\'s number is needed first: the listing is made by that token\'s account.', true);
    if (!/^[a-z0-9-]{1,63}$/.test(label) || label.startsWith('-') || label.endsWith('-')) return say('Type the agent\'s name first. The listing carries it.', true);
    const p = wallet(); if (!p) return say('No wallet was found in this browser.', true);
    btn.disabled = true; plan(); let now = 'account';
    const name = label + '.mindx.eth'; trace('Start: list ' + name + ' (iNFT #' + id + ') in ERC-8004 on Base.');
    try {
      await load(); say('Asking the wallet…');
      const me = (await p.request({ method: 'eth_requestAccounts' }))[0];
      if ((await p.request({ method: 'eth_chainId' })) !== HEX) await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: HEX }] });
      trace('Wallet ' + me + ' on Base.'); say('Reading Base…'); at('account', 'working', 'reading…');
      const holder = '0x' + (await call(D.iNFT_7857, SEL.ownerOf + word(id))).slice(-40);
      if (!same(holder, me)) throw new Error('iNFT #' + id + ' is held by ' + holder + ', not by the wallet you connected. Only its holder can list it.');
      const account = '0x' + (await call(D.ERC6551Registry, SEL.account + tokenArgs(D, id))).slice(-40);
      if ((await rpc('eth_getCode', [account, 'latest'])).length <= 2) {
        at('account', 'working', 'not made yet. Sign once to make it (anyone may, once)'); say('First signature: make the agent\'s own account.');
        const h = await p.request({ method: 'eth_sendTransaction', params: [{ from: me, to: D.ERC6551Registry, data: SEL.create + tokenArgs(D, id) }] });
        trace('Signed and sent: ' + h + ' (make the account).'); at('account', 'working', 'sent, waiting for Base…');
        const r = await receipt(h); await book({ chain: 'eip155:' + CHAIN, from: me, tx: h, url: D.explorer + '/tx/' + h, amount: cost(r), kind: 'account', name, target: D.ERC6551Registry, note: (r.status === '0x1' ? '' : 'FAILED; ') + 'the account of iNFT #' + id + '; block ' + parseInt(r.blockNumber, 16) });
        if (r.status !== '0x1') throw new Error('Making the account failed on the chain.');
        trace('The account is made, in block ' + parseInt(r.blockNumber, 16) + '.');
      }
      at('account', 'done', account, D.explorer + '/address/' + account); now = 'file';
      const f = file(name, id, account, D.iNFT_7857, (($('mx-about') || {}).value || '').trim().slice(0, 400)), uri = dataUri(f);
      if (uri.length > MAX) throw new Error('The file is too long to list.');
      at('file', 'done', f.services.length + ' entries, ' + uri.length + ' bytes, written whole to the chain'); now = 'dry';
      const data = executeData(D.identity, registerData(uri));
      at('dry', 'working', 'asking Base whether it would go through…'); say('Trying it as a free dry run…');
      await call(account, data, me);                                                    // refused here: nothing is signed
      at('dry', 'done', 'it would go through'); trace('Dry run passed.'); now = 'sign';
      at('sign', 'working', 'waiting for your wallet…'); say('Sign in the wallet: list ' + name + ', held by the agent\'s account.');
      const hash = await p.request({ method: 'eth_sendTransaction', params: [{ from: me, to: account, data }] });
      keep(id, { pending: hash, account, name, at: new Date().toISOString() });
      at('sign', 'done', 'signed'); trace('Signed and sent: ' + hash); now = 'chain';
      at('chain', 'working', 'sent, waiting for a block…', D.explorer + '/tx/' + hash); say('Your signature started it. Waiting for Base…');
      const t0 = Date.now(), r = await receipt(hash), block = parseInt(r.blockNumber, 16), agentId = r.status === '0x1' ? found(r, account) : null;
      await book({ chain: 'eip155:' + CHAIN, from: me, tx: hash, url: D.explorer + '/tx/' + hash, amount: cost(r), kind: 'listing', name, target: D.identity, note: (r.status === '0x1' ? (agentId ? 'agentId ' + agentId + '; ' : '') : 'FAILED: reverted; gas only; ') + 'ERC-8004 through the account of iNFT #' + id + '; block ' + block + ', gas used ' + parseInt(r.gasUsed, 16) });
      if (r.status !== '0x1') { keep(id, { pending: null }); throw new Error('The listing failed on the chain: ' + D.explorer + '/tx/' + hash); }
      at('chain', 'done', 'block ' + block + ', after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s', D.explorer + '/tx/' + hash); trace('In block ' + block + ', gas used ' + parseInt(r.gasUsed, 16) + ' (' + cost(r).toFixed(8) + ' ETH).'); now = 'back';
      if (!agentId) throw new Error('The transaction went through, but no listing was found in it: ' + D.explorer + '/tx/' + hash);
      await finish(id, agentId, account);
    } catch (e) { at(now, 'failed', why(e)); trace(why(e), true); say(why(e), true); }
    btn.disabled = false;
  }
  /** A listing that was sent before this page was closed: go on from the chain, sign nothing. */
  async function resume() {
    const id = ($('mx-inft').value || '').trim().replace(/^#/, ''), k = kept()[id]; if (!k || btn.disabled) return;
    if (k.agentId && !$('mx-agent').value.trim()) { const f = $('mx-agent'); f.value = k.agentId; f.dispatchEvent(new Event('input', { bubbles: true })); return say('From your record in this browser: listed as agentId ' + k.agentId + '.'); }
    if (!k.pending) return;
    btn.disabled = true;
    try {
      await load(); plan(); for (const w of ['account', 'file', 'dry', 'sign']) at(w, 'done', w === 'account' ? k.account : w === 'sign' ? 'signed ' + (k.at || '').slice(0, 16).replace('T', ' ') + ' UTC' : '');
      at('chain', 'working', 'reading ' + k.pending.slice(0, 12) + '…'); say('You sent this listing earlier. Reading what Base says about it…'); trace('Continuing: the listing sent as ' + k.pending + '.');
      const r = await rpc('eth_getTransactionReceipt', [k.pending]);
      if (!r) { at('chain', 'working', 'not in a block yet'); say('Sent earlier, not in a block yet. Look again in a moment: ' + D.explorer + '/tx/' + k.pending); }
      else if (r.status !== '0x1') { keep(id, { pending: null }); at('chain', 'failed', 'reverted'); say('The listing you sent earlier failed on the chain. You can send it again.', true); }
      else { at('chain', 'done', 'block ' + parseInt(r.blockNumber, 16), D.explorer + '/tx/' + k.pending); const agentId = found(r, k.account); if (agentId) await finish(id, agentId, k.account); }
    } catch (e) { say(why(e), true); }
    btn.disabled = false;
  }
  $('mx-inft').addEventListener('input', () => setTimeout(resume, 400)); setTimeout(resume, 1500);
  btn.addEventListener('click', list);
  window.Main8004 = { file, dataUri, registerData, executeData };                      // for the page's own checks
})();
