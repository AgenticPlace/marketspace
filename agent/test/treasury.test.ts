// Offline tests of the priced treasury decision (src/treasury.ts) and of the two checks it adds to the swap sequence
// signerd runs (src/saucer/execute.ts): the caller's minimum and the oracle backstop. No key, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allInCostBps, decideTreasury, fairTinybarPerHbarPai, ledgerLine, probeSizes, urgencyBps, type Quote, type TreasuryConfig, type TreasuryInput } from "../src/treasury.js";
import { executeSwap } from "../src/saucer/execute.js";
import { inspectSwapCall, SwapPolicy } from "../src/saucer/swap.js";

const HBAR = 100_000_000n;
const cfg: TreasuryConfig = { floor: 20n * HBAR, target: 40n * HBAR, critical: 5n * HBAR, minSwap: 100_000n, reserve: 0n, calmCostBps: 500, urgentCostBps: 4000, opportunityPremiumBps: 200, bindBps: 100 };
const FAIR = 20n * HBAR; // 1 hbarPAI = 20 HBAR in the synthetic cases

// A constant-product pool with a 0.3% fee: x hbarPAI units against y tinybars.
const pool = (x: bigint, y: bigint) => (amountIn: bigint): Quote => {
    const inAfterFee = (amountIn * 997n) / 1000n;
    return { amountIn, amountOut: (y * inAfterFee) / (x + inAfterFee) };
};
const deep = pool(1_000_000_000n, 20_000n * HBAR); // 1000 hbarPAI against 20,000 HBAR: at fair value, little impact
const sizes = [100_000n, 250_000n, 500_000n, 1_000_000n, 1_500_000n, 2_000_000n, 3_000_000n, 5_000_000n];
const input = (over: Partial<TreasuryInput> = {}, q = deep): TreasuryInput => ({
    hbar: 10n * HBAR, hbarPai: 50_000_000n, fairTinybarPerHbarPai: FAIR, spot: q(1_000n), quotes: sizes.map(q),
    maxSwap: 5_000_000n, dayRemaining: 20_000_000n, feeTinybar: HBAR / 10n, cfg, ...over,
});

test("fair value: 1 hbarPAI is 1 USD of HBAR at the network rate", () => {
    assert.equal(fairTinybarPerHbarPai({ cent_equivalent: 133850, hbar_equivalent: 30000 }), 2_241_314_904n);
    assert.equal(fairTinybarPerHbarPai({ cent_equivalent: 12, hbar_equivalent: 1 }), 833_333_333n); // 12 cents: 8.33 HBAR
    assert.equal(fairTinybarPerHbarPai({ cent_equivalent: 0, hbar_equivalent: 30000 }), 0n);
});

test("urgency: 0 at the floor, 10000 at critical, linear between", () => {
    assert.equal(urgencyBps(20n * HBAR, cfg.floor, cfg.critical), 0);
    assert.equal(urgencyBps(25n * HBAR, cfg.floor, cfg.critical), 0);
    assert.equal(urgencyBps(5n * HBAR, cfg.floor, cfg.critical), 10_000);
    assert.equal(urgencyBps(0n, cfg.floor, cfg.critical), 10_000);
    assert.equal(urgencyBps(1_250_000_000n, cfg.floor, cfg.critical), 5_000);
});

test("all-in cost: fees and price together, rounded against the swap", () => {
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: 20n * HBAR }, FAIR, 0n), 0);
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: 19n * HBAR }, FAIR, 0n), 500);
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: 19n * HBAR }, FAIR, HBAR), 1000);
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: 21n * HBAR }, FAIR, 0n), -500); // a premium
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: 20n * HBAR - 1n }, FAIR, 0n), 1); // never rounds a loss to zero
    assert.equal(allInCostBps({ amountIn: 1_000_000n, amountOut: HBAR }, FAIR, 2n * HBAR), 10_500); // fees above proceeds: over 100%
    assert.throws(() => allInCostBps({ amountIn: 0n, amountOut: 1n }, FAIR, 0n), /no fair value/);
});

