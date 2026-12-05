// treasury.ts: the agent's treasury decision, priced (keyless). It decides whether to sell hbarPAI for HBAR on
// SaucerSwap V2, how much, and why, from four live readings: its balances, the network's HBAR/USD exchange rate, a
// ladder of QuoterV2 quotes at real sizes, and what the swap itself costs in network fees.
//
// It never signs. A swap is a request to signerd, which quotes for itself, applies its own caps and floor, and refuses a
// quote that has fallen under the minimum this decision was made on.
//
// How it decides:
//   1. Urgency. 0 at the floor, 10000 at the critical balance, linear between. At or above the target it holds.
//   2. Fair value. hbarPAI is redeemable 1:1 for USDC on Base, so 1 hbarPAI is worth 1 USD of HBAR at the network rate.
//   3. All-in cost of each quoted size, in basis points of fair value: 1 - (quoted HBAR - network fees) / fair HBAR.
//      Small swaps are dominated by fees, large ones by price impact; the cost has a minimum between them.
//   4. Tolerance. Below the floor it is `calmCostBps` rising linearly with urgency to `urgentCostBps`. Between the floor
//      and the target the agent sells only at a premium: cost at or under -`opportunityPremiumBps`.
//   5. Size. It starts at the smallest size whose cost is within tolerance and steps up through the larger quotes
//      while the target is not reached and the added slice, priced on its own, is also within tolerance. So it stops
//      where the pool's depth thins out, and a size past the depth (more hbarPAI in, no more HBAR out) is never chosen.
//   6. Without the network rate it holds, except at full urgency, where sizes are judged against the pool's own spot
//      price and the urgent tolerance.
// Every check is returned with its numbers, so the ledger line can show why.

import type { ExchangeRate } from "./saucer/math.js";

export const HBARPAI_UNIT = 1_000_000n; // 6 decimals
const BPS = 10_000n;

export type Quote = { amountIn: bigint; amountOut: bigint }; // hbarPAI units in, tinybars out (QuoterV2)

export type TreasuryConfig = {
    floor: bigint; // tinybars: below this the agent wants HBAR
    target: bigint; // tinybars: where a refill aims, > floor
    critical: bigint; // tinybars: full urgency at or below this, < floor
    minSwap: bigint; // hbarPAI units: nothing smaller is considered
    reserve: bigint; // hbarPAI units the agent keeps back
    calmCostBps: number; // tolerated all-in cost at the floor
    urgentCostBps: number; // tolerated all-in cost at the critical balance, >= calmCostBps
    opportunityPremiumBps: number; // between floor and target: sell only this far above fair value, fees included
    bindBps: number; // the signer must quote at least expectOut less this, or it refuses and the agent decides again
};

export type TreasuryInput = {
    hbar: bigint; // tinybars held
    hbarPai: bigint; // hbarPAI units held
    fairTinybarPerHbarPai: bigint; // network rate; 0 when it could not be read
    spot?: Quote; // a small probe quote: the pool's price before impact
    quotes: Quote[]; // candidate sizes, each a real quote
    maxSwap: bigint; // the signer's per-swap cap, hbarPAI units
    dayRemaining: bigint; // what is left of the signer's 24 h cap, hbarPAI units
    feeTinybar: bigint; // network fees of one swap (allowance + router call)
    cfg: TreasuryConfig;
};

export type Check = { check: string; ok: boolean; detail: string };
export type Considered = { amountIn: bigint; amountOut: bigint; net: bigint; costBps: number | null; verdict: string };

export type TreasuryDecision = {
    action: "hold" | "swap";
    mode: "at-target" | "opportunity" | "refill";
    reason: string;
    urgencyBps: number;
    toleranceBps: number | null; // null when no size is judged (at target, or no reference price)
    reference: "network-rate" | "pool-spot" | "none";
    amountIn: bigint; // 0 on hold
    expectOut: bigint; // the quote at exactly amountIn
    minOut: bigint; // sent to signerd as the least its own quote may be
    costBps: number | null; // all-in cost of the chosen size
    remaining: bigint; // tinybars still missing to the target after this action
    limitedBy: string[]; // what kept the size down: "balance", "signer cap", "daily cap", "price", "depth"
    checks: Check[];
    considered: Considered[];
};

/** 1 hbarPAI = 1 USD = 100 cents; the network rate gives cents per HBAR. Returns tinybars per whole hbarPAI, rounded down. */
export function fairTinybarPerHbarPai(rate: ExchangeRate): bigint {
    if (!(rate.cent_equivalent > 0) || !(rate.hbar_equivalent > 0)) return 0n;
    return (100n * BigInt(rate.hbar_equivalent) * 100_000_000n) / BigInt(rate.cent_equivalent);
}

