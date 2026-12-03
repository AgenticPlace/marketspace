// Who a ledger line's money came from. The Most Profitable Agent rules count revenue only from counterparties other
// than the builder, so a settled x402 payment from one of the builder's own accounts is booked as kind "test", never
// "earn". The list lives in market.json `builderAccounts` (Hedera ids "0.0.x" and EVM addresses, any case), and the
// /markets/ page applies the same rule from its own config, so the public books do not depend on the server alone.
export type EarnKind = "earn" | "test";

export function normalizeAccount(a: string): string {
    const s = a.trim();
    return /^0x[0-9a-fA-F]{40}$/.test(s) ? s.toLowerCase() : s;
}

export function earnKind(payer: string | undefined, builders: readonly string[] | undefined): EarnKind {
    if (!payer || !builders?.length) return "earn";
    const p = normalizeAccount(payer);
    return builders.some((b) => normalizeAccount(b) === p) ? "test" : "earn";
}
