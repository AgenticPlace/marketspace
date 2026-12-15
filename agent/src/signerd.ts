// signerd.ts: the agent's keyed Hedera signer. The ONLY process that holds the agent key.
//
//   cd agent && ../vault/.venv/bin/python ../vault/agentvault.py run-with-key --agent agent-8004 -- node --import tsx src/signerd.ts   (one process: plain `tsx` forks a child that would not inherit the key pipe)
//
// The design is mindX AuthorAgent's: the agent that decides (agent/src/server.ts, or an LLM) never holds a key.
// It asks this daemon over a Unix socket that only the owner can open (bankon-vault/run/hedera-signerd.sock, 0600).
// The daemon refuses anything outside policy (agent/policy.json): the wrong network or asset, over a cap, a denied
// payee, a topic it was not configured for.
//
//   GET  /status                       account, network, 24 h spend, caps, ledger topic, and for each enabled part
//                                          (base, bridge, transfer, allowance) its caps and what was used in 24 h
//   POST /x402/pay   {paymentRequired}  -> {paymentSignature}   (base64 header values, x402 v2)
//   POST /hcs/submit {line}             -> {transactionId, sequence} on the configured ledger topic (JSON line <= 1 KB)
//   POST /hcs/create-topic {memo}       -> {topicId}  only if no topic is configured yet; written to agent/state/topic.json
//   POST /bridge/raise {amountUsdc}   -> Base USDC -> PAI -> Drawbridge.raise to the agent on Hedera, within policy.bridge
//                                          (2026-12-03): approve exactly, deposit, raise; all three decoded first
//   POST /transfer {intent}            -> programmable PAI transfers (2026-12-04): send / cross / redeem on Base or Hedera,
//                                          within policy.transfer (closed payee list, per-transfer and 24 h caps, allowed
//                                          routes, fee ceiling); the exact transaction decoded first (src/transfer.ts)
//   POST /allowance/draw {amountTinybar} -> owner -> agent approved transfer (HIP-336) within policy.allowance (2026-12-03):
//                                          the agent is spender and fee payer; caps per draw, per 24 h, float ceiling;
//                                          the frozen bytes are inspected before sending (src/allowance.ts)
//   POST /erc8004/register {agentURI}  -> {agentId, transactionHash} IdentityRegistry.register on Hedera testnet (2026-12-03):
//                                          only a data: registration-v1 file naming this agent's wallet; refused once the
//                                          agent owns an agentId; gas capped; the exact calldata decoded first (src/erc8004.ts)
//   POST /erc8004/set-uri {agentId, agentURI} -> {transactionHash} the same checks, for an agentId this agent owns
//   POST /defi/swap  {amountIn, minOut?} -> hbarPAI -> HBAR on SaucerSwap V2 within policy.defi (2026-12-03): signerd quotes
//                                          for itself, sets the floor, checks the exact bytes, approves exactly amountIn.
//                                          minOut is the caller's own minimum: a quote under it is refused, and it can
//                                          raise the floor, never lower it. policy.defi.maxOracleShortfallBps, when set,
//                                          refuses a quote that far under fair value at the network exchange rate
import { serial } from "./serial.js";
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, createWalletClient, getAddress, http, keccak256, parseAbi, toBytes } from "viem";
import { baseSepolia, hederaTestnet } from "viem/chains";
import { bridgeGas, bridgePolicyFrom, buildBridgeTxs, inspectBridgeTxs } from "./bridge.js";
import { buildTransfer, CHAIN_EID, chainOfEid, inspectTransfer, intentFrom, returnFareDrop, transferPolicyFrom } from "./transfer.js";
import {
    AccountAllowanceApproveTransaction,
    AccountId,
    Client,
    ContractExecuteTransaction,
    ContractId,
    Status,
    TokenId,
    TopicCreateTransaction,
    TopicId,
    TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import { exchangeRate, quoteExactInput } from "./saucer/rpc.js";
import { fairTinybarPerHbarPai } from "./treasury.js";
import { SwapPolicy } from "./saucer/swap.js";
import { executeSwap } from "./saucer/execute.js";
import { SAUCER_TESTNET } from "./saucer/config.js";
import { guardedEvmSigner, guardedSigner, readKeyFromVaultPipe, resolveAccountId } from "./keyed.js";
import { SpendPolicy } from "./policy.js";
import { allowancePolicyFrom, buildDraw, checkDraw, inspectDraw } from "./allowance.js";
import { agentIdFromLogs, checkAgentUri, inspectRegistryTx, REGISTRY, REGISTRY_ABI, registerData, setUriData } from "./erc8004.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..");
const ROOT = join(AGENT_DIR, "..");
const cfg = JSON.parse(readFileSync(process.env.AGENT_POLICY ?? join(AGENT_DIR, "policy.json"), "utf8"));
const STATE = process.env.AGENT_STATE ?? join(AGENT_DIR, "state");
const SOCK = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
const MIRROR = process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";

