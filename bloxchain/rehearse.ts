/**
 * Fork rehearsal of bloxchain/DESIGN.md (agent-8004's governed account on Bloxchain, Sepolia).
 *
 * LOCAL ANVIL FORK ONLY. Refuses any RPC that is not http://127.0.0.1:<port>.
 * EIP-712 signers are anvil's well-known TEST keys (stand-ins for agent-8004 and relayer K).
 * Plain transactions from the REAL agent-8004 and bankon.eth addresses are impersonated on the fork.
 * No real key is read or used.
 *
 * Run: RPC_URL=http://127.0.0.1:8553 npx tsx rehearse.ts   (see test/run/bloxchain-fork.sh)
 */
import { readFileSync } from 'node:fs';
import {
  createPublicClient, createWalletClient, http, encodeAbiParameters, parseAbiParameters, encodeFunctionData,
  decodeFunctionResult, decodeEventLog, keccak256, toHex, parseAbi, parseEther, namehash, getAddress,
  type Address, type Hex, type PublicClient, type TransactionReceipt,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import {
  BasicFactory, GuardController, RuntimeRBAC, SecureOwnable, MetaTransactionSigner,
  resolveOfficialNetwork, assertNetworkIsOfficial, getOfficialBasicMint, basicFactorySendGasLimit,
  assertOwnedAccount, guardConfigBatchExecutionParams, encodeRegisterFunction, encodeAddTargetToWhitelist,
  roleConfigBatchExecutionParams, encodeCreateRole, encodeAddWallet, encodeAddFunctionToRole,
  GuardConfigActionType, RoleConfigActionType, GUARD_CONTROLLER_OPERATION_TYPES, GUARD_CONTROLLER_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES, RUNTIME_RBAC_FUNCTION_SELECTORS, SECURITY_FUNCTION_SELECTORS, TxAction, TxStatus,
  readInnerOutcomes, txIdFromReceipt, waitForTransactionAndAssertInner, metaTxDeadlineFor, decodeRevert,
  extractRevertData, ALL_ERROR_ABI, ABIS, type MetaTransaction,
} from '@bloxchain/sdk';

// ---------------------------------------------------------------- hard local-only check
const RPC = process.env.RPC_URL ?? 'http://127.0.0.1:8553';
if (!/^http:\/\/127\.0\.0\.1:\d{2,5}\/?$/.test(RPC)) {
  console.error(`REFUSING: RPC_URL must be http://127.0.0.1:<port> (got ${RPC})`);
  process.exit(2);
}

// ---------------------------------------------------------------- actors and constants (DESIGN.md)
const AGENT_REAL: Address = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0'; // agent-8004 (impersonated plain txs only)
const BANKON: Address = '0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169'; // bankon.eth (impersonated plain txs only)
const RESOLVER: Address = '0xadfF8632E1632E985C42488881caa235DB88D9eF'; // agent-8004's PermissionedResolver
const PARENT_RESOLVER: Address = '0xd8b71bf47E5CFf148b6aD20bCA45838046b6bE31'; // not whitelisted (demo 2)
const NAME = 'agent-8004.agenticplace.eth';
const KEY = 'agent-status';
const PREDICTED_REAL: Address = '0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2'; // predictClone(agent-8004, agent-8004, 0, 0)

// anvil's PUBLIC well-known test keys (mnemonic "test test ... junk"), indices 7 and 8. Stand-ins only.
const STANDIN_AGENT = privateKeyToAccount('0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356'); // anvil #7
const RELAYER_K = privateKeyToAccount('0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97'); // anvil #8

const SEL = {
  setText: '0xc7279f88' as Hex,
  native: GUARD_CONTROLLER_FUNCTION_SELECTORS.NATIVE_TRANSFER_SELECTOR as Hex, // 0xd8cb519d
  reqAndApprove: GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR as Hex, // 0xde0df793
  execTimeLock: GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR as Hex, // 0xe85b3c5e
  guardBatchMeta: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR as Hex, // 0xc696bdee
  guardBatchExec: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR as Hex, // 0x0be9292f
  roleBatchMeta: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR as Hex, // 0xdfcd4035
  roleBatchExec: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR as Hex, // 0xb8fa7b40
  ownApproveMeta: SECURITY_FUNCTION_SELECTORS.TRANSFER_OWNERSHIP_APPROVE_META_SELECTOR as Hex,
};
const ROLE = {
  AGENT: keccak256(toHex('AGENT_ROLE')),
  OWNER: keccak256(toHex('OWNER_ROLE')),
  BROADCASTER: keccak256(toHex('BROADCASTER_ROLE')),
};
const OPTYPE_AGENT_ENS_TEXT = keccak256(toHex('AGENT_ENS_TEXT'));
const OPTYPE_NATIVE = GUARD_CONTROLLER_OPERATION_TYPES.NATIVE_TRANSFER as Hex;
const bit = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);

