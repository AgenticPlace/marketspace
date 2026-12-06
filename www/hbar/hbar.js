/* hbar.js: ticks the registration steps for the connected address, read from Hedera testnet. Nothing is sent. */
import { createPublicClient, http, parseAbi } from 'https://esm.sh/viem@2.58.8';
const INFT = '0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953', REGISTRY = '0x8004A818BFB912233c491871b3d84c89A494BD9e';
const pub = createPublicClient({ transport: http('https://testnet.hashio.io/api', { timeout: 20000 }) });
const abi = parseAbi(['function balanceOf(address) view returns (uint256)']);
const $ = (id) => document.getElementById(id);
const count = (address, who) => pub.readContract({ address, abi, functionName: 'balanceOf', args: [who] });
async function show(address) {
  if (!address) { $('hb-1').textContent = 'not connected'; $('hb-2').textContent = $('hb-3').textContent = '–'; return; }
  $('hb-who').textContent = 'Reading Hedera testnet for ' + address + '…';
  $('hb-1').textContent = 'done: ' + address.slice(0, 6) + '…' + address.slice(-4);
  const say = (id, n, one) => { $(id).textContent = n === null ? 'could not be read' : n > 0n ? 'done: ' + n + ' ' + one : 'not yet'; };
  const [a, b] = await Promise.all([count(INFT, address).catch(() => null), count(REGISTRY, address).catch(() => null)]);
  say('hb-2', a, 'held'); say('hb-3', b, 'registered');
  $('hb-who').textContent = 'Steps for ' + address + ', read from Hedera testnet just now.';
}
document.addEventListener('aplogin', (e) => { show(e.detail && (e.detail.evm || e.detail.address)).catch(() => {}); });
const st = window.APLogin && window.APLogin.state();
if (st) show(st.evm || st.address).catch(() => {});
else if (window.ethereum) window.ethereum.request({ method: 'eth_accounts' }).then((a) => { if (a && a[0]) show(a[0]); }).catch(() => {});
