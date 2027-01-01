# `limits.sol`: an amount per time window

Used for what a span may add (PAI) and for what a lane may carry out and in (Drawbridge).

## The arithmetic

`used` falls in a straight line to zero over one `window`:

    used now  =  used  −  limit × (now − at) / window        never below zero
    room      =  limit − used now                            never below zero

So at most `limit` can pass at once, and **at most twice `limit` in any one window**: a full use, then a day's refill used as it comes. "100 PAI a day" means at most 200 in the
worst 24 hours. The division rounds the refill down, by less than one unit of 10⁻¹⁸ PAI per call; that never favours the caller.

| Function | What |
|---|---|
| `decayed` | `used` now. A window of zero means it was never set up; nothing decays |
| `room` | what may pass now |
| `take` | counts an amount if it fits and says so. If not, it changes nothing |
| `give` | takes an amount back off: PAI that was destroyed again, or a crossing that was refunded |
| `set` | brings `used` up to date at the old rate first, then writes the new limit, so changing a limit never forgives what was just used |

A limit of zero lets nothing pass. That is also what an unset limit is: nothing is open by default (ChainSwap, July 2021, gave unknown addresses a default quota).

## Why `give` exists

Without it a stranger could deposit 1,000 USDC and redeem it in the same transaction, get everything back, and leave the day's limit used up for everyone.
`test/Outsider.t.sol` has that attack, and the same one over a lane.

## Interface, as compiled

Internal functions only: it is compiled into the contracts that use it.