const ERR = {
  TargetNotWhitelisted: '0x1fe7e0ac', SignerNotAuthorized: '0x3b94fe24',
  BeforeReleaseTime: '0xee142cd7', NoPermission: '0xf37a3442',
};

// ---------------------------------------------------------------- clients
const transport = http(RPC);
const pub = createPublicClient({ chain: sepolia, transport }) as PublicClient;
const wAgent = createWalletClient({ account: STANDIN_AGENT, chain: sepolia, transport });
const wK = createWalletClient({ account: RELAYER_K, chain: sepolia, transport });
const wAgentReal = createWalletClient({ account: AGENT_REAL, chain: sepolia, transport }); // impersonated
const wBankon = createWalletClient({ account: BANKON, chain: sepolia, transport }); // impersonated

// ---------------------------------------------------------------- reporting
let passed = 0, failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  return ok;
}
const info = (s: string) => console.log(`     ${s}`);
const rpc = (method: string, params: unknown[] = []) => pub.request({ method: method as any, params: params as any });

// ---------------------------------------------------------------- helpers
const resolverAbi = parseAbi([
  'function grantSetterRoles(bytes setter, address account) returns (bool)',
  'function setText(bytes name, string key, string value)',
  'function resolve(bytes name, bytes data) view returns (bytes)',
  'function text(bytes32 node, string key) view returns (string)',
  'event TextUpdated(uint256 indexed recordId, string indexed keyHash, string key, string value)',
]);
/** DNS wire format, same as ens/scripts/agentens.sh dns_encode (plain lowercase ASCII labels). */
function dnsEncode(name: string): Hex {
  let out = '';
  for (const l of name.split('.')) {
    if (!/^[a-z0-9-]+$/.test(l) || l.length > 63) throw new Error(`bad label ${l}`);
    out += l.length.toString(16).padStart(2, '0') + Buffer.from(l, 'ascii').toString('hex');
  }
  return `0x${out}00`;
}
const DNS = dnsEncode(NAME);
const NODE = namehash(NAME);

async function readText(): Promise<string> {
  const data = encodeFunctionData({ abi: resolverAbi, functionName: 'text', args: [NODE, KEY] });
  const raw = await pub.readContract({ address: RESOLVER, abi: resolverAbi, functionName: 'resolve', args: [DNS, data] });
  return decodeFunctionResult({ abi: resolverAbi, functionName: 'text', data: raw });
}

async function sendPlain(w: typeof wAgentReal, to: Address, value: bigint, data?: Hex, gas?: bigint) {
  const hash = await w.sendTransaction({ to, value, data, gas, chain: sepolia, account: w.account! });
  return pub.waitForTransactionReceipt({ hash });
}

