// books.ts: the agent's profit and loss, recomputed by anyone from the public Hedera mirror node. No key, no signer,
// nothing written on chain: two GET endpoints are read (the account's transactions, the ledger topic's messages).
//
//   cd agent && npx tsx src/tools/books.ts                      the statement, every ledger line checked, the result
//   npx tsx src/tools/books.ts --since 1796450000.000000000     the same for a period (a demo period, say)
//   npx tsx src/tools/books.ts --json                           the same as JSON
//   npx tsx src/tools/books.ts --catch-up                       ledger lines the operator can publish (printed only)
//   npx tsx src/tools/books.ts --snapshot f.json                save what was read; --from-snapshot f.json reads it back
//   options: --account 0.0.N  --topic 0.0.N  --mirror URL  --labels file.json
//
// Exit code 1 when a ledger line contradicts its transaction, when someone other than the agent wrote to the topic, or
// when the statement does not add up to the balance the mirror node reports.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attribute, booksOf, catchUpLines, entriesOf, hbar, UNATTRIBUTED, type Books, type Entry, type MirrorTx, type TopicMessage } from "../ledger.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..", "..");

export type Snapshot = { account: string; topic: string; balanceTinybar: string; transactions: MirrorTx[]; messages: TopicMessage[] };

async function pages<T>(mirror: string, path: string, key: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | null = path;
    while (next) {
        const r: Response = await fetch(mirror + next, { headers: { accept: "application/json" } });
        if (!r.ok) throw new Error(`mirror node ${next}: HTTP ${r.status}`);
        const j = (await r.json()) as Record<string, any>;
        out.push(...(j[key] as T[]));
        next = j.links?.next ?? null;
    }
    return out;
}

export async function readSnapshot(mirror: string, account: string, topic: string): Promise<Snapshot> {
    const [transactions, messages, acct] = await Promise.all([
        pages<MirrorTx>(mirror, `/api/v1/transactions?account.id=${account}&limit=100&order=asc`, "transactions"),
        pages<TopicMessage>(mirror, `/api/v1/topics/${topic}/messages?limit=100&order=asc`, "messages"),
        fetch(`${mirror}/api/v1/accounts/${account}?transactions=false`).then((r) => r.json() as Promise<{ balance: { balance: number } }>),
    ]);
    return { account, topic, balanceTinybar: String(acct.balance.balance), transactions, messages };
}

const when = (ts: string) => new Date(Number(ts.split(".")[0]) * 1000).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");

export function report(snap: Snapshot, b: Books, labels: Record<string, string>, hashscan: string): string {
    const s = b.statement;
    const name = (a: string) => (a === UNATTRIBUTED ? "not attributable to one account" : labels[a] ? `${a} (${labels[a]})` : a);
    const by = (m: Record<string, bigint>, sign: string) => Object.entries(m).sort((x, y) => (x[1] > y[1] ? -1 : 1)).map(([a, v]) => `      ${sign}${hbar(v).padStart(22)}  ${name(a)}`);
    const L: string[] = [];
    L.push(`Account ${s.account} on the Hedera mirror node${s.since ? `, from ${s.since} (${when(s.since)})` : ", whole history"}`);
    L.push(`  ${s.entries.length} transactions${s.entries.length ? `, ${when(s.entries[0].at)} to ${when(s.entries[s.entries.length - 1].at)}` : ""}`);
    L.push(`  opening balance              ${hbar(s.opening).padStart(22)}`);
    L.push(`  + owner funding (builder)    ${hbar(s.funding).padStart(22)}`, ...by(s.fundingBy, "+"));
    L.push(`  + received from others       ${hbar(s.inflows).padStart(22)}`, ...by(s.inflowBy, "+"));
    L.push(`  - sent to others             ${hbar(s.outflows).padStart(22)}`, ...by(s.outflowBy, "-"));
    L.push(`  - network fees (${String(s.feeEntries).padStart(3)} paid)    ${hbar(s.fees).padStart(22)}`);
    L.push(`  = closing balance            ${hbar(s.closing).padStart(22)}`);
    const live = BigInt(snap.balanceTinybar);
    L.push(`  balance on the mirror node   ${hbar(live).padStart(22)}  ${live === s.closing ? "(the statement adds up to it)" : "(DIFFERS from the statement)"}`);
    L.push("", `Ledger topic ${snap.topic}: ${b.lines.length} lines`);
    for (const l of b.lines) {
        const what = l.bad ? "not a ledger line" : `${l.kind}${l.reclassified ? " (payer is a builder account)" : ""}${l.kind === "swap" || l.kind === "decision" ? "" : ` ${l.unit === "hbar" ? hbar(l.amount) : l.amount + " " + l.unit}`}${l.resource ? ` ${l.resource}` : ""}${l.counterparty ? ` with ${l.counterparty}` : ""}`;
        L.push(`  #${l.seq} ${when(l.at)}  ${what}`, `      ${l.check.status}: ${l.check.detail}`, `      ${hashscan}/transaction/${l.at}`);
    }
    L.push("", "Profit and loss in HBAR (earn and spend lines count only when their transaction confirms them)");
    L.push(`  revenue from other parties   ${hbar(b.revenue).padStart(22)}  ${b.payers.length} payer${b.payers.length === 1 ? "" : "s"}${b.payers.length ? ": " + b.payers.join(", ") : ""}`);
    L.push(`  - inputs bought              ${hbar(b.inputs).padStart(22)}`);
    L.push(`  - network fees               ${hbar(b.fees).padStart(22)}  (the ledger's own fee lines book ${hbar(b.bookedFees)} so far)`);
    L.push(`  = operating result           ${hbar(b.operatingResult).padStart(22)}`);
    L.push(`  change in balance without owner funding ${hbar(b.cashResult)} (this also holds treasury movements: swaps, liquidity, crossings)`);
    L.push(`  builder test payments, never revenue: ${b.tests.count} (${hbar(b.tests.hbar)})`);
    if (b.unverifiedEarn.count) L.push(`  earn lines not confirmed here, not counted: ${b.unverifiedEarn.count} (${hbar(b.unverifiedEarn.hbar)}, ${b.unverifiedEarn.usdc} USDC units)`);
    if (b.unverifiedSpend.count) L.push(`  spend lines not confirmed here, not counted: ${b.unverifiedSpend.count} (${hbar(b.unverifiedSpend.hbar)}, ${b.unverifiedSpend.usdc} USDC units)`);
    const line = (e: Entry) => `  ${when(e.at)}  ${(e.flow > 0n ? "+" : "") + hbar(e.flow)}  ${attribute(e).map((p) => name(p.account)).join(", ")}  ${hashscan}/transaction/${e.at}`;
    L.push("", `Owner deposits with no fund line on the ledger: ${b.unbookedFunding.length}`, ...b.unbookedFunding.map(line));
    L.push("", `Movements to or from other parties that no ledger line names: ${b.unbooked.length}`, ...b.unbooked.map(line));
    if (b.foreignWriters.length) L.push("", `Topic messages not written by the agent account: #${b.foreignWriters.join(", #")}`);
    return L.join("\n");
}

