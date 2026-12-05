// treasury.ts: run the priced treasury decision once and show the working (keyless).
//
//   node --import tsx src/tools/treasury.ts                       live read of Hedera testnet, decide, print. Nothing is signed.
//   node --import tsx src/tools/treasury.ts --hbar 900000000      the same live pool and rate, as if the agent held 9 HBAR
//   node --import tsx src/tools/treasury.ts --hbarpai 400000      as if it held 0.4 hbarPAI
//   node --import tsx src/tools/treasury.ts --scenario all        offline: the recorded quotes in test/fixtures/treasury-scenarios.json
//   node --import tsx src/tools/treasury.ts --scenario pressing   one recorded scenario
//   node --import tsx src/tools/treasury.ts --json                the decision as JSON instead of the table
//   node --import tsx src/tools/treasury.ts --execute             ask signerd to swap (with the decision's minimum), then
//                                                                 write the decision and the receipt to the HCS ledger
//
// Live readings: balances from the mirror node, the HBAR/USD exchange rate from the mirror node, a spot probe and a
// ladder of sizes from QuoterV2, and the relay's gas price for the fee estimate. AGENT_ADDRESS picks the account
// (default: agent-8004). --execute refuses to run with --hbar, --hbarpai or --scenario: it acts only on what is real.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decideTreasury, fairTinybarPerHbarPai, ledgerLine, probeSizes, type Quote, type TreasuryConfig, type TreasuryDecision, type TreasuryInput } from "../treasury.js";
import { SAUCER_TESTNET as S, longZeroAddress } from "../saucer/config.js";
import { tinycentToTinybar, type ExchangeRate } from "../saucer/math.js";
import { accountInfo, exchangeRate, quoteExactInput, tokenBalance } from "../saucer/rpc.js";
import { uds } from "../uds.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..", "..");
const ROOT = join(AGENT_DIR, "..");
const AGENT_8004 = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => {
    const k = argv.indexOf(`--${name}`);
    return k >= 0 ? argv[k + 1] : undefined;
};
const whole = (name: string) => {
    const v = opt(name);
    if (v === undefined) return undefined;
    if (!/^[0-9]+$/.test(v)) throw new Error(`--${name} takes a whole number`);
    return BigInt(v);
};

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const tj = readJson(process.env.AGENT_TREASURY ?? join(AGENT_DIR, "treasury.json"));
const policy = readJson(process.env.AGENT_POLICY ?? join(AGENT_DIR, "policy.json"));
const cfg: TreasuryConfig = {
    floor: BigInt(tj.floorTinybar),
    target: BigInt(tj.targetTinybar),
    critical: BigInt(tj.criticalTinybar),
    minSwap: BigInt(tj.minSwapUnits),
    reserve: BigInt(tj.reserveUnits),
    calmCostBps: tj.calmCostBps,
    urgentCostBps: tj.urgentCostBps,
    opportunityPremiumBps: tj.opportunityPremiumBps,
    bindBps: tj.bindBps,
};

const hbarOf = (t: bigint) => `${t < 0n ? "-" : ""}${(t < 0n ? -t : t) / 100_000_000n}.${((t < 0n ? -t : t) % 100_000_000n).toString().padStart(8, "0").slice(0, 4)}`;
const paiOf = (u: bigint) => `${u / 1_000_000n}.${(u % 1_000_000n).toString().padStart(6, "0")}`;
const pct = (bps: number | null) => (bps === null ? "" : `${(bps / 100).toFixed(2)}%`);
const jsonSafe = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

