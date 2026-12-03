// Allowance draws: policy parsing, the keyless decision, signerd's checks, and the inspection of signed bytes. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AccountId, Hbar, PrivateKey, TransactionId, TransferTransaction, TokenId } from "@hiero-ledger/sdk";
import { allowancePolicyFrom, buildDraw, checkDraw, decideDraw, inspectDraw } from "../src/allowance.js";

const H = 100_000_000n;
const cfg = { owner: "0.0.42", maxPerDrawTinybar: String(20n * H), maxPerDayTinybar: String(50n * H), floatCeilingTinybar: String(60n * H), drawBelowTinybar: String(10n * H), drawToTinybar: String(40n * H) };
const P = allowancePolicyFrom(cfg)!;
const AGENT = "0.0.11711769", OWNER = "0.0.42";
const key = PrivateKey.generateECDSA();
// Freeze offline: a fixed node and transaction id, the agent as payer, as signerd's client would set them.
const freeze = (tx: TransferTransaction, payer = AGENT) =>
    tx.setNodeAccountIds([AccountId.fromString("0.0.3")]).setTransactionId(TransactionId.generate(payer)).freeze();
const signed = async (tx: TransferTransaction, payer?: string) => (await freeze(tx, payer).sign(key)).toBytes();

test("policy: off without an owner; whole tinybars only; drawTo between drawBelow and the ceiling", () => {
    assert.equal(allowancePolicyFrom({ owner: "" }), undefined);
    assert.equal(allowancePolicyFrom(undefined), undefined);
    assert.throws(() => allowancePolicyFrom({ ...cfg, owner: "0x80" }), /not an account id/);
    assert.throws(() => allowancePolicyFrom({ ...cfg, maxPerDrawTinybar: "1.5" }), /whole number/);
    assert.throws(() => allowancePolicyFrom({ ...cfg, drawToTinybar: cfg.drawBelowTinybar }), /above drawBelow/);
    assert.throws(() => allowancePolicyFrom({ ...cfg, drawToTinybar: String(70n * H) }), /float ceiling|floatCeiling/);
    assert.equal(P.maxPerDraw, 20n * H);
});

test("decideDraw (keyless): hold above the trigger or when unknown; else draw toward drawTo, capped per draw", () => {
    assert.equal(decideDraw(undefined, P).action, "hold");
    assert.equal(decideDraw(10n * H, P).action, "hold");
    assert.deepEqual([decideDraw(9n * H, P).action, decideDraw(9n * H, P).amount], ["draw", 20n * H]); // 31 wanted, capped at 20
    assert.equal(decideDraw(25n * H, P).action, "hold");
    const d = decideDraw(5n * H, { ...P, maxPerDraw: 100n * H });
    assert.equal(d.amount, 35n * H);
});

test("checkDraw (signerd): per-draw, 24 h, float ceiling, and what is left on the allowance", () => {
    checkDraw(P, 20n * H, 0n, 5n * H, 100n * H);
    assert.throws(() => checkDraw(P, 0n, 0n, 0n, null), /positive/);
    assert.throws(() => checkDraw(P, 21n * H, 0n, 0n, null), /per-draw cap/);
    assert.throws(() => checkDraw(P, 20n * H, 40n * H, 0n, null), /daily cap/);
    assert.throws(() => checkDraw(P, 20n * H, 0n, 45n * H, null), /float ceiling/);
    assert.throws(() => checkDraw(P, 20n * H, 0n, 0n, 5n * H), /left on 0.0.42's allowance/);
    checkDraw(P, 20n * H, 0n, 0n, null); // allowance unknown: the network still enforces it
});

test("inspectDraw: the built draw passes; owner entry is approved, the agent pays", async () => {
    inspectDraw(await signed(buildDraw(OWNER, AGENT, 7n * H)), OWNER, AGENT, 7n * H);
});

test("inspectDraw refuses: a different amount, a third payee, an unapproved debit, a token leg, the owner as payer", async () => {
    const t = (n: bigint) => Hbar.fromTinybars(n.toString());
    const b = await signed(buildDraw(OWNER, AGENT, 7n * H));
    assert.throws(() => inspectDraw(b, OWNER, AGENT, 6n * H), /exactly the amount/);
    const third = await signed(new TransferTransaction().addApprovedHbarTransfer(OWNER, t(-7n * H)).addHbarTransfer(AGENT, t(6n * H)).addHbarTransfer("0.0.666", t(1n * H)));
    assert.throws(() => inspectDraw(third, OWNER, AGENT, 7n * H), /3 HBAR entries/);
    const plain = await signed(new TransferTransaction().addHbarTransfer(OWNER, t(-7n * H)).addHbarTransfer(AGENT, t(7n * H)));
    assert.throws(() => inspectDraw(plain, OWNER, AGENT, 7n * H), /approved debit/);
    const tok = await signed(buildDraw(OWNER, AGENT, 7n * H).addTokenTransfer(TokenId.fromString("0.0.15058"), AGENT, 1).addTokenTransfer(TokenId.fromString("0.0.15058"), OWNER, -1));
    assert.throws(() => inspectDraw(tok, OWNER, AGENT, 7n * H), /token or NFT/);
    const ownerPays = await signed(buildDraw(OWNER, AGENT, 7n * H), OWNER);
    assert.throws(() => inspectDraw(ownerPays, OWNER, AGENT, 7n * H), /spender must pay the fee/);
    const reversed = await signed(new TransferTransaction().addApprovedHbarTransfer(AGENT, t(-7n * H)).addHbarTransfer(OWNER, t(7n * H)));
    assert.throws(() => inspectDraw(reversed, OWNER, AGENT, 7n * H), /approved debit|credit/);
});
