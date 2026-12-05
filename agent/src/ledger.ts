// ledger.ts: the agent's books, recomputed from public data alone. Pure: no network, no key, no file.
//
// Two public sources are read by the caller (src/tools/books.ts) and handed in here:
//   1. the agent account's transaction history on the Hedera mirror node: what actually moved;
//   2. the agent's ledger topic on the Hedera Consensus Service: what the agent says happened and why.
// The account statement comes from the first source only, so it does not depend on anything the agent wrote.
// Each ledger line that names a Hedera transaction is then checked against that transaction: an "earn" line counts as
// revenue only when the transaction shows the stated amount arriving from the stated payer, and the payer is not one
// of the builder's accounts (src/books.ts). Network fees are taken from the mirror node, never from the agent's claim.
import { normalizeAccount } from "./books.js";

export type MirrorTx = {
    transaction_id: string; // "0.0.payer-seconds-nanos"; child records share their parent's id
    consensus_timestamp: string; // "seconds.nanos"
    name: string;
    result: string;
    charged_tx_fee: number;
    transfers: { account: string; amount: number }[];
    token_transfers?: { token_id: string; account: string; amount: number }[];
};
export type TopicMessage = { sequence_number: number; consensus_timestamp: string; payer_account_id?: string; message: string };

/** "seconds.nanos" as one integer of nanoseconds, so timestamps compare exactly. */
export function nanos(ts: string): bigint {
    const m = /^(\d+)\.(\d{1,9})$/.exec(ts);
    if (!m) throw new Error(`not a consensus timestamp: ${ts}`);
    return BigInt(m[1]) * 1_000_000_000n + BigInt(m[2].padEnd(9, "0"));
}

