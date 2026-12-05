/**
 * live-step8.ts: the handover approval for the governed account, on Sepolia (bloxchain/DESIGN.md step 8) or, with CHAIN=base,
 * on Base Sepolia (DESIGN.md "Base Sepolia" step 7). The account has the same address on both.
 * After bankon.eth (recovery) has sent transferOwnershipRequest (signed by the operator), agent-8004 (owner)
 * signs SIGN_META_APPROVE over that request and relayer K submits transferOwnershipApprovalWithMetaTx
 * (SecureOwnable.sol:146-149), exactly as the fork rehearsal (rehearse.ts:285-289). bankon.eth is owner at once.
 * This script holds NO key: it builds data and checks it.
 *
 *   npx tsx live-step8.ts prepare <dir>   → finds the held OWNERSHIP_TRANSFER request; <dir>/unsigned.json + <dir>/typed.json
 *   npx tsx live-step8.ts submit  <dir>   → reads <dir>/sig.txt; checks the signer; eth_calls from K; writes <dir>/calldata.txt
 *   npx tsx live-step8.ts verify  <hash>  → inner outcome COMPLETED; owner == recovery == bankon.eth; agent-8004 holds only AGENT_ROLE
 * CHAIN=sepolia (default) or CHAIN=base. RPC_URL may point at a local fork of that chain for a dry run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, http, getAddress, encodeFunctionData, recoverTypedDataAddress, keccak256, toHex, type Address, type Chain, type Hex, type PublicClient } from 'viem';
import { sepolia, baseSepolia } from 'viem/chains';
import {
  GuardController, MetaTransactionSigner, SECURITY_FUNCTION_SELECTORS, TxAction, TxStatus,
  metaTxDeadlineFor, buildMetaTxTypedData, readInnerOutcomes, ALL_ERROR_ABI, ABIS, decodeRevert, extractRevertData, type MetaTransaction,
} from '@bloxchain/sdk';

const ACCT: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2';
const AGENT: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0';
const BANKON: Address = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169';
const K: Address = '0xB10cB75dF2287a56a2811F7fDB196e7860463F80';
const OWNERSHIP_TRANSFER = keccak256(toHex('OWNERSHIP_TRANSFER'));
const AGENT_ROLE = keccak256(toHex('AGENT_ROLE'));
const OWN_APPROVE_META = SECURITY_FUNCTION_SELECTORS.TRANSFER_OWNERSHIP_APPROVE_META_SELECTOR as Hex;
const NETS: Record<string, { chain: Chain; rpc: string }> = { sepolia: { chain: sepolia, rpc: 'https://ethereum-sepolia-rpc.publicnode.com' }, base: { chain: baseSepolia, rpc: 'https://sepolia.base.org' } };
const NET = NETS[process.env.CHAIN ?? 'sepolia'];
if (!NET) throw new Error('CHAIN must be sepolia or base');
const chain = NET.chain;
const pub = createPublicClient({ chain, transport: http(process.env.RPC_URL ?? NET.rpc) }) as PublicClient;
if ((await pub.getChainId()) !== chain.id) throw new Error(`the RPC answers for chain ${await pub.getChainId()}, not ${chain.id} (${chain.name}): set CHAIN and RPC_URL to the same network`);
const gc = new GuardController(pub, undefined as any, ACCT, chain, K);
const big = (_: string, v: unknown) => (typeof v === 'bigint' ? { $big: v.toString() } : v);
const unbig = (_: string, v: any) => (v && typeof v === 'object' && '$big' in v ? BigInt(v.$big) : v);
const readAs = (fn: string, args: unknown[] = []) => pub.readContract({ address: ACCT, abi: ABIS.BasicAccount as any, functionName: fn, args, account: AGENT }) as Promise<any>;

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'prepare') {
  if ((await gc.owner()) !== AGENT) throw new Error('owner is not agent-8004: the handover approval is not for this state');
  if (getAddress(await gc.getRecovery()) !== BANKON) throw new Error('recovery is not bankon.eth');
  const ids = (await readAs('getPendingTransactions')) as bigint[];
  const recs = await Promise.all(ids.map((id) => readAs('getTransaction', [id])));
  const h = recs.filter((t: any) => t.params.operationType === OWNERSHIP_TRANSFER && Number(t.status) === TxStatus.PENDING);
  if (h.length !== 1) throw new Error(`expected one held handover request, found ${h.length}: bankon.eth's transferOwnershipRequest comes first`);
  const H = h[0].txId as bigint;
  if (getAddress(h[0].params.requester) !== BANKON) throw new Error(`request #${H} was not made by bankon.eth`);
  const mtp = await gc.createMetaTxParams(ACCT, OWN_APPROVE_META, TxAction.SIGN_META_APPROVE as any, await metaTxDeadlineFor(pub, 3600n), 0n, AGENT);
  const u = await gc.generateUnsignedMetaTransactionForExisting(H, mtp);
  const td = buildMetaTxTypedData(u, ACCT, chain.id);
  writeFileSync(`${arg}/unsigned.json`, JSON.stringify(u, big));
  writeFileSync(`${arg}/typed.json`, JSON.stringify(td, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  console.log(`prepared: approve handover #${H}; signer ${AGENT}, nonce ${u.params.nonce}, deadline ${new Date(Number(mtp.deadline) * 1000).toISOString()}, message hash ${u.message}`);
} else if (cmd === 'submit') {
  const u = JSON.parse(readFileSync(`${arg}/unsigned.json`, 'utf8'), unbig) as MetaTransaction;
  const sig = readFileSync(`${arg}/sig.txt`, 'utf8').trim() as Hex;
  const td = buildMetaTxTypedData(u, ACCT, chain.id) as any;
  const who = await recoverTypedDataAddress({ ...td, signature: sig });
  if (getAddress(who) !== AGENT) throw new Error(`signature recovers ${who}, not agent-8004`);
  const signed = await new MetaTransactionSigner(pub, undefined as any, ACCT, chain).createSignedMetaTransactionWithSignature(u, sig);
  const data = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'transferOwnershipApprovalWithMetaTx', args: [signed as any] });
  try { await pub.call({ account: K, to: ACCT, data }); console.log('eth_call from K: ok'); }
  catch (e) { const d = extractRevertData(e); throw new Error(`eth_call from K reverts: ${d ? JSON.stringify(decodeRevert(d)) : (e as Error).message}`); }
  const gas = await pub.estimateGas({ account: K, to: ACCT, data });
  writeFileSync(`${arg}/calldata.txt`, data);
  console.log(`signature recovers agent-8004; estimateGas ${gas}; calldata ${data.length / 2 - 1} bytes`);
} else if (cmd === 'verify') {
  const rec = await pub.waitForTransactionReceipt({ hash: arg as Hex });
  const outs = readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
  const owner = getAddress(await gc.owner()), recovery = getAddress(await gc.getRecovery());
  const roles = ((await readAs('getWalletRoles', [AGENT])) as Hex[]).map((x) => x.toLowerCase());
  console.log(`outer ${rec.status} block ${rec.blockNumber} gasUsed ${rec.gasUsed}; inner [${outs.map((o) => `${o.txId}:${o.statusName}${o.failure ? ' ' + o.failure.errorName : ''}`).join(', ')}]`);
  console.log(`owner ${owner}; recovery ${recovery}; agent-8004 roles [${roles.join(', ')}]`);
  const ok = rec.status === 'success' && outs.length > 0 && outs.every((o) => o.status === TxStatus.COMPLETED)
    && owner === BANKON && recovery === BANKON && roles.length === 1 && roles[0] === AGENT_ROLE.toLowerCase();
  console.log(`${chain.name}: ${ok ? 'STEP 8 OK' : 'STEP 8 NOT OK'}`);
  if (!ok) process.exitCode = 1;
} else {
  console.error('usage: [CHAIN=sepolia|base] npx tsx live-step8.ts prepare <dir> | submit <dir> | verify <txhash>');
  process.exitCode = 2;
}
