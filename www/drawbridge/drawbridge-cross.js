/* drawbridge-cross.js: the crossing desk on the Drawbridge page (www/drawbridge.html). New work, 2026-12-04.
 *
 * A signed-in wallet on Base Sepolia crosses USDC to a Hedera (or 0G) account, the same three calls the agent's signer
 * builds (agent/src/bridge.ts buildBridgeTxs), each simulated with eth_call before the wallet is asked:
 *   1. USDC.approve(CreditWell, amount)         exactly the amount, never unlimited; skipped if the allowance covers it
 *   2. CreditWell.deposit(amount, you)          USDC in, PAI out 1:1 (PAI has 18 decimals: × 1e12)
 *   3. Drawbridge.raise(dstEid, to, pai, opt) burns your PAI (no PAI approval: the bridge is PAI's minter), sends the
 *                                               LayerZero message; value = LayerZero fee + toll, and raise refunds the excess
 * Quote: the LayerZero fee comes from EndpointV2.quote with a payload of the exact shape raise sends (the id does not
 * change its length, so the fee is exact). The toll is the Troll's: (raise's gas + 42,000) × gas price × φ
 * (troll.sol:43, drawbridge.sol:172), estimated and padded; whatever is not used comes back in the same transaction.
 * Also: PAI → USDC (CreditWell.redeem), your recent crossings (GateOpened events), and any crossing by id with the
 * reclaim (slam) once it is 30 days old and still open (drawbridge.sol:258-268).
 * From Hedera (2026-12-04, operator's request): pick "From Hedera testnet". hbarPAI (an HTS token, 6 decimals) is burned by
 * raise itself (hbarPAI.burn wipes from msg.sender; no approval), and PAI lands on Base, redeemable 1:1 for USDC there.
 * Units (FINDINGS.md 20): inside Hedera's EVM HBAR is tinybars and the endpoint's quote is tinybars; JSON-RPC values and
 * eth_gasPrice are weibars (×1e10). The page sends value = quote × 1e10 + toll, where the toll is already in weibars.
 *
 * No key here: the wallet signs. Local testing only: ?rpc=http://127.0.0.1:<port>&draw=0x…&well=0x… (the overrides are
 * accepted only with a local RPC, so a link can't point the page at someone else's contracts).
 * Library: viem 2.58.8, pinned on esm.sh (as www/hitl.js).
 */
import {
  createPublicClient, createWalletClient, custom, http, parseAbi, parseUnits, formatUnits, formatEther, getAddress, isAddress,
  encodeAbiParameters, encodeFunctionData, decodeEventLog, keccak256, toHex, pad, BaseError, ContractFunctionRevertedError,
} from 'https://esm.sh/viem@2.58.8';
import { baseSepolia, hederaTestnet } from 'https://esm.sh/viem@2.58.8/chains';
import { fetchCost, senderTotal, expectedToll, tierTip } from './gascost.js?v=1830cc0b8c'; // gas and cost of every hop, from receipts (2026-12-04)
import { adaptiveExtraGas } from './gasstation.js?v=1280d574f3';

// ---------------------------------------------------------------- config (bridge/drawbridge/config/testnet.json, agent/policy.json)
// The Drawbridge sits at the same address on every chain (Create3d, same deployer and salt; Create3d is on Hedera testnet).
const DRAW = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa';
const HEDERA = { eid: 40285, name: 'Hedera testnet', asset: 'hbarPAI', hedera: true };
const BASE = { eid: 40245, name: 'Base Sepolia', asset: 'basePAI' };
const ZG = { eid: 40428, name: '0G Galileo', asset: 'gPAI' };
const SOURCES = {
  base: {
    key: 'base', name: 'Base Sepolia', chain: baseSepolia, chainId: 84532, rpc: 'https://sepolia.base.org', native: 'ETH',
    explorer: 'https://base-sepolia.blockscout.com', txPath: '/tx/', addrPath: '/address/', asset: 'basePAI',
    usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    well: '0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979', // predicted (Create3d), agent/policy.json bridge._predicted
    // swapPAI (bridge/drawbridge/src/swap_pai.sol): redeem PAI as ETH, or pay for PAI with ETH, through Uniswap v3.
    // The address is Create3d's for agent-8004 and the salt "agenticplace/drawbridge/swappai/v1"; the page offers it
    // only when code is there. Uniswap v3 on Base Sepolia, read on chain 2026-12-05 (router.factory() = quoter.factory()).
    zap: '0x88695F29e3A56F38411C27b1a9b03eC9C6854797',
    quoter: '0xC5290058841028F1614F3A6F0F5816cAd0df5E27', weth: '0x4200000000000000000000000000000000000006', poolFees: [3000, 500, 100, 10000],
    draw: DRAW, endpoint: '0x6EDCE65403992e310A62460808c4b910D972f10f', toWire: 1n, logChunk: 200n,
    dests: [HEDERA, ZG],
  },
  hedera: {
    key: 'hedera', name: 'Hedera testnet', chain: hederaTestnet, chainId: 296, rpc: 'https://testnet.hashio.io/api', native: 'HBAR',
    explorer: 'https://hashscan.io/testnet', txPath: '/transaction/', addrPath: '/account/', asset: 'hbarPAI',
    usdc: null, well: null, // no USDC on the Hedera side: hbarPAI arrives by a crossing from Base and leaves by one
    draw: DRAW, endpoint: '0xbD672D1562Dd32C23B563C989d8140122483631d', toWire: 10n ** 10n, logChunk: 1000n, // tinybar → weibar
    dests: [BASE, ZG],
  },
};
const CFG = {
  lzscan: 'https://testnet.layerzeroscan.com',
  mirror: 'https://testnet.mirrornode.hedera.com/api/v1',
  lzReceiveGas: 1000000n, // agent/policy.json bridge.lzReceiveGas; FINDINGS.md 24: calibrate on Hedera (the bridge also enforces its own minimum)
};
const qs = new URLSearchParams(location.search);
const LOCAL = qs.get('rpc') && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(qs.get('rpc'));
if (LOCAL) { // a local fork stands in for Base Sepolia
  SOURCES.base.rpc = qs.get('rpc');
  if (isAddress(qs.get('draw') || '')) SOURCES.base.draw = qs.get('draw');
  if (isAddress(qs.get('well') || '')) SOURCES.base.well = qs.get('well');
}
let SRC = SOURCES[qs.get('from') === 'hedera' ? 'hedera' : 'base'];
const pubs = Object.fromEntries(Object.values(SOURCES).map((x) => [x.key, createPublicClient({ chain: x.chain, transport: http(x.rpc) })]));
let pub = pubs[SRC.key];
const SCALE = 10n ** 12n, DUST = 10n ** 12n, RECLAIM_DELAY = 30n * 24n * 3600n, PHI_PAD = 2n; // toll = 1.1618… × fee (troll.sol:17): budget 2×, the rest refunded
const ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function balanceAsPAI(address) view returns (uint256)',
  'function token() view returns (address)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function transfer(address,uint256) returns (bool)',
  'function deposit(uint256 usdcIn, address to) returns (uint256)',
  'function redeem(uint256 paiIn, address to) returns (uint256)',
  'function pai() view returns (address)',
  'function raise(uint32 dstEid, address to, uint128 amt, bytes options) payable returns (bytes32)',
  'function slam(bytes32 id, bytes options) payable',
  'function lanes(uint32) view returns (bytes32 peer, uint64 activatesAt, bool active, bool frozen)',
  'function peers(uint32) view returns (bytes32)',
  'function available(uint32) view returns (uint256 out_, uint256 in_)',
  'function gate(uint32) view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares)',
  'function ackCapacity(uint32) view returns (uint256)',
  'function landed(bytes32) view returns (uint8)',
  'function ackFee(uint32) view returns (uint256)',
  'function combineOptions(uint32 eid, uint16 msgType, bytes extraOptions) view returns (bytes)',
  'function crossings(bytes32) view returns (address from, address to, uint32 dstEid, uint128 amt, uint64 openedAt, uint8 gate)',
  'function quote((uint32 dstEid, bytes32 receiver, bytes message, bytes options, bool payInLzToken) params, address sender) view returns ((uint256 nativeFee, uint256 lzTokenFee))',
  'event GateOpened(bytes32 indexed id, address from, uint32 dstEid, address to, uint256 amt)',
  'event GateClosed(bytes32 indexed id, uint256 inFlightAfter)',
  'event Slammed(bytes32 indexed id, address to, uint256 amt)',
  'error NotEnoughNative(uint256)',
  'function redeemAs(uint256 paiIn, bytes path, uint256 minOut, address to, bool asEth, uint256 deadline) payable returns (uint256)',
  'function payWith(bytes path, uint256 amountIn, uint256 minPai, address to, bool withEth, uint256 deadline) payable returns (uint256)',
  'function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 ticksCrossed, uint256 gasEstimate)',
]);

// ---------------------------------------------------------------- DOM helpers (same shape as hitl.js)
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}
// a token's name in its colours: the chain's prefix in the chain's colour, PAI in money green, with a coin beside it
function tk(name, coin = true) {
  const m = /^(base|hbar|g)?PAI$/.exec(name), chain = m ? (m[1] || 'pai') : name.toLowerCase();
  return el('span', { class: `tk tk-${chain}` }, coin ? el('span', { class: 'coin', 'aria-hidden': 'true' }) : null,
    m ? [m[1] ? el('span', { class: 'pre' }, m[1]) : null, el('span', { class: 'pai' }, 'PAI')] : el('span', { class: 'pre' }, name));
}
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const link = (path, text) => el('a', { href: `${SRC.explorer}${path}`, target: '_blank', rel: 'noopener', class: 'mono' }, text);
const txLink = (h) => link(`${SRC.txPath}${h}`, short(h)), addrLink = (a) => link(`${SRC.addrPath}${a}`, short(a));
// Every message goes to the log (the Activity note); errors and results are also shown inside the card, where the eye is.
// head: the bold word in front. An error stops a send unless the caller says otherwise ('' for a failed read);
// a good step has no head, because "Done." in the middle of three steps would be wrong.
function log(msg, kind = '', extra = null, head = null) {
  $('xlog')?.prepend(el('div', { class: kind }, `${new Date().toLocaleTimeString()}  ${msg}`, extra ? ' ' : null, extra));
  if (kind === 'e' || kind === 'o') { S.msg = { kind, text: msg, extra, head: head ?? (kind === 'e' ? 'Not sent. ' : '') }; drawMsg(); }
}
function clearMsg() { if (S.msg) { S.msg = null; drawMsg(); } }
function drawMsg() {
  const box = $('swapmsg'); if (!box) return;
  const m = S.msg;
  box.className = m ? `swapmsg ${m.kind === 'e' ? 'is-err' : 'is-ok'}` : 'swapmsg';
  box.replaceChildren(...(m ? [m.head ? el('b', {}, m.head) : null, m.text, m.extra ? ' ' : null, m.extra ? m.extra.cloneNode(true) : null].filter((x) => x !== null) : []));
}
const natShort = (x) => `${Number(formatEther(x)).toPrecision(4)} ${SRC.native}`;
const num = (x) => Number(x).toLocaleString('en-US');
const natOf = (k, x) => `${Number(formatEther(x)).toPrecision(4)} ${SOURCES[k].native}`;
const priceStr = (k, p) => (k === 'hedera' ? `${num(p / 10n ** 10n)} tinybar` : `${Number(formatUnits(p, 9)).toPrecision(3)} gwei`); // Hedera's wire unit is weibars
const usd = (x) => formatUnits(x, 6), pai = (x) => formatUnits(x, 18), nat = (x) => `${formatEther(x)} ${SRC.native}`; // wire units: 18 dp on both chains

// ---------------------------------------------------------------- state
const S = { msg: null, recv: { custom: false, to: null, note: '', err: '', warn: false }, footOpen: false, gas: { on: false, pick: 'few', custom: '' }, zapLive: false, zq: { out: null, in: null, phi: null }, track: null, swapQuote: null, hpaiToken: null, form: { xdest: '', xamt: '', xto: '', ramt: '', ras: '', pamt: '', sasset: '', samt: '', sto: '' }, me: null, provider: null, live: false, usdcBal: 0n, paiBal: 0n, allowance: 0n, eth: 0n, lanes: {}, paiAddr: null, quote: null, busy: false, mine: [], speed: (() => { try { return localStorage.getItem('drawbridge.speed') || 'standard'; } catch { return 'standard'; } })() };