/** A Hedera transaction id in the mirror node's form, from either form; undefined for anything else (an EVM hash). */
export function mirrorId(id: string | undefined): string | undefined {
    const m = /^(\d+\.\d+\.\d+)[@-](\d+)[.-](\d+)$/.exec((id ?? "").trim());
    return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

const tiny = (n: number): bigint => {
    if (!Number.isSafeInteger(n)) throw new Error(`amount outside the safe integer range: ${n}`);
    return BigInt(n);
};
const accountNum = (a: string) => Number(a.split(".")[2]);
// Accounts below 0.0.1000 belong to the network (nodes, the fee and reward accounts): never a counterparty.
const isNetworkAccount = (a: string) => accountNum(a) < 1000;

// ── the account statement (mirror node only) ─────────────────────────────────────────────────────────────────────
/** One transaction as the account saw it: every record with the same transaction id, added up. */
export type Entry = {
    id: string;
    at: string; // consensus timestamp of the first record
    stamps: string[]; // consensus timestamps of every record
    names: string[];
    ok: boolean; // every record succeeded
    hbar: bigint; // net change of the account's HBAR balance
    fee: bigint; // network fee the account paid
    flow: bigint; // hbar + fee: what moved to or from other parties
    parties: { account: string; amount: bigint }[]; // the other accounts' HBAR movements, network accounts left out
    tokens: { token: string; amount: bigint }[]; // the account's own token movements
};

export function entriesOf(account: string, txs: readonly MirrorTx[]): Entry[] {
    const groups = new Map<string, MirrorTx[]>();
    for (const t of txs) {
        const g = groups.get(t.transaction_id);
        if (g) g.push(t);
        else groups.set(t.transaction_id, [t]);
    }
    const out: Entry[] = [];
    for (const [id, g] of groups) {
        g.sort((a, b) => (nanos(a.consensus_timestamp) < nanos(b.consensus_timestamp) ? -1 : 1));
        const payer = id.split("-")[0];
        const viaRelay = payer !== account && g.some((t) => t.name === "ETHEREUMTRANSACTION");
        let hbar = 0n, fee = 0n;
        const parties = new Map<string, bigint>();
        const tokens = new Map<string, bigint>();
        for (const t of g) {
            let mine = 0n;
            for (const x of t.transfers) {
                if (x.account === account) mine += tiny(x.amount);
                else if (!isNetworkAccount(x.account) && !(viaRelay && x.account === payer)) parties.set(x.account, (parties.get(x.account) ?? 0n) + tiny(x.amount));
            }
            hbar += mine;
            // The account pays the fee when it is the payer. A transaction sent through the JSON-RPC relay names the
            // relay as payer, and the relay charges the sender: the sender's loss, up to the charged fee, is the fee.
            const charged = tiny(t.charged_tx_fee);
            if (payer === account) fee += charged;
            else if (t.name === "ETHEREUMTRANSACTION" && mine < 0n) fee += -mine < charged ? -mine : charged;
            for (const x of t.token_transfers ?? []) if (x.account === account) tokens.set(x.token_id, (tokens.get(x.token_id) ?? 0n) + tiny(x.amount));
        }
        out.push({
            id, at: g[0].consensus_timestamp, stamps: g.map((t) => t.consensus_timestamp), names: [...new Set(g.map((t) => t.name))],
            ok: g.every((t) => t.result === "SUCCESS"), hbar, fee, flow: hbar + fee,
            parties: [...parties].filter(([, v]) => v !== 0n).map(([a, v]) => ({ account: a, amount: v })),
            tokens: [...tokens].filter(([, v]) => v !== 0n).map(([token, amount]) => ({ token, amount })),
        });
    }
    return out.sort((a, b) => (nanos(a.at) < nanos(b.at) ? -1 : 1));
}

export const UNATTRIBUTED = "unattributed";
/** Splits an entry's flow over the parties on the other side of it, largest first; what they do not cover is unattributed. */
export function attribute(e: Entry): { account: string; amount: bigint }[] {
    if (e.flow === 0n) return [];
    const sign = e.flow > 0n ? -1n : 1n; // money in comes from parties that went down
    let left = e.flow > 0n ? e.flow : -e.flow;
    const others = e.parties.map((p) => ({ account: p.account, size: p.amount * sign })).filter((p) => p.size > 0n).sort((a, b) => (a.size > b.size ? -1 : 1));
    const out: { account: string; amount: bigint }[] = [];
    for (const p of others) {
        if (left === 0n) break;
        const take = p.size < left ? p.size : left;
        out.push({ account: p.account, amount: take });
        left -= take;
    }
    if (left > 0n) out.push({ account: UNATTRIBUTED, amount: left });
    return out;
}

const isBuilder = (a: string, builders: readonly string[]) => builders.some((b) => normalizeAccount(b) === normalizeAccount(a));
/** An entry is owner funding when HBAR arrives and a builder account is on the sending side. */
export const isFunding = (e: Entry, builders: readonly string[]) => e.flow > 0n && e.parties.some((p) => p.amount < 0n && isBuilder(p.account, builders));

export type Statement = {
    account: string;
    since?: string;
    opening: bigint; // balance before the period
    closing: bigint; // balance after the last entry
    funding: bigint; // HBAR received from the builder's accounts
    inflows: bigint; // HBAR received from anyone else
    outflows: bigint; // HBAR sent to other parties, fees not included
    fees: bigint; // network fees paid
    feeEntries: number;
    fundingBy: Record<string, bigint>;
    inflowBy: Record<string, bigint>;
    outflowBy: Record<string, bigint>;
    entries: Entry[]; // the entries inside the period
};

/** The account's HBAR statement. closing = opening + funding + inflows - outflows - fees, always. */
export function statementOf(account: string, all: readonly Entry[], builders: readonly string[], since?: string): Statement {
    const from = since ? nanos(since) : undefined;
    const s: Statement = { account, since, opening: 0n, closing: 0n, funding: 0n, inflows: 0n, outflows: 0n, fees: 0n, feeEntries: 0, fundingBy: {}, inflowBy: {}, outflowBy: {}, entries: [] };
    const add = (m: Record<string, bigint>, k: string, v: bigint) => void (m[k] = (m[k] ?? 0n) + v);
    for (const e of all) {
        if (from !== undefined && nanos(e.at) < from) { s.opening += e.hbar; continue; }
        s.entries.push(e);
        s.fees += e.fee;
        if (e.fee > 0n) s.feeEntries++;
        const funding = isFunding(e, builders);
        for (const p of attribute(e)) {
            if (e.flow < 0n) { s.outflows += p.amount; add(s.outflowBy, p.account, p.amount); }
            else if (funding) { s.funding += p.amount; add(s.fundingBy, p.account, p.amount); }
            else { s.inflows += p.amount; add(s.inflowBy, p.account, p.amount); }
        }
    }
    s.closing = s.opening + s.funding + s.inflows - s.outflows - s.fees;
    return s;
}

// ── the ledger topic ─────────────────────────────────────────────────────────────────────────────────────────────
export const USDC_BASE_SEPOLIA = "eip155:84532/0x036cbd53842c5426634e7929541ec2318f3dcf7e";
export type LineKind = "earn" | "test" | "spend" | "fund" | "bridge" | "swap" | "decision" | "other";
export type Line = {
    seq: number;
    at: string;
    writer?: string; // the account that paid for the topic message
    kind: LineKind;
    amount: bigint;
    unit: "hbar" | "usdc" | "raw";
    rail: "hedera" | "base";
    counterparty?: string;
    tx?: string;
    resource?: string;
    through?: string; // on a fee line: the fees of every transaction up to this consensus timestamp are booked
    count?: number;
    reclassified?: boolean; // the line said "earn" but the payer is a builder account
    bad?: string; // why the message is not a usable ledger line
    json?: Record<string, unknown>;
};

/** One ledger line from one topic message, by the same rules as the /markets/ page (markets/app.js ledgerLine). */
export function parseLine(m: TopicMessage, builders: readonly string[], account?: string): Line {
    const line: Line = { seq: m.sequence_number, at: m.consensus_timestamp, writer: m.payer_account_id, kind: "other", amount: 0n, unit: "hbar", rail: "hedera" };
    let j: any;
    try {
        j = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(m.message, "base64")));
    } catch {
        return { ...line, bad: "not UTF-8 JSON" };
    }
    if (!j || typeof j !== "object" || Array.isArray(j)) return { ...line, bad: "not a JSON object" };
    line.json = j;
    if (j.resource != null) line.resource = String(j.resource);
    if (j.kind === "decision" || j.kind === "defi.decision") return { ...line, kind: "decision" };
    if (j.kind === "defi.swap") return { ...line, kind: "swap", tx: j.transactionId != null ? String(j.transactionId) : undefined };
    if (!["earn", "test", "spend", "fund", "bridge"].includes(j.kind)) return { ...line, bad: "no kind earn|test|spend|fund|bridge|decision|defi.swap" };
    const amt = j.amount;
    if (!(typeof amt === "string" && /^\d+$/.test(amt)) && !(typeof amt === "number" && Number.isSafeInteger(amt) && amt >= 0)) return { ...line, bad: "amount is not a whole number of smallest units" };
    line.kind = j.kind;
    line.amount = BigInt(amt);
    const asset = j.asset != null ? String(j.asset) : "0.0.0";
    line.unit = asset === "0.0.0" ? "hbar" : asset.toLowerCase() === USDC_BASE_SEPOLIA ? "usdc" : "raw";
    line.rail = j.rail === "base" || /^eip155:/.test(asset) ? "base" : "hedera";
    if (j.counterparty != null) line.counterparty = String(j.counterparty);
    const tx = j.tx ?? j.txId;
    if (tx != null) line.tx = String(tx);
    if (typeof j.through === "string") line.through = j.through;
    if (Number.isSafeInteger(j.count)) line.count = j.count;
    // A payment from the builder, or from the agent to itself, is a test whatever the line says.
    if (line.kind === "earn" && line.counterparty && (isBuilder(line.counterparty, builders) || line.counterparty === account)) { line.kind = "test"; line.reclassified = true; }
    return line;
}

