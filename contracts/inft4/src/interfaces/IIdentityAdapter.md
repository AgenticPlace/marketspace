# `IIdentityAdapter.sol` — optional BANKON identity, attached at mint

An agent can exist without a name. This interface is how one **gets** a name — a BANKON subname, a
vanity registration, or a token-bound account — without the minting path needing to know which.

```solidity
function attach(uint256 tokenId, address agentOwner, bytes calldata data)
    external payable returns (bytes32 idRef);
function quote(uint256 count) external view returns (uint256 totalWei);
function adapterKind() external view returns (string memory);
```

## Optional by construction, not by convention

`adapter == address(0)` means no identity: no special path, no flag to forget, no cost. That is the
difference between an optional feature and one that is merely defaulted off — a caller cannot
accidentally get an identity, and cannot accidentally be charged for one.

## Why an adapter at all

It is what keeps the three layers separable:

- **mindX** builds and mints, and charges nothing.
- **BANKON** serves the identity — and the bankon.eth fee rides *here*, on this call.
- **AgenticPlace** is the bazaar, and its cut rides there.

A mint that hard-codes a registrar cannot be run by anyone who does not want that registrar. A fee
charged in two layers is a defect.

## The three intended implementations, and what each costs the caller

| adapter | backing call | the catch |
|---|---|---|
| `BankonSubnameAdapter` | `BankonSubnameRegistrar.registerAgentSubname(agent, expiry, meta)` | **free** and role-gated; labels by the agent's 40-char hex address, which always clears the 7-character floor. The natural bulk path. |
| `BankonVanityAdapter` | `BankonAgentRegistrar.registerAgent(agentId, wallet, personaUrl, …)` | a chosen name, but that registrar is **owner-only** and mints **soulbound** — the adapter must be pre-authorised, and the name cannot be resold with the agent. A caller expecting a transferable identity will be wrong. |
| `BankonTbaAdapter` | `BankonInftAdapter` → ERC-6551 registry `0x000000006551c194…5758` | the agent gets a wallet that moves with the token. That is the feature and the hazard: transferring the agent transfers whatever the account holds. |

## Contract requirements

**`quote(count)` must be callable before any state changes.** An agency is priced in full — mint
cost, bankon.eth fee, identity — before a participant signs anything. An adapter that cannot quote
itself cannot be included in a bulk price, which in practice means it cannot be used.

**`attach` must tolerate being called in a loop** and should not assume it is the only writer.
`Agency.createAgency` calls it once per agent.

**Failure must not be fatal.** `Agency` wraps `attach` in `try/catch` and records `bytes32(0)` when
it reverts: a registrar outage must not destroy an otherwise good agency. The `AgentAttached` event
fires either way with the real `idRef` or with zero, so the outcome is on chain rather than inferred
from silence.

Precedent for exactly this posture already exists in the tree: `BankonSubnameRegistrar` carries
`erc8004BundleEnabled` and writes its registry metadata best-effort, so a metadata failure never
reverts the mint.

## What `idRef` is

Opaque, and deliberately so — an ENS node, an `agentId` hash, or a token-bound account address,
depending on the adapter. The mint path records it and never parses it. `bytes32(0)` means *no
identity was attached*, which is a legal outcome, not an error.
