/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (c) 2026 BANKON. All rights preserved. Client-facing software that asks a wallet to sign: its derivatives stay open. */
/* agents-core.js: the agents below a mindx.eth name, agent.yourname.mindx.eth, and the slots they take (ens/contracts/src/agent_slots.sol).
 * Call data and reading only. Nothing works until profile.json names the contract: registrar.slots is empty until it is on Ethereum. */
import { parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, stringToHex, getAddress } from '../../vendor/viem-2.58.8.js?v=85a64c8e0e';
const ZERO = '0x0000000000000000000000000000000000000000';
const ABI = parseAbi(['function begin(string label) returns (address space)', 'function beginWith(string label, string agent, address owner) payable returns (address space, uint256 tokenId, address resolver)', 'function mint(string label, string agent, address owner) payable returns (uint256 tokenId, address resolver)', 'function retire(string label, string agent)', 'function extend(string label, string agent)', 'function paiMint(string label, uint256 packs, uint256 singles, address coin) payable returns (uint256 limit)',
  'function spaceOf(string label) view returns (address space, uint256 used, uint256 limit)', 'function newest(bytes32 name) view returns (address)', 'function spaces(address) view returns (bytes32 name, address opener, uint32 used, uint32 bought)', 'function priceOf(uint256 packs, uint256 singles, address coin) view returns (uint256)', 'function coins(address) view returns (bool)', 'function taken(address, bytes32) view returns (bool)',
  'error NotHolder()', 'error NoSpace()', 'error AlreadyOpen()', 'error BadLabel()', 'error BadOwner()', 'error NoSlot()', 'error NotMinted()', 'error TooMany()', 'error WrongPayment()', 'error BadCoin()', 'error StalePrice()', 'error TransferFailed()']);
export const callName = (data) => { const x = [...ABI, ...COIN].find((f) => f.type === 'function' && keccak256(stringToHex(f.name + '(' + f.inputs.map((i) => i.type).join() + ')')).slice(0, 10) === (data || '').slice(0, 10)); return x ? x.name + '(' + x.inputs.map((i) => i.name).join(', ') + ')' : ''; };
/** the contract's own words for a refusal */
export const WHY = Object.fromEntries(Object.entries({ NotHolder: 'Only the holder of the name can do this.', NoSpace: 'The name does not point at its space for agents yet.', AlreadyOpen: 'It has a space for agents already.', BadLabel: 'An agent’s name is 1 to 63 letters, digits or hyphens.', BadOwner: 'That wallet cannot hold an agent.', NoSlot: 'Every slot is taken. Buy more, or remove an agent.', NotMinted: 'There is no such agent.', TooMany: 'A name can have up to 100,000 agent slots.', WrongPayment: 'The PHIfee has just changed with the gas price. Press again.', BadCoin: 'That coin is not taken.', StalePrice: 'The price of ETH is too old just now. Pay in a dollar coin, or try later.', TransferFailed: 'The coin could not be collected.' }).map(([k, v]) => [keccak256(stringToHex(k + '()')).slice(0, 10), v]));
const EV = parseAbi(['function agent() view returns (string label, string agent, address resolver, uint256 tokenId, uint256 fee, uint64 expiry)']), T_AGENT = keccak256(stringToHex('AgentMinted(address,string,string,address,address,uint256,uint256,uint64)'));
const COIN = parseAbi(['function approve(address spender, uint256 amount) returns (bool)', 'function allowance(address owner, address spender) view returns (uint256)', 'function balanceOf(address) view returns (uint256)']), REG = parseAbi(['function findOwner(string) view returns (address)', 'function setSubregistry(uint256 anyId, address registry)']);

export const INCLUDED = 3, PACK = 1000, MOST = 100000, PACK_USD = 0.87, SINGLE_USD = 0.0011523, MINT_GAS = 600000n, SLOTS_GAS = 100000n;
export const PAID_IN = [['ETH', ZERO, 18], ['USDC', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6], ['USDT', '0xdAC17F958D2ee523a2206206994597C13D831ec7', 6], ['DAI', '0x6B175474E89094C44Da98b954EedeAC495271d0F', 18]];
/** the golden ratio's digits, one decimal place right of the first digit of the gas fee: the contract's own rule */
const WAD = 1618033988749894848n;
export const phi = (g) => { if (g <= 0n) return 0n; const p = BigInt(String(g).length - 1); return p > 19n ? WAD * 10n ** (p - 19n) : WAD * 10n ** p / 10n ** 19n; };
/** what an amount of slots costs, and whether a pack would be cheaper: { packs, singles, usd, hint } for `n` slots wanted */
export function basket(packs, singles) {
  const usd = packs * PACK_USD + singles * SINGLE_USD, over = singles * SINGLE_USD > PACK_USD; return { usd, slots: packs * PACK + singles, hint: over ? 'A pack of 1,000 costs less than ' + singles.toLocaleString('en') + ' single slots.' : '' };
}