export type Check = { status: "verified" | "mismatch" | "not-checked"; detail: string };
const FEES = "hedera:fees";

/** Checks one money line against the transaction it names. `feesThrough` gives the mirror node's fees up to a timestamp. */
export function checkLine(line: Line, byId: ReadonlyMap<string, Entry>, bookedFeesBefore: bigint, feesThrough: (ts: string) => bigint): Check {
    if (line.bad) return { status: "not-checked", detail: line.bad };
    if (line.kind === "decision") return { status: "not-checked", detail: "a decision carries no money" };
    if (line.kind === "bridge") return { status: "not-checked", detail: "a crossing between the agent's own balances on two chains: see the crossings view on /markets/" };
    if (line.resource === FEES && line.kind === "spend" && line.through) {
        const want = feesThrough(line.through);
        const got = bookedFeesBefore + line.amount;
        return got === want
            ? { status: "verified", detail: `fees booked so far equal the fees the account paid up to ${line.through}` }
            : { status: "mismatch", detail: `fees booked so far are ${got} tinybar; the account paid ${want} up to ${line.through}` };
    }
    if (line.rail !== "hedera" || line.unit !== "hbar") return { status: "not-checked", detail: "not an HBAR line on Hedera: check the transaction on its own explorer" };
    const id = mirrorId(line.tx);
    if (!id) return { status: "not-checked", detail: line.tx ? "names no Hedera transaction id" : "names no transaction" };
    const e = byId.get(id);
    if (!e) return { status: "mismatch", detail: `transaction ${id} is not in the account's history` };
    if (!e.ok) return { status: "mismatch", detail: `transaction ${id} did not succeed` };
    const moved = (sign: 1n | -1n, who?: string) => {
        if (e.flow !== sign * line.amount) return `the account's HBAR moved by ${e.flow} tinybar, the line says ${sign * line.amount}`;
        if (who && !e.parties.some((p) => normalizeAccount(p.account) === normalizeAccount(who) && p.amount * sign < 0n)) return `${who} is not on the other side of the transfer`;
        return undefined;
    };
    if (line.kind === "swap") return e.flow > 0n ? { status: "verified", detail: `${e.flow} tinybar received from the swap` } : { status: "mismatch", detail: "no HBAR received" };
    if (line.kind === "spend" && line.resource === FEES) {
        if ((line.count ?? 1) !== 1) return { status: "not-checked", detail: `covers ${line.count} transactions and names one: the statement counts fees from the mirror node instead` };
        return e.fee === line.amount ? { status: "verified", detail: "equals the fee charged" } : { status: "mismatch", detail: `the fee charged was ${e.fee} tinybar` };
    }
    const why = line.kind === "spend" ? moved(-1n, line.counterparty) : moved(1n, line.counterparty);
    return why ? { status: "mismatch", detail: why } : { status: "verified", detail: "amount and counterparty match the transfer" };
}

