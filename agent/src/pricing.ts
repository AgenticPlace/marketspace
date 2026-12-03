// pricing.ts: adaptive prices and the spending mode, from the agent's own HBAR balance. Pure. New work, 2026-12-03.
//   balance >= floor          -> "normal":   list prices (market.json)
//   min <= balance < floor    -> "raised":   prices x (1 + raiseBps/10000), on every rail
//   balance < min             -> "conserve": raised prices, and discretionary spending (buys, paid inference) pauses
// Selling never stops: revenue is how the agent recovers. The signer's caps apply in every mode.

export type PricingConfig = { floorTinybar: string; minTinybar: string; raiseBps: number; refreshSec?: number };
export type Mode = "normal" | "raised" | "conserve";

export function modeFor(balanceTinybar: bigint | undefined, cfg?: PricingConfig): Mode {
    if (!cfg || balanceTinybar === undefined) return "normal"; // unknown balance: list prices, no pause
    const floor = BigInt(cfg.floorTinybar), min = BigInt(cfg.minTinybar);
    if (min > floor) throw new Error("pricing: minTinybar must not exceed floorTinybar");
    if (balanceTinybar < min) return "conserve";
    if (balanceTinybar < floor) return "raised";
    return "normal";
}

/** Price in smallest units for a mode; rounds up so a raise is never lost to rounding. */
export function priceFor(listUnits: string, mode: Mode, cfg?: PricingConfig): string {
    const p = BigInt(listUnits);
    if (mode === "normal" || !cfg) return p.toString();
    if (!Number.isInteger(cfg.raiseBps) || cfg.raiseBps < 0 || cfg.raiseBps > 50_000) throw new Error("pricing: raiseBps must be 0..50000");
    return ((p * BigInt(10_000 + cfg.raiseBps) + 9_999n) / 10_000n).toString();
}

/** Caches the balance for refreshSec; reads through `read` (the mirror node in the server, a fake in tests). */
export class BalanceWatch {
    private at = 0;
    private value: bigint | undefined;
    constructor(private read: () => Promise<bigint>, private refreshSec = 60, private now = () => Date.now()) {}
    async balance(): Promise<bigint | undefined> {
        if (this.now() - this.at > this.refreshSec * 1000) {
            try {
                this.value = await this.read();
                this.at = this.now();
            } catch {
                /* keep the last known balance; unknown stays undefined (= normal) */
            }
        }
        return this.value;
    }
}
