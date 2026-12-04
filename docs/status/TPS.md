# DrawbridgeV2 under load: the TPS hammer (2026-12-04)

The operator asked for this: "use foundry and anvil for hammering slams of 10000 transactions and such like tests against tps", and "save the tps tests as well for global reference". This page records what was run, what it measured, what it found, and how to run it again.

## How to run it
```
test/run/drawbridge-tps.sh 10000      # about 15 minutes on a 5 GB machine; local only
```
- **Step 1, warm.** Fork Base Sepolia with anvil (port 8559). Then mint, raise, and slam once 30 days later. This pulls every contract and storage slot the storms touch from the live chain once: DrawbridgeV2, Troll, RoyalT, basePAI, and the LayerZero endpoint, send library, DVN, executor and price feed.
- **Step 2, dump.** Save the fork's state with `anvil_dumpState`.
- **Step 3, load.** Start a **plain** anvil (port 8560: chain id 84532, 100 dev accounts, Base Sepolia's 120M block gas limit) and load that state. There are no upstream round trips, so the timings are the bridge's and anvil's. On a live fork, each fresh storage slot costs a round trip to the RPC, about 320 ms per transaction.
- **Step 4, hammer.** `node test/tps/drawbridge-tps.mjs` runs four phases:
  - **raise storm:** 10,000 × `raise(Hedera, 0.05 PAI)`, round-robin over 100 senders;
  - **limiter burst:** 150 × 10 PAI against the lane's 1,000 PAI / 24 h limit;
  - **slam storm:** 30 days later, 10,000 × `slam(id)`;
  - **books:** the checks below.

  It does this in two modes:
  - **automine:** anvil mines as transactions arrive;
  - **blocks:** everything is queued, then mined block by block at 120M gas. This is Base Sepolia's shape: 120,000,000 gas per block every 200 ms (docs.base.org, *Throughput and Limits*).

Results go to `test/tps/drawbridge-tps-{automine,blocks}-<date>.json`, and the log to `test/logs/<date>/drawbridge-tps.log`.

**The books, checked after every run:**
- `inFlight` rose by exactly the PAI burned.
- basePAI supply fell by the same amount.
- `GateOpened` events = successful raises.
- `ReclaimRequested` events = successful slams.
- The limiter stopped the burst before the lane's limit was passed.

## Results (N = 10,000, 100 senders)
| Phase | Mode | Landed | Reverted | Gas each (median) | Blocks | Measured |
|---|---|---|---|---|---|---|
| raise | automine | **10,000** | 0 | 408,214 | 799 | 129 tx/s (anvil's own speed) |
| limiter burst (150 × 10 PAI) | automine | 49 | **101** `DB/rate-limit` | 408,226 | 6 | the limit held |
| slam | automine | **10,000** | 0 | 270,948 | 212 | 63 tx/s |
| raise | blocks (120M) | **10,000** | 0 | 408,214 | 35 | **293 per full block → 1,465 tx/s at 200 ms blocks** |
| limiter burst | blocks | 49 | **101** | 408,226 | 1 | the limit held |
| slam | blocks (120M) | 5,308, then priced out (see below) | 0 | 270,948 | 12 | **442 per full block → 2,210 tx/s at 200 ms blocks** |

The books passed in both modes. 990.05 PAI was burned in each, and `inFlight` and supply moved by exactly that. GateOpened was 10,049 = 10,000 + 49, and ReclaimRequested equalled the slams that landed.

**The ceiling is the block, not the contract.** A raise uses 408k gas because it carries a LayerZero send plus the Troll's toll. A slam uses 271k. So:

| Chain | Gas per block · block time | Raises per block → per second | Slams per block → per second |
|---|---|---|---|
| Base Sepolia (measured shape) | 120,000,000 · 200 ms | 293 → **1,465/s** | 442 → **2,210/s** |
| Base mainnet (docs.base.org) | 40,000,000 · 200 ms | 97 → **≈ 490/s** | 147 → **≈ 735/s** |
| Hedera | throttled by operations per second, not per block (HIP-1249); 15,000,000 gas per transaction; blocks every 2.09 s measured | not derivable from a block limit; the Hedera pages read (`evm/development/gas-fees.md`) give no per-second figure | — |

Both rates assume the bridge has the chain's blocks to itself. In practice it shares them.

## What it found
1. **A storm raises the toll, and a fixed `value` then reverts.** Full blocks back to back raise the base fee 12.5 % per block (EIP-1559).
   - In the first run, the base fee climbed past the hammer's fixed budget within 9 full blocks. Every raise after that reverted `TollUnpaid`, because the toll = (gas + 42,000) × gas price × 1.1618.
   - Nothing was lost: each transaction reverted whole, and nothing was burned.
   - The page budgets the toll at maxFeePerGas, and the agent sends its 0.02 ETH cap. Both are refunded the rest, so both were already safe. The hammer now does the same.
   - See FINDINGS 32 and `test/logs/2026-12-04/drawbridge-tps-tollunpaid.log`.
2. **A sustained storm prices out the tail.** In blocks mode, 47 full blocks in a row took the base fee from 0.68 gwei to 95.7 gwei, 141 times higher.
   - After 5,308 slams, the base fee passed the hammer's 100 gwei cap, and the remaining 4,692 slams dropped out of the pool.
   - A slam only *requests* a reclaim. Those crossings stay open, and their PAI stays in flight and reclaimable, so a retry at the new price completes them.
   - On Base at today's 0.005 gwei base fee, the same climb would end near 0.7 gwei.
   - The lesson for clients and agents: under sustained load, resubmit with a fee cap that follows the base fee. The Bridge card's Priority speed exists for this, and the gas.station panel shows when traffic is busy.
3. **The limiter holds under load.** In both modes, exactly the remaining allowance went through, 49 × 10 PAI. The other 101 reverted `DB/rate-limit` before spending anything.
4. **anvil 0.3.0's own limits** (not the bridge's):
   - Several transactions from one sender in one concurrent JSON-RPC batch lose a later nonce.
   - Automine stalls under a sustained flood: 8,856 valid transactions were left pending while it mined empty blocks.
   - The hammer avoids both. It sends one transaction per sender per batch, and in automine mode it waits for each batch. If a batch isn't mined within 1 s, it nudges with `evm_mine` and counts it; 0 nudges were needed in the final run.

## Files
- `test/run/drawbridge-tps.sh`: the runner (fork → warm → dump → plain anvil → hammer, both modes).
- `test/tps/drawbridge-tps.mjs`: the hammer. It has no dependencies, uses JSON-RPC batches, and refuses any RPC that isn't `127.0.0.1`.
- `test/tps/drawbridge-tps-automine-2026-12-04.json`, `test/tps/drawbridge-tps-blocks-2026-12-04.json`: per-phase results (landed, reverted, gas, blocks, base fee first and last, submit and wall time).
- `test/logs/2026-12-04/drawbridge-tps.log`, `drawbridge-tps-tollunpaid.log`: the runs.
- Related: the live gas a crossing needs is watched by the gas.station (`bridge/drawbridge/TECHNICAL.md` §14). LayerZero's share of a crossing's cost is in §15.
