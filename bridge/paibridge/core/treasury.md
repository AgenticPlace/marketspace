# `treasury.sol`: where the fees go

Receives 38.2% of every Tfee ([`Troll`](troll.md)) and swapPAI's phi fee. Anyone may pay in. Only the **OVERLORD** takes out. It holds fees only, never the USDC behind PAI.

- `offerOverlord(next)` then `acceptOverlord()`: the right moves in two steps, so it cannot go to an address that cannot act. It cannot be given up.
- `redeem(to, amount)` sends coin; `redeemToken(token, to, amount)` sends an ERC-20 that landed here.
- `received` and `redeemed` are running totals of coin. Coin forced in by a self-destructing contract is not in `received` but can be redeemed.

`receive()` writes storage and needs more than 2,300 gas: pay in with a call, not with Solidity's `transfer`. On Hedera a plain HBAR transfer does not run `receive()`, so it is held but not counted.

The Troll pays the Treasury inside every crossing, so this contract must never refuse coin. It cannot: `receive()` has no condition.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOverlord()` | changes | `0x0b7d91dc` |
| `offerOverlord(address next)` | changes | `0x05491ca6` |
| `redeem(address to, uint256 amount)` | changes | `0x1e9a6950` |
| `redeemToken(address token, address to, uint256 amount)` | changes | `0x0d71bdc3` |
| `overlord()` → address | view | `0xd82671c9` |
| `pendingOverlord()` → address | view | `0xba0b49b9` |
| `received()` → uint256 | view | `0x83a6deb5` |
| `redeemed()` → uint256 | view | `0xe231bff0` |
| `receive()` | payable | |

**Events:** `OverlordChanged(address previous, address overlord)` · `OverlordOffered(address overlord, address next)` · `Paid(address from, uint256 amount)` · `Redeemed(address to, uint256 amount)` · `RedeemedToken(address token, address to, uint256 amount)`

**Errors:** `CoinNotSent(address to, uint256 amount)` · `NotOffered()` · `NotOverlord()` · `TokenCallFailed(address token)`
