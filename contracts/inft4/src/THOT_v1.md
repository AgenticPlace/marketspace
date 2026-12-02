# `THOT_v1.sol` — the memory-anchoring primitive

THOT anchors **one reasoning step** on chain. Each commit is an ERC-721 token carrying three
orthogonal hashes plus a pointer to its parent, so a sequence of commits forms an episodic-memory
DAG that anyone can walk without holding the memories themselves.

Ported unchanged from mindX `daio/contracts/THOT/v1/THOT.sol`. The legacy
`THOT/core/THOT.sol` is prior art (Apr 2026) and is not this contract.

## What a commit records

```solidity
struct Memory {
    bytes32 rootHash;        // 0G Storage merkle root of the encrypted blob
    bytes32 chatID;          // 0G Compute TEE attestation (ZG-Res-Key)
    address provider;        // the provider that served the inference
    bytes32 parentRootHash;  // 0 for a root memory; else the parent's rootHash
    uint40  timestamp;
    address pillar;          // who anchored it
    address author;          // the logical agent it was anchored for
}
```

The three hashes are orthogonal on purpose: `rootHash` says *what was remembered*, `chatID` says
*that an attested machine produced it*, and `parentRootHash` says *what it followed*. A system that
collapses them into one digest can no longer answer any of the three questions separately.

## The surface

```solidity
bytes32 public constant PILLAR_ROLE = keccak256("PILLAR_ROLE");

function commit(address author, bytes32 rootHash, bytes32 chatID,
                address provider, bytes32 parentRootHash)
    external onlyRole(PILLAR_ROLE) returns (uint256 tokenId);

mapping(uint256 => Memory) public memories;
mapping(bytes32 => uint256) public rootIndex;      // rootHash → canonical tokenId
function tokenOfRoot(bytes32 rootHash) external view returns (uint256);
```

**Idempotent by construction.** `tokenId = uint256(keccak256(author, rootHash, chatID))`, and a
repeat commit of the same triple returns the existing id without minting again. A reasoning loop that
retries — because a transaction was dropped, or a step replayed — does not litter the chain with
duplicates.

**Parents must exist.** A non-zero `parentRootHash` that no commit has ever used reverts
`UnknownParent`. Lineage is not enforced to be same-author: pillars may build on each other's
memories, which is what makes the DAG a shared substrate rather than N private chains.

**Agnostic.** Any framework becomes a pillar by being granted `PILLAR_ROLE` and calling `commit`.
mindX wires its BDI / RAGE / Mastermind loops; nothing in the contract knows or cares.

## Scaling, in both directions

- **Horizontally:** any number of pillars commit concurrently — each `(author, rootHash, chatID)`
  triple is independent, so there is no shared counter to contend on.
- **Vertically:** parent-DAG depth is unbounded; commits compose into arbitrarily deep episodic
  chains.

## THOT and the iNFT are two different bindings

Do not confuse them, because they answer different questions and live in different contracts:

| | what it binds | where |
|---|---|---|
| **THOT_v1** | one reasoning *step*, as it happens | this contract |
| **`iNFT_7857.attachThotRoot`** | a *bundle* commitment to an agent token | the iNFT, via `ITHOTCommitmentRegistry` |

`attachThotRoot` is one-shot per token and requires a **deployed** `THOTCommitmentRegistry` in which
the root has already been issued and not revoked. That registry is a separate contract and is
deployed nowhere at the time of writing — so on any chain without it, genesis attachment is not
available and the honest thing is to say so rather than attach nothing and call it done. See
`interfaces/ITHOTCommitmentRegistry.md`.

## Roles at deployment

The constructor grants `DEFAULT_ADMIN_ROLE` to `admin`. `PILLAR_ROLE` is granted separately, per
pillar. `DeployINFT4.s.sol` hands both to the OVERLORD at stage 6 and proves at stage 7 that the
deployer kept neither.
