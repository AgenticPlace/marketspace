/**
 * live-step5.ts: bloxchain/DESIGN.md step 5 on Sepolia, the role batch. New work, 2026-12-03.
 * AGENT_ROLE is created and given to agent-8004; seven function grants, exactly as the fork rehearsal (rehearse.ts:252-270).
 * agent-8004 (owner) signs; relayer K submits. This script holds NO key: it builds data and checks it.
 *
 *   npx tsx live-step5.ts prepare <dir>   → <dir>/unsigned.json (meta-tx) + <dir>/typed.json (EIP-712, for `cast wallet sign --data`)
 *   npx tsx live-step5.ts submit  <dir>   → reads <dir>/sig.txt; checks the signer; eth_calls from K; writes <dir>/calldata.txt
 *   npx tsx live-step5.ts verify  <hash>  → inner outcome COMPLETED and agent-8004 holds AGENT_ROLE
 * The fork rehearsal (61/61) ran the same batch.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, http, getAddress, encodeFunctionData, recoverTypedDataAddress, keccak256, toHex, type Address, type Hex, type PublicClient } from 'viem';
import { sepolia } from 'viem/chains';
import {
  GuardController, MetaTransactionSigner, roleConfigBatchExecutionParams, encodeCreateRole, encodeAddWallet, encodeAddFunctionToRole,
  RoleConfigActionType, RUNTIME_RBAC_OPERATION_TYPES, RUNTIME_RBAC_FUNCTION_SELECTORS, GUARD_CONTROLLER_FUNCTION_SELECTORS, TxAction, TxStatus,
  metaTxDeadlineFor, buildMetaTxTypedData, readInnerOutcomes, ALL_ERROR_ABI, ABIS, decodeRevert, extractRevertData, type MetaTransaction,
} from '@bloxchain/sdk';

const ACCT: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2';
const AGENT: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0';
const K: Address = '0xB10cB75dF2287a56a2811F7fDB196e7860463F80';
const RESOLVER: Address = '0xadfF8632E1632E985C42488881caa235DB88D9eF';
const SET_TEXT = '0xc7279f88' as Hex;
const SEL = {
  native: GUARD_CONTROLLER_FUNCTION_SELECTORS.NATIVE_TRANSFER_SELECTOR as Hex, // 0xd8cb519d
  reqAndApprove: GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR as Hex, // 0xde0df793
  execTimeLock: GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR as Hex, // 0xe85b3c5e
  roleBatchMeta: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR as Hex, // 0xdfcd4035
  roleBatchExec: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR as Hex, // 0xb8fa7b40
};
const ROLE = { AGENT: keccak256(toHex('AGENT_ROLE')), OWNER: keccak256(toHex('OWNER_ROLE')), BROADCASTER: keccak256(toHex('BROADCASTER_ROLE')) };
const bit = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const pub = createPublicClient({ chain: sepolia, transport: http(process.env.RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com') }) as PublicClient;
const gc = new GuardController(pub, undefined as any, ACCT, sepolia, K);
const big = (_: string, v: unknown) => (typeof v === 'bigint' ? { $big: v.toString() } : v);
const unbig = (_: string, v: any) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v);

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'prepare') {
  if ((await gc.owner()) !== AGENT) throw new Error('owner is not agent-8004: step 5 is not for this state');
  if ((await gc.getFunctionWhitelistTargets(SET_TEXT)).length !== 1) throw new Error('step 4 (guard batch) is not in place');
  const fn = (role: Hex, functionSelector: Hex, grantedActionsBitmap: number) =>
    ({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, ACCT, role, { functionSelector, grantedActionsBitmap, handlerForSelectors: [functionSelector] }) });
  const params = roleConfigBatchExecutionParams(pub, ACCT, [
    { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, ACCT, 'AGENT_ROLE', 1n) },
    { actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, ACCT, ROLE.AGENT, AGENT) },
    fn(ROLE.AGENT, SEL.reqAndApprove, bit(TxAction.SIGN_META_REQUEST_AND_APPROVE)), // 8
    fn(ROLE.AGENT, SET_TEXT, bit(TxAction.SIGN_META_REQUEST_AND_APPROVE)), // 8
    fn(ROLE.AGENT, SEL.execTimeLock, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST)), // 1
    fn(ROLE.AGENT, SEL.native, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST)), // 1
    fn(ROLE.BROADCASTER, SET_TEXT, bit(TxAction.EXECUTE_META_REQUEST_AND_APPROVE)), // 64
    fn(ROLE.BROADCASTER, SEL.native, bit(TxAction.EXECUTE_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_APPROVE)), // 192
    fn(ROLE.OWNER, SEL.native, bit(TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL, TxAction.SIGN_META_APPROVE)), // 22
  ]);
  const mtp = await gc.createMetaTxParams(ACCT, SEL.roleBatchMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE as any, await metaTxDeadlineFor(pub, 3600n), 0n, AGENT);
  const u = await gc.generateUnsignedMetaTransactionForNew(AGENT, ACCT, 0n, 0n,
    RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH as Hex, SEL.roleBatchExec, params, mtp);
  const td = buildMetaTxTypedData(u, ACCT, sepolia.id);
  writeFileSync(`${arg}/unsigned.json`, JSON.stringify(u, big));
  writeFileSync(`${arg}/typed.json`, JSON.stringify(td, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  console.log(`prepared: signer ${AGENT}, nonce ${mtp.nonce}, deadline ${new Date(Number(mtp.deadline) * 1000).toISOString()}, message hash ${u.message}`);
} else if (cmd === 'submit') {
  const u = JSON.parse(readFileSync(`${arg}/unsigned.json`, 'utf8'), unbig) as MetaTransaction;
  const sig = readFileSync(`${arg}/sig.txt`, 'utf8').trim() as Hex;
  const td = buildMetaTxTypedData(u, ACCT, sepolia.id) as any;
  const who = await recoverTypedDataAddress({ ...td, signature: sig });
  if (getAddress(who) !== AGENT) throw new Error(`signature recovers ${who}, not agent-8004`);
  const signed = await new MetaTransactionSigner(pub, undefined as any, ACCT, sepolia).createSignedMetaTransactionWithSignature(u, sig);
  const data = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'roleConfigBatchRequestAndApprove', args: [signed as any] });
  try { await pub.call({ account: K, to: ACCT, data }); console.log('eth_call from K: ok'); }
  catch (e) { const d = extractRevertData(e); throw new Error(`eth_call from K reverts: ${d ? JSON.stringify(decodeRevert(d)) : (e as Error).message}`); }
  const gas = await pub.estimateGas({ account: K, to: ACCT, data });
  writeFileSync(`${arg}/calldata.txt`, data);
  console.log(`signature recovers agent-8004; estimateGas ${gas}; calldata ${data.length / 2 - 1} bytes`);
} else if (cmd === 'verify') {
  const rec = await pub.waitForTransactionReceipt({ hash: arg as Hex });
  const outs = readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
  const has = await pub.readContract({ address: ACCT, abi: ABIS.BasicAccount as any, functionName: 'hasRole', args: [ROLE.AGENT, AGENT], account: AGENT }) as boolean;
  console.log(`outer ${rec.status} block ${rec.blockNumber} gasUsed ${rec.gasUsed}; inner [${outs.map((o) => `${o.txId}:${o.statusName}${o.failure ? ' ' + o.failure.errorName : ''}`).join(', ')}]`);
  console.log(`hasRole(AGENT_ROLE, agent-8004) = ${has}`);
  const ok = rec.status === 'success' && outs.length > 0 && outs.every((o) => o.status === TxStatus.COMPLETED) && has;
  console.log(ok ? 'STEP 5 OK' : 'STEP 5 NOT OK'); process.exit(ok ? 0 : 1);
}
