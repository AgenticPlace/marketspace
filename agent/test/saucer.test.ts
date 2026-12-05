// Offline tests: the SaucerSwap ABI coding (against Foundry's `cast calldata`), the swap guard, the math, the
// treasury decision, and the swap sequence signerd runs (side effects faked). New work, 2026-12-03.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeExactInput, decodeMulticall, decodePath, decodeUnwrap, encodeCall, encodePath, EXACT_INPUT, MINT_PARAMS, SEL, t } from "../src/saucer/abi.js";
import { buildSwapCall, inspectSwapCall, SwapPolicy } from "../src/saucer/swap.js";
import { executeSwap } from "../src/saucer/execute.js";
import { alignTick, amount0ForAmount1, isqrt, minOut, rangeTicks, seedPriceRaw, sqrtPriceX96, tinycentToTinybar } from "../src/saucer/math.js";
import { decideSweep } from "../src/defi.js";

const fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "saucer-abi.json"), "utf8"));
const WHBAR = "0x0000000000000000000000000000000000003ad2";
const SAUCE = "0x0000000000000000000000000000000000120f46";
const ROUTER = "0x0000000000000000000000000000000000159398";
const ME = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const TOK = "0x0000000000000000000000000000000000abcdef";

// ── ABI: byte-for-byte equal to cast ────────────────────────────────────────────────────────────────────────────
test("abi: path, quote, exactInput, unwrap, multicall equal cast calldata", () => {
    assert.equal(encodePath([WHBAR, SAUCE], [3000]), fx.path);
    assert.equal(encodeCall(SEL.quoteExactInput, [t.bytes, t.uint], [fx.path, 100_000_000n]), fx.quote);
    const ei = encodeCall(SEL.exactInput, [EXACT_INPUT], [[fx.path, ROUTER, 1796300000n, 5_000_000n, 123456n]]);
    assert.equal(ei, fx.exactInput);
    const uw = encodeCall(SEL.unwrapWHBAR, [t.uint, t.address], [123456n, ME]);
    assert.equal(uw, fx.unwrap);
    assert.equal(encodeCall(SEL.multicall, [t.array(t.bytes)], [[ei, uw]]), fx.multicallSwap);
});

test("abi: pool creation, mint (negative int24 ticks), getPool, tick spacing equal cast calldata", () => {
    const cr = encodeCall(SEL.createAndInitializePoolIfNecessary, [t.address, t.address, t.uint, t.uint], [WHBAR, TOK, 3000, 1n << 96n]);
    assert.equal(cr, fx.create);
    assert.equal(encodeCall(SEL.multicall, [t.array(t.bytes)], [[cr, "0x" + SEL.refundETH]]), fx.multicallCreate);
    const mint = encodeCall(SEL.mint, [MINT_PARAMS], [[WHBAR, TOK, 3000, -887220, 887220, 100_000_000n, 2_000_000n, 0n, 0n, ME, 1796300000n]]);
    assert.equal(mint, fx.mint);
    assert.equal(encodeCall(SEL.getPool, [t.address, t.address, t.uint], [WHBAR, SAUCE, 3000]), fx.getPool);
    assert.equal(encodeCall(SEL.feeAmountTickSpacing, [t.uint], [3000]), fx.tickSpacing);
    for (const k of ["poolCreateFee", "mintFee", "refundETH", "slot0"] as const) assert.equal("0x" + SEL[k], fx.selectors[k]);
});

test("abi: decoders read back what cast wrote", () => {
    const [ei, uw] = decodeMulticall(fx.multicallSwap);
    const p = decodeExactInput(ei);
    assert.deepEqual(decodePath(p.path), { tokens: [WHBAR, SAUCE], fees: [3000] });
    assert.equal(p.recipient, ROUTER);
    assert.equal(p.amountIn, 5_000_000n);
    assert.equal(p.amountOutMinimum, 123456n);
    assert.deepEqual(decodeUnwrap(uw), { amountMinimum: 123456n, recipient: ME.toLowerCase() });
    assert.throws(() => encodePath([WHBAR], [3000]), /tokens = fees \+ 1/);
    assert.throws(() => encodeCall(SEL.multicall, [t.address], ["0x12"]), /bad address/);
});