function show(title: string, i: TreasuryInput, d: TreasuryDecision): void {
    console.log(`\n== ${title}`);
    console.log(`balances      ${hbarOf(i.hbar)} HBAR, ${paiOf(i.hbarPai)} hbarPAI`);
    console.log(`rule          floor ${hbarOf(cfg.floor)}, target ${hbarOf(cfg.target)}, critical ${hbarOf(cfg.critical)} HBAR`);
    console.log(`fair value    ${i.fairTinybarPerHbarPai > 0n ? `${hbarOf(i.fairTinybarPerHbarPai)} HBAR per hbarPAI (network rate)` : "network rate unavailable"}`);
    if (i.spot) console.log(`pool spot     ${hbarOf((i.spot.amountOut * 1_000_000n) / i.spot.amountIn)} HBAR per hbarPAI (probe of ${paiOf(i.spot.amountIn)})`);
    console.log(`fee estimate  ${hbarOf(i.feeTinybar)} HBAR per swap; signer caps: ${paiOf(i.maxSwap)} per swap, ${paiOf(i.dayRemaining)} left today`);
    console.log(`urgency       ${d.urgencyBps} of 10000; tolerance ${d.toleranceBps === null ? "none" : `${pct(d.toleranceBps)} all-in`} (${d.mode})`);
    for (const c of d.checks) console.log(`  [${c.ok ? "ok" : "--"}] ${c.check}: ${c.detail}`);
    if (d.considered.length) {
        console.log("  hbarPAI in    HBAR out    after fees   all-in cost   verdict");
        for (const x of d.considered) {
            const mark = d.action === "swap" && x.amountIn === d.amountIn ? "  <- chosen" : "";
            console.log(`  ${paiOf(x.amountIn).padEnd(12)}  ${hbarOf(x.amountOut).padEnd(10)}  ${hbarOf(x.net).padEnd(11)}  ${pct(x.costBps).padEnd(12)}  ${x.verdict}${mark}`);
        }
    }
    console.log(`DECISION      ${d.action.toUpperCase()}: ${d.reason}`);
    if (d.action === "swap") console.log(`              signerd is asked for amountIn ${d.amountIn} with minOut ${d.minOut}; it quotes for itself and refuses below that`);
    if (d.remaining > 0n && d.limitedBy.includes("balance")) console.log("              hbarPAI is the limit: value has to cross the Drawbridge from Base (src/tools/bridge.ts decides that leg)");
}

// ── offline: the recorded scenarios ─────────────────────────────────────────────────────────────────────────────
const scenario = opt("scenario");
if (scenario !== undefined) {
    if (flag("execute")) throw new Error("--execute acts on live readings only, not on a scenario");
    const fx = readJson(join(AGENT_DIR, "test", "fixtures", "treasury-scenarios.json"));
    const picked = fx.scenarios.filter((s: { name: string }) => scenario === "all" || s.name === scenario);
    if (!picked.length) throw new Error(`no scenario "${scenario}"; there are: ${fx.scenarios.map((s: { name: string }) => s.name).join(", ")}`);
    const pair = (p: [string, string]): Quote => ({ amountIn: BigInt(p[0]), amountOut: BigInt(p[1]) });
    let wrong = 0;
    for (const s of picked) {
        const r = { ...fx.recorded, ...(s.set ?? {}) };
        const input: TreasuryInput = {
            hbar: BigInt(r.hbar),
            hbarPai: BigInt(r.hbarPai),
            fairTinybarPerHbarPai: r.rate ? fairTinybarPerHbarPai(r.rate as ExchangeRate) : 0n,
            spot: pair(r.spot),
            quotes: r.quotes.map(pair),
            maxSwap: BigInt(r.maxSwap),
            dayRemaining: BigInt(r.dayRemaining),
            feeTinybar: BigInt(r.feeTinybar),
            cfg,
        };
        const d = decideTreasury(input);
        if (flag("json")) console.log(JSON.stringify({ scenario: s.name, decision: d }, jsonSafe, 2));
        else show(`${s.name}: ${s.what}`, input, d);
        if (s.expect && s.expect !== d.action) (wrong++, console.log(`              UNEXPECTED: the fixture expects ${s.expect}`));
    }
    if (wrong) process.exit(1);
    process.exit(0);
}

// ── live: read, decide, and with --execute ask the signer ───────────────────────────────────────────────────────
const tokenEvm = (id: string) => longZeroAddress(Number(id.split(".")[2]));
const evm = process.env.AGENT_ADDRESS ?? AGENT_8004;
if (!policy.defi?.tokenIn) throw new Error("policy.defi.tokenIn is empty: set hbarPAI's HTS token id");
const rpc: string = policy.defi.rpc ?? S.rpc;
const tokenIn = tokenEvm(policy.defi.tokenIn), tokenOut = tokenEvm(policy.defi.tokenOut), quoter = tokenEvm(policy.defi.quoter);
const fee = Number(policy.defi.fee);
const quote = async (amountIn: bigint): Promise<Quote> => {
    try {
        return { amountIn, amountOut: await quoteExactInput(rpc, quoter, [tokenIn, tokenOut], [fee], amountIn) };
    } catch (e) {
        console.error(`quote of ${amountIn} failed (treated as no liquidity): ${(e as Error).message}`);
        return { amountIn, amountOut: 0n };
    }
};

