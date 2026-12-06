/* ens.js: the ENS judges' page. Resolves a name on Sepolia through the Universal Resolver (ENSv2) from the visitor's
 * browser and lists its address and records. Nothing is sent. Library: viem 2.58.8 on esm.sh, as agent/src/ens-resolve.ts. */
import { createPublicClient, http } from 'https://esm.sh/viem@2.58.8';
import { sepolia, mainnet } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize } from 'https://esm.sh/viem@2.58.8/ens';

const CLIENTS = {
  sepolia: { pub: createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com', { timeout: 20000 }) }), label: 'Sepolia', app: 'https://sepolia.app.ens.domains/', scan: 'https://sepolia.etherscan.io/address/' },
  mainnet: { pub: createPublicClient({ chain: mainnet, transport: http('https://ethereum-rpc.publicnode.com', { timeout: 20000 }) }), label: 'Ethereum', app: 'https://app.ens.domains/', scan: 'https://etherscan.io/address/' },
};
let NET = CLIENTS.sepolia, pub = NET.pub, seq = 0;
// The agent's ERC-8004 registry on Hedera testnet (chain 296) as an ERC-7930 address, and its agentId: the ENSIP-25 key.
const REGISTRATION = 'agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][222]';
const KEYS = [
  ['alias', 'Alias'], ['description', 'What it does'], ['url', 'Web page'],
  ['agent-endpoint[web]', 'Endpoint: web'], ['agent-endpoint[mcp]', 'Endpoint: MCP'], ['agent-endpoint[a2a]', 'Endpoint: agent to agent'],
  ['agent-context', 'Agent context (ENSIP-26)'], [REGISTRATION, 'Tied to ERC-8004 agentId 222 on Hedera (ENSIP-25)'],
];
const PICKS = ['agent-8004.agenticplace.eth', 'agent8004.bankon.eth', 'inft.bankon.eth', 'agenticplace.bankon.eth', 'bankon.eth'];
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
function row(k, v, href) {
  const tr = el('tr'); tr.append(el('td', k)); const td = el('td');
  if (href) { const a = el('a', v); a.href = href; a.target = '_blank'; a.rel = 'noopener'; td.append(a); } else td.append(v);
  tr.append(td); $('en-rows').append(tr);
}

// The answer as a card: who it is, where it is, how to reach it, and whether its identity is tied to a registry entry.
function card(d) {
  const c = $('en-card'); c.textContent = ''; c.hidden = false;
  const head = el('div'); head.className = 'en-head';
  if (d.avatar && /^https:\/\//.test(d.avatar)) { const img = new Image(72, 72); img.src = d.avatar; img.alt = ''; img.className = 'en-avatar'; head.append(img); }
  const who = el('div'); const h = el('h3', d.alias ? d.alias + ' · ' + d.name : d.name); who.append(h);
  if (d.description) who.append(el('p', d.description.length > 260 ? d.description.slice(0, 260) + '…' : d.description));
  head.append(who); c.append(head);
  const badges = el('p'); badges.className = 'en-badges';
  const badge = (text, cls) => { const b = el('span', text); b.className = 'tag ' + (cls || ''); badges.append(b, ' '); };
  badge('read live from ' + NET.label, 'ok');
  if (d.tied) badge('identity tied to ERC-8004 agentId 222 on Hedera', 'ok');
  if (d.context) badge('agent context set');
  if (!d.address) badge('no address set', 'warn');
  c.append(badges);
  const addr = (label, value, href) => { if (!value) return; const p = el('p'); p.className = 'en-addr'; p.append(el('span', label + ' ')); const a = el('a', value); a.href = href; a.rel = 'noopener'; a.target = '_blank'; a.className = 'mono'; const b = el('button', 'Copy'); b.type = 'button'; b.className = 'copy'; b.setAttribute('data-copy', value); p.append(a, ' ', b); c.append(p); };
  addr('Address', d.address, NET.scan + d.address);
  addr('On Hedera testnet', d.hedera, 'https://hashscan.io/testnet/address/' + d.hedera);
  const ends = [['Web page', d.web || d.url], ['MCP server', d.mcp], ['Agent to agent', d.a2a]].filter((x) => x[1] && /^https?:\/\//.test(x[1]));
  if (ends.length) { const p = el('p'); p.className = 'en-ends'; p.append(el('span', 'Reach it: ')); ends.forEach(([l, u]) => { const a = el('a', l); a.href = u; a.rel = 'noopener'; a.target = '_blank'; a.className = 'cta alt'; p.append(a, ' '); }); c.append(p); }
  const next = el('p'); next.className = 'en-next';
  const link = (text, href) => { const a = el('a', text); a.href = href; next.append(a, ' · '); };
  link('Open in the ENS app', NET.app + d.name); link('Get a name of your own', 'ens/index.html'); if (d.hedera || d.tied) link('See this agent on Hedera', 'hedera.html');
  next.lastChild && next.removeChild(next.lastChild); c.append(next);
}
async function reverse(address, mine) {
  $('en-state').textContent = 'reading…'; $('en-state').className = 'tag';
  const name = await pub.getEnsName({ address }).catch(() => null);
  if (mine !== seq) return;
  if (!name) { $('en-state').textContent = 'nothing found'; $('en-state').className = 'tag warn'; $('en-msg').textContent = address + ' has no primary name on ' + NET.label + '.'; return; }
  $('en-name').value = name; lookUp();
}
async function lookUp() {
  const mine = ++seq;
  $('en-rows').textContent = ''; $('en-msg').textContent = ''; $('en-card').hidden = true;
  const raw = $('en-name').value.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(raw)) return reverse(raw, mine);
  let name;
  try { name = normalize($('en-name').value.trim()); if (name.indexOf('.') < 0) throw new Error(); }
  catch (e) { $('en-msg').textContent = 'That is not a valid ENS name. Try name.eth.'; return; }
  $('en-state').textContent = 'reading ' + name + '…'; $('en-state').className = 'tag';
  try {
    const [address, hedera, avatar, ...texts] = await Promise.all([
      pub.getEnsAddress({ name }).catch(() => null),
      pub.getEnsAddress({ name, coinType: 2147483944n }).catch(() => null),
      pub.getEnsText({ name, key: 'avatar' }).catch(() => null),
      ...KEYS.map(([key]) => pub.getEnsText({ name, key }).catch(() => null)),
    ]);
    if (mine !== seq) return; // a newer lookup has started
    if (!address && !hedera && !avatar && !texts.some(Boolean)) {
      $('en-state').textContent = 'nothing found'; $('en-state').className = 'tag warn';
      $('en-msg').textContent = name + ' has no address and no records on ' + NET.label + '. It may not be registered there. Try the other network.'; return;
    }
    if (avatar && /^https:\/\//.test(avatar)) {
      const tr = el('tr'); tr.append(el('td', 'Avatar')); const td = el('td'); const img = new Image(64, 64); img.src = avatar; img.alt = 'Avatar of ' + name; img.style.borderRadius = '12px'; td.append(img); tr.append(td); $('en-rows').append(tr);
    }
    const T = {}; KEYS.forEach(([key], i) => { T[key] = texts[i]; });
    card({ name, address, hedera, avatar, alias: T.alias, description: T.description, url: T.url, web: T['agent-endpoint[web]'], mcp: T['agent-endpoint[mcp]'], a2a: T['agent-endpoint[a2a]'], context: T['agent-context'], tied: T[REGISTRATION] === '1' });
    row('Name', name, NET.app + name);
    if (address) row('Address', address, NET.scan + address);
    if (hedera) row('Address on Hedera testnet (chain 296)', hedera, 'https://hashscan.io/testnet/address/' + hedera);
    KEYS.forEach(([key, label], i) => {
      const v = texts[i]; if (!v) return;
      if (key === REGISTRATION) row(label, v === '1' ? 'yes: the name claims this registry entry' : v);
      else row(label, v.length > 400 ? v.slice(0, 400) + '…' : v, /^https:\/\/\S+$/.test(v) ? v : null);
    });
    $('en-state').textContent = 'live from ' + NET.label; $('en-state').className = 'tag ok';
  } catch (e) { $('en-state').textContent = 'could not read'; $('en-state').className = 'tag warn'; $('en-msg').textContent = (e.shortMessage || e.message || String(e)).split('\n')[0]; }
}

for (const p of PICKS) { const b = el('button', p); b.type = 'button'; b.onclick = () => { $('en-name').value = p; lookUp(); }; $('en-picks').append(b); }
$('en-go').addEventListener('click', lookUp);
$('en-net').addEventListener('change', () => { NET = CLIENTS[$('en-net').value] || CLIENTS.sepolia; pub = NET.pub; lookUp(); });
let typing = null; // typing answers by itself once it looks like a whole name or an address
$('en-name').addEventListener('input', () => { clearTimeout(typing); const v = $('en-name').value.trim(); if (/\.[a-z]{2,}$/i.test(v) || /^0x[0-9a-fA-F]{40}$/.test(v)) typing = setTimeout(lookUp, 600); });
$('en-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') lookUp(); });
{ const u = new URLSearchParams(location.search), q = u.get('name'), n = u.get('net'); if (q) $('en-name').value = q; if (n && CLIENTS[n]) { $('en-net').value = n; NET = CLIENTS[n]; pub = NET.pub; } } // ens.html?name=nick.eth opens on that name
lookUp();
