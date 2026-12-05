// execute.ts: the swap sequence signerd runs, with its side effects injected (so tests can drive it without a key).
//   policy.check -> own quote -> floor -> build -> inspect the exact bytes -> approve exactly amountIn -> reserve -> execute
// Nothing the caller sends can lower the floor, change the route, or redirect the HBAR.
import { minOut as floorOf } from "./math.js";
import { buildSwapCall, inspectSwapCall, type SwapPolicy } from "./swap.js";

export type SwapDeps = {
    quote(amountIn: bigint): Promise<bigint>; // QuoterV2, read by signerd itself
    approve(amountIn: bigint): Promise<string>; // HTS allowance for the router, exactly amountIn; returns tx id
    execute(data: string): Promise<string>; // ContractExecuteTransaction on the router; returns tx id
    now(): number;
};

export type SwapResult = { amountIn: string; quoted: string; minOut: string; approveTx: string; transactionId: string; deadline: string };

export async function executeSwap(policy: SwapPolicy, agentEvm: string, amountInStr: string, deps: SwapDeps): Promise<SwapResult> {
    if (!/^[0-9]+$/.test(amountInStr)) throw new Error("swap: amountIn must be a whole number of hbarPAI units");
    const amountIn = BigInt(amountInStr);
    const c = policy.cfg;
    const now = deps.now();
    policy.check(amountIn, now);
    const quoted = await deps.quote(amountIn);
    const minOut = floorOf(quoted, c.maxSlippageBps);
    if (minOut <= 0n) throw new Error("swap: the quote is zero; no pool liquidity at this size");
    const deadline = BigInt(Math.floor(now / 1000) + Math.min(120, c.maxDeadlineSec));
    const want = { router: c.router, tokenIn: c.tokenIn, tokenOut: c.tokenOut, fee: c.fee, amountIn, minOut, recipient: agentEvm };
    const data = buildSwapCall({ ...want, deadline });
    inspectSwapCall(data, want, now, c.maxDeadlineSec); // the bytes about to be signed, decoded and checked
    const approveTx = await deps.approve(amountIn);
    policy.record({ ts: now, amountIn: amountIn.toString(), quoted: quoted.toString(), minOut: minOut.toString() });
    const transactionId = await deps.execute(data);
    return { amountIn: amountIn.toString(), quoted: quoted.toString(), minOut: minOut.toString(), approveTx, transactionId, deadline: deadline.toString() };
}
