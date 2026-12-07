/**
 * base-handoff.ts: bloxchain/DESIGN.md "Base Sepolia", the governed account 0x2B18…cBa2 taking ownership of the Drawbridge.
 * This script holds NO key: it builds data and checks it; agent-8004 signs the EIP-712 typed data with
 * keycreator/with-password.sh ... cast wallet sign --data; relayer K submits.
 *
 *   npx tsx base-handoff.ts plan                     → the batches and their actions (no network access)
 *   npx tsx base-handoff.ts prepare <batch> <dir>    → <dir>/unsigned.json + <dir>/typed.json for one batch
 *   npx tsx base-handoff.ts submit  <batch> <dir>    → checks <dir>/sig.txt recovers agent-8004; eth_call + estimate from K; <dir>/calldata.txt
 *   npx tsx base-handoff.ts verify  <hash>           → every inner outcome COMPLETED
 *   npx tsx base-handoff.ts state                    → whitelist per function, AGENT_ROLE, Drawbridge owner/delegate, and what is left to do
 *   RPC_URL=<fork> npx tsx base-handoff.ts drill     → FORK ONLY (refuses a non-local RPC): after the batches, step 5 on the fork,
 *        then agent-8004 requests a timelocked lowerLimits through the account; approval before 24 h and approval by the agent must
 *        fail; after 24 h the owner approves and the Drawbridge's limit changes. Plain txs are impersonated.
 *
 * Batches:
 *   g1.. r1..  a new account: register the seven owner functions, whitelist DRAW for each, create AGENT_ROLE and grant the roles.
 *   w1..       an account that already has the functions and roles (they are keyed by selector, not by bridge address):
 *              whitelist DRAW for each of the seven functions. This is what a redeployed bridge needs.
 *   x1..       remove PREVIOUS_DRAW, the bridge this account owned before, from the seven whitelists.
 * `prepare` reads the account and refuses a batch that does not fit its state, because a refused inner action is recorded as
 * FAILED after the gas is spent.
 *
 * Gas: Base caps a transaction at 16,777,216 gas (EIP-7825). Sepolia's 9-action role batch used 16.67M, so the actions are
 * split into batches of at most MAX_ACTIONS; `submit` refuses an estimate above 15.5M.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, getAddress, encodeFunctionData, decodeFunctionResult, recoverTypedDataAddress, keccak256, toHex, parseAbi, type Address, type Hex, type PublicClient } from 'viem';
import { baseSepolia } from 'viem/chains';
import {
  GuardController, MetaTransactionSigner, guardConfigBatchExecutionParams, encodeRegisterFunction, encodeAddTargetToWhitelist, encodeRemoveTargetFromWhitelist,
  roleConfigBatchExecutionParams, encodeCreateRole, encodeAddWallet, encodeAddFunctionToRole,
  GuardConfigActionType, RoleConfigActionType, GUARD_CONTROLLER_OPERATION_TYPES, GUARD_CONTROLLER_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES, RUNTIME_RBAC_FUNCTION_SELECTORS, TxAction, TxStatus,
  metaTxDeadlineFor, buildMetaTxTypedData, readInnerOutcomes, txIdFromReceipt, ALL_ERROR_ABI, ABIS, decodeRevert, extractRevertData, type MetaTransaction,
} from '@bloxchain/sdk';

const ACCT: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2';
const AGENT: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0';
const K: Address = '0xB10cB75dF2287a56a2811F7fDB196e7860463F80';
const BANKON: Address = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169';
const DRAW: Address = '0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa'; // the Drawbridge on Base Sepolia (bridge/drawbridge/deployments/testnet.json)
const PREVIOUS_DRAW: Address = '0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39'; // the first deployment (deployments/testnet-v1.json), still owned by the account
const ENDPOINT: Address = '0x6EDCE65403992e310A62460808c4b910D972f10f';
const OPNAME = 'DRAWBRIDGE_OWNER', OPTYPE = keccak256(toHex(OPNAME));
const FNS: [string, Hex][] = [ // the seven owner functions (bridge/drawbridge/TECHNICAL.md §13), checked with cast sig
  ['proposeLane(uint32,bytes32)', '0x5480582f'],
  ['setLimits(uint32,uint128,uint128,uint64)', '0x00e09891'],
  ['lowerLimits(uint32,uint128,uint128)', '0x2d86127d'],
  ['setGuardian(address)', '0x8a0dac4a'],
  ['freezeLane(uint32)', '0x9668da72'],
  ['setEnforcedOptions((uint32,uint16,bytes)[])', '0xb98bd070'],
  ['transferOwnership(address)', '0xf2fde38b'],
];
const SEL = {
  execTimeLock: GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR as Hex,
  guardMeta: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR as Hex,
  guardExec: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR as Hex,
  roleMeta: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR as Hex,
  roleExec: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR as Hex,
};
const ROLE = { AGENT: keccak256(toHex('AGENT_ROLE')), OWNER: keccak256(toHex('OWNER_ROLE')), BROADCASTER: keccak256(toHex('BROADCASTER_ROLE')) };
const bit = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const RPC = process.env.RPC_URL ?? 'https://sepolia.base.org';
const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) }) as PublicClient;
const gc = new GuardController(pub, undefined as any, ACCT, baseSepolia, K);
const big = (_: string, v: unknown) => (typeof v === 'bigint' ? { $big: v.toString() } : v);
const unbig = (_: string, v: any) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v);
const MAX_ACTIONS = Number(process.env.MAX_ACTIONS ?? 5), GAS_CEILING = 15_500_000n;

// ---- the actions, then split into batches
const guardActions = () => [
  ...FNS.map(([sig]) => ({ label: `register ${sig}`, actionType: GuardConfigActionType.REGISTER_FUNCTION,
    data: encodeRegisterFunction(pub, ACCT, sig, OPNAME, [TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL, TxAction.SIGN_META_APPROVE, TxAction.EXECUTE_META_APPROVE]) })),
  ...FNS.map(([sig, sel]) => ({ label: `whitelist Drawbridge for ${sig}`, actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, ACCT, sel, DRAW) })),
];
const whitelistActions = () => FNS.map(([sig, sel]) => ({ label: `whitelist Drawbridge ${DRAW} for ${sig}`, sel, target: DRAW, want: false,
  actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, ACCT, sel, DRAW) }));
const unlistActions = () => FNS.map(([sig, sel]) => ({ label: `remove the previous bridge ${PREVIOUS_DRAW} from ${sig}`, sel, target: PREVIOUS_DRAW, want: true,
  actionType: GuardConfigActionType.REMOVE_TARGET_FROM_WHITELIST, data: encodeRemoveTargetFromWhitelist(pub, ACCT, sel, PREVIOUS_DRAW) }));
const grant = (label: string, role: Hex, functionSelector: Hex, grantedActionsBitmap: number) =>
  ({ label, actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, ACCT, role, { functionSelector, grantedActionsBitmap, handlerForSelectors: [functionSelector] }) });
const roleActions = () => [
  { label: 'create AGENT_ROLE', actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, ACCT, 'AGENT_ROLE', 1n) },
  { label: 'AGENT_ROLE += agent-8004', actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, ACCT, ROLE.AGENT, AGENT) },
  grant('AGENT may request executeWithTimeLock', ROLE.AGENT, SEL.execTimeLock, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST)),
  ...FNS.map(([sig, sel]) => grant(`AGENT may request ${sig}`, ROLE.AGENT, sel, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST))),
  ...FNS.map(([sig, sel]) => grant(`OWNER approves/cancels ${sig}`, ROLE.OWNER, sel, bit(TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL, TxAction.SIGN_META_APPROVE))),
  ...FNS.map(([sig, sel]) => grant(`K executes the owner's meta-approval of ${sig}`, ROLE.BROADCASTER, sel, bit(TxAction.EXECUTE_META_APPROVE))),
];
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
function batches() {
  const out: Record<string, { kind: 'guard' | 'role'; actions: ReturnType<typeof guardActions> }> = {};
  chunk(guardActions(), MAX_ACTIONS).forEach((a, i) => (out[`g${i + 1}`] = { kind: 'guard', actions: a }));
  chunk(roleActions(), MAX_ACTIONS).forEach((a, i) => (out[`r${i + 1}`] = { kind: 'role', actions: a as any }));
  chunk(whitelistActions(), MAX_ACTIONS).forEach((a, i) => (out[`w${i + 1}`] = { kind: 'guard', actions: a }));
  chunk(unlistActions(), MAX_ACTIONS).forEach((a, i) => (out[`x${i + 1}`] = { kind: 'guard', actions: a }));
  return out;
}
async function unsignedFor(name: string) {
  const b = batches()[name]; if (!b) throw new Error(`no batch ${name}; see plan`);
  if (b.kind === 'guard') {
    const params = guardConfigBatchExecutionParams(pub, ACCT, b.actions.map(({ actionType, data }) => ({ actionType, data })) as any);
    const mtp = await gc.createMetaTxParams(ACCT, SEL.guardMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE as any, await metaTxDeadlineFor(pub, 3600n), 0n, AGENT);
    return { b, mtp, u: await gc.generateUnsignedMetaTransactionForNew(AGENT, ACCT, 0n, 0n, GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH as Hex, SEL.guardExec, params, mtp) };
  }
  const params = roleConfigBatchExecutionParams(pub, ACCT, b.actions.map(({ actionType, data }) => ({ actionType, data })) as any);
  const mtp = await gc.createMetaTxParams(ACCT, SEL.roleMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE as any, await metaTxDeadlineFor(pub, 3600n), 0n, AGENT);
  return { b, mtp, u: await gc.generateUnsignedMetaTransactionForNew(AGENT, ACCT, 0n, 0n, RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH as Hex, SEL.roleExec, params, mtp) };
}
const DRAW_ABI = parseAbi(['function owner() view returns (address)', 'function outLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)',
  'function lowerLimits(uint32,uint128,uint128)', 'function transferOwnership(address)', 'function inLimits(uint32) view returns (uint128 limit, uint64 window, uint128 used, uint64 at)']);
const EP_ABI = parseAbi(['function delegates(address) view returns (address)']);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
// the whitelist of each owner function, in FNS order; a function that is not registered reads as an empty list
const whitelists = () => Promise.all(FNS.map(([, s]) => gc.getFunctionWhitelistTargets(s).catch(() => [] as Address[])));
// A batch fits the account when none of its actions would be refused: a function is registered once, a target is
// added once, and only a listed target can be removed.
async function assertFits(name: string) {
  const wl = await whitelists(), listed = (sel: Hex, t: Address) => wl[FNS.findIndex(([, s]) => s === sel)].some((x) => same(x, t));
  if (/^[gr]\d+$/.test(name)) {
    if (wl.some((l) => l.length > 0)) throw new Error(`${name} is for a new account, and this account already has the owner functions registered: use the w batches to whitelist ${DRAW}`);
    return;
  }
  for (const x of (batches()[name]?.actions ?? []) as ReturnType<typeof whitelistActions>) {
    if (listed(x.sel, x.target) !== x.want) throw new Error(`${name}: "${x.label}" would be refused, ${x.target} is ${x.want ? 'not on' : 'already on'} that whitelist`);
  }
}

const [cmd, a1, a2] = process.argv.slice(2);
if (cmd === 'plan') {
  for (const [n, b] of Object.entries(batches())) { console.log(`${n} (${b.kind}, ${b.actions.length} actions)`); for (const x of b.actions) console.log(`   ${x.label}`); }
} else if (cmd === 'prepare') {
  if ((await gc.owner()) !== AGENT) throw new Error('account owner is not agent-8004: these batches are not for this state');
  await assertFits(a1);
  const { b, mtp, u } = await unsignedFor(a1);
  writeFileSync(`${a2}/unsigned.json`, JSON.stringify({ batch: a1, kind: b.kind, u }, big));
  writeFileSync(`${a2}/typed.json`, JSON.stringify(buildMetaTxTypedData(u, ACCT, baseSepolia.id), (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  console.log(`prepared ${a1} (${b.kind}, ${b.actions.length} actions): signer ${AGENT}, nonce ${u.params.nonce}, deadline ${new Date(Number(mtp.deadline) * 1000).toISOString()}, message ${u.message}`);
} else if (cmd === 'submit') {
  const { kind, u } = JSON.parse(readFileSync(`${a2}/unsigned.json`, 'utf8'), unbig) as { kind: string; u: MetaTransaction };
  const sig = readFileSync(`${a2}/sig.txt`, 'utf8').trim() as Hex;
  const who = await recoverTypedDataAddress({ ...(buildMetaTxTypedData(u, ACCT, baseSepolia.id) as any), signature: sig });
  if (getAddress(who) !== AGENT) throw new Error(`signature recovers ${who}, not agent-8004`);
  const signed = await new MetaTransactionSigner(pub, undefined as any, ACCT, baseSepolia).createSignedMetaTransactionWithSignature(u, sig);
  const data = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: kind === 'guard' ? 'guardConfigBatchRequestAndApprove' : 'roleConfigBatchRequestAndApprove', args: [signed as any] });
  try { await pub.call({ account: K, to: ACCT, data }); } catch (e) { const d = extractRevertData(e); throw new Error(`eth_call from K reverts: ${d ? JSON.stringify(decodeRevert(d)) : (e as Error).message}`); }
  const gas = await pub.estimateGas({ account: K, to: ACCT, data });
  if (gas > GAS_CEILING) throw new Error(`estimate ${gas} is above ${GAS_CEILING}: split the batch (MAX_ACTIONS)`);
  writeFileSync(`${a2}/calldata.txt`, data);
  console.log(`${a1}: signature recovers agent-8004; eth_call from K ok; estimateGas ${gas}; calldata ${data.length / 2 - 1} bytes`);
} else if (cmd === 'verify') {
  const rec = await pub.waitForTransactionReceipt({ hash: a1 as Hex });
  const outs = readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
  console.log(`outer ${rec.status} block ${rec.blockNumber} gasUsed ${rec.gasUsed}; inner [${outs.map((o) => `${o.txId}:${o.statusName}${o.failure ? ' ' + o.failure.errorName : ''}`).join(', ')}]`);
  const ok = rec.status === 'success' && outs.length > 0 && outs.every((o) => o.status === TxStatus.COMPLETED);
  console.log(ok ? 'OK' : 'NOT OK'); process.exit(ok ? 0 : 1);
} else if (cmd === 'state') {
  const wl = await whitelists();
  const agentRole = await pub.readContract({ address: ACCT, abi: ABIS.BasicAccount as any, functionName: 'hasRole', args: [ROLE.AGENT, AGENT], account: AGENT }).catch(() => false);
  console.log(`account owner ${await gc.owner()}; recovery ${await gc.getRecovery()}; AGENT_ROLE(agent-8004) ${agentRole}`);
  FNS.forEach(([sig], i) => console.log(`  whitelist ${sig.padEnd(44)} [${wl[i].join(', ')}]`));
  const acctOwner = await gc.owner(), drawOwner = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'owner' });
  console.log(`Drawbridge ${DRAW} owner ${drawOwner}; endpoint delegate ${await pub.readContract({ address: ENDPOINT, abi: EP_ABI, functionName: 'delegates', args: [DRAW] })}`);
  const missing = FNS.filter((_, i) => !wl[i].some((x) => same(x, DRAW))).length, stale = FNS.filter((_, i) => wl[i].some((x) => same(x, PREVIOUS_DRAW))).length;
  const todo: string[] = [];
  if (wl.every((l) => l.length === 0)) todo.push('batches g1.. and r1..: register the owner functions and grant the roles');
  else if (missing) todo.push(`batches w1..: whitelist the Drawbridge for ${missing} of ${FNS.length} functions${same(acctOwner, AGENT) ? '' : ' (the account owner signs them, and that is no longer agent-8004)'}`);
  if (!same(drawOwner, ACCT)) todo.push(`Drawbridge.transferOwnership(${ACCT}) by ${drawOwner}${missing ? ', after the whitelist' : ''}`);
  if (stale) todo.push(`optional, batches x1..: remove the previous bridge ${PREVIOUS_DRAW} from ${stale} whitelists`);
  if (!same(acctOwner, BANKON)) todo.push('bankon.eth transferOwnershipRequest() on the account, then the approval (steps 6 and 7)');
  console.log(todo.length ? `left to do:\n${todo.map((t, i) => `  ${i + 1}. ${t}`).join('\n')}` : 'nothing left: the account owns the Drawbridge and bankon.eth owns the account');
} else if (cmd === 'drill') {
  if (!/^http:\/\/127\.0\.0\.1:\d+/.test(RPC)) throw new Error('drill is fork-only: RPC_URL must be http://127.0.0.1:<port>');
  const rpc = (m: string, p: unknown[]) => pub.request({ method: m as any, params: p as any });
  const send = async (from: Address, to: Address, data: Hex) => { await rpc('anvil_impersonateAccount', [from]); const w = createWalletClient({ chain: baseSepolia, transport: http(RPC) }); const h = await w.sendTransaction({ account: from, to, data, gas: 3_000_000n, chain: baseSepolia } as any); return pub.waitForTransactionReceipt({ hash: h }); };
  const inner = (rec: any) => readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
  let pass = 0, fail = 0; const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); ok ? pass++ : fail++; };
  const wl = await whitelists();
  check('the account whitelists the Drawbridge for all seven owner functions', wl.every((l) => l.some((x) => same(x, DRAW))), wl.map((l) => l.length).join(','));
  // step 5 on the fork: agent-8004 transfers the Drawbridge to the account
  let rec: Awaited<ReturnType<typeof send>>;
  if (same(await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'owner' }), ACCT)) console.log('      step 5 is already done on this chain: the account owns the Drawbridge');
  else {
    rec = await send(AGENT, DRAW, encodeFunctionData({ abi: DRAW_ABI, functionName: 'transferOwnership', args: [ACCT] }));
    check('step 5: Drawbridge.transferOwnership(account) by agent-8004', rec.status === 'success');
  }
  check('owner() = the account', getAddress(await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'owner' })) === ACCT);
  check('EndpointV2.delegates(bridge) = the account', getAddress(await pub.readContract({ address: ENDPOINT, abi: EP_ABI, functionName: 'delegates', args: [DRAW] })) === ACCT);
  // agent-8004 can no longer call the bridge directly
  const lowerData = encodeFunctionData({ abi: DRAW_ABI, functionName: 'lowerLimits', args: [40428, 0n, 0n] }); // the unused 0G lane, to zero (a tightening)
  const OG = 40428;
  const before = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'outLimits', args: [OG] });
  // a timelocked request through the account
  const params = ('0x' + lowerData.slice(10)) as Hex;
  const req = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'executeWithTimeLock', args: [DRAW, 0n, '0x2d86127d', params, 0n, OPTYPE] });
  try { await pub.call({ account: AGENT, to: ACCT, data: req }); } catch (e) { const d = extractRevertData(e); console.log('request eth_call reverts:', d ? JSON.stringify(decodeRevert(d), (_, v) => (typeof v === 'bigint' ? v.toString() : v)) : (e as Error).message.slice(0, 300)); }
  rec = await send(AGENT, ACCT, req);
  // readInnerOutcomes reports terminal statuses only; a time-locked request is read back from the ledger (as rehearse.ts does)
  const id = txIdFromReceipt(rec, { address: ACCT }) as bigint;
  const t: any = id !== undefined ? await gc.getTransaction(id) : undefined;
  check('agent-8004 requests lowerLimits(0G, 0, 0) through the account → PENDING', rec.status === 'success' && !!t && Number(t.status) === TxStatus.PENDING, `txId ${id} status ${t ? Number(t.status) : '?'} releaseTime ${t?.releaseTime ?? '?'} gas ${rec.gasUsed}`);
  const approve = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'approveTimeLockExecution', args: [id] });
  const tryCall = async (from: Address) => { try { await pub.call({ account: from, to: ACCT, data: approve }); return 'ok'; } catch (e) { const d = extractRevertData(e); return d ? (decodeRevert(d) as any)?.errorName ?? 'revert' : 'revert'; } };
  const early = await tryCall(AGENT);
  check('approve before 24 h is refused, even for the owner', early !== 'ok', early);
  check('approve by K (not owner) is refused', (await tryCall(K)) !== 'ok', await tryCall(K));
  await rpc('evm_increaseTime', [86401]); await rpc('evm_mine', []);
  check('approve by K after 24 h is still refused', (await tryCall(K)) !== 'ok');
  rec = await send(AGENT, ACCT, approve); // before the handover the account's owner is agent-8004
  const o2 = inner(rec);
  check('after 24 h the account owner approves → COMPLETED', rec.status === 'success' && o2.some((x) => x.status === TxStatus.COMPLETED), o2.map((x) => `${x.txId}:${x.statusName}${x.failure ? ' ' + x.failure.errorName : ''}`).join(','));
  const after = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'outLimits', args: [OG] });
  check(`the Drawbridge applied it: 0G out limit ${before[0]} → ${after[0]}`, after[0] === 0n);
  // steps 6 and 7 on the fork: bankon.eth requests the account; after 24 h agent-8004 approves (plain delayed approval here;
  // the live step 7 is agent-8004's meta-approval submitted by K, as on Sepolia)
  const ownReq = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'transferOwnershipRequest', args: [] });
  // if bankon.eth has already sent step 6 on the live chain, the fork carries that request and a second one is refused: use it
  const readHeld = (fn: string, args: unknown[] = []) => pub.readContract({ address: ACCT, abi: ABIS.BasicAccount as any, functionName: fn, args, account: AGENT }) as Promise<any>;
  const held = (await Promise.all(((await readHeld('getPendingTransactions')) as bigint[]).map((id) => readHeld('getTransaction', [id]))))
    .find((t: any) => t.params.operationType === keccak256(toHex('OWNERSHIP_TRANSFER')) && Number(t.status) === TxStatus.PENDING);
  let H: bigint;
  if (held) {
    H = held.txId as bigint;
    check('step 6: already on chain, sent by bankon.eth → PENDING', getAddress(held.params.requester) === BANKON, `txId ${H}`);
  } else {
    rec = await send(BANKON, ACCT, ownReq);
    H = txIdFromReceipt(rec, { address: ACCT }) as bigint;
    check('step 6: bankon.eth transferOwnershipRequest → PENDING', rec.status === 'success' && Number(((await gc.getTransaction(H)) as any).status) === TxStatus.PENDING, `txId ${H}`);
  }
  await rpc('evm_increaseTime', [86401]); await rpc('evm_mine', []);
  rec = await send(AGENT, ACCT, encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'transferOwnershipDelayedApproval', args: [H] }));
  check('step 7: agent-8004 approves → the account is owned by bankon.eth', rec.status === 'success' && getAddress(await gc.owner()) === BANKON, `owner ${await gc.owner()}`);
  // the end state: agent-8004 requests, only bankon.eth approves
  const HED = 40285;
  const lim0 = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'outLimits', args: [HED] });
  const inl0 = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'inLimits', args: [HED] });
  const lower2 = encodeFunctionData({ abi: DRAW_ABI, functionName: 'lowerLimits', args: [HED, 900n * 10n ** 18n, inl0[0]] });
  rec = await send(AGENT, ACCT, encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'executeWithTimeLock', args: [DRAW, 0n, '0x2d86127d', ('0x' + lower2.slice(10)) as Hex, 0n, OPTYPE] }));
  const id2 = txIdFromReceipt(rec, { address: ACCT }) as bigint;
  check('after the handover agent-8004 can still request (lowerLimits Hedera lane to 900 PAI) → PENDING', rec.status === 'success' && Number(((await gc.getTransaction(id2)) as any).status) === TxStatus.PENDING, `txId ${id2}`);
  await rpc('evm_increaseTime', [86401]); await rpc('evm_mine', []);
  const appr2 = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'approveTimeLockExecution', args: [id2] });
  const asAgent = await (async () => { try { await pub.call({ account: AGENT, to: ACCT, data: appr2 }); return 'ok'; } catch (e) { const d = extractRevertData(e); return d ? (decodeRevert(d) as any)?.errorName ?? 'revert' : 'revert'; } })();
  check('agent-8004 can no longer approve its own request', asAgent !== 'ok', asAgent);
  rec = await send(BANKON, ACCT, appr2);
  const o3 = inner(rec);
  check('bankon.eth approves after 24 h → COMPLETED', rec.status === 'success' && o3.some((x) => x.status === TxStatus.COMPLETED), o3.map((x) => `${x.txId}:${x.statusName}${x.failure ? ' ' + x.failure.errorName : ''}`).join(','));
  const lim1 = await pub.readContract({ address: DRAW, abi: DRAW_ABI, functionName: 'outLimits', args: [HED] });
  check(`the Drawbridge applied it: Hedera out limit ${lim0[0]} → ${lim1[0]}`, lim1[0] === 900n * 10n ** 18n);
  console.log(`drill: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
} else {
  console.error('usage: npx tsx base-handoff.ts plan | prepare <batch> <dir> | submit <batch> <dir> | verify <txhash> | state | drill');
  process.exitCode = 2;
}
