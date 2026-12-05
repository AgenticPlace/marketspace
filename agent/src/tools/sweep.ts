// sweep.ts: run the treasury decision once (keyless). New work, 2026-12-03.
//
//   AGENT_ADDRESS=0x8004... node --import tsx src/tools/sweep.ts            decide and print (no signing)
//   AGENT_ADDRESS=0x8004... node --import tsx src/tools/sweep.ts --execute  ask signerd to swap, then log to HCS
//
// Reads balances from the mirror node and a quote from QuoterV2; thresholds come from agent/sweep.json.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TokenId } from "@hiero-ledger/sdk";
import { decideSweep } from "../defi.js";
import { accountInfo, quoteExactInput, tokenBalance } from "../saucer/rpc.js";
import { SAUCER_TESTNET as S } from "../saucer/config.js";
import { uds } from "../uds.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..", "..");
const ROOT = join(AGENT_DIR, "..");
const policy = JSON.parse(readFileSync(process.env.AGENT_POLICY ?? join(AGENT_DIR, "policy.json"), "utf8"));
const sweep = JSON.parse(readFileSync(process.env.AGENT_SWEEP ?? join(AGENT_DIR, "sweep.json"), "utf8"));
const SOCK = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
const evm = process.env.AGENT_ADDRESS;
if (!evm) throw new Error("set AGENT_ADDRESS (the agent's EVM address)");
if (!policy.defi?.tokenIn) throw new Error("policy.defi.tokenIn is empty: set hbarPAI's HTS token id after hbarPAI.init()");

const toEvm = (id: string) => "0x" + TokenId.fromString(id).toSolidityAddress();
const acct = await accountInfo(S.mirror, evm);
if (!acct) throw new Error(`no Hedera account for ${evm}: fund it first`);
const hbarPai = (await tokenBalance(S.mirror, acct.account, policy.defi.tokenIn)) ?? 0n;
let tinybarPerHbarPai = 0n;
try {
    tinybarPerHbarPai = await quoteExactInput(S.rpc, toEvm(policy.defi.quoter), [toEvm(policy.defi.tokenIn), toEvm(policy.defi.tokenOut)], [Number(policy.defi.fee)], 1_000_000n);
} catch (e) {
    console.error(`quote failed (treated as no liquidity): ${(e as Error).message}`);
}
const decision = decideSweep({
    hbar: acct.balance,
    hbarPai,
    tinybarPerHbarPai,
    floor: BigInt(sweep.floorTinybar),
    target: BigInt(sweep.targetTinybar),
    minSwap: BigInt(sweep.minSwapUnits),
    maxSwap: BigInt(policy.defi.maxInPerSwap),
});
console.log(JSON.stringify({ account: acct.account, hbar: acct.balance.toString(), hbarPai: hbarPai.toString(), tinybarPerHbarPai: tinybarPerHbarPai.toString(), decision }, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));

if (process.argv.includes("--execute")) {
    let line: Record<string, unknown> = { kind: "defi.decision", ts: Date.now(), action: decision.action, reason: decision.reason, quote1hbarPAI: tinybarPerHbarPai.toString() };
    if (decision.action === "swap") {
        const r = await uds(SOCK, "POST", "/defi/swap", { amountIn: decision.amountIn.toString() });
        if (r.status !== 200) throw new Error(`signerd refused: ${JSON.stringify(r.json)}`);
        line = { ...line, kind: "defi.swap", ...r.json };
        console.log("swap:", r.json);
    }
    const h = await uds(SOCK, "POST", "/hcs/submit", { line: JSON.stringify(line) });
    console.log("ledger:", h.status, h.json);
}