/** Revert data of a mined failed tx: debug_traceTransaction (callTracer), else re-simulate at the parent block. */
async function minedRevertData(r: TransactionReceipt, from: Address, to: Address, data: Hex): Promise<{ data?: Hex; via: string }> {
  try {
    const t: any = await rpc('debug_traceTransaction', [r.transactionHash, { tracer: 'callTracer' }]);
    if (t?.output && t.output !== '0x') return { data: t.output as Hex, via: 'debug_traceTransaction' };
  } catch (e) { info(`debug_traceTransaction unavailable: ${(e as Error).message.split('\n')[0]}`); }
  try {
    await pub.call({ account: from, to, data, blockNumber: r.blockNumber - 1n });
    return { via: 'parent-block re-sim (no revert!)' };
  } catch (e) { return { data: extractRevertData(e), via: 'parent-block re-sim' }; }
}

/** eth_call first, then send with simulationMode 'skip' + explicit gas, expect status 0 with the same decoded error. */
async function rejection(label: string, expectSel: string, from: Address, to: Address, calldata: Hex,
  send: () => Promise<{ hash: Hex }>, argCheck?: (args: readonly unknown[]) => boolean) {
  let pre: ReturnType<typeof decodeRevert> | undefined;
  try {
    await pub.call({ account: from, to, data: calldata });
  } catch (e) { const d = extractRevertData(e); pre = d ? decodeRevert(d, ALL_ERROR_ABI as any) : undefined; }
  check(`${label}: eth_call reverts ${pre?.errorName ?? 'nothing'}`, pre?.selector === expectSel,
    pre ? `${pre.errorName}(${pre.argsList.map(String).join(', ')})` : 'eth_call did not revert');
  if (argCheck && pre) check(`${label}: eth_call error args`, argCheck(pre.argsList), pre.argsList.map(String).join(', '));
  const nonceBefore = await pub.getTransactionCount({ address: from });
  const { hash } = await send();
  const r = await pub.waitForTransactionReceipt({ hash });
  check(`${label}: mined with status 0`, r.status === 'reverted', `tx ${hash} block ${r.blockNumber} gasUsed ${r.gasUsed}`);
  const m = await minedRevertData(r, from, to, calldata);
  const dec = m.data ? decodeRevert(m.data, ALL_ERROR_ABI as any) : undefined;
  check(`${label}: mined revert decodes to ${dec?.errorName ?? '?'}`, dec?.selector === expectSel,
    dec ? `${dec.errorName}(${dec.argsList.map(String).join(', ')}) via ${m.via}` : `no revert data via ${m.via}`);
  void nonceBefore;
  return { r, dec };
}