const key = readKeyFromVaultPipe(); // once, from the vault pipe; the fd is closed afterwards
const evm = process.env.AGENT_ADDRESS!;
const accountId = process.env.AGENT_ACCOUNT_ID ?? (await resolveAccountId(evm, MIRROR));
const topicFile = join(STATE, "topic.json");
let topicId: string | undefined = existsSync(topicFile) ? JSON.parse(readFileSync(topicFile, "utf8")).topicId : undefined;

const policy = new SpendPolicy(
    {
        network: cfg.network,
        assets: cfg.assets,
        maxPerPayment: BigInt(cfg.maxPerPayment),
        maxPerDay: BigInt(cfg.maxPerDay),
        allowPayTo: cfg.allowPayTo,
        denyPayTo: [...(cfg.denyPayTo ?? []), accountId], // paying itself is not revenue
    },
    join(STATE, "spend.jsonl"),
);
const signer = guardedSigner(accountId, key, cfg.network, policy, (r) =>
    console.log(`signed x402 payment ${r.amount} ${r.asset} -> ${r.payTo} (${r.tx})`),
);
// hbarPAI -> HBAR swaps (policy.defi). Refused while defi.tokenIn (hbarPAI's HTS token id) is empty.
const defi = cfg.defi;
const toEvm = (id: string) => "0x" + TokenId.fromString(id).toSolidityAddress();
const swapPolicy =
    defi && defi.tokenIn
        ? new SwapPolicy(
              {
                  router: toEvm(defi.router),
                  tokenIn: toEvm(defi.tokenIn),
                  tokenOut: toEvm(defi.tokenOut),
                  fee: Number(defi.fee),
                  maxInPerSwap: BigInt(defi.maxInPerSwap),
                  maxInPerDay: BigInt(defi.maxInPerDay),
                  maxSlippageBps: Number(defi.maxSlippageBps),
                  maxDeadlineSec: Number(defi.maxDeadlineSec),
                  maxOracleShortfallBps: defi.maxOracleShortfallBps === undefined ? undefined : Number(defi.maxOracleShortfallBps),
              },
              join(STATE, "swaps.jsonl"),
          )
        : undefined;