test("probe sizes: spread up to one and a half times the estimate, never under minSwap or over the cap", () => {
    const spot = { amountIn: 1_000n, amountOut: 2_000_000n }; // 20 HBAR per hbarPAI
    const s = probeSizes({ need: 20n * HBAR, spot, cap: 5_000_000n, minSwap: 100_000n });
    assert.equal(s[s.length - 1], 5_000_000n, "the cap is always quoted");
    assert.ok(s.includes(1_500_000n), "1.5 times the 1 hbarPAI estimate");
    assert.ok(s.every((x) => x >= 100_000n && x <= 5_000_000n));
    assert.deepEqual([...s].sort((a, b) => Number(a - b)), s);
    assert.equal(new Set(s).size, s.length);
    assert.deepEqual(probeSizes({ need: 20n * HBAR, spot, cap: 50_000n, minSwap: 100_000n }), []); // cap under minSwap
    const capped = probeSizes({ need: 2_000n * HBAR, spot, cap: 800_000n, minSwap: 100_000n });
    assert.equal(capped[capped.length - 1], 800_000n);
    assert.deepEqual(probeSizes({ need: 20n * HBAR, cap: 400_000n, minSwap: 100_000n, steps: 4 }), [100_000n, 200_000n, 300_000n, 400_000n]); // no spot
});

test("decide: holds at or above the target, with no size judged", () => {
    const d = decideTreasury(input({ hbar: 40n * HBAR }));
    assert.equal(d.action, "hold");
    assert.equal(d.mode, "at-target");
    assert.equal(d.considered.length, 0);
});

test("decide: on a deep pool at fair value, the smallest size that reaches the target", () => {
    const d = decideTreasury(input({ hbar: 10n * HBAR })); // 30 HBAR missing; urgency 6666
    assert.equal(d.action, "swap");
    assert.equal(d.mode, "refill");
    assert.equal(d.amountIn, 2_000_000n); // 1.5 hbarPAI nets 29.8 HBAR, short of 30; 2 hbarPAI reaches it
    assert.equal(d.remaining, 0n);
    assert.equal(d.expectOut, deep(2_000_000n).amountOut);
    assert.equal(d.minOut, (d.expectOut * 9_900n) / 10_000n);
    assert.ok(d.costBps! < 100, `cost ${d.costBps}`);
    assert.deepEqual(d.limitedBy, []);
});

test("decide: tolerance rises with urgency; the same pool is refused when calm and taken when pressed", () => {
    const thin = pool(20_000_000n, 400n * HBAR); // 20 hbarPAI against 400 HBAR: 1 hbarPAI moves the price about 5%
    const calm = decideTreasury(input({ hbar: 19n * HBAR }, thin)); // urgency 666: tolerance 733 bps
    const pressed = decideTreasury(input({ hbar: 6n * HBAR }, thin)); // urgency 9333: tolerance 3766 bps
    assert.equal(calm.toleranceBps, 500 + Math.floor((3500 * 666) / 10_000));
    assert.ok(pressed.toleranceBps! > calm.toleranceBps!);
    assert.equal(pressed.action, "swap");
    assert.ok(pressed.amountIn > (calm.action === "swap" ? calm.amountIn : 0n), "more is sold when the balance is nearer critical");
});

test("decide: stops where the added slice alone is too dear, and never goes past the pool's depth", () => {
    // Recorded on testnet 2026-12-05: the position runs out between 1.2 and 1.4 hbarPAI.
    const fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "treasury-scenarios.json"), "utf8")).recorded;
    const pair = (p: [string, string]): Quote => ({ amountIn: BigInt(p[0]), amountOut: BigInt(p[1]) });
    const d = decideTreasury({
        hbar: 4n * HBAR, hbarPai: BigInt(fx.hbarPai), fairTinybarPerHbarPai: fairTinybarPerHbarPai(fx.rate), spot: pair(fx.spot), quotes: fx.quotes.map(pair),
        maxSwap: 5_000_000n, dayRemaining: 20_000_000n, feeTinybar: BigInt(fx.feeTinybar), cfg,
    });
    assert.equal(d.action, "swap");
    assert.equal(d.amountIn, 1_200_000n);
    assert.equal(d.expectOut, 2_135_971_567n);
    assert.match(d.considered.find((x) => x.amountIn === 1_400_000n)!.verdict, /added slice alone costs 8240 bps/);
    assert.match(d.considered.find((x) => x.amountIn === 1_600_000n)!.verdict, /past the pool's depth/);
    assert.match(d.considered.find((x) => x.amountIn === 100_000n)!.verdict, /fees exceed the proceeds/);
    assert.ok(d.remaining > 0n);
    assert.deepEqual(d.limitedBy, ["price"]);
});

