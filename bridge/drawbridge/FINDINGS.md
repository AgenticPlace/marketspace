# DrawbridgeV2: findings and fixes (new work, 2026-12-03)

Found by driving the imported contracts with LayerZero's own mock endpoints (`test/DrawbridgeV2.lz.t.sol`, `TestHelperOz5`). This was the first time DrawbridgeV2 had been compiled or run against an endpoint.

| # | Finding (pre-existing at `a26e000`) | Effect | Fix | Commit |
|---|---|---|---|---|
| 1 | Never compiled. With OZ 5, `OApp` doesn't pass `Ownable`'s constructor argument | build failure | `Ownable(_deployer)` in the constructor | `7c2ff57` |
| 2 | `OAppSender._payNative` requires `msg.value == nativeFee` exactly. `raise()` sends `lzFee + toll`, and `_ackBack` sends from inside `lzReceive`, where `msg.value` is 0 | **every `raise()` reverts `NotEnoughNative`, and no crossing could ever complete** | override `_payNative` to pay from the contract's balance. `raise()` can't spend ACK funds: if `msg.value < lzFee`, the subtraction underflows and reverts | this commit |
| 3 | `Troll.collect` returns `refund` as a number but keeps the ETH, outside the moat's accounting | `raise()` reverted paying a refund it never got. Even with that fixed, the excess would have been stranded in the Troll | the Troll sends the refund back to its caller. `Troll.t.sol` now asserts Troll balance == moat | this commit |
| 4 | The invariant suite is a scaffold (constant `true`, no actions; the handler inherited `Test`, so Foundry excluded it from fuzzing) | the closure guarantees were untested | replaced by `test/DrawbridgeV2.closure.t.sol`: a real handler (raise/deliver/warp/slam on LZ mock endpoints) plus an `afterInvariant` drain that proves complete closure. The scaffold was removed | this commit |
| 5 | `test_OnlyBridgeCollects` pranked an unfunded caller | a false failure | `vm.deal` | `9b21ebd` |
| 6 | The deploy scripts read a raw key (`vm.envUint("DEPLOYER_PK")`) | breaks the repo's keystore-only rule | to rewrite to `--keystore`/`--sender` | open |
| 8 | **`slam()` refunded on a timer alone.** A transit delivered in time whose CONFIRM arrived after `RECLAIM_DELAY` (executor delay, ACK gas or fees) let anyone slam: a refund on the source *and* a mint on the destination. The staleness bounce covers only late transits, not late CONFIRMs | **double payout** (found by the closure invariants, reproduced in `test_slam_afterDeliveredTransit_doesNotDoublePay`) | `slam(id, options)` now sends RECLAIM to the destination. A destination receipt per id (`landed`: minted or cancelled) answers CONFIRM if it minted, or cancels and BOUNCEs if not. A cancelled id can never mint later. A duplicate CONFIRM is ignored instead of reverting. Cost: one storage slot per crossing on the destination | this commit |
| 9 | The CONFIRM's hard-coded 50k gas ran out on a cold record delete | crossings hang until someone retries with more gas (no loss) | `ACK_GAS = 150_000`, built with `OptionsBuilder`; calibrate per chain | this commit |
| 7 | `RoyalT.CROWN` is `0x…dEaD`, a placeholder the README says to pin to bankon.eth before deploy | royalties would burn | pin before any deploy | open |

## Gas budget (measured on mocks; calibrate on testnet)
- TRANSIT delivery on the destination (mint + quote + `fundAck` + LZ send of the CONFIRM): **~520k gas** in `lzReceive`. Use an executor lzReceive option of at least 1M with mocks. Real message libraries are lighter: measure on Base Sepolia and Hedera testnet before setting enforced options.
- CONFIRM delivery on the source (close + delete): ~6k gas warm, but it ran out of gas inside 50k on a cold delete. `ACK_GAS` is now 150k.
- RECLAIM delivery on the destination: answers with an LZ send, so budget like a TRANSIT (~520k on mocks).

## Results
- `Troll.t.sol` 4/4.
- `DrawbridgeV2.lz.t.sol` 6/6: round trip, gas price above 0, reclaim refund, late CONFIRM paid exactly once, stale bounce, peer check.
- `DrawbridgeV2.closure.t.sol` 2/2 invariants: 48 runs × 24 calls, with a drain-and-close check after every run.