async function readChain() {
  const code = await pub.getCode({ address: SRC.draw }).catch(() => null);
  S.live = !!code && code !== '0x';
  S.zapLive = SRC.zap ? await pub.getCode({ address: SRC.zap }).then((c) => !!c && c !== '0x').catch(() => false) : false;
  if (!S.live) return;
  for (const d of SRC.dests) { // viem returns several outputs as an array: [peer, activatesAt, active, frozen]
    const l = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'lanes', args: [d.eid] }).catch(() => null);
    S.lanes[d.eid] = l && { peer: l[0], activatesAt: l[1], active: l[2], frozen: l[3] };
    if (!l || !l[2]) continue; // a lane that is not active is not offered: its limit and gate are not read
    const av = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'available', args: [d.eid] }).catch(() => null);
    if (S.lanes[d.eid]) S.lanes[d.eid].canSend = av ? av[0] : null; // the lane's outbound limit left this window (FINDINGS.md 27)
    if (S.lanes[d.eid]) S.lanes[d.eid].bridge = await drawbridgeState(d).catch(() => null);
  }
  S.paiAddr = S.paiAddr || await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'pai' }).catch(() => null); // basePAI's token contract on Base, the hbarPAI adapter (hbarPAI) on Hedera
  if (SRC.key === 'hedera' && S.paiAddr && !S.hpaiToken) S.hpaiToken = await pub.readContract({ address: S.paiAddr, abi: ABI, functionName: 'token' }).catch(() => null);
  if (!S.me) return;
  // read for one chain and one wallet, then written together: a switch of either while the reads are in flight
  // must not leave one chain's figures under the other's name
  const src = SRC, me = S.me, c = pubs[src.key], paiAddr = S.paiAddr;
  const [eth, usdcBal, allowance, paiBal] = await Promise.all([
    c.getBalance({ address: me }),
    src.usdc ? c.readContract({ address: src.usdc, abi: ABI, functionName: 'balanceOf', args: [me] }) : 0n,
    src.usdc ? c.readContract({ address: src.usdc, abi: ABI, functionName: 'allowance', args: [me, src.well] }) : 0n,
    // hbarPAI: hbarPAI.balanceAsPAI gives the HTS balance in 18-decimal PAI units (hbar_pai.sol:135)
    !paiAddr ? 0n : c.readContract({ address: paiAddr, abi: ABI, functionName: src.key === 'hedera' ? 'balanceAsPAI' : 'balanceOf', args: [me] }).catch(() => 0n),
  ]);
  if (SRC !== src || S.me !== me) return;
  Object.assign(S, { eth, usdcBal, allowance, paiBal });
  if (SRC.key === 'hedera') await readHoldings();
  if (SRC === src && S.me === me) S.balFor = balKey();
}
// true once the balances on screen were read for this chain and this wallet; until then the page says "Reading…"
const balKey = () => `${SRC.key}:${S.me}`;
const balKnown = () => !!S.me && S.balFor === balKey();
// What the connected address really holds on Hedera, from the mirror node: its account, its HBAR and every token.
// The contract read above stays the source for the amount that can cross; when it gives nothing and the mirror node
// shows hbarPAI, the mirror's figure is used (6 decimals on Hedera, 18 in PAI units).
const tokenMeta = {};
async function readHoldings() {
  const me = S.me, hold = { me, account: null, hbar: 0n, tokens: [], more: 0, err: '' };
  try {
    const r = await fetch(`${CFG.mirror}/accounts/${me}?transactions=false`);
    if (r.status === 404) hold.err = 'none';
    else if (!r.ok) hold.err = `the mirror node answered ${r.status}`;
    else {
      const a = await r.json();
      hold.account = a.account; hold.hbar = BigInt(a.balance?.balance ?? 0); hold.slots = a.max_automatic_token_associations;
      const paiId = S.hpaiToken ? `0.0.${BigInt(S.hpaiToken)}` : null;
      const held = (a.balance?.tokens || []).filter((t) => t.balance > 0 || t.token_id === paiId);
      held.sort((x, y) => (y.token_id === paiId) - (x.token_id === paiId));
      hold.more = Math.max(0, held.length - 12);
      for (const t of held.slice(0, 12)) {
        const m = tokenMeta[t.token_id] || (tokenMeta[t.token_id] = await fetch(`${CFG.mirror}/tokens/${t.token_id}`).then((x) => (x.ok ? x.json() : null)).then((j) => (j ? { symbol: j.symbol, decimals: Number(j.decimals), nft: j.type === 'NON_FUNGIBLE_UNIQUE' } : { symbol: t.token_id, decimals: 0, nft: false })).catch(() => ({ symbol: t.token_id, decimals: 0, nft: false })));
        hold.tokens.push({ id: t.token_id, bal: BigInt(t.balance), ...m, crosses: t.token_id === paiId });
      }
      hold.paiKnown = !!paiId; hold.paiAssociated = (a.balance?.tokens || []).some((t) => t.token_id === paiId);
      const p = hold.tokens.find((t) => t.crosses);
      if (p && p.bal > 0n && S.paiBal === 0n) S.paiBal = p.bal * 10n ** BigInt(18 - p.decimals);
    }
  } catch (e) { hold.err = 'the mirror node could not be reached'; }
  if (S.me === me) S.hold = hold;
}
function holdingsRow() {
  const h = S.hold;
  if (SRC.key !== 'hedera' || !S.me || !h || h.me !== S.me) return null;
  if (h.err === 'none') return el('div', { class: 'small bad', role: 'status' }, `Hedera has no account for ${short(S.me)} yet. This wallet address has never received HBAR on Hedera testnet, so it holds nothing here. If your tokens are in a Hedera account made with another key (for example an ED25519 account in HashPack), connect that account's own EVM wallet: a different key is a different address.`);
  if (h.err) return el('div', { class: 'small muted', role: 'status' }, `Your holdings could not be listed: ${h.err}.`);
  const fmt = (t) => (t.nft ? `${t.bal} NFT` : formatUnits(t.bal, t.decimals));
  return el('details', { class: 'small hold', open: true },
    el('summary', {}, `Your wallet on Hedera: account ${h.account}`),
    el('ul', {},
      el('li', {}, `${formatUnits(h.hbar, 8)} HBAR `, el('span', { class: 'muted' }, '(pays the toll and gas; does not cross)')),
      h.tokens.map((t) => el('li', {}, `${fmt(t)} ${t.symbol} `, el('span', { class: 'muted' }, `${t.id}${t.crosses ? ' · crosses to Base as basePAI, 1 for 1' : ' · does not cross'}`))),
      h.more ? el('li', { class: 'muted' }, `and ${h.more} more tokens`) : null),
    h.paiKnown && !h.paiAssociated ? el('div', { class: 'muted' }, h.slots === -1 || h.slots > 0 ? 'This account has not held hbarPAI yet. It can receive it: it takes new tokens automatically.' : `This account is not associated with hbarPAI (${HPAI_ID}) and has no automatic slot, so it holds none and cannot receive any. Associate the token in a Hedera wallet such as HashPack. MetaMask has no control for it, and this page has no button for it yet.`) : null,
    el('div', { class: 'muted' }, 'Only hbarPAI crosses this bridge. Paying with HBAR or another token in one step is not built on the Hedera side.'));
}
// An empty wallet: what to get and where, said before the button is pressed. Test money only.
const FAUCET = { usdc: 'https://faucet.circle.com/', hbar: 'https://portal.hedera.com/faucet' };
const ext = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
function emptyRows() {
  if (!balKnown()) return [];
  const rows = [], row = (...kids) => rows.push(el('div', { class: 'small warn empty', role: 'status' }, ...kids));
  if (SRC.key === 'hedera' && S.paiBal === 0n) row('You hold no hbarPAI on Hedera, so there is nothing to cross from here. hbarPAI is made by a crossing from Base. ', el('button', { class: 'link', on: { click: flip } }, 'Cross from Base instead'));
  if (SRC.key === 'base' && S.usdcBal === 0n && S.paiBal === 0n) row('You hold no USDC and no basePAI on Base Sepolia. Get test USDC from ', ext(FAUCET.usdc, 'Circle\'s faucet'), ' (choose Base Sepolia, paste your address), then come back.', S.zapLive && S.eth > 0n ? ' Or open "Your balances and recent crossings" below and pay with ETH.' : '');
  if (S.eth === 0n && !(SRC.key === 'hedera' && S.hold?.err === 'none')) row(`You hold no ${SRC.native} on ${SRC.name}. The fee and gas are paid in ${SRC.native}.`, SRC.key === 'hedera' ? [' Get test HBAR from ', ext(FAUCET.hbar, 'the Hedera faucet'), '.'] : ' You need a little Base Sepolia ETH from a testnet faucet.');
  if (SRC.key === 'hedera' && S.hold?.err === 'none') row('To make the account, get test HBAR from ', ext(FAUCET.hbar, 'the Hedera faucet'), ': it takes this 0x address.');
  return rows;
}

// ---------------------------------------------------------------- drawbridge DOWN / UP (FINDINGS.md 29)
// DOWN only when both halves are green: this side's gate (lane open, not frozen, value window has room, its moat can
// answer crossings from the other side) and the far side's moat (it can pay the return message for OUR crossing).
const SRC_EID = { base: 40245, hedera: 40285 };
const bytes32Text = (h) => { let t = ''; for (let i = 2; i < h.length; i += 2) { const c = parseInt(h.slice(i, i + 2), 16); if (!c) break; t += String.fromCharCode(c); } return t; };
async function drawbridgeState(dest) {
  const g = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'gate', args: [dest.eid] });
  const here = { down: g[0], reason: bytes32Text(g[1]) };
  const far = Object.values(SOURCES).find((x) => SRC_EID[x.key] === dest.eid);
  let farFares = null;
  if (far) farFares = await pubs[far.key].readContract({ address: far.draw, abi: ABI, functionName: 'ackCapacity', args: [SRC_EID[SRC.key]] }).catch(() => null);
  const farDry = farFares !== null && farFares === 0n;
  return { down: here.down && !farDry, reason: !here.down ? here.reason : farDry ? `UP:FAR_MOAT_DRY (${dest.name} can't pay the return message yet)` : 'DOWN', returnFaresHere: g[3], returnFaresFar: farFares };
}

// ---------------------------------------------------------------- recipient: 0x… or a Hedera account 0.0.N
// Can an address hold hbarPAI on Hedera? Read from the mirror node before any wallet prompt.
//  'ok'      it is associated with the token, or takes new tokens automatically
//  'blocked' it has an account, no association and no automatic slot: the delivery is refused and the crossing bounces
//  'none'    Hedera has no account for it. Whether a delivery creates one is not proven on this testnet (FINDINGS.md)
//  'unknown' the mirror node did not answer
// A slot count above zero does not prove a slot is free: the mirror node's answer does not give the used count.
const HPAI_ID = '0.0.11740529'; // hbarPAI's HTS token = hbarPAI.token() 0x…B32571, read on chain 2026-12-06
const holdCache = {};
const holdState = (a) => ((a.balance?.tokens || []).some((t) => t.token_id === HPAI_ID) || a.max_automatic_token_associations === -1 || a.max_automatic_token_associations > 0 ? 'ok' : 'blocked');
function hederaCanHold(addr) {
  const k = addr.toLowerCase(), hit = holdCache[k];
  if (hit && Date.now() - hit.at < 60000) return hit.p;
  const p = fetch(`${CFG.mirror}/accounts/${addr}?transactions=false`)
    .then(async (r) => (r.status === 404 ? 'none' : r.ok ? holdState(await r.json()) : 'unknown')).catch(() => 'unknown')
    .then((state) => { if (holdCache[k]?.p === p) holdCache[k].state = state; return state; });
  holdCache[k] = { p, at: Date.now(), state: null };
  return p;
}
function holdNote(state, to) { // the words for a recipient that may not be able to receive, or null
  if (state === 'blocked') return [`${short(to)} cannot hold hbarPAI on Hedera: it is not associated with the token (${HPAI_ID}) and has no automatic slot. A crossing to it would bounce. Associate hbarPAI in that account first.`];
  if (state === 'none') return [`Hedera has no account for ${short(to)} yet. Delivery to an address with no account is not proven on this testnet: it may create the account, or bounce and return basePAI to you on Base after the fees are paid. To be safe, make the account first: get test HBAR for this address from `, ext(FAUCET.hbar, 'the Hedera faucet'), '.'];
  return null;
}
function drawHold() { // under "Receive at": shown as soon as the recipient is known, not after the fees are paid
  const box = $('xhold'); if (!box) return;
  const dest = destNow(), to = S.recv.custom ? S.recv.to : S.me;
  if (!dest?.hedera || !to) { box.replaceChildren(); return; }
  const hit = holdCache[to.toLowerCase()];
  if (!hit || Date.now() - hit.at >= 60000) { hederaCanHold(to).then(drawHold); return; }
  const note = hit.state && holdNote(hit.state, to);
  box.className = `small ${hit.state === 'blocked' ? 'bad' : 'warn'}`;
  box.replaceChildren(...(note || []));
}
async function resolveTo(raw, dest) {
  const v = (raw || '').trim();
  if (!v) return { to: S.me, note: 'your own address' };
  if (isAddress(v)) return { to: getAddress(v), note: '' };
  const m = v.match(/^0\.0\.(\d+)(-[a-z]{5})?$/);
  if (m && dest.hedera) {
    // the mirror node gives the account's EVM address (its ECDSA alias) when it has one; otherwise its long-zero form
    const r = await fetch(`${CFG.mirror}/accounts/${v.split('-')[0]}`);
    if (!r.ok) throw new Error(`Hedera account ${v} not found on testnet`);
    const j = await r.json();
    const alias = j.evm_address && !/^0x0{24}/.test(j.evm_address) ? getAddress(j.evm_address) : null;
    const longZero = getAddress(pad(toHex(BigInt(m[1])), { size: 20 }));
    const to = alias || longZero, state = holdState(j);
    holdCache[to.toLowerCase()] = { p: Promise.resolve(state), at: Date.now(), state };
    return { to, note: `${v} → ${alias ? 'its EVM address' : 'its long-zero address'}${state === 'blocked' ? '; it is not associated with hbarPAI and has no automatic slot, so it must associate hbarPAI first or the crossing bounces back to you' : ''}` };
  }
  throw new Error('recipient: a 0x address' + (dest.hedera ? ' or a Hedera account 0.0.N' : ''));
}