test("decide: between the floor and the target it sells only at a premium over fair value, fees included", () => {
    const fairPool = decideTreasury(input({ hbar: 30n * HBAR }));
    assert.equal(fairPool.mode, "opportunity");
    assert.equal(fairPool.action, "hold");
    assert.equal(fairPool.toleranceBps, -200);
    const rich = pool(1_000_000_000n, 22_000n * HBAR); // the pool pays 10% over fair value
    const d = decideTreasury(input({ hbar: 30n * HBAR }, rich));
    assert.equal(d.action, "swap");
    assert.ok(d.costBps! <= -200, `cost ${d.costBps}`);
    assert.equal(d.amountIn, 500_000n); // 10 HBAR missing: 0.5 hbarPAI nets 10.87 HBAR
    assert.equal(d.remaining, 0n);
});

test("decide: without the network rate it holds, except at full urgency, where the pool's spot price is the reference", () => {
    const blind = decideTreasury(input({ hbar: 10n * HBAR, fairTinybarPerHbarPai: 0n }));
    assert.equal(blind.action, "hold");
    assert.match(blind.reason, /exchange rate could not be read/);
    const critical = decideTreasury(input({ hbar: 4n * HBAR, fairTinybarPerHbarPai: 0n }));
    assert.equal(critical.action, "swap");
    assert.equal(critical.reference, "pool-spot");
    const noSpot = decideTreasury(input({ hbar: 4n * HBAR, fairTinybarPerHbarPai: 0n, spot: undefined }));
    assert.equal(noSpot.action, "hold");
});

test("decide: a mispriced pool is refused even when it is deep", () => {
    const cheap = pool(1_000_000_000n, 12_000n * HBAR); // pays 12 HBAR per hbarPAI against 20 fair: 40% under
    const d = decideTreasury(input({ hbar: 10n * HBAR }, cheap)); // tolerance 2833 bps
    assert.equal(d.action, "hold");
    assert.match(d.reason, /over the tolerance/);
    assert.deepEqual(d.limitedBy, ["price"]);
    assert.match(d.checks.find((c) => c.check === "pool against the network rate")!.detail, /bps under fair value/);
});

test("decide: caps come from the balance, the reserve, the signer's per-swap cap and what is left of the day", () => {
    const poor = decideTreasury(input({ hbar: 4n * HBAR, hbarPai: 700_000n }));
    assert.equal(poor.action, "swap");
    assert.equal(poor.amountIn, 500_000n); // the largest quoted size the balance covers
    assert.deepEqual(poor.limitedBy, ["balance"]);
    assert.ok(poor.remaining > 0n);
    const reserved = decideTreasury(input({ hbar: 4n * HBAR, hbarPai: 700_000n, cfg: { ...cfg, reserve: 650_000n } }));
    assert.equal(reserved.action, "hold");
    assert.match(reserved.reason, /limited by the balance/);
    const signer = decideTreasury(input({ hbar: 4n * HBAR, maxSwap: 1_000_000n }));
    assert.equal(signer.amountIn, 1_000_000n);
    assert.deepEqual(signer.limitedBy, ["signer cap"]);
    const day = decideTreasury(input({ hbar: 4n * HBAR, dayRemaining: 300_000n }));
    assert.equal(day.amountIn, 250_000n);
    assert.deepEqual(day.limitedBy, ["daily cap"]);
    const spent = decideTreasury(input({ hbar: 4n * HBAR, dayRemaining: 0n }));
    assert.equal(spent.action, "hold");
    assert.match(spent.reason, /daily cap/);
});

test("decide: no liquidity, no quotes, or fees above the proceeds all hold", () => {
    const empty = decideTreasury(input({ hbar: 4n * HBAR, quotes: sizes.map((amountIn) => ({ amountIn, amountOut: 0n })) }));
    assert.equal(empty.action, "hold");
    assert.match(empty.reason, /no liquidity/);
    assert.equal(decideTreasury(input({ hbar: 4n * HBAR, quotes: [] })).action, "hold");
    const dear = decideTreasury(input({ hbar: 4n * HBAR, feeTinybar: 500n * HBAR }));
    assert.equal(dear.action, "hold");
    assert.ok(dear.considered.every((x) => x.verdict === "fees exceed the proceeds"));
});

