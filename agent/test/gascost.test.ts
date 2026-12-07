// The Drawbridge page's cost calculator (www/drawbridge/gascost.js) against three live receipts (2026-12-04):
// gas used × effective price (+ Base's L1 data fee), the LayerZero fee from the send library's events, the Troll fee from
// TollTaken, the refund, and the moat-paid return fee from AckFunded. Hedera numbers checked against the mirror node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-ignore plain JS module served to the browser
import { costOf, senderTotal, expectedToll } from "../../www/drawbridge/gascost.js";

const fx = JSON.parse(readFileSync(new URL("./fixtures/drawbridge-receipts.json", import.meta.url), "utf8"));
const TINY = 10n ** 10n;

test("Base raise: gas + L1 fee, LayerZero fee, Troll fee and its split, refund", () => {
    const c = costOf(fx.baseRaise.receipt, fx.baseRaise.tx, 1n);
    assert.equal(c.gasUsed, 469184n);
    assert.equal(c.gasPrice, 6000000n);
    assert.equal(c.gasCost, 469184n * 6000000n + BigInt(fx.baseRaise.receipt.l1Fee));
    assert.equal(c.lzFee, 186389840205278n + 9049345856067n, "executor + DVN");
    assert.deepEqual(c.toll, { callFee: 2601138000000n, toll: 3022010969342n, toMoat: 2861251799999n, tfee: 160759169343n });
    assert.equal(c.toll.toMoat + c.toll.tfee, c.toll.toll, "the split conserves the toll");
    assert.equal(c.refund, 3000000000000000n - c.lzFee - c.toll.toll);
    assert.equal(c.relayed, false);
    // the same raise inside a relayer's transaction (a smart account): outer value 0, another sender: no refund is claimed
    const r = costOf({ ...fx.baseRaise.receipt, from: "0xb01caea8c6c47bbf4f4b4c5080ca642043359c2e" }, { ...fx.baseRaise.tx, value: "0x0" }, 1n);
    assert.equal(r.relayed, true);
    assert.equal(r.refund, null);
});

test("Hedera raise: tinybar events scaled to weibars; gas cost = the mirror node's charged fee", () => {
    const c = costOf(fx.hederaRaise.receipt, fx.hederaRaise.tx, TINY);
    assert.equal(c.gasCost, 81040293n * TINY, "charged_tx_fee 81,040,293 tinybars");
    assert.equal(c.lzFee, 223916459n * TINY, "= the value the bridge sent the endpoint (mirror actions)");
    assert.equal(c.toll!.toll, 85055789n * TINY);
    const t = senderTotal([c]);
    assert.equal(t.total, (81040293n + 223916459n + 85055789n) * TINY, "3.9001 HBAR");
});

test("Hedera delivery (hop 1): executor-paid gas and the moat-paid return fee", () => {
    const c = costOf(fx.hederaDelivery.receipt, fx.hederaDelivery.tx, TINY);
    assert.equal(c.gasUsed, 1099793n);
    assert.equal(c.ackFee, 214600724n * TINY);
    assert.equal(c.lzFee, c.ackFee, "the return message's LayerZero fee is exactly what the moat paid");
    assert.equal(c.toll, null);
});

test("expected toll before sending = (the raise's gas - 28,000) × price × 1.1618…, within 2 % of the live tolls, never below", () => {
    assert.equal(expectedToll(100000n, 10n ** 9n), (72000n * 10n ** 9n * 1161803398874989485n) / 10n ** 18n);
    // live raises, 2026-12-07 (test/logs/2026-12-07/drawbridge-quote-vs-receipt.log): gas used, charged price, toll taken
    for (const [gasUsed, price, toll] of [[435950n, 170n, 80461809n], [422701n, 6000000n, 2750790n * 10n ** 6n]] as const) {
        const e = expectedToll(gasUsed, price);
        assert.ok(e >= toll && e * 100n <= toll * 102n, `expected ${e}, charged ${toll}`);
    }
    const c = costOf(fx.baseRaise.receipt, fx.baseRaise.tx, 1n);
    assert.equal(c.toll.toll, (c.toll.callFee * 1161803398874989485n) / 10n ** 18n);
});

test("gas settings: low traffic sends every speed at the floor; busy orders Priority > Fast > Standard; no compounding", async () => {
    // @ts-ignore plain JS module
    const { tierTip } = await import("../../www/drawbridge/gascost.js");
    const g = (n: bigint) => "0x" + n.toString(16);
    const hist = (ratio: number, p25: bigint, p50: bigint, p90: bigint) => ({ baseFeePerGas: Array(11).fill(g(5_000_000n)), gasUsedRatio: Array(10).fill(ratio), reward: Array(10).fill([g(p25), g(p50), g(p90)]) });
    const quiet = hist(0.018, 0n, 1_000_000n, 64_000_000_000n); // Base Sepolia today, plus one huge outlier tip of our own
    for (const [pct, mul] of [[0, 4n], [1, 5n], [2, 5n]] as const) assert.equal(tierTip(quiet, pct, mul).tip, 1_000_000n, "quiet: the floor, whatever the history says");
    const busy = hist(0.93, 2_000_000n, 10_000_000n, 80_000_000n);
    const s = tierTip(busy, 0, 4n).tip, f = tierTip(busy, 1, 5n).tip, p = tierTip(busy, 2, 5n).tip;
    assert.deepEqual([s, f, p], [2_000_000n, 12_500_000n, 100_000_000n]);
    assert.ok(p > f && f > s, "Priority outbids Fast outbids Standard");
    assert.equal(tierTip(hist(0.9, 1n, 1n, 10n ** 12n), 2, 5n).tip, 500_000_000n, "the ceiling holds");
    assert.equal(tierTip(busy, 2, 5n).maxFee, 2n * 5_000_000n + 100_000_000n);
});
