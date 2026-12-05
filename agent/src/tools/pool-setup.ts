// pool-setup.ts: create and seed the hbarPAI/WHBAR pool on SaucerSwap V2 testnet (operator, one time). New work, 2026-12-03.
//
//   dry run (default, no key):  node --import tsx src/tools/pool-setup.ts --token 0.0.<hbarPAI> --hbarpai 5000000 [--simulate-from 0x..]
//   execute (signs, testnet):   vault/.venv/bin/python vault/agentvault.py run-with-key --agent agent-8004 -- \
//                                 node --import tsx src/tools/pool-setup.ts --token 0.0.<hbarPAI> --hbarpai 5000000 --execute
//
// What it does, each step skipped when already done:
//   1. create: positionManager.multicall([createAndInitializePoolIfNecessary(token0, token1, 3000, seed), refundETH()])
//      paying poolCreateFee (read from the factory, in tinycents) at the network exchange rate plus a margin. Without
//      refundETH the excess stays in the position manager: a real testnet pool creation left 55.5 HBAR there.
//   2. seed: an HTS allowance for exactly the hbarPAI amount, then positionManager.multicall([mint(...), refundETH()])
//      paying mintFee plus the HBAR side of the position (WHBAR is wrapped from the HBAR sent).
// The seed price is 1 hbarPAI = 1 USD at the network's own HBAR/USD rate (mirror node /network/exchangerate).
// On testnet the pool's price is ours: the README must say so.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AccountAllowanceApproveTransaction, AccountId, Client, ContractExecuteTransaction, ContractId, Hbar, Status, TokenId } from "@hiero-ledger/sdk";
import { encodeCall, firstWord, MINT_PARAMS, SEL, t } from "../saucer/abi.js";
import { SAUCER_TESTNET as S } from "../saucer/config.js";
import { amount0ForAmount1, amount1ForAmount0, minOut, rangeTicks, seedPriceRaw, sqrtPriceX96, tinycentToTinybar } from "../saucer/math.js";
import { accountInfo, ethCall, exchangeRate, getPool, readUint, tokenBalance } from "../saucer/rpc.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..", "..");
const arg = (name: string, dflt?: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : dflt;
};
const policy = JSON.parse(readFileSync(join(AGENT_DIR, "policy.json"), "utf8"));
const tokenId = arg("token", policy.defi?.tokenIn);
if (!tokenId) throw new Error("--token 0.0.<hbarPAI HTS token id> (or set policy.defi.tokenIn)");
const hbarPaiIn = BigInt(arg("hbarpai", arg("hpai", "5000000"))!); // hbarPAI units (6 dp): 5 hbarPAI. --hpai is accepted as the same flag
const rangePct = Number(arg("range", "50")); // +/- % around the seed price; >= 100 = full range
const marginBps = BigInt(arg("margin-bps", "500")!); // fee headroom; refundETH returns what isn't used
const execute = process.argv.includes("--execute");
const evm = process.env.AGENT_ADDRESS ?? arg("agent");

const toEvm = (id: string) => "0x" + TokenId.fromString(id).toSolidityAddress();
const hbarPai = toEvm(tokenId).toLowerCase();
const whbar = S.whbarToken.evm.toLowerCase();
const [token0, token1] = BigInt(hbarPai) < BigInt(whbar) ? [hbarPai, whbar] : [whbar, hbarPai];
const hbarPaiIsToken0 = token0 === hbarPai;
const withMargin = (x: bigint) => x + (x * marginBps) / 10_000n;

// ── read the chain ──────────────────────────────────────────────────────────────────────────────────────────────
const rate = await exchangeRate(S.mirror);
const spacing = Number(await readUint(S.rpc, S.factory.evm, SEL.feeAmountTickSpacing, [t.uint], [S.feeTier]));
const poolCreateFeeTinycent = await readUint(S.rpc, S.factory.evm, SEL.poolCreateFee);
const mintFeeTinycent = await readUint(S.rpc, S.factory.evm, SEL.mintFee);
const createValue = withMargin(tinycentToTinybar(poolCreateFeeTinycent, rate));
const mintFeeValue = withMargin(tinycentToTinybar(mintFeeTinycent, rate));
let pool = await getPool(S.rpc, S.factory.evm, token0, token1, S.feeTier);
const poolExists = BigInt(pool) !== 0n;

