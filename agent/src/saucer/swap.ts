// swap.ts: hbarPAI -> HBAR on SaucerSwap V2: build the call, inspect it, and the swap policy (new work, 2026-12-03).
//
// Shape (docs.saucerswap.finance/developers/v2/swap/swap-tokens-for-hbar.md):
//   router.multicall([ exactInput({path: hbarPAI‖fee‖WHBAR, recipient: ROUTER, deadline, amountIn, amountOutMinimum}),
//                      unwrapWHBAR(amountOutMinimum, agent) ])
// The router must be the exactInput recipient so unwrapWHBAR can turn the WHBAR into HBAR for the agent.
// signerd builds this, then inspectSwapCall() decodes the bytes it is about to sign and refuses anything else.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { decodeExactInput, decodeMulticall, decodePath, decodeUnwrap, encodeCall, encodePath, EXACT_INPUT, SEL, t } from "./abi.js";

export type SwapPolicyConfig = {
    router: string; // EVM address of the SwapRouter
    tokenIn: string; // EVM address of hbarPAI's HTS token
    tokenOut: string; // EVM address of the WHBAR token (paths use the token, not the wrapper contract)
    fee: number; // pool fee tier
    maxInPerSwap: bigint; // hbarPAI smallest units (6 dp)
    maxInPerDay: bigint; // rolling 24 h
    maxSlippageBps: number; // floor = signerd's own quote less this
    maxDeadlineSec: number;
    maxOracleShortfallBps?: number; // optional backstop: refuse a quote this far under fair value at the network rate
};

export type SwapRecord = { ts: number; amountIn: string; quoted: string; minOut: string; tx?: string };

const lc = (a: string) => a.toLowerCase();

export function buildSwapCall(p: {
    router: string; tokenIn: string; tokenOut: string; fee: number; amountIn: bigint; minOut: bigint; recipient: string; deadline: bigint;
}): string {
    const swap = encodeCall(SEL.exactInput, [EXACT_INPUT], [[encodePath([p.tokenIn, p.tokenOut], [p.fee]), p.router, p.deadline, p.amountIn, p.minOut]]);
    const unwrap = encodeCall(SEL.unwrapWHBAR, [t.uint, t.address], [p.minOut, p.recipient]);
    return encodeCall(SEL.multicall, [t.array(t.bytes)], [[swap, unwrap]]);
}

/** Throws unless `data` is exactly [exactInput(tokenIn->tokenOut, recipient router), unwrapWHBAR(-> agent)] as expected. */
export function inspectSwapCall(
    data: string,
    want: { router: string; tokenIn: string; tokenOut: string; fee: number; amountIn: bigint; minOut: bigint; recipient: string },
    now: number,
    maxDeadlineSec: number,
): void {
    const calls = decodeMulticall(data);
    if (calls.length !== 2) throw new Error(`guard: ${calls.length} calls, expected 2`);
    const ei = decodeExactInput(calls[0]);
    const path = decodePath(ei.path);
    if (path.tokens.length !== 2 || lc(path.tokens[0]) !== lc(want.tokenIn) || lc(path.tokens[1]) !== lc(want.tokenOut) || path.fees[0] !== want.fee) {
        throw new Error("guard: path is not tokenIn -> tokenOut at the policy fee");
    }
    if (lc(ei.recipient) !== lc(want.router)) throw new Error("guard: exactInput recipient must be the router");
    if (ei.amountIn !== want.amountIn) throw new Error("guard: amountIn differs");
    if (ei.amountOutMinimum !== want.minOut) throw new Error("guard: amountOutMinimum differs from the policy floor");
    const sec = BigInt(Math.floor(now / 1000));
    if (ei.deadline < sec || ei.deadline > sec + BigInt(maxDeadlineSec)) throw new Error("guard: deadline out of window");
    const uw = decodeUnwrap(calls[1]);
    if (lc(uw.recipient) !== lc(want.recipient)) throw new Error("guard: HBAR must go to the agent");
    if (uw.amountMinimum !== want.minOut) throw new Error("guard: unwrap minimum differs");
}

export class SwapPolicy {
    private records: SwapRecord[] = [];

    constructor(readonly cfg: SwapPolicyConfig, private readonly path?: string) {
        if (!Number.isInteger(cfg.maxSlippageBps) || cfg.maxSlippageBps < 0 || cfg.maxSlippageBps > 1_000) {
            throw new Error("swap policy: maxSlippageBps must be 0..1000");
        }
        const o = cfg.maxOracleShortfallBps;
        if (o !== undefined && (!Number.isInteger(o) || o < 0 || o > 10_000)) throw new Error("swap policy: maxOracleShortfallBps must be 0..10000");
        if (path && existsSync(path)) {
            for (const line of readFileSync(path, "utf8").split("\n")) if (line.trim()) this.records.push(JSON.parse(line));
        }
    }

    swappedLast24h(now = Date.now()): bigint {
        return this.records.filter((r) => now - r.ts < 86_400_000).reduce((a, r) => a + BigInt(r.amountIn), 0n);
    }

    check(amountIn: bigint, now = Date.now()): void {
        if (amountIn <= 0n) throw new Error("swap policy: amountIn must be positive");
        if (amountIn > this.cfg.maxInPerSwap) throw new Error(`swap policy: ${amountIn} exceeds the per-swap cap ${this.cfg.maxInPerSwap}`);
        const done = this.swappedLast24h(now);
        if (done + amountIn > this.cfg.maxInPerDay) throw new Error(`swap policy: ${done} swapped in 24 h + ${amountIn} exceeds the daily cap ${this.cfg.maxInPerDay}`);
    }

    /** Reserve at signing time: a signed swap may settle even if the caller never hears back. */
    record(r: SwapRecord): void {
        this.records.push(r);
        if (this.path) {
            mkdirSync(dirname(this.path), { recursive: true });
            appendFileSync(this.path, JSON.stringify(r) + "\n", { mode: 0o600 });
        }
    }
}
