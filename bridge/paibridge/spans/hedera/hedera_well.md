# `hedera_well.sol`: the well on Hedera

The [`CreditWell`](../../core/credit_well.md) for Hedera's own USDC (0.0.456858), a native token with 6 decimals. Everything about the peg is the CreditWell's; this adds one thing.

On Hedera a contract must be **associated** with a token before it can hold any. `associate()` asks the USDC token to associate this well (HIP-719). Anyone may call it and repeat it: response 22 is success, 194 means it was
done already, anything else reverts `AssociationFailed`. Until then every deposit reverts and nothing is minted.

A holder must be associated too, with USDC to be paid by `redeem` and with hbarPAI to receive from `deposit`. If not, the call reverts and nothing is lost.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `associate()` | changes | `0x0a754de6` |
| `deposit(uint256 usdcIn, address to)` → uint256 paiOut | changes | `0x6e553f65` |
| `redeem(uint256 paiIn, address to)` → uint256 usdcOut | changes | `0x7bde82f2` |
| `SCALE()` → uint256 | view | `0xeced5526` |
| `pai()` → address | view | `0xdd432107` |
| `usdc()` → address | view | `0x3e413bee` |

**Events:** `Associated(address token)` · `Deposited(address from, address to, uint256 usdcIn, uint256 paiOut)` · `Redeemed(address from, address to, uint256 paiIn, uint256 usdcOut)`

**Errors:** `AssociationFailed(uint256 responseCode)` · `TokenCallFailed(address token)`
