// The books recomputed from public data (src/ledger.ts, src/tools/books.ts). Offline: the real account history and
// ledger topic of agent-8004 as saved from the mirror node (fixtures/ledger-snapshot.json), and made-up histories for
// the cases the real one does not hold yet (a third party's payment, a builder's payment, a line that claims too much).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attribute, booksOf, catchUpLines, checkLine, entriesOf, hbar, mirrorId, nanos, parseLine, statementOf, type MirrorTx, type TopicMessage } from "../src/ledger.js";
import { problems, report, type Snapshot } from "../src/tools/books.js";

const snap = JSON.parse(readFileSync(new URL("./fixtures/ledger-snapshot.json", import.meta.url), "utf8")) as Snapshot;
const market = JSON.parse(readFileSync(new URL("../market.json", import.meta.url), "utf8")) as { builderAccounts: string[] };
const B = market.builderAccounts;

const AGENT = "0.0.5000", BUILDER = "0.0.11597507", BUYER = "0.0.7777", SELLER = "0.0.8888", FACILITATOR = "0.0.6000", NODE = "0.0.3", FEE_ACCOUNT = "0.0.98";
let clock = 1800000000;
/** A transfer settled by a facilitator, which is the payer and pays the fee, as x402 on Hedera does. */
function settled(from: string, to: string, amount: number, fee = 100000): MirrorTx {
    const s = clock++;
    return { transaction_id: `${FACILITATOR}-${s}-000000001`, consensus_timestamp: `${s + 3}.000000001`, name: "CRYPTOTRANSFER", result: "SUCCESS", charged_tx_fee: fee,
        transfers: [{ account: from, amount: -amount }, { account: to, amount }, { account: FACILITATOR, amount: -fee }, { account: NODE, amount: 4000 }, { account: FEE_ACCOUNT, amount: fee - 4000 }] };
}
/** A transaction the agent pays for itself: only the fee leaves. */
function own(name: string, fee: number): MirrorTx {
    const s = clock++;
    return { transaction_id: `${AGENT}-${s}-000000001`, consensus_timestamp: `${s + 3}.000000001`, name, result: "SUCCESS", charged_tx_fee: fee,
        transfers: [{ account: AGENT, amount: -fee }, { account: NODE, amount: 4000 }, { account: FEE_ACCOUNT, amount: fee - 4000 }] };
}
const sdk = (t: MirrorTx) => t.transaction_id.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");
let seq = 0;
const msg = (o: unknown, at: string, writer = AGENT): TopicMessage => ({ sequence_number: ++seq, consensus_timestamp: at, payer_account_id: writer, message: Buffer.from(JSON.stringify(o)).toString("base64") });
const later = (t: MirrorTx) => `${Number(t.consensus_timestamp.split(".")[0]) + 1}.000000000`;

test("ids and timestamps: both transaction id forms give the mirror form; an EVM hash gives none", () => {
    assert.equal(mirrorId("0.0.11711769@1796290998.202343812"), "0.0.11711769-1796290998-202343812");
    assert.equal(mirrorId("0.0.11711769-1796290998-202343812"), "0.0.11711769-1796290998-202343812");
    assert.equal(mirrorId("0x" + "ab".repeat(32)), undefined);
    assert.ok(nanos("1796290998.202343812") < nanos("1796290999.000000001"));
    assert.equal(hbar(-40837993n), "-0.40837993 HBAR");
    assert.equal(hbar(2000000000n), "20 HBAR");
});

test("real history: the statement adds up to the balance the mirror node reported", () => {
    const all = entriesOf(snap.account, snap.transactions);
    const s = statementOf(snap.account, all, B);
    assert.equal(s.closing, BigInt(snap.balanceTinybar));
    assert.equal(s.closing, s.opening + s.funding + s.inflows - s.outflows - s.fees);
    assert.equal(s.funding, 99896496637n, "three deposits from the operator's testnet account");
    assert.deepEqual(Object.keys(s.fundingBy), ["0.0.11597507"]);
    assert.equal(all.reduce((a, e) => a + e.hbar, 0n), BigInt(snap.balanceTinybar));
});

test("real history: three ledger lines, each confirmed by its transaction; no revenue is claimed and none is counted", () => {
    const b = booksOf(snap.account, snap.transactions, snap.messages, B);
    assert.deepEqual(b.lines.map((l) => [l.seq, l.kind, l.check.status]), [[1, "spend", "verified"], [2, "swap", "verified"], [3, "swap", "verified"]]);
    assert.equal(b.revenue, 0n);
    assert.deepEqual(b.payers, []);
    assert.equal(b.bookedFees, 40837993n);
    assert.equal(b.fees, b.statement.fees);
    assert.equal(b.operatingResult, -b.statement.fees);
    assert.equal(b.cashResult, BigInt(snap.balanceTinybar) - 99896496637n);
    assert.equal(b.unbookedFunding.length, 3);
    assert.deepEqual(b.foreignWriters, []);
    assert.deepEqual(problems(snap, b), []);
    const text = report(snap, b, {}, "https://hashscan.io/testnet");
    assert.match(text, /the statement adds up to it/);
    assert.match(text, /revenue from other parties\s+0 HBAR/);
});

