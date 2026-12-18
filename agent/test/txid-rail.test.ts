// hedera-txid fallback rail, offline: the mirror node is stubbed; nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoFor, parseTxId, termsFor, TxidBook, validSecret, verifyTxidPayment } from "../src/txid-rail.js";

const PAYTO = "0.0.5005", BUYER = "0.0.9001", FACILITATOR = "0.0.7000", PRICE = "100";
const SECRET = "s".repeat(20) + "_-0123456789ABC";
const NOW = 1_800_000_000_000;
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

type Tx = Record<string, unknown>;
const tx = (over: Tx = {}, id = `${BUYER}-1799999990-1`): Tx => ({
    name: "CRYPTOTRANSFER", result: "SUCCESS", transaction_id: id, scheduled: false, nonce: 0,
    consensus_timestamp: "1799999995.000000001", memo_base64: b64(memoFor(SECRET)),
    transfers: [{ account: PAYTO, amount: 100 }, { account: BUYER, amount: -100 }, { account: BUYER, amount: -5 }, { account: "0.0.98", amount: 5 }],
    ...over,
});
const mirror = (status: number, transactions?: Tx[]) => {
    const calls: string[] = [];
    const fn = (async (url: string) => { calls.push(url); return { status, ok: status < 300, json: async () => ({ transactions }) }; }) as unknown as typeof fetch;
    return Object.assign(fn, { calls });
};
const check = (fetchFn: typeof fetch, over: Partial<Parameters<typeof verifyTxidPayment>[0]> = {}) =>
    verifyTxidPayment({ mirror: "https://m", txId: `${BUYER}@1799999990.1`, secret: SECRET, payTo: PAYTO, price: PRICE, maxAgeSec: 3600, fetchFn, nowMs: NOW, ...over });

test("parseTxId: both printed forms, nothing else", () => {
    assert.deepEqual(parseTxId("0.0.9001@1799999990.000000001"), { mirror: "0.0.9001-1799999990-000000001", payer: "0.0.9001" });
    assert.deepEqual(parseTxId(" 0.0.9001-1799999990-1 "), { mirror: "0.0.9001-1799999990-1", payer: "0.0.9001" });
    for (const bad of ["", "nonsense", "0.0.0@1.1", "0.0.9001@1.1-1", "0.0.9001@1799999990", "1.2.3@1.1", undefined]) assert.equal(parseTxId(bad), undefined, String(bad));
});

test("secret and memo", () => {
    assert.ok(validSecret(SECRET));
    assert.ok(!validSecret("short"));
    assert.ok(!validSecret("x".repeat(40) + "!"));
    assert.match(memoFor(SECRET), /^x402:[0-9a-f]{64}$/);
    assert.ok(memoFor(SECRET).length <= 100, "fits a Hedera memo");
});

test("a good payment passes, and the mirror path uses the mirror form", async () => {
    const m = mirror(200, [tx()]);
    const v = await check(m);
    assert.deepEqual(v, { ok: true, txId: `${BUYER}-1799999990-1`, payer: BUYER, paid: "100", consensusTimestamp: "1799999995.000000001" });
    assert.equal(m.calls[0], `https://m/api/v1/transactions/${BUYER}-1799999990-1`);
});

test("refusals", async () => {
    const no = async (fetchFn: typeof fetch, re: RegExp, over = {}) => { const v = await check(fetchFn, over); assert.equal(v.ok, false); assert.match((v as any).reason, re); return v; };
    const lag = await no(mirror(404), /not indexed/);
    assert.equal((lag as any).retryAfterSec, 5);
    await no(mirror(500), /mirror node error 500/);
    await no(mirror(200, [tx()]), /not a Hedera transaction id/, { txId: "bad" });
    await no(mirror(200, [tx()]), /x-payment-secret/, { secret: "short" });
    await no(mirror(200, [tx({ result: "INSUFFICIENT_PAYER_BALANCE" })]), /result INSUFFICIENT/);
    await no(mirror(200, [tx({ name: "CONSENSUSSUBMITMESSAGE" })]), /not a CRYPTOTRANSFER/);
    await no(mirror(200, [tx({ scheduled: true })]), /no top-level/);
    await no(mirror(200, [tx({ nonce: 1 })]), /no top-level/);
    await no(mirror(200, [tx({ memo_base64: b64("x402:" + "0".repeat(64)) })]), /memo does not commit/);
    await no(mirror(200, [tx({ memo_base64: undefined })]), /memo does not commit/);
    await no(mirror(200, [tx()]), /memo does not commit/, { secret: "t".repeat(40) }); // someone else's tx id, their own secret
    await no(mirror(200, [tx({ consensus_timestamp: "1799990000.0" })]), /older than 3600/);
    await no(mirror(200, [tx({ transfers: [{ account: PAYTO, amount: 50 }, { account: BUYER, amount: -55 }] })]), /paid 50 tinybar.*need 100/);
    // HBAR from an allowance: the sender of the transaction only pays the fee.
    await no(mirror(200, [tx({ transfers: [{ account: PAYTO, amount: 100 }, { account: "0.0.4444", amount: -100 }, { account: BUYER, amount: -5 }] })]), /did not come from 0\.0\.9001/);
    // An exact-scheme settlement: the id names the facilitator, which pays only the fee.
    const exactId = `${FACILITATOR}-1799999990-2`;
    await no(mirror(200, [tx({ transfers: [{ account: PAYTO, amount: 100 }, { account: BUYER, amount: -100 }, { account: FACILITATOR, amount: -5 }] }, exactId)]), /did not come from 0\.0\.7000/, { txId: exactId });
    await no(mirror(200, [tx({}, `${PAYTO}-1799999990-1`)]), /agent's own account/, { txId: `${PAYTO}-1799999990-1` });
});

test("TxidBook: one call per id, across restarts; reserve blocks a concurrent second use; release frees it", () => {
    const file = join(mkdtempSync(join(tmpdir(), "txid-")), "used.jsonl");
    const a = new TxidBook(file);
    assert.ok(a.reserve("0.0.1-1-1"));
    assert.ok(!a.reserve("0.0.1-1-1"), "in flight");
    a.release("0.0.1-1-1");
    assert.ok(a.reserve("0.0.1-1-1"), "a failed check frees the id");
    a.spend("0.0.1-1-1", "hedera-txid");
    a.spend("0.0.2-2-2", "exact");
    a.spend("0.0.2-2-2", "exact"); // written once
    const b = new TxidBook(file);
    assert.ok(b.has("0.0.1-1-1") && b.has("0.0.2-2-2"));
    assert.ok(!b.reserve("0.0.2-2-2"), "an id settled on the exact rail cannot be used here");
    assert.ok(b.reserve("0.0.3-3-3"));
});

test("terms carry the price, payee and memo rule", () => {
    const t = termsFor({ network: "hedera:testnet", payTo: PAYTO, amount: "5000000", maxAgeSec: 3600 });
    assert.equal(t.scheme, "hedera-txid");
    assert.equal(t.amount, "5000000");
    assert.equal(t.payTo, PAYTO);
    assert.match(t.memo, /^x402:/);
});
