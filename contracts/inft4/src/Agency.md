# `Agency.sol` — bulk agent creation, as a service

Source: [`Agency.sol`](Agency.sol).

One parent token that **owns** N agent tokens. A participant creates a whole agency in a single
transaction: the agents are minted on `iNFT_7857`, optionally given BANKON identities, and the
parent is handed to the participant. Selling the parent sells the agency, because the parent is what
holds the children.

## The layer boundary, enforced by where the money moves

| layer | responsibility | fee |
|---|---|---|
| **mindX** (this contract) | BUILDS and MINTS | **charges nothing for itself** |
| **BANKON** | the IDENTITY — subname, vault, TBA | the bankon.eth φ/10 fee, here and nowhere else |
| **AgenticPlace** | the BAZAAR — listing, resale | the platform cut, not this contract |

A fee charged in two layers is a defect. This contract takes exactly one fee and forwards **100% of
it** to `feeRecipient`; it keeps no cut. The test suite asserts both halves of that — the recipient's
balance rises by the full quote, and the contract's own balance is zero afterwards.

## Quote before you sign

```solidity
function quote(uint256 seats, address identityAdapter)
    external view
    returns (uint256 creationFee, uint256 seatFees, uint256 identityCost, uint256 total);
```

A participant-as-a-service that cannot be priced in advance is not a service. `quote` is a `view`,
callable before any state changes, and `total` is the sum of its own parts with nothing hidden.
`identityCost` is the adapter's own quote and is zero when no adapter is used.

**The fee is an addend, not a multiplier**, and it is charged on the *reference gas of the work* at
the transaction's own gas price — so it tracks what the chain actually charges rather than a figure
fixed in advance:

```
creationFee = Fee.goldenFee(CREATION_GAS_UNITS × tx.gasprice)
seatFees    = Fee.agencyFeePerSeatSum(SEAT_GAS_UNITS × tx.gasprice, seats)
```

Both constants are **measured, not guessed**, from real `createAgency` transactions on anvil
(2026-11-03). Agencies of 1, 2, 10 and 50 seats separate the cost per seat from the fixed cost. Re-measure
on the target chain before any mainnet run, because a stale constant misprices every agency on the chain.

| | measured gas | constant |
|---|---:|---:|
| Creating the agency | 222,412 | `CREATION_GAS_UNITS = 222_400` |
| Open seat, 48-char `storageURI`, no `tokenURI` | 308,276 | `SEAT_GAS_UNITS = 310_000` |
| Open seat, two 48-char URIs | 377,457 | |
| Open seat, 79- and 94-char URIs | 423,047 | |
| Sealed seat | about 4,000 less than open | |
| Enforced-royalty seat | about 70,700 more than open | |
| Creating with `createAgencyWithRoyalty` | 243,870 | |

**The quote is a deliberate floor.** Every 32 bytes of URI costs another storage slot, and one constant can't
follow that, so `310_000` matches a seat with the shortest realistic URIs. Longer URIs and enforced royalties
cost more gas than the fee prices, which errs in the participant's favour. It never affects the gas they pay.

**Which rounding, and why it matters.** `agencyFeePerSeatSum` is chosen over `agencyFee`
deliberately. They differ by up to `seats − 1` wei, and the batch form is always the larger, so the
per-seat sum is the one a participant can verify for themselves — it charges exactly what the same
agents would have cost minted one at a time. Four wei is not the point; checkability is.

## Creating an agency

```solidity
struct AgentSpec { bytes32 contentRoot; string storageURI; bytes32 metadataRoot;
                   uint256 dimensions; uint8 parallelUnits; string tokenURI;
                   bool sealed_; bytes32 sealedKeyHash; bytes identityData; }

struct AgencyParams { address owner; address identity; address royaltyPolicy; string label; }

function createAgency(AgencyParams calldata p, AgentSpec[] calldata agents)
    external payable returns (uint256 agencyId, uint256[] memory tokenIds);
```

Sealed and open agents can be mixed in one agency, and the contract refuses the two ways a spec can
lie about itself:

- `sealed_ == true` with a **zero** `sealedKeyHash` → `SealedKeyMismatch` — a sealed agent must name
  a real key, and this contract will not manufacture one.
- `sealed_ == false` with a **non-zero** `sealedKeyHash` → `SealedKeyMismatch` — an open agent
  asserts no key, so it must not smuggle one in.

Overpayment is **refunded**, not kept: the fee is a stated amount, not whatever the caller happened
to send.

## Identity is optional, and never fatal

`p.identity == address(0)` means no BANKON identity — legal, free, and requiring no special path.
When an adapter *is* supplied it is called per agent through `IIdentityAdapter`, and the call is
wrapped in `try/catch` on purpose: a registrar outage must not destroy an otherwise good agency. The
resulting `idRef` — or `bytes32(0)` when attachment failed — is emitted either way, so the outcome is
on chain rather than inferred. See `interfaces/IIdentityAdapter.md`.

## Royalties are routed, never computed

```solidity
function royaltyFor(uint256 agencyId, uint256 agentTokenId, uint256 salePrice)
    external view returns (address creator, uint256 creatorAmount,
                           address platform, uint256 platformAmount);
```

