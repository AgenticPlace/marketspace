// execute.ts: the swap sequence signerd runs, with its side effects injected (so tests can drive it without a key).
//   policy.check -> own quote -> oracle backstop -> floor -> build -> inspect the exact bytes -> approve exactly amountIn -> reserve -> execute
// Nothing the caller sends can lower the floor, change the route, or redirect the HBAR. The caller may send a minimum
// of its own (the least it decided to accept): signerd refuses when its quote is under it, and otherwise uses the
// higher of the two as the floor. With policy.maxOracleShortfallBps set, signerd also refuses a quote that far under
// the fair value it reads for itself (1 hbarPAI = 1 USD of HBAR at the network exchange rate).
import { minOut as floorOf } from "./math.js";
import { buildSwapCall, inspectSwapCall, type SwapPolicy } from "./swap.js";

export type SwapDeps = {
    quote(amountIn: bigint): Promise<bigint>; // QuoterV2, read by signerd itself
    approve(amountIn: bigint): Promise<string>; // HTS allowance for the router, exactly amountIn; returns tx id
    execute(data: string): Promise<string>; // ContractExecuteTransaction on the router; returns tx id
    now(): number;
    fairOut?(amountIn: bigint): Promise<bigint>; // tinybars amountIn is worth at the network rate, read by signerd itself
};

export type SwapOptions = { minOut?: string }; // the caller's own minimum, tinybars: it can raise the floor, never lower it

export type SwapResult = { amountIn: string; quoted: string; minOut: string; approveTx: string; transactionId: string; deadline: string };

export async function executeSwap(policy: SwapPolicy, agentEvm: string, amountInStr: string, deps: SwapDeps, opts: SwapOptions = {}): Promise<SwapResult> {
    if (!/^[0-9]+$/.test(amountInStr)) throw new Error("swap: amountIn must be a whole number of hbarPAI units");
    if (opts.minOut !== undefined && !/^[0-9]+$/.test(opts.minOut)) throw new Error("swap: minOut must be a whole number of tinybars");
    const callerMin = opts.minOut === undefined ? 0n : BigInt(opts.minOut);
    const amountIn = BigInt(amountInStr);
    const c = policy.cfg;
    const now = deps.now();
    policy.check(amountIn, now);
    const quoted = await deps.quote(amountIn);
    let minOut = floorOf(quoted, c.maxSlippageBps);
    if (minOut <= 0n) throw new Error("swap: the quote is zero; no pool liquidity at this size");
    if (c.maxOracleShortfallBps !== undefined) {
        if (!deps.fairOut) throw new Error("swap: the oracle backstop is set but no rate reader is wired");
        const fair = await deps.fairOut(amountIn);
        if (fair <= 0n) throw new Error("swap: the network exchange rate could not be read; refusing while the oracle backstop is set");
        const least = floorOf(fair, c.maxOracleShortfallBps);
        if (quoted < least) throw new Error(`swap: quote ${quoted} is under ${least}, the oracle backstop (fair value ${fair} less ${c.maxOracleShortfallBps} bps)`);
    }
    if (quoted < callerMin) throw new Error(`swap: quote ${quoted} is under the caller's minimum ${callerMin}; the pool moved since the decision`);
    if (callerMin > minOut) minOut = callerMin;
    const deadline = BigInt(Math.floor(now / 1000) + Math.min(120, c.maxDeadlineSec));
    const want = { router: c.router, tokenIn: c.tokenIn, tokenOut: c.tokenOut, fee: c.fee, amountIn, minOut, recipient: agentEvm };
    const data = buildSwapCall({ ...want, deadline });
    inspectSwapCall(data, want, now, c.maxDeadlineSec); // the bytes about to be signed, decoded and checked
    const approveTx = await deps.approve(amountIn);
    policy.record({ ts: now, amountIn: amountIn.toString(), quoted: quoted.toString(), minOut: minOut.toString() });
    const transactionId = await deps.execute(data);
    return { amountIn: amountIn.toString(), quoted: quoted.toString(), minOut: minOut.toString(), approveTx, transactionId, deadline: deadline.toString() };
}