// ---------------------------------------------------------------- main
async function main() {
  const chainId = await pub.getChainId();
  if (!check('fork chain id is 11155111', chainId === 11155111, String(chainId))) return;
  info(`fork block ${await pub.getBlockNumber()}  rpc ${RPC}`);

  const official = JSON.parse(readFileSync(new URL('./node_modules/@bloxchain/contracts/official-deployed-addresses.json', import.meta.url), 'utf8'));
  const network = resolveOfficialNetwork(official, 11155111);
  assertNetworkIsOfficial(network);
  const { factory: FACTORY } = getOfficialBasicMint(network) as { factory: Address };
  const sendGas = basicFactorySendGasLimit(network);
  check('official Sepolia BasicFactory + 100M send gas', getAddress(FACTORY) === getAddress('0xd0b7fb73518a6f02a06213c909ecb9f410c48da8') && sendGas === 100_000_000n, `${FACTORY} ${sendGas}`);

  for (const a of [AGENT_REAL, BANKON]) await rpc('anvil_impersonateAccount', [a]);
  // Every anvil mnemonic address carries an EIP-7702 delegation on Sepolia (0xef0100…, sweeper bots).
  // Clear it on the fork only, so the stand-ins are plain EOAs like agent-8004 and a fresh K.
  for (const a of [STANDIN_AGENT.address, RELAYER_K.address]) {
    const was = (await pub.getCode({ address: a })) ?? '0x';
    if (was !== '0x') { await rpc('anvil_setCode', [a, '0x']); info(`cleared fork-only EIP-7702 code on stand-in ${a} (was ${was.slice(0, 12)}…)`); }
    const code = await pub.getCode({ address: a });
    check(`stand-in ${a} is a plain EOA on the fork`, !code || code === '0x', code ?? '0x');
  }
  info(`stand-in agent-8004 (owner/agent signer) = ${STANDIN_AGENT.address}; relayer K = ${RELAYER_K.address}`);

  // ---- step 1: fund K (and the stand-in, which pays its own mint gas) from the real agent-8004
  let r = await sendPlain(wAgentReal, RELAYER_K.address, parseEther('0.05'));
  check('step 1: agent-8004 -> K 0.05 ETH', r.status === 'success', r.transactionHash);
  r = await sendPlain(wAgentReal, STANDIN_AGENT.address, parseEther('0.3'));
  check('step 1b: agent-8004 -> stand-in 0.3 ETH (fork-only, gas for the stand-in signer)', r.status === 'success', r.transactionHash);

  // ---- step 2: deterministic mint
  const factory = new BasicFactory(pub, wAgent, FACTORY, sepolia, sendGas);
  const predReal = await factory.predictClone({ deployer: AGENT_REAL, initialOwner: AGENT_REAL, index: 0n });
  check('predictClone(agent-8004, agent-8004, 0, 0) on fork = DESIGN 0x2B18…cBa2', predReal === PREDICTED_REAL, predReal);
  const predicted = await factory.predictClone({ deployer: STANDIN_AGENT.address, initialOwner: STANDIN_AGENT.address, index: 0n });
  check('isClone(predicted stand-in account) is false before mint', (await factory.isClone(predicted)) === false, predicted);
  const mint = await factory.cloneBloxDeterministic(
    { initialOwner: STANDIN_AGENT.address, broadcaster: RELAYER_K.address, recovery: BANKON, timeLockPeriodSec: 86400n, index: 0n, salt: ('0x' + '00'.repeat(32)) as Hex },
    { from: STANDIN_AGENT.address, simulationMode: 'skip' });
  r = await mint.wait();
  check('step 2: cloneBloxDeterministic mined', r.status === 'success', `${r.transactionHash} gasUsed ${r.gasUsed} (fork gas, logic only)`);
  if (r.status !== 'success') { info('mint failed; see anvil log (InvalidOpcode => anvil too old for osaka)'); return; }
  const ACCT = factory.cloneAddressFromReceipt(r)!;
  check('clone address from receipt == predicted', ACCT === predicted, `actual ${ACCT} predicted ${predicted}`);
  try { await assertOwnedAccount(pub, ACCT, STANDIN_AGENT.address); check('assertOwnedAccount(stand-in owner)', true); }
  catch (e) { check('assertOwnedAccount(stand-in owner)', false, (e as Error).message); }

  const gcK = new GuardController(pub, wK, ACCT, sepolia, RELAYER_K.address);
  const rbK = new RuntimeRBAC(pub, wK, ACCT, sepolia, RELAYER_K.address);
  const soK = new SecureOwnable(pub, wK, ACCT, sepolia, RELAYER_K.address);
  const gcAgent = new GuardController(pub, wAgent, ACCT, sepolia, STANDIN_AGENT.address);
  const gcBankon = new GuardController(pub, wBankon, ACCT, sepolia, BANKON);
  const soBankon = new SecureOwnable(pub, wBankon, ACCT, sepolia, BANKON);
  const signer = new MetaTransactionSigner(pub, wAgent, ACCT, sepolia);
  check('account protocolVersion() == 1.1.0', (await signer.getProtocolVersion()) === '1.1.0');
  check('roles after mint: owner=stand-in, broadcaster=[K], recovery=bankon.eth',
    (await gcK.owner()) === STANDIN_AGENT.address && (await gcK.getBroadcasters()).includes(RELAYER_K.address) && (await gcK.getRecovery()) === BANKON);
  check('timelock period 86400', (await gcK.getTimeLockPeriodSec()) === 86400n);

  // ---- step 3: fund the account (normal send gas; receive() is a cold delegatecall)
  r = await sendPlain(wAgentReal, ACCT, parseEther('0.01'));
  check('step 3: agent-8004 -> account 0.01 ETH', r.status === 'success' && (await pub.getBalance({ address: ACCT })) === parseEther('0.01'), `${r.transactionHash} gasUsed ${r.gasUsed}`);

  const mtp = async (handler: Hex, action: number, who: Address) =>
    gcK.createMetaTxParams(ACCT, handler, action as any, await metaTxDeadlineFor(pub, 3600n), 0n, who);
  const assertInner = async (label: string, hash: Hex, want: number) => {
    const rec = await pub.waitForTransactionReceipt({ hash });
    if (want === TxStatus.PENDING) {
      // readInnerOutcomes reports terminal statuses only; a time-locked request is read back from the ledger.
      const id = txIdFromReceipt(rec, { address: ACCT });
      const t: any = id !== undefined ? await gcK.getTransaction(id) : undefined;
      const ok = rec.status === 'success' && !!t && Number(t.status) === TxStatus.PENDING;
      check(label, ok, `tx ${hash} outer=${rec.status} txId=${id} status=${t ? Number(t.status) : '?'} releaseTime=${t?.releaseTime ?? '?'} gasUsed ${rec.gasUsed}`);
      return rec;
    }
    const outs = readInnerOutcomes(rec, { address: ACCT, abi: ALL_ERROR_ABI as any });
    const ok = rec.status === 'success' && outs.length > 0 && outs.every((o) => o.status === want);
    check(label, ok, `tx ${hash} outer=${rec.status} inner=[${outs.map((o) => `${o.txId}:${o.statusName}${o.failure ? ' ' + o.failure.errorName : ''}`).join(', ')}] gasUsed ${rec.gasUsed}`);
    return rec;
  };

  // ---- step 4: guard batch (owner stand-in signs, K submits)
  const guardParams = guardConfigBatchExecutionParams(pub, ACCT, [
    { actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(pub, ACCT, 'setText(bytes,string,string)', 'AGENT_ENS_TEXT', [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE]) },
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, ACCT, SEL.setText, RESOLVER) },
  ]);
  let u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, ACCT, 0n, 0n,
    GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH as Hex, SEL.guardBatchExec, guardParams,
    await mtp(SEL.guardBatchMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  let tx = await gcK.guardConfigBatchRequestAndApprove(await signer.signMetaTransactionWithWallet(u), { from: RELAYER_K.address });
  await assertInner('step 4: guard batch (REGISTER setText + whitelist resolver) COMPLETED', tx.hash, TxStatus.COMPLETED);
  const wl = await gcK.getFunctionWhitelistTargets(SEL.setText);
  check('whitelist[0xc7279f88] == [agent resolver]', wl.length === 1 && getAddress(wl[0]) === RESOLVER, wl.join(','));

  // ---- step 5: role batch
  const fn = (role: Hex, functionSelector: Hex, grantedActionsBitmap: number) =>
    ({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, ACCT, role, { functionSelector, grantedActionsBitmap, handlerForSelectors: [functionSelector] }) });
  const roleParams = roleConfigBatchExecutionParams(pub, ACCT, [
    { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, ACCT, 'AGENT_ROLE', 1n) },
    { actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, ACCT, ROLE.AGENT, STANDIN_AGENT.address) },
    fn(ROLE.AGENT, SEL.reqAndApprove, bit(TxAction.SIGN_META_REQUEST_AND_APPROVE)), // 8
    fn(ROLE.AGENT, SEL.setText, bit(TxAction.SIGN_META_REQUEST_AND_APPROVE)), // 8
    fn(ROLE.AGENT, SEL.execTimeLock, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST)), // 1
    fn(ROLE.AGENT, SEL.native, bit(TxAction.EXECUTE_TIME_DELAY_REQUEST)), // 1
    fn(ROLE.BROADCASTER, SEL.setText, bit(TxAction.EXECUTE_META_REQUEST_AND_APPROVE)), // 64
    fn(ROLE.BROADCASTER, SEL.native, bit(TxAction.EXECUTE_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_APPROVE)), // 192
    fn(ROLE.OWNER, SEL.native, bit(TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL, TxAction.SIGN_META_APPROVE)), // 22
  ]);
  u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, ACCT, 0n, 0n,
    RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH as Hex, SEL.roleBatchExec, roleParams,
    await mtp(SEL.roleBatchMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  tx = await rbK.roleConfigBatchRequestAndApprove(await signer.signMetaTransactionWithWallet(u), { from: RELAYER_K.address });
  await assertInner('step 5: role batch (AGENT_ROLE + 7 grants) COMPLETED', tx.hash, TxStatus.COMPLETED);
  check('AGENT_ROLE holds the stand-in agent', await gcK.hasRole(ROLE.AGENT, STANDIN_AGENT.address));

  // ---- step 6: grantSetterRoles on the REAL resolver, impersonating agent-8004 (encoding as agentens.sh:274)
  const setterCall = encodeFunctionData({ abi: resolverAbi, functionName: 'setText', args: [DNS, KEY, ''] });
  const grantData = encodeFunctionData({ abi: resolverAbi, functionName: 'grantSetterRoles', args: [setterCall, ACCT] });
  r = await sendPlain(wAgentReal, RESOLVER, 0n, grantData);
  check(`step 6: agent-8004 grantSetterRoles(setText(${NAME}, "${KEY}", ""), account)`, r.status === 'success', `${r.transactionHash} gasUsed ${r.gasUsed}`);

  // ---- step 7: handover request by bankon.eth (recovery), plain tx
  tx = await soBankon.transferOwnershipRequest({ from: BANKON });
  let rec = await assertInner('step 7: bankon.eth transferOwnershipRequest -> PENDING', tx.hash, TxStatus.PENDING);
  const H = txIdFromReceipt(rec, { address: ACCT })!;
  info(`handover txId H = ${H}`);

  // ---- step 8: owner stand-in signs SIGN_META_APPROVE over H, K submits transferOwnershipApprovalWithMetaTx
  u = await gcK.generateUnsignedMetaTransactionForExisting(H, await mtp(SEL.ownApproveMeta, TxAction.SIGN_META_APPROVE, STANDIN_AGENT.address));
  tx = await soK.transferOwnershipApprovalWithMetaTx(await signer.signMetaTransactionWithWallet(u), { from: RELAYER_K.address });
  await assertInner('step 8: handover meta-approve (owner signs, K submits) COMPLETED', tx.hash, TxStatus.COMPLETED);
  check('after handover: owner == bankon.eth, recovery == bankon.eth', (await gcK.owner()) === BANKON && (await gcK.getRecovery()) === BANKON);
  const agentRoles = (await gcK.getWalletRoles(STANDIN_AGENT.address)).map((x) => x.toLowerCase());
  check('after handover: stand-in agent holds only AGENT_ROLE', agentRoles.length === 1 && agentRoles[0] === ROLE.AGENT.toLowerCase(), agentRoles.join(','));

  // ---- demo 1: allowed setText via requestAndApproveExecution
  const value1 = `rehearsal ${new Date().toISOString()}`;
  const p1 = encodeAbiParameters(parseAbiParameters('bytes, string, string'), [DNS, KEY, value1]);
  u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, RESOLVER, 0n, 0n, OPTYPE_AGENT_ENS_TEXT, SEL.setText, p1,
    await mtp(SEL.reqAndApprove, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  tx = await gcK.requestAndApproveExecution(await signer.signMetaTransactionWithWallet(u), { from: RELAYER_K.address });
  rec = await assertInner('demo 1: agent setText via K -> COMPLETED', tx.hash, TxStatus.COMPLETED);
  try { await waitForTransactionAndAssertInner(pub, tx.hash, { address: ACCT, abi: ALL_ERROR_ABI as any }); check('demo 1: waitForTransactionAndAssertInner passes', true); }
  catch (e) { check('demo 1: waitForTransactionAndAssertInner passes', false, (e as Error).message); }
  const tu = rec.logs.filter((l) => getAddress(l.address) === RESOLVER).map((l) => {
    try { return decodeEventLog({ abi: resolverAbi, data: l.data, topics: l.topics as any }); } catch { return undefined; }
  }).find((e) => e?.eventName === 'TextUpdated') as any;
  check('demo 1: resolver emitted TextUpdated(key, value)', !!tu && tu.args.key === KEY && tu.args.value === value1, tu ? `recordId ${tu.args.recordId} key ${tu.args.key} value "${tu.args.value}"` : 'no TextUpdated');
  const back = await readText();
  check('demo 1: resolver.resolve(name, text(node, key)) reads the value back', back === value1, `"${back}"`);

  // ---- demo 2: same intent aimed at the parent resolver -> TargetNotWhitelisted (built after demo 1 mined)
  u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, PARENT_RESOLVER, 0n, 0n, OPTYPE_AGENT_ENS_TEXT, SEL.setText, p1,
    await mtp(SEL.reqAndApprove, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  let s: MetaTransaction = await signer.signMetaTransactionWithWallet(u);
  let cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'requestAndApproveExecution', args: [s] });
  const s2 = s;
  await rejection('demo 2 (policy)', ERR.TargetNotWhitelisted, RELAYER_K.address, ACCT, cd,
    () => gcK.requestAndApproveExecution(s2, { from: RELAYER_K.address, simulationMode: 'skip', gas: 5_000_000n }),
    (a) => getAddress(String(a[0])) === getAddress(PARENT_RESOLVER) && String(a[1]).toLowerCase() === SEL.setText);

  // ---- demo 2b: agent signs an instant native transfer -> SignerNotAuthorized(agent)
  u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, BANKON, parseEther('0.001'), 0n, OPTYPE_NATIVE, SEL.native, '0x',
    await mtp(SEL.reqAndApprove, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  s = await signer.signMetaTransactionWithWallet(u);
  cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'requestAndApproveExecution', args: [s] });
  const s2b = s;
  await rejection('demo 2b (permission)', ERR.SignerNotAuthorized, RELAYER_K.address, ACCT, cd,
    () => gcK.requestAndApproveExecution(s2b, { from: RELAYER_K.address, simulationMode: 'skip', gas: 5_000_000n }),
    (a) => getAddress(String(a[0])) === STANDIN_AGENT.address);
  check('demos 2/2b left the account balance unchanged', (await pub.getBalance({ address: ACCT })) === parseEther('0.01'));

  // ---- demo 3: two time-locked requests by the agent; bankon.eth cancels S1, approves S2 after 24h
  const req = async () => {
    const t = await gcAgent.executeWithTimeLock(BANKON, parseEther('0.001'), SEL.native, '0x', 0n, OPTYPE_NATIVE, { from: STANDIN_AGENT.address });
    const rr = await assertInner('demo 3: agent executeWithTimeLock(0.001 ETH -> bankon.eth) -> PENDING', t.hash, TxStatus.PENDING);
    return txIdFromReceipt(rr, { address: ACCT })!;
  };
  const S1 = await req(); const S2 = await req();
  info(`S1 = ${S1}, S2 = ${S2}`);
  tx = await gcBankon.cancelTimeLockExecution(S1, { from: BANKON });
  await assertInner('demo 3: bankon.eth cancels S1 -> CANCELLED', tx.hash, TxStatus.CANCELLED);
  check('demo 3: getTransaction(S1).status == CANCELLED', Number((await gcBankon.getTransaction(S1)).status) === TxStatus.CANCELLED);

  // ---- the headline claim: after the handover the agent cannot settle its own requests or rewrite its rules.
  const isAgent = (x: readonly unknown[]) => getAddress(String(x[0])) === STANDIN_AGENT.address;
  cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'approveTimeLockExecution', args: [S2] });
  await rejection('agent approves its own S2', ERR.NoPermission, STANDIN_AGENT.address, ACCT, cd,
    () => gcAgent.approveTimeLockExecution(S2, { from: STANDIN_AGENT.address, simulationMode: 'skip', gas: 1_000_000n }), isAgent);
  cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'cancelTimeLockExecution', args: [S2] });
  await rejection('agent cancels its own S2', ERR.NoPermission, STANDIN_AGENT.address, ACCT, cd,
    () => gcAgent.cancelTimeLockExecution(S2, { from: STANDIN_AGENT.address, simulationMode: 'skip', gas: 1_000_000n }), isAgent);
  // The agent signs a guard batch that would whitelist the parent resolver too; K submits it.
  const rogue = guardConfigBatchExecutionParams(pub, ACCT, [
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, ACCT, SEL.setText, PARENT_RESOLVER) },
  ]);
  u = await gcK.generateUnsignedMetaTransactionForNew(STANDIN_AGENT.address, ACCT, 0n, 0n,
    GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH as Hex, SEL.guardBatchExec, rogue,
    await mtp(SEL.guardBatchMeta, TxAction.SIGN_META_REQUEST_AND_APPROVE, STANDIN_AGENT.address));
  const rogueSigned = await signer.signMetaTransactionWithWallet(u);
  cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'guardConfigBatchRequestAndApprove', args: [rogueSigned as any] });
  await rejection('agent rewrites its own whitelist (guard batch)', ERR.SignerNotAuthorized, RELAYER_K.address, ACCT, cd,
    () => gcK.guardConfigBatchRequestAndApprove(rogueSigned, { from: RELAYER_K.address, simulationMode: 'skip', gas: 5_000_000n }), isAgent);
  const wl2 = await gcK.getFunctionWhitelistTargets(SEL.setText);
  check('whitelist unchanged after the attempt', wl2.length === 1 && getAddress(wl2[0]) === RESOLVER, wl2.join(','));
  check('S2 still PENDING after the agent\'s attempts', Number((await gcBankon.getTransaction(S2)).status) === TxStatus.PENDING);

  cd = encodeFunctionData({ abi: ABIS.BasicAccount as any, functionName: 'approveTimeLockExecution', args: [S2] });
  await rejection('demo 3 (early approve S2)', ERR.BeforeReleaseTime, BANKON, ACCT, cd,
    () => gcBankon.approveTimeLockExecution(S2, { from: BANKON, simulationMode: 'skip', gas: 1_000_000n }));

  await rpc('evm_increaseTime', [86401]);
  await rpc('evm_mine', []);
  const balBefore = await pub.getBalance({ address: ACCT });
  tx = await gcBankon.approveTimeLockExecution(S2, { from: BANKON });
  await assertInner('demo 3: after 86401s bankon.eth approves S2 -> COMPLETED', tx.hash, TxStatus.COMPLETED);
  const balAfter = await pub.getBalance({ address: ACCT });
  check('demo 3: account paid exactly 0.001 ETH', balBefore - balAfter === parseEther('0.001'), `${balBefore} -> ${balAfter}`);
  check('demo 3: getTransaction(S2).status == COMPLETED', Number((await gcBankon.getTransaction(S2)).status) === TxStatus.COMPLETED);

  info(`account ${ACCT} (predicted ${predicted}; real-run prediction for agent-8004 ${predReal})`);
}

main()
  .catch((e) => { failed++; console.log(`FAIL uncaught: ${(e as Error).message?.split('\n').slice(0, 8).join(' | ')}`); })
  .finally(() => {
    console.log(`${passed} passed, ${failed} failed`);
    process.exit(failed === 0 && passed > 0 ? 0 : 1);
  });
