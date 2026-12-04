/**
 * live-step4.ts: bloxchain/DESIGN.md step 4 on Sepolia, the guard batch. New work, 2026-12-03.
 * agent-8004 (owner) signs; relayer K submits. This script holds NO key: it builds data and checks it.
 *
 *   npx tsx live-step4.ts prepare <dir>   → <dir>/unsigned.json (meta-tx) + <dir>/typed.json (EIP-712, for `cast wallet sign --data`)
 *   npx tsx live-step4.ts submit  <dir>   → reads <dir>/sig.txt; checks the signer; eth_calls from K; writes <dir>/calldata.txt
 *   npx tsx live-step4.ts verify  <hash>  → inner outcome COMPLETED and the whitelist == [agent resolver]
 * Same calls as the fork rehearsal's step 4 (rehearse.ts:239-250), which passed 61/61.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, http, getAddress, encodeFunctionData, recoverTypedDataAddress, type Address, type Hex, type PublicClient } from 'viem';
import { sepolia } from 'viem/chains';
import {
  GuardController, MetaTransactionSigner, guardConfigBatchExecutionParams, encodeRegisterFunction, encodeAddTargetToWhitelist,
  GuardConfigActionType, GUARD_CONTROLLER_OPERATION_TYPES, GUARD_CONTROLLER_FUNCTION_SELECTORS, TxAction, TxStatus,
  metaTxDeadlineFor, buildMetaTxTypedData, readInnerOutcomes, ALL_ERROR_ABI, ABIS, decodeRevert, extractRevertData, type MetaTransaction,
} from '@bloxchain/sdk';

const ACCT: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2';
const AGENT: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0';
const K: Address = '0xB10cB75dF2287a56a2811F7fDB196e7860463F80';
const RESOLVER: Address = '0xadfF8632E1632E985C42488881caa235DB88D9eF';
const SET_TEXT = '0xc7279f88' as Hex;
const pub = createPublicClient({ chain: sepolia, transport: http(process.env.RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com') }) as PublicClient;
const gc = new GuardController(pub, undefined as any, ACCT, sepolia, K);
const big = (_: string, v: unknown) => (typeof v === 'bigint' ? { $big: v.toString() } : v);
const unbig = (_: string, v: any) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v);

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'prepare') {
  if ((await gc.owner()) !== AGENT) throw new Error('owner is not agent-8004: step 4 is not for this state');
  const params = guardConfigBatchExecutionParams(pub, ACCT, [
    { actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(pub, ACCT, 'setText(bytes,string,string)', 'AGENT_ENS_TEXT', [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]) },
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, ACCT, SET_TEXT, RESOLVER) },
  ]);
  const mtp = await gc.createMetaTxParams(ACCT, GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR as Hex,
    TxAction.SIGN_META_REQUEST_AND_APPROVE as any, await metaTxDeadlineFor(pub, 3600n), 0n, AGENT);
  const u = await gc.generateUnsignedMetaTransactionForNew(AGENT, ACCT, 0n, 0n,
    GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH as Hex, GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR as Hex, params, mtp);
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
  const data = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'guardConfigBatchRequestAndApprove', args: [signed as any] });
  try { await pub.call({ account: K, to: ACCT, data }); console.log('eth_call from K: ok'); }
  catch (e) { const d = extractRevertData(e); throw new Error(`eth_call from K reverts: ${d ? JSON.stringify(decodeRevert(d)) : (e as Error).message}`); }
  const gas = await pub.estimateGas({ account: K, to: ACCT, data });
  writeFileSync(`${arg}/calldata.txt`, data);
  console.log(`signature recovers agent-8004; estimateGas ${gas}; calldata ${data.length / 2 - 1} bytes`);
} else if (cmd === 'verify') {
  const rec = await pub.waitForTransactionReceipt({ hash: arg as Hex });
  const outs = readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
  const wl = await pub.readContract({ address: ACCT, abi: ABIS.BasicAccount as any, functionName: 'getFunctionWhitelistTargets', args: [SET_TEXT], account: AGENT }) as Address[];
  console.log(`outer ${rec.status} block ${rec.blockNumber} gasUsed ${rec.gasUsed}; inner [${outs.map((o) => `${o.txId}:${o.statusName}${o.failure ? ' ' + o.failure.errorName : ''}`).join(', ')}]`);
  console.log(`whitelist[setText 0xc7279f88] = [${wl.join(', ')}]`);
  const ok = rec.status === 'success' && outs.length > 0 && outs.every((o) => o.status === TxStatus.COMPLETED) && wl.length === 1 && getAddress(wl[0]) === RESOLVER;
  console.log(ok ? 'STEP 4 OK' : 'STEP 4 NOT OK'); process.exit(ok ? 0 : 1);
}