// ---------------------------------------------------------------- the quote
const lzOptions = (gas) => `0x0003010011${'01'}${gas.toString(16).padStart(32, '0')}`; // = agent/src/bridge.ts lzReceiveOptions
// Prepaid return fare (2026-12-04, FINDINGS 31): the destination's moat pays each crossing's confirmation, but the Troll fee
// fills the source's moat. LayerZero's executor can drop native gas on the destination in the same delivery, before
// lzReceive, so a crossing can bring its own return fare: a native drop of the destination's ackFee(src) + 10 % to the
// destination's Troll (its receive() adds it to the moat). The executor caps drops per pathway: Hedera -> Base accepts it;
// Base -> Hedera is capped at 0.01 HBAR (Executor_NativeAmountExceedsCap, measured), far below the 2.15 HBAR fare.
const TROLL = '0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0'; // same address on every chain (Create3d)
const nativeDropOption = (amount, receiver) => `01003102${amount.toString(16).padStart(32, '0')}${receiver.slice(2).toLowerCase().padStart(64, '0')}`;
const PREPAY_RETURN = { hedera: true, base: false }; // by source chain
// Gas on arrival (operator, 2026-12-05): the same executor native drop, sent to the RECIPIENT, so the money is usable on
// arrival. Measured on testnet 2026-12-05 (endpoint.quote on Hedera): 0.0005, 0.002 and 0.01 ETH into Base are accepted
// and combine with the return-fare drop; 0.05 ETH is refused (Executor_NativeAmountExceedsCap). Into Hedera the executor
// allows 0.01 HBAR in all (FINDINGS 31), less than one Hedera transaction, so it is not offered on that route.
const GAS_ARRIVAL = { // by destination chain
  base: { unit: 'ETH', decimals: 18, presets: [['few', 'A few transactions', '0.0001'], ['more', 'Plenty', '0.0005']], max: '0.01' },
  hedera: null,
};
const CAP_SELECTOR = '0x0084ce02'; // Executor_NativeAmountExceedsCap(uint256 amount, uint256 cap)
function gasArrival(dest) { // { amount, unit, text } | { err } | null (off or not offered)
  const far = dest && farOf(dest.eid), rule = far && GAS_ARRIVAL[far.key];
  if (!S.gas.on || !rule) return null;
  const pre = rule.presets.find((x) => x[0] === S.gas.pick), text = (pre ? pre[2] : S.gas.custom || '').trim();
  if (!text) return { err: 'Enter how much gas to send' };
  if (!/^\d*\.?\d*$/.test(text) || !/\d/.test(text)) return { err: 'Enter a number' };
  let amount; try { amount = parseUnits(text, rule.decimals); } catch { return { err: 'Enter a number' }; }
  if (amount === 0n) return { err: 'Enter how much gas to send' };
  if (amount > parseUnits(rule.max, rule.decimals)) return { err: `The most this route delivers is ${rule.max} ${rule.unit}` };
  return { amount, unit: rule.unit, text };
}
// Gas settings (operator, 2026-12-04): Standard / Fast / Priority. What each buys, honestly:
//  - queue position for the source transaction on Base, by its EIP-1559 tip, read from eth_feeHistory (last 10 blocks):
//    LOW TRAFFIC (blocks under the 50 % target): every speed pays the minimum tip; the next block has room, so all go fast.
//    BUSY: Standard bids the 25th percentile of recent tips, Fast 1.25 × the median, Priority 1.25 × the 90th percentile:
//    Fast outbids Standard, Priority outbids both (and most of the queue). Percentiles over 10 blocks plus a hard ceiling,
//    never the node's "suggested" tip: on a quiet chain that echoes our own last tip, and a multiplier on it compounds
//    (seen on a fork, 2026-12-04: 4, 16, then 64 gwei). Hedera has a fixed gas price and consensus order: no tip there;
//  - delivery-gas headroom on top of the bridge's enforced minimum (Base -> Hedera 1,500,000, Hedera -> Base 700,000,
//    sized for the heaviest delivery: 1,090,006 for a recipient's first hbarPAI, and 372,276). The executor charges for the gas requested; headroom keeps a delivery from running out
//    of gas, which is the slow path (it waits for a manual retry).
// LayerZero itself has no paid queue: after the source block, DVNs verify (about 6 s on these pathways) and the executor
// delivers in order, whatever the bid. The Troll fee scales with the source gas price, so a bigger tip raises it too.
const SPEEDS = {
  standard: { label: 'Standard', pct: 0, mul: 4n, extraGas: 0n, note: 'busy: the 25th-percentile tip; the bridge\'s enforced delivery gas' },
  fast: { label: 'Fast', pct: 1, mul: 5n, extraGas: 200000n, note: 'busy: 1.25 × the median tip, ahead of Standard; +200,000 delivery gas headroom' },
  priority: { label: 'Priority', pct: 2, mul: 5n, extraGas: 600000n, note: 'busy: 1.25 × the 90th-percentile tip, ahead of Fast and Standard; +600,000 delivery gas headroom' },
};
const TIP_FLOOR = 1000000n, TIP_CEIL = 500000000n, BUSY_RATIO = 0.5; // 0.001 gwei, 0.5 gwei, the EIP-1559 target
const speed = () => SPEEDS[S.speed] || SPEEDS.standard;
const extraOptions = (extraGas) => (extraGas > 0n ? lzOptions(extraGas) : '0x0003'); // '0x0003' alone = the enforced options only
async function feesFor(sp = speed()) { // wire units; Hedera: legacy fixed price
  if (SRC.key !== 'base') { const [gp, charged] = await Promise.all([pub.getGasPrice(), hederaCharged()]); return { legacy: true, gasPrice: gp, maxFee: gp, eff: gp, charged: charged && charged <= gp ? charged : gp }; }
  const h = await pub.request({ method: 'eth_feeHistory', params: ['0xa', 'latest', [25, 50, 90]] });
  const t = tierTip(h, sp.pct, sp.mul, TIP_FLOOR, TIP_CEIL, BUSY_RATIO); // gascost.js: tested
  S.traffic = { busy: t.busy, ratio: t.ratio };
  return { legacy: false, ...t };
}
// Hedera, what a quote may not take from the relay (measured 2026-12-07, test/logs/2026-12-07/drawbridge-quote-vs-receipt.log):
//  - eth_gasPrice is the network's price plus the relay's buffer (GAS_PRICE_PERCENTAGE_BUFFER, hiero-json-rpc-relay
//    docs/configuration.md): 179 tinybars when the network charged 170. The transaction is sent at the relay's price and
//    charged the network's, which the mirror node publishes (/network/fees); tx.gasprice in the toll is the network's too.
//  - eth_estimateGas came out 6 % and 12 % above the gas used (462,607 and 487,618 against 435,950). The gas limit keeps
//    the estimate; the cost shown uses what the latest raise on this lane used, when that is lower.
const tinyCache = {};
const cached = (key, ms, read) => { const c = tinyCache[key]; if (c && Date.now() - c.at < ms) return c.p; const p = read().catch(() => null); tinyCache[key] = { at: Date.now(), p }; return p; };
const hederaCharged = () => cached('fee', 60000, async () => { // weibars per gas
  const j = await fetch(`${CFG.mirror}/network/fees`).then((r) => r.json());
  const g = (j.fees || []).find((x) => x.transaction_type === 'EthereumTransaction')?.gas;
  return g ? BigInt(g) * 10n ** 10n : null;
});
const GATE_OPENED = '0xc35b11c0258ab307bb11648910029f44424423c271cf7686b465c29003b6d564';
const hederaRaiseGas = (dstEid) => cached(`raise${dstEid}`, 300000, async () => { // gas the latest raise to dstEid used, or null
  const j = await fetch(`${CFG.mirror}/contracts/${DRAW}/results/logs?order=desc&limit=100`).then((r) => r.json());
  const last = (j.logs || []).find((l) => l.topics?.[0] === GATE_OPENED && BigInt('0x' + l.data.slice(66, 130)) === BigInt(dstEid));
  if (!last) return null;
  const r = await fetch(`${CFG.mirror}/contracts/results/${last.transaction_hash}`).then((x) => x.json());
  return r.gas_used ? BigInt(r.gas_used) : null;
});
async function quote(dest, to, amtPai) {
  const peer = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'peers', args: [dest.eid] });
  const message = encodeAbiParameters([{ type: 'uint8' }, { type: 'bytes32' }, { type: 'address' }, { type: 'uint128' }, { type: 'uint64' }],
    [1, keccak256(toHex('quote')), to, amtPai, BigInt(Math.floor(Date.now() / 1000))]); // MSG_TRANSIT, same length as raise's
  // gas.station (gasstation.js): if recent deliveries outgrew the enforced minimum, add what covers them × 1.25, under every speed
  const adaptive = adaptiveExtraGas(SRC.key, dest.eid), sx = speed().extraGas;
  let options = extraOptions(adaptive > sx ? adaptive : sx), drop = null;
  const far = farOf(dest.eid);
  if (PREPAY_RETURN[SRC.key] && far) { // the far moat's fare for answering us, in the far chain's own unit (wei on Base)
    const fare = await pubs[far.key].readContract({ address: far.draw, abi: ABI, functionName: 'ackFee', args: [SRC_EID[SRC.key]] }).catch(() => 0n);
    if (fare > 0n) { drop = { amount: fare + fare / 10n, fare, chain: far.key }; options = options + nativeDropOption(drop.amount, TROLL); }
  }
  const ga = gasArrival(dest), plain = options; // plain = without gas on arrival, to price the difference
  if (ga?.err) throw Object.assign(new Error(ga.err), { gasArrival: true });
  if (ga) options = options + nativeDropOption(ga.amount, to);
  // the endpoint quotes in the chain's EVM unit (tinybars on Hedera); ×toWire gives the JSON-RPC unit the wallet sends
  // raise pays for the owner's enforced options PLUS ours (drawbridge.sol combineOptions), so quote exactly that (2026-12-04:
  // quoting ours alone came out 0.000151 ETH against 0.000195 ETH actually paid)
  const combined = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'combineOptions', args: [dest.eid, 1, options] }).catch(() => options);
  const ask = (o) => pub.readContract({ address: SRC.endpoint, abi: ABI, functionName: 'quote', args: [{ dstEid: dest.eid, receiver: peer, message, options: o, payInLzToken: false }, SRC.draw] });
  let fee;
  try { fee = await ask(combined); } catch (e) {
    const raw = String(e?.walk?.((x) => x?.data)?.data || e?.details || e?.message || '');
    if (ga && raw.includes(CAP_SELECTOR.slice(2))) throw Object.assign(new Error(`LayerZero does not deliver that much gas on this route. Try a smaller amount`), { gasArrival: true });
    throw e;
  }
  const lzFee = fee.nativeFee * SRC.toWire;
  let gasOn = null;
  if (ga) { // what the gas on arrival adds to the LayerZero fee
    const base = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'combineOptions', args: [dest.eid, 1, plain] }).then(ask).catch(() => null);
    gasOn = { amount: ga.amount, unit: ga.unit, text: ga.text, cost: base ? lzFee - base.nativeFee * SRC.toWire : null, chain: farOf(dest.eid).name };
  }
  const fees = await feesFor(); // wire units (weibars on Hedera), so the toll below is already in wire units
  const gasPrice = fees.charged || fees.eff; // the price the chain charges: what the cost and the toll are shown at
  let gas = 750000n; // raise measured 623k–725k on the mocks (test/logs/2026-12-03/hedera-docs-review.log)
  if (S.paiBal >= amtPai) gas = await pub.estimateGas({ account: S.me, to: SRC.draw, value: lzFee * 3n + fees.eff * 2000000n, gasPrice: fees.eff, data: encodeRaise(dest.eid, to, amtPai, options) }).catch(() => gas);
  const toll = (gas + 42000n) * fees.maxFee * PHI_PAD; // budget at the max fee: tx.gasprice can't exceed it
  const seen = SRC.key === 'hedera' && !ga ? await hederaRaiseGas(dest.eid) : null; // gas on arrival changes the raise, so no history then
  const gasShown = seen && seen < gas ? seen : gas;
  const tollExpected = expectedToll(gasShown, gasPrice);
  return { lzFee, toll, value: lzFee + toll, gas: gasShown, gasLimitBase: gas, gasFrom: gasShown === gas ? 'estimate' : 'recent', options, gasPrice, tollExpected, refund: toll - tollExpected, drop, gasOn, fees, speed: S.speed || 'standard' };
}
const encodeRaise = (eid, to, amt, options) => encodeFunctionData({ abi: ABI, functionName: 'raise', args: [eid, to, amt, options] });