// ── the books: statement and ledger together ─────────────────────────────────────────────────────────────────────
export type CheckedLine = Line & { check: Check };
export type Books = {
    statement: Statement;
    lines: CheckedLine[];
    revenue: bigint; // verified earn lines in HBAR from parties other than the builder
    payers: string[]; // who paid that revenue
    unverifiedEarn: { count: number; hbar: bigint; usdc: bigint }; // earn lines not confirmed here: never counted
    tests: { count: number; hbar: bigint }; // builder payments: never revenue
    inputs: bigint; // verified spend lines in HBAR for bought inputs (anything but network fees)
    unverifiedSpend: { count: number; hbar: bigint; usdc: bigint };
    fees: bigint; // network fees, from the mirror node
    operatingResult: bigint; // revenue - inputs - fees
    cashResult: bigint; // closing - opening - funding: what the period did to the balance, owner money apart
    bookedFees: bigint; // what the ledger's own fee lines add up to
    unbooked: Entry[]; // entries that moved HBAR to or from other parties and that no ledger line names
    unbookedFunding: Entry[]; // owner deposits that no fund line names
    foreignWriters: number[]; // sequence numbers of topic messages not paid for by the agent account
};

export function booksOf(account: string, txs: readonly MirrorTx[], messages: readonly TopicMessage[], builders: readonly string[], since?: string): Books {
    const all = entriesOf(account, txs);
    const statement = statementOf(account, all, builders, since);
    const byId = new Map(all.map((e) => [e.id, e]));
    const feesThrough = (ts: string) => all.filter((e) => nanos(e.at) <= nanos(ts)).reduce((a, e) => a + e.fee, 0n);
    const from = since ? nanos(since) : undefined;
    const b: Books = {
        statement, lines: [], revenue: 0n, payers: [], unverifiedEarn: { count: 0, hbar: 0n, usdc: 0n }, tests: { count: 0, hbar: 0n }, inputs: 0n,
        unverifiedSpend: { count: 0, hbar: 0n, usdc: 0n }, fees: statement.fees, operatingResult: 0n, cashResult: statement.closing - statement.opening - statement.funding,
        bookedFees: 0n, unbooked: [], unbookedFunding: [], foreignWriters: [],
    };
    const named = new Set<string>();
    const used = new Set<string>(); // a transaction backs one money or swap line only, so swap proceeds cannot be booked again as revenue
    const stamps = new Set(messages.map((m) => m.consensus_timestamp));
    let bookedFees = 0n; // over the whole topic, so a `through` line is checked against everything booked before it
    for (const m of [...messages].sort((x, y) => x.sequence_number - y.sequence_number)) {
        const line = parseLine(m, builders, account);
        let check = checkLine(line, byId, bookedFees, feesThrough);
        const id = mirrorId(line.tx);
        if (id) {
            if (check.status === "verified" && line.resource !== FEES) {
                if (used.has(id)) check = { status: "mismatch", detail: `transaction ${id} already backs an earlier line` };
                else used.add(id);
            }
            named.add(id);
        }
        for (const k of ["approveTx", "transactionId"]) { const x = mirrorId(line.json?.[k] as string | undefined); if (x) named.add(x); }
        if (line.kind === "spend" && line.resource === FEES && !line.bad) bookedFees += line.amount;
        if (line.writer && line.writer !== account) b.foreignWriters.push(line.seq);
        if (from !== undefined && nanos(line.at) < from) continue;
        b.lines.push({ ...line, check });
        if (line.bad) continue;
        const ok = check.status === "verified";
        const bump = (t: { count: number; hbar: bigint; usdc: bigint }) => { t.count++; if (line.unit === "hbar") t.hbar += line.amount; else if (line.unit === "usdc") t.usdc += line.amount; };
        if (line.kind === "test") { b.tests.count++; if (line.unit === "hbar") b.tests.hbar += line.amount; }
        else if (line.kind === "earn") {
            if (ok) { b.revenue += line.amount; if (line.counterparty && !b.payers.includes(line.counterparty)) b.payers.push(line.counterparty); }
            else bump(b.unverifiedEarn);
        } else if (line.kind === "spend" && line.resource !== FEES) {
            if (ok) b.inputs += line.amount;
            else bump(b.unverifiedSpend);
        }
    }
    b.bookedFees = bookedFees;
    b.operatingResult = b.revenue - b.inputs - b.fees;
    for (const e of statement.entries) {
        if (e.flow === 0n || named.has(e.id) || e.stamps.some((s) => stamps.has(s))) continue;
        (isFunding(e, builders) ? b.unbookedFunding : b.unbooked).push(e);
    }
    return b;
}

