# `phi.sol`: the golden-ratio fee

`fee(gasFee)` is **not a share** of the gas fee. It is the digits of the golden ratio, 1.618033988749894848, placed one decimal position to the right of the gas fee's first digit:

| Gas fee | Fee |
|---|---|
| 0.002 | 0.0001618033988749… |
| 0.0013 | 0.0001618033988749… (same first position, same fee) |
| 0.01 | 0.0016180339887498… |

So the fee lies between 1.6% and 16.2% of the gas fee. It works in whatever unit the chain counts (wei, or Hedera's tinybar) and is cut at that unit. A gas fee of zero pays nothing.

`place` is the power of ten of the first digit, found by a loop of at most 77 steps. `PHI_WAD * place / 1e19` puts the digits there; from 10¹⁹ upward the division is done first, which
is exact for a power of ten and cannot overflow. Slither reports that as "divides before multiplying"; it is the definition.

Used by [`Troll`](../troll.md) (the Tfee) and [`swapPAI`](../swap_pai.md).

## Interface, as compiled

Internal functions only: it is compiled into the contracts that use it.
