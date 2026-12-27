/* main.js: www/main/index.html. What Base says now. The visitor's own details are carried along the path by flow.js.
 *
 * Reads, all free calls from the visitor's browser (nothing is signed or sent here):
 *   iNFT_7857.hasRole(MINTER_ROLE, Agency)   may the public mint through the Agency
 *   Agency.paused()                          is it paused
 *   iNFT_7857.totalMinted()                  how many agents exist */
import { createPublicClient, http, parseAbi } from '../vendor/viem-2.58.8.js?v=85a64c8e0e';

const $ = (id) => document.getElementById(id);
const MINTER = '0x9f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a6';   // keccak256("MINTER_ROLE")
const ABI = parseAbi(['function hasRole(bytes32 role, address account) view returns (bool)', 'function paused() view returns (bool)', 'function totalMinted() view returns (uint256)']);
const tag = (text, cls) => { const t = $('mn-state'); t.textContent = text; t.className = 'tag' + (cls ? ' ' + cls : ''); };


async function base() {
  const C = await (await fetch('mindx-names.json')).json(), A = C.agent;
  const pub = createPublicClient({ transport: http(A.rpc, { batch: true, timeout: 20000 }) });
  const [open, paused, total] = await Promise.all([
    pub.readContract({ address: A.inft, abi: ABI, functionName: 'hasRole', args: [MINTER, A.agency] }),
    pub.readContract({ address: A.agency, abi: ABI, functionName: 'paused' }),
    pub.readContract({ address: A.inft, abi: ABI, functionName: 'totalMinted' }).catch(() => null),
  ]);
  const n = total === null ? '' : ' ' + total + ' agent' + (total === 1n ? '' : 's') + ' minted so far.';
  if (open && !paused) { tag('open', 'ok'); $('mn-line').textContent = 'The iNFT, THOT and dNFT contracts are on ' + A.network + ', and anyone may mint an iNFT through the Agency.' + n; }
  else if (open) { tag('paused', 'warn'); $('mn-line').textContent = 'The Agency on ' + A.network + ' is paused: no iNFT can be minted through it now.' + n; }
  else { tag('iNFT minting closed', 'warn'); $('mn-line').textContent = 'The contracts are on ' + A.network + ', but the Agency may not mint yet: its last step is not signed. A THOT of your own and the dNFT of an existing iNFT can be minted now.' + n; }
}

base().catch(() => { tag('not read', 'warn'); $('mn-line').textContent = 'Base could not be read just now. Reload to try again.'; });
