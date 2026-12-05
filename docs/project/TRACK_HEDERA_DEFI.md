# Hedera track: Smartest DeFi Agent

A page for the judges of this track. It says what the agent decides, how to watch it decide in two minutes without a key, what is on Hedera testnet today, and what is not done. Written 2026-12-05 (UTC). Every on-chain statement below was read from the Hedera testnet mirror node or the JSON-RPC relay on that day, and the command or address to check it is given.

## What the agent is deciding

agent-8004 is a Hedera account ([`0.0.11711769`](https://hashscan.io/testnet/account/0.0.11711769)) that sells signals and research over x402 and pays its own Hedera fees. Its income arrives on Base as USDC, becomes basePAI in the CreditWell one for one, and crosses the Drawbridge to Hedera as **hbarPAI**, an HTS token ([`0.0.11740529`](https://hashscan.io/testnet/token/0.0.11740529)). Everything it spends on Hedera is HBAR. So it holds one asset and owes its costs in another, and it has to decide when to sell hbarPAI for HBAR on SaucerSwap V2, how much, and whether the price is worth taking.

The pool is [`0.0.11740619`](https://hashscan.io/testnet/contract/0.0.11740619) (hbarPAI against WHBAR, 0.3% fee). The agent created and seeded it itself with 2 hbarPAI and about 29 HBAR. It is a demonstration pool, not a market, and that thinness is what makes the decision interesting: a careless sale loses a third of its value.

## How it decides

The decision is a pure function, `decideTreasury` in [`agent/src/treasury.ts`](../../agent/src/treasury.ts). It takes four live readings and returns an action with every check it made.

| Reading | Where it comes from |
|---|---|
| HBAR and hbarPAI balances | mirror node |
| Fair value of hbarPAI in HBAR | the network's own HBAR/USD exchange rate (mirror node `network/exchangerate`). hbarPAI is redeemable one for one for USDC on Base, so 1 hbarPAI is worth 1 USD of HBAR |
| What the pool pays at each size | SaucerSwap QuoterV2, one quote per candidate size plus a small probe for the spot price |
| What the swap itself costs | the relay's gas price times the gas limit the signer sets, plus the HTS allowance at its USD price |

The steps:

1. **Urgency.** Zero at the floor (20 HBAR), 10000 at the critical balance (5 HBAR), linear between. At or above the target (40 HBAR) the agent holds without looking further.
2. **All-in cost of each size,** in basis points of fair value: one minus (quoted HBAR less network fees) over fair HBAR. Small sales are eaten by the fixed fees; large ones by price impact. The cost has a minimum between them, and the agent finds it from real quotes instead of assuming one.
3. **Tolerance moves with urgency.** At the floor the agent accepts an all-in cost of 5%. At the critical balance it accepts 40%, because an agent that cannot pay fees stops earning. Between the two it is linear.
4. **Between the floor and the target the agent is an opportunist.** It sells only if the pool pays at least 2% more than fair value after fees.
5. **Size.** It starts at the smallest size within tolerance and steps up through the larger quotes while the target is unmet and the added slice, priced on its own, is also within tolerance. So it stops where the pool thins out. A size past the pool's depth (more hbarPAI in, no more HBAR out) is never chosen.
6. **Without the exchange rate it does not sell blind.** It holds, except at full urgency, where it judges sizes against the pool's own spot price.
7. **Limits it cannot exceed:** its balance less a reserve, the signer's per-swap cap, what is left of the signer's 24 hour cap, and a minimum size.
8. **It binds the signer to what it saw.** The request carries a minimum (the quote less 1%). The signer quotes for itself and refuses if its quote is under that minimum, so a pool that moved between the decision and the signature is decided again instead of traded.

The thresholds are in [`agent/treasury.json`](../../agent/treasury.json). They are testnet values chosen for a pool of 2 hbarPAI.

### What it found on the live pool

Read on 2026-12-05 at 11:07 UTC ([`test/logs/2026-12-05/treasury-decision-dryrun.log`](../../test/logs/2026-12-05/treasury-decision-dryrun.log)). Fair value was 22.41 HBAR per hbarPAI; the pool's spot price was 20.79, which is 7.26% under; one swap was estimated to cost 3.12 HBAR in fees.

| hbarPAI sold | HBAR quoted | HBAR after fees | All-in cost |
|---|---|---|---|
| 0.212087 | 4.2820 | 1.1614 | 75.57% |
| 0.424174 | 8.3241 | 5.2035 | 45.27% |
| 0.636261 | 12.1459 | 9.0252 | 36.72% |
| 0.848348 | 15.7647 | 12.6441 | 33.51% |
| 1.060435 | 19.1965 | 16.0759 | 32.37% |
| 1.272522 | 22.1489 | 19.0282 | 33.29% |
| 1.484609 | 22.1489 | 19.0282 | past the pool's depth |

With these numbers the agent holds at 18 HBAR (tolerance 9.66%), sells 1.06 hbarPAI at 8 HBAR (tolerance 33%), and at 4 HBAR sells up to the edge of the pool's depth and no further.

The agent's earlier swap is the reason this was built. On 2026-12-05 the first rule (`agent/src/defi.ts`: below the floor, swap toward the target, sized from a quote of 1 hbarPAI) sold 0.303303 hbarPAI for 6.58513342 HBAR. The mirror node shows that swap paid 1.794707 HBAR for the router call and 1.13712170 HBAR for the allowance: 2.93 HBAR of fees on 6.59 HBAR of proceeds. The first rule could not see that. At the readings above, the priced decision refuses a sale of that size at any urgency: its all-in cost is over 50%.

## See it decide (no key, nothing signed)

Requirements: Node 22.18 or later and the installed dependencies of `agent/` (`pnpm install` in `agent/`).

```bash
cd agent

# Offline: nine scenarios replayed over quotes recorded from the live pool. No network.
node --import tsx src/tools/treasury.ts --scenario all

# Live, read-only: the agent's real balances, the live rate, live quotes.
node --import tsx src/tools/treasury.ts

# Live pool and rate, but as if the agent held 8 HBAR, then 4 HBAR.
node --import tsx src/tools/treasury.ts --hbar 800000000
node --import tsx src/tools/treasury.ts --hbar 400000000

# The tests: the decision, and the signer's side of it.
node --import tsx --test test/treasury.test.ts test/saucer.test.ts
```

Each run prints the readings, each check with its numbers, a row per size considered with its verdict, and the decision. `--json` prints the same as JSON. The scenarios are in [`agent/test/fixtures/treasury-scenarios.json`](../../agent/test/fixtures/treasury-scenarios.json): the agent's real balances, a balance between floor and target, mild, pressing and critical shortages, the exchange rate missing at two urgencies, the daily cap spent, and too little hbarPAI to be worth selling.

## Guardrails

The process that decides holds no key. A swap is a request over a Unix socket to `signerd`, the only process with the key, which checks everything again for itself ([`agent/src/saucer/execute.ts`](../../agent/src/saucer/execute.ts), [`agent/src/saucer/swap.ts`](../../agent/src/saucer/swap.ts)).

| Guardrail | Where | Value on testnet |
|---|---|---|
| Per-swap cap | `policy.json`, `defi.maxInPerSwap` | 5 hbarPAI |
| Rolling 24 hour cap, reserved before the swap is sent | `defi.maxInPerDay` | 20 hbarPAI |
| The signer quotes for itself and sets the on-chain minimum to its quote less the slippage bound. The caller cannot lower it | `defi.maxSlippageBps` | 1% |
| The caller's minimum: a signer quote under it is refused before anything is signed; it can raise the on-chain minimum, never lower it | `executeSwap`, `opts.minOut` | sent by the decision |
| Oracle backstop: the signer reads the exchange rate itself and refuses a quote too far under fair value. It refuses when the rate cannot be read | `defi.maxOracleShortfallBps` | not set, so off (operator step 2) |
| The exact bytes are decoded before signing: route, fee tier, router as swap recipient, the agent as HBAR recipient, amounts, deadline | `inspectSwapCall` | one tamper test per field |
| The HTS allowance is exactly the amount of the swap | `executeSwap` | |
| Deadline window | `defi.maxDeadlineSec` | 300 s |

## Tests

| Command | What it covers | Result on 2026-12-05 |
|---|---|---|
| `node --import tsx --test test/treasury.test.ts` | fair value, urgency, all-in cost and its rounding, probe sizes, every branch of the decision, a sweep of 920 inputs checking that a chosen size is always a quoted size within every cap, bad configuration, the ledger line under 1 KB, the caller's minimum, the oracle backstop, the decision and the signer end to end, and the recorded scenarios | 21 of 21 pass |
| `node --import tsx --test test/saucer.test.ts` | ABI coding equal to `cast calldata`, the byte guard, pool math, the first rule, the swap sequence | 12 of 12 pass |
| `npx tsc --noEmit` | types across `agent/` | clean |

## The prize requirements, one by one

| Requirement or extra | State | Evidence |
|---|---|---|
| An AI agent decides on and executes at least one DeFi action on Hedera testnet or mainnet | Met, with the first rule | Swap [`0.0.11711769@1796450132.012454776`](https://hashscan.io/testnet/transaction/0.0.11711769@1796450132.012454776): 0.303303 hbarPAI for 6.58513342 HBAR on pool 0.0.11740619, result SUCCESS on the mirror node. Its decision is line 3 of the ledger topic. An earlier swap on the first pool is line 2. Both are in `testnet/proof.json` |
| The same, decided by the priced decision described on this page | Not met | The priced decision has run only as a dry run. Running it for real is operator step 1 |
| Public repo whose README covers setup, architecture and how the agent decides | Met | [`agent/README.md`](../../agent/README.md), section "Treasury", and this page |
| Video of 5 minutes or less showing a decision being made and acted on | Not met | Operator step 3 |
| Extra: reacting to live data | Met | Exchange rate, quotes, balances and gas price are read at decision time; the log above shows them |
| Extra: guardrails such as spending limits | Met | The table above; `agent/policy.json` |
| Extra: a decision audit trail on HCS | Met for the first rule; built for the priced decision | Topic [`0.0.11711903`](https://hashscan.io/testnet/topic/0.0.11711903) holds 3 lines; lines 2 and 3 are `defi.swap` with the reason, quote, floor and transaction ids. `curl https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11711903/messages`. The priced decision writes a `defi.decision`, `defi.swap` or `defi.refused` line (`ledgerLine` in `treasury.ts`), holds included; none is on the topic yet |
| Extra: on-chain identity via ERC-8004 | Met | `ownerOf(222)` on the IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` (Hedera testnet) returns the agent's address `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` |
| Extra: paying for its own data via x402 | Partly met | The agent can buy from other agents over x402 (`POST /buy`, `agent/README.md`). The treasury decision's own inputs are free public reads, so it pays for none of them |
| Extra: multiple agents coordinating or competing | Not met | One agent |

## Operator steps

These need the key, funds or a decision, so they were not attempted.

1. **Run the priced decision for real and put it on the ledger.** Restart `signerd` first so that it runs the code that accepts the caller's minimum. Then, in `agent/`:
   - `node --import tsx src/tools/treasury.ts --execute` writes one `defi.decision` line. With about 194 HBAR in the account the decision is a hold, and the hold is what gets recorded.
   - To show a swap, `AGENT_TREASURY=treasury.demo.json node --import tsx src/tools/treasury.ts` first as a dry run, then add `--execute`. [`agent/treasury.demo.json`](../../agent/treasury.demo.json) sets the floor, target and critical balance above what the agent holds; the ledger line records the floor it used. The dry run of 2026-12-05 chose 0.722016 hbarPAI for 13.63 HBAR, 10.51 after fees. This sells about four tenths of the agent's hbarPAI and uses about six tenths of the demonstration pool's remaining depth.
2. **Decide whether to turn the oracle backstop on.** Add `"maxOracleShortfallBps": 2500` to `defi` in `agent/policy.json` and restart `signerd`. On the live pool a sale of 1.2 hbarPAI is quoted about 20.6% under fair value before fees, so 2000 would refuse it and 2500 would allow it.
3. **Record the video** (5 minutes or less): the dry run at two balances, the `--execute` run, the swap on HashScan, and its line on the topic.
4. **Look at the swap gas limit.** Both recorded swaps used about 929,900 of the 1,000,000 gas limit (`gas_consumed` on the mirror node). That is 7% of headroom. Whether to raise `SAUCER_TESTNET.gas.swap` in `agent/src/saucer/config.ts` is a cost decision, since Hedera charges for at least 80% of the limit, and it was left unchanged.

## What is not done

- No transaction was sent for this work. The priced decision has not executed a swap or written a ledger line.
- The agent does not run the decision on a timer. It runs when `src/tools/treasury.ts` is run.
- The decision sells hbarPAI for HBAR only. It does not buy hbarPAI back, manage the liquidity position, or start a crossing from Base. When hbarPAI is what limits a refill it says so, and the Base leg is a separate decision (`agent/src/bridge.ts`, `agent/src/tools/bridge.ts`), which is switched off in `policy.json`.
- Fair value assumes 1 hbarPAI is worth 1 USD. That holds through redemption on Base, which costs a crossing; the decision does not price that crossing.
- The fee estimate uses the gas limit, not the gas a swap will use, so it overstates the cost slightly (3.12 HBAR estimated against 2.93 HBAR paid by the recorded swap).
- The pool is on testnet, seeded by the agent, and its price is the agent's own. Nothing here is a claim about a real market.
