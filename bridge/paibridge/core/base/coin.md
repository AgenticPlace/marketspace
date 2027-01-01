# `coin.sol`: moving coin and tokens

Every payment in the bridge goes through this library, so there is one place where "did it work?" is decided.

## How it decides

| Call | Succeeds only if |
|---|---|
| `send(to, amount)` | the call with value did not revert. No data is sent and all remaining gas is forwarded, because the Troll and the Treasury count what they receive in storage |
| `transfer`, `transferFrom`, `approve` | the call did not revert, **and** it answered either nothing (as USDT does) while the address has code, or exactly 32 bytes that say true |

Anything else reverts with `CoinNotSent` or `TokenCallFailed`. A token that answers `false`, an answer of another length, and an address with no code are all failures.
The last one is the Qubit bridge's fault of January 2022: a transfer on an empty address "succeeded" and the bridge credited it.

## What the caller must do itself

- Count what arrived. A token that takes a fee returns true and delivers less. `CreditWell.deposit` compares balances for that reason.
- Finish its own bookkeeping before `send`, since the receiver gets enough gas to call back.

`IERC20` lists only the five calls the bridge makes. It is an interface, not a claim that a token does more.

## Interface, as compiled

**Errors:** `CoinNotSent(address to, uint256 amount)` · `TokenCallFailed(address token)`