Delegated to `IRoyaltyPolicy`. Creator royalty and platform cut are policy, and policy belongs to
whoever runs the bazaar — this contract only routes the question. With no policy set, it returns
zeros rather than inventing a number.

## Hard-enforced royalty, per agent (v4.2)

```solidity
function createAgencyWithRoyalty(AgencyParams calldata p, AgentSpec[] calldata agents,
                                 iNFT_7857.RoyaltyTerms[] calldata royalties) external payable
```

`royalties` lines up with `agents`, and a zero receiver leaves that agent without one, so one agency can hold
both. `createAgency` is unchanged. The royalty adds nothing to this contract's fee, and none of it passes
through here.

- **Delivery is free.** `releaseAgent` moves an enforced agent to the agency's owner once, without payment, and
  it locks there. Every move after that pays.
- **The parent cannot be sold while it holds enforced agents** (`AgencyHoldsRoyaltyAgents`), because selling it
  would change who controls them with no royalty paid. `royaltyAgentsHeld(agencyId)` counts them. Release them
  first; the new owner of an agent can then sell it, paying each time.
- **Sealed enforced agents are refused** (`SealedRoyaltyNotDeliverable`). This contract never performs a
  sealed-key handoff, so they could never be released and the parent could never be sold. Mint them with
  `iNFT_7857.mintAgentWithRoyalty` instead.
- **`royaltyFor` still reports the agency's policy**, not these terms. For an enforced agent, read
  `iNFT_7857.royaltyDue`.

## Bounds and exits

- `MAX_AGENCY_SIZE = 50` — an unbounded loop is a gas trap, not a feature. `quote()` prices any N
  below it before a participant commits.
- `releaseAgent(agencyId, agentTokenId)` — only the agency's current owner, and in practice only
  **open** agents can actually leave: a sealed agent's transfer still requires the sealed-key handoff
  on the iNFT, which this contract deliberately does not perform on anyone's behalf.
- **A listed agency cannot be emptied (v4.3, audit A1).** `releaseAgent` reverts `ParentListed` while the parent
  carries a single-token approval: delist (clear the approval) before releasing. The released agent leaves
  `agentsOf` and `agencyOfAgent`, and `getAgency().owner` always reads the parent's current owner. `releaseAgent`
  is O(n) in the agency size (n ≤ 50) because of the removal.
- **`contentsHash(agencyId)`** commits to what the agency holds right now and changes with every release. A venue
  that lists by `setApprovalForAll` is not covered by the approval check, so it must assert `contentsHash` in the
  fill transaction; a buyer should insist on it.
- **`label` is at most `MAX_LABEL_LENGTH` = 64 bytes** (`LabelTooLong`, v4.3, audit B4/B5): it was the only
  uncapped string and the fee does not price bytes. Two 2,048-byte URIs still cost several times the gas of a thin
  seat for the same fee (audit B4/C22, beside B-4).
- `pause()` / `unpause()` under `AGENCY_ADMIN_ROLE`.

## Function reference — the admin setters

| function | who may call | effect |
|---|---|---|
| `setFeeRecipient(newRecipient)` | `AGENCY_ADMIN_ROLE` | where 100 % of the bankon.eth fee goes; zero address refused |
| `setDefaultRoyaltyPolicy(policy)` | `AGENCY_ADMIN_ROLE` | the royalty policy recorded for agencies created later that name none. With no policy, `royaltyFor` answers zero for every party. The iNFT's own ERC-2981 `royaltyInfo` is separate and unaffected |
| `pause()` / `unpause()` | `AGENCY_ADMIN_ROLE` | halts and resumes `createAgency` |

`AgentSpec.soulbound` (v4.1) makes an agent bound on delivery. The Agency holds the token and `MINTER_ROLE`,
so the bond engages at `releaseAgent`, and the agent locks to the participant there. One agency can hold
both kinds.

## What the deployer must not forget

The Agency needs `MINTER_ROLE` on the iNFT, and that grant must happen **while the deployer still
holds admin** — after the OVERLORD handoff renounces it, nobody but the OVERLORD can grant it, and
an Agency that cannot mint cannot do the one thing it exists for. `DeployINFT4.s.sol` does this at
stage 5 and re-asserts after stage 7 that the Agency's minting right survived the handoff.

## The rest of the functions

| Call | Who | What |
|---|---|---|
| `raiseLaunchCaps` | `AGENCY_ADMIN_ROLE` | raises the number of agencies a day and agents in each. Neither can go down, and agents never pass `MAX_AGENCY_SIZE` |
| `agenciesPerDay`, `seatCap`, `agenciesOnDay` | anyone, free | the two caps, and how many were made on a UTC day |
| `agencyCount`, `inft`, `defaultRoyaltyPolicy`, `paused`, `GAS_PRICE_FLOOR` | anyone, free | reads |
| `onERC721Received` | the iNFT | lets the Agency hold the agents it mints |

The usual ERC-721 calls: `ownerOf`, `balanceOf`, `approve`, `getApproved`, `setApprovalForAll`, `isApprovedForAll`, `transferFrom`, `safeTransferFrom`, `name`, `symbol`, `tokenURI`, `supportsInterface`.

`grantRole`, `revokeRole` (the admin), `renounceRole` (anyone, for their own), `hasRole`, `getRoleAdmin`, `DEFAULT_ADMIN_ROLE`: OpenZeppelin's roles.