/** 0 at or above the floor, 10000 at or below critical, linear between. */
export function urgencyBps(hbar: bigint, floor: bigint, critical: bigint): number {
    if (hbar >= floor) return 0;
    if (hbar <= critical) return 10_000;
    return Number(((floor - hbar) * BPS) / (floor - critical));
}

/** 1 - (amountOut - fee) / fair, in basis points, rounded up (against the swap). Negative means better than fair. */
export function allInCostBps(q: Quote, perUnit: bigint, fee: bigint): number {
    const fair = (q.amountIn * perUnit) / HBARPAI_UNIT;
    if (fair <= 0n) throw new Error("treasury: no fair value for this size");
    const lost = (fair - (q.amountOut - fee)) * BPS;
    const up = lost >= 0n ? (lost + fair - 1n) / fair : -((-lost) / fair);
    return Number(up);
}

/**
 * The sizes to quote: `steps` evenly spaced amounts up to the least of the cap and one and a half times the estimate
 * from the spot price, plus the cap itself when the estimate is under it. Nothing below minSwap, no duplicates.
 */
export function probeSizes(p: { need: bigint; spot?: Quote; cap: bigint; minSwap: bigint; steps?: number }): bigint[] {
    const steps = BigInt(p.steps ?? 8);
    if (p.cap < p.minSwap || p.cap <= 0n) return [];
    let top = p.cap;
    if (p.spot && p.spot.amountOut > 0n && p.need > 0n) {
        const estimate = (p.need * p.spot.amountIn + p.spot.amountOut - 1n) / p.spot.amountOut;
        const wide = (estimate * 3n) / 2n;
        if (wide < top) top = wide;
    }
    if (top < p.minSwap) top = p.minSwap;
    const sizes = new Set<bigint>();
    for (let k = 1n; k <= steps; k++) {
        const s = (top * k) / steps;
        if (s >= p.minSwap) sizes.add(s);
    }
    sizes.add(top);
    if (top < p.cap) sizes.add(p.cap);
    return [...sizes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function validate(c: TreasuryConfig): void {
    if (!(c.critical >= 0n && c.critical < c.floor && c.floor < c.target)) throw new Error("treasury: need critical < floor < target");
    if (c.minSwap <= 0n || c.reserve < 0n) throw new Error("treasury: minSwap must be positive and reserve not negative");
    for (const [k, v, lo, hi] of [
        ["calmCostBps", c.calmCostBps, 0, 10_000],
        ["urgentCostBps", c.urgentCostBps, c.calmCostBps, 10_000],
        ["opportunityPremiumBps", c.opportunityPremiumBps, 0, 10_000],
        ["bindBps", c.bindBps, 0, 1_000],
    ] as const) {
        if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`treasury: ${k} must be a whole number from ${lo} to ${hi}`);
    }
}

const hold = (d: Omit<TreasuryDecision, "action" | "amountIn" | "expectOut" | "minOut" | "costBps">): TreasuryDecision => ({
    action: "hold", amountIn: 0n, expectOut: 0n, minOut: 0n, costBps: null, ...d,
});

export function decideTreasury(i: TreasuryInput): TreasuryDecision {
    const c = i.cfg;
    validate(c);
    if (i.hbar < 0n || i.hbarPai < 0n || i.feeTinybar < 0n || i.maxSwap < 0n || i.dayRemaining < 0n) throw new Error("treasury: negative input");
    const checks: Check[] = [];
    const urgency = urgencyBps(i.hbar, c.floor, c.critical);
    const missing = c.target > i.hbar ? c.target - i.hbar : 0n;

    if (i.hbar >= c.target) {
        checks.push({ check: "balance", ok: true, detail: `HBAR ${i.hbar} is at or above the target ${c.target}` });
        return hold({ mode: "at-target", reason: `hold: HBAR ${i.hbar} is at or above the target ${c.target}`, urgencyBps: 0, toleranceBps: null, reference: "none", remaining: 0n, limitedBy: [], checks, considered: [] });
    }
    const mode = i.hbar >= c.floor ? "opportunity" : "refill";
    checks.push({ check: "balance", ok: false, detail: mode === "refill" ? `HBAR ${i.hbar} is below the floor ${c.floor}; urgency ${urgency} of 10000` : `HBAR ${i.hbar} is between the floor ${c.floor} and the target ${c.target}: sell only at a premium` });

    // What the agent may put in: its balance less the reserve, the signer's per-swap cap, and what is left of the daily cap.
    const spendable = i.hbarPai > c.reserve ? i.hbarPai - c.reserve : 0n;
    let cap = spendable;
    const limitedBy: string[] = [];
    if (i.maxSwap < cap) cap = i.maxSwap;
    if (i.dayRemaining < cap) cap = i.dayRemaining;
    checks.push({ check: "funds", ok: cap >= c.minSwap, detail: `spendable ${spendable} (balance ${i.hbarPai} less reserve ${c.reserve}), signer cap ${i.maxSwap}, daily cap left ${i.dayRemaining}: at most ${cap}, minSwap ${c.minSwap}` });
    const capName = cap === spendable ? "balance" : cap === i.maxSwap ? "signer cap" : "daily cap";
    if (cap < c.minSwap) {
        return hold({ mode, reason: `hold: at most ${cap} hbarPAI units may be sold (limited by the ${capName}), under minSwap ${c.minSwap}`, urgencyBps: urgency, toleranceBps: null, reference: "none", remaining: missing, limitedBy: [capName], checks, considered: [] });
    }

    // The reference price: the network rate, or at full urgency the pool's own spot price.
    let reference: TreasuryDecision["reference"] = "none";
    let perUnit = 0n;
    if (i.fairTinybarPerHbarPai > 0n) {
        reference = "network-rate";
        perUnit = i.fairTinybarPerHbarPai;
    } else if (mode === "refill" && urgency >= 10_000 && i.spot && i.spot.amountIn > 0n && i.spot.amountOut > 0n) {
        reference = "pool-spot";
        perUnit = (i.spot.amountOut * HBARPAI_UNIT) / i.spot.amountIn;
    }
    checks.push({
        check: "reference price",
        ok: perUnit > 0n,
        detail: reference === "network-rate" ? `network rate: 1 hbarPAI (1 USD) = ${perUnit} tinybar` : reference === "pool-spot" ? `network rate unavailable at full urgency: judged against the pool's spot price, ${perUnit} tinybar per hbarPAI` : "network rate unavailable: no size can be judged",
    });
    if (perUnit <= 0n) {
        return hold({ mode, reason: "hold: the network exchange rate could not be read, and the balance is not critical", urgencyBps: urgency, toleranceBps: null, reference, remaining: missing, limitedBy: ["price"], checks, considered: [] });
    }
    if (i.spot && i.spot.amountIn > 0n && i.fairTinybarPerHbarPai > 0n) {
        const gap = allInCostBps(i.spot, i.fairTinybarPerHbarPai, 0n);
        checks.push({ check: "pool against the network rate", ok: true, detail: `the pool's spot price is ${gap >= 0 ? `${gap} bps under` : `${-gap} bps over`} fair value, before fees and impact` });
    }

    const tolerance = mode === "opportunity" ? -c.opportunityPremiumBps : c.calmCostBps + Math.floor(((c.urgentCostBps - c.calmCostBps) * urgency) / 10_000);

    // Judge each quoted size.
    const quotes = i.quotes.filter((q) => q.amountIn > 0n).sort((a, b) => (a.amountIn < b.amountIn ? -1 : a.amountIn > b.amountIn ? 1 : 0));
    const considered: Considered[] = [];
    const passing: { q: Quote; net: bigint; cost: number }[] = [];
    let deepest = 0n; // the most HBAR any smaller size returned
    let sawPrice = false, sawDepth = false;
    for (const q of quotes) {
        const net = q.amountOut - i.feeTinybar;
        let verdict = "ok";
        let cost: number | null = null;
        if (q.amountIn < c.minSwap) verdict = "under minSwap";
        else if (q.amountIn > cap) verdict = `over the ${capName}`;
        else if (q.amountOut <= 0n) verdict = "no quote";
        else if (q.amountOut <= deepest) (verdict = "past the pool's depth: more in, no more out"), (sawDepth = true);
        else {
            cost = allInCostBps(q, perUnit, i.feeTinybar);
            if (net <= 0n) (verdict = "fees exceed the proceeds"), (sawPrice = true);
            else if (cost > tolerance) (verdict = `cost ${cost} bps over tolerance ${tolerance}`), (sawPrice = true);
            else passing.push({ q, net, cost });
        }
        if (q.amountOut > deepest) deepest = q.amountOut;
        considered.push({ amountIn: q.amountIn, amountOut: q.amountOut, net, costBps: cost, verdict });
    }
    checks.push({ check: "quotes", ok: quotes.some((q) => q.amountOut > 0n), detail: quotes.length ? `${quotes.length} sizes quoted, ${passing.length} within tolerance ${tolerance} bps all-in` : "no quotes: the pool has no liquidity or the quoter could not be read" });

    if (!passing.length) {
        const best = considered.filter((x) => x.costBps !== null).sort((a, b) => a.costBps! - b.costBps!)[0];
        const why = !quotes.some((q) => q.amountOut > 0n)
            ? "no quote: the hbarPAI/HBAR pool has no liquidity"
            : best
              ? `the cheapest size (${best.amountIn} units) costs ${best.costBps} bps all-in, over the tolerance ${tolerance} bps at urgency ${urgency}`
              : "no quoted size is within the caps and the pool's depth";
        return hold({ mode, reason: `hold: ${why}`, urgencyBps: urgency, toleranceBps: tolerance, reference, remaining: missing, limitedBy: [sawPrice ? "price" : sawDepth ? "depth" : capName], checks, considered });
    }

    // Start at the smallest size within tolerance; step up while the target is unmet and the added slice is worth it.
    let pick = passing[0];
    let stoppedBy = "";
    for (const next of passing.slice(1)) {
        if (pick.net >= missing) break;
        const slice: Quote = { amountIn: next.q.amountIn - pick.q.amountIn, amountOut: next.q.amountOut - pick.q.amountOut };
        const sliceCost = allInCostBps(slice, perUnit, 0n);
        if (sliceCost > tolerance) {
            stoppedBy = "price";
            const row = considered.find((x) => x.amountIn === next.q.amountIn);
            if (row) row.verdict = `not taken: the added slice alone costs ${sliceCost} bps, over tolerance ${tolerance}`;
            break;
        }
        pick = next;
    }
    const remaining = pick.net >= missing ? 0n : missing - pick.net;
    if (remaining > 0n) {
        // Name what stopped a larger size: the slice price, a rejected larger quote, or the cap.
        const larger = considered.filter((x) => x.amountIn > pick.q.amountIn);
        if (stoppedBy || larger.some((x) => x.verdict.startsWith("cost") || x.verdict.startsWith("fees"))) limitedBy.push("price");
        else if (larger.some((x) => x.verdict.startsWith("past"))) limitedBy.push("depth");
        if (!limitedBy.length || larger.some((x) => x.verdict.startsWith("over the"))) limitedBy.push(capName);
    }
    const minOut = (pick.q.amountOut * BigInt(10_000 - c.bindBps)) / BPS;
    checks.push({ check: "size", ok: true, detail: `${pick.q.amountIn} units quoted at ${pick.q.amountOut} tinybar, ${pick.net} after fees of ${i.feeTinybar}; all-in cost ${pick.cost} bps against tolerance ${tolerance}` });
    const tail = remaining > 0n ? `; ${remaining} tinybar still missing (limited by ${limitedBy.join(", ")})` : "";
    return {
        action: "swap",
        mode,
        reason: `swap ${pick.q.amountIn} hbarPAI units for ${pick.q.amountOut} tinybar (${pick.net} after fees): HBAR ${i.hbar} ${mode === "refill" ? `is below the floor ${c.floor}, urgency ${urgency}` : `is under the target ${c.target} and the pool pays a premium`}, all-in cost ${pick.cost} bps within ${tolerance}${tail}`,
        urgencyBps: urgency,
        toleranceBps: tolerance,
        reference,
        amountIn: pick.q.amountIn,
        expectOut: pick.q.amountOut,
        minOut,
        costBps: pick.cost,
        remaining,
        limitedBy,
        checks,
        considered,
    };
}

/** The decision as one ledger line (JSON, well under the 1 KB the topic accepts per line). */
export function ledgerLine(d: TreasuryDecision, i: TreasuryInput, ts: number): Record<string, unknown> {
    return {
        v: 2,
        kind: "defi.decision",
        ts,
        action: d.action,
        mode: d.mode,
        hbar: i.hbar.toString(),
        hbarPai: i.hbarPai.toString(),
        fair: i.fairTinybarPerHbarPai.toString(),
        ref: d.reference,
        urgencyBps: d.urgencyBps,
        toleranceBps: d.toleranceBps,
        feeEst: i.feeTinybar.toString(),
        amountIn: d.amountIn.toString(),
        expectOut: d.expectOut.toString(),
        minOut: d.minOut.toString(),
        costBps: d.costBps,
        limitedBy: d.limitedBy,
        reason: d.reason.slice(0, 400),
    };
}