test("decide: the chosen size is always a quoted size within every cap, and minOut never exceeds the quote (swept)", () => {
    let swaps = 0;
    for (let h = 0n; h <= 45n; h += 1n) {
        for (const bal of [0n, 90_000n, 400_000n, 1_700_000n, 50_000_000n]) {
            for (const q of [deep, pool(20_000_000n, 400n * HBAR), pool(2_000_000n, 30n * HBAR), pool(1_000_000_000n, 22_000n * HBAR)]) {
                const i = input({ hbar: h * HBAR, hbarPai: bal }, q);
                const d = decideTreasury(i);
                if (d.action === "hold") {
                    assert.equal(d.amountIn, 0n);
                    continue;
                }
                swaps++;
                assert.ok(h * HBAR < cfg.target);
                assert.ok(i.quotes.some((x) => x.amountIn === d.amountIn && x.amountOut === d.expectOut));
                assert.ok(d.amountIn >= cfg.minSwap && d.amountIn <= bal && d.amountIn <= i.maxSwap && d.amountIn <= i.dayRemaining);
                assert.ok(d.minOut <= d.expectOut && d.minOut > 0n);
                assert.ok(d.costBps! <= d.toleranceBps!);
                assert.ok(d.expectOut > i.feeTinybar);
            }
        }
    }
    assert.ok(swaps > 50, `${swaps} swaps in the sweep`);
});

test("decide: a bad configuration throws instead of deciding", () => {
    assert.throws(() => decideTreasury(input({ cfg: { ...cfg, target: cfg.floor } })), /critical < floor < target/);
    assert.throws(() => decideTreasury(input({ cfg: { ...cfg, critical: cfg.floor } })), /critical < floor < target/);
    assert.throws(() => decideTreasury(input({ cfg: { ...cfg, urgentCostBps: 100 } })), /urgentCostBps/);
    assert.throws(() => decideTreasury(input({ cfg: { ...cfg, bindBps: 5000 } })), /bindBps/);
    assert.throws(() => decideTreasury(input({ cfg: { ...cfg, minSwap: 0n } })), /minSwap/);
    assert.throws(() => decideTreasury(input({ hbar: -1n })), /negative/);
});

test("ledger line: one JSON line under 1 KB with the numbers the decision used", () => {
    for (const h of [4n, 10n, 30n, 50n]) {
        const i = input({ hbar: h * HBAR });
        const line = ledgerLine(decideTreasury(i), i, 1_796_468_000_000);
        const text = JSON.stringify(line);
        assert.ok(Buffer.byteLength(text) <= 1024, `${Buffer.byteLength(text)} bytes`);
        assert.equal(JSON.parse(text).kind, "defi.decision");
        assert.equal(JSON.parse(text).fair, FAIR.toString());
    }
});

// ── the swap sequence signerd runs: the caller's minimum and the oracle backstop ────────────────────────────────
const ROUTER = "0x0000000000000000000000000000000000159398";
const WHBAR = "0x0000000000000000000000000000000000003ad2";
const TOK = "0x0000000000000000000000000000000000b32571";
const ME = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const NOW = 1_796_300_000_000;
const policyCfg = { router: ROUTER, tokenIn: TOK, tokenOut: WHBAR, fee: 3000, maxInPerSwap: 5_000_000n, maxInPerDay: 8_000_000n, maxSlippageBps: 100, maxDeadlineSec: 300 };

function fakes(quoteOut: bigint, fair?: bigint) {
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
            ...(fair === undefined ? {} : { fairOut: async (a: bigint) => (log.push(`fair ${a}`), fair) }),
        },
    };
}