/** What makes the run fail: contradictions, never missing coverage (that is reported, not hidden). */
export function problems(snap: Snapshot, b: Books): string[] {
    const p = b.lines.filter((l) => l.check.status === "mismatch").map((l) => `line #${l.seq}: ${l.check.detail}`);
    if (b.foreignWriters.length) p.push(`topic messages from another account: #${b.foreignWriters.join(", #")}`);
    const all = entriesOf(snap.account, snap.transactions).reduce((a, e) => a + e.hbar, 0n);
    if (all !== BigInt(snap.balanceTinybar)) p.push(`the transactions add up to ${all} tinybar, the mirror node reports a balance of ${snap.balanceTinybar}`);
    return p;
}

const jsonSafe = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

async function main() {
    const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
    const has = (k: string) => process.argv.includes(k);
    const state = JSON.parse(readFileSync(join(AGENT_DIR, "state", "topic.json"), "utf8")) as { topicId: string; createdBy: string };
    const market = JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8")) as { agent: string; builderAccounts?: string[] };
    const labels = JSON.parse(readFileSync(arg("--labels") ?? join(AGENT_DIR, "ledger-labels.json"), "utf8")) as Record<string, string>;
    const mirror = (arg("--mirror") ?? process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com").replace(/\/$/, "");
    const offline = arg("--from-snapshot");
    const snap = offline ? (JSON.parse(readFileSync(offline, "utf8")) as Snapshot) : await readSnapshot(mirror, arg("--account") ?? state.createdBy, arg("--topic") ?? state.topicId);
    const out = arg("--snapshot");
    if (out) writeFileSync(out, JSON.stringify(snap) + "\n");
    const builders = market.builderAccounts ?? [];
    const b = booksOf(snap.account, snap.transactions, snap.messages, builders, arg("--since"));
    const bad = problems(snap, b);
    if (has("--catch-up")) {
        const all = entriesOf(snap.account, snap.transactions);
        const whole = booksOf(snap.account, snap.transactions, snap.messages, builders);
        for (const l of catchUpLines(market.agent, whole, all.reduce((a, e) => a + e.fee, 0n), all.at(-1)?.at)) console.log(JSON.stringify(l));
    } else if (has("--json")) console.log(JSON.stringify({ ...b, problems: bad }, jsonSafe, 1));
    else console.log(report(snap, b, labels, mirror.includes("testnet") ? "https://hashscan.io/testnet" : "https://hashscan.io/mainnet"));
    if (bad.length) { console.error("\nPROBLEMS\n" + bad.map((x) => "  " + x).join("\n")); process.exit(1); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
