/* login.js: public-facing wallet sign-in, after login333 (github.com/AgenticPlace, DeltaVerse login333).
   Copyright (C) 2026 Professor Codephreak · SPDX-License-Identifier: GPL-3.0-or-later
   The same steps and the same text as login333: challenge (the exact message, with a one-use nonce and an expiry)
   → the wallet signs → the signature is checked → a session { sub (CAIP-10), chain, address, exp, mode }.
   Signing proves the wallet is yours. It costs nothing and moves nothing; this file never asks for a transaction.

   A page published as plain files has no server, so by default the check is done here, in the browser
   (mode "local"): good for recognition in the page, and not something a server should trust.
   Give createLogin({ base: 'https://…/login333' }) the address of a login333 server and the challenge and the
   check are the server's, and the session carries its token (mode as the server says). */
import { utf8, unhex, hex, base58, unbase58, recoverAddress, personalHash, checksum, isEvmAddress, ed25519Verify } from './crypto.js';

const KEY = 'recognized.session', SOLANA = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const ORDER = ['solflare', 'phantom', 'metamask', 'metamask flask'];          // the order the chooser lists them in
const rank = (name) => { const i = ORDER.indexOf(String(name).toLowerCase()); return i < 0 ? ORDER.length : i; };

/* every wallet this browser offers: EIP-6963 announcements, the old window.ethereum, and Solana providers */
export async function wallets(wait = 250) {
  const found = new Map();
  const evm = (name, provider, icon) => { if (provider && !found.has('evm:' + name)) found.set('evm:' + name, { id: 'evm:' + name, name, family: 'evm', icon: icon || '', provider }); };
  const on = (e) => { const d = e.detail; if (d && d.info && d.provider) evm(d.info.name, d.provider, /^data:image\//.test(d.info.icon || '') ? d.info.icon : ''); };
  window.addEventListener('eip6963:announceProvider', on);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((r) => setTimeout(r, wait));
  window.removeEventListener('eip6963:announceProvider', on);
  const hasEvm = [...found.values()].some((w) => w.family === 'evm');
  if (!hasEvm && window.ethereum) evm(window.ethereum.isMetaMask ? 'MetaMask' : 'Browser wallet', window.ethereum);
  const sol = (name, provider) => { if (provider && typeof provider.signMessage === 'function') found.set('sol:' + name, { id: 'sol:' + name, name, family: 'solana', icon: '', provider }); };
  sol('Solflare', window.solflare && window.solflare.isSolflare ? window.solflare : null);
  sol('Phantom', window.phantom && window.phantom.solana);
  sol('Backpack', window.backpack);
  return [...found.values()].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}

const nonce = () => { const b = crypto.getRandomValues(new Uint8Array(12)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
/* the text login333 writes (server/core.mjs), word for word in shape */
export function messageFor({ domain, uri, statement, family, chainRef, address, nonce, issued, expires }) {
  return `${domain} wants you to sign in with your ${family === 'evm' ? 'Ethereum' : 'Solana'} account:\n${address}\n\n${statement}\n\n` +
    `URI: ${uri}\nVersion: 1\nChain ID: ${chainRef}\nNonce: ${nonce}\nIssued At: ${issued}\nExpiration Time: ${expires}`;
}

export function createLogin(opts = {}) {
  const statement = opts.statement || 'Sign in. This proves you hold this wallet. It costs nothing and moves nothing.';
  const base = opts.base ? String(opts.base).replace(/\/+$/, '') : '', hours = opts.sessionHours || 12, minutes = opts.nonceMinutes || 10;
  const used = new Set(); let current = null, wallet = null;
  const keep = (s) => { current = s; try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY); } catch (e) {} };
  const api = async (path, init) => { const r = await fetch(base + path, init), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The login server answered ' + r.status + '.'); return j; };

  async function address(w) {
    if (w.family === 'evm') {
      const a = await w.provider.request({ method: 'eth_requestAccounts' });
      if (!a || !isEvmAddress(a[0])) throw new Error('The wallet gave no account.');
      let chain = 1; try { chain = parseInt(await w.provider.request({ method: 'eth_chainId' }), 16) || 1; } catch (e) {}
      return { address: checksum(a[0]), chainRef: String(chain), chain: 'eip155:' + chain };
    }
    const r = await w.provider.connect(), pk = (r && r.publicKey) || w.provider.publicKey;
    if (!pk) throw new Error('The wallet gave no account.');
    return { address: pk.toString(), chainRef: SOLANA, chain: SOLANA };
  }
  async function sign(w, who, message) {
    if (w.family === 'evm') return w.provider.request({ method: 'personal_sign', params: ['0x' + hex(utf8(message)), who.address] });
    const r = await w.provider.signMessage(utf8(message), 'utf8'); return base58(r.signature || r);
  }
  /* local check: does this signature over this text come from this address? → 'local' | 'erc1271' | 'unchecked' | false */
  async function check(w, who, message, signature) {
    if (w.family === 'evm') {
      let sig; try { sig = unhex(signature); } catch (e) { return false; }
      if (recoverAddress(personalHash(message), sig) === who.address.toLowerCase()) return 'local';
      // a contract wallet (ERC-1271) answers for itself: ask it, on the chain the wallet is on
      try {
        const data = '0x1626ba7e' + hex(personalHash(message)) + '40'.padStart(64, '0') + sig.length.toString(16).padStart(64, '0') + hex(sig).padEnd(Math.ceil(sig.length / 32) * 64, '0');
        const out = await w.provider.request({ method: 'eth_call', params: [{ to: who.address, data }, 'latest'] });
        return String(out).toLowerCase().startsWith('0x1626ba7e') ? 'erc1271' : false;
      } catch (e) { return false; }
    }
    const ok = await ed25519Verify(unbase58(who.address), utf8(message), unbase58(signature));
    return ok === null ? 'unchecked' : ok ? 'local' : false;
  }

  return {
    wallets,
    /* connected, not signed: the address a wallet shows. It proves nothing yet. */
    async connect(w) { const who = await address(w); wallet = w; return who; },
    async signIn(w) {
      const who = await address(w); wallet = w;
      if (base) {                                              // a login333 server: its challenge, its check, its token
        const ch = await api('/challenge?chain=' + encodeURIComponent(who.chain) + '&address=' + encodeURIComponent(who.address));
        const signature = await sign(w, { address: ch.address }, ch.message);
        const r = await api('/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nonce: ch.nonce, signature: String(signature).trim() }) });
        const s = { sub: r.sub, chain: r.chain, address: r.address, family: w.family, token: r.token, exp: r.exp, mode: r.mode || 'server', wallet: w.name }; keep(s); return s;
      }
      const now = new Date(), n = nonce(), exp = new Date(now.getTime() + minutes * 60e3);
      const message = messageFor({ domain: location.host || 'this page', uri: location.origin + location.pathname, statement, family: w.family, chainRef: who.chainRef, address: who.address, nonce: n, issued: now.toISOString(), expires: exp.toISOString() });
      const signature = await sign(w, who, message);
      if (used.has(n) || Date.now() > exp.getTime()) throw new Error('That sign-in request ran out. Start again.');
      used.add(n);                                             // one use, right or wrong
      const mode = await check(w, who, message, signature);
      if (!mode) throw new Error('That signature does not belong to ' + who.address + '.');
      const s = { sub: who.chain + ':' + who.address, chain: who.chain, address: who.address, family: w.family, exp: Date.now() + hours * 3600e3, mode, wallet: w.name, message, signature }; keep(s); return s;
    },
    session() {
      if (current && current.exp > Date.now()) return current;
      try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && s.exp > Date.now() && s.sub && s.address) return (current = s); } catch (e) {}
      keep(null); return null;
    },
    /* a true log out: the session goes, and the wallet is asked to forget this page where it can be asked */
    async signOut() {
      keep(null); const w = wallet; wallet = null; if (!w) return;
      try { if (w.family === 'evm') await w.provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] }); else if (w.provider.disconnect) await w.provider.disconnect(); } catch (e) {}
    },
  };
}
