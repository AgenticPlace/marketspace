/* bankon.js: is <label>.bankon.eth taken on Sepolia? Read through the Universal Resolver from the browser. Nothing is sent. */
import { createPublicClient, http } from 'https://esm.sh/viem@2.58.8';
import { sepolia } from 'https://esm.sh/viem@2.58.8/chains';
import { normalize } from 'https://esm.sh/viem@2.58.8/ens';
const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com', { timeout: 20000 }) });
const $ = (id) => document.getElementById(id);
function price(label) {
  const n = label.length, paid = n <= 3 ? 100 : n === 4 ? 50 : n === 5 ? 20 : n === 6 ? 10 : n === 7 ? 5 : n === 8 ? 4 : n === 9 ? 3 : n === 10 ? 2 : 1;
  return paid + ' PAI, paid once' + (n >= 10 && /^[a-z0-9]+$/.test(label) ? ', or free if the desk keeps it' : '');
}
async function check() {
  $('bn-next').textContent = '';
  let label = $('bn-label').value.trim().toLowerCase().replace(/\.bankon\.eth$/, '');
  if (!label) { $('bn-out').textContent = 'Type the name you want.'; return; }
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
$('bn-label').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