Log: `test/logs/2026-12-03/drawbridge-after-reclaim-fix.log`. Before the fixes: 1/5 (`drawbridge-lz-before-fix.log`).

**Changed semantics, for the record:** `slam` is now `slam(bytes32 id, bytes options) payable`, and the refund arrives with the BOUNCE, not in the same transaction.

## Deploy scripts (2026-12-03)
| # | Finding (pre-existing) | Fix |
|---|---|---|
| 10 | `DeployDrawbridgeV2.s.sol` pinned the Troll to a bridge address predicted with **placeholder** constructor arguments (`pai = 0, troll = 0`). With CREATE2 the cycle can't be solved: the bridge's initcode contains the Troll's address and vice versa | `script/DeployDrawbridge.s.sol` uses Create3d: addresses depend only on (deployer, salt), so all are predicted first. It checks every immutable after deploying |
| 11 | Both scripts read a raw key (`vm.envUint("DEPLOYER_PK")`) | `vm.startBroadcast()` with the wallet from the command line; it refuses Foundry's default sender |
| 12 | "Renounce → zero privileged surface" left the endpoint delegate with the deployer (finding in the lane-registry commit) | the delegate follows the owner |

The new script also:
- refuses an endpoint whose `eid()` differs from the config (the 0G 40419 trap);
- refuses to bootstrap Create3d on a live chain, and pins its codehash;
- refuses mainnet without `ALLOW_MAINNET=1` and a pinned `CROWN`;
- is idempotent;
- proposes lanes to every other chain in `config/testnet.json`.

**Rehearsal:** anvil forked from Base Sepolia (block 66,786,000), using the real EndpointV2 (eid 40245), deploying as the agent address `0x80040C8C…C9F0`, impersonated.
- 7 transactions, all successful.
- The owner and the endpoint delegate are both the agent. The lanes to 40285 (Hedera) and 40428 (0G) are proposed.

Log: `test/logs/2026-12-03/drawbridge-deploy-rehearsal.log`.

Addresses for a real deploy from that key, the same on every chain once Create3d is placed (Create3d depends only on deployer + salt, never on constructor arguments):

| Contract | Address |
|---|---|
| RoyalT | `0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8` |
| Troll | `0x469c763A709082c775f0505F750b1A7591DC0d75` |
| PAIm (the credit token) | `0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3` |
| DrawbridgeV2 | `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39` |
| CreditWell | `0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d` |

## Credit token (D1 = b): PAIm, with CreditWell as its gate
- **Finding (pre-existing):** PAIm's gate was the Troll, which has no deposit path, so no PAI could ever be created.
- **The fix:** `src/credit_well.sol`. No owner and no fee. USDC (6 decimals) in, PAI (18 decimals) out, 1:1; redeem burns exact multiples of 1e12 only. Deployed with `usdc = 0` on Hedera and 0G, where it refuses deposits and PAI arrives only by bridge.
- **Tests:** `test/CreditWell.t.sol` 7/7, including deposit → bridge out → bridge back → redeem with the backing invariant (well USDC × 1e12 = supply on every chain + in flight) at every step, and 10k fuzz runs.
- **Rehearsal with real Base Sepolia USDC (FiatToken) on the fork:** deposit 20 → 20 PAI; redeem 5 → 5 USDC; the well holds 15 USDC for 15 PAI.
- **Safety check seen in practice:** re-running the script on a fork that held the old PAIm (gate = Troll) refused with `pai minters`.
- **All bridge suites: 28/28** (`test/logs/2026-12-03/drawbridge-all.log`).

## Naming (2026-12-03)
- `PAIm` now takes `(name, symbol)`; it used to be fixed at "PAI".
- **Symbols per chain:** `PAI` on Base, `gPAI` on 0G, `hPAI` on Hedera; xPAI is the intermediary (in-flight) form. See bridge/DESIGN.md, Naming.
- **Deploy check:** the script reads `paiSymbol` from the config and checks it.
- **Results:** all suites 29/29, including `test_symbols_prefixPerChain`. Re-rehearsed on the Base Sepolia fork: the symbol is `PAI`, and the addresses are unchanged.

