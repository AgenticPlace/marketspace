// unichain-status.ts: where an Ethereum Sepolia <-> Unichain Sepolia canonical-bridge crossing stands. Read-only.
// New work, 2026-12-03. Uses viem's OP Stack actions (viem/op-stack) and the bridge contracts from viem's
// unichainSepolia chain definition (portal 0x0d83…51bD, L1StandardBridge 0xea58…4Ce2, DisputeGameFactory 0xeff7…394b,
// each checked with eth_getCode and OTHER_BRIDGE/disputeGameFactory reads).
//
//   npx tsx src/tools/unichain-status.ts deposit <L1 tx hash>      → the L2 deposit tx it became, and whether it landed
//   npx tsx src/tools/unichain-status.ts withdraw <L2 tx hash>     → waiting-to-prove | ready-to-prove | waiting-to-finalize | ready-to-finalize | finalized
import { createPublicClient, http, formatEther, type Hash } from "viem";
import { sepolia, unichainSepolia } from "viem/chains";
import { getL2TransactionHashes, publicActionsL1, publicActionsL2 } from "viem/op-stack";

const l1 = createPublicClient({ chain: sepolia, transport: http(process.env.L1_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com") }).extend(publicActionsL1());
const l2 = createPublicClient({ chain: unichainSepolia, transport: http(process.env.L2_RPC ?? "https://sepolia.unichain.org") }).extend(publicActionsL2());

export async function depositStatus(l1Hash: Hash) {
    const r1 = await l1.getTransactionReceipt({ hash: l1Hash });
    const [l2Hash] = getL2TransactionHashes(r1);
    if (!l2Hash) return { l1Hash, l1Status: r1.status, error: "no TransactionDeposited log" };
    const r2 = await l2.getTransactionReceipt({ hash: l2Hash }).catch(() => null);
    return { l1Hash, l1Block: Number(r1.blockNumber), l1Status: r1.status, l2Hash, landed: !!r2, l2Status: r2?.status ?? "pending", l2Block: r2 ? Number(r2.blockNumber) : null };
}
export async function withdrawalStatus(l2Hash: Hash) {
    const r2 = await l2.getTransactionReceipt({ hash: l2Hash });
    const status = await l1.getWithdrawalStatus({ receipt: r2, targetChain: unichainSepolia });
    const out: Record<string, unknown> = { l2Hash, l2Block: Number(r2.blockNumber), status };
    if (status === "waiting-to-prove") {
        const t = await l1.getTimeToProve({ receipt: r2, targetChain: unichainSepolia }).catch((e) => ({ error: String(e?.shortMessage ?? e) }));
        out.timeToProve = "seconds" in (t as any) ? { seconds: (t as any).seconds, at: new Date((t as any).timestamp ?? Date.now() + (t as any).seconds * 1000).toISOString() } : t;
    }
    return out;
}
const [cmd, hash] = process.argv.slice(2);
if (cmd === "deposit" || cmd === "withdraw") {
    const out = cmd === "deposit" ? await depositStatus(hash as Hash) : await withdrawalStatus(hash as Hash);
    const me = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
    console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? v.toString() : v), 1));
    console.log(`agent-8004 balances: Sepolia ${formatEther(await l1.getBalance({ address: me }))} ETH, Unichain Sepolia ${formatEther(await l2.getBalance({ address: me }))} ETH`);
}