const seed = seedPriceRaw(rate, hbarPaiIsToken0);
let sqrtP = sqrtPriceX96(seed.num, seed.den);
if (poolExists) sqrtP = firstWord(await ethCall(S.rpc, pool, "0x" + SEL.slot0)); // size against the live price
const priceRaw = Number(sqrtP) ** 2 / 2 ** 192; // token1 per token0, smallest units
const { lower, upper } = rangeTicks(priceRaw, rangePct, spacing);
const tickNow = Math.floor(Math.log(priceRaw) / Math.log(1.0001));
if (!(lower < tickNow && tickNow < upper)) {
    throw new Error(`pool ${pool} sits at tick ${tickNow}, outside the range [${lower}, ${upper}] this tool can size: not seeding an extreme or empty pool`);
}
const otherFloat = hbarPaiIsToken0 ? amount1ForAmount0(Number(hbarPaiIn), priceRaw, lower, upper) : amount0ForAmount1(Number(hbarPaiIn), priceRaw, lower, upper);
const hbarSide = BigInt(Math.ceil(otherFloat * 1.02)); // tinybars of WHBAR (8 dp), 2% headroom; refunded if unused
const [amount0Desired, amount1Desired] = hbarPaiIsToken0 ? [hbarPaiIn, hbarSide] : [hbarSide, hbarPaiIn];
const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);

const createData = encodeCall(SEL.multicall, [t.array(t.bytes)], [[
    encodeCall(SEL.createAndInitializePoolIfNecessary, [t.address, t.address, t.uint, t.uint], [token0, token1, S.feeTier, sqrtP]),
    "0x" + SEL.refundETH,
]]);
const recipient = evm ?? "0x0000000000000000000000000000000000000000";
const mintData = encodeCall(SEL.multicall, [t.array(t.bytes)], [[
    encodeCall(SEL.mint, [MINT_PARAMS], [[token0, token1, S.feeTier, lower, upper, amount0Desired, amount1Desired,
        minOut(amount0Desired, 300), minOut(amount1Desired, 300), recipient, deadline]]),
    "0x" + SEL.refundETH,
]]);
const mintValue = mintFeeValue + hbarSide;

const hbarPrice = rate.cent_equivalent / rate.hbar_equivalent / 100; // USD per HBAR
const plan = {
    network: "hedera:testnet",
    tokens: { token0, token1, hbarPAI: `${tokenId} (${hbarPai})`, WHBAR: `${S.whbarToken.id} (${whbar})`, hbarPaiIsToken0 },
    exchangeRate: { ...rate, usdPerHbar: hbarPrice.toFixed(5) },
    seed: { rule: "1 hbarPAI = 1 USD at the network HBAR/USD rate", sqrtPriceX96: sqrtP.toString(), priceRawToken1PerToken0: priceRaw, hbarPerHbarPai: (1 / hbarPrice).toFixed(4) },
    pool: poolExists ? { exists: true, address: pool, note: "sized against its live slot0 price" } : { exists: false },
    fees: {
        poolCreateFee: `${poolCreateFeeTinycent} tinycent = $${Number(poolCreateFeeTinycent) / 1e10}`,
        mintFee: `${mintFeeTinycent} tinycent = $${Number(mintFeeTinycent) / 1e10}`,
        createValueTinybar: createValue.toString(),
        mintValueTinybar: mintValue.toString(),
        marginBps: marginBps.toString(),
    },
    position: { range: rangePct >= 100 ? "full" : `+/-${rangePct}%`, tickSpacing: spacing, tickLower: lower, tickUpper: upper, hbarPaiUnits: hbarPaiIn.toString(), hbarTinybar: hbarSide.toString() },
    steps: [
        poolExists ? "create: skipped (pool exists)" : `create: multicall[createAndInitializePoolIfNecessary, refundETH] value ${Number(createValue) / 1e8} HBAR, gas ${S.gas.createPool}`,
        `allowance: hbarPAI ${hbarPaiIn} units -> positionManager ${S.positionManager.id}`,
        `mint: multicall[mint, refundETH] value ${Number(mintValue) / 1e8} HBAR, gas ${S.gas.mint + 300_000}`,
    ],
};
console.log(JSON.stringify(plan, null, 2));

