# iNFT4 — changelog

One row per behavioural change. A row here means a deployed ABI, a storage layout, or a security
invariant moved; anything smaller belongs in the diff.

## v4.5.0 — 2026-12-15 — THOT_v3 replaces THOT_v1; THlNK joins the run

On Base Sepolia (`testnet/base-sepolia.json`: 62 transactions, 43 checks). On no mainnet. Not audited. `iNFT_7857` and
`Agency` are not touched. The definition of THOT is kept in the AgenticPlace/THOT repository.

| Change | Where |
|---|---|
| **THOT_v3 takes THOT_v1's place**, label and address. New ABI. Anyone may anchor; a THOT moves only when its royalty is paid; `rootOf` lets an evolution cite a THOT (closes K-1) | `src/THOT_v3.sol` |
| **THlNK**: collects and links THOTs, and pays each author when it moves. Optional `THLNK_SALT`, only with the companions | `src/THlNK.sol` |
| **THOTSeal**: the encrypted field, sold with its key. Not in the mainnet run | `src/THOTSeal.sol` |
| **The platform's fee is the φ fee on the gas** of each paid move, on top of the price and priced at no less than the Agency's floor. It takes nothing from the price. The buyer names the price, and anything sent beyond price and fee comes back | `src/THOT_v3.sol`, `src/THlNK.sol` |

**Breaks:** anything that calls `commit` or reads a THOT_v1 record. Hedera testnet (296) keeps THOT_v1.

## v4.4.0 — 2026-12-09 — the capped launch: Agency launch values, the deferred minter, the companions and the THOT registry in the run

Prepared for the OVERLORD handoff (`deploy/OVERLORD_HANDOFF.md`, section 3). Not deployed. `iNFT_7857` and `THOT_v1`
are **not touched**: their bytes are the ones on Hedera testnet and the iNFT has 500 bytes of room. The two
"Unreleased" entries below (the companions) are part of this version.

| Change | Closes | Where |
|---|---|---|
| **Agency: launch values are constructor arguments.** `SEAT_GAS_UNITS` and `CREATION_GAS_UNITS` were constants measured on anvil; they are now immutables given per chain. New ABI: `constructor(address inft, address admin, address feeRecipient, Launch launch)` | B-4 | `src/Agency.sol` |
| **Agency: a gas-price floor.** `quote` prices the fee at `max(tx.gasprice, GAS_PRICE_FLOOR)`. At a gas price of nothing the fee is no longer nothing | N-6, B7 | `src/Agency.sol` |
| **Agency: launch caps.** `agenciesPerDay` (counted per UTC day) and `seatCap` (at most 50). `raiseLaunchCaps` lets the admin raise either, never lower: pausing is the brake. New errors `DailyCapReached`, `CapsOnlyRise`, `BadLaunch`; `AgencyTooLarge` now reports the cap | launch posture | `src/Agency.sol` |
| **Deploy: the Agency is placed unable to mint.** Off a local chain `DEFER_AGENCY_MINTER` defaults to 1: stage 5 no longer grants the Agency `MINTER_ROLE`. The canonical roots are minted first, then the admin grants it. No contract change | N-3, B6 | `script/DeployINFT4.s.sol` |
| **Deploy: the five launch values are required off a local chain.** A default taken from another chain would be permanent | B-4 | `script/DeployINFT4.s.sol` |
| **Deploy: the companions.** `EVOLUTION_SALT`, `DNFT_EVOLUTION_SALT`, `ATTRIBUTES_SALT` place `iNFTEvolution`, `dNFTEvolution` and `iNFTAttributes` through create3d and read back what each was told. All three or none, and only with the ERC-6551 pair | | `script/DeployINFT4.s.sol` |
| **Deploy: the THOT commitment registry.** `COMMITMENT_REGISTRY_SALT` places mindX's `THOTCommitmentRegistry` (unedited, moved from `test/vendor/` to `src/vendor/` so it is a deployable source), points the iNFT at it, and puts its admin and CENSURA roles in the same custody as the suite | B-2 | `script/DeployINFT4.s.sol`, `src/vendor/mindX/` |
| **Deploy: no two labels of a run may give one address** | | `script/DeployINFT4.s.sol` |
| Pragma of `Agency.sol` pinned to `0.8.24` | | |

