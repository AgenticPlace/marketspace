# `swap_pai.sol`: PAI to and from another coin

**Not part of the launch.** A helper beside the CreditWell; it has no right to mint and the bridge does not know it.

| Call | Path |
|---|---|
| `redeemAs` | PAI → `CreditWell.redeem` 1:1 → USDC → Uniswap v3 → the coin asked for, optionally unwrapped to the chain's coin |
| `payWith` | a coin → Uniswap v3 → USDC → `CreditWell.deposit` 1:1 → PAI |

## What protects the caller

- **The least they accept.** `minOut` or `minPai` is passed to the router and checked again on what came back. There is no oracle: the pool sets the price and the caller sets the floor. A floor of zero invites sandwiching.
- **A deadline**, checked here because SwapRouter02 takes none.
- **Nothing left behind.** Approvals are for the exact amount, and the call reverts if the router did not spend all of it (`SWAP/unspent`).
- **A reentrancy lock** around both calls. A path may lead through hostile tokens; they can fail the call, not enter it again.
- Only the caller's own approval is spent, and only what actually arrived.
- `receive()` takes coin from WETH alone.

## The phi fee

Charged on the gas the call used plus `FEE_OVERHEAD_GAS`, by the rule in [`phi.sol`](base/phi.md), and sent to the Treasury. `phiFee(gasUsed, gasPrice)` quotes it. The caller sends a budget; the rest returns in the same
transaction. If the caller is a contract that refuses coin, send the exact fee or the call reverts.

## Path format

Uniswap v3: token (20 bytes), then one or more of fee (3 bytes) and token (20 bytes). `redeemAs` must start with USDC and `payWith` must end with it; neither may name PAI or USDC at the other end.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `payWith(bytes path, uint256 amountIn, uint256 minPai, address to, bool withEth, uint256 deadline)` → uint256 paiOut | payable | `0xb77820d9` |
| `redeemAs(uint256 paiIn, bytes path, uint256 minOut, address to, bool asEth, uint256 deadline)` → uint256 amountOut | payable | `0x82c52ea7` |
| `FEE_OVERHEAD_GAS()` → uint256 | view | `0x956ecbf0` |
| `PHI_WAD()` → uint256 | view | `0x3acccfa0` |
| `SCALE()` → uint256 | view | `0xeced5526` |
| `pai()` → address | view | `0xdd432107` |
| `phiFee(uint256 gasUsed, uint256 gasPrice)` → uint256 | pure | `0x0dd4f203` |
| `router()` → address | view | `0xf887ea40` |
| `treasury()` → address | view | `0x61d027b3` |
| `usdc()` → address | view | `0x3e413bee` |
| `well()` → address | view | `0xc0878f0c` |
| `weth()` → address | view | `0x3fc8cef3` |
| `receive()` | payable | |

**Events:** `PaidWith(address from, address to, address tokenIn, uint256 amountIn, uint256 usdcMid, uint256 paiOut)` · `PhiFee(address payer, uint256 gasFee, uint256 fee)` · `RedeemedAs(address from, address to, address tokenOut, uint256 paiIn, uint256 usdcMid, uint256 amountOut)`

**Errors:** `CoinNotSent(address to, uint256 amount)` · `TokenCallFailed(address token)`
