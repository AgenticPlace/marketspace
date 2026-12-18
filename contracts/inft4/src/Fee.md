# FEE — the BANKON φ fee

One library, one document. Every fee formula in the agent economy lives in `Fee.sol`; the recipients
and the routing live in the contracts that call it.

Callers: `Agency` (creating an agency) and, since 2026-12-15, `THOT_v3` and `THlNK` (each paid move).

```
place = 10^⌊log10(cost)⌋      the cost's leading digit place  (0 for a zero cost)
fee   = place × φ/10          φ/10 = 0.161803398874989484…   (18 dp)
total = cost + fee
```

## The leading-digit rule (operator decision, 2026-12-01)

**φ's digits start one decimal place after the FIRST digit of the cost.** The fee depends only on the
cost's order of magnitude: every cost with the same leading place pays the same fee, and one place up
pays ten times as much. Until 2026-12-01 the fee was `cost × φ/10`; on an exact power of ten the two
agree to the wei, and between powers of ten the rule is the smaller.

Integer form, exactly as `Fee.leadingPlace` / `Fee.goldenFee` implement it:

```solidity
if (cost == 0) return 0;
uint256 place = 1;
while (cost / place >= 10) place *= 10;
fee = (PHI_WAD * place) / (10 * WAD);
```

Worked examples, at 18 decimals:

| cost (ether) | leading place | fee (wei) | fee (ether) | **total** (ether) |
|---|---|---:|---|---|
| 0.001 | 0.001 | `161803398874989` | 0.000161803398874989 | **0.001161803398874989** |
| 0.0013 | 0.001 | `161803398874989` | 0.000161803398874989 | **0.001461803398874989** |
| 0.0001 | 0.0001 | `16180339887498` | 0.000016180339887498 | **0.000116180339887498** |
| 0.01 | 0.01 | `1618033988749894` | 0.001618033988749894 | **0.011618033988749894** |

Per-side and per-seat forms (`goldenFeeSides`, `agencyFee`, `agencyFeePerSeatSum`) apply the rule to the
**per-side cost**, then multiply by the count — never to `cost × sides`, which would move the leading
place and undercharge a large batch. The overflow boundary moves with the rule: `PHI_WAD × place`
overflows from place `1e59`, so a cost `≥ 1e59` wei reverts (it used to be `≈ 7.156e58`).

## Addition, not multiplication

`cost × 1.1618…` gives the same number and is still wrong, because **the fee and the cost go to
different recipients**: the cost to the chain (gas) or to the registry (mint price), the fee to
bankon.eth. Two payments, never one scaled payment. `BankonBatchWrapper.mintThrough` already works
this way — it forwards `contractFee` to the registry and keeps `fee` for the treasury.

`Fee.goldenTotalMultiplicativeForm` (now `cost + place × φ/10` as one expression) exists so the
equivalence is written down and named, and it is
documented as display-or-quote only. A single total invites a single transfer, and a single transfer
cannot pay two parties.

## The ordering rule

```solidity
fee = (PHI_WAD * place) / (10 * WAD);   // multiply first, divide last
```

`PHI_WAD / (10 * WAD)` is **zero** in integer arithmetic. Dividing early discards the eighteen
decimals the design exists to preserve: at `1e15` wei the correct fee is `161803398874989`, and the
naive ordering returns `0`.

## Two constants, one frozen

| Source | φ/10 as | fee on 0.001 ETH |
|---|---|---|
| `Fee.goldenFee` / `cp2048_constants.PHI_OVER_TEN_WAD` | 18 dp | `161803398874989` |
| `Fee.legacyPhiFee` / deployed `BankonBatchWrapper.GOLDEN_BPS = 1618/10000` | 4 sig figs | `161800000000000` |