test("real history: a period statement opens with the balance carried in", () => {
    const since = "1796446000.000000000"; // 2026-12-05, before the pool was created
    const all = entriesOf(snap.account, snap.transactions);
    const s = statementOf(snap.account, all, B, since);
    assert.equal(s.funding, 0n);
    assert.ok(s.opening > 0n);
    assert.equal(s.closing, BigInt(snap.balanceTinybar));
    const b = booksOf(snap.account, snap.transactions, snap.messages, B, since);
    assert.deepEqual(b.lines.map((l) => l.seq), [2, 3]);
});

test("real history: the catch-up lines, once on the topic, leave no owner deposit unbooked and the fee line checks out", () => {
    const all = entriesOf(snap.account, snap.transactions);
    const fees = all.reduce((a, e) => a + e.fee, 0n);
    const lines = catchUpLines("agent-8004", booksOf(snap.account, snap.transactions, snap.messages, B), fees, all.at(-1)!.at);
    assert.deepEqual(lines.map((l) => l.kind), ["fund", "fund", "fund", "spend"]);
    for (const l of lines) assert.ok(Buffer.byteLength(JSON.stringify(l)) <= 1024, "fits the signer's 1 KB ledger line limit");
    assert.equal(lines.slice(0, 3).reduce((a, l) => a + BigInt(l.amount as string), 0n), 99896496637n);
    assert.equal(BigInt(lines[3].amount as string), fees - 40837993n);
    const appended = lines.map((l, i) => ({ sequence_number: 4 + i, consensus_timestamp: `1796460000.00000000${i}`, payer_account_id: snap.account, message: Buffer.from(JSON.stringify(l)).toString("base64") }));
    const b = booksOf(snap.account, snap.transactions, [...snap.messages, ...appended], B);
    assert.deepEqual(b.lines.slice(3).map((l) => l.check.status), ["verified", "verified", "verified", "verified"]);
    assert.equal(b.unbookedFunding.length, 0);
    assert.equal(b.bookedFees, fees);
    assert.equal(b.revenue, 0n, "funding and fees never become revenue");
});

test("a third party's settled payment is revenue; a builder's payment is a test; the fee the facilitator paid is not the agent's", () => {
    const fund = settled(BUILDER, AGENT, 1_000_000_000, 200000);
    const sale = settled(BUYER, AGENT, 5_000_000);
    const selfTest = settled(BUILDER, AGENT, 5_000_000);
    const buy = settled(AGENT, SELLER, 1_000_000);
    const write = own("CONSENSUSSUBMITMESSAGE", 80000);
    const txs = [fund, sale, selfTest, buy, write];
    const msgs = [
        msg({ v: 1, kind: "earn", amount: "5000000", asset: "0.0.0", counterparty: BUYER, tx: sdk(sale), resource: "/signal" }, later(sale)),
        msg({ v: 1, kind: "earn", amount: "5000000", asset: "0.0.0", counterparty: BUILDER, tx: sdk(selfTest), resource: "/signal" }, later(selfTest)),
        msg({ v: 1, kind: "spend", amount: "1000000", asset: "0.0.0", counterparty: SELLER, tx: sdk(buy), resource: "data:https://seller.example/feed" }, write.consensus_timestamp),
    ];
    const b = booksOf(AGENT, txs, msgs, B);
    assert.deepEqual(b.lines.map((l) => [l.kind, l.check.status]), [["earn", "verified"], ["test", "verified"], ["spend", "verified"]]);
    assert.equal(b.lines[1].reclassified, true);
    assert.equal(b.revenue, 5_000_000n);
    assert.deepEqual(b.payers, [BUYER]);
    assert.deepEqual(b.tests, { count: 1, hbar: 5_000_000n });
    assert.equal(b.inputs, 1_000_000n);
    assert.equal(b.fees, 80000n, "only the ledger write was paid by the agent");
    assert.equal(b.operatingResult, 5_000_000n - 1_000_000n - 80000n);
    const s = b.statement;
    assert.equal(s.funding, 1_005_000_000n, "every HBAR from a builder account is owner money, the test payment included");
    assert.equal(s.inflows, 5_000_000n);
    assert.equal(s.closing, 1_000_000_000n + 5_000_000n + 5_000_000n - 1_000_000n - 80000n);
    assert.equal(b.unbookedFunding.length, 1, "the deposit has no fund line yet");
    assert.equal(b.unbooked.length, 0);
});

