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
    assert.deepEqual(c.toll, { callFee: 2601138000000n, toll: 3022010969342n, toMoat: 2861251799999n, toRoyalT: 160759169343n });
    assert.equal(c.toll.toMoat + c.toll.toRoyalT, c.toll.toll, "the split conserves the toll");
    assert.equal(c.refund, 3000000000000000n - c.lzFee - c.toll.toll);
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

test("expected toll before sending = (gas + 42,000) × price × 1.1618…, matching TollTaken's ratio", () => {
    assert.equal(expectedToll(100000n, 10n ** 9n), (142000n * 10n ** 9n * 1161803398874989485n) / 10n ** 18n);
    const c = costOf(fx.baseRaise.receipt, fx.baseRaise.tx, 1n);
    assert.equal(c.toll.toll, (c.toll.callFee * 1161803398874989485n) / 10n ** 18n);
});
