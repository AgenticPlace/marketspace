// pool-exit.ts: withdraw a whole SaucerSwap V2 liquidity position and collect what it holds, with WHBAR paid out as HBAR.
// New work, 2026-12-05. For a position the agent owns, such as the one in a pool that a redeployment left behind.
//
//   dry run (default, no key):  node --import tsx src/tools/pool-exit.ts --sn 524 --agent 0x..   (simulates with eth_call)
//   execute (signs, testnet):   vault/.venv/bin/python vault/agentvault.py run-with-key --agent agent-8004 -- \
//                                 node --import tsx src/tools/pool-exit.ts --sn 524 --execute
//
// One call, as SaucerSwap's "Decreasing liquidity (V2)" page gives it:
//   positionManager.multicall([decreaseLiquidity((sn, all, 0, 0, deadline)), collect((sn, agent, max, max)), unwrapWHBAR(0, agent)])
// Measured 2026-12-05 (position 524): collect paid the WHBAR to the agent as the WHBAR token, and unwrapWHBAR in the same
// call had nothing left to unwrap. So after the exit this tool unwraps what the agent holds: an HTS allowance for exactly
// that amount to the WHBAR contract, then WHBAR.withdraw(amount). --unwrap-only does just that step. The call used 927,142 gas.
// The minimums are 0: the pool is the agent's own and holds nobody else's liquidity. The position NFT is kept, not burned.
import { AccountAllowanceApproveTransaction, AccountId, Client, ContractExecuteTransaction, ContractId, Status, TokenId } from "@hiero-ledger/sdk";
import { encodeCall, t } from "../saucer/abi.js";
import { SAUCER_TESTNET as S } from "../saucer/config.js";
import { ethCall, tokenBalance } from "../saucer/rpc.js";

const arg = (name: string, dflt?: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : dflt;
};
const sn = BigInt(arg("sn") ?? (() => { throw new Error("--sn <position serial number>"); })());
const execute = process.argv.includes("--execute");
const evm = (process.env.AGENT_ADDRESS ?? arg("agent"))?.toLowerCase();
if (!evm) throw new Error("set AGENT_ADDRESS or --agent 0x..");
const GAS = Number(arg("gas", "900000")); // the docs suggest 300,000, which is too little here; Hedera charges for the gas used

const SEL = { multicall: "ac9650d8", positions: "99fbab88", decreaseLiquidity: "0c49ccbe", collect: "fc6f7865", unwrapWHBAR: "5fb043af" };
const word = (hex: string, i: number) => BigInt("0x" + hex.slice(2 + 64 * i, 66 + 64 * i));

// positions(sn) returns token0, token1, fee, tickLower, tickUpper, liquidity, then fee growth and tokens owed (read on chain)
const unwrapOnly = process.argv.includes("--unwrap-only");
const pos = await ethCall(S.rpc, S.positionManager.evm, encodeCall(SEL.positions, [t.uint], [sn]));
const token0 = "0x" + pos.slice(26, 66), token1 = "0x" + pos.slice(90, 130), liquidity = word(pos, 5);
const MAX128 = (1n << 128n) - 1n;
const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
const calls = [
    ...(liquidity > 0n ? [encodeCall(SEL.decreaseLiquidity, [t.tuple(t.uint, t.uint, t.uint, t.uint, t.uint)], [[sn, liquidity, 0n, 0n, deadline]])] : []),
    encodeCall(SEL.collect, [t.tuple(t.uint, t.address, t.uint, t.uint)], [[sn, evm, MAX128, MAX128]]),
    encodeCall(SEL.unwrapWHBAR, [t.uint, t.address], [0n, evm]),
];
const data = encodeCall(SEL.multicall, [t.array(t.bytes)], [calls]);
console.log(JSON.stringify({ position: sn.toString(), token0, token1, liquidity: liquidity.toString(), steps: calls.length, gas: GAS }));

if (!unwrapOnly) try {
    const ret = await ethCall(S.rpc, S.positionManager.evm, data, evm, 0n, GAS);
    // multicall returns bytes[]; decreaseLiquidity's two words are the amounts taken out of the pool
    if (liquidity > 0n) {
        const off = 2 + 64 * (2 + calls.length); // past the array offset, its length and the element offsets
        const body = ret.slice(off);
        console.log(`simulate: ok. decreaseLiquidity returns amount0 ${BigInt("0x" + body.slice(64, 128))}, amount1 ${BigInt("0x" + body.slice(128, 192))}`);
    } else console.log("simulate: ok (no liquidity left; collects what is owed)");
} catch (e) {
    console.log(`simulate: FAILED ${(e as Error).message}`);
    process.exit(1);
}
if (!execute) {
    console.log("dry run: nothing signed. Add --execute (under the vault key pipe) to send.");
    process.exit(0);
}

const { readKeyFromVaultPipe, resolveAccountId } = await import("../keyed.js");
const key = readKeyFromVaultPipe();
const accountId = await resolveAccountId(evm, S.mirror);
const client = Client.forTestnet().setOperator(AccountId.fromString(accountId), key);
const send = async (label: string, tx: ContractExecuteTransaction | AccountAllowanceApproveTransaction) => {
    const r = await tx.execute(client);
    const rc = await r.getReceipt(client);
    if (rc.status !== Status.Success) throw new Error(`${label}: ${rc.status}`);
    console.log(`${label}: ${r.transactionId.toString()}`);
};
if (!unwrapOnly) await send("exit", new ContractExecuteTransaction().setContractId(ContractId.fromString(S.positionManager.id)).setGas(GAS)
    .setFunctionParameters(Buffer.from(data.slice(2), "hex")));
await new Promise((r) => setTimeout(r, 6000)); // let the mirror node see the exit
const whbar = (await tokenBalance(S.mirror, accountId, S.whbarToken.id)) ?? 0n;
if (whbar > 0n) {
    await send("allowance", new AccountAllowanceApproveTransaction().approveTokenAllowance(TokenId.fromString(S.whbarToken.id), AccountId.fromString(accountId), ContractId.fromString(S.whbarContract.id), whbar));
    await send(`unwrap ${whbar} WHBAR units`, new ContractExecuteTransaction().setContractId(ContractId.fromString(S.whbarContract.id)).setGas(400_000)
        .setFunctionParameters(Buffer.from(encodeCall("2e1a7d4d", [t.uint], [whbar]).slice(2), "hex"))); // withdraw(uint256)
} else console.log("unwrap: the agent holds no WHBAR");
client.close();