const x402 = new x402Client().register("hedera:*", new ExactHederaScheme(signer));
// Base rail (policy.base): USDC on Base Sepolia, its own caps and spend file. Off unless policy.base is present.
// The same secp256k1 key is the agent's EVM address on every chain; the account must match AGENT_ADDRESS.
const base = cfg.base;
let basePolicy: SpendPolicy | undefined;
if (base) {
    const account = privateKeyToAccount(`0x${key.toStringRaw()}`);
    if (account.address.toLowerCase() !== evm.toLowerCase()) throw new Error(`vault key is ${account.address}, not AGENT_ADDRESS ${evm}`);
    basePolicy = new SpendPolicy(
        {
            network: base.network,
            assets: base.assets.map((a: string) => a.toLowerCase()),
            maxPerPayment: BigInt(base.maxPerPayment),
            maxPerDay: BigInt(base.maxPerDay),
            allowPayTo: base.allowPayTo?.map((a: string) => a.toLowerCase()),
            denyPayTo: [...(base.denyPayTo ?? []), evm].map((a: string) => a.toLowerCase()), // paying itself is not revenue
        },
        join(STATE, "spend-base.jsonl"),
    );
    const evmSigner = guardedEvmSigner(account.address, (td) => account.signTypedData(td as any), basePolicy, { maxValiditySec: Number(base.maxValiditySec ?? 600) }, (r) =>
        console.log(`signed x402 payment ${r.amount} ${r.asset} on ${base.network} -> ${r.payTo} (${r.tx})`),
    );
    x402.register(base.network, new ExactEvmScheme(evmSigner));
}
// Bridge (policy.bridge): off unless enabled is true and the well and drawbridge addresses are present.
const bcfg = cfg.bridge;
const bridgeOn = !!(bcfg?.enabled && bcfg.well && bcfg.drawbridge);
const bridgePolicy = bridgeOn ? bridgePolicyFrom(bcfg) : undefined;
const bridgeSpend = bridgeOn
    ? new SpendPolicy(
          { network: `eip155:${bcfg.chainId}`, assets: [bcfg.usdc.toLowerCase()], maxPerPayment: BigInt(bcfg.maxPerCrossingUsdc), maxPerDay: BigInt(bcfg.maxPerDayUsdc) },
          join(STATE, "bridge.jsonl"),
      )
    : undefined;
// Programmable transfers (policy.transfer): off unless enabled; a chain is usable once its addresses are filled in.
const transferPolicy = transferPolicyFrom(cfg.transfer);
const transferSpend = transferPolicy
    ? new SpendPolicy({ network: "pai", assets: ["pai"], maxPerPayment: transferPolicy.maxPerTransferPai, maxPerDay: transferPolicy.maxPerDayPai }, join(STATE, "transfers.jsonl"))
    : undefined;
// Allowance draws (policy.allowance): off until the owner has granted an allowance and policy.allowance.owner is set.
const allowance = allowancePolicyFrom(cfg.allowance);
const drawLog = allowance
    ? new SpendPolicy({ network: cfg.network, assets: ["0.0.0"], maxPerPayment: allowance.maxPerDraw, maxPerDay: allowance.maxPerDay }, join(STATE, "allowance.jsonl"))
    : undefined;
const mirrorJson = async (path: string): Promise<any> => {
    const r = await fetch(`${MIRROR}/api/v1${path}`);
    if (!r.ok) throw new Error(`mirror node HTTP ${r.status} for ${path}`);
    return r.json();
};
const LANES_ABI = parseAbi(["function lanes(uint32) view returns (bytes32 peer, uint64 activatesAt, bool active, bool frozen)"]);
const GATE_OPENED = keccak256(toBytes("GateOpened(bytes32,address,uint32,address,uint256)"));
const hedera = (cfg.network === "hedera:mainnet" ? Client.forMainnet() : Client.forTestnet()).setOperator(
    AccountId.fromString(accountId),
    key,
);

async function body(req: IncomingMessage): Promise<any> {
    let s = "";
    for await (const c of req) {
        s += c;
        if (s.length > 64 * 1024) throw new Error("body too large");
    }
    return s ? JSON.parse(s) : {};
}
const send = (res: ServerResponse, code: number, obj: unknown) => {
    res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(obj));
};