// ── the guard: the exact bytes signerd signs ────────────────────────────────────────────────────────────────────
const NOW = 1_796_300_000_000;
const want = { router: ROUTER, tokenIn: TOK, tokenOut: WHBAR, fee: 3000, amountIn: 2_000_000n, minOut: 9_000_000n, recipient: ME };
const good = (over: Partial<typeof want> & { deadline?: bigint } = {}) =>
    buildSwapCall({ ...want, deadline: BigInt(NOW / 1000 + 60), ...over });

test("guard: accepts exactly the policy swap", () => {
    inspectSwapCall(good(), want, NOW, 300);
});

test("guard: refuses every tampered field", () => {
    const cases: [string, string, RegExp][] = [
        ["recipient not router", good({ router: ME }), /recipient must be the router/],
        ["other token in", good({ tokenIn: SAUCE }), /path/],
        ["reversed path", good({ tokenIn: WHBAR, tokenOut: TOK }), /path/],
        ["other fee", good({ fee: 10000 }), /path/],
        ["bigger amountIn", good({ amountIn: 3_000_000n }), /amountIn/],
        ["lower floor", good({ minOut: 1n }), /amountOutMinimum/],
        ["HBAR elsewhere", good({ recipient: "0x000000000000000000000000000000000000bad1" }), /HBAR must go to the agent/],
        ["deadline too far", good({ deadline: BigInt(NOW / 1000 + 3600) }), /deadline/],
        ["deadline past", good({ deadline: BigInt(NOW / 1000 - 1) }), /deadline/],
    ];
    for (const [name, data, re] of cases) assert.throws(() => inspectSwapCall(data, want, NOW, 300), re, name);
    const ei = decodeMulticall(good())[0];
    const three = encodeCall(SEL.multicall, [t.array(t.bytes)], [[ei, ei, ei]]);
    assert.throws(() => inspectSwapCall(three, want, NOW, 300), /3 calls/);
});

// ── math ────────────────────────────────────────────────────────────────────────────────────────────────────────
test("math: isqrt, sqrtPriceX96, fee conversion, ticks", () => {
    assert.equal(isqrt(0n), 0n);
    assert.equal(isqrt(10n ** 36n), 10n ** 18n);
    assert.equal(isqrt(99n), 9n);
    assert.equal(sqrtPriceX96(1n, 1n), 1n << 96n);
    // testnet, read 2026-12-03: poolCreateFee 1e11 tinycent ($10) at 146460 cents / 30000 HBAR -> 204.83... HBAR
    const rate = { cent_equivalent: 146460, hbar_equivalent: 30000 };
    assert.equal(tinycentToTinybar(100_000_000_000n, rate), 20_483_408_440n); // rounded up
    assert.equal(tinycentToTinybar(500_000_000n, rate), 102_417_043n); // mintFee $0.05 ~ 1.02 HBAR
    // seed: hbarPAI (6 dp) per WHBAR (8 dp) = cents_per_hbar / 1e4 = 4.882 / 1e4
    const s = seedPriceRaw(rate, false);
    assert.ok(Math.abs(Number(s.num) / Number(s.den) - 146460 / 30000 / 1e4) < 1e-12);
    const r = rangeTicks(Number(s.num) / Number(s.den), 50, 60);
    assert.ok(r.lower % 60 === 0, "lower aligned");
    assert.ok(r.upper % 60 === 0, "upper aligned");
    assert.ok(r.lower < r.upper);
    assert.deepEqual(rangeTicks(1, 100, 60), { lower: -887220, upper: 887220 });
    assert.equal(alignTick(-61, 60, "down"), -120);
    assert.equal(alignTick(-61, 60, "up"), -60);
    const hbar = amount0ForAmount1(5_000_000, Number(s.num) / Number(s.den), r.lower, r.upper);
    assert.ok(hbar > 0 && hbar < 5 * 1e8 * 30, `HBAR side ${hbar} tinybar is plausible for 5 hbarPAI`);
    assert.equal(minOut(10_000n, 100), 9_900n);
    assert.throws(() => minOut(1n, 10_001), /bps/);
});

// ── the treasury decision ───────────────────────────────────────────────────────────────────────────────────────
const base = { hbar: 1_000_000_000n, hbarPai: 50_000_000n, tinybarPerHbarPai: 2_000_000_000n, floor: 2_000_000_000n, target: 4_000_000_000n, minSwap: 100_000n, maxSwap: 5_000_000n };

