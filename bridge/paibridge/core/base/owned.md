# `owned.sol`: one owner, in two steps

- `transferOwnership(next)` only offers. `pendingOwner` is who may accept; a new offer replaces the last, and offering the zero address withdraws it.
- `acceptOwnership()` must come from the offered address. So ownership cannot go to a mistyped address or to a contract that cannot act.
- `renounceOwnership()` sets the owner to zero, for good. An open offer is cleared at the same time, so nobody can accept afterwards.

The constructor refuses a zero owner. The names of events and errors are OpenZeppelin's, which wallets and explorers know; the code is written here so that `core/` imports nothing.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pendingOwner()` → address | view | `0xe30c3978` |

**Events:** `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)`

**Errors:** `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)`
