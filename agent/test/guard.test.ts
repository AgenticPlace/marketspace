// Offline tests: the spend policy, and the guarded signer that wraps @x402/hedera's real signer.
//   npx tsx --test test/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getNetForAccount, inspectHederaTransaction, PrivateKey } from "@x402/hedera";
import { SpendPolicy } from "../src/policy.js";
import { guardedSigner } from "../src/keyed.js";

const ME = "0.0.5005";
const SHOP = "0.0.6006";
const FEE_PAYER = "0.0.7162784"; // Blocky402's testnet fee payer, from its /supported answer
const cfg = { network: "hedera:testnet", assets: ["0.0.0"], maxPerPayment: 100_000_000n, maxPerDay: 150_000_000n, denyPayTo: [ME] };
const req = (amount: string, over: Record<string, unknown> = {}) =>
    ({ scheme: "exact", network: "hedera:testnet", amount, asset: "0.0.0", payTo: SHOP, maxTimeoutSeconds: 180, extra: { feePayer: FEE_PAYER }, ...over }) as any;

test("policy: caps, network, asset, payees", () => {
    const p = new SpendPolicy(cfg);
    p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "100000000", payTo: SHOP });
    assert.throws(() => p.check({ network: "hedera:mainnet", asset: "0.0.0", amount: "1", payTo: SHOP }), /network/);
    assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.456858", amount: "1", payTo: SHOP }), /asset/);
    assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "100000001", payTo: SHOP }), /per-payment/);
    assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "0", payTo: SHOP }), /positive/);
    assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "1e8", payTo: SHOP }), /whole number/);
    assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "1", payTo: ME }), /denied/);
});

test("policy: the daily cap survives a restart", () => {
    const f = join(mkdtempSync(join(tmpdir(), "ap-")), "spend.jsonl");
    const p = new SpendPolicy(cfg, f);
    p.record({ ts: Date.now(), amount: "100000000", asset: "0.0.0", payTo: SHOP });
    const again = new SpendPolicy(cfg, f); // a restarted daemon reads its books back
    assert.throws(() => again.check({ network: "hedera:testnet", asset: "0.0.0", amount: "60000000", payTo: SHOP }), /daily cap/);
    again.check({ network: "hedera:testnet", asset: "0.0.0", amount: "50000000", payTo: SHOP });
    assert.equal(readFileSync(f, "utf8").trim().split("\n").length, 1);
    // spend older than 24 h no longer counts
    assert.equal(again.spentLast24h("0.0.0", Date.now() + 86_400_001), 0n);
});

test("guarded signer: signs within policy, and the signed bytes move exactly the asked amount", async () => {
    const key = PrivateKey.generateECDSA();
    const signed: string[] = [];
    const s = guardedSigner(ME, key, "hedera:testnet", new SpendPolicy(cfg), (r) => signed.push(r.tx));
    const b64 = await s.createPartiallySignedTransferTransaction(req("25000000"));
    const t = inspectHederaTransaction(b64);
    assert.equal(getNetForAccount(t.hbarTransfers, ME), -25_000_000n);
    assert.equal(getNetForAccount(t.hbarTransfers, SHOP), 25_000_000n);
    assert.equal(t.hasNonTransferOperations, false);
    assert.equal(signed.length, 1);
});

test("guarded signer: refuses before signing when policy says no", async () => {
    const s = guardedSigner(ME, PrivateKey.generateECDSA(), "hedera:testnet", new SpendPolicy(cfg), () => assert.fail("must not sign"));
    await assert.rejects(s.createPartiallySignedTransferTransaction(req("200000000")), /per-payment/);
    await assert.rejects(s.createPartiallySignedTransferTransaction(req("1", { payTo: ME })), /denied/);
    await assert.rejects(s.createPartiallySignedTransferTransaction(req("1", { network: "hedera:mainnet" })), /network/);
});

test("guarded signer: a reserved spend counts even if the payment never settles", async () => {
    const p = new SpendPolicy(cfg);
    const s = guardedSigner(ME, PrivateKey.generateECDSA(), "hedera:testnet", p, () => {});
    await s.createPartiallySignedTransferTransaction(req("100000000"));
    await assert.rejects(s.createPartiallySignedTransferTransaction(req("60000000")), /daily cap/);
});

// x402 audit (AgenticPlace/x402 AUDIT.md, 2026-12-14)
test("guarded signer: refuses a 402 that names the agent itself as feePayer", async () => {
    const s = guardedSigner(ME, PrivateKey.generateECDSA(), "hedera:testnet", new SpendPolicy(cfg), () => assert.fail("must not sign"));
    await assert.rejects(s.createPartiallySignedTransferTransaction(req("1000", { extra: { feePayer: ME } })), /network fee/);
});

test("policy: a denied Hedera payee is denied however it is spelled", () => {
    const p = new SpendPolicy(cfg);
    for (const payTo of ["0.0.05005", "0.0.5005-abcde", " 0.0.5005"]) assert.throws(() => p.check({ network: "hedera:testnet", asset: "0.0.0", amount: "1", payTo }), /denied/, payTo);
});