test("a line that claims more than its transaction shows is a mismatch and is not counted", () => {
    const sale = settled(BUYER, AGENT, 5_000_000);
    const failed: MirrorTx = { ...settled(BUYER, AGENT, 5_000_000), result: "INSUFFICIENT_PAYER_BALANCE" };
    const at = later(sale);
    const line = (o: object) => msg({ v: 1, kind: "earn", asset: "0.0.0", resource: "/signal", ...o }, at);
    const msgs = [
        line({ amount: "9000000", counterparty: BUYER, tx: sdk(sale) }), // inflated amount
        line({ amount: "5000000", counterparty: "0.0.9999", tx: sdk(sale) }), // a payer who was not there
        line({ amount: "5000000", counterparty: BUYER, tx: "0.0.6000@1700000000.000000001" }), // a transaction that is not the account's
        line({ amount: "5000000", counterparty: BUYER, tx: sdk(failed) }), // a transaction that failed
        line({ amount: "5000000", counterparty: BUYER, tx: sdk(sale) }), // the true line
        line({ amount: "5000000", counterparty: BUYER, tx: sdk(sale) }), // the same payment booked twice
        line({ amount: "5000000", counterparty: BUYER }), // no transaction named
        line({ amount: "10000", asset: "eip155:84532/0x036CbD53842c5426634e7929541eC2318f3dCF7e", rail: "base", counterparty: "0x" + "11".repeat(20), tx: "0x" + "ab".repeat(32) }),
    ];
    const b = booksOf(AGENT, [sale, failed], msgs, B);
    assert.deepEqual(b.lines.map((l) => l.check.status), ["mismatch", "mismatch", "mismatch", "mismatch", "verified", "mismatch", "not-checked", "not-checked"]);
    assert.equal(b.revenue, 5_000_000n);
    assert.deepEqual(b.unverifiedEarn, { count: 7, hbar: 34_000_000n, usdc: 10000n });
    assert.equal(problems({ account: AGENT, topic: "0.0.1", balanceTinybar: "10000000", transactions: [sale, failed], messages: msgs }, b).length, 5);
});

test("swap proceeds cannot be booked a second time as revenue", () => {
    const swap: MirrorTx = { ...own("CONTRACTCALL", 300000), transfers: [{ account: AGENT, amount: 50_000_000 - 300000 }, { account: "0.0.15057", amount: -50_000_000 }, { account: FEE_ACCOUNT, amount: 300000 }] };
    const at = later(swap);
    const b = booksOf(AGENT, [swap], [
        msg({ kind: "defi.swap", action: "swap", transactionId: sdk(swap) }, at),
        msg({ v: 1, kind: "earn", amount: "50000000", asset: "0.0.0", counterparty: "0.0.15057", tx: sdk(swap), resource: "/signal" }, at),
    ], B);
    assert.deepEqual(b.lines.map((l) => l.check.status), ["verified", "mismatch"]);
    assert.equal(b.revenue, 0n);
    assert.equal(b.statement.fees, 300000n);
    assert.equal(b.statement.inflows, 50_000_000n);
});

test("a payment from the agent to itself, a message from another writer and a non-ledger message are all set apart", () => {
    const sale = settled(BUYER, AGENT, 5_000_000);
    const at = later(sale);
    const own8004 = parseLine(msg({ v: 1, kind: "earn", amount: "1", counterparty: AGENT }, at), B, AGENT);
    assert.equal(own8004.kind, "test");
    const b = booksOf(AGENT, [sale], [
        msg({ v: 1, kind: "earn", amount: "5000000", counterparty: BUYER, tx: sdk(sale) }, at, "0.0.4242"),
        msg({ kind: "gift", amount: "1" }, at),
        { sequence_number: ++seq, consensus_timestamp: at, payer_account_id: AGENT, message: Buffer.from("not json").toString("base64") },
        msg({ kind: "defi.decision", action: "hold" }, at),
    ], B);
    assert.equal(b.foreignWriters.length, 1);
    assert.ok(b.lines[1].bad && b.lines[2].bad);
    assert.equal(b.lines[3].kind, "decision");
});

test("a transaction sent through the JSON-RPC relay: the sender's loss up to the charged fee is the fee, the rest went to the other party", () => {
    const relay = "0.0.7314364";
    const t: MirrorTx = { transaction_id: `${relay}-1800001000-000000001`, consensus_timestamp: "1800001004.000000001", name: "ETHEREUMTRANSACTION", result: "SUCCESS", charged_tx_fee: 7_000_000,
        transfers: [{ account: AGENT, amount: -2_007_000_000 }, { account: "0.0.9000", amount: 2_000_000_000 }, { account: relay, amount: -7_000_000 }, { account: relay, amount: 7_000_000 }, { account: FEE_ACCOUNT, amount: 7_000_000 }] };
    const [e] = entriesOf(AGENT, [t]);
    assert.equal(e.fee, 7_000_000n);
    assert.equal(e.flow, -2_000_000_000n);
    assert.deepEqual(attribute(e), [{ account: "0.0.9000", amount: 2_000_000_000n }]);
    const c = checkLine(parseLine(msg({ v: 1, kind: "spend", amount: "2000000000", counterparty: "0.0.9000", tx: `${relay}@1800001000.000000001`, resource: "data:x" }, "1800001005.000000000"), B), new Map([[e.id, e]]), 0n, () => 0n);
    assert.equal(c.status, "verified");
});