export function agents(C, R, logs) {
  const at = C.registrar.slots, client = R.client, view = (functionName, args = []) => client.readContract({ address: at, abi: ABI, functionName, args }), tx = (functionName, args, value = 0n) => ({ to: at, data: encodeFunctionData({ abi: ABI, functionName, args }), value });
  /** the PHIfee of a call. Near a step of ten the block may ask another amount than the one sent, so it refuses and says so */
  async function fee(gas) { const g = gas * ((await client.getBlock()).baseFeePerGas || 0n), f = phi(g); if (phi(g * 8n / 10n) !== f || phi(g * 125n / 100n) !== f) throw new Error('The PHIfee follows the gas price, and it is about to step up or down. Wait a minute and press again. Nothing was sent.'); return f; }
  /** what the PHIfee of a purchase is in this block, to show */
  const feeNow = async () => phi(SLOTS_GAS * ((await client.getBlock()).baseFeePerGas || 0n));
  /** { open, space, waiting, used, limit, list, whole }: the agents of a name, newest first */
  async function read(P) {
    if (!at) return { open: false }; const l = P.name.split('.')[0], [[space, used, limit], fresh] = await Promise.all([view('spaceOf', [l]), view('newest', [keccak256(stringToHex(l))])]);
    if (space === ZERO) { const s = fresh === ZERO ? null : await view('spaces', [fresh]); return { open: true, space: '', waiting: s && s[1].toLowerCase() === P.owner.toLowerCase() ? fresh : '', used: s ? s[2] : 0, limit: INCLUDED, list: [], whole: true }; }
    const E = await logs(at, [T_AGENT, '0x' + space.slice(2).toLowerCase().padStart(64, '0')], C.registrar.slotsSince || 0), rows = new Map();
    for (const x of E.logs) { const [, agent, resolver] = decodeFunctionResult({ abi: EV, functionName: 'agent', data: x.data }); rows.set(agent, { agent, name: agent + '.' + P.name, resolver, time: x.time, tx: x.transactionHash }); }
    const list = await Promise.all([...rows.values()].map(async (r) => ({ ...r, owner: await client.readContract({ address: space, abi: REG, functionName: 'findOwner', args: [r.agent] }), taken: await view('taken', [space, keccak256(stringToHex(r.agent))]) })));
    const live = list.filter((r) => r.taken).reverse(); return { open: true, space: getAddress(space), waiting: '', used: Number(used), limit: Number(limit), list: live, whole: E.whole && live.length === Number(used) };
  }
  const label = (P) => P.name.split('.')[0], okay = (a) => { const t = (a || '').trim().toLowerCase(); if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(t)) throw new Error('A name is 1 to 63 letters, digits or hyphens, and does not start or end with a hyphen.'); return t; };
  /** the first agent makes the name's space too; the holder then points the name at it with attach() */
  const first = async (P, agent, owner) => { const f = await fee(MINT_GAS); return { ...tx('beginWith', [label(P), okay(agent), owner], f), fee: f }; };
  const mint = async (P, agent, owner) => { const f = await fee(MINT_GAS); return { ...tx('mint', [label(P), okay(agent), owner], f), fee: f }; };
  const attach = (P, space) => ({ to: P.registry, data: encodeFunctionData({ abi: REG, functionName: 'setSubregistry', args: [P.tokenId, space] }) });
  const newest = (P) => view('newest', [keccak256(stringToHex(label(P)))]);
  const retire = (P, agent) => tx('retire', [label(P), agent]), extend = (P, agent) => tx('extend', [label(P), agent]);
  const price = (packs, singles, coin) => view('priceOf', [BigInt(packs), BigInt(singles), coin]);
  /** { approve, buy, price, fee }: approve is null when it is not needed. USDT takes a new approval only from zero, so exactly the price is approved */
  async function buy(P, wallet, packs, singles, coin) {
    const [p, f] = await Promise.all([price(packs, singles, coin), fee(SLOTS_GAS)]), eth = coin === ZERO; let approve = [];
    if (!eth) { const [had, bal] = await Promise.all([client.readContract({ address: coin, abi: COIN, functionName: 'allowance', args: [wallet, at] }), client.readContract({ address: coin, abi: COIN, functionName: 'balanceOf', args: [wallet] })]); if (bal < p) throw new Error('This wallet does not hold enough of that coin.'); const ask = (n) => ({ to: coin, data: encodeFunctionData({ abi: COIN, functionName: 'approve', args: [at, n] }) }); if (had < p) approve = had ? [ask(0n), ask(p)] : [ask(p)]; }
    return { approve, price: p, fee: f, buy: tx('paiMint', [label(P), BigInt(packs), BigInt(singles), coin], eth ? p + f : f) };
  }
  return { open: !!at, at, read, first, mint, attach, newest, retire, extend, price, buy, fee, feeNow, okay };
}