// ── lines the operator can publish to bring the topic up to the statement ─────────────────────────────────────────
/** "0.0.5-1700000000-123456789" -> "0.0.5@1700000000.123456789", the form the agent writes in its lines. */
export const sdkId = (id: string) => id.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");

/**
 * Lines that are facts of the account history and need no judgement: one "fund" line per owner deposit not yet booked,
 * and one fee line that brings the booked fees up to what the account paid through its last transaction. Movements to
 * other parties are not proposed here: their purpose is the operator's to state.
 */
export function catchUpLines(agent: string, b: Books, allFees: bigint, lastAt: string | undefined): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    const ms = (ts: string) => Number(nanos(ts) / 1_000_000n);
    for (const e of b.unbookedFunding) {
        for (const p of attribute(e)) out.push({ v: 1, agent, kind: "fund", rail: "hedera", amount: p.amount.toString(), asset: "0.0.0", counterparty: p.account, resource: "owner:deposit", tx: sdkId(e.id), ts: ms(e.at) });
    }
    if (lastAt && allFees > b.bookedFees) out.push({ v: 1, agent, kind: "spend", rail: "hedera", amount: (allFees - b.bookedFees).toString(), asset: "0.0.0", resource: FEES, through: lastAt, ts: ms(lastAt) });
    return out;
}

/** Tinybars as HBAR with eight decimals at most, trailing zeros dropped. */
export function hbar(t: bigint): string {
    const neg = t < 0n, v = neg ? -t : t, s = v.toString().padStart(9, "0");
    const frac = s.slice(-8).replace(/0+$/, "");
    return `${neg ? "-" : ""}${s.slice(0, -8)}${frac ? "." + frac : ""} HBAR`;
}
