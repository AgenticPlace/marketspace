/* bankon.js: is <label>.bankon.eth taken on Sepolia? Read through the Universal Resolver from the browser. Nothing is sent. */
import { createPublicClient, http } from 'https://esm.sh/viem@2.58.8';
import { sepolia, mainnet } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize } from 'https://esm.sh/viem@2.58.8/ens';
const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com', { timeout: 20000 }) });
const main = createPublicClient({ chain: mainnet, transport: http('https://ethereum-rpc.publicnode.com', { timeout: 20000 }) });
const $ = (id) => document.getElementById(id);
// Any full name (nick.eth, name.bankon.eth typed whole, a name under another parent) is looked up on Ethereum and on
// Sepolia, and a 0x address is looked up for its primary name. Nothing is sent; these are reads.
async function lookup(q) {
  const out = $('bn-out'); out.textContent = '';
  const line = (label, value, href) => { const p = document.createElement('div'); p.append(label + ': '); if (href) { const a = document.createElement('a'); a.href = href; a.rel = 'noopener'; a.textContent = value; a.className = 'mono'; p.append(a); } else p.append(value); out.append(p); };
  const first = (e) => String(e.shortMessage || e.message || e).split('\n')[0];
  if (/^0x[0-9a-fA-F]{40}$/.test(q)) {
    out.textContent = 'Looking up the primary name of ' + q + '…';
    const [m, s] = await Promise.allSettled([main.getEnsName({ address: q }), pub.getEnsName({ address: q })]);
    out.textContent = '';
    line('Ethereum', m.status === 'fulfilled' ? (m.value || 'no primary name') : 'could not be read (' + first(m.reason) + ')');
    line('Sepolia', s.status === 'fulfilled' ? (s.value || 'no primary name') : 'could not be read (' + first(s.reason) + ')');
    return;
  }
  let name; try { name = normalize(q); } catch { out.textContent = 'That is not a valid name.'; return; }
  out.textContent = 'Looking up ' + name + ' on Ethereum and Sepolia…';
  const [m, s] = await Promise.allSettled([main.getEnsAddress({ name }), pub.getEnsAddress({ name })]);
  out.textContent = '';
  const show = (net, r, base) => r.status !== 'fulfilled' ? line(net, 'could not be read (' + first(r.reason) + ')') : r.value ? line(name + ' on ' + net, r.value, base + r.value) : line(name + ' on ' + net, 'points at no address');
  show('Ethereum', m, 'https://etherscan.io/address/'); show('Sepolia', s, 'https://sepolia.etherscan.io/address/');
  const a = document.createElement('a'); a.href = '../ens.html?name=' + encodeURIComponent(name); a.textContent = 'See all its records';
  $('bn-next').append(a);
}
function price(label) {
  const n = label.length, paid = n <= 3 ? 100 : n === 4 ? 50 : n === 5 ? 20 : n === 6 ? 10 : n === 7 ? 5 : n === 8 ? 4 : n === 9 ? 3 : n === 10 ? 2 : 1;
  return paid + ' PAI, paid once' + (n >= 10 && /^[a-z0-9]+$/.test(label) ? ', or free if the desk keeps it' : '');
}
async function check() {
  $('bn-next').textContent = '';
  const raw = $('bn-label').value.trim();
  let label = raw.toLowerCase().replace(/\.bankon\.eth$/, '');
  if (!label) { $('bn-out').textContent = 'Type the name you want, or any name ending in .eth to look it up.'; return; }
  if (label.includes('.') || /^0x[0-9a-fA-F]{40}$/.test(raw)) return lookup(/^0x/i.test(raw) ? raw : label);
  let name;
  try { name = normalize(label + '.bankon.eth'); if (label.includes('.')) throw new Error(); } catch { $('bn-out').textContent = 'That is not a valid name. Use letters, digits and hyphens, with no dot.'; return; }
  $('bn-out').textContent = 'Reading Sepolia for ' + name + '…';
  try {
    const owner = await pub.getEnsAddress({ name });
    if (owner) { $('bn-out').textContent = name + ' is taken: it points at ' + owner + '.'; return; }
    $('bn-out').textContent = name + ' points at no address on Sepolia. Price: ' + price(label) + '.';
    const a = document.createElement('a'); a.href = '../names.html'; a.textContent = 'Claim it at the name desk';
    $('bn-next').append(a);
  } catch (e) { $('bn-out').textContent = 'Sepolia could not be read: ' + String(e.shortMessage || e.message || e).split('\n')[0]; }
}
$('bn-check').addEventListener('click', check);
{ const q = new URLSearchParams(location.search).get('q'); if (q) { $('bn-label').value = q; check(); } }
$('bn-label').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
