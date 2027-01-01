# `verifier.sol`: did it really happen?

PAIVerifier answers one question for any contract on its chain: did PAI's own watchers see this? It knows no bridge, holds no coin and mints nothing. [`Nuntius`](../spans/evm-house/nuntius.md) asks it before every
delivery.

## Benches

Two groups of watchers, seated together. Each has a quorum of **more than half**, so two halves of one bench can never sign two different things. No key may sit on both. The launch has three watchers on each bench, two of
which must sign. The benches run on different machines: one broken machine can forge nothing.

## What is signed

    digest  =  keccak256(abi.encode("PAI Verifier v1", chain id, this contract, asker, statement))

wrapped as an Ethereum signed message. Every field has a fixed width, so no two statements share a digest. A signature is therefore worth nothing on another chain, for another verifier, or for another asker.

`verify(statement, first, second)` returns or reverts:

1. `Halt`: halted now.
2. `NoBenches`: never seated.
3. For each bench: at least a quorum of signatures (`TooFewSignatures`); each exactly 65 bytes, in the lower half of the curve, and recovering to an address (`BadSignature`); each signer on that bench and **strictly ascending**
   (`NotOnBench`), so nobody counts twice.

It keeps no record. **The asker must make sure a statement counts once.** Nuntius does so by the message's header.

## Changing the benches

- `proposeBenches`: owner, while it holds `POWER_BENCHES`. If nobody sits yet, they sit at once; that is the launch. Later proposals wait `DELAY`.
- **One proposal waits at a time.** `pendingBenches` is its hash and a new proposal replaces it. Before the audit of 2026-12-28 every proposal ever made stayed open, and since anyone may call `seatBenches`, a
  stranger could have seated a forgotten one years later.
- `seatBenches`: anyone, after the delay, with the same lists. The old benches lose their seats in the same call.
- `cancelBenches`: owner or guardian.

`_checkBench` refuses an empty bench, a quorum of zero, of half or less, or above the number of watchers, and more than 15 watchers. `_fill` refuses the zero address and anyone named twice or on both benches.
A quorum that is silently zero cost Nomad and Ronin their bridges; here it cannot be written.

## Halting

`halt(seconds)`: owner or guardian for up to 7 days; any single watcher for up to one day, once a week. Nothing is delivered and nothing is lost, because signatures stay valid. `unhalt` is the guardian's.

## What it rests on

Whoever holds a quorum of **both** benches can vouch for something that never happened. What that brings is bounded by the asker: the lane's net cap and limits. What the watchers check before signing is in `ops/house.mjs`:
the right contract, a successful transaction, every one of their nodes in agreement, the depth, and on Base the chain's own `safe` mark.

Tests: `test/Verifier.t.sol`; `test/Pound.t.sol` plays random proposals, halts, signers and lies against a model.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `cancelBenches(bytes32 id)` | changes | `0x111b6d06` |
| `halt(uint64 seconds_)` | changes | `0x1b0aa93b` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `proposeBenches(address[] a, uint256 qa, address[] b, uint256 qb)` | changes | `0x1f17dbd5` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `seatBenches(address[] a, uint256 qa, address[] b, uint256 qb)` | changes | `0x2fe18fe1` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `unhalt()` | changes | `0xcb3e64fd` |
| `DELAY()` → uint64 | view | `0x69b41170` |
| `MAX_BENCH()` → uint256 | view | `0xce665fe9` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `POWER_BENCHES()` → uint256 | view | `0x81d48262` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `benchAt(uint8 bench)` → address[] watchers, uint256 quorum | view | `0x79ad301c` |
| `benchOf(address)` → uint8 | view | `0x39b505a9` |
| `benchesReadyAt(bytes32 id)` → uint64 | view | `0xaf8c43b6` |
| `digest(address asker, bytes32 statement)` → bytes32 | view | `0xc1daa9f0` |
| `guardian()` → address | view | `0x452a9320` |
| `haltedUntil()` → uint64 | view | `0x5c89dc29` |
| `lastHalt(address)` → uint64 | view | `0xe9fb2576` |
| `nextGuardian()` → address | view | `0x4818e84d` |
| `nextGuardianAt()` → uint64 | view | `0xbd67c9f7` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pendingBenches()` → bytes32 | view | `0x8a86e372` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `renounced()` → uint256 | view | `0xd232c220` |
| `seated()` → bool | view | `0x57f26561` |
| `verify(bytes32 statement, bytes[] first, bytes[] second)` | view | `0xe5aef5b5` |

**Events:** `BenchesCancelled(bytes32 id)` · `BenchesProposed(bytes32 id, address[] first, uint256 firstQuorum, address[] second, uint256 secondQuorum, uint64 readyAt)` · `BenchesSeated(address[] first, uint256 firstQuorum, address[] second, uint256 secondQuorum)` · `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `Halted(address by, uint64 until)` · `Lockdown(address guardian)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PowersRenounced(uint256 powers, uint256 renounced)`

**Errors:** `BadBench()` · `BadSignature()` · `Halt(uint64 until)` · `NoBenches()` · `NotOnBench(address signer, uint8 bench)` · `NotReady()` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)` · `TooFewSignatures(uint8 bench, uint256 got, uint256 need)`
