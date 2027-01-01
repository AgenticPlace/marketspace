# `token.sol`: a plain ERC-20

Balances, allowances, `transfer`, `transferFrom`, `approve`, and internal `_mint` and `_burn`. Nothing else, on purpose:

- **No `permit()`.** Only a transaction from the holder approves. There is no signature that could be phished, replayed or kept.
- **No hooks, no `approveAndCall`, no outgoing call of any kind.** The Sandbox lost its bridge in August 2026 through a token that would call any address.
- **No fee, blocklist or pause.** What is sent arrives.

`totalSupply` is always the sum of all balances. That is why three additions and one subtraction are unchecked: a balance can never exceed a supply that was itself checked. Spending more than a balance or an
allowance underflows and reverts. An allowance of the largest `uint256` is never reduced.

Tokens sent to the token's own address, or to any contract that cannot send them on, stay there.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `approve(address spender, uint256 amount)` → bool | changes | `0x095ea7b3` |
| `transfer(address to, uint256 amount)` → bool | changes | `0xa9059cbb` |
| `transferFrom(address from, address to, uint256 amount)` → bool | changes | `0x23b872dd` |
| `allowance(address, address)` → uint256 | view | `0xdd62ed3e` |
| `balanceOf(address)` → uint256 | view | `0x70a08231` |
| `decimals()` → uint8 | view | `0x313ce567` |
| `name()` → string | view | `0x06fdde03` |
| `symbol()` → string | view | `0x95d89b41` |
| `totalSupply()` → uint256 | view | `0x18160ddd` |

**Events:** `Approval(address owner, address spender, uint256 amount)` · `Transfer(address from, address to, uint256 amount)`
