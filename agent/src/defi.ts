// defi.ts: the agent's treasury decision (keyless). New work, 2026-12-03.
//
// The agent earns USDC on Base (x402), turns it into PAI in the CreditWell, bridges it to Hedera as hbarPAI, and pays for
// its own inputs in HBAR. This decides when to turn hbarPAI into HBAR on SaucerSwap. It never signs: a swap is a request
// to signerd, which re-quotes, applies its own caps and slippage floor, and may refuse.
//
// The rule (README, "Decision logic"):
//   - hold while the HBAR balance is at or above `floor`;
//   - below it, swap enough hbarPAI to bring HBAR back to `target`, sized from a live QuoterV2 quote of 1 hbarPAI,
//   - never more than the agent holds or `maxSwap`, and never less than `minSwap` (dust isn't worth the fees);
//   - no quote (no liquidity) means hold.

export type SweepInput = {
    hbar: bigint; // tinybars held
    hbarPai: bigint; // hbarPAI smallest units held (6 dp)
    tinybarPerHbarPai: bigint; // quote for 1 hbarPAI (1_000_000 units) -> tinybars
    floor: bigint; // tinybars
    target: bigint; // tinybars, > floor
    minSwap: bigint; // hbarPAI units
    maxSwap: bigint; // hbarPAI units
};

export type SweepDecision =
    | { action: "hold"; reason: string }
    | { action: "swap"; amountIn: bigint; expectOut: bigint; reason: string };

const HBARPAI_UNIT = 1_000_000n;

export function decideSweep(i: SweepInput): SweepDecision {
    if (i.target <= i.floor) throw new Error("sweep: target must be above floor");
    if (i.hbar >= i.floor) return { action: "hold", reason: `HBAR ${i.hbar} is at or above the floor ${i.floor}` };
    if (i.tinybarPerHbarPai <= 0n) return { action: "hold", reason: "no quote: the hbarPAI/HBAR pool has no liquidity" };
    const need = i.target - i.hbar;
    let amountIn = (need * HBARPAI_UNIT + i.tinybarPerHbarPai - 1n) / i.tinybarPerHbarPai; // round up
    const capped = [amountIn > i.maxSwap ? "maxSwap" : "", amountIn > i.hbarPai ? "balance" : ""].filter(Boolean);
    if (amountIn > i.maxSwap) amountIn = i.maxSwap;
    if (amountIn > i.hbarPai) amountIn = i.hbarPai;
    if (amountIn < i.minSwap) {
        return { action: "hold", reason: `HBAR ${i.hbar} is below the floor, but ${amountIn} hbarPAI units is under minSwap ${i.minSwap}` };
    }
    const expectOut = (amountIn * i.tinybarPerHbarPai) / HBARPAI_UNIT;
    return {
        action: "swap",
        amountIn,
        expectOut,
        reason: `HBAR ${i.hbar} < floor ${i.floor}: swap ${amountIn} hbarPAI units for ~${expectOut} tinybar toward target ${i.target}${capped.length ? ` (capped by ${capped.join(", ")})` : ""}`,
    };
}
