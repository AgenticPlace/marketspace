// Live, read-only checks against Hedera testnet (no key, nothing sent). Run with LIVE=1; skipped otherwise.
//   LIVE=1 npx tsx --test test/saucer.live.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { SAUCER_TESTNET as S } from "../src/saucer/config.js";
import { SEL, t } from "../src/saucer/abi.js";
import { exchangeRate, getPool, quoteExactInput, readUint } from "../src/saucer/rpc.js";

const live = process.env.LIVE === "1";
const SAUCE = "0x0000000000000000000000000000000000120f46"; // testnet SAUCE 0.0.1183558

test("live: getPool finds SAUCE/WHBAR with the WHBAR token, not the wrapper contract", { skip: !live }, async () => {
    assert.equal((await getPool(S.rpc, S.factory.evm, S.whbarToken.evm, SAUCE, 3000)).toLowerCase(), "0x37814edc1ae88cf27c0c346648721fb04e7e0ae7");
    assert.equal(BigInt(await getPool(S.rpc, S.factory.evm, S.whbarContract.evm, SAUCE, 3000)), 0n);
});

test("live: QuoterV2 quotes 1 HBAR -> SAUCE through our path encoding", { skip: !live }, async () => {
    const out = await quoteExactInput(S.rpc, S.quoter.evm, [S.whbarToken.evm, SAUCE], [3000], 100_000_000n);
    assert.ok(out > 0n, `quote ${out}`);
    console.log(`1 HBAR -> ${out} SAUCE units (6 dp)`);
});

test("live: tick spacing 60, fees and the exchange rate read as documented", { skip: !live }, async () => {
    assert.equal(await readUint(S.rpc, S.factory.evm, SEL.feeAmountTickSpacing, [t.uint], [3000]), 60n);
    const create = await readUint(S.rpc, S.factory.evm, SEL.poolCreateFee);
    const mint = await readUint(S.rpc, S.factory.evm, SEL.mintFee);
    const rate = await exchangeRate(S.mirror);
    assert.ok(rate.cent_equivalent > 0 && rate.hbar_equivalent > 0);
    console.log(`poolCreateFee ${create} tinycent ($${Number(create) / 1e10}), mintFee ${mint} tinycent ($${Number(mint) / 1e10}), ${rate.cent_equivalent}/${rate.hbar_equivalent} cents/HBAR`);
});
