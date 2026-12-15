// txid-rail.ts: the hedera-txid fallback rail. New work, 2026-12-14, adapted from coach-hedera-ens (server.mjs).
//
// The exact scheme (rails.ts) needs a facilitator to co-sign and submit the buyer's transaction. This rail needs none:
// the buyer sends an ordinary HBAR transfer from any wallet, then proves it with the transaction id. The public mirror
// node is the only judge. It is a fallback, for a buyer without an x402 client or when no facilitator settles Hedera.
//
// The 402 for a product carries the terms in the `x-hedera-txid` header (termsFor). The buyer:
//   1. picks a random secret (32 to 128 characters of A-Z a-z 0-9 _ -) and keeps it,
//   2. sends at least `amount` tinybars to `payTo` from its own account, with memo `x402:<sha256(secret) in hex>`,
//   3. retries the request with headers  x-payment-txid: <transaction id>  and  x-payment-secret: <secret>.
//
// Why the memo: a transaction id is public on the mirror node the moment it lands. Without a commitment, anyone
// watching the agent's account could spend a buyer's payment before the buyer does. The memo shows only the hash; the
// secret goes to this server alone. The memo also stops an unrelated transfer to the agent from being claimed.
//
// What is checked (verifyTxidPayment): the transaction is a CRYPTOTRANSFER that succeeded, is not scheduled and not a
// child, landed within maxAgeSec, carries the memo, moves at least the price in HBAR to payTo, and the account that
// started it (the transaction id's account) is the one whose HBAR paid for it. That last rule refuses transfers
// paid out of an allowance and refuses exact-scheme settlements (their id names the facilitator, which pays only the
// fee), so a payment already used on the exact rail can never be used again here. A payment from payTo itself is
// refused. Each id buys one call: TxidBook keeps them across restarts.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export const TXID_SCHEME = "hedera-txid";
export const MEMO_PREFIX = "x402:";

export type TxidRailConfig = { enabled: boolean; maxAgeSec?: number };
export const DEFAULT_MAX_AGE_SEC = 3600;

/** Both forms wallets and SDKs print (0.0.5005@1796285200.772965211) and the mirror node's own form
 *  (0.0.5005-1796285200-772965211) -> { mirror, payer }. Anything else -> undefined. */
export function parseTxId(raw: string | undefined): { mirror: string; payer: string } | undefined {
    const m = /^(0\.0\.[1-9][0-9]*)(?:@([0-9]{1,12})\.([0-9]{1,9})|-([0-9]{1,12})-([0-9]{1,9}))$/.exec(String(raw ?? "").trim());
    if (!m) return undefined;
    const [s, n] = m[2] !== undefined ? [m[2], m[3]] : [m[4], m[5]];
    return { mirror: `${m[1]}-${s}-${n}`, payer: m[1] };
}

export const validSecret = (s: string | undefined): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(s);
export const memoFor = (secret: string) => MEMO_PREFIX + createHash("sha256").update(secret, "utf8").digest("hex");

/** What a 402 tells a buyer about this rail, for one product at its current price. */
export function termsFor(o: { network: string; payTo: string; amount: string; maxAgeSec: number }) {
    return {
        scheme: TXID_SCHEME, network: o.network, payTo: o.payTo, asset: "0.0.0", amount: o.amount, unit: "tinybar", maxAgeSec: o.maxAgeSec,
        memo: `${MEMO_PREFIX}<sha256 hex of your secret>`,
        retryWith: { "x-payment-txid": "<transaction id: 0.0.N@seconds.nanos or 0.0.N-seconds-nanos>", "x-payment-secret": "<your secret: 32 to 128 of A-Z a-z 0-9 _ ->" },
        note: "Send the HBAR from your own account, then retry. Each transaction id buys one call.",
    };
}

export type TxidVerdict =
    | { ok: true; txId: string; payer: string; paid: string; consensusTimestamp: string }
    | { ok: false; reason: string; retryAfterSec?: number };

type MirrorTx = {
    name?: string; result?: string; transaction_id?: string; scheduled?: boolean; nonce?: number;
    consensus_timestamp?: string; memo_base64?: string; transfers?: { account: string; amount: number }[];
};