// ── optional simulation of the create step (eth_call: nothing is sent) ─────────────────────────────────────────
const simFrom = arg("simulate-from");
if (simFrom && !poolExists) {
    try {
        const ret = await ethCall(S.rpc, S.positionManager.evm, createData, simFrom, createValue * 10_000_000_000n, S.gas.createPool);
        console.log(`simulate create from ${simFrom}: ok (${(ret.length - 2) / 2} bytes returned)`);
    } catch (e) {
        console.log(`simulate create from ${simFrom}: FAILED ${(e as Error).message}`);
        process.exitCode = 1;
    }
}

if (!execute) {
    console.log("dry run: nothing signed. Add --execute (under the vault key pipe) to send.");
    process.exit(process.exitCode ?? 0);
}

// ── execute (testnet, signs with the agent key from the vault pipe) ─────────────────────────────────────────────
if (!evm) throw new Error("set AGENT_ADDRESS");
const { readKeyFromVaultPipe, resolveAccountId } = await import("../keyed.js");
const key = readKeyFromVaultPipe();
const accountId = await resolveAccountId(evm, S.mirror);
const client = Client.forTestnet().setOperator(AccountId.fromString(accountId), key);
const acct = await accountInfo(S.mirror, accountId);
const held = (await tokenBalance(S.mirror, accountId, tokenId)) ?? 0n;
if (held < hbarPaiIn) throw new Error(`agent holds ${held} hbarPAI units, needs ${hbarPaiIn}`);
const lp = await tokenBalance(S.mirror, accountId, S.lpNft.id);
if (lp === undefined && acct!.maxAuto !== -1) throw new Error(`the agent can't receive the LP NFT ${S.lpNft.id}: associate it first (maxAutoAssociations ${acct!.maxAuto})`);
const need = (poolExists ? 0n : createValue) + mintValue + 3_000_000_000n; // + ~30 HBAR for transaction fees
if (acct!.balance < need) throw new Error(`agent holds ${acct!.balance} tinybar, needs about ${need}`);

const run = async (label: string, tx: ContractExecuteTransaction | AccountAllowanceApproveTransaction) => {
    const r = await tx.execute(client);
    const rc = await r.getReceipt(client);
    if (rc.status !== Status.Success) throw new Error(`${label}: ${rc.status}`);
    console.log(`${label}: ${r.transactionId.toString()}`);
};
if (!poolExists) {
    await run("create", new ContractExecuteTransaction().setContractId(ContractId.fromString(S.positionManager.id)).setGas(S.gas.createPool)
        .setPayableAmount(Hbar.fromTinybars(createValue.toString())).setFunctionParameters(Buffer.from(createData.slice(2), "hex")));
    pool = await getPool(S.rpc, S.factory.evm, token0, token1, S.feeTier);
    console.log(`pool: ${pool}`);
}
await run("allowance", new AccountAllowanceApproveTransaction().approveTokenAllowance(TokenId.fromString(tokenId), AccountId.fromString(accountId), ContractId.fromString(S.positionManager.id), hbarPaiIn));
await run("mint", new ContractExecuteTransaction().setContractId(ContractId.fromString(S.positionManager.id)).setGas(S.gas.mint + 300_000)
    .setPayableAmount(Hbar.fromTinybars(mintValue.toString())).setFunctionParameters(Buffer.from(mintData.slice(2), "hex")));
client.close();
