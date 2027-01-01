# `breaker.sol`: a circuit breaker without a key

**Not part of the bridge launch.** Meant for lending later.

`tripped(pythRead)` compares two prices: the oracle's `fallbackMedian()` and a Pyth price the caller has just updated and passes in. It answers true, meaning stop, when they differ by more than `maxDivergeBps`
of the lower one, and also when either is zero. It holds no state, so it clears by itself when the two agree again.

The caller supplies `pythRead`. A contract that relies on this must read Pyth itself in the same transaction and never take the number from its own caller.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `maxDivergeBps()` → uint256 | view | `0xa8bb6f68` |
| `oracle()` → address | view | `0x7dc0d1d0` |
| `tripped(uint256 pythRead)` → bool | view | `0xdb14deea` |
