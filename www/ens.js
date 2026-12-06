/* ens.js: the ENS judges' page. Resolves a name on Sepolia through the Universal Resolver (ENSv2) from the visitor's
 * browser and lists its address and records. Nothing is sent. Library: viem 2.58.8 on esm.sh, as agent/src/ens-resolve.ts. */
import { createPublicClient, http } from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize } from 'https://esm.sh/viem@2.58.8/ens';

const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com', { timeout: 20000 }) });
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

async function lookUp() {
  $('en-rows').textContent = ''; $('en-msg').textContent = '';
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
    if (!address && !hedera && !avatar && !texts.some(Boolean)) {
      $('en-state').textContent = 'nothing found'; $('en-state').className = 'tag warn';
      $('en-msg').textContent = name + ' has no address and no records on Sepolia. It may not be registered there.'; return;
    }
    if (avatar && /^https:\/\//.test(avatar)) {
      const tr = el('tr'); tr.append(el('td', 'Avatar')); const td = el('td'); const img = new Image(64, 64); img.src = avatar; img.alt = 'Avatar of ' + name; img.style.borderRadius = '12px'; td.append(img); tr.append(td); $('en-rows').append(tr);
    }
    row('Name', name, 'https://sepolia.app.ens.domains/' + name);
    if (address) row('Address', address, 'https://sepolia.etherscan.io/address/' + address);
    if (hedera) row('Address on Hedera testnet (chain 296)', hedera, 'https://hashscan.io/testnet/address/' + hedera);
    KEYS.forEach(([key, label], i) => {
      const v = texts[i]; if (!v) return;
      if (key === REGISTRATION) row(label, v === '1' ? 'yes: the name claims this registry entry' : v);
      else row(label, v.length > 400 ? v.slice(0, 400) + '…' : v, /^https:\/\/\S+$/.test(v) ? v : null);
    });
    $('en-state').textContent = 'live from Sepolia'; $('en-state').className = 'tag ok';
  } catch (e) { $('en-state').textContent = 'could not read'; $('en-state').className = 'tag warn'; $('en-msg').textContent = (e.shortMessage || e.message || String(e)).split('\n')[0]; }
}

for (const p of PICKS) { const b = el('button', p); b.type = 'button'; b.onclick = () => { $('en-name').value = p; lookUp(); }; $('en-picks').append(b); }
$('en-go').addEventListener('click', lookUp);
$('en-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') lookUp(); });
{ const q = new URLSearchParams(location.search).get('name'); if (q) $('en-name').value = q; } // ens.html?name=nick.eth opens on that name
lookUp();
