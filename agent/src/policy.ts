// policy.ts: the spend policy, enforced inside the keyed process (the only process that can sign).
//
// An LLM can be argued out of a budget; this code cannot. Every outgoing x402 payment passes
// check() before it is signed and record() after, and the budget survives restarts (spend.jsonl).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type SpendPolicyConfig = {
    network: string;                 // the only CAIP-2 network the agent may pay on, e.g. "hedera:testnet"
    assets: string[];                // allowed assets: "0.0.0" = HBAR (tinybars)
    maxPerPayment: bigint;           // atomic units (tinybars for HBAR)
    maxPerDay: bigint;               // rolling 24 h window, atomic units
    allowPayTo?: string[];           // if set, only these payees
    denyPayTo?: string[];            // never these (e.g. the agent's own account: self-dealing is not revenue)
};

/** One spelling per account, so a deny list cannot be dodged by respelling (x402 audit, 2026-12-14): EVM addresses in
 *  lower case; Hedera ids without leading zeros or a checksum suffix ("0.0.01234", "0.0.1234-abcde" -> "0.0.1234"). */
export function normalizeAccount(a: string): string {
    const s = String(a).trim();
    if (/^0x[0-9a-fA-F]{40}$/.test(s)) return s.toLowerCase();
    const h = /^([0-9]+)\.([0-9]+)\.([0-9]+)(?:-[a-z]{5})?$/.exec(s);
    return h ? `${BigInt(h[1])}.${BigInt(h[2])}.${BigInt(h[3])}` : s;
}

export type PaymentAsk = { network: string; asset: string; amount: string; payTo: string };
export type SpendRecord = { ts: number; amount: string; asset: string; payTo: string; url?: string; tx?: string };

export class SpendPolicy {
    private records: SpendRecord[] = [];

    constructor(readonly cfg: SpendPolicyConfig, private readonly path?: string) {
        if (path && existsSync(path)) {
            for (const line of readFileSync(path, "utf8").split("\n")) {
                if (line.trim()) this.records.push(JSON.parse(line));
            }
        }
    }

    spentLast24h(asset: string, now = Date.now()): bigint {
        return this.records
            .filter((r) => r.asset === asset && now - r.ts < 86_400_000)
            .reduce((a, r) => a + BigInt(r.amount), 0n);
    }

    /** Throws with the reason if the payment is not allowed. */
    check(ask: PaymentAsk, now = Date.now()): void {
        const { cfg } = this;
        if (ask.network !== cfg.network) throw new Error(`policy: network ${ask.network} is not ${cfg.network}`);
        if (!cfg.assets.includes(ask.asset)) throw new Error(`policy: asset ${ask.asset} not allowed`);
        if (!/^[0-9]+$/.test(ask.amount)) throw new Error(`policy: amount ${ask.amount} is not a whole number of atomic units`);
        const amount = BigInt(ask.amount);
        if (amount <= 0n) throw new Error("policy: amount must be positive");
        if (amount > cfg.maxPerPayment) throw new Error(`policy: ${amount} exceeds the per-payment cap ${cfg.maxPerPayment}`);
        const spent = this.spentLast24h(ask.asset, now);
        if (spent + amount > cfg.maxPerDay) throw new Error(`policy: ${spent} spent in 24 h + ${amount} exceeds the daily cap ${cfg.maxPerDay}`);
        const payTo = normalizeAccount(ask.payTo), listed = (l: string[]) => l.some((x) => normalizeAccount(x) === payTo);
        if (cfg.denyPayTo && listed(cfg.denyPayTo)) throw new Error(`policy: payee ${ask.payTo} is denied`);
        if (cfg.allowPayTo && !listed(cfg.allowPayTo)) throw new Error(`policy: payee ${ask.payTo} is not on the allow list`);
    }

    /** Reserve the spend at signing time: a signed payment may settle even if the caller never hears back. */
    record(r: SpendRecord): void {
        this.records.push(r);
        if (this.path) {
            mkdirSync(dirname(this.path), { recursive: true });
            appendFileSync(this.path, JSON.stringify(r) + "\n", { mode: 0o600 });
        }
    }
}