New tests: `test/Agency_launch.t.sol`, `test/DeployCompanions.t.sol`, and the registry's own
`test/THOTCommitmentRegistry.t.sol` and `test/THOTLib.t.sol`. Counts are in `audit.json`.

**Breaks:** anything that constructs an `Agency` with three arguments. The testnet Agency on Hedera (296) is the
earlier build and stays as it is.

## Unreleased — 2026-12-06 — dNFTEvolution: an iNFT's evolution as a dynamic NFT (new contract, nothing else changes)

`src/dNFTEvolution.sol`: one token per iNFT, with the same token id, minted to the iNFT's own account and locked there
(ERC-5192). Its metadata is built on chain from `iNFTEvolution.current(tokenId)`, so it changes each time the agent
evolves; `refresh` emits the ERC-4906 update. It goes with the iNFT because the account does. Anyone may mint an iNFT's
token, once; nobody can change what it says except by evolving the agent. A holder-written storage address is
JSON-escaped (tested with an injection attempt). Ownerless and immutable; 3 tests against the real suite.

**On Hedera testnet since 2026-12-06** (deployed by agent-8004; receipt `hedera/deployments/296-attributes.json`):
`iNFTEvolution` `0xe740A0f4869032096d2A7F11a6F5C7495b74bA27`, `dNFTEvolution` `0xE261103BF53a5e7A8c35546D4Ae797a515ba93b9`,
`iNFTAttributes` `0xA8407fD779f9C288EE4c6c9A67ef936983Dd4585`. agent-8004's iNFT #1 evolved to version 1, holds its
evolution dNFT, and carries four attributes: `ens`, `evolution`, `context-v1` and `collection` (a contract its account
deployed and owns). The testnet THOT is v1, which has no `rootOf`: a THOT attribute there reads as (contract, id).
None of the three is audited.

## Unreleased — 2026-12-06 — iNFTAttributes: an attribute by name (new contract, nothing else changes)

`iNFT_7857` is not upgradeable, so it cannot gain stored fields. `src/iNFTAttributes.sol` is a separate, ownerless,
immutable registry that gives a name to anything an agent carries, so another contract can ask one question:
`has(tokenId, key)` or `get(tokenId, key)`.