const handle = async (req: IncomingMessage, res: ServerResponse) => {
    try {
        if (req.method === "GET" && req.url === "/status") {
            return send(res, 200, {
                accountId, evm, network: cfg.network, topicId, bridge: bridgeSpend ? { dstEid: bridgePolicy!.dstEid, bridged24h: bridgeSpend.spentLast24h(bcfg.usdc.toLowerCase()).toString(), maxPerCrossingUsdc: bcfg.maxPerCrossingUsdc, maxPerDayUsdc: bcfg.maxPerDayUsdc } : undefined, base: basePolicy ? { network: base.network, spent24h: basePolicy.spentLast24h(base.assets[0].toLowerCase()).toString(), maxPerPayment: base.maxPerPayment, maxPerDay: base.maxPerDay } : undefined,
                transfer: transferPolicy && transferSpend ? { chains: Object.keys(transferPolicy.chains), payees: transferPolicy.payees, moved24hPai: transferSpend.spentLast24h("pai").toString(), maxPerTransferPai: transferPolicy.maxPerTransferPai.toString(), maxPerDayPai: transferPolicy.maxPerDayPai.toString() } : undefined,
                allowance: allowance && drawLog ? { owner: allowance.owner, drawn24h: drawLog.spentLast24h("0.0.0").toString(), maxPerDrawTinybar: allowance.maxPerDraw.toString(), maxPerDayTinybar: allowance.maxPerDay.toString(), floatCeilingTinybar: allowance.floatCeiling.toString(), drawBelowTinybar: allowance.drawBelow.toString(), drawToTinybar: allowance.drawTo.toString() } : undefined,
                spent24h: policy.spentLast24h("0.0.0").toString(),
                maxPerPayment: cfg.maxPerPayment, maxPerDay: cfg.maxPerDay,
            });
        }
        if (req.method !== "POST") return send(res, 405, { error: "method" });
        const b = await body(req);
        if (req.url === "/x402/pay") {
            const pr = decodePaymentRequiredHeader(String(b.paymentRequired ?? ""));
            const payload = await x402.createPaymentPayload(pr); // the guarded signer enforces policy inside
            const a = payload.accepted; // the rail the client chose, as signed: the buyer books this, not accepts[0]
            return send(res, 200, { paymentSignature: encodePaymentSignatureHeader(payload), accepted: { network: a.network, asset: a.asset, amount: a.amount, payTo: a.payTo } });
        }
        if (req.url === "/bridge/raise") {
            if (!bridgePolicy || !bridgeSpend) return send(res, 409, { error: "bridge disabled: set policy.bridge.enabled and the deployed well/drawbridge addresses" });
            if (Number(bcfg.chainId) !== baseSepolia.id) return send(res, 409, { error: `bridge: only Base Sepolia (${baseSepolia.id}) is wired` });
            const amount = BigInt(String(b.amountUsdc ?? "0"));
            const asset = bcfg.usdc.toLowerCase();
            const spent = bridgeSpend.spentLast24h(asset);
            const txs = buildBridgeTxs(bridgePolicy, evm, amount);
            inspectBridgeTxs(txs, bridgePolicy, evm, amount, spent); // throws with the reason: nothing is signed
            bridgeSpend.check({ network: `eip155:${bcfg.chainId}`, asset, amount: amount.toString(), payTo: bridgePolicy.drawbridge.toLowerCase() });
            const account = privateKeyToAccount(`0x${key.toStringRaw()}`);
            const pub = createPublicClient({ chain: baseSepolia, transport: http(bcfg.rpc) });
            const lane = await pub.readContract({ address: getAddress(bridgePolicy.drawbridge), abi: LANES_ABI, functionName: "lanes", args: [bridgePolicy.dstEid] });
            if (!lane[2] || lane[3]) return send(res, 409, { error: `bridge: lane to ${bridgePolicy.dstEid} is not active (or frozen)` });
            const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(bcfg.rpc) });
            bridgeSpend.record({ ts: Date.now(), amount: amount.toString(), asset, payTo: bridgePolicy.drawbridge.toLowerCase(), url: "bridge" }); // reserve before sending
            const hashes: string[] = [];
            let crossingId: string | undefined;
            const gasPrice = await pub.getGasPrice();
            for (const tx of txs) {
                // estimate AT the live gas price: at price 0 the Troll's toll is 0 and its Tfee transfer to the Treasury is skipped, so a
                // default estimate is too low and raise() runs out of gas inside Troll.collect (FINDINGS.md 25)
                const est = await pub.estimateGas({ account, to: tx.to, data: tx.data, value: tx.value, gasPrice });
                const h = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value, gas: bridgeGas(est) });
                const rc = await pub.waitForTransactionReceipt({ hash: h });
                if (rc.status !== "success") return send(res, 502, { error: `bridge step ${hashes.length + 1} reverted`, hashes: [...hashes, h], note: "PAI deposited but not raised stays with the agent and is redeemable at the CreditWell" });
                hashes.push(h);
                crossingId = rc.logs.find((l) => l.address.toLowerCase() === bridgePolicy.drawbridge.toLowerCase() && l.topics[0] === GATE_OPENED)?.topics[1] ?? crossingId;
            }
            console.log(`bridged ${amount} USDC units -> ${bridgePolicy.dstEid} (${crossingId})`);
            return send(res, 200, { amountUsdc: amount.toString(), dstEid: bridgePolicy.dstEid, crossingId, hashes });
        }
        if (req.url === "/transfer") {
            if (!transferPolicy || !transferSpend) return send(res, 409, { error: "transfers disabled: set policy.transfer.enabled and each chain's deployed addresses" });
            const intent = intentFrom(b.intent);
            const spent = transferSpend.spentLast24h("pai");
            // the return fare to prepay (FINDINGS 31): the far chain's ackFee for answering us, + 10 %, read live
            let drop: bigint | undefined;
            const src0 = transferPolicy.chains[intent.chain];
            if (intent.kind === "cross" && src0?.prepayReturn) {
                const fk = chainOfEid(intent.dstEid);
                const fc = fk ? transferPolicy.chains[fk] : undefined;
                if (!fk || !fc) return send(res, 409, { error: "transfer: this route prepays the return fare, but the destination chain is not configured" });
                const farPub0 = createPublicClient({ chain: fk === "hedera" ? hederaTestnet : baseSepolia, transport: http(fc.rpc) });
                const fare = await farPub0.readContract({ address: getAddress(fc.drawbridge), abi: parseAbi(["function ackFee(uint32) view returns (uint256)"]), functionName: "ackFee", args: [CHAIN_EID[intent.chain]] });
                drop = returnFareDrop(fare);
            }
            const txs = buildTransfer(intent, transferPolicy, evm, drop);
            inspectTransfer(txs, intent, transferPolicy, evm, spent, drop); // throws with the reason: nothing is signed
            const c = transferPolicy.chains[intent.chain]!;
            const chain = intent.chain === "hedera" ? hederaTestnet : baseSepolia;
            if (c.chainId !== chain.id) return send(res, 409, { error: `transfer: policy chain id ${c.chainId} is not ${chain.id}` });
            const account = privateKeyToAccount(`0x${key.toStringRaw()}`);
            const pub = createPublicClient({ chain, transport: http(c.rpc) });
            if (intent.kind === "cross") {
                const lane = await pub.readContract({ address: getAddress(c.drawbridge), abi: LANES_ABI, functionName: "lanes", args: [intent.dstEid] });
                if (!lane[2] || lane[3]) return send(res, 409, { error: `transfer: lane ${intent.chain} -> ${intent.dstEid} is not active (or frozen)` });
                // drawbridge DOWN on both halves (FINDINGS.md 29): this side's gate, and the far side's moat can pay the return
                const GATE_ABI = parseAbi(["function gate(uint32) view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares)", "function ackCapacity(uint32) view returns (uint256)"]);
                const g = await pub.readContract({ address: getAddress(c.drawbridge), abi: GATE_ABI, functionName: "gate", args: [intent.dstEid] });
                const why = Buffer.from(g[1].slice(2), "hex").toString("utf8").replace(/\0+$/, "");
                if (!g[0]) return send(res, 409, { error: `transfer: the drawbridge is up on ${intent.chain}: ${why}` });
                const farKey = chainOfEid(intent.dstEid);
                const far = farKey ? transferPolicy.chains[farKey] : undefined;
                if (far) {
                    const farPub = createPublicClient({ chain: farKey === "hedera" ? hederaTestnet : baseSepolia, transport: http(far.rpc) });
                    const fares = await farPub.readContract({ address: getAddress(far.drawbridge), abi: GATE_ABI, functionName: "ackCapacity", args: [CHAIN_EID[intent.chain]] });
                    if (fares === 0n) return send(res, 409, { error: `transfer: the drawbridge is up: ${farKey}'s moat can't pay the return message yet (UP:FAR_MOAT_DRY)` });
                }
            }
            // balance first: a send, crossing or redeem of more than the agent holds is refused here, not reverted on chain
            const BAL = parseAbi(["function balanceOf(address) view returns (uint256)"]);
            const held = await pub.readContract({ address: getAddress(c.token), abi: BAL, functionName: "balanceOf", args: [getAddress(evm)] });
            const need = c.tokenDecimals === 6 ? intent.amountPai / 10n ** 12n : intent.amountPai;
            if (held < need) return send(res, 409, { error: `transfer: the agent holds ${held} token units on ${intent.chain}, needs ${need}` });
            const wallet = createWalletClient({ account, chain, transport: http(c.rpc) });
            transferSpend.record({ ts: Date.now(), amount: intent.amountPai.toString(), asset: "pai", payTo: (intent.kind === "redeem" ? evm : intent.to).toLowerCase(), url: `transfer:${intent.kind}:${intent.chain}` }); // reserve before sending
            const gasPrice = await pub.getGasPrice();
            const [tx] = txs;
            const est = await pub.estimateGas({ account, to: tx.to, data: tx.data, value: tx.value, gasPrice }); // at the live price (FINDINGS.md 25)
            const h = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value, gas: bridgeGas(est) });
            const rc = await pub.waitForTransactionReceipt({ hash: h });
            if (rc.status !== "success") return send(res, 502, { error: "transfer reverted", hash: h });
            const crossingId = intent.kind === "cross" ? rc.logs.find((l) => l.address.toLowerCase() === c.drawbridge.toLowerCase() && l.topics[0] === GATE_OPENED)?.topics[1] : undefined;
            console.log(`transfer ${intent.kind} ${intent.amountPai} PAI on ${intent.chain} (${h})`);
            return send(res, 200, { kind: intent.kind, chain: intent.chain, amountPai: intent.amountPai.toString(), hash: h, crossingId });
        }
        if (req.url === "/hcs/submit") {
            if (!topicId) return send(res, 409, { error: "no ledger topic configured" });
            const line = typeof b.line === "string" ? b.line : JSON.stringify(b.line);
            if (Buffer.byteLength(line) > 1024) return send(res, 413, { error: "ledger line over 1 KB" });
            JSON.parse(line); // ledger lines must be JSON
            const tx = await new TopicMessageSubmitTransaction().setTopicId(TopicId.fromString(topicId)).setMessage(line).execute(hedera);
            const rc = await tx.getReceipt(hedera);
            return send(res, 200, { transactionId: tx.transactionId.toString(), sequence: rc.topicSequenceNumber?.toString() });
        }
        if (req.url === "/allowance/draw") {
            if (!allowance || !drawLog) return send(res, 409, { error: "allowance disabled: set policy.allowance.owner once the owner has granted an HBAR allowance to this agent" });
            if (!/^[0-9]+$/.test(String(b.amountTinybar ?? ""))) return send(res, 400, { error: "amountTinybar must be a whole number of tinybars" });
            const amount = BigInt(b.amountTinybar);
            const drawn = drawLog.spentLast24h("0.0.0");
            checkDraw(allowance, amount, drawn, 0n, null); // the caps first: no network call for a request that can't pass
            const acct = await mirrorJson(`/accounts/${accountId}?transactions=false`);
            const grant = (await mirrorJson(`/accounts/${allowance.owner}/allowances/crypto?spender.id=${accountId}`)).allowances?.[0];
            const left = grant ? BigInt(grant.amount) : 0n;
            checkDraw(allowance, amount, drawn, BigInt(acct.balance?.balance ?? 0), left);
            const tx = buildDraw(allowance.owner, accountId, amount).freezeWith(hedera); // payer = the agent (operator)
            inspectDraw(tx.toBytes(), allowance.owner, accountId, amount); // throws: nothing is signed or sent
            drawLog.record({ ts: Date.now(), amount: amount.toString(), asset: "0.0.0", payTo: accountId, url: `allowance:${allowance.owner}` }); // reserve before sending
            const resp = await tx.execute(hedera);
            const rc = await resp.getReceipt(hedera);
            if (rc.status !== Status.Success) throw new Error(`allowance draw: ${rc.status}`);
            console.log(`drew ${amount} tinybar from ${allowance.owner}'s allowance (${resp.transactionId})`);
            return send(res, 200, { amountTinybar: amount.toString(), owner: allowance.owner, transactionId: resp.transactionId.toString(), allowanceLeftBefore: left.toString() });
        }
        if (req.url === "/defi/swap") {
            if (!swapPolicy) return send(res, 409, { error: "defi disabled: set policy.defi.tokenIn to hbarPAI's HTS token id" });
            const c = swapPolicy.cfg;
            const out = await executeSwap(swapPolicy, evm, String(b.amountIn ?? ""), {
                now: () => Date.now(),
                fairOut: async (amt) => (amt * fairTinybarPerHbarPai(await exchangeRate(defi.mirror ?? SAUCER_TESTNET.mirror))) / 1_000_000n,
                quote: (amt) => quoteExactInput(defi.rpc ?? SAUCER_TESTNET.rpc, toEvm(defi.quoter), [c.tokenIn, c.tokenOut], [c.fee], amt),
                approve: async (amt) => {
                    const tx = await new AccountAllowanceApproveTransaction()
                        .approveTokenAllowance(TokenId.fromString(defi.tokenIn), AccountId.fromString(accountId), ContractId.fromString(defi.router), amt)
                        .execute(hedera);
                    const rc = await tx.getReceipt(hedera);
                    if (rc.status !== Status.Success) throw new Error(`allowance: ${rc.status}`);
                    return tx.transactionId.toString();
                },
                execute: async (data) => {
                    const tx = await new ContractExecuteTransaction()
                        .setContractId(ContractId.fromString(defi.router))
                        .setGas(SAUCER_TESTNET.gas.swap)
                        .setFunctionParameters(Buffer.from(data.slice(2), "hex"))
                        .execute(hedera);
                    const rc = await tx.getReceipt(hedera);
                    if (rc.status !== Status.Success) throw new Error(`swap: ${rc.status}`);
                    return tx.transactionId.toString();
                },
            }, { minOut: b.minOut === undefined ? undefined : String(b.minOut) });
            console.log(`swapped ${out.amountIn} hbarPAI units, floor ${out.minOut} tinybar (quoted ${out.quoted}) (${out.transactionId})`);
            return send(res, 200, out);
        }
        if (req.url === "/erc8004/register" || req.url === "/erc8004/set-uri") {
            // The agent's ERC-8004 identity on Hedera testnet, signed with the same key over the JSON-RPC relay.
            const rpcUrl = cfg.erc8004?.rpc ?? "https://testnet.hashio.io/api";
            const maxGas = BigInt(cfg.erc8004?.maxGas ?? 3_000_000);
            const pub = createPublicClient({ chain: hederaTestnet, transport: http(rpcUrl) });
            if ((await pub.getChainId()) !== 296) throw new Error("erc8004: the relay is not Hedera testnet (296)");
            const uri = String(b.agentURI ?? "");
            const isRegister = req.url === "/erc8004/register";
            let agentId: bigint | undefined;
            if (isRegister) {
                const held = await pub.readContract({ address: REGISTRY, abi: REGISTRY_ABI, functionName: "balanceOf", args: [evm as `0x${string}`] });
                if (held > 0n) return send(res, 409, { error: `erc8004: ${evm} already owns ${held} agentId(s); use /erc8004/set-uri` });
            } else {
                if (!/^[0-9]+$/.test(String(b.agentId ?? ""))) throw new Error("erc8004: agentId must be a whole number");
                agentId = BigInt(b.agentId);
                const owner = await pub.readContract({ address: REGISTRY, abi: REGISTRY_ABI, functionName: "ownerOf", args: [agentId] });
                if (owner.toLowerCase() !== evm.toLowerCase()) return send(res, 403, { error: `erc8004: agentId ${agentId} is owned by ${owner}, not this agent` });
            }
            checkAgentUri(uri, evm, agentId); // throws with the reason: nothing is signed
            const data = isRegister ? registerData(uri) : setUriData(agentId!, uri);
            const call = { to: REGISTRY as `0x${string}`, data, value: 0n };
            inspectRegistryTx(call, isRegister ? { fn: "register", uri } : { fn: "setAgentURI", uri, agentId });
            const gas = await pub.estimateGas({ ...call, account: evm as `0x${string}` });
            if (gas > maxGas) return send(res, 400, { error: `erc8004: gas estimate ${gas} over the cap ${maxGas}` });
            const account = privateKeyToAccount(`0x${key.toStringRaw()}`);
            if (account.address.toLowerCase() !== evm.toLowerCase()) throw new Error("erc8004: vault key is not AGENT_ADDRESS");
            const wallet = createWalletClient({ account, chain: hederaTestnet, transport: http(rpcUrl) });
            const hash = await wallet.sendTransaction({ ...call, gas: (gas * 12n) / 10n > maxGas ? maxGas : (gas * 12n) / 10n });
            const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
            if (rc.status !== "success") return send(res, 502, { error: `erc8004: ${hash} reverted` });
            const out: any = { transactionHash: hash, gasUsed: rc.gasUsed.toString(), registry: REGISTRY };
            if (isRegister) out.agentId = agentIdFromLogs(rc.logs as any, evm).toString();
            else out.agentId = agentId!.toString();
            return send(res, 200, out);
        }
        if (req.url === "/hcs/create-topic") {
            if (topicId) return send(res, 409, { error: `topic already configured: ${topicId}` });
            // Follows hedera-skills' HCS skill (native-services-js/skills/hedera-consensus-service/SKILL.md:36-54), with one
            // deliberate difference for a public ledger: NO adminKey. "Without an adminKey, the topic cannot be updated or
            // deleted (only expiration can be extended)" (SKILL.md:52), so nobody, this agent included, can erase the books.
            // The submit key is the agent's own: nobody else can write lines. Auto-renew is charged to the agent itself.
            // As the agent's first transaction (payer = the agent, signed by its ECDSA key) it also completes a hollow
            // account (docs.hedera.com llms-full.txt:634-640).
            const tx = await new TopicCreateTransaction()
                .setTopicMemo(String(b.memo ?? "AgenticPlace agent ledger").slice(0, 100))
                .setSubmitKey(key.publicKey) // only this agent can write its books
                .setAutoRenewAccountId(AccountId.fromString(accountId))
                .execute(hedera);
            const rc = await tx.getReceipt(hedera);
            topicId = rc.topicId!.toString();
            mkdirSync(STATE, { recursive: true });
            writeFileSync(topicFile, JSON.stringify({ topicId, createdBy: accountId, tx: tx.transactionId.toString() }) + "\n");
            return send(res, 200, { topicId, tx: tx.transactionId.toString() });
        }
        send(res, 404, { error: "not found" });
    } catch (e) {
        send(res, 400, { error: (e as Error).message });
    }
};
// Spending routes run one at a time, so each reads a 24 h total that includes every spend before it (src/serial.ts).
const SPENDING = new Set(["/x402/pay", "/bridge/raise", "/transfer", "/allowance/draw", "/defi/swap"]);
const spendLane = serial();
const srv = createServer((req, res) => void (SPENDING.has(req.url ?? "") ? spendLane(() => handle(req, res)) : handle(req, res)));

mkdirSync(dirname(SOCK), { recursive: true, mode: 0o700 });
if (existsSync(SOCK)) unlinkSync(SOCK);
const oldMask = process.umask(0o177);
srv.listen(SOCK, () => {
    process.umask(oldMask);
    chmodSync(SOCK, 0o600);
    console.log(`hedera-signerd: ${accountId} (${evm}) on ${cfg.network}, socket ${SOCK}, ledger topic ${topicId ?? "none"}`);
});
const stop = () => srv.close(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
