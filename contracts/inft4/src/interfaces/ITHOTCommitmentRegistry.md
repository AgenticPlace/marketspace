# `ITHOTCommitmentRegistry.sol` — the cryptographic substrate the iNFT consults

```solidity
function isRegistered(bytes32 root)  external view returns (bool);
function isRevoked(bytes32 root)     external view returns (bool);
function ternaryHeadOf(bytes32 root) external view returns (bytes32);
function getPrefix(bytes32 parentRoot, uint16 prefixDim)
    external view returns (bytes32 prefixRoot, bool exists);
```

Vendored verbatim from mindX `daio/contracts/THOT/interfaces/ITHOTCommitmentRegistry.sol`. The
concrete implementation is `THOT/commitment/THOTCommitmentRegistry.sol`.

## Two registries, one name — do not confuse them

| | tracks | question it answers |
|---|---|---|
| `ITHOTRegistry` | model name, parameter count, ratings, deployment count | *discovery* — what is this model, and is it any good? |
| **`ITHOTCommitmentRegistry`** | canonical Merkle roots, ternary heads, prefix bindings, revocations | *cryptographic substrate* — was this root canonically issued, and is it still valid? |

They coexist and are queried for different purposes. This suite uses the commitment registry only.

## Where `iNFT_7857` consults it

Two places, and both are refusals rather than confirmations:

- **`attachThotRoot(tokenId, thotRoot)`** — refuses a root that is not registered
  (`ThotRootNotRegistered`) or has been revoked (`ThotRootRevoked`). One-shot per token: once
  attached, a token's root can never be swapped for a different one.
- **`transferWithSealedKey`** — re-checks revocation at transfer time. If a root was censura-revoked
  after the mint, the sealed key does not move. Revocation that only applied at attach time would be
  revocation in name only.

## `root` means a Merkle root, and that is load-bearing

`issueTHOT4096` documents its `root` as *"Merkle root computed off-chain from 64 leaves"*. Passing a
flat digest into that slot would **verify** and would **mean something other than what the contract
says it means** — the worst kind of wrong, because nothing fails.

Anything committing a bundle to this registry should therefore build a real 64-leaf tree: leaves are
the per-facet digests in registry order, padded to 64 with a documented constant (not a repeat of the
last leaf, which invites second-preimage confusion), with the persona leaf as `ternaryHead` at index
0. That construction is specified in `sagi/engine/THOT_MANIFEST.md`.

## The honest status of this dependency

**No `THOTCommitmentRegistry` is deployed on any public chain at the time of writing.**

The consequence is concrete rather than theoretical: on a chain without it, `attachThotRoot` cannot
be called at all, so genesis lineage attachment is unavailable and a bundle's on-chain binding stops
at the token's `contentRoot`. `DeployINFT4.s.sol` therefore treats `COMMITMENT_REGISTRY` as optional
and simply does not wire one when the address is unset — rather than pointing the iNFT at a
plausible-looking address and letting every later `attachThotRoot` revert for reasons nobody
diagnoses.

Deciding experiment, for whoever closes this: deploy `THOTCommitmentRegistry` (it needs
`BANKON_GATE`, `THOT_ADMIN_MULTISIG` and the iNFT address), then re-run the attach path against a
root that has actually been issued.
