// Adaptive prices, the fee meter and the offer prices they produce. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BalanceWatch, modeFor, priceFor, type PricingConfig } from "../src/pricing.js";
import { FeeMeter, mirrorTxId } from "../src/fees.js";
import { offersFor, type Market } from "../src/rails.js";

const cfg: PricingConfig = { floorTinybar: "2000000000", minTinybar: "500000000", raiseBps: 5000 };

test("mode: normal at or above the floor, raised below it, conserve below the minimum; unknown balance = normal", () => {
    assert.equal(modeFor(2_000_000_000n, cfg), "normal");
    assert.equal(modeFor(1_999_999_999n, cfg), "raised");
    assert.equal(modeFor(500_000_000n, cfg), "raised");
    assert.equal(modeFor(499_999_999n, cfg), "conserve");
    assert.equal(modeFor(undefined, cfg), "normal");
    assert.equal(modeFor(1n, undefined), "normal");
    assert.throws(() => modeFor(1n, { ...cfg, minTinybar: "3000000000" }), /must not exceed/);
});

test("price: +50% when raised or conserving, rounded up; list price when normal", () => {
    assert.equal(priceFor("5000000", "normal", cfg), "5000000");
    assert.equal(priceFor("5000000", "raised", cfg), "7500000");
    assert.equal(priceFor("10000", "conserve", cfg), "15000");
    assert.equal(priceFor("3", "raised", cfg), "5", "4.5 rounds up to 5");
    assert.throws(() => priceFor("1", "raised", { ...cfg, raiseBps: 60_000 }), /raiseBps/);
});

test("offers: every rail is raised together", () => {
    const m: Market = { agent: "a", prices: { signal: "5000000" }, base: { enabled: true, prices: { signal: "10000" } } };
    const o = offersFor("signal", m, "hedera:testnet", "0.0.1", "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", (x) => priceFor(x, "raised", cfg));
    assert.deepEqual(o.map((x) => x.price.amount), ["7500000", "15000"]);
});

test("balance watch: caches for refreshSec and keeps the last value when the mirror fails", async () => {
    let t = 0, calls = 0, fail = false;
    const w = new BalanceWatch(async () => { calls++; if (fail) throw new Error("down"); return 42n; }, 60, () => t);
    t = 61_000;
    assert.equal(await w.balance(), 42n);
    t = 90_000;
    assert.equal(await w.balance(), 42n);
    assert.equal(calls, 1, "cached");
    fail = true; t = 200_000;
    assert.equal(await w.balance(), 42n, "last known value on error");
});

test("fees: ledger tx ids become one batched spend line from charged_tx_fee; unindexed ids wait", async () => {
    assert.equal(mirrorTxId("0.0.5005@1796285200.772965211"), "0.0.5005-1796285200-772965211");
    assert.throws(() => mirrorTxId("nope"), /not a Hedera transaction id/);
    const indexed = new Map([["0.0.5005-1-1", 1475862], ["0.0.5005-2-2", 1500000]]);
    const fake = (async (url: string) => {
        const id = url.split("/").pop()!;
        if (!indexed.has(id)) return new Response("{}", { status: 404 });
        return new Response(JSON.stringify({ transactions: [{ transaction_id: id, charged_tx_fee: indexed.get(id) }] }));
    }) as typeof fetch;
    const m = new FeeMeter("https://mirror", fake);
    m.track("0.0.5005@1.1"); m.track("0.0.5005@2.2"); m.track("0.0.5005@3.3"); m.track(undefined);
    const line = await m.flush();
    assert.deepEqual([line!.amount, line!.count, line!.resource, line!.kind], ["2975862", 2, "hedera:fees", "spend"]);
    assert.equal(m.queued, 1, "the unindexed one waits for the next flush");
    indexed.set("0.0.5005-3-3", 1000);
    assert.equal((await m.flush())!.amount, "1000");
    assert.equal(await m.flush(), undefined, "nothing queued, no line");
});