- **Kinds.** `Value` (up to 1,024 bytes kept in the registry), `Thot` (a THOT token), `Token721` (a token of another
  ERC-721 contract, for example a dNFT), `Token1155`, `Owned` (a contract the iNFT's account owns, for example a dNFT
  collection the agent issues; it counts only while that contract's own `owner()` or default admin role says so) and
  `Version` (a version in `iNFTEvolution`, which names an evolutionary action; it reads as the version number and
  whether it is the latest).
- **The iNFT is never touched.** The registry only reads. Every read of another contract is a staticcall capped at
  100,000 gas that copies one word, so a hostile token or owned contract loses its own attribute and nothing else
  (tested). An attribute cannot name the iNFT contract, the iNFT's account or the registry as an owned contract.
- **A held attribute counts only while the iNFT's own account holds the token.** When the token leaves the account
  the attribute stops counting with no transaction; when the iNFT is sold, the account and its attributes go with it.
- **Who may set or clear:** the holder, an approved operator, or the iNFT's own account. Each attribute records who
  set it and when; `hasFromHolder` is true only for one set by the present holder or the account.
- **Limits:** key up to 64 bytes, 256 keys per token.
- **Suggested keys:** `ens` (Value: the agent's ENS name, which should carry the matching record back), `memory`
  (Thot), `reputation` and `licence` (tokens issued by others).
- It reads `iNFT_7857`, THOT and the ERC-6551 registry and changes none of them. 22 tests: 12 on stand-ins (`test/iNFTAttributes.t.sol`) and 10 against the real `iNFT_7857`,
  `THOT_v2`, `ERC6551Registry`, `iNFTAccount` and `iNFTEvolution` (`test/iNFTAttributes_suite.t.sol`), one of them a fuzz
  test that only the holder side can write. **On Hedera testnet only, and not in
  the audited set:** it is new code that no review has covered.

## Unreleased — 2026-12-01 — the φ fee follows the leading-digit rule (operator decision)

Every BANKON φ fee now uses the **leading-digit rule**: φ's digits start one decimal place after the FIRST
digit of the cost. `Fee.goldenFee(cost)` was `cost × φ/10`; it is now `place × φ/10`, where `place` is the
largest power of ten ≤ `cost` (new helper `Fee.leadingPlace`; zero cost → zero fee). Same leading place → same
fee; one place up → ten times. 0.0013 ether → fee 161803398874989 wei (total 0.001461803398874989); 0.0001 ether
→ 16180339887498. On an exact power of ten the old and new fee are identical to the wei; between powers of ten
the new fee is smaller. `src/` changed in the `Fee` library only (Agency's NatSpec reworded); **no selector, no
storage, no event changed**; create3d addresses do not depend on bytecode.

| path | change |
|---|---|
| `Fee.goldenFee`, `goldenTotal`, `goldenFeeWithRemainder` | the rule; remainder is now over `PHI_WAD × place` |
| `Fee.goldenFeeSides`, `agencyFee` | the rule on the PER-SIDE cost, × sides, floored once (not the rule on `cost × sides`) |
| `Fee.agencyFeePerSeatSum` | `seats × goldenFee(seatCost)` — unchanged in form, follows the rule through `goldenFee` |
| `Fee.goldenTotalMultiplicativeForm` | `cost + place × φ/10` as one expression (display/quote only, as before) |
| `Fee.legacyPhiFee` | **unchanged** — frozen for bit-exact parity with the deployed CREATE2 `BankonBatchWrapper` |
| `Agency.quote` / `createAgency` | creation fee and per-seat fee follow the rule via `goldenFee` / `agencyFeePerSeatSum`; still zero only at gas price 0 |
| overflow boundary | `goldenFee` reverts for a cost ≥ 1e59 wei (was ≈ 7.156e58); `quote` reverts above gas price ≈ 3.2e53 wei/gas (was ≈ 2.3e53) |

Tests: `Fee.t.sol` +6 (the two operator examples, same-place/one-place-up, `leadingPlace` edges, per-side
application, a fuzz of the rule); `hostile/B_FeeFuzz.t.sol` boundary, remainder and quote assertions rewritten
for the rule. **349 tests, all passing** (343 + 6; 245 core + 104 hostile). Runtime: Agency 15,155 B (was 15,059, +96);
iNFT_7857 24,076 B unchanged (it does not use `Fee`; 500 B under EIP-170); THOT_v1 5,255 B unchanged.

## v4.3.0 — 2026-11-28 — hostile red-team fixes (machine review, not independent)

Three parallel attackers (user/contract, invariants/economics, keys/deploy) found 39 issues; the full record is
[`RED_TEAM.md`](RED_TEAM.md). `src/` changed: new appended storage, new events and errors, and several security
invariants; **no selector changed**. create3d addresses do not depend on bytecode, so the recorded vanity addresses
hold. **343 tests, all passing** (239 core + 104 hostile). iNFT_7857 24,076 B (500 B under EIP-170). `cleared`
stays false.

| path | change | finding |
|---|---|---|
| usage grants | bound to an ownership epoch; a round trip no longer revives a grant | A2, B1 |
| `cloneAgent` | the child inherits the parent's THOT root | A3 |
| `cloneAgent` | a soulbound parent clones only to its own holder (`Soulbound`) | A5 |
| `cloneAgent` | the fee must be exact: `msg.value == cloneFeeWei + fixedWei` (`CloneFeeUnderpaid` reads "mismatch") | B3, C5 |
| `payRoyalty` / transfers | a paid clearance is spent only by whoever paid it | A6 |
| transfers | `agenticPlaceFor`, `bankonVaultFor`, `bankonVaultRef` cleared on change of owner | A7 |
| `burn` | not pause-gated: a holder can always leave | C1 |
| `attachThotRoot` | needs the holder's consent (owner or approved), besides `MINTER_ROLE` | C2, C6 |
| events | `DefaultRoyaltyUpdated`, `TokenRoyaltyUpdated`, `EthSwept` | C11b |
| `Agency.releaseAgent` | refused while the parent carries a single-token approval (`ParentListed`); removes the agent from `agentsOf` and `agencyOfAgent` | A1 |
| `Agency` | `getAgency().owner` live; `contentsHash(agencyId)`; `MAX_LABEL_LENGTH = 64` (`LabelTooLong`) | A1, B4, B5 |
| `DeployINFT4` | refuses 33 published test accounts; requires `EXPECTED_CHAIN_ID` off local chains; refuses an oracle on the deployer's or OVERLORD's key; receipt records `oracle`, `treasury`, `feeRecipient`, `broadcast` | C14, C16, C13, C23 |

Behaviour a client must update for: exact clone fee; attach consent; soulbound clones to the holder only; paid
clearance bound to its payer; release refused while the parent is approved; `agentsOf` shrinks; label ≤ 64 bytes.
Open, with reasons in RED_TEAM.md: custody of the single key (C1 freeze, C2b, C3, C9, C15, C21, C24), N-3/B6, N-6/B7,
B-4/C22, A4, A8, C4, C8, C12, C17–C20, C10.

## v4.2.2 — 2026-11-27 — final pre-production audit pass (machine review, not independent)

`src/` changed: one appended mapping and two security invariants; **no selector changed**. create3d addresses do
not depend on bytecode, so the recorded vanity addresses still hold. **238 tests, all passing** (185 before, plus
`test/THOT_v1.t.sol` 26, `test/FinalPass.t.sol` 26, one more in `DeployGuards.t.sol`). Full record in `AUDIT.md`
("Final pre-production pass") and `audit.json`; `cleared` stays false.

| path | change | audit |
|---|---|---|
| `cloneAgent` | refuses a parent whose attached THOT root is revoked, like `transferWithSealedKey` | N-1 |
| `authorizeUsage` / `isUsageAuthorized` / `getUsageGrant` / `revokeUsage` | a grant is bound to the owner it was made under and ends at the next transfer or burn (`_grantOwner`, appended) | N-2 |
| `DeployINFT4` | off 31337/1337, refuses the ten published anvil/hardhat accounts as any privileged address unless `ALLOW_PUBLIC_TEST_KEYS=1` (recorded in the receipt) | N-4 |
| CI Slither | compiles with solc so Slither can parse the AST; a parse failure fails the job | N-5 |

Open from this pass: N-3 (`contentRoot` squatting through the permissionless Agency: an operator decision) and
N-6 (zero quote at zero gas price, no floor: a pricing decision).

## v4.2.1 — 2026-11-03 — `CREATION_GAS_UNITS` measured

`CREATION_GAS_UNITS` goes from 120,000 to 222,400, measured on anvil, so `quote()` and every agency's creation
fee rise. It had never been measured and was 46% too low. `SEAT_GAS_UNITS` stays at 310,000, which still matches
a seat with short URIs. Longer URIs and enforced-royalty seats cost more than it prices, by choice:
figures and reasoning in `src/Agency.md`. Measured on anvil only, so audit item B-4 stays open.

## v4.2.0 — 2026-11-02 — optional hard-enforced royalty, from the original and the factory

`src/` changed: new functions and appended storage on iNFT_7857 and Agency. **Every existing selector is
unchanged** and the 130 tests that predate this pass unmodified. create3d addresses do not depend on bytecode,
so the recorded vanity addresses still hold. **185 tests, all passing** (`forge test`, 2026-11-02): those 130
plus `test/iNFT_7857_royalty.t.sol` (55). Not independently audited; `audit.json` stays `cleared: false`.

**Per token, chosen at mint, fixed for life.** A token with terms cannot move until its royalty is paid. Paying
buys one move, and the token locks again for the next owner. A token without terms behaves as before.

- **Original:** `mintAgentWithRoyalty` and `mintOpenAgentWithRoyalty` take `RoyaltyTerms {receiver, fixedWei,
  bps}`. `bps` is capped at `MAX_ROYALTY_BPS`. No role can change the terms afterwards.
- **Factory:** `Agency.createAgencyWithRoyalty` takes one `RoyaltyTerms` per agent; a zero receiver leaves that
  agent without one. `createAgency` is unchanged. Delivery through `releaseAgent` is free and locks the agent in
  the participant's hands.
- **Paying:** `payRoyalty(tokenId, declaredPrice)` from the owner or an approved operator, then any transfer. A
  sealed token still needs its sealed-key handoff. Receivers collect with `withdrawRoyalty(to)`, which a pause
  does not block.
- **`locked()`** is now also true while an enforced royalty is unpaid, and `Unlocked` is emitted when one is paid.

Existing behaviour that had to change for enforced tokens, so that none becomes a way out:

| path | change |
|---|---|
| `cloneAgent` | an enforced parent charges `fixedWei` on top of the clone fee; the child inherits the terms and starts locked |
| `Agency` parent transfer | reverts while the agency still holds enforced agents, because selling it would change who controls them unpaid |
| `royaltyInfo` | reports zero for an enforced token, so a venue reading ERC-2981 does not charge a second royalty |
| `sweepEth` (**all tokens**) | can only take the balance above `totalRoyaltyHeld`; an over-limit sweep now reverts `SweepExceedsSurplus` instead of `EthTransferFailed` |

Known limits, each deliberate:

- **A low declared price dodges the percentage.** `fixedWei` is the only floor that always holds.
- **`authorizeUsage` still works on a locked token.** A usage grant is not a transfer, so it can hand over use
  without a royalty.
- **The factory refuses sealed enforced agents** (`SealedRoyaltyNotDeliverable`). `Agency` never performs a
  sealed-key handoff, so they could never be released and the parent could never be sold. Mint those from the
  original.
- **No listing or broker in the token.** That stays with AgenticPlace, per the layer doctrine.
- **An enforced seat costs about 70,700 gas more than an open one**, which the quote doesn't price (see v4.2.1).

## v4.1.0 — 2026-10-02 — both kinds from one factory, dNFT, and OVERLORD-direct custody

`src/` changed: the iNFT_7857 and Agency ABIs moved. create3d addresses do not depend on bytecode, so the
recorded vanity addresses (`0x7857…5d88`, `0x8887…b888`) are unchanged. **126 tests in eight suites, all
passing** (`forge test`, 2026-10-02): the 115 below plus `test/iNFT_7857_bond.t.sol` (11).

- **Transferable or soulbound, per token (operator decision 2026-10-02: "both").** A new bond, ERC-5192
  (`locked(uint256)`, `Locked`, interface `0xb45a3c0e`): `bind(tokenId)`, `bondOf(tokenId)`
  (0 transferable · 1 bound on delivery · 2 locked). Only the owner binds, and the bond is one-way.
  - A MINTER_ROLE holder binds **on delivery**: the token makes one more move and locks where it lands.
  - Any other holder binds the token to themselves immediately.
  - A locked token does not move on any path, the sealed-key handoff included. Burning stays open.
  - A clone of a locked token is locked to its receiver.
- **Agency mints both kinds.** `AgentSpec.soulbound` (new, last field): a soulbound agent is bound on
  delivery and locks to the participant at `releaseAgent`. One agency can hold both kinds.
- **dNFT (ERC-4906).** `setTokenURI(tokenId, uri)`: the holder or an approved operator updates the
  presentation metadata. `contentRoot` and `storageURI` do not move. ERC721URIStorage emits
  `MetadataUpdate` and answers `0x49064906`.
- **OVERLORD-direct custody (operator decision 2026-10-02: "bankon.eth is OVERLORD"; docs/HIERARCHY.md,
  docs/GOVERNANCE.md).** With `OVERLORD == deployer`:
  - Stage 6 grants the OVERLORD any role a constructor left out (THOT_v1 `PILLAR_ROLE`) and renounces
    nothing.
  - Stage 7 asserts the OVERLORD holds every role.
  - The receipt records `custody: "overlord-direct"` and `deployer_holds_none: false`.
  - Off 31337/1337 the mode is bankon.eth's alone.
  - The separate-target handoff is unchanged and still refuses `OVERLORD == deployer` inside
    `stage6Handoff`. Devolution to a DAIO later is that same grant-then-renounce, signed by the OVERLORD.
  - Rehearsed on anvil 2026-10-02 (`deployments/31337/inft4-overlord-direct.json`). Running it there
    found that THOT_v1's constructor never grants `PILLAR_ROLE`; the stage-7 custody assertion caught it.

## v4.0.1 — 2026-09-14 — the ceremony addresses by create3d, never by nonce

No contract changed: `src/` is byte-for-byte v4.0.0 and, when this entry was written (2026-09-14, before the
additions below), all 105 tests passed unmodified. What moved is a
**deployment invariant** — where the suite lands, and whether it may claim cypherpunk4096 C1.

- **Stage 1 no longer predicts `computeCreateAddress(deployer, nonce)`.** Every contract deploys through the
  create3d factory `0xa5A2581d564248801cc5e06DbB764c99c170320A`, so `address = f(factory, deployer, salt)`
  on every chain. A nonce-derived address differs wherever the deployer's history differs, and C1 says such a
  deployment MUST NOT claim the mark.
- **Salts are recorded labels** (`INFT_SALT`, `THOT_SALT`, `AGENCY_SALT`; salt = `keccak256(label)`), defaulting
  to `deploy/inft7857-salt.json` and `deploy/thot-salt.json`. The Agency label is new, not ground, and not yet
  recorded.
- **Two implementations must agree before signing:** the Solidity `create3dAddress` and `factory.addressOf`.
  The rehearsal also recomputed every address with `cast` from the receipt alone.
- **Two new refusals.** A predicted address that already holds code stops the run at stage 1. An absent
  factory on any chain but 31337/1337 stops it too: bootstrapping the factory is its own one-way door and
  belongs to `scripts/deploy-create3d.mjs bootstrap`, never to a side effect of a suite deploy.
- **The receipt records how to re-derive the addresses:** `addressing`, `create3dFactory`, and the three salt
  labels.
- `foundry.toml` grants read access to `../artifacts/create3d`, and only that, so a local rehearsal places
  the factory from the published bytes rather than a via_ir recompile, which would land elsewhere.

### Added 2026-09-14 and 2026-09-15, after the audit

`src/` is still byte-for-byte v4.0.0. **115 tests in six suites, all passing** (`forge test`, 2026-09-15):
the 105 above, plus `test/iNFT_7857_attach.t.sol` (5) and `test/DeployGuards.t.sol` (5).

- **Three more stage-1 refusals, all before anything is signed.**
  - An empty salt label (`INFT_SALT=` set but empty) is refused in `DeployOps.stage1Predict` (audit U14).
  - Duplicate labels across the suite are refused in `DeployINFT4.run` after its three predictions (U21).
  - A recorded vanity label (`deltaverse.inft7857.pisfuu8j`, `deltaverse.thot.pisd1vol`) with a deployer
    other than bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` is refused on any chain except
    31337/1337, unless `ALLOW_NONVANITY=1`. With the override the receipt carries `allow_nonvanity: true`
    (O1; operator decision 2026-09-14: bankon.eth deploys). On 31337/1337 it only warns, so the anvil
    rehearsal and the local-chain predicate are unchanged.
  - Stage 6 still refuses `OVERLORD == deployer`, so a live run needs a separate, named handoff target.
    The operator has not named it yet. There is no "deployer is OVERLORD" mode.
- **`attachThotRoot` tests** (`test/iNFT_7857_attach.t.sol`) run against the real mindX
  `THOTCommitmentRegistry`, vendored unedited in `test/vendor/mindX` (mindX `56fa394`).
- **A local genesis rehearsal on chain 1337** (`script/genesis_rehearsal.py`, receipt
  `deployments/1337/genesis-rehearsal.json`): an open mint with `sealedKeyHash == 0` and savante's
  `merkle.root` attached. It is a local rehearsal, not a deployment. The Savante mint stays DEFER.
- **Docs only.**
  - F-5 and `DeployOps.md`: `runtimeHash` is fixed per (build, chain, deployer, salt), re-run on 31337
    and 1337.
  - `src/iNFT_7857.md`: contentRoot is the `keccak256` of the canonical manifest bytes and is one-shot per
    deployment, burned tokens included. `attachThotRoot` takes `merkle.root`.
  - `OVERLORD_HANDOFF.md` and `README.md` cite the create3d rehearsal and name bankon.eth as the deployer of
    record. The 2026-09-12 nonce rehearsal is superseded.
  - `THOT_INFT_CEREMONY.md` is pending and no longer linked.

## v4.0.0 — 2026-09-12 — THOT and the extensions join the token

Ported from mindX `daio/contracts/iNFT2/` (itself forked from the frozen `inft/` template), plus
`THOT/v1`, and extended with the fee library, the agency, and the two extension interfaces.

### Inherited from iNFT2 — the open (unsealed) mint

| # | change | kind |
|---|---|---|
| 1 | `mintOpenAgent(to, contentRoot, storageURI, metadataRoot, dimensions, parallelUnits, tokenURI_)` | **ABI** — new external function |
| 2 | `mintAgent` unchanged; both paths delegate to internal `_mintCore` | refactor, no ABI change |
| 3 | `error TokenIsOpen(uint256)` · `event OpenAgentMinted(uint256,bytes32,address)` | **ABI** — an open mint is visible in logs, not only in storage |
| 4 | `mapping(uint256 => bool) public openMint` | **storage** — appended; every slot the template used keeps its meaning |
| 5 | `transferWithSealedKey` reverts `TokenIsOpen` on an open token | **security invariant** |
| 6 | `_update` exempts open tokens from the sealed-key gate | **security invariant** |
| 7 | `cloneAgent` reverts `TokenIsOpen` on an open token | **security invariant** — cloning is the other sealed-key door; without this, change 5 is cosmetic |

### New in iNFT4

| # | change | kind |
|---|---|---|
| 8 | `THOT_v1` joins the suite — pillar-gated `commit()`, idempotent by `keccak(author, rootHash, chatID)`, parent DAG | new contract |
| 9 | `Fee` library — `goldenFee` (φ/10, 18 dp), `goldenTotal`, `agencyFee` / `agencyFeePerSeatSum`, `legacyPhiFee`, the Fibonacci ladder helpers | new library |
| 10 | `Agency` — one parent token owning N agents; `quote()` before signing; 100% of the fee to bankon.eth; overpayment refunded | new contract |
| 11 | `IIdentityAdapter` — optional BANKON identity; `address(0)` means none, and adapter failure is non-fatal | new interface |
| 12 | `IRoyaltyPolicy` — the platform-cut slot ERC-2981 cannot express | new interface |
| 13 | `DeployOps` + `DeployINFT4` — eight stages ending in the OVERLORD handoff, with stage 7 failing the run if the deployer kept a role | new scripts |
| 14 | `dimensions` fixed at **uint256** across the suite | **ABI** — aligns the source with the artifact already salted for 0G; supersedes the `uint32` `cognition-inft` fork |

### Deliberately not done

- **No `sealOpenAgent`** and **no `cloneOpenAgent`.** Open → sealed changes what a holder bought. If
  it is ever wanted, it earns a new folder, not an edit.
- **`IntelligencePayload` untouched** — changing that struct would break `getPayload`'s ABI for every
  existing consumer.
- **No platform-royalty implementation.** Only the interface. The bps, the recipient, and
  on-chain-splitter-vs-off-chain are policy, and policy belongs to whoever runs the bazaar.
- **No fee-ladder direction baked in.** `fibLadder(fee, k, k+1)` discounts toward `1/φ`;
  `(k+1, k)` surcharges toward `φ`. The library exposes both and chooses neither.
- **`contracts-evm/cognition-inft/` not rewritten.** It is a downstream fork pinned to 0G 16661 and
  is deployment-adjacent; iNFT4 supersedes it rather than editing it.

### Open, and not closable by code

Transferable vs soulbound. An open token is plainly transferable by ordinary `transferFrom`, which
makes the question more urgent, not less. It is an operator signature.