const acct = await accountInfo(S.mirror, evm);
if (!acct) throw new Error(`no Hedera account for ${evm}`);
const whatIf = whole("hbar") !== undefined || whole("hbarpai") !== undefined;
if (whatIf && flag("execute")) throw new Error("--execute acts on the real balances only: drop --hbar and --hbarpai");
const hbar = whole("hbar") ?? acct.balance;
const hbarPai = whole("hbarpai") ?? (await tokenBalance(S.mirror, acct.account, policy.defi.tokenIn)) ?? 0n;

let rate: ExchangeRate | undefined;
try {
    rate = await exchangeRate(S.mirror);
} catch (e) {
    console.error(`exchange rate unavailable: ${(e as Error).message}`);
}
const fair = rate ? fairTinybarPerHbarPai(rate) : 0n;

// Fees of one swap: the allowance at its USD price, plus the gas limit signerd sets at the relay's gas price.
let gasPriceTinybar = 0n;
try {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }) });
    gasPriceTinybar = BigInt(((await r.json()) as { result: string }).result) / 10_000_000_000n; // weibars to tinybars
} catch (e) {
    console.error(`gas price unavailable: ${(e as Error).message}`);
}
const approveFee = rate ? tinycentToTinybar(BigInt(tj.fees.approveTinycent), rate) : 0n;
const feeTinybar = approveFee + gasPriceTinybar * BigInt(S.gas.swap);
if (gasPriceTinybar === 0n || approveFee === 0n) console.error("the fee estimate is incomplete; the decision will understate the cost");

// What signerd has already swapped in the last 24 hours (its own record; absent on a machine that never ran it).
const swapsFile = join(AGENT_DIR, "state", "swaps.jsonl");
let swapped24h = 0n;
if (existsSync(swapsFile)) {
    for (const line of readFileSync(swapsFile, "utf8").split("\n")) {
        if (!line.trim()) continue;
        const r = JSON.parse(line) as { ts: number; amountIn: string };
        if (Date.now() - r.ts < 86_400_000) swapped24h += BigInt(r.amountIn);
    }
}
const maxSwap = BigInt(policy.defi.maxInPerSwap);
const maxDay = BigInt(policy.defi.maxInPerDay);
const dayRemaining = maxDay > swapped24h ? maxDay - swapped24h : 0n;

const spot = await quote(BigInt(tj.spotProbeUnits));
const spendable = hbarPai > cfg.reserve ? hbarPai - cfg.reserve : 0n;
const cap = [spendable, maxSwap, dayRemaining].reduce((a, b) => (b < a ? b : a));
const missing = cfg.target > hbar ? cfg.target - hbar : 0n;
const quotes: Quote[] = [];
if (hbar < cfg.target) for (const size of probeSizes({ need: missing + feeTinybar, spot, cap, minSwap: cfg.minSwap })) quotes.push(await quote(size));

const input: TreasuryInput = { hbar, hbarPai, fairTinybarPerHbarPai: fair, spot: spot.amountOut > 0n ? spot : undefined, quotes, maxSwap, dayRemaining, feeTinybar, cfg };
const decision = decideTreasury(input);
if (flag("json")) console.log(JSON.stringify({ account: acct.account, input, decision }, jsonSafe, 2));
else show(`${acct.account} on Hedera testnet${whatIf ? " (what-if balances; pool, rate and fees are live)" : ""}`, input, decision);

if (flag("execute")) {
    const SOCK = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
    let line = ledgerLine(decision, input, Date.now());
    if (decision.action === "swap") {
        const r = await uds(SOCK, "POST", "/defi/swap", { amountIn: decision.amountIn.toString(), minOut: decision.minOut.toString() });
        if (r.status !== 200) {
            line = { ...line, kind: "defi.refused", refusal: JSON.stringify(r.json).slice(0, 200) };
            console.log("signerd refused:", r.json);
        } else {
            line = { ...line, kind: "defi.swap", quoted: r.json.quoted, floor: r.json.minOut, approveTx: r.json.approveTx, transactionId: r.json.transactionId };
            console.log("swap:", r.json);
        }
    }
    const h = await uds(SOCK, "POST", "/hcs/submit", { line: JSON.stringify(line) });
    console.log("ledger:", h.status, h.json);
}
