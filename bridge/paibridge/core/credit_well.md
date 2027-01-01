# `credit_well.sol`: the peg

One USDC in, one PAI out; one PAI in, one USDC out. No owner, fee, pause, limit setting or upgrade: the rate is the code.

    USDC in every well × 10¹²  ≥  PAI on every chain + PAI in flight

## `deposit(usdcIn, to)`

1. Refuses zero, a zero recipient, and a chain without a well (`WELL/none-here`).
2. Notes its USDC balance, pulls `usdcIn` from the caller, and requires that **exactly** that much arrived (`WELL/fee-on-transfer`). The amount minted is what was counted, never what was claimed.
3. Mints `usdcIn × 10¹²` PAI to `to`. PAI's own [ledger](base/span_ledger.md) may refuse: 1,000 PAI a day at launch.

A nested deposit from a token hook would make the outer balance check fail. USDC has no hook.

## `redeem(paiIn, to)`

1. Refuses zero, a zero recipient, and anything that is not a whole multiple of 10¹² (the smallest USDC unit).
2. Burns the caller's PAI. No approval is needed, since the well names only its own caller.
3. Pays the USDC. If USDC refuses (a blocked address), everything reverts and the PAI is not burned.

Redeeming has no limit and cannot be paused. Its only bound is the USDC in **this** well: PAI that came over the bridge has its USDC in the other chain's well and may have to cross back first.

## Approvals

The well spends only its caller's approval. The page asks for the exact amount, so nothing stays open.

## Outside our control

Circle can freeze an address, including a well. USDC sent here by mistake, without `deposit`, stays as extra backing; nobody can take it out.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `deposit(uint256 usdcIn, address to)` → uint256 paiOut | changes | `0x6e553f65` |
| `redeem(uint256 paiIn, address to)` → uint256 usdcOut | changes | `0x7bde82f2` |
| `SCALE()` → uint256 | view | `0xeced5526` |
| `pai()` → address | view | `0xdd432107` |
| `usdc()` → address | view | `0x3e413bee` |

**Events:** `Deposited(address from, address to, uint256 usdcIn, uint256 paiOut)` · `Redeemed(address from, address to, uint256 paiIn, uint256 usdcOut)`

**Errors:** `TokenCallFailed(address token)`
