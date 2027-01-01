# `governed.sol`: the owner's powers and the guardian's brake

Base of every contract with settings that matter: PAI, the Drawbridge, PAIVerifier, PriceIndex. It extends [`Owned`](owned.md).

## Two roles

| | Owner | Guardian |
|---|---|---|
| Propose something new or looser | yes, while it holds that power; it waits the public delay | no |
| Brake: pause, freeze, lower, cancel | yes | yes |
| End a pause early | only while there is no guardian | yes |
| End every owner power | `renounce`, `renounceOwnership` | `lockdown` |
| Mint, move or freeze anyone's PAI | no | no |

**Powers are bits.** The inheriting contract numbers what its owner may do (`POWER_…`) and lists them all in `_allPowers()`. `renounced` collects the bits given up.
Bits are only ever added, so renounced is renounced: for this owner and for every later one. A proposal made before a power was given up cannot be applied afterwards, because every
`apply…` function asks for the power again.

**Braking is not a power** and cannot be given up. It only takes away; it can never create PAI.

## Functions in detail

- `renounce(powers)`: owner. Reverts `GOV/powers` on zero or on a bit that does not exist, so a typing error cannot pass for a promise kept.
- `renounceOwnership()`: owner. Gives up all powers, then the ownership. The guardian stays and can still brake.
- `setGuardian(g)`: owner, while it holds `POWER_GUARDIAN`. With no guardian the first is named at once. Later ones wait `_delay()` in `nextGuardian` / `nextGuardianAt`.
  Naming the zero address proposes having none.
- `applyGuardian()`: anyone, after the delay.
- `lockdown()`: guardian. Sets `renounced` to every power.
- `_pauseEnd(current, seconds)`: when a pause ends. Zero, or more than `MAX_PAUSE` (7 days), reverts. A pause never shortens one that already runs.

## Trust

The owner is trusted as the owner: its key is kept apart, and what it proposes is public for the delay. What the owner and the guardian can do is written above; nobody else can do any of it.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `guardian()` → address | view | `0x452a9320` |
| `nextGuardian()` → address | view | `0x4818e84d` |
| `nextGuardianAt()` → uint64 | view | `0xbd67c9f7` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `renounced()` → uint256 | view | `0xd232c220` |

**Events:** `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `Lockdown(address guardian)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PowersRenounced(uint256 powers, uint256 renounced)`

**Errors:** `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)`
