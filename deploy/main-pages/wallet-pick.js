// SPDX-License-Identifier: GPL-3.0-only OR Apache-2.0
/* wallet-pick.js: choosing a wallet, in two popups. First this page's: every wallet the browser announces (EIP-6963), or,
 * on a phone with none, this page opened inside a wallet's own app. Then the wallet's own: it is asked which account to
 * share, so its account chooser opens even when an account was shared before (wallet_requestPermissions, EIP-2255). A
 * wallet without that is asked for its accounts the plain way. Nothing is signed here, and no address is sent anywhere. */
const WALLETS = new Map(), KEY = 'wallet-pick';
let heard = null;
window.addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d && d.info && d.info.uuid && d.provider) { WALLETS.set(d.info.uuid, d); if (heard) heard(); } });
window.dispatchEvent(new Event('eip6963:requestProvider'));
export const wallets = () => (WALLETS.size ? [...WALLETS.values()] : window.ethereum ? [{ info: { uuid: 'browser', name: 'Browser wallet' }, provider: window.ethereum }] : []);
const idOf = (w) => w.info.rdns || w.info.name;
/** the wallet chosen last time, or the only one */
export function last() { let id = ''; try { id = localStorage.getItem(KEY) || ''; } catch (e) { /* private window */ } const l = wallets(); return l.find((w) => idOf(w) === id) || (l.length === 1 ? l[0] : null); }
export function forget() { try { localStorage.removeItem(KEY); } catch (e) { /* private window */ } }
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
const declined = (e) => !!e && (e.code === 4001 || /user rejected|user denied/i.test(e.message || ''));

/** The accounts the visitor shares from this wallet, chosen in the wallet's own popup. */
export async function accountsOf(p) {
  try { await p.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] }); }
  catch (e) { if (declined(e) || (e && e.code === -32002)) throw e; }   // -32002: a popup of this wallet is already open
  const a = await p.request({ method: 'eth_requestAccounts' }); if (!a || !a.length) throw new Error('The wallet gave no account.'); return a;
}
/** This page inside a wallet's own browser. Not offered for a page on this computer, which a phone cannot reach. */
function apps() {
  if (/^(127\.|localhost|\[::1\])/.test(location.host)) return [];
  const here = location.href, enc = encodeURIComponent(here);
  return [['MetaMask', 'https://metamask.app.link/dapp/' + here.replace(/^https?:\/\//, '')], ['Trust Wallet', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + enc], ['Rainbow', 'rainbow://dapp?url=' + enc]];
}
let open = null;
/** Opens the popup; answers { provider, name, account } or throws when it is closed. */
export function pick() {
  if (open) return open;
  open = new Promise((done, stop) => {
    const box = make('div', { id: 'wp', className: 'note wp' }); box.setAttribute('popover', 'auto'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'wp-h');
    const list = make('div', { className: 'wp-list' }), note = make('p', { className: 'tool-msg' }); note.setAttribute('role', 'status'); let ended = false, asking = false;
    const end = (f, v) => { if (ended) return; ended = true; heard = null; open = null; if (box.matches(':popover-open')) box.hidePopover(); box.remove(); f(v); };
    const draw = () => {
      if (asking) return; const l = wallets();
      list.replaceChildren(...l.map((w) => {
        const name = String(w.info.name || 'Browser wallet').slice(0, 40), pic = typeof w.info.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg)[;,]/.test(w.info.icon) ? make('img', { src: w.info.icon, alt: '' }) : make('span', { textContent: name[0].toUpperCase() });
        const b = make('button', { type: 'button', className: 'wp-w' }, make('i', {}, pic), make('b', { textContent: name }), make('small', { textContent: 'In this browser' }));
        b.addEventListener('click', async () => {
          asking = true; for (const x of list.children) x.disabled = true; b.lastChild.textContent = 'Choose the account in ' + name + '…'; note.className = 'tool-msg'; note.textContent = '';
          try { const a = await accountsOf(w.provider); try { localStorage.setItem(KEY, idOf(w)); } catch (e) { /* private window */ } end(done, { provider: w.provider, name, account: a[0] }); }
          catch (e) { asking = false; draw(); note.className = 'tool-msg bad'; note.textContent = declined(e) ? 'You declined in ' + name + '. Choose again when you are ready.' : e && e.code === -32002 ? name + ' is already asking. Open it to answer.' : name + ' could not connect: ' + String((e && e.message) || e).slice(0, 160); }
        }); return b;
      }), ...(l.length ? [] : apps().map(([n, href]) => make('a', { className: 'wp-w', href, rel: 'noopener' }, make('i', {}, make('span', { textContent: n[0] })), make('b', { textContent: n }), make('small', { textContent: 'Open this page in the app' })))));
      if (!l.length) note.textContent = 'No wallet was found in this browser.' + (list.children.length ? ' On a phone, open this page in your wallet.' : ' Open or install one, then reload the page.');
    };
    const x = make('button', { type: 'button', className: 'wp-x', textContent: '\u00d7' }); x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => box.hidePopover());
    box.append(make('div', { className: 'wp-top' }, make('h2', { id: 'wp-h', textContent: 'Choose your wallet' }), x), make('p', { className: 'tool-msg', textContent: 'Your wallet opens next, and asks which account to use. Connecting signs nothing and costs nothing.' }), list, note);
    box.addEventListener('toggle', (e) => { if (e.newState === 'closed' && !ended) end(stop, Object.assign(new Error('No wallet was chosen. Nothing was sent.'), { closed: true })); });
    document.body.append(box); heard = draw; draw(); box.showPopover(); const f = list.querySelector('.wp-w'); if (f) f.focus();
  });
  return open;
}
