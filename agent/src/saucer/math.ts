// math.ts: price, tick and fee arithmetic for the hbarPAI/WHBAR pool (new work, 2026-12-03). BigInt where money moves.
//
// Units: tinycent = 1e-8 US cent (1 USD = 1e10 tinycents); tinybar = 1e-8 HBAR. SaucerSwap's own formula
// (developers/v1/liquidity/pool-creation-fee.md): tinybar = tinycent / (cent_equivalent / hbar_equivalent).

export type ExchangeRate = { cent_equivalent: number; hbar_equivalent: number };

/** Fee in tinycents -> tinybars at the network exchange rate, rounded up (never underpay). */
export function tinycentToTinybar(tinycent: bigint, rate: ExchangeRate): bigint {
    const num = tinycent * BigInt(rate.hbar_equivalent);
    const den = BigInt(rate.cent_equivalent);
    return (num + den - 1n) / den;
}

/** Integer square root (floor). */
export function isqrt(n: bigint): bigint {
    if (n < 0n) throw new Error("isqrt: negative");
    if (n < 2n) return n;
    let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
    for (;;) {
        const y = (x + n / x) >> 1n;
        if (y >= x) return x;
        x = y;
    }
}

const Q96 = 1n << 96n;
const Q192 = 1n << 192n;

/** sqrtPriceX96 for a raw price of token1 per token0 given as num/den (smallest units). */
export function sqrtPriceX96(num: bigint, den: bigint): bigint {
    if (num <= 0n || den <= 0n) throw new Error("price must be positive");
    return isqrt((num * Q192) / den);
}

/**
 * The seed price: 1 hbarPAI = 1 USD (hbarPAI is USDC-backed 1:1 through the CreditWell), and HBAR at the network's own
 * exchange rate from the mirror node. Returns the raw price token1/token0 as a fraction, for the pool's token order.
 *   1 HBAR = cent_eq / hbar_eq cents = (cent_eq / hbar_eq) / 100 hbarPAI.
 *   raw (hbarPAI units per WHBAR unit) = (cent_eq / (hbar_eq * 100)) * 1e6 / 1e8 = cent_eq / (hbar_eq * 1e4).
 */
export function seedPriceRaw(rate: ExchangeRate, hbarPaiIsToken0: boolean): { num: bigint; den: bigint } {
    const c = BigInt(rate.cent_equivalent);
    const h = BigInt(rate.hbar_equivalent) * 10_000n;
    return hbarPaiIsToken0 ? { num: h, den: c } : { num: c, den: h };
}

export const MIN_TICK = -887272;
export const MAX_TICK = 887272;

export function tickAtPrice(price: number): number {
    return Math.floor(Math.log(price) / Math.log(1.0001));
}

export function alignTick(tick: number, spacing: number, dir: "down" | "up"): number {
    const a = dir === "down" ? Math.floor(tick / spacing) * spacing : Math.ceil(tick / spacing) * spacing;
    const lo = Math.ceil(MIN_TICK / spacing) * spacing;
    const hi = Math.floor(MAX_TICK / spacing) * spacing;
    return Math.min(hi, Math.max(lo, a));
}

/** A range of +/- pct around the raw price, aligned outward to the tick spacing. pct >= 100 means full range. */
export function rangeTicks(priceRaw: number, pct: number, spacing: number): { lower: number; upper: number } {
    if (pct >= 100) return { lower: alignTick(MIN_TICK, spacing, "up"), upper: alignTick(MAX_TICK, spacing, "down") };
    return {
        lower: alignTick(tickAtPrice(priceRaw * (1 - pct / 100)), spacing, "down"),
        upper: alignTick(tickAtPrice(priceRaw * (1 + pct / 100)), spacing, "up"),
    };
}

/**
 * Token0 needed alongside amount1 for an in-range position (Uniswap v3 liquidity formulas, floating point: used to
 * size the deposit; the position manager computes the exact amounts, and refundETH returns any unused HBAR).
 *   L = amount1 / (sqrtP - sqrtPa);  amount0 = L * (sqrtPb - sqrtP) / (sqrtP * sqrtPb)
 */
export function amount0ForAmount1(amount1: number, priceRaw: number, lowerTick: number, upperTick: number): number {
    const sp = Math.sqrt(priceRaw);
    const sa = Math.sqrt(1.0001 ** lowerTick);
    const sb = Math.sqrt(1.0001 ** upperTick);
    if (!(sa < sp && sp < sb)) throw new Error("price outside the range");
    const L = amount1 / (sp - sa);
    return (L * (sb - sp)) / (sp * sb);
}

/** Slippage floor: amount * (10000 - bps) / 10000, rounded down. */
export function minOut(amount: bigint, bps: number): bigint {
    if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new Error("bps out of range");
    return (amount * BigInt(10_000 - bps)) / 10_000n;
}

/** Token1 needed alongside amount0 (the mirror case: when hbarPAI sorts as token0). L = a0*sP*sB/(sB-sP); a1 = L*(sP-sA) */
export function amount1ForAmount0(amount0: number, priceRaw: number, lowerTick: number, upperTick: number): number {
    const sp = Math.sqrt(priceRaw);
    const sa = Math.sqrt(1.0001 ** lowerTick);
    const sb = Math.sqrt(1.0001 ** upperTick);
    if (!(sa < sp && sp < sb)) throw new Error("price outside the range");
    const L = (amount0 * sp * sb) / (sb - sp);
    return L * (sp - sa);
}
