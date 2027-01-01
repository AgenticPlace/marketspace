# `hedera_swap.sol`: HBAR to and from PAI

The Hedera sibling of [`core/swap_pai.sol`](../../core/swap_pai.md). A helper beside the HederaWell: it has no right to mint, the bridge does not know it, and nothing depends on it.

| Call | Path |
|---|---|
| `buy` | HBAR → SaucerSwap V1 → USDC → `HederaWell.deposit` 1:1 → PAI |
| `sell` | PAI → `HederaWell.redeem` 1:1 → USDC → SaucerSwap V1 → HBAR |

PAI needs no pool of its own: the well turns PAI into USDC and back at 1:1 without limit of depth, so the only price paid is that of the HBAR/USDC pool.

## Why it differs from `swapPAI`

- **HTS tokens.** This contract must be associated with USDC and with PAI's token before it can hold them. `associate()` does both, by anyone, and is harmless twice.
- **HBAR is not wrapped here.** SaucerSwap's V1 router takes and gives HBAR itself. The pair is fixed (HBAR/USDC); no path comes from the caller, so no foreign token is ever called.
- **Two units.** Amounts of PAI are in 18 decimals, as everywhere in this repo. The caller approves the PAI *token* (`hbarPAI.token()`), which counts in 6. HBAR inside a contract counts in 8 decimals, while a wallet's `value` counts in 18.

## What protects the caller

- **The least they accept**, handed to the router and checked again on what came back. There is no oracle: a floor of zero invites sandwiching.
- **A deadline** and **a reentrancy lock** on both calls.
- **Nothing left behind.** Approvals are exact, `buy` deposits only what arrived, and `sell` reverts if the router left some of the USDC.
- It has no `receive()`: stray HBAR sent by a call is refused.

## The phi fee

As in `swapPAI`: on the gas the call used plus `FEE_OVERHEAD_GAS`, by the rule in [`phi.sol`](../../core/base/phi.md), to the Treasury. Send a budget; the rest returns in the same transaction.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `associate()` | changes | `0x0a754de6` |
| `buy(uint256 hbarIn, uint256 minPai, address to, uint256 deadline)` → uint256 paiOut | payable | `0x8945257c` |
| `sell(uint256 paiIn, uint256 minHbar, address to, uint256 deadline)` → uint256 hbarOut | payable | `0x8a038a54` |
| `FEE_OVERHEAD_GAS()` → uint256 | view | `0x956ecbf0` |
| `SCALE()` → uint256 | view | `0xeced5526` |
| `pai()` → address | view | `0xdd432107` |
| `phiFee(uint256 gasUsed, uint256 gasPrice)` → uint256 | pure | `0x0dd4f203` |
| `router()` → address | view | `0xf887ea40` |
| `treasury()` → address | view | `0x61d027b3` |
| `usdc()` → address | view | `0x3e413bee` |
| `well()` → address | view | `0xc0878f0c` |
| `whbar()` → address | view | `0xa74d5086` |

**Events:** `Bought(address from, address to, uint256 hbarIn, uint256 usdcMid, uint256 paiOut)` · `PhiFee(address payer, uint256 gasFee, uint256 fee)` · `Sold(address from, address to, uint256 paiIn, uint256 usdcMid, uint256 hbarOut)`

**Errors:** `AssociationFailed(address token, uint256 responseCode)` · `CoinNotSent(address to, uint256 amount)` · `TokenCallFailed(address token)`