They differ by ~3.4 gwei per 0.001 ETH. **New contracts use `goldenFee`. The legacy constant must
never be "fixed."** It is frozen by deployment topology, not by taste: `BankonBatchWrapper` is
CREATE2-deployed with a constants-only constructor precisely so its address is identical on every
chain. Change the constant → change the initcode → change the address → break the chain of custody
that leads back to the origin. Parity with a deployed contract is a feature; drift from it is a bug.

## Decimals below 18

The arithmetic is unchanged; the truncation is not.

| Chain | Unit | cost | fee | total | dropped |
|---|---|---|---|---|---|
| EVM | wei (18) | `1000000000000000` | `161803398874989` | `1161803398874989` | 0 |
| Algorand | µALGO (6) | `1000` | `161` | `1161` | `0.803398874989484` µALGO |

(Both costs are exact powers of ten, so the leading-digit rule gives the same fee as `cost × φ/10`.)

`0.0011618` needs a seventh decimal that µALGO cannot hold — which is exactly why 18 dp preserves it
on EVM and Algorand records a documented truncation. **We floor, never round up**: the fee sits on
top of a cost the payer already owes, so the house absorbs the sub-unit, not the payer.
`goldenFeeWithRemainder` returns the discarded part for any caller that must account for it.

## Rounding an agency: once, or once per seat

These are not the same number:

| | 10 seats at 0.001 ETH | rounds |
|---|---:|---|
| `agencyFee(seatCost, seats)` | `1618033988749894` | once, at the end |
| `agencyFeePerSeatSum(seatCost, seats)` | `1618033988749890` | once per seat |

The gap is at most `seats − 1` wei and **always falls the same way**: the batch form is the larger, so
under it the payer pays the extra wei. That is the opposite of how this library floors everywhere
else, which is why both forms are named instead of one being chosen silently.

`agencyFeePerSeatSum` charges an agency exactly what the same agents would have cost minted one at a
time — a property a participant can check for themselves, which matters more than four wei.

## The Fibonacci ladder

The rate is φ/10. The **ladder** is how agency size enters:

```
k   = fibIndex(n)          // largest k with F(k) ≤ n:  1→2, 5→5, 13→7, 55→10
fee = fibLadder(agencyFee(seatCost, seats), k, k+1)
```

`fibLadder(fee, k, k+1)` is a per-seat volume **discount** converging to 1/φ = 0.618;
`fibLadder(fee, k+1, k)` is a **surcharge** converging to φ. The direction is a parameter, not a
baked-in constant, because it is an operator decision and a library is the wrong place to make one
silently. Fibonacci and φ are the same curve — the ratio of consecutive Fibonacci numbers converges
to φ — sampled discretely rather than continuously.

## What is not here

Recipients, the OVERLORD 61.8 / OVERSEER 38.2 split, per-chain minimum floors, and any treasury state.
A library holds no funds and knows no addresses. `OVERSEER_BPS` is present as a constant so callers do
not re-derive it, and `atLeast(fee, minWei)` is provided so a floor is one call away — but choosing
the floor per chain, and paying anyone, belongs to the contract that has the money.

## Test vectors

Asserted in `test/Fee.t.sol`, and matching values already passing elsewhere in the tree
(`test/cp2048/gas_service_test.sol`, `BankonBatchWrapper.t.sol`) — those vectors are at 0.001 ether, a
power of ten, so the leading-digit rule leaves them unchanged:

```
goldenFee(0.001 ether)                   == 161803398874989
goldenFee(0.0013 ether)                  == 161803398874989      (same leading place, same fee)
goldenTotal(0.0013 ether)                == 1461803398874989
goldenFee(0.0001 ether)                  == 16180339887498
goldenFee(0.01 ether)                    == 1618033988749894     (one place up, ten times)
goldenTotal(0.001 ether)                 == 1161803398874989
goldenFeeSides(0.001 ether, 2)           == 323606797749978
legacyPhiFee(0.001 ether)                == 161800000000000      (0.0001618 ether, frozen, NOT the rule)
```

Run: `FOUNDRY_PROFILE=fee forge test -vv`