test("signer: a quote under the caller's minimum is refused before any approval", async () => {
    const p = new SwapPolicy(policyCfg);
    const f = fakes(10_000_000n);
    await assert.rejects(executeSwap(p, ME, "2000000", f.deps, { minOut: "10000001" }), /under the caller's minimum 10000001; the pool moved/);
    assert.deepEqual(f.log, ["quote 2000000"]);
    assert.equal(p.swappedLast24h(NOW), 0n, "nothing is reserved for a refused swap");
});

test("signer: the caller's minimum can raise the floor in the signed bytes, and can never lower it", async () => {
    const want = { router: ROUTER, tokenIn: TOK, tokenOut: WHBAR, fee: 3000, amountIn: 2_000_000n, recipient: ME };
    const raised = fakes(10_000_000n);
    const r = await executeSwap(new SwapPolicy(policyCfg), ME, "2000000", raised.deps, { minOut: "9950000" });
    assert.equal(r.minOut, "9950000"); // above the signer's own 9,900,000
    inspectSwapCall(raised.signed(), { ...want, minOut: 9_950_000n }, NOW, 300);
    const low = fakes(10_000_000n);
    const l = await executeSwap(new SwapPolicy(policyCfg), ME, "2000000", low.deps, { minOut: "1" });
    assert.equal(l.minOut, "9900000"); // the signer's own floor stands
    inspectSwapCall(low.signed(), { ...want, minOut: 9_900_000n }, NOW, 300);
    const none = fakes(10_000_000n);
    assert.equal((await executeSwap(new SwapPolicy(policyCfg), ME, "2000000", none.deps)).minOut, "9900000");
    for (const bad of ["-1", "1e6", "0x10", " 5", ""]) {
        await assert.rejects(executeSwap(new SwapPolicy(policyCfg), ME, "2000000", fakes(10_000_000n).deps, { minOut: bad }), /minOut must be a whole number/, bad);
    }
});

test("signer: the oracle backstop refuses a quote too far under fair value, before any approval", async () => {
    const guarded = { ...policyCfg, maxOracleShortfallBps: 2000 };
    const ok = fakes(8_000_000n, 10_000_000n); // exactly 20% under: allowed
    await executeSwap(new SwapPolicy(guarded), ME, "2000000", ok.deps);
    assert.deepEqual(ok.log, ["quote 2000000", "fair 2000000", "approve 2000000", "execute"]);
    const bad = fakes(7_999_999n, 10_000_000n);
    await assert.rejects(executeSwap(new SwapPolicy(guarded), ME, "2000000", bad.deps), /under 8000000, the oracle backstop/);
    assert.deepEqual(bad.log, ["quote 2000000", "fair 2000000"]);
    const down = fakes(10_000_000n, 0n); // the rate could not be read: refuse rather than sign blind
    await assert.rejects(executeSwap(new SwapPolicy(guarded), ME, "2000000", down.deps), /exchange rate could not be read/);
    const unwired = fakes(10_000_000n);
    await assert.rejects(executeSwap(new SwapPolicy(guarded), ME, "2000000", unwired.deps), /no rate reader is wired/);
    const failing = fakes(10_000_000n, 1n);
    failing.deps.fairOut = async () => {
        throw new Error("mirror exchangerate: HTTP 503");
    };
    await assert.rejects(executeSwap(new SwapPolicy(guarded), ME, "2000000", failing.deps), /HTTP 503/);
    assert.deepEqual(failing.log, ["quote 2000000"]);
    const off = fakes(1_000n, 10_000_000n); // without the policy field the backstop is off and the rate is not read
    await executeSwap(new SwapPolicy(policyCfg), ME, "2000000", off.deps);
    assert.deepEqual(off.log, ["quote 2000000", "approve 2000000", "execute"]);
    assert.throws(() => new SwapPolicy({ ...policyCfg, maxOracleShortfallBps: 10_001 }), /maxOracleShortfallBps/);
    assert.throws(() => new SwapPolicy({ ...policyCfg, maxOracleShortfallBps: 1.5 }), /maxOracleShortfallBps/);
});

test("the decision and the signer agree end to end: the decision's minOut passes when the pool has not moved, and refuses when it has", async () => {
    const i = input({ hbar: 10n * HBAR });
    const d = decideTreasury(i);
    assert.equal(d.action, "swap");
    const same = fakes(d.expectOut);
    const r = await executeSwap(new SwapPolicy(policyCfg), ME, d.amountIn.toString(), same.deps, { minOut: d.minOut.toString() });
    assert.equal(r.quoted, d.expectOut.toString());
    const moved = fakes((d.expectOut * 98n) / 100n); // the pool fell 2% between the decision and the signer's quote
    await assert.rejects(executeSwap(new SwapPolicy(policyCfg), ME, d.amountIn.toString(), moved.deps, { minOut: d.minOut.toString() }), /pool moved since the decision/);
    assert.deepEqual(moved.log, [`quote ${d.amountIn}`]);
});

test("the recorded scenarios decide as the fixture says", () => {
    const fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "treasury-scenarios.json"), "utf8"));
    const pair = (p: [string, string]): Quote => ({ amountIn: BigInt(p[0]), amountOut: BigInt(p[1]) });
    for (const s of fx.scenarios) {
        const r = { ...fx.recorded, ...(s.set ?? {}) };
        const d = decideTreasury({
            hbar: BigInt(r.hbar), hbarPai: BigInt(r.hbarPai), fairTinybarPerHbarPai: r.rate ? fairTinybarPerHbarPai(r.rate) : 0n, spot: pair(r.spot), quotes: r.quotes.map(pair),
            maxSwap: BigInt(r.maxSwap), dayRemaining: BigInt(r.dayRemaining), feeTinybar: BigInt(r.feeTinybar), cfg,
        });
        assert.equal(d.action, s.expect, s.name);
    }
});
