# `pai.sol`: the PAI token on an EVM chain

An ERC-20 with 18 decimals ([`Token`](base/token.md)) that keeps its own minting book ([`SpanLedger`](base/span_ledger.md)). Named for its home: PAIBASE / basePAI on Base. On Hedera PAI is
[`hbarPAI`](../spans/hedera/hbar_pai.md) instead.

- `mint(to, amt)`: spans only. `_enterMint` checks the caller, pause, net cap and limit before the balance changes.
- `burn(from, amt)`: spans only, with **no allowance**. That is safe because the well and the Drawbridge, whose code is fixed, pass only their own caller, and any later span can name only itself.

The owner governs the spans. It cannot mint, move, burn or freeze. There is no upgrade: a new version is a new token at a new address.

The constructor fixes the well and the Drawbridge for good. Their addresses are known beforehand through [Create3d](../deployer/create3d/src/Create3d.md), so the contracts can name each other in one deployment.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `applySpan(address span)` | changes | `0x2b691486` |
| `approve(address spender, uint256 amount)` → bool | changes | `0x095ea7b3` |
| `burn(address from, uint256 amt)` | changes | `0x9dc29fac` |
| `cancelSpan(address span)` | changes | `0xb53f89cb` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `lowerSpan(address span, uint128 limit, uint128 allowance)` | changes | `0x101f68ec` |
| `mint(address to, uint256 amt)` | changes | `0x40c10f19` |
| `pauseSpan(address span, uint64 seconds_)` | changes | `0x526b2db6` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `setSpan(address span, uint128 limit, uint64 window, uint128 allowance)` | changes | `0x460eb61d` |
| `transfer(address to, uint256 amount)` → bool | changes | `0xa9059cbb` |
| `transferFrom(address from, address to, uint256 amount)` → bool | changes | `0x23b872dd` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `unpauseSpan(address span)` | changes | `0x1347ba38` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `POWER_LIMITS()` → uint256 | view | `0x6b542a86` |
| `POWER_SPANS()` → uint256 | view | `0x8a65f09c` |
| `SPAN_DELAY()` → uint64 | view | `0x0cfeba56` |
| `allowance(address, address)` → uint256 | view | `0xdd62ed3e` |
| `balanceOf(address)` → uint256 | view | `0x70a08231` |
| `decimals()` → uint8 | view | `0x313ce567` |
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
| `symbol()` → string | view | `0x95d89b41` |
| `totalSupply()` → uint256 | view | `0x18160ddd` |
| `well()` → address | view | `0xc0878f0c` |

**Events:** `Approval(address owner, address spender, uint256 amount)` · `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `Lockdown(address guardian)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PowersRenounced(uint256 powers, uint256 renounced)` · `SpanCancelled(address span)` · `SpanPaused(address span, uint64 until)` · `SpanProposed(address span, uint128 limit, uint64 window, uint128 allowance, uint64 appliesAt)` · `SpanSet(address span, uint128 limit, uint64 window, uint128 allowance)` · `Transfer(address from, address to, uint256 amount)`

**Errors:** `NotSpan(address caller)` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)` · `SpanBurnsOnlyItsOwn(address span, address from)` · `SpanIsPaused(address span, uint64 until)` · `SpanOverLimit(address span, uint256 amt, uint256 room)` · `SpanOverNetCap(address span, uint256 amt, uint256 room)`