export async function verifyTxidPayment(a: {
    mirror: string; txId: string; secret: string; payTo: string; price: string; maxAgeSec: number;
    fetchFn?: typeof fetch; nowMs?: number;
}): Promise<TxidVerdict> {
    const id = parseTxId(a.txId);
    if (!id) return { ok: false, reason: "x-payment-txid is not a Hedera transaction id" };
    if (!validSecret(a.secret)) return { ok: false, reason: "x-payment-secret must be 32 to 128 of A-Z a-z 0-9 _ -" };
    if (id.payer === a.payTo) return { ok: false, reason: "a payment from the agent's own account is not a payment" };
    const r = await (a.fetchFn ?? fetch)(`${a.mirror}/api/v1/transactions/${id.mirror}`, { signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return { ok: false, reason: "the mirror node has not indexed this transaction yet", retryAfterSec: 5 };
    if (!r.ok) return { ok: false, reason: `mirror node error ${r.status}`, retryAfterSec: 10 };
    const body = (await r.json()) as { transactions?: MirrorTx[] };
    const tx = (body.transactions ?? []).find((t) => t.transaction_id === id.mirror && !t.scheduled && (t.nonce ?? 0) === 0);
    if (!tx) return { ok: false, reason: "no top-level transaction with this id on the mirror node" };
    if (tx.name !== "CRYPTOTRANSFER") return { ok: false, reason: `transaction is a ${tx.name}, not a CRYPTOTRANSFER` };
    if (tx.result !== "SUCCESS") return { ok: false, reason: `transaction result ${tx.result}` };
    const at = Number(String(tx.consensus_timestamp ?? "").split(".")[0]);
    const now = Math.floor((a.nowMs ?? Date.now()) / 1000);
    if (!Number.isFinite(at) || at <= 0) return { ok: false, reason: "transaction has no consensus timestamp" };
    if (now - at > a.maxAgeSec) return { ok: false, reason: `payment is older than ${a.maxAgeSec} s` };
    const memo = Buffer.from(tx.memo_base64 ?? "", "base64").toString("utf8");
    if (memo !== memoFor(a.secret)) return { ok: false, reason: `memo does not commit to this secret (expected ${MEMO_PREFIX}<sha256 hex of the secret>)` };
    const net = (acct: string) => (tx.transfers ?? []).filter((t) => t.account === acct).reduce((s, t) => s + BigInt(t.amount), 0n);
    const price = BigInt(a.price), paid = net(a.payTo);
    if (paid < price) return { ok: false, reason: `paid ${paid} tinybar to ${a.payTo}, need ${price}` };
    if (-net(id.payer) < price) return { ok: false, reason: `the HBAR did not come from ${id.payer}, the account that sent the transaction` };
    return { ok: true, txId: id.mirror, payer: id.payer, paid: paid.toString(), consensusTimestamp: tx.consensus_timestamp! };
}

/** One transaction id buys one call, across restarts. reserve() is synchronous, so two requests carrying the same id
 *  at once cannot both pass while the mirror node is being asked. A failed check or a failed product releases it. */
export class TxidBook {
    private used = new Set<string>();
    private pending = new Set<string>();
    constructor(private file?: string) {
        if (file && existsSync(file)) for (const l of readFileSync(file, "utf8").split("\n")) if (l) this.used.add((JSON.parse(l) as { tx: string }).tx);
    }
    has(tx: string) { return this.used.has(tx) || this.pending.has(tx); }
    reserve(tx: string): boolean {
        if (this.has(tx)) return false;
        this.pending.add(tx);
        return true;
    }
    release(tx: string) { this.pending.delete(tx); }
    /** Mark spent for good. Also called for ids settled on the exact rail, so the two rails share one replay guard. */
    spend(tx: string, via: string) {
        this.pending.delete(tx);
        if (this.used.has(tx)) return;
        this.used.add(tx);
        if (!this.file) return;
        mkdirSync(dirname(this.file), { recursive: true });
        appendFileSync(this.file, JSON.stringify({ tx, via, ts: Date.now() }) + "\n", { mode: 0o600 });
    }
}