// ---------------------------------------------------------------- writes: simulate, then the wallet
function explain(e) {
  if (e?.code === 4001 || /User rejected|denied/i.test(e?.message || '')) return 'you declined it in the wallet';
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (rev?.data?.errorName) return `the contract says ${rev.data.errorName}(${(rev.data.args || []).map(String).join(', ')})`;
    if (rev?.reason) return `the contract says "${rev.reason}"`;
    return e.shortMessage;
  }
  return e?.message || String(e);
}
// ---------------------------------------------------------------- wallet: connect directly, no server needed
// EIP-6963 announces every installed wallet; window.ethereum is the fallback. A login333 session (top right) works too.
const WALLETS = new Map();
window.addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d?.info?.uuid && d.provider) { WALLETS.set(d.info.uuid, d); if (S.pick) drawConn(); } });
window.dispatchEvent(new Event('eip6963:requestProvider'));
const walletList = () => (WALLETS.size ? [...WALLETS.values()] : window.ethereum ? [{ info: { name: 'Browser wallet' }, provider: window.ethereum }] : []);
const hooked = new WeakSet();
async function readWalletChain() { S.walletChain = S.provider ? Number(await S.provider.request({ method: 'eth_chainId' }).catch(() => 0)) : 0; }
async function connectWith(w) {
  S.pick = false; S.connecting = true; S.msg = null; render();
  try {
    const acc = await w.provider.request({ method: 'eth_requestAccounts' });
    if (!acc?.length) throw new Error('the wallet returned no account');
    S.me = getAddress(acc[0]); S.provider = w.provider; S.via = w.info.name || 'wallet';
    if (!hooked.has(w.provider) && w.provider.on) {
      hooked.add(w.provider);
      w.provider.on('accountsChanged', (a) => { if (S.provider !== w.provider) return; if (a?.length) { S.me = getAddress(a[0]); refresh(); } else disconnect(); });
      w.provider.on('chainChanged', () => { if (S.provider === w.provider) readWalletChain().then(render); });
    }
    await readWalletChain();
    log(`connected ${S.me} with ${S.via}`);
  } catch (e) { log(`Could not connect: ${explain(e)}`, 'e', null, ''); }
  finally { S.connecting = false; render(); await refresh(); } // show the connection at once; balances follow
}
function connectWallet() {
  const list = walletList();
  if (!list.length) { S.msg = { kind: 'e', text: 'No wallet was found in this browser. Install a wallet extension, or open this page in your wallet app\'s browser.' }; return drawMsg(); }
  if (list.length === 1) return connectWith(list[0]);
  S.pick = true; drawConn();
}
function disconnect() { Object.assign(S, { me: null, provider: null, via: null, walletChain: 0, pick: false }); render(); }
const CHAIN_NAMES = { 1: 'Ethereum', 10: 'Optimism', 137: 'Polygon', 295: 'Hedera mainnet', 1301: 'Unichain Sepolia', 8453: 'Base', 16602: '0G Galileo', 42161: 'Arbitrum', 11155111: 'Sepolia' };
const srcByChain = (id) => Object.values(SOURCES).find((x) => x.chainId === id) || null;
const chainName = (id) => srcByChain(id)?.name || CHAIN_NAMES[id] || `chain ${id}`;
const wrongNet = () => !!(S.me && S.provider && S.walletChain && S.walletChain !== SRC.chainId);
// the network pill: shows the network the wallet is on; choosing another asks the wallet to switch and sends from it
function netPicker() {
  const known = srcByChain(S.walletChain);
  return el('span', { class: `net ${wrongNet() ? 'is-wrong' : 'is-ok'}`, title: 'The network your wallet is on. Choose another to switch.' },
    el('span', { class: 'netdot', 'aria-hidden': 'true' }),
    el('select', { 'aria-label': 'Wallet network', disabled: !!(S.busy || S.switching), on: { change: (e) => pickNetwork(e.target.value) } },
      known ? null : el('option', { value: '', selected: true }, S.walletChain ? `${chainName(S.walletChain)} (not used here)` : 'Unknown network'),
      Object.values(SOURCES).map((x) => el('option', { value: x.key, selected: known?.key === x.key }, x.name))));
}
async function pickNetwork(key) {
  const src = SOURCES[key]; if (!src) return;
  const ok = await switchWallet(src);
  if (ok && SRC.key !== key) switchSource(key, true); else render();
}
// beside the title: the address that is connected and the network its wallet is on (amber when the crossing is sent from another)
function drawWho() {
  const box = $('b-who'); if (!box) return;
  const q = (id, label) => el('button', { class: 'q', type: 'button', popovertarget: id, 'aria-label': label }, '?');
  if (!S.me) return box.replaceChildren(el('span', { class: 'who-chip off' }, el('span', { class: 'dot off', 'aria-hidden': 'true' }), S.connecting ? 'connecting…' : 'not connected'), q('b-key', 'About the connected address'));
  const net = S.provider
    ? el('span', { class: 'who-chip net' + (wrongNet() ? ' warn' : ''), title: S.walletChain ? `chain id ${S.walletChain}` : '' }, S.walletChain ? chainName(S.walletChain) : 'network unknown')
    : el('button', { class: 'who-chip net warn', type: 'button', title: 'The wallet is not connected: press to reconnect', on: { click: () => connectWallet() } }, 'Reconnect');
  box.replaceChildren(
    el('button', { class: 'who-chip key', type: 'button', popovertarget: 'b-wallet', title: `${S.me} · press to open your wallet`, 'aria-label': `Connected address ${S.me}. Press to open your wallet.` },
      el('span', { class: 'dot on', 'aria-hidden': 'true' }), el('span', { class: 'brief' }, short(S.me))),
    q('b-key', 'About the connected address'), net, q('b-net', 'About the wallet network'));
}
// The wallet panel (the popup the address opens): the address in full, what it holds on BOTH chains whichever one the
// crossing is sent from, the wallet's network with a switch, and copy, reconnect and disconnect. Read when it opens.
const W = { me: null, at: 0, base: null, hedera: null, busy: false };
async function readWallet() {
  const me = S.me; if (!me || W.busy) return;
  W.busy = true; if (W.me !== me) { W.base = null; W.hedera = null; } W.me = me; drawWallet();
  const b = SOURCES.base, c = pubs.base;
  const base = (async () => {
    const paiAddr = await c.readContract({ address: b.draw, abi: ABI, functionName: 'pai' }).catch(() => null);
    const [eth, usdc, p] = await Promise.all([c.getBalance({ address: me }), c.readContract({ address: b.usdc, abi: ABI, functionName: 'balanceOf', args: [me] }),
      paiAddr ? c.readContract({ address: paiAddr, abi: ABI, functionName: 'balanceOf', args: [me] }) : null]);
    return { eth, usdc, pai: p };
  })().catch(() => ({ err: 'Base Sepolia could not be read just now.' }));
  const hedera = (async () => {
    const r = await fetch(`${CFG.mirror}/accounts/${me}?transactions=false`);
    if (r.status === 404) return { none: true };
    if (!r.ok) throw new Error('mirror');
    const a = await r.json(), toks = a.balance?.tokens || [], t = toks.find((x) => x.token_id === HPAI_ID);
    const m = tokenMeta[HPAI_ID] || (tokenMeta[HPAI_ID] = await fetch(`${CFG.mirror}/tokens/${HPAI_ID}`).then((x) => x.json()).then((x) => ({ symbol: x.symbol, decimals: Number(x.decimals), nft: false })));
    return { account: a.account, hbar: BigInt(a.balance?.balance ?? 0), pai: t ? BigInt(t.balance) : null, paiDec: m.decimals, others: toks.filter((x) => x.balance > 0 && x.token_id !== HPAI_ID).length };
  })().catch(() => ({ err: 'Hedera testnet could not be read just now.' }));
  const [x, y] = await Promise.all([base, hedera]);
  W.busy = false; if (S.me !== me) return;
  W.base = x; W.hedera = y; W.at = Date.now(); drawWallet();
}
// Log out: a clean exit. Disconnecting alone leaves the sign-in remembered and the wallet still granted to this site,
// so the address would be back on the next visit. This ends all three and removes what this browser kept about the
// address: the sign-in (login333), the wallet's permission for this site where the wallet allows a site to give it
// back, and the list of this address's crossings kept here. The crossings themselves are on chain and are not touched.
async function logout() {
  const me = S.me, prov = S.provider;
  if (window.APLogin?.cleanExit) await window.APLogin.cleanExit({ address: me, provider: prov, reload: false }).catch(() => {}); // ap-login.js: the same exit as the header's Sign out
  if (prov) { try { prov.disconnect?.(); } catch {} }
  Object.assign(W, { me: null, at: 0, base: null, hedera: null, busy: false });
  Object.assign(S, { hold: null, mine: [], track: null, usdcBal: 0n, paiBal: 0n, msg: null });
  S.recv = { custom: false, to: null, note: '', err: '', warn: false };
  for (const k of Object.keys(S.form)) S.form[k] = '';
  document.querySelectorAll('.bridge input:not([type=checkbox]):not([type=radio])').forEach((i) => { i.value = ''; });
  disconnect();
  $('b-wallet')?.hidePopover?.();
}
function drawWallet() {
  const box = $('b-wallet-body'); if (!box) return;
  if (!S.me) return box.replaceChildren(el('p', { class: 'muted' }, 'No wallet is connected.'), el('p', {}, el('button', { class: 'mini', on: { click: () => { $('b-wallet').hidePopover?.(); connectWallet(); } } }, 'Connect wallet')));
  const trim = (s) => (s.includes('.') ? s.replace(/(\.\d{6})\d+$/, '$1').replace(/\.?0+$/, '') : s);
  const row = (k, v, note) => el('tr', {}, el('td', { class: 'muted' }, k), el('td', { class: 'num' }, v), el('td', { class: 'muted small' }, note || ''));
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
  const copy = (e) => { const b = e.currentTarget; navigator.clipboard?.writeText(S.me).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1200); }).catch(() => { b.textContent = 'Select and copy'; }); };
  const x = W.me === S.me ? W.base : null, y = W.me === S.me ? W.hedera : null, wait = el('p', { class: 'muted small' }, 'Reading…');
  const baseBox = !x ? wait : x.err ? el('p', { class: 'muted small' }, x.err) : el('table', {}, el('tbody', {},
    row('ETH', trim(formatEther(x.eth)), 'pays gas'),
    row('USDC', trim(usd(x.usdc)), x.usdc === 0n ? out(FAUCET.usdc, 'get test USDC') : 'becomes PAI, 1 for 1'),
    x.pai === null ? null : row('basePAI', trim(pai(x.pai)), 'crosses to Hedera')));
  const hedBox = !y ? wait.cloneNode(true) : y.err ? el('p', { class: 'muted small' }, y.err) : y.none ? el('p', { class: 'small' }, 'Hedera has no account for this address yet. It is made the first time the address receives HBAR. ', out(FAUCET.hbar, 'Get test HBAR')) : el('table', {}, el('tbody', {},
    row('Account', y.account, ''),
    row('HBAR', trim(formatUnits(y.hbar, 8)), y.hbar === 0n ? out(FAUCET.hbar, 'get test HBAR') : 'pays the toll and gas'),
    row('hbarPAI', y.pai === null ? '0' : trim(formatUnits(y.pai, y.paiDec)), y.pai === null ? 'not held yet' : 'crosses to Base'),
    y.others ? row('Other tokens', String(y.others), 'do not cross') : null));
  const on = S.provider ? (S.walletChain ? chainName(S.walletChain) : 'network unknown') : 'not connected: the address is remembered, and nothing can be signed';
  const sw = (src) => (S.provider && S.walletChain !== src.chainId ? el('button', { class: 'mini', disabled: !!(S.busy || S.switching), on: { click: () => pickNetwork(src.key).then(drawWallet) } }, `Switch to ${src.name}`) : null);
  box.replaceChildren(
    el('p', { class: 'wal-addr' }, el('code', {}, S.me), ' ', el('button', { class: 'mini', on: { click: copy } }, 'Copy')),
    el('p', { class: 'small' }, el('span', { class: 'muted' }, 'Wallet: '), S.provider ? (S.via || 'wallet') : 'none', el('span', { class: 'muted' }, ' · Network: '), el('span', { class: wrongNet() ? 'warn' : '' }, on)),
    el('p', { class: 'wal-acts' }, sw(SOURCES.base), sw(SOURCES.hedera),
      S.provider ? null : el('button', { class: 'mini', on: { click: () => { $('b-wallet').hidePopover?.(); connectWallet(); } } }, 'Reconnect'),
      el('button', { class: 'mini', disabled: W.busy, on: { click: readWallet } }, W.busy ? 'Reading…' : 'Refresh'),
      el('button', { class: 'mini out', title: 'Disconnect, sign out, and remove what this browser kept about this address', on: { click: logout } }, 'Log out')),
    el('h3', {}, 'Base Sepolia ', out(`${SOURCES.base.explorer}${SOURCES.base.addrPath}${S.me}`, 'explorer')), baseBox,
    el('h3', {}, 'Hedera testnet ', out(`${SOURCES.hedera.explorer}${SOURCES.hedera.addrPath}${S.me}`, 'HashScan')), hedBox,
    el('p', { class: 'muted small' }, W.at && W.me === S.me ? `Read from both chains at ${new Date(W.at).toISOString().slice(11, 19)} UTC. The page reads only; nothing here signs or sends.` : 'The page reads only; nothing here signs or sends.'),
    el('p', { class: 'muted small' }, 'Log out disconnects the wallet, ends the sign-in, and removes this address and its list of crossings from this browser. Your crossings stay on chain.'));
}
$('b-wallet')?.addEventListener('toggle', (e) => { if (e.newState === 'open') { drawWallet(); readWallet(); } });
function drawConn() {
  const box = $('conn'); if (!box) return;
  if (S.pick) return box.replaceChildren(el('span', { class: 'muted' }, 'Choose a wallet: '), ...walletList().map((w) => el('button', { class: 'mini', on: { click: () => connectWith(w) } }, w.info.name)), el('button', { class: 'link', on: { click: () => { S.pick = false; drawConn(); } } }, 'Cancel'));
  if (!S.me) return box.replaceChildren(el('span', { class: 'dot off', 'aria-hidden': 'true' }), el('span', { class: 'muted' }, S.connecting ? 'Connecting: approve it in your wallet…' : 'No wallet connected'));
  box.replaceChildren(...[el('span', { class: 'dot on', 'aria-hidden': 'true' }), el('span', { class: 'who' }, addrLink(S.me)),
    S.provider ? netPicker() : el('span', { class: 'muted' }, 'reconnect to sign'),
    el('button', { class: 'link', on: { click: () => (S.provider ? disconnect() : connectWallet()) } }, S.provider ? 'Disconnect' : 'Reconnect'),
    wrongNet() ? el('div', { class: 'netask', role: 'alert' },
      el('span', {}, S.switching ? `Approve the switch to ${S.switching} in your wallet…` : `Your wallet is on ${chainName(S.walletChain)}. This crossing is sent from ${SRC.name}.`),
      el('button', { class: 'mini', disabled: !!S.switching, on: { click: () => switchWallet().then(render) } }, `Switch to ${SRC.name}`)) : null].filter(Boolean));
}

// ask the wallet to move to a source network (adding it first if the wallet does not know it)
async function switchWallet(src = SRC) {
  if (!S.provider) { log('reconnect your wallet to send a transaction', 'e'); return false; }
  const id = Number(await S.provider.request({ method: 'eth_chainId' }).catch(() => 0));
  if (id === src.chainId) { S.walletChain = id; return true; }
  S.switching = src.name; drawConn(); drawSwapFoot();
  try {
    try { await S.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: toHex(src.chainId) }] }); }
    catch (e) {
      if (e?.code === 4902) { // Hedera's relay speaks 18-decimal weibars, so the wallet's HBAR has 18 decimals
        const cur = src.key === 'hedera' ? { name: 'HBAR', symbol: 'HBAR', decimals: 18 } : { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 };
        try { await S.provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: toHex(src.chainId), chainName: src.name, nativeCurrency: cur, rpcUrls: [src.rpc], blockExplorerUrls: [src.explorer] }] }); }
        catch (e2) { log(`Your wallet did not add ${src.name}: ${explain(e2)}`, 'e'); return false; }
      } else { log(e?.code === 4001 ? `You declined the switch to ${src.name}. Nothing was sent.` : `Your wallet did not switch to ${src.name}: ${explain(e)}`, 'e'); return false; }
    }
    S.walletChain = Number(await S.provider.request({ method: 'eth_chainId' }).catch(() => 0));
    if (S.walletChain === src.chainId) S.msg = null; // an earlier 'declined' no longer applies
    return S.walletChain === src.chainId;
  } finally { S.switching = null; }
}
const ensureChain = () => switchWallet(SRC);
async function send(label, address, functionName, args, value = 0n, onHash = null) {
  const wallet = createWalletClient({ account: S.me, chain: SRC.chain, transport: custom(S.provider) });
  let request;
  try { ({ request } = await pub.simulateContract({ address, abi: ABI, functionName, args, value, account: S.me })); }
  catch (e) { log(`${label} not sent: ${explain(e)}`, 'e'); return null; }
  try {
    // estimate AT the live gas price (a default estimate runs at price 0, where the Troll's toll and its Tfee transfer to the Treasury
    // vanish, so raise() would run out of gas in Troll.collect); +30% and +50,000, as agent/src/bridge.ts bridgeGas
    const fees = await feesFor();
    const est = await pub.estimateGas({ account: S.me, to: address, data: encodeFunctionData({ abi: ABI, functionName, args }), value, gasPrice: fees.eff });
    request.gas = (est * 13n) / 10n + 50000n;
    if (!fees.legacy) { delete request.gasPrice; request.maxFeePerGas = fees.maxFee; request.maxPriorityFeePerGas = fees.tip; } // the gas setting's tip
    const hash = await wallet.writeContract(request);
    if (onHash) onHash(hash);
    log(`${label} sent, waiting`, '', txLink(hash));
    const r = await pub.waitForTransactionReceipt({ hash });
    log(`${label} ${r.status === 'success' ? 'confirmed' : 'reverted'} in block ${r.blockNumber}`, r.status === 'success' ? 'o' : 'e', txLink(hash));
    return r.status === 'success' ? r : null;
  } catch (e) { log(`${label}: ${explain(e)}`, 'e'); return null; }
}

// ---------------------------------------------------------------- where it lands: you, unless you say otherwise
const destNow = () => SRC.dests.find((d) => String(d.eid) === ($('xdest')?.value || S.form.xdest)) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
let recvTimer = null, recvSeq = 0;
function checkRecv() { // validates what is typed, resolves a Hedera 0.0.N, and says what it found
  clearTimeout(recvTimer);
  const raw = ($('xto')?.value || '').trim(), dest = destNow(), seq = ++recvSeq;
  S.form.xto = raw;
  if (!S.recv.custom) return;
  if (!raw) { Object.assign(S.recv, { to: null, note: '', err: '', warn: false }); drawRecvNote(); drawSwapFoot(); return; }
  recvTimer = setTimeout(async () => {
    try {
      if (!dest) throw new Error('no open lane to send to');
      const { to, note } = await resolveTo(raw, dest);
      if (seq !== recvSeq) return;
      const self = S.me && to.toLowerCase() === S.me.toLowerCase();
      Object.assign(S.recv, { to, err: '', warn: /bounces/.test(note), note: self ? 'This is your own address.' : note });
    } catch (e) {
      if (seq !== recvSeq) return;
      Object.assign(S.recv, { to: null, note: '', warn: false, err: /^0\.0\./.test(raw) && !dest?.hedera ? `${dest?.name || 'This chain'} has no 0.0.N accounts: enter a 0x address` : (e.message || String(e)).replace(/^recipient: /, 'Enter ') });
    }
    drawRecvNote(); drawSwapFoot();
  }, 300);
}
function drawRecvNote() {
  const n = $('xtoNote'); if (!n) return;
  const v = S.recv;
  n.className = `small ${v.err ? 'bad' : v.warn ? 'warn' : 'muted'}`;
  n.replaceChildren(v.err ? `✗ ${v.err}` : v.to ? el('span', {}, v.warn ? '! ' : '✓ ', el('span', { class: 'mono' }, v.to), v.note ? ` · ${v.note}` : '') : 'It lands at this address. Check it: a crossing to a wrong address cannot be undone.');
}
function setRecvCustom(on) {
  keepForm();
  S.recv = { custom: on, to: null, note: '', err: '', warn: false };
  S.form.xto = '';
  render();
  if (on) $('xto')?.focus();
}
function recvRow(dest) {
  if (!S.recv.custom) {
    return el('div', { class: 'row recv-row' }, el('span', { class: 'muted small' }, 'Receive at'),
      el('span', { class: 'small' }, S.me ? [el('b', {}, 'you'), ' ', el('span', { class: 'mono', title: S.me }, short(S.me))] : 'your own address'),
      el('button', { class: 'link small', on: { click: () => setRecvCustom(true) } }, 'Change'));
  }
  return el('div', { class: 'recv-edit' },
    el('div', { class: 'row' }, el('label', { class: 'muted small', for: 'xto' }, 'Receive at another address'),
      el('button', { class: 'link small', on: { click: () => setRecvCustom(false) } }, 'Use my address')),
    el('input', { id: 'xto', class: 'to', placeholder: dest?.hedera ? '0x… or a Hedera account 0.0.N' : '0x…', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'xtoNote', on: { input: checkRecv } }),
    el('div', { id: 'xtoNote', class: 'small muted', role: 'status' }));
}

