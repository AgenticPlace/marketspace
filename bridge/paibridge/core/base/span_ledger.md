# `span_ledger.sol`: who may create PAI, and how much

The token keeps this book itself. Whatever goes wrong in a bridge, the token creates no more than the book allows. Base of [`PAI`](../pai.md) and [`hbarPAI`](../../spans/hedera/hbar_pai.md).

## A span

A contract that may mint and burn. Two are fixed at deployment: the **well** (PAI against USDC) and the **Drawbridge** (PAI against a burn elsewhere). Others can be added later.

| Field | Meaning |
|---|---|
| `active` | set once, never unset. To retire a span, set its limit to zero |
| `net` | destroyed minus created, over its whole life |
| `allowance` | how far `net` may go below zero. The largest `uint128` means no net cap: only the well has that, because its PAI is matched by USDC in the same transaction |
| `mintLimits` | a [`Limit`](limits.md) on what it **adds**: minting counts up, burning counts back down |
| `pausedUntil` | no creation until then |

## The two moves

`_enterMint(amt)` runs before anything is created. In order: is the caller a span; is it paused; does the amount fit `uint128`; is it within `net + allowance`; is it within the limit. Each failure has
its own error, naming the room that was left. Then `net` falls.

`_enterBurn(from, amt)` runs before anything is destroyed. There is no limit, no pause and no net cap: **a brake never stops anyone from redeeming or leaving.** The well and the Drawbridge burn only
their own caller's PAI (their code is fixed and says so). A span added later may burn only what it holds itself, and `SpanBurnsOnlyItsOwn` stops the rest, so an added span can never
destroy anyone else's PAI.

A refund is a mint too. When a crossing bounces, the origin's Drawbridge mints the PAI back; its burn had raised `net` and lowered the count by the same amount, so a refund normally has room.
**Do not lower the Drawbridge's span to zero while crossings are open:** their refunds would wait until it is raised. Pause or freeze the lane instead.

## Governing

- `setSpan`: owner. Terms that only tighten an active span apply at once. Anything else is written to `pendingSpans` and waits `SPAN_DELAY`. A new span must have a net cap.
- `applySpan`: anyone, after the delay, while the owner still holds the power.
- `cancelSpan`, `lowerSpan`, `pauseSpan`: owner or guardian.
- `unpauseSpan`: guardian, or the owner while there is none.

A paused Drawbridge span makes arrivals **bounce** (the mint is refused) and refunds wait. To make messages wait instead, use `pauseLane` or the verifier's `halt`.

## Invariants, and where they are tested

- A span's creations minus its burnings never exceed its allowance. `test/SpanLedger.t.sol`, `test/Caps.t.sol`.
- On PAI, the sum of `created − destroyed` over all spans is the total supply. `test/Outsider.t.sol`, `testFuzz_theBooksAgree`.
- A deposit redeemed at once leaves the day's limit as it was. `test_depositAndRedeem_usesUpNobodysDay`.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `applySpan(address span)` | changes | `0x2b691486` |
| `cancelSpan(address span)` | changes | `0xb53f89cb` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `lowerSpan(address span, uint128 limit, uint128 allowance)` | changes | `0x101f68ec` |
| `pauseSpan(address span, uint64 seconds_)` | changes | `0x526b2db6` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `setSpan(address span, uint128 limit, uint64 window, uint128 allowance)` | changes | `0x460eb61d` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `unpauseSpan(address span)` | changes | `0x1347ba38` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `POWER_LIMITS()` → uint256 | view | `0x6b542a86` |
| `POWER_SPANS()` → uint256 | view | `0x8a65f09c` |
| `SPAN_DELAY()` → uint64 | view | `0x0cfeba56` |
| `drawbridge()` → address | view | `0x96d7a29d` |
| `guardian()` → address | view | `0x452a9320` |
| `mintLimits(address)` → uint128 limit, uint64 window, uint128 used, uint64 at | view | `0x641c7f22` |
| `mintable(address span)` → uint256 | view | `0x59441eae` |
| `nextGuardian()` → address | view | `0x4818e84d` |
| `nextGuardianAt()` → uint64 | view | `0xbd67c9f7` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `pendingSpans(address)` → SpanLedger.Terms terms, uint64 appliesAt | view | `0x9d8892f0` |
| `renounced()` → uint256 | view | `0xd232c220` |
| `spanCount()` → uint256 | view | `0xd462b62a` |
| `spanList(uint256)` → address | view | `0xe25066eb` |
| `spans(address)` → bool active, uint64 pausedUntil, uint128 allowance, int256 net | view | `0x22798e51` |
| `well()` → address | view | `0xc0878f0c` |

**Events:** `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `Lockdown(address guardian)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PowersRenounced(uint256 powers, uint256 renounced)` · `SpanCancelled(address span)` · `SpanPaused(address span, uint64 until)` · `SpanProposed(address span, uint128 limit, uint64 window, uint128 allowance, uint64 appliesAt)` · `SpanSet(address span, uint128 limit, uint64 window, uint128 allowance)`

**Errors:** `NotSpan(address caller)` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)` · `SpanBurnsOnlyItsOwn(address span, address from)` · `SpanIsPaused(address span, uint64 until)` · `SpanOverLimit(address span, uint256 amt, uint256 room)` · `SpanOverNetCap(address span, uint256 amt, uint256 room)`
