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