// ---------------------------------------------------------------- the crossing
async function cross() {
  if (S.busy) return;
  keepForm(); // read the form before the re-render below
  const f = { ...S.form }, before = S.track;
  S.busy = true; S.msg = null; render();
  try {
    if (!(await ensureChain())) return;
    const dest = SRC.dests.find((d) => String(d.eid) === f.xdest) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
    const amt = parseUnits((f.xamt || '0').trim(), 6);
    if (amt <= 0n) return log('enter an amount', 'e');
    if (S.recv.custom && !f.xto.trim()) return log('enter the address that should receive it, or choose "Use my address"', 'e');
    const { to, note } = await resolveTo(S.recv.custom ? f.xto : '', dest);
    log(`receive at ${to}${note ? ` (${note})` : ''}`);
    const amtPai = amt * SCALE;
    if (amtPai % DUST) return log('amount has more than 6 decimals', 'e');
    const st = await drawbridgeState(dest).catch(() => null);
    if (st && !st.down) return log(`The bridge to ${dest.name} is closed: ${why(st.reason)}. Nothing was sent.`, 'e');
    if (dest.hedera) { // the recipient must be able to hold hbarPAI, or the crossing bounces after the fees are paid
      const h = await hederaCanHold(to);
      if (h === 'blocked') return log(`${short(to)} cannot hold hbarPAI on Hedera: it is not associated with the token (${HPAI_ID}) and has no automatic slot. The crossing would bounce. Associate hbarPAI in that account first.`, 'e');
      if (h === 'none' && S.okNoAccount !== to) { S.okNoAccount = to; return log(`Hedera has no account for ${short(to)} yet. Delivery to an address with no account is not proven on this testnet: it may create the account, or bounce and return basePAI to you on Base after the fees are paid. To be safe, get test HBAR for this address first. Press the button again to send anyway.`, 'e', ext(FAUCET.hbar, 'Hedera faucet')); }
    }
    await readChain();
    const needPai = S.paiBal < amtPai && SRC.usdc;
    const needUsdc = needPai ? (amtPai - S.paiBal + SCALE - 1n) / SCALE : 0n;
    if (S.paiBal < amtPai && !SRC.usdc) return log(`not enough ${SRC.asset}: need ${pai(amtPai)}, have ${pai(S.paiBal)} (hbarPAI comes from a crossing from Base)`, 'e');
    if (needPai && S.usdcBal < needUsdc) return log(`not enough USDC: need ${usd(needUsdc)}, have ${usd(S.usdcBal)}`, 'e');
    startTrack(dest, to, amtPai, { approve: needPai && S.allowance < needUsdc, deposit: needPai });
    if (S.paiBal < amtPai) { // steps 1 and 2: only the PAI still missing
      const need = needUsdc;
      if (S.allowance < need) {
        stepRun('approve');
        if (!(await send(`1/3 approve ${usd(need)} USDC to the CreditWell`, SRC.usdc, 'approve', [SRC.well, need], 0n, (h) => stepTx('approve', h)))) return stepFail('approve');
        stepOk('approve');
      }
      stepRun('deposit');
      if (!(await send(`2/3 deposit ${usd(need)} USDC → PAI`, SRC.well, 'deposit', [need, S.me], 0n, (h) => stepTx('deposit', h)))) return stepFail('deposit');
      stepOk('deposit');
      await readChain();
    }
    const q = await quote(dest, to, amtPai);
    if (S.eth < q.value) { stepFail('raise', `not enough ${SRC.native} for the fee`); return log(`not enough ${SRC.native} for the fee: need ≈${nat(q.value)}, have ${nat(S.eth)}`, 'e'); }
    log(`quote: LayerZero ${nat(q.lzFee)}${q.gasOn ? ` (incl. gas on arrival: ${q.gasOn.text} ${q.gasOn.unit} to ${short(to)} on ${q.gasOn.chain})` : ''}${q.drop ? ` (incl. the return fare: ${natOf(q.drop.chain, q.drop.amount)} to the ${SOURCES[q.drop.chain].name} moat)` : ''} + toll budget ${nat(q.toll)} (unused toll is refunded)`);
    stepRun('raise');
    const r = await send(`${SRC.usdc ? '3/3 ' : ''}raise ${usd(amt)} ${SRC.asset} → ${dest.asset} on ${dest.name}`, SRC.draw, 'raise', [dest.eid, to, amtPai, q.options], q.value, (h) => stepTx('raise', h));
    if (!r) return stepFail('raise');
    for (const lg of r.logs) {
      if (lg.address.toLowerCase() !== SRC.draw.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: ABI, data: lg.data, topics: lg.topics });
        if (ev.eventName === 'GateOpened') remember({ id: ev.args.id, to: ev.args.to, dstEid: Number(ev.args.dstEid), amt: ev.args.amt.toString(), tx: r.transactionHash });
        if (ev.eventName === 'GateOpened') { stepOk('raise'); followCrossing(ev.args.id, r.transactionHash); }
        if (ev.eventName === 'GateOpened') log(`crossing ${short(ev.args.id)} OPEN: ${pai(ev.args.amt)} PAI → ${short(ev.args.to)} on ${dest.name}. Follow the message on`, '',
          el('a', { href: `${CFG.lzscan}/tx/${r.transactionHash}`, target: '_blank', rel: 'noopener' }, 'LayerZero Scan'));
      } catch { /* other events */ }
    }
  } catch (e) { // a step that was waiting or running did not happen: say so on the tracker too
    const x = S.track && S.track !== before && !S.track.id && S.track.steps.find((y) => y.state === 'run' || y.state === 'wait');
    if (x) stepFail(x.key, explain(e));
    log(explain(e), 'e');
  }
  finally { S.busy = false; await refresh(); }
}
// ---------------------------------------------------------------- redeem as ETH, pay with ETH (swapPAI + Uniswap v3)
// Redeeming is always 1 PAI = 1 USDC at the CreditWell. "As ETH" swaps that USDC on Uniswap in the same transaction, so
// the redeemer gets the market price and pays the pool's fee (operator, 2026-12-05). The best of the fee tiers is used.
// The phi fee (swap_pai.sol): 16.18 % of the call's gas fee, paid on top of gas, all of it to the treasury contract
// (the Treasury). The page sends twice the expected fee at the max gas price; the contract returns what it does not take.
const PHI_GAS = 450000n + 42000n, PHI_WAD = 161803398874989485n;
async function phiBudget() { const f = await feesFor(); return { fee: PHI_GAS * f.eff * PHI_WAD / 10n ** 18n, send: PHI_GAS * f.maxFee * PHI_WAD / 10n ** 18n * 2n }; }
const phiNote = (b) => ` Plus the φ fee, about ${Number(formatEther(b.fee)).toPrecision(3)} ETH (16.18% of the gas fee), which goes to the treasury.`;
const SLIP = 995n; // accept no less than 99.5 % of the quote; below it the transaction reverts and nothing moves
const v3path = (a, fee, b) => `0x${a.slice(2)}${fee.toString(16).padStart(6, '0')}${b.slice(2)}`.toLowerCase();
async function bestPool(tokenIn, tokenOut, amountIn) { // { out, fee } across the fee tiers, or null
  const tries = await Promise.all(SRC.poolFees.map((fee) => pub.simulateContract({ address: SRC.quoter, abi: ABI, functionName: 'quoteExactInputSingle', args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }] })
    .then((r) => ({ out: r.result[0], fee })).catch(() => null)));
  return tries.filter(Boolean).sort((a, b) => (b.out > a.out ? 1 : b.out < a.out ? -1 : 0))[0] || null;
}
const amtOf = (text, decimals) => { try { return /\d/.test(text || '') ? parseUnits(text.trim(), decimals) : 0n; } catch { return 0n; } };
const feePct = (fee) => `${fee / 10000}%`;
let zTimer;
function zapQuote() { // refresh both hints under the redeem and pay forms
  clearTimeout(zTimer);
  zTimer = setTimeout(async () => {
    keepForm();
    const r = amtOf(S.form.ramt, 6), p = amtOf(S.form.pamt, 18);
    S.zq.out = S.zapLive && S.form.ras === 'eth' && r > 0n ? await bestPool(SRC.usdc, SRC.weth, r).then((q) => q && { ...q, amt: r }) : null;
    S.zq.in = S.zapLive && p > 0n ? await bestPool(SRC.weth, SRC.usdc, p).then((q) => q && { ...q, amt: p }) : null;
    S.zq.phi = S.zapLive ? await phiBudget().catch(() => null) : null;
    drawZapHints();
  }, 350);
}
function drawZapHints() {
  const a = $('rnote'), b = $('pnote'), asEth = S.form.ras === 'eth';
  if ($('rgo')) $('rgo').textContent = asEth ? 'Redeem as ETH' : 'Redeem';
  if (a) {
    const q = S.zq.out;
    a.replaceChildren(!asEth ? ' 1 PAI = 1 USDC from the CreditWell'
      : q ? ` ≈ ${Number(formatEther(q.out)).toPrecision(5)} ETH for ${usd(q.amt)} PAI: 1 PAI = 1 USDC, then sold on Uniswap (pool fee ${feePct(q.fee)}, paid by you). At least ${Number(formatEther(q.out * SLIP / 1000n)).toPrecision(5)} ETH or nothing moves.${S.zq.phi ? phiNote(S.zq.phi) : ''}`
        : ' 1 PAI = 1 USDC, then sold for ETH on Uniswap at the market price. You pay the pool fee. Enter an amount to see it.');
  }
  if (b) {
    const q = S.zq.in;
    b.replaceChildren(q ? ` ≈ ${usd(q.out)} PAI for ${formatEther(q.amt)} ETH: sold for USDC on Uniswap (pool fee ${feePct(q.fee)}, paid by you), then 1 USDC = 1 PAI. At least ${usd(q.out * SLIP / 1000n)} PAI or nothing moves.${S.zq.phi ? phiNote(S.zq.phi) : ''}`
      : ' ETH is sold for USDC on Uniswap, and each USDC makes 1 PAI. Enter an amount to see it.');
  }
}
async function redeem() {
  keepForm();
  if (S.busy || !(await ensureChain())) return;
  const amt = amtOf(S.form.ramt, 6);
  if (amt <= 0n) return log('enter an amount to redeem', 'e');
  if (amt * SCALE > S.paiBal) return log(`you hold ${pai(S.paiBal)}, less than that`, 'e');
  const asEth = S.form.ras === 'eth' && S.zapLive;
  S.busy = true; render();
  try {
    if (!asEth) { await send(`redeem ${usd(amt)} PAI → USDC`, SRC.well, 'redeem', [amt * SCALE, S.me]); return; }
    const q = await bestPool(SRC.usdc, SRC.weth, amt);
    if (!q) return log('no Uniswap pool answered for USDC → ETH; redeem to USDC instead', 'e');
    const allowed = await pub.readContract({ address: S.paiAddr, abi: ABI, functionName: 'allowance', args: [S.me, SRC.zap] });
    if (allowed < amt * SCALE && !(await send(`1/2 approve ${usd(amt)} PAI to swapPAI`, S.paiAddr, 'approve', [SRC.zap, amt * SCALE]))) return;
    const min = q.out * SLIP / 1000n, deadline = BigInt(Math.floor(Date.now() / 1000) + 600), phi = await phiBudget();
    await send(`redeem ${usd(amt)} PAI → ≈ ${Number(formatEther(q.out)).toPrecision(5)} ETH (at least ${Number(formatEther(min)).toPrecision(5)}), φ fee to the treasury`, SRC.zap, 'redeemAs', [amt * SCALE, v3path(SRC.usdc, q.fee, SRC.weth), min, S.me, true, deadline], phi.send);
  } finally { S.busy = false; refresh(); }
}
async function payWithEth() {
  keepForm();
  if (S.busy || !S.zapLive || !(await ensureChain())) return;
  const amt = amtOf(S.form.pamt, 18);
  if (amt <= 0n) return log('enter how much ETH to pay with', 'e');
  if (amt >= S.eth) return log(`you hold ${formatEther(S.eth)} ETH; leave some for gas`, 'e');
  S.busy = true; render();
  try {
    const q = await bestPool(SRC.weth, SRC.usdc, amt);
    if (!q || q.out === 0n) return log('that much ETH buys less than one millionth of a USDC', 'e');
    const min = q.out * SLIP / 1000n, deadline = BigInt(Math.floor(Date.now() / 1000) + 600), phi = await phiBudget();
    await send(`pay ${formatEther(amt)} ETH → ≈ ${usd(q.out)} PAI (at least ${usd(min)}), φ fee to the treasury`, SRC.zap, 'payWith', [v3path(SRC.weth, q.fee, SRC.usdc), amt, min * SCALE, S.me, true, deadline], amt + phi.send);
  } finally { S.busy = false; refresh(); }
}
// ---------------------------------------------------------------- send on the same chain (client asset transfer)
// Base: PAI (18 dp) or USDC (6 dp). Hedera: hbarPAI through its HTS token's ERC-20 facade (6 dp); the recipient must have
// hbarPAI associated (or a free auto-association slot), otherwise Hedera refuses the transfer and nothing moves.
function sendAssets() {
  if (SRC.key === 'hedera') return S.hpaiToken ? [{ key: 'hpai', label: 'hbarPAI', address: S.hpaiToken, decimals: 6, bal: S.paiBal / SCALE }] : [];
  return [S.paiAddr ? { key: 'pai', label: 'PAI', address: S.paiAddr, decimals: 18, bal: S.paiBal } : null, { key: 'usdc', label: 'USDC', address: SRC.usdc, decimals: 6, bal: S.usdcBal }].filter(Boolean);
}
async function sendAsset() {
  keepForm();
  if (S.busy || !(await ensureChain())) return;
  const a = sendAssets().find((x) => x.key === S.form.sasset) || sendAssets()[0];
  if (!a) return log('nothing to send on this chain yet', 'e');
  const raw = (S.form.sto || '').trim();
  if (!isAddress(raw)) return log('recipient: a 0x address', 'e');
  const to = getAddress(raw);
  let amt;
  try { amt = parseUnits((S.form.samt || '0').trim(), a.decimals); } catch { return log('amount: a number', 'e'); }
  if (amt <= 0n) return log('enter an amount to send', 'e');
  if (amt > a.bal) return log(`not enough ${a.label}: have ${formatUnits(a.bal, a.decimals)}`, 'e');
  S.busy = true; render();
  await send(`send ${formatUnits(amt, a.decimals)} ${a.label} → ${short(to)}`, a.address, 'transfer', [to, amt]);
  S.busy = false; refresh();
}
async function lookup(idRaw, out) {
  const id = (idRaw || '').trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(id)) return log('a crossing id is 0x + 64 hex characters', 'e');
  const c = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'crossings', args: [id] });
  const [from, to, dstEid, amt, openedAt, gate] = c;
  if (Number(gate) === 0) { // no open record here: the destination still knows whether it landed (1) or was refused (2)
    out.replaceChildren(el('p', { class: 'muted' }, `Crossing ${short(id)}: no open record on ${SRC.name}. Reading the other chain…`));
    const fars = SRC.dests.filter((d) => S.lanes[d.eid]?.active).map((d) => farOf(d.eid)).filter(Boolean);
    const seen = await Promise.all(fars.map((far) => pubs[far.key].readContract({ address: far.draw, abi: ABI, functionName: 'landed', args: [id] }).then(Number).catch(() => null)));
    const i = seen.findIndex((x) => x === 1 || x === 2);
    out.replaceChildren(el('p', {}, i >= 0 && seen[i] === 1 ? `Crossing ${short(id)}: delivered on ${fars[i].name} and confirmed back on ${SRC.name}. It is closed.`
      : i >= 0 ? `Crossing ${short(id)}: ${fars[i].name} refused it. It bounced, and the amount was returned to the sender on ${SRC.name}. It is closed.`
        : seen.some((x) => x === null) ? `Crossing ${short(id)}: no open record on ${SRC.name}, and the other chain could not be read just now. Try again.`
          : `Crossing ${short(id)}: no record on ${SRC.name} or on ${fars.map((f) => f.name).join(', ') || 'the other chain'}. Crossings are recorded on the chain they leave from. If it left from the other chain, switch "Send from" on the card and look again.`));
    return;
  }
  const now = BigInt(Math.floor(Date.now() / 1000)), due = openedAt + RECLAIM_DELAY, dest = SRC.dests.find((d) => d.eid === Number(dstEid));
  const rows = [['From', from], ['To', to], ['Destination', dest ? dest.name : String(dstEid)], ['Amount', `${pai(amt)} PAI`], ['Opened', new Date(Number(openedAt) * 1000).toLocaleString()], ['Gate', ['NONE', 'OPEN', 'CONFIRMED'][Number(gate)]]];
  const slamOk = Number(gate) === 1 && now > due && S.me;
  out.replaceChildren(el('dl', { class: 'kv' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'mono' }, v)])),
    Number(gate) === 1 ? el('p', { class: 'muted' }, now > due ? 'Open for over 30 days: anyone may ask the destination to settle it (reclaim). If it never landed, the PAI comes back to the sender.' : `Still in flight. If it has not landed by ${new Date(Number(due) * 1000).toLocaleString()}, it can be reclaimed here.`) : null,
    slamOk ? el('button', { on: { click: () => slam(id, dest) } }, 'Reclaim (slam)') : null);
}
async function slam(id, dest) {
  if (!(await ensureChain())) return;
  const peer = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'peers', args: [dest.eid] });
  const message = encodeAbiParameters([{ type: 'uint8' }, { type: 'bytes32' }], [4, id]); // MSG_RECLAIM
  const options = lzOptions(200000n);
  const combined = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'combineOptions', args: [dest.eid, 4, options] }).catch(() => options); // slam pays enforced + ours
  const fee = await pub.readContract({ address: SRC.endpoint, abi: ABI, functionName: 'quote', args: [{ dstEid: dest.eid, receiver: peer, message, options: combined, payInLzToken: false }, SRC.draw] });
  const v = fee.nativeFee * SRC.toWire;
  await send(`reclaim ${short(id)}`, SRC.draw, 'slam', [id, options], v + v / 5n);
  refresh();
}
const STORE = 'drawbridge.crossings';
function remembered() { try { return (JSON.parse(localStorage.getItem(STORE) || '{}')[`${SRC.key}:${SRC.draw}:${S.me}`.toLowerCase()] || []); } catch { return []; } }
function remember(x) {
  try { const all = JSON.parse(localStorage.getItem(STORE) || '{}'), k = `${SRC.key}:${SRC.draw}:${S.me}`.toLowerCase(); all[k] = [x, ...(all[k] || []).filter((y) => y.id !== x.id)].slice(0, 50); localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* private mode */ }
}
async function readMine() {
  if (!S.live || !S.me) return;
  // sepolia.base.org answers eth_getLogs for at most 200 blocks ("limited to a 200 range", read 2026-12-04), so the scan
  // covers the last ~50 min in 200-block chunks; crossings this browser opened are also remembered locally, and any
  // crossing can be looked up by id below
  const head = await pub.getBlockNumber(), event = ABI.find((x) => x.name === 'GateOpened'), logs = [];
  const step = SRC.logChunk;
  for (let i = 0n; i < 15n; i++) {
    const to = head - i * step; if (to <= 0n) break;
    const from = to > step - 1n ? to - (step - 1n) : 0n;
    try { logs.unshift(...await pub.getLogs({ address: SRC.draw, event, fromBlock: from, toBlock: to })); } catch { break; }
  }
  const seen = new Set(), me = S.me.toLowerCase();
  const fromChain = logs.filter((l) => l.args.from.toLowerCase() === me).map((l) => ({ id: l.args.id, to: l.args.to, dstEid: Number(l.args.dstEid), amt: l.args.amt.toString(), tx: l.transactionHash }));
  S.mine = [...fromChain.reverse(), ...remembered()].filter((x) => !seen.has(x.id) && seen.add(x.id));
}

