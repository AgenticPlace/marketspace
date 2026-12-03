# DrawbridgeV2: findings and fixes (new work, 2026-12-03)

Found by driving the imported contracts with LayerZero's own mock endpoints (`test/DrawbridgeV2.lz.t.sol`, `TestHelperOz5`). This was the first time DrawbridgeV2 had been compiled or run against an endpoint.

| # | Finding (pre-existing at `a26e000`) | Effect | Fix | Commit |
|---|---|---|---|---|
| 1 | Never compiled. With OZ 5, `OApp` doesn't pass `Ownable`'s constructor argument | build failure | `Ownable(_deployer)` in the constructor | `7c2ff57` |
| 2 | `OAppSender._payNative` requires `msg.value == nativeFee` exactly. `raise()` sends `lzFee + toll`, and `_ackBack` sends from inside `lzReceive`, where `msg.value` is 0 | **every `raise()` reverts `NotEnoughNative`, and no crossing could ever complete** | override `_payNative` to pay from the contract's balance. `raise()` can't spend ACK funds: if `msg.value < lzFee`, the subtraction underflows and reverts | this commit |
| 3 | `Troll.collect` returns `refund` as a number but keeps the ETH, outside the moat's accounting | `raise()` reverted paying a refund it never got. Even with that fixed, the excess would have been stranded in the Troll | the Troll sends the refund back to its caller. `Troll.t.sol` now asserts Troll balance == moat | this commit |
| 4 | The invariant suite is a scaffold (constant `true`, no actions) | the closure guarantees were untested | being replaced: the LZ suite here covers the round trip, bounce, slam and the peer check; a fuzzing handler is next | in progress |
| 5 | `test_OnlyBridgeCollects` pranked an unfunded caller | a false failure | `vm.deal` | `9b21ebd` |
| 6 | The deploy scripts read a raw key (`vm.envUint("DEPLOYER_PK")`) | breaks the repo's keystore-only rule | to rewrite to `--keystore`/`--sender` | open |
| 7 | `RoyalT.CROWN` is `0x…dEaD`, a placeholder the README says to pin to bankon.eth before deploy | royalties would burn | pin before any deploy | open |

## Gas budget (measured on mocks; calibrate on testnet)
- TRANSIT delivery on the destination (mint + quote + `fundAck` + LZ send of the CONFIRM): **~520k gas** in `lzReceive`. Use an executor lzReceive option of at least 1M with mocks. Real message libraries are lighter: measure on Base Sepolia and Hedera testnet before setting enforced options.
- CONFIRM delivery on the source (close + delete): **~6k gas**. The hard-coded `_defaultAckOptions` (50k) is enough.

## Results
`Troll.t.sol` 4/4, `DrawbridgeV2.lz.t.sol` 5/5 (log: `test/logs/2026-12-03/drawbridge-lz-after-fix.log`). Before the fixes: 1/5 (`drawbridge-lz-before-fix.log`).
