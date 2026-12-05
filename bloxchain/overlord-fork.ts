// overlord-fork.ts: every action on www/overlord/ rehearsed on an anvil fork of Base Sepolia.
// Each call is built from the same ABI the page uses (www/hitl-abi.json and the Drawbridge signatures in
// www/overlord/overlord.js), dry-run with eth_call from the right and the wrong wallet, then sent by impersonation.
// No key is used. Run by test/run/overlord-fork.sh (RPC_URL must be a local fork).
// The fork must be taken after the account whitelists DRAW (base-handoff.ts batches w1..), because a whitelist change
// needs the account owner's signature and cannot be impersonated. The two plain transactions that may still be
// missing are made here on the fork: the Drawbridge handed to the account, and one governed request by agent-8004.
import { readFileSync } from 'node:fs';
import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, encodeFunctionData, keccak256, toHex, parseUnits, hexToString, BaseError, ContractFunctionRevertedError, type Hex, type Address } from 'viem';
import { baseSepolia } from 'viem/chains';

const RPC = process.env.RPC_URL || '';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(RPC)) throw new Error('RPC_URL must be a local fork (http://127.0.0.1:<port>)');
const ACCOUNT: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2', DRAW: Address = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa';
const BANKON: Address = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169', AGENT: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0', K: Address = '0xB10cB75dF2287a56a2811F7fDB196e7860463F80';
const STRANGER: Address = '0x000000000000000000000000000000000000dEaD';
const ABI = JSON.parse(readFileSync(new URL('../www/hitl-abi.json', import.meta.url), 'utf8')).account;
const DRAW_ABI = parseAbi([
  'function owner() view returns (address)', 'function guardian() view returns (address)',
  'function lanes(uint32) view returns (bytes32 peer, uint64 activatesAt, bool active, bool frozen)',
  'function outLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)',
  'function inLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)',
  'function gate(uint32) view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares)',
  'function freezeLane(uint32 eid)', 'function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit)',
]);
const REQUEST_ABI = parseAbi(['function executeWithTimeLock(address target, uint256 value, bytes4 functionSelector, bytes params, uint256 gasLimit, bytes32 operationType) returns (uint256 txId)']);
const LOWER_LIMITS = '0x2d86127d', OG = 40428;
const OWNERSHIP_TRANSFER = keccak256(toHex('OWNERSHIP_TRANSFER')), DRAWBRIDGE_OWNER = keccak256(toHex('DRAWBRIDGE_OWNER'));
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
const test = createTestClient({ chain: baseSepolia, mode: 'anvil', transport: http(RPC) });
let pass = 0, fail = 0;
const ok = (cond: boolean, what: string) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${what}`); };
function why(e: unknown): string {
  if (e instanceof BaseError) { const r = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null; if (r?.data) return r.data.errorName === 'Error' ? String(r.data.args?.[0]) : r.data.errorName; return e.shortMessage; }
  return String(e);
}
// what the page does: simulate from the connected wallet, then send exactly that call
async function act(from: Address, address: Address, abi: any, functionName: string, args: any[] = []): Promise<{ ok: boolean; why?: string; data: Hex }> {
  const data = encodeFunctionData({ abi, functionName, args });
  try { await pub.simulateContract({ address, abi, functionName, args, account: from }); } catch (e) { return { ok: false, why: why(e), data }; }
  await test.impersonateAccount({ address: from }); await test.setBalance({ address: from, value: 10n ** 18n });
  const w = createWalletClient({ account: from, chain: baseSepolia, transport: http(RPC) });
  const hash = await w.sendTransaction({ to: address, data, gas: 3_000_000n });
  const r = await pub.waitForTransactionReceipt({ hash });
  return { ok: r.status === 'success', data };
}
const refused = async (from: Address, address: Address, abi: any, fn: string, args: any[], expect: RegExp, what: string) => {
  const r = await act(from, address, abi, fn, args); ok(!r.ok && expect.test(r.why || ''), `${what}: refused in the dry run (${r.why})`);
};
const rd = (functionName: string, args: any[] = [], account?: Address) => pub.readContract({ address: ACCOUNT, abi: ABI, functionName, args, account }) as Promise<any>;
const dr = (functionName: string, args: any[] = []) => pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName, args } as any) as Promise<any>;
const pending = async () => (await rd('getPendingTransactions', [], BANKON)) as bigint[];

console.log(`fork ${RPC} · block ${await pub.getBlockNumber()} · account owner ${await rd('owner')} · pending ${await pending()}`);
ok((await rd('owner')).toLowerCase() === AGENT.toLowerCase(), 'start: the account is owned by agent-8004');
let anon = false; try { await rd('getPendingTransactions'); } catch { anon = true; }
ok(anon, 'pending requests cannot be read anonymously; the page reads them from the recovery address');

// ── what the fork must already hold, and the two plain transactions made here if they are missing ──────────────
const listed = ((await rd('getFunctionWhitelistTargets', [LOWER_LIMITS], BANKON)) as Address[]).some((x) => same(x, DRAW));
if (!listed) { console.log(`STOP  the account does not whitelist the Drawbridge ${DRAW} yet: run base-handoff.ts batches w1.. first (bloxchain/DESIGN.md, "Base Sepolia")`); process.exit(1); }
if (!same(await dr('owner'), ACCOUNT)) {
  const h = await act(await dr('owner'), DRAW, parseAbi(['function transferOwnership(address)']), 'transferOwnership', [ACCOUNT]);
  ok(h.ok && same(await dr('owner'), ACCOUNT), 'on the fork: the Drawbridge handed to the governed account by its owner (handoff step 5)');
}
const onBridge = async () => (await Promise.all((await pending()).map((id) => rd('getTransaction', [id], BANKON)))).find((x: any) => same(x.params.target, DRAW) && x.params.executionSelector === LOWER_LIMITS);
if (!(await onBridge())) {
  const lower = encodeFunctionData({ abi: DRAW_ABI, functionName: 'lowerLimits', args: [OG, 0n, 0n] });
  const q = await act(AGENT, ACCOUNT, REQUEST_ABI, 'executeWithTimeLock', [DRAW, 0n, LOWER_LIMITS, ('0x' + lower.slice(10)) as Hex, 0n, DRAWBRIDGE_OWNER]);
  ok(q.ok, `on the fork: agent-8004 requests lowerLimits(0G, 0, 0) on the Drawbridge through the account${q.why ? ' (' + q.why + ')' : ''}`);
}
const t = await onBridge();
const first: bigint = t?.txId;
ok(first !== undefined, `a governed request on the Drawbridge is pending (txId ${first})`);
if (first === undefined) { console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }
console.log(`      request ${first}: selector ${t.params.executionSelector} on ${t.params.target}, releases ${new Date(Number(t.releaseTime) * 1000).toISOString()}`);

// ── approve / cancel a governed request ─────────────────────────────────────────────────────────
await refused(STRANGER, ACCOUNT, ABI, 'approveTimeLockExecution', [first], /NoPermission/, 'approve from a wallet with no role');
await refused(BANKON, ACCOUNT, ABI, 'approveTimeLockExecution', [first], /NoPermission/, 'approve from recovery, which is not the owner yet');
await refused(AGENT, ACCOUNT, ABI, 'approveTimeLockExecution', [first], /BeforeReleaseTime/, 'approve from the owner inside the timelock');
await refused(STRANGER, ACCOUNT, ABI, 'cancelTimeLockExecution', [first], /NoPermission/, 'cancel from a wallet with no role');
const snap = await test.snapshot();
const c = await act(AGENT, ACCOUNT, ABI, 'cancelTimeLockExecution', [first]);
ok(c.ok && !(await pending()).includes(first), `cancel from the owner: request ${first} is no longer pending`);
await test.revert({ id: snap });
ok((await pending()).includes(first), 'snapshot restored: the request is pending again');

// ── handoff step 6, then the delayed approval ───────────────────────────────────────────────────
await refused(K, ACCOUNT, ABI, 'transferOwnershipRequest', [], /NoPermission|Restricted|Recovery/i, 'step 6 from relayer K');
await refused(AGENT, ACCOUNT, ABI, 'transferOwnershipRequest', [], /NoPermission|Restricted|Recovery/i, 'step 6 from agent-8004');
const s6 = await act(BANKON, ACCOUNT, ABI, 'transferOwnershipRequest');
ok(s6.ok && s6.data === '0x538cdba8', `step 6 from bankon.eth: sent with data ${s6.data}`);
const after = await pending();
const hand = (await Promise.all(after.map((id) => rd('getTransaction', [id], BANKON)))).find((x: any) => x.params.operationType === OWNERSHIP_TRANSFER);
ok(!!hand, `the ownership request is pending (txId ${hand?.txId})`);
await refused(BANKON, ACCOUNT, ABI, 'transferOwnershipDelayedApproval', [hand.txId], /BeforeReleaseTime/, 'handover approval inside the timelock');
const snap2 = await test.snapshot();
const hc = await act(BANKON, ACCOUNT, ABI, 'transferOwnershipCancellation', [hand.txId]);
ok(hc.ok && !(await pending()).includes(hand.txId), 'handover cancelled by recovery');
await test.revert({ id: snap2 });
await test.increaseTime({ seconds: 86400 + 60 }); await test.mine({ blocks: 1 });
const ha = await act(BANKON, ACCOUNT, ABI, 'transferOwnershipDelayedApproval', [hand.txId]);
ok(ha.ok && (await rd('owner')).toLowerCase() === BANKON.toLowerCase(), 'after 24 h: handover approved, bankon.eth owns the account');

// ── the new owner approves the governed request; it executes on the bridge ──────────────────────
const before = await dr('outLimits', [OG]);
await refused(AGENT, ACCOUNT, ABI, 'approveTimeLockExecution', [first], /NoPermission/, 'approve from agent-8004, no longer the owner');
const ap = await act(BANKON, ACCOUNT, ABI, 'approveTimeLockExecution', [first]);
const lim = await dr('outLimits', [OG]);
ok(ap.ok && lim[0] === 0n && !(await pending()).includes(first), `request ${first} approved by bankon.eth and executed: 0G lane limit ${before[0]} -> ${lim[0]}`);

// ── the guardian brake on the Hedera lane ───────────────────────────────────────────────────────
const E = 40285, one = (n: string) => parseUnits(n, 18);
ok((await dr('guardian')).toLowerCase() === BANKON.toLowerCase() && (await dr('owner')).toLowerCase() === ACCOUNT.toLowerCase(), 'bridge: guardian is bankon.eth, owner is the governed account');
const l0 = await dr('outLimits', [E]);
await refused(STRANGER, DRAW, DRAW_ABI, 'lowerLimits', [E, one('1'), one('1')], /DB\/not-brake/, 'lower limits from a wallet with no role');
await refused(BANKON, DRAW, DRAW_ABI, 'lowerLimits', [E, l0[0] + 1n, one('1')], /DB\/not-lower/, 'raise a limit through the brake');
const ll = await act(BANKON, DRAW, DRAW_ABI, 'lowerLimits', [E, one('400'), one('300')]);
const [o1, i1] = [await dr('outLimits', [E]), await dr('inLimits', [E])];
ok(ll.ok && o1[0] === one('400') && i1[0] === one('300'), `limits lowered by the guardian: out ${l0[0] / 10n ** 18n} -> 400, in -> 300 PAI`);
await refused(STRANGER, DRAW, DRAW_ABI, 'freezeLane', [E], /DB\/not-brake/, 'freeze from a wallet with no role');
const fz = await act(BANKON, DRAW, DRAW_ABI, 'freezeLane', [E]);
const lane = await dr('lanes', [E]), gate = await dr('gate', [E]);
ok(fz.ok && lane[3] === true && gate[0] === false, `lane frozen by the guardian: gate ${hexToString(gate[1], { size: 32 })}`);
await refused(BANKON, DRAW, DRAW_ABI, 'freezeLane', [OG], /DB\/not-active/, 'freeze the 0G lane, which was proposed but never active');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
