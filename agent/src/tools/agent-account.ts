// agent-account.ts: read an agent's Hedera account back from the mirror node. Keyless, read-only. New work, 2026-12-03.
//   node --import tsx src/tools/agent-account.ts status [0x… | 0.0.N] [--owner 0.0.M]
// Reports: account id, hollow or complete (docs: a hollow account has no key until its first transaction paid by it
// and signed with its ECDSA key, llms-full.txt:602 and :634-640), key type, balance, EVM alias, token associations,
// and, given --owner, the HBAR allowance that owner grants the agent (docs/project/AGENT_ACCOUNTS.md §4).
const MIRROR = (process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com").replace(/\/$/, "") + "/api/v1";
const DEFAULT_AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";

export type AgentAccountStatus = {
    account: string; evm: string | null; state: "hollow" | "complete"; keyType: string | null; balanceTinybar: string;
    maxAutoAssociations: number | null; memo: string; created: string | null;
    allowance?: { owner: string; amountGrantedTinybar: string; amountLeftTinybar: string } | null;
};

export async function agentAccountStatus(idOrEvm: string, owner?: string, fetchFn: typeof fetch = fetch): Promise<AgentAccountStatus> {
    const r = await fetchFn(`${MIRROR}/accounts/${encodeURIComponent(idOrEvm)}?transactions=false`);
    if (r.status === 404) throw new Error(`no Hedera account for ${idOrEvm}: send it HBAR to create it (docs/reference/HEDERA_DEPLOY.md §0.1)`);
    if (!r.ok) throw new Error(`mirror node HTTP ${r.status}`);
    const a = (await r.json()) as any;
    const out: AgentAccountStatus = {
        account: a.account, evm: a.evm_address ?? null, state: a.key ? "complete" : "hollow", keyType: a.key?._type ?? null,
        balanceTinybar: String(a.balance?.balance ?? 0), maxAutoAssociations: a.max_automatic_token_associations ?? null,
        memo: a.memo ?? "", created: a.created_timestamp ?? null,
    };
    if (owner) {
        const q = await fetchFn(`${MIRROR}/accounts/${encodeURIComponent(owner)}/allowances/crypto?spender.id=${encodeURIComponent(out.account)}`);
        if (!q.ok) throw new Error(`mirror node HTTP ${q.status} reading allowances of ${owner}`);
        const al = ((await q.json()) as any).allowances?.[0];
        out.allowance = al ? { owner, amountGrantedTinybar: String(al.amount_granted), amountLeftTinybar: String(al.amount) } : null;
    }
    return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const args = process.argv.slice(2);
    if (args[0] !== "status") { console.error("usage: agent-account.ts status [0x… | 0.0.N] [--owner 0.0.M]"); process.exit(2); }
    const oi = args.indexOf("--owner");
    const owner = oi >= 0 ? args[oi + 1] : undefined;
    const id = args.slice(1).find((x, i) => !x.startsWith("--") && args[i] !== "--owner") ?? DEFAULT_AGENT;
    const s = await agentAccountStatus(id, owner);
    console.log(JSON.stringify({ ...s, balanceHbar: Number(s.balanceTinybar) / 1e8, next: s.state === "hollow" ? "complete it: signerd's first transaction (POST /hcs/create-topic) has the account pay and sign with its ECDSA key" : undefined }, null, 2));
}
