// fees.ts: the agent's own Hedera fees (every HCS ledger message costs HBAR), booked honestly as spend lines.
// New work, 2026-12-03. Each ledger write's transaction id is queued; flush() reads charged_tx_fee for each from the
// public mirror node (free) and returns ONE batched spend line. That line's own fee is counted in the next batch, so
// booking costs never recurses. Ids the mirror node hasn't indexed yet stay queued.

export type FeeLine = { kind: "spend"; rail: "hedera"; amount: string; asset: "0.0.0"; resource: "hedera:fees"; count: number; txs: string[] };

/** SDK form 0.0.5005@1796285200.772965211 -> mirror form 0.0.5005-1796285200-772965211 */
export const mirrorTxId = (id: string) => {
    const m = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(id.trim());
    if (!m) throw new Error(`not a Hedera transaction id: ${id}`);
    return `${m[1]}-${m[2]}-${m[3]}`;
};

export class FeeMeter {
    private pending: string[] = [];
    constructor(private mirror: string, private fetchFn: typeof fetch = fetch, private maxBatch = 50) {}

    track(txId: string | undefined) {
        if (txId) this.pending.push(mirrorTxId(txId));
    }

    get queued() {
        return this.pending.length;
    }

    async flush(): Promise<FeeLine | undefined> {
        const batch = this.pending.slice(0, this.maxBatch);
        if (!batch.length) return undefined;
        let total = 0n;
        const done: string[] = [];
        for (const id of batch) {
            const r = await this.fetchFn(`${this.mirror}/api/v1/transactions/${id}`).catch(() => undefined);
            if (!r || !r.ok) continue; // not indexed yet: retry next flush
            const j = (await r.json()) as { transactions?: { charged_tx_fee: number; transaction_id: string }[] };
            const t = j.transactions?.find((x) => x.transaction_id === id) ?? j.transactions?.[0];
            if (!t) continue;
            total += BigInt(t.charged_tx_fee);
            done.push(id);
        }
        this.pending = this.pending.filter((id) => !done.includes(id));
        if (!done.length) return undefined;
        return { kind: "spend", rail: "hedera", amount: total.toString(), asset: "0.0.0", resource: "hedera:fees", count: done.length, txs: done.slice(0, 5) };
    }
}