// ---------------------------------------------------------------- the transaction tracker (feedback for every crossing)
// Each step is read from chain, never assumed: the source receipt (sent), the destination's landed(id) (1 = minted,
// 2 = refused, so it bounces), and the source's crossings(id) record (deleted = closed: confirmed or refunded).
// LayerZero Scan's message status is shown beside it when its API knows the message.
const LZAPI = 'https://scan-testnet.layerzero-api.com/v1/messages/tx/';
const farOf = (eid) => Object.values(SOURCES).find((x) => SRC_EID[x.key] === eid);
function startTrack(dest, to, amtPai, need) {
  const far = farOf(dest.eid);
  S.track = { src: SRC.key, dest, to, amtPai, id: null, srcTx: null, lz: null, steps: [
    need.approve ? { key: 'approve', label: 'Approve USDC (exactly the amount)' } : null,
    need.deposit ? { key: 'deposit', label: 'Deposit USDC → PAI 1:1' } : null,
    { key: 'raise', label: `Burn ${SRC.asset} on ${SRC.name} and send` },
    { key: 'land', label: `Delivered: ${dest.asset} minted on ${dest.name}` + (far ? '' : ' (not watchable from here)') },
    { key: 'close', label: `Confirmed back on ${SRC.name}: crossing closed` },
  ].filter(Boolean).map((x) => ({ ...x, state: 'wait' })) };
  drawTrack();
}
const step = (k) => S.track?.steps.find((x) => x.key === k);
function stepRun(k) { const x = step(k); if (x) { x.state = 'run'; drawTrack(); } }
function stepOk(k, note) { const x = step(k); if (x) { x.state = 'ok'; if (note) x.note = note; drawTrack(); costStep(k); } }
function costStep(k) { // read the receipt once the step's transaction is known: gas used, price, LayerZero fee, Troll fee
  const x = step(k); if (!x || !x.tx || x.cost || x.costing) return;
  const c = SOURCES[x.chain || S.track.src]; x.costing = true;
  fetchCost(c.rpc, x.tx, c.toWire).then((r) => { x.cost = r; drawTrack(); }).catch(() => {}).finally(() => { x.costing = false; });
}
async function fillHops(t) { // the delivery tx (hop 1) and the confirmation tx (hop 2), from LayerZero Scan
  const land = step('land'), close = step('close');
  if (land && !land.tx && t.lz?.dstTx) { land.tx = t.lz.dstTx; land.chain = farOf(t.dest.eid)?.key; if (land.state === 'ok') costStep('land'); }
  if (land?.tx && close && !close.tx) {
    const m = (await fetch(LZAPI + land.tx).then((r) => (r.ok ? r.json() : null)).catch(() => null))?.data?.[0];
    const h = m?.destination?.tx?.txHash; if (h) { close.tx = h; close.chain = t.src; if (close.state === 'ok') costStep('close'); }
  }
}
function stepFail(k, note) { const x = step(k); if (x) { x.state = 'err'; if (note) x.note = note; drawTrack(); } }
function stepTx(k, h) { const x = step(k); if (x) { x.tx = h; x.chain = S.track.src; drawTrack(); } }
async function followCrossing(id, srcTx) {
  const t = S.track; if (!t) return;
  t.id = id; t.srcTx = srcTx; stepRun('land'); drawTrack();
  const src = SOURCES[t.src], far = farOf(t.dest.eid), t0 = Date.now();
  while (S.track === t && Date.now() - t0 < 45 * 60 * 1000) {
    try {
      const j = await fetch(LZAPI + srcTx).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const m = j?.data?.[0];
      if (m) t.lz = { status: m.status?.name || '?', dstTx: m.destination?.tx?.txHash || null };
      if (far && step('land').state !== 'ok' && step('land').state !== 'err') {
        const l = Number(await pubs[far.key].readContract({ address: far.draw, abi: ABI, functionName: 'landed', args: [id] }).catch(() => 0));
        if (l === 1) { if (t.lz?.dstTx) { step('land').tx = t.lz.dstTx; step('land').chain = far.key; } stepOk('land'); stepRun('close'); }
        if (l === 2) { stepFail('land', `${t.dest.name} refused it (lane frozen, inbound limit, stale, or the recipient can't hold ${t.dest.asset}): it bounces, and the ${src.asset} is minted back to you`); stepRun('close'); }
      }
      await fillHops(t);
      const c = await pubs[src.key].readContract({ address: src.draw, abi: ABI, functionName: 'crossings', args: [id] }).catch(() => null);
      if (c && Number(c[5]) === 0 && step('land').state !== 'run') { // record deleted: closed
        stepOk('close', step('land').state === 'err' ? `refunded on ${src.name}` : 'delivered and confirmed');
        log(`crossing ${short(id)} closed: ${step('land').state === 'err' ? 'bounced and refunded' : 'delivered and confirmed'}`, 'o', null, step('land').state === 'err' ? '' : 'Done. ');
        refresh();
        for (let i = 0; i < 40 && S.track === t && !(step('close').tx && step('land').tx); i++) { await new Promise((r) => setTimeout(r, 8000)); await fillHops(t); } // LayerZero Scan indexes a little later
        costStep('land'); costStep('close'); return;
      }
    } catch { /* keep watching */ }
    drawTrack();
    await new Promise((r) => setTimeout(r, 8000));
  }
}
function trackCrossing(x, scroll = true) { // resume watching one of your recent crossings
  const dest = SRC.dests.find((d) => d.eid === x.dstEid); if (!dest) return;
  S.track = { src: SRC.key, dest, to: x.to, amtPai: BigInt(x.amt), id: null, srcTx: null, lz: null, steps: [
    { key: 'raise', label: `Burn ${SRC.asset} on ${SRC.name} and send`, state: 'ok', tx: x.tx, chain: SRC.key },
    { key: 'land', label: `Delivered: ${dest.asset} minted on ${dest.name}`, state: 'wait' },
    { key: 'close', label: `Confirmed back on ${SRC.name}: crossing closed`, state: 'wait' }] };
  costStep('raise'); followCrossing(x.id, x.tx); if (scroll) $('swap')?.scrollIntoView({ behavior: 'smooth' });
}
const ICON = { wait: '○', run: '◌', ok: '●', err: '✕' };
function txA(chainKey, h) { const c = SOURCES[chainKey]; return el('a', { href: `${c.explorer}${c.txPath}${h}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(h)); }
function drawTrack() {
  const box = $('track'); if (!box) return;
  const t = S.track; if (!t) { box.replaceChildren(); return; }
  const st = (k) => t.steps.find((x) => x.key === k)?.state, failed = t.steps.find((x) => x.state === 'err');
  // the outcome in one sentence, above the steps
  const verdict = st('land') === 'err' ? ['is-err', `✕ Failed: it bounced. ${t.dest.name} refused it, and your ${SOURCES[t.src].asset} is minted back to you on ${SOURCES[t.src].name}.`]
    : failed ? ['is-err', `✕ Failed at "${failed.label}"${failed.note ? ` (${failed.note})` : ''}. Nothing was sent after that step.`]
    : st('close') === 'ok' ? ['is-ok', `✓ Completed: ${pai(t.amtPai)} ${t.dest.asset} at ${short(t.to)} on ${t.dest.name}.`]
    : st('land') === 'ok' ? ['is-ok', `✓ Arrived: ${pai(t.amtPai)} ${t.dest.asset} at ${short(t.to)} on ${t.dest.name}. Waiting for the confirmation to return.`]
    : st('raise') === 'ok' ? ['is-run', `In progress: sent, on its way to ${t.dest.name}. Each transaction is linked below as it appears. You can leave this page; it stays in your recent crossings.`]
    : ['is-run', 'In progress: confirm each step in your wallet. Each transaction is linked below as soon as it is sent.'];
  box.replaceChildren(...[
    el('div', { class: `trk-verdict ${verdict[0]}`, role: 'status' }, verdict[1]),
    el('div', { class: 'trk-head' }, `${pai(t.amtPai)} ${SOURCES[t.src].asset} · ${SOURCES[t.src].name} → ${t.dest.name}`, t.id ? el('span', { class: 'muted mono', title: t.id }, ` · ${short(t.id)}`) : null),
    el('ol', { class: 'trk' }, t.steps.map((x) => el('li', { class: `s-${x.state}` }, el('span', { class: 'ico' }, ICON[x.state]), el('span', {}, x.label,
      x.tx ? [' · ', txA(x.chain || t.src, x.tx)] : null,
      x.key === 'land' && t.srcTx ? [' · ', el('a', { href: `${CFG.lzscan}/tx/${t.srcTx}`, target: '_blank', rel: 'noopener' }, 'LayerZero Scan'), t.lz ? el('span', { class: 'muted' }, ` (${t.lz.status})`) : null] : null,
      x.state === 'run' && x.key === 'land' ? el('span', { class: 'muted' }, ' · usually 1–5 minutes') : null,
      x.note ? el('div', { class: 'muted' }, x.note) : null,
      x.cost ? costLine(x, t) : null)))),
    costTotal(t), trackLinks(t), trackNext(t)].filter(Boolean));
}
// Where to see it: the sending transaction on the source explorer and the recipient on the destination explorer.
// The delivery transaction is linked on its own step as soon as LayerZero Scan reports it.
function trackLinks(t) {
  const src = SOURCES[t.src], far = farOf(t.dest.eid), sent = t.srcTx || t.steps.find((x) => x.key === 'raise')?.tx;
  if (!sent) return null;
  return el('div', { class: 'trk-total small' }, 'Follow it: ',
    ext(`${src.explorer}${src.txPath}${sent}`, `the sending transaction on ${src.name}`), ' · ',
    ext(`${CFG.lzscan}/tx/${sent}`, 'the message on LayerZero Scan'),
    far ? [' · ', ext(`${far.explorer}${far.addrPath}${t.to}`, `the receiving account on ${far.name}`)] : null);
}
function trackNext(t) { // after a delivery: what the money is for
  const st = (k) => t.steps.find((x) => x.key === k)?.state;
  if (st('land') === 'err') return st('close') === 'ok' ? el('div', { class: 'trk-total small' }, el('b', {}, 'Next: '), `your ${SOURCES[t.src].asset} is back on ${SOURCES[t.src].name}. `, t.src === 'base' ? 'Redeem it for USDC under "Your balances and recent crossings", or fix the receiving account and cross again.' : 'Fix the receiving address and cross again.') : null;
  if (st('land') !== 'ok') return null;
  return el('div', { class: 'trk-total small' }, el('b', {}, 'Next: '),
    t.dest.hedera ? [el('a', { href: '../mint.html' }, 'mint an agent iNFT on Hedera'), ' (the mint is paid in HBAR, from ', ext(FAUCET.hbar, 'the Hedera faucet'), ') · ']
      : ['redeem basePAI for USDC: choose Base Sepolia under "Send from", then open "Your balances and recent crossings" · '],
    el('a', { href: '../pai.html' }, 'what PAI is and where its contracts are'), ' · ',
    el('button', { class: 'link', on: { click: flip } }, 'cross it back'));
}
function costLine(x, t) { // one hop: gas used × price = cost, and for the raise the LayerZero fee and the Troll fee
  const k = x.chain || t.src, c = x.cost, far = farOf(t.dest.eid);
  const parts = [`gas ${num(c.gasUsed)} × ${priceStr(k, c.gasPrice)} = ${natOf(k, c.gasCost)}${c.l1Fee ? ` (incl. L1 data ${natOf(k, c.l1Fee)})` : ''}${c.ok ? '' : ' · reverted'}`];
  if (c.toll) parts.push(`LayerZero ${natOf(k, c.lzFee)}`, `Troll fee ${natOf(k, c.toll.toll)} (to the moat ${natOf(k, c.toll.toMoat)}, Tfee to the Treasury ${natOf(k, c.toll.tfee)})`, c.refund != null ? `refunded ${natOf(k, c.refund)}` : 'sent by a relayer for your smart account, so the refund is inside that call and not read here');
  if (x.key === 'land') parts.push(`paid by the LayerZero executor out of your LayerZero fee${c.ackFee != null ? ` · return message ${natOf(k, c.ackFee)}, paid by the ${far ? far.name : ''} moat` : ''}`);
  if (x.key === 'close') parts.push('paid by the LayerZero executor out of the moat\'s return fee');
  return el('div', { class: 'cost small' }, parts.join(' · '));
}
function costTotal(t) { // what you paid on the source chain, and gas over every hop
  const mine = t.steps.filter((x) => ['approve', 'deposit', 'raise'].includes(x.key));
  if (!mine.some((x) => x.cost)) return null;
  const tot = senderTotal(mine.map((x) => x.cost)), k = t.src;
  const hop = (key) => step(key)?.cost?.gasUsed;
  const all = tot.gasUsed + (hop('land') || 0n) + (hop('close') || 0n);
  return el('div', { class: 'trk-total' },
    el('div', {}, el('b', {}, `Your cost: ${natOf(k, tot.total)}`), el('span', { class: 'muted' }, ` = gas ${natOf(k, tot.gasCost)} + LayerZero ${natOf(k, tot.lzFee)} + Troll fee ${natOf(k, tot.toll)}${mine.some((x) => !x.cost) ? ' (still reading)' : ''}${mine.some((x) => x.cost?.relayed) ? '. A relayer sent these for your smart account: the gas is what its transactions used, and your wallet settles it' : ''}`)),
    el('div', { class: 'muted' }, `Gas used by this crossing: ${num(all)} = your ${num(tot.gasUsed)} on ${SOURCES[k].name}`
      + (hop('land') != null ? ` + delivery ${num(hop('land'))} on ${t.dest.name}` : ' + delivery (waiting)')
      + (hop('close') != null ? ` + confirmation ${num(hop('close'))} on ${SOURCES[k].name}` : ' + confirmation (waiting)')));
}

// ---------------------------------------------------------------- the bridge card: classic From / To, one button
const swapAmt = () => { try { return parseUnits(($('xamt')?.value || '0').trim() || '0', 6); } catch { return -1n; } };
let qTimer = null;
function requote() {
  clearTimeout(qTimer);
  qTimer = setTimeout(async () => {
    const amt = swapAmt(); const dest = SRC.dests.find((d) => String(d.eid) === ($('xdest')?.value || S.form.xdest)) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
    S.swapQuote = null;
    if (S.live && dest && S.lanes[dest.eid]?.active && amt > 0n) {
      S.gasErr = ''; await hederaRate();
      try { S.swapQuote = await quote(dest, (S.recv.custom && S.recv.to) || S.me || SRC.draw, amt * SCALE); }
      catch (e) { S.swapQuote = null; if (e?.gasArrival) S.gasErr = e.message; }
      drawGas();
    }
    drawSwapFoot();
  }, 400);
}
function flip() {
  const other = SRC.key === 'base' ? 'hedera' : 'base', back = String(SRC_EID[SRC.key]);
  keepForm(); switchSource(other); S.form.xdest = back;
}
// the contract's reason for a closed bridge, in words
const WHY = { 'UP:FROZEN': 'this lane is frozen', 'UP:NO_LANE': 'this lane is not open yet', 'UP:NO_LIMIT': 'no limit is set yet', 'UP:WINDOW_FULL': 'the current limit is used up and is refilling', 'UP:MOAT_DRY': 'the bridge cannot pay for the confirmation yet' };
const why = (r) => WHY[r] || (/^UP:FAR_MOAT_DRY/.test(r) ? 'the far side cannot pay for the return message yet' : String(r).replace(/^UP:/, '').replace(/_/g, ' ').toLowerCase());
function swapButton() {
  const amt = swapAmt(), dest = SRC.dests.find((d) => String(d.eid) === ($('xdest')?.value || S.form.xdest)) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
  const b = dest && S.lanes[dest.eid]?.bridge, need = amt > 0n ? amt * SCALE : 0n;
  if (!S.live) return ['Not deployed on ' + SRC.name, true];
  if (!S.me) return [S.connecting ? 'Connecting…' : 'Connect wallet', !!S.connecting];
  if (wrongNet()) return [S.switching ? 'Approve the switch in your wallet…' : `Switch wallet to ${SRC.name}`, !!S.switching];
  if (!Object.keys(S.lanes).length) return [`Reading the bridge on ${SRC.name}…`, true];
  if (!dest) return ['No open lane', true];
  if (b && !b.down) return [`Bridge closed: ${why(b.reason)}`, true];
  if (amt < 0n) return ['Enter a number', true];
  if (amt === 0n) return ['Enter an amount', true];
  if (S.recv.custom && !($('xto')?.value || '').trim()) return ['Enter the receive address', true];
  if (S.recv.custom && S.recv.err) return ['Fix the receive address', true];
  if (S.recv.custom && !S.recv.to) return ['Checking the receive address…', true];
  if (!balKnown()) return [S.readErr ? 'Your balance could not be read. Trying again…' : 'Reading your balance…', true];
  const lim = S.lanes[dest.eid]?.canSend;
  if (lim != null && need > lim) return [`Over the limit: ${pai(lim)} PAI can cross now`, true];
  if (S.paiBal + (SRC.usdc ? S.usdcBal * SCALE : 0n) < need) return [`Not enough ${SRC.usdc ? 'USDC + basePAI' : SRC.asset}`, true];
  if (S.gas.on && S.gasErr) return [S.gasErr, true];
  if (S.busy) return ['Working… confirm in your wallet', true];
  if (S.swapQuote && S.eth < S.swapQuote.value) return [`Not enough ${SRC.native} for the fee (need ≈ ${natShort(S.swapQuote.value)})`, true];
  const steps = SRC.usdc && S.paiBal < need ? (S.allowance >= (need - S.paiBal) / SCALE ? 2 : 3) : 1;
  const whom = S.recv.custom && S.recv.to && (!S.me || S.recv.to.toLowerCase() !== S.me.toLowerCase()) ? ` to ${short(S.recv.to)}` : '';
  return [`Bridge ${usd(amt)} PAI${whom} on ${dest.name}${steps > 1 ? ` (${steps} wallet steps)` : ''}`, false];
}
// gas measured on the live crossing (test/logs/2026-12-04/drawbridge-crossing-costs.log); raise's gas is estimated live
const GAS_TYPICAL = { approve: 55437n, deposit: 121425n };
function speedPicker() {
  const cur = S.speed || 'standard';
  return el('div', { class: 'speed' }, el('span', { class: 'muted small' }, 'Gas '),
    Object.entries(SPEEDS).map(([k, v]) => el('button', { class: k === cur ? 'primary' : '', title: v.note, 'aria-pressed': String(k === cur),
      on: { click: () => { S.speed = k; try { localStorage.setItem('drawbridge.speed', k); } catch {} drawSwapFoot(); requote(); } } }, v.label)),
    el('div', { class: 'muted small' }, (SRC.key === 'hedera' ? 'Hedera has one fixed gas price and processes in order: the setting changes delivery gas headroom only. '
      : S.traffic ? (S.traffic.busy ? `Busy (blocks ${Math.round(S.traffic.ratio * 100)} % full): ${SPEEDS[cur].note}. ` : `Low traffic (blocks ${Math.round(S.traffic.ratio * 100)} % full): every speed goes in the next block at the minimum tip. ${cur === 'standard' ? '' : `${SPEEDS[cur].label} still adds delivery gas headroom. `}`) : '')
      + 'LayerZero has no paid queue: verification and delivery run in order after your block.'));
}
// Hedera's own HBAR/USD rate: the exchange-rate system contract at 0x168 (hedera-code-snippets
// convert-usd-hbar-system-contract). It is the rate the network prices its fees with, a weighted median of exchanges,
// and Hedera says it is NOT a live price oracle: used here only to show roughly what a cost is in dollars.
const RATE_ABI = parseAbi(['function tinybarsToTinycents(uint256 tinybars) returns (uint256)']);
let hbarRate = { at: 0, centsPerHbar: null }; // tinycents per tinybar = cents per HBAR
async function hederaRate() {
  if (SRC.key !== 'hedera') return null;
  if (Date.now() - hbarRate.at < 300000) return hbarRate.centsPerHbar;
  hbarRate.at = Date.now();
  hbarRate.centsPerHbar = await pub.simulateContract({ address: '0x0000000000000000000000000000000000000168', abi: RATE_ABI, functionName: 'tinybarsToTinycents', args: [100000000n] })
    .then((r) => Number(r.result) / 1e8).catch(() => null);
  return hbarRate.centsPerHbar;
}
const dollars = (wei) => { // HBAR amount in wire units (18 dp) -> "$0.38", or '' when the rate is unknown
  const c = SRC.key === 'hedera' ? hbarRate.centsPerHbar : null; if (!c) return '';
  const d = Number(formatEther(wei)) * c / 100; return ` (about $${d < 0.01 ? d.toFixed(4) : d.toFixed(2)})`;
};
function costBox(q, amt, dest) { // what this crossing costs, part by part, before the wallet opens
  const need = amt * SCALE, pre = SRC.usdc && S.paiBal < need ? (S.allowance >= (need - S.paiBal) / SCALE ? ['deposit'] : ['approve', 'deposit']) : [];
  const gasCost = (pre.reduce((a, k) => a + GAS_TYPICAL[k], 0n) + q.gas) * q.gasPrice, total = gasCost + q.lzFee + q.tollExpected;
  const row = (k, v, cls) => [el('dt', { class: cls || '' }, k), el('dd', { class: cls || '' }, v)];
  return el('div', { class: 'costbox' }, el('dl', { class: 'kv' },
    row('You send', [`${usd(amt)} `, SRC.usdc ? 'USDC' : tk(SRC.asset, false)]), row('Recipient gets', [`${usd(amt)} `, tk(dest ? dest.asset : 'PAI', false)]),
    row(`Network gas (${pre.length + 1} transaction${pre.length ? 's' : ''})`, `≈ ${natShort(gasCost)}`), row('LayerZero delivery', natShort(q.lzFee)),
    q.gasOn ? row(`of which gas on arrival: ${q.gasOn.text} ${q.gasOn.unit} to the recipient`, q.gasOn.cost != null ? `≈ ${natShort(q.gasOn.cost)}` : 'included', 'sub') : [], row('Bridge toll', `≈ ${natShort(q.tollExpected)}`),
    row('Total cost', `≈ ${natShort(total)}${dollars(total)}`, 'total')),
    el('div', { class: 'muted small' }, `Paid in ${SRC.native} on ${SRC.name}, on top of the amount. Your wallet asks for ≈ ${natShort(q.value)} on the last step: the LayerZero fee and a toll budget of twice the gas fee at the highest price the transaction can pay. About ${natShort(q.refund)} of it comes back in the same transaction.${dollars(total) ? ' The dollar figure uses the rate Hedera prices its own fees with; it is a guide, not a market price.' : ''}`));
}
function costEstimate(q) {
  const need = swapAmt() > 0n ? swapAmt() * SCALE : 0n;
  const pre = SRC.usdc && S.paiBal < need ? (S.allowance >= (need - S.paiBal) / SCALE ? ['deposit'] : ['approve', 'deposit']) : [];
  const gas = pre.reduce((a, k) => a + GAS_TYPICAL[k], 0n) + q.gas;
  const gasCost = gas * q.gasPrice, total = gasCost + q.lzFee + q.tollExpected;
  const tipNote = q.fees && !q.fees.legacy ? ` (base ${priceStr(SRC.key, q.fees.base)} + tip ${priceStr(SRC.key, q.fees.tip)})` : '';
  return [el('dt', {}, 'Estimated cost'), el('dd', {}, el('b', {}, `≈ ${natShort(total)}`), el('span', { class: 'muted' }, ` · ${SPEEDS[q.speed]?.label || 'Standard'}`),
    el('div', { class: 'muted small' }, `gas ≈ ${num(gas)} (${[...pre, 'raise'].join(' + ')}) × ${priceStr(SRC.key, q.gasPrice)}${tipNote} = ${natShort(gasCost)}`
      + ` · LayerZero ${natShort(q.lzFee)} (delivers it and pays the destination's gas${q.drop ? `, and prepays the return trip: ${natOf(q.drop.chain, q.drop.amount)} dropped into the ${SOURCES[q.drop.chain].name} moat` : ''})`
      + ` · Troll fee ≈ ${natShort(q.tollExpected)} (1.1618… × the gas fee of the raise as the bridge measures it, about 28,000 gas less than the whole transaction; mostly into the moat)`
      + (q.gasFrom === 'recent' ? ' · raise gas from the latest crossing on this lane (the node\'s estimate runs higher)' : '')),
    el('div', { class: 'muted small' }, `The raise sends ≈ ${natShort(q.value)}; about ${natShort(q.refund)} comes back in the same transaction.${SRC.key === 'base' ? ' Plus a tiny L1 data fee on Base.' : ''}`))];
}
function drawSwapFoot() {
  const f = $('swapfoot'); if (!f) return;
  const q = S.swapQuote, amt = swapAmt();
  const dest = SRC.dests.find((d) => String(d.eid) === ($('xdest')?.value || S.form.xdest)) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
  const b = dest && S.lanes[dest.eid]?.bridge;
  if ($('xrecv')) $('xrecv').textContent = amt > 0n ? usd(amt) : '0';
  const to = S.recv.custom ? S.recv.to : S.me;
  const total = q ? (() => { const need = amt > 0n ? amt * SCALE : 0n; const pre = SRC.usdc && S.paiBal < need ? (S.allowance >= (need - S.paiBal) / SCALE ? ['deposit'] : ['approve', 'deposit']) : []; return (pre.reduce((a, k) => a + GAS_TYPICAL[k], 0n) + q.gas) * q.gasPrice + q.lzFee + q.tollExpected; })() : null;
  f.replaceChildren(...[
    el('div', { class: 'swapline' },
      b ? el('span', { class: b.down ? 'ok' : 'bad' }, b.down ? '● Bridge open' : `✕ Bridge closed: ${why(b.reason)}`) : el('span', { class: 'muted' }, S.live ? 'Reading the bridge…' : ''),
      el('span', { class: 'muted' }, total != null ? 'Arrives in 1–5 min' : amt > 0n ? 'Pricing…' : '')),
    q && amt > 0n ? costBox(q, amt, dest) : null,
    to && amt > 0n ? el('div', { class: 'swapline small' }, el('span', { class: 'muted' }, `${dest ? dest.asset : 'PAI'} lands at`), el('span', { class: 'mono', style: 'word-break:break-all;text-align:right' }, to, S.me && to.toLowerCase() === S.me.toLowerCase() ? ' (you)' : '')) : null,
    el('details', { class: 'swapmore', ...(S.footOpen ? { open: '' } : {}), on: { toggle: (e) => { S.footOpen = e.target.open; } } }, el('summary', {}, 'Cost, limits and speed'), el('div', {}, speedPicker(), el('dl', { class: 'kv swapkv' },
    b ? [el('dt', {}, 'Bridge'), el('dd', {}, el('b', { class: b.down ? 'ok' : 'bad' }, b.down ? 'Open' : 'Closed'), b.down ? el('span', { class: 'muted' }, ` · return fares ${b.returnFaresHere > 10n ** 9n ? 'plenty' : String(b.returnFaresHere)} here, ${b.returnFaresFar === null ? 'n/a' : String(b.returnFaresFar)} there`) : ` ${b.reason}`)] : null,
    dest && S.lanes[dest.eid]?.canSend != null ? [el('dt', {}, 'Can cross now'), el('dd', {}, `${pai(S.lanes[dest.eid].canSend)} PAI (daily limit)`)] : null,
    [el('dt', {}, 'Rate'), el('dd', {}, `1 ${SRC.usdc ? 'USDC' : SRC.asset} = 1 ${dest ? dest.asset : ''} = 1 PAI = 1 USDC`)],
    q ? costEstimate(q) : null,
    [el('dt', {}, 'Time'), el('dd', {}, '1–5 minutes')])))].filter(Boolean));
  const [label, dis] = swapButton(); const btn = $('swapgo'); if (btn) { btn.textContent = label; btn.disabled = dis; }
  drawHold();
}
// the amount field takes digits and one decimal point; anything else (typed, pasted or dropped) is removed
function numbersOnly(inp) {
  let v = inp.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const i = v.indexOf('.'); if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '');
  if (v !== inp.value) { const pos = Math.max(0, (inp.selectionStart ?? v.length) - (inp.value.length - v.length)); inp.value = v; try { inp.setSelectionRange(pos, pos); } catch { /* not focusable */ } }
}
// Gas on arrival: a switch; switched on, it opens the amount. Where the route cannot deliver it, it says why.
function drawGas() {
  const box = $('gasrow'); if (!box) return;
  const dest = SRC.dests.find((d) => String(d.eid) === ($('xdest')?.value || S.form.xdest)) || SRC.dests.find((d) => S.lanes[d.eid]?.active);
  const far = dest && farOf(dest.eid), rule = far && GAS_ARRIVAL[far.key], native = far ? far.native : 'gas';
  const again = () => { clearMsg(); drawGas(); drawSwapFoot(); requote(); };
  const head = el('label', { class: 'gashead' },
    el('input', { type: 'checkbox', class: 'switch', role: 'switch', checked: S.gas.on, 'aria-controls': 'gasbody', on: { change: (e) => { S.gas.on = e.target.checked; S.gasErr = ''; again(); } } }),
    el('span', {}, el('b', {}, 'Gas on arrival'), ' ', el('button', { type: 'button', class: 'q', popovertarget: 'b-gas', 'aria-label': 'About gas on arrival' }, '?')));
  if (!S.gas.on) return box.replaceChildren(head);
  if (!rule) {
    return box.replaceChildren(head, el('div', { id: 'gasbody', class: 'gasbody muted small' },
      `Not available into ${far ? far.name : 'this chain'}. It works from Hedera to Base.`));
  }
  const keep = document.activeElement?.id === 'gasamt';
  box.replaceChildren(head, el('div', { id: 'gasbody', class: 'gasbody' },
    el('div', { class: 'seg', role: 'group', 'aria-label': 'How much gas' },
      [...rule.presets, ['custom', 'Custom', '']].map(([k, label, v]) => el('button', { class: S.gas.pick === k ? 'on' : '', 'aria-pressed': String(S.gas.pick === k), on: { click: () => { S.gas.pick = k; again(); if (k === 'custom') $('gasamt')?.focus(); } } }, label, v ? el('span', { class: 'muted' }, ` ${v}`) : null))),
    S.gas.pick === 'custom' ? el('div', { class: 'gasamt' },
      el('input', { id: 'gasamt', inputmode: 'decimal', placeholder: '0.0', autocomplete: 'off', value: S.gas.custom, 'aria-label': `Amount of ${rule.unit} to send`, on: { beforeinput: (e) => { if (e.data && e.data.length === 1 && /[^0-9.,]/.test(e.data)) e.preventDefault(); }, input: (e) => { numbersOnly(e.target); S.gas.custom = e.target.value; clearMsg(); drawSwapFoot(); requote(); } } }),
      el('span', { class: 'muted' }, `${rule.unit} on ${far.name} · up to ${rule.max}`)) : null,
    el('div', { class: 'small bad', role: 'status' }, S.gasErr || '')));
  if (keep) { const i = $('gasamt'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
function drawSwap() {
  const box = $('swap'); if (!box) return;
  const hed = SRC.key === 'hedera';
  const lanesOpen = SRC.dests.filter((d) => S.lanes[d.eid]?.active && !S.lanes[d.eid]?.frozen);
  const bal = !S.me ? '—' : !balKnown() ? (S.readErr ? 'could not be read, trying again…' : 'Reading…') : (hed ? [`${pai(S.paiBal)} `, tk('hbarPAI', false)] : [`${usd(S.usdcBal)} USDC · ${pai(S.paiBal)} `, tk('basePAI', false)]);
  box.replaceChildren(el('div', { class: 'swapcard' },
    el('div', { id: 'conn', class: 'conn', role: 'status' }),
    el('div', { class: 'pane send' },
      el('div', { class: 'lbl' }, 'You send'),
      el('div', { class: 'row' }, el('input', { id: 'xamt', class: 'amt', inputmode: 'decimal', placeholder: '0', autocomplete: 'off', 'aria-label': 'Amount to send', pattern: '[0-9]*[.]?[0-9]*', on: { beforeinput: (e) => { if (e.data && e.data.length === 1 && /[^0-9.,]/.test(e.data)) e.preventDefault(); }, input: (e) => { numbersOnly(e.target); clearMsg(); drawSwapFoot(); requote(); } } }),
        el('span', { class: 'asset' }, el('b', {}, tk(hed ? 'hbarPAI' : 'USDC')),
          el('select', { class: 'chain', 'aria-label': 'Send from', on: { change: (e) => switchSource(e.target.value) } }, Object.values(SOURCES).map((x) => el('option', { value: x.key, selected: x.key === SRC.key }, x.name))))),
      el('div', { class: 'sub' }, el('span', {}, 'Balance: ', bal), balKnown() ? el('button', { class: 'link', on: { click: () => { $('xamt').value = hed ? pai(S.paiBal) : usd(S.usdcBal + S.paiBal / SCALE); drawSwapFoot(); requote(); } } }, 'Max') : null),
      holdingsRow(), emptyRows()),
    el('button', { class: 'flip', title: 'Swap direction', 'aria-label': 'Swap direction', on: { click: flip } }, '↓'),
    el('div', { class: 'pane get' },
      el('div', { class: 'lbl' }, 'You receive'),
      el('div', { class: 'row' }, el('span', { id: 'xrecv', class: 'amt recv' }, '0'),
        el('span', { class: 'asset' }, el('b', {}, tk(hed ? 'basePAI' : 'hbarPAI')),
          lanesOpen.length ? el('select', { id: 'xdest', class: 'chain', 'aria-label': 'Receive on', on: { change: () => { checkRecv(); drawSwapFoot(); requote(); } } }, lanesOpen.map((d) => el('option', { value: String(d.eid) }, d.name)))
            : el('span', { class: 'muted' }, S.live ? 'no open lane' : 'not deployed'))),
      recvRow(lanesOpen.find((d) => String(d.eid) === S.form.xdest) || lanesOpen[0]),
      el('div', { id: 'xhold', class: 'small warn', role: 'status' })),
    el('div', { id: 'gasrow', class: 'gasrow' }),
    el('button', { id: 'swapgo', class: 'primary go', on: { click: () => (!S.me ? connectWallet() : wrongNet() ? switchWallet().then(render) : cross()) } }, '…'),
    el('div', { id: 'swapmsg', class: 'swapmsg', role: 'status', 'aria-live': 'polite' }),
    el('div', { id: 'track' }),
    el('div', { id: 'swapfoot' })));
}

// ---------------------------------------------------------------- rendering
function keepForm() { for (const k of Object.keys(S.form)) { const n = $(k); if (n) S.form[k] = n.value; } }
function restoreForm() { for (const [k, v] of Object.entries(S.form)) { const n = $(k); if (n && v) n.value = v; } }
function render() { keepForm(); draw(); drawSwap(); restoreForm(); drawZapHints(); drawConn(); drawWho(); if ($('b-wallet')?.matches(':popover-open')) drawWallet(); drawRecvNote(); drawGas(); drawMsg(); drawSwapFoot(); drawTrack(); }
function switchSource(key, walletDone = false) {
  if (!SOURCES[key] || SRC.key === key) return;
  keepForm(); SRC = SOURCES[key]; pub = pubs[key];
  Object.assign(S, { lanes: {}, paiAddr: null, hpaiToken: null, hold: null, mine: [], usdcBal: 0n, paiBal: 0n, allowance: 0n, eth: 0n });
  S.form.xdest = '';
  const u = new URL(location.href); if (key === 'hedera') u.searchParams.set('from', 'hedera'); else u.searchParams.delete('from'); history.replaceState(null, '', u);
  log(`crossing from ${SRC.name}`); render(); refresh();
  if (!walletDone && S.me && S.provider) switchWallet().then(render); // the wallet is asked to follow the page
}
function sourcePicker() {
  return el('div', { class: 'form' }, el('label', {}, 'From ', el('select', { on: { change: (e) => switchSource(e.target.value) } },
    Object.values(SOURCES).map((x) => el('option', { value: x.key, selected: x.key === SRC.key }, `${x.name} (${x.asset})`)))));
}
function draw() {
  const box = $('mine'); if (!box) return;
  const hed = SRC.key === 'hedera';
  if (!S.live) {
    box.replaceChildren(sourcePicker(), el('p', {}, `Drawbridge is not deployed on ${SRC.name} yet, so there is nothing to sign. The desk switches on by itself once code appears at `, addrLink(SRC.draw), '.'),
      el('p', { class: 'muted' }, hed ? 'What it will do from Hedera: burn the hbarPAI you cross (no approval needed: the bridge is hbarPAI\'s only minter and burner) and land the same amount of PAI on Base, redeemable 1:1 for USDC there.'
        : 'What it will do: approve exactly the USDC you cross, deposit it into the CreditWell for PAI 1:1, and raise the PAI to your account on Hedera, with the LayerZero fee quoted first. The same three calls the agent\'s signer makes.'));
    return;
  }
  if (!S.me) { box.replaceChildren(el('p', { class: 'muted' }, 'Connect a wallet to see your balances and recent crossings.')); return; }
  const lanesOpen = SRC.dests.filter((d) => S.lanes[d.eid]?.active && !S.lanes[d.eid]?.frozen);
  box.classList.remove('muted');
  box.replaceChildren(
    sourcePicker(),
    el('dl', { class: 'kv' }, el('dt', {}, 'You'), el('dd', {}, addrLink(S.me)),
      SRC.usdc ? [el('dt', {}, 'USDC'), el('dd', {}, usd(S.usdcBal))] : null,
      el('dt', {}, SRC.asset), el('dd', {}, pai(S.paiBal), hed && S.hpaiToken ? el('span', { class: 'muted' }, ' (HTS token ', link(`/token/${S.hpaiToken}`, short(S.hpaiToken)), ')') : null),
      el('dt', {}, `${SRC.native} (fees)`), el('dd', {}, formatEther(S.eth))),
    ...(SRC.well ? [el('h3', {}, 'Redeem PAI'),
      el('div', { class: 'form' }, el('label', {}, 'Amount ', el('input', { id: 'ramt', inputmode: 'decimal', placeholder: '1.00', size: 10, on: { input: (e) => { numbersOnly(e.target); zapQuote(); } } })),
        el('label', {}, 'Receive ', el('select', { id: 'ras', on: { change: () => { keepForm(); drawZapHints(); zapQuote(); } } },
          el('option', { value: 'usdc' }, 'USDC'), el('option', { value: 'eth', disabled: !S.zapLive }, S.zapLive ? 'ETH (through Uniswap)' : 'ETH (not deployed yet)'))),
        el('button', { id: 'rgo', disabled: S.busy || S.paiBal === 0n, on: { click: redeem } }, 'Redeem'), el('span', { id: 'rnote', class: 'muted' }, ' 1 PAI = 1 USDC from the CreditWell')),
      el('h3', {}, 'Pay with ETH'),
      S.zapLive ? el('div', { class: 'form' }, el('label', {}, 'ETH ', el('input', { id: 'pamt', inputmode: 'decimal', placeholder: '0.001', size: 10, on: { input: (e) => { numbersOnly(e.target); zapQuote(); } } })),
        el('button', { disabled: S.busy, on: { click: payWithEth } }, 'Get PAI'), el('span', { id: 'pnote', class: 'muted' }, ''))
        : el('p', { class: 'muted' }, 'Paying for PAI with ETH through Uniswap is built and tested, and not deployed yet. Until then, deposit USDC on the Bridge card.')] : []),
    el('h3', {}, `Send on ${SRC.name}`),
    sendAssets().length ? el('div', { class: 'form' },
      el('label', {}, 'Asset ', el('select', { id: 'sasset' }, sendAssets().map((a) => el('option', { value: a.key }, `${a.label} (${formatUnits(a.bal, a.decimals)})`)))),
      el('label', {}, 'Amount ', el('input', { id: 'samt', inputmode: 'decimal', placeholder: '1.00', size: 10 })),
      el('label', {}, 'To ', el('input', { id: 'sto', placeholder: '0x…', size: 36 })),
      el('button', { disabled: S.busy, on: { click: sendAsset } }, 'Send'),
      el('p', { class: 'muted' }, hed ? 'A plain hbarPAI transfer on Hedera: the recipient needs hbarPAI associated or a free auto-association slot.' : 'A plain token transfer on Base, one wallet prompt, checked with eth_call first. To move value to the other chain, use Cross above.'))
      : el('p', { class: 'muted' }, 'Nothing to send here yet.'),
    el('h3', {}, 'Your recent crossings'),
    S.mine.length ? el('div', { class: 'table' }, el('table', {}, el('thead', {}, el('tr', {}, ['Crossing', 'To', 'Chain', 'Amount', 'Tx', ''].map((h) => el('th', {}, h)))),
      el('tbody', {}, S.mine.map((x) => el('tr', {}, el('td', { class: 'mono', title: x.id }, el('a', { href: '#', on: { click: (e) => { e.preventDefault(); if (!$('xlookup')) return; $('xlookup').value = x.id; $('xlookup').scrollIntoView({ behavior: 'smooth', block: 'center' }); lookup(x.id, $('xlookupOut')).catch((er) => log(explain(er), 'e')); } } }, short(x.id))), el('td', { class: 'mono' }, short(x.to)),
        el('td', {}, (SRC.dests.find((d) => d.eid === x.dstEid) || {}).name || x.dstEid), el('td', {}, `${pai(BigInt(x.amt))} PAI`),
        el('td', {}, el('a', { href: `${CFG.lzscan}/tx/${x.tx}`, target: '_blank', rel: 'noopener', class: 'mono' }, short(x.tx))),
        el('td', {}, el('button', { class: 'link', on: { click: () => trackCrossing(x) } }, 'Track')))))))
      : el('p', { class: 'muted' }, `None sent from ${SRC.name} in the last ${num(15n * SRC.logChunk)} blocks, and none opened from this browser. Crossings are listed on the chain they left from. Older ones: look up by id below.`));
}
// The first read for a chain and wallet draws as soon as the balances are in; the scan for recent crossings follows.
async function refresh() {
  const first = !balKnown();
  try { await readChain(); S.readErr = ''; if (first) render(); await readMine(); }
  catch (e) { S.readErr = explain(e); log(`Could not read ${SRC.name}: ${S.readErr}. Trying again in 30 seconds.`, 'e', null, ''); }
  render();
}
// After a reload: if the newest crossing sent from this chain is still open, watch it again without being asked.
async function resume() {
  const x = !S.track && S.me && S.mine[0]; if (!x) return;
  const c = await pub.readContract({ address: SRC.draw, abi: ABI, functionName: 'crossings', args: [x.id] }).catch(() => null);
  if (c && Number(c[5]) === 1 && !S.track && !S.busy) trackCrossing(x, false);
}

$('xlookupBtn')?.addEventListener('click', () => lookup($('xlookup').value, $('xlookupOut')).catch((e) => { $('xlookupOut').textContent = explain(e); }));
document.addEventListener('aplogin', (e) => {
  const d = e.detail;
  if (!d) { if (S.via === 'login333') disconnect(); return; }
  if (S.me && S.via !== 'login333') return; // already connected directly
  S.me = getAddress(d.address); S.provider = d.provider || null; S.via = 'login333';
  readWalletChain().then(refresh).then(resume);
});
{ // a session restored before this module ran has already announced itself: read it
  const st = window.APLogin?.state?.();
  if (st?.address) { S.me = getAddress(st.address); S.provider = window.APLogin.provider?.() || st.provider || null; S.via = 'login333'; readWalletChain(); }
}
refresh().then(resume);
setInterval(() => { if (!S.busy && !$('swap')?.contains(document.activeElement)) refresh(); }, 30000); // never re-render under the cursor