test("decide: hold at or above the floor; hold with no liquidity", () => {
    assert.equal(decideSweep({ ...base, hbar: 2_000_000_000n }).action, "hold");
    assert.match((decideSweep({ ...base, tinybarPerHbarPai: 0n }) as any).reason, /no liquidity/);
});

test("decide: below the floor, swap enough to reach the target, rounded up", () => {
    const d = decideSweep(base); // need 30 HBAR at 20 HBAR per hbarPAI = 1.5 hbarPAI
    assert.equal(d.action, "swap");
    assert.equal((d as any).amountIn, 1_500_000n);
    assert.equal((d as any).expectOut, 3_000_000_000n);
});

test("decide: capped by maxSwap and by the balance; dust holds", () => {
    const capped = decideSweep({ ...base, tinybarPerHbarPai: 100_000_000n }) as any; // 1 HBAR per hbarPAI: needs 30 hbarPAI
    assert.equal(capped.amountIn, 5_000_000n);
    assert.match(capped.reason, /maxSwap/);
    const poor = decideSweep({ ...base, hbarPai: 700_000n }) as any;
    assert.equal(poor.amountIn, 700_000n);
    assert.match(poor.reason, /balance/);
    assert.equal(decideSweep({ ...base, hbarPai: 50_000n }).action, "hold");
    assert.throws(() => decideSweep({ ...base, target: base.floor }), /target/);
});

// ── the sequence signerd runs ───────────────────────────────────────────────────────────────────────────────────
const policyCfg = { router: ROUTER, tokenIn: TOK, tokenOut: WHBAR, fee: 3000, maxInPerSwap: 5_000_000n, maxInPerDay: 8_000_000n, maxSlippageBps: 100, maxDeadlineSec: 300 };

function fakes(quoteOut: bigint) {
    const log: string[] = [];
    let signed = "";
    return {
        log,
        signed: () => signed,
        deps: {
            now: () => NOW,
            quote: async (a: bigint) => (log.push(`quote ${a}`), quoteOut),
            approve: async (a: bigint) => (log.push(`approve ${a}`), "0.0.1@1.1"),
            execute: async (d: string) => (log.push("execute"), (signed = d), "0.0.1@2.2"),
        },
    };
}

test("swap: own quote sets the floor; approves exactly amountIn; the signed bytes pass the guard", async () => {
    const p = new SwapPolicy(policyCfg, join(mkdtempSync(join(tmpdir(), "swap-")), "swaps.jsonl"));
    const f = fakes(10_000_000n);
    const r = await executeSwap(p, ME, "2000000", f.deps);
    assert.deepEqual(f.log, ["quote 2000000", "approve 2000000", "execute"]);
    assert.equal(r.minOut, "9900000"); // 1% under signerd's own quote
    inspectSwapCall(f.signed(), { ...want, minOut: 9_900_000n }, NOW, 300);
    assert.equal(p.swappedLast24h(NOW), 2_000_000n);
});

test("swap: caps refuse before any quote; a zero quote refuses before any approval", async () => {
    const p = new SwapPolicy(policyCfg);
    const f = fakes(10_000_000n);
    await assert.rejects(executeSwap(p, ME, "5000001", f.deps), /per-swap cap/);
    await assert.rejects(executeSwap(p, ME, "1e6", f.deps), /whole number/);
    assert.deepEqual(f.log, []);
    await executeSwap(p, ME, "5000000", f.deps);
    await assert.rejects(executeSwap(p, ME, "4000000", f.deps), /daily cap/);
    const z = fakes(0n);
    await assert.rejects(executeSwap(new SwapPolicy(policyCfg), ME, "1000000", z.deps), /quote is zero/);
    assert.deepEqual(z.log, ["quote 1000000"]);
    assert.throws(() => new SwapPolicy({ ...policyCfg, maxSlippageBps: 5000 }), /maxSlippageBps/);
});

test("swap: the spend is reserved before execution (a lost reply still counts)", async () => {
    const p = new SwapPolicy(policyCfg);
    const f = fakes(10_000_000n);
    f.deps.execute = async () => {
        throw new Error("network");
    };
    await assert.rejects(executeSwap(p, ME, "3000000", f.deps), /network/);
    assert.equal(p.swappedLast24h(NOW), 3_000_000n);
});
