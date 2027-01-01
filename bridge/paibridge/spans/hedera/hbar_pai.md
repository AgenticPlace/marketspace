# `hbar_pai.sol`: PAI on Hedera

hbarPAI is a native Hedera token. This contract creates it, is its treasury, and holds two keys: **supply** and **wipe**. There is no admin, freeze, pause, KYC or fee key, so nobody, the owner included, can change the token,
stop an account or add a fee. It keeps the same minting book as PAI: [`SpanLedger`](../../core/base/span_ledger.md).

## Six decimals

Hedera counts in `int64`. With 18 decimals only 9.2 PAI could ever exist, so the token has 6 and one unit is 10¹² PAI units. The contract's own calls speak 18 decimals. `_units` converts and reverts on an amount that is not a
whole multiple (`Dust`), on zero, and above `int64` (`TooLarge`). Nothing is ever rounded.

## Calls

- `init()`: anyone, once, paying Hedera's creation fee. Name, symbol, decimals and keys were fixed at deployment, so whoever calls it creates the token as intended and gains nothing. What the fee leaves stays for renewal.
- `mint(to, amt)`: spans only. Checks the book, mints to this contract, transfers to the recipient. If the recipient cannot hold the token (a contract that is not associated, an account without a free association slot),
  the transfer's code is not SUCCESS, everything reverts, and the Drawbridge sends the crossing back.
- `burn(from, amt)`: spans only. Wipes from the holder's account. The well and the Drawbridge name only their own caller.
- `supplyAsPAI`, `balanceAsPAI`: the token's numbers in 18 decimals.

The text checks in the constructor (1 to 100 bytes, no NUL) make a bad name fail at deployment and not in `init()`, where the fee would be at stake.

## Trust

Hedera's token service is software we cannot check. A fault there could create hbarPAI outside this contract; every verifier would then truthfully report a crossing of it. What holds is Base's side: its lane lets back only
what was sent. HBAR held here pays the token's renewal every 90 days and cannot be withdrawn. The contract's own balance must not run out: `ops/readback.mjs` watches it.

Tests: `test/hbarPAI.t.sol` against a stand-in for `0x167`; `anvil/forks.mjs`. Hedera itself is tested on its public testnet.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `applySpan(address span)` | changes | `0x2b691486` |
| `burn(address from, uint256 amt)` | changes | `0x9dc29fac` |
| `cancelSpan(address span)` | changes | `0xb53f89cb` |
| `init()` → address created | payable | `0xe1c7392a` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `lowerSpan(address span, uint128 limit, uint128 allowance)` | changes | `0x101f68ec` |
| `mint(address to, uint256 amt)` | changes | `0x40c10f19` |
| `pauseSpan(address span, uint64 seconds_)` | changes | `0x526b2db6` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `setSpan(address span, uint128 limit, uint64 window, uint128 allowance)` | changes | `0x460eb61d` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `unpauseSpan(address span)` | changes | `0x1347ba38` |
| `HTS_DECIMALS()` → int32 | view | `0xf2c7569d` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `POWER_LIMITS()` → uint256 | view | `0x6b542a86` |
| `POWER_SPANS()` → uint256 | view | `0x8a65f09c` |
| `SCALE()` → uint256 | view | `0xeced5526` |
| `SPAN_DELAY()` → uint64 | view | `0x0cfeba56` |
| `balanceAsPAI(address a)` → uint256 | view | `0x68896990` |
| `drawbridge()` → address | view | `0x96d7a29d` |
| `guardian()` → address | view | `0x452a9320` |
| `mintLimits(address)` → uint128 limit, uint64 window, uint128 used, uint64 at | view | `0x641c7f22` |
| `mintable(address span)` → uint256 | view | `0x59441eae` |
| `name()` → string | view | `0x06fdde03` |
| `nextGuardian()` → address | view | `0x4818e84d` |
| `nextGuardianAt()` → uint64 | view | `0xbd67c9f7` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `pendingSpans(address)` → SpanLedger.Terms terms, uint64 appliesAt | view | `0x9d8892f0` |
| `renounced()` → uint256 | view | `0xd232c220` |
| `spanCount()` → uint256 | view | `0xd462b62a` |
| `spanList(uint256)` → address | view | `0xe25066eb` |
| `spans(address)` → bool active, uint64 pausedUntil, uint128 allowance, int256 net | view | `0x22798e51` |
| `supplyAsPAI()` → uint256 | view | `0xb096f38e` |
| `symbol()` → string | view | `0x95d89b41` |
| `token()` → address | view | `0xfc0c546a` |
| `well()` → address | view | `0xc0878f0c` |
| `receive()` | payable | |

**Events:** `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `Initialized(address token)` · `Lockdown(address guardian)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PowersRenounced(uint256 powers, uint256 renounced)` · `SpanCancelled(address span)` · `SpanPaused(address span, uint64 until)` · `SpanProposed(address span, uint128 limit, uint64 window, uint128 allowance, uint64 appliesAt)` · `SpanSet(address span, uint128 limit, uint64 window, uint128 allowance)`

**Errors:** `AlreadyInitialized()` · `BadText()` · `Dust(uint256 amt)` · `HTSFailed(bytes4 op, int64 responseCode)` · `NotInitialized()` · `NotSpan(address caller)` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)` · `SpanBurnsOnlyItsOwn(address span, address from)` · `SpanIsPaused(address span, uint64 until)` · `SpanOverLimit(address span, uint256 amt, uint256 room)` · `SpanOverNetCap(address span, uint256 amt, uint256 room)` · `TooLarge(uint256 amt)`
