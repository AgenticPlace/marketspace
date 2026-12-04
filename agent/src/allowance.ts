// allowance.ts: the agent draws from its owner's HBAR allowance (HIP-336), within caps. New work, 2026-12-03.
//
// Why a draw, and not paying x402 straight from the allowance:
//   - "The allowance spender must pay the fee for the transaction" (docs.hedera.com llms-full.txt:30881).
//   - x402's default Hedera method has the facilitator pay the fee (scheme_exact_hedera.md:19, :61), which would make
//     the facilitator the spender. Its `transferExecutor` method (:214-) is the route for allowance-held funds, but
//     needs an executor contract the facilitator admits.
//   So signerd, as spender AND fee payer, moves HBAR from the owner to the agent itself (an approved transfer), in
//   small amounts, when the keyless server sees the float run low. x402 payments are then made from the float as
//   before, still under the per-payment and daily caps. The budget stays with the owner until it is needed, the
//   network caps it at the allowance, and the owner revokes it from their own wallet (docs/project/AGENT_ACCOUNTS.md §4).
//
// signerd adds its own limits on top of the network's: per draw, per 24 h, and a ceiling on the float after a draw.
// The transaction is inspected after signing, from its bytes: exactly two HBAR entries (owner -amount, approved;
// agent +amount), no tokens, no NFTs, and the agent as payer. Anything else is refused and never sent.
import { AccountId, Hbar, Transaction, TransferTransaction } from "@hiero-ledger/sdk";

export type AllowancePolicy = {
    owner: string; // the account that granted the allowance (0.0.N)
    maxPerDraw: bigint; // tinybars
    maxPerDay: bigint; // tinybars, rolling 24 h
    floatCeiling: bigint; // the agent's balance may not exceed this after a draw
    drawBelow: bigint; // the server asks for a draw when the balance is under this
    drawTo: bigint; // ... and asks for enough to bring it back to this
};

const whole = (v: unknown, name: string): bigint => {
    if (!/^[0-9]+$/.test(String(v ?? ""))) throw new Error(`policy.allowance.${name} must be a whole number of tinybars`);
    return BigInt(String(v));
};

/** policy.json "allowance" -> AllowancePolicy, or undefined while no owner is set (draws refused). */
export function allowancePolicyFrom(c: any): AllowancePolicy | undefined {
    if (!c || !c.owner) return undefined;
    if (!/^0\.0\.[0-9]+$/.test(String(c.owner))) throw new Error(`policy.allowance.owner ${c.owner} is not an account id 0.0.N`);
    const p = {
        owner: String(c.owner),
        maxPerDraw: whole(c.maxPerDrawTinybar, "maxPerDrawTinybar"),
        maxPerDay: whole(c.maxPerDayTinybar, "maxPerDayTinybar"),
        floatCeiling: whole(c.floatCeilingTinybar, "floatCeilingTinybar"),
        drawBelow: whole(c.drawBelowTinybar, "drawBelowTinybar"),
        drawTo: whole(c.drawToTinybar, "drawToTinybar"),
    };
    if (p.drawTo <= p.drawBelow) throw new Error("policy.allowance: drawToTinybar must be above drawBelowTinybar");
    if (p.drawTo > p.floatCeiling) throw new Error("policy.allowance: drawToTinybar must not exceed floatCeilingTinybar");
    return p;
}

/** Keyless (server side): how much to ask for, if anything. signerd checks again. */
export function decideDraw(balance: bigint | undefined, p: AllowancePolicy): { action: "hold" | "draw"; amount: bigint; reason: string } {
    if (balance === undefined) return { action: "hold", amount: 0n, reason: "balance unknown" };
    if (balance >= p.drawBelow) return { action: "hold", amount: 0n, reason: `balance ${balance} >= ${p.drawBelow}` };
    const want = p.drawTo - balance;
    const amount = want > p.maxPerDraw ? p.maxPerDraw : want;
    return { action: "draw", amount, reason: `balance ${balance} < ${p.drawBelow}: draw ${amount} toward ${p.drawTo}` };
}

/** signerd side, before anything is built. Throws with the reason. allowanceLeft: from the mirror node, if known. */
export function checkDraw(p: AllowancePolicy, amount: bigint, drawn24h: bigint, balance: bigint, allowanceLeft: bigint | null): void {
    if (amount <= 0n) throw new Error("allowance: amount must be positive");
    if (amount > p.maxPerDraw) throw new Error(`allowance: ${amount} exceeds the per-draw cap ${p.maxPerDraw}`);
    if (drawn24h + amount > p.maxPerDay) throw new Error(`allowance: ${drawn24h} drawn in 24 h + ${amount} exceeds the daily cap ${p.maxPerDay}`);
    if (balance + amount > p.floatCeiling) throw new Error(`allowance: balance ${balance} + ${amount} would exceed the float ceiling ${p.floatCeiling}`);
    if (allowanceLeft !== null && amount > allowanceLeft) throw new Error(`allowance: ${amount} is more than the ${allowanceLeft} left on ${p.owner}'s allowance`);
}

/** The approved transfer: owner -> agent. The agent must be the payer (operator) of the client that freezes it. */
export function buildDraw(owner: string, agent: string, amount: bigint): TransferTransaction {
    return new TransferTransaction()
        .addApprovedHbarTransfer(AccountId.fromString(owner), Hbar.fromTinybars((-amount).toString()))
        .addHbarTransfer(AccountId.fromString(agent), Hbar.fromTinybars(amount.toString()))
        .setTransactionMemo("allowance draw");
}

/** Decode the signed bytes and confirm they say exactly what was asked. Throws otherwise. */
export function inspectDraw(bytes: Uint8Array, owner: string, agent: string, amount: bigint): void {
    const tx = Transaction.fromBytes(bytes);
    if (!(tx instanceof TransferTransaction)) throw new Error("allowance guard: not a TransferTransaction");
    const payer = tx.transactionId?.accountId?.toString();
    if (payer !== agent) throw new Error(`allowance guard: payer ${payer} is not the agent ${agent} (the spender must pay the fee)`);
    if (tx.tokenTransfers.size > 0 || tx.nftTransfers.size > 0) throw new Error("allowance guard: token or NFT transfers present");
    const list = tx.hbarTransfersList;
    if (list.length !== 2) throw new Error(`allowance guard: ${list.length} HBAR entries, expected 2`);
    const o = list.find((t) => t.accountId.toString() === owner);
    const a = list.find((t) => t.accountId.toString() === agent);
    if (!o || !a) throw new Error("allowance guard: entries are not exactly owner and agent");
    if (!o.isApproved || o.amount.toTinybars().toString() !== (-amount).toString()) throw new Error("allowance guard: owner entry is not an approved debit of exactly the amount");
    if (a.isApproved || a.amount.toTinybars().toString() !== amount.toString()) throw new Error("allowance guard: agent entry is not a credit of exactly the amount");
}