## hPAI and two bridge fixes (2026-12-03)
| # | Finding | Fix |
|---|---|---|
| 13 | A destination `pai.mint` that reverted rolled back the whole `lzReceive`: the LayerZero message stayed stuck (retryable) and the crossing waited until the sender called `slam`. Harmless for PAIm, whose mint can't revert, but HTS mints can (code 184, recipient not associated) | `try pai.mint` → on failure, mark the crossing cancelled and send BOUNCE; the source refunds. Mutation-tested: the old code fails `test_unassociatedContractRecipient_bounces_thenWorksOnceAssociated` with `HTSFailed(transferToken, 184)` |
| 14 | `raise` accepted any amount. hPAI has 6 decimals, so an amount below 1e12 units couldn't land on Hedera | `require(amt % DUST_UNIT == 0, "DB/dust")` on every lane. The closure handler now picks whole multiples |
| 15 | scaffold-hbar's `int64(uint64(x))` cast pattern truncates silently | hPAI's `_units` checks `amt % 1e12 == 0` and `amt / 1e12 ≤ int64.max`, and reverts otherwise (`TooLarge`, tested at max+1) |

**hPAI** (`src/hpai_hedera.sol`):
- An HTS adapter behind the unchanged `IPAImBridge`, with no owner or admin key; only the bridge can call it. Its `init()` is one-shot and creates the token.
- hPAI is the token's treasury and holds both the supply and wipe keys. `burn` wipes, and the bridge only burns from `msg.sender`.
- Tested against `test/mocks/MockHTS.sol`, which is etched at 0x167.

**Results:**
- `test/HPAI.t.sol` 10/10, all suites 39/39.
- Script HTS path rehearsed: `test/logs/2026-12-03/hpai-deploy-rehearsal.log`.
- The first broadcast ran out of funds, because `htsInitValue` (10 HBAR = 10e18 in wire units) equalled the fork balance. After a top-up, the idempotent re-run completed.

## Hostile scenarios H11–H14 (2026-12-03)
`test/DrawbridgeV2.hostile.t.sol`: **17/17**. All suites **56/56** (`test/logs/2026-12-03/drawbridge-all-with-hostile.log`). No contract change was needed.

| # | Attack | Result |
|---|---|---|
| H11 | Spoofed peer. Covers a TRANSIT from a stranger, the real peer's address claimed from an eid with no lane, a direct `lzReceive` that skips the endpoint, and a forged CONFIRM or BOUNCE against an open crossing | All rejected by OApp's (eid, address) peer check and endpoint check. The crossing stays OPEN, nothing is minted or refunded |
| H12 | Replays. Covers a CONFIRM after close, a CONFIRM for an unknown id, a TRANSIT under a new nonce, a BOUNCE after refund, and a CONFIRM after refund | Exactly once holds: one mint, one refund, no second close, no `inFlight` underflow. Replays return without reverting, so a duplicate can't jam the LZ channel |
| H13 | The stale 0G eid 40419 | All three configs carry 40428. A raise to 40419 reverts `DB/lane-closed` with nothing burned. A packet claiming srcEid 40419 is rejected. The deploy script's `endpoint.eid()` check is modelled on the mock |
| H14 | Fee units (tinybar vs weibar) | The fee sent at 1/1e10 scale reverts and the burn rolls back. With `msg.value = 0`, the bridge's own balance (ACK funds) can't pay a user's fee. Overpaying returns everything above the LZ fee |

**Mutation check:**
- **Caught:** removing `if (landed[id] == LANDED_MINTED) return;` makes `test_H12_replayedTransit_mintsOnce` fail (200 PAI minted instead of 100).
- **Equivalent mutant:** removing the duplicate-CONFIRM guard (`if (c.gate != Gate.OPEN) return;`) breaks no test. A replayed CONFIRM finds a deleted record (amount 0), so `_close` subtracts 0 and deletes nothing new.
  - The guard is a backstop, not load-bearing. It stays in, because it documents intent and protects any future state where a CONFIRMED record outlives its transaction.
