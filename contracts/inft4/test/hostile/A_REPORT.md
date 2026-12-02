# iNFT4 hostile audit: angle A, the attacker as an ordinary user or contract

> **Post-fix state (2026-11-28):** this report is the record as written, before any fix. v4.3.0 fixed or
> mitigated many of its findings, and their PoC tests now assert the fix. The current state of every finding
> is in [`../../RED_TEAM.md`](../../RED_TEAM.md), which supersedes the "suggested fix" text below.

2026-11-27. Branch `hostile/inft4-A`, cut from the local `audit/inft4-final` at `524ee49` (238 tests). This is a
machine review by the house, not an independent audit. Same cypherpunk2048 standard as `AUDIT.md`: a finding
counts only when a Foundry test passes and shows the bad outcome. No file under `src/`, `script/` or the
existing tests was changed. Fixes are described in prose and have not been applied.

**Result: 27 new tests, all passing (238 + 27 = 265).** That is 10 finding PoCs (8 findings), 17 probes that
found nothing, and one anvil reproduction of A1 with real mempool ordering. Nothing here is Critical or High.
The two Mediums are A1 (the agency parent can be sold empty) and A3 (a bypass of the N-1 fix).

## Findings

| id | severity | one line | PoC |
|---|---|---|---|
| A1 | **Medium** | An agency parent can be sold empty: the seller releases the agents ahead of the buyer's fill | `test_A1_AgencyParentSoldEmpty_SellerFrontRunsTheFill`, `anvil/a1_parent_drain.sh` |
| A2 | Low | A usage grant comes back to life when the token returns to the owner who made it (N-2 bypass) | `test_A2_UsageGrant_RevivesAfterTransferAwayAndBack`, `test_A2_OperatorGrant_RevivesOnSealedRoundTrip` |
| A3 | **Medium** | A clone made before a censura revocation escapes the revoke gate permanently (N-1 bypass) | `test_A3_PreRevocationClone_EscapesTheRevokeGateForever` |
| A4 | Low | `agentId` is not unique and can be squatted through the Agency; the binding is one-shot and survives every sale | `test_A4_AgentId_SquattedByAnOutsiderThroughTheAgency`, `test_A4_AgentId_SellerPoisonsTheBuyerPermanently` |
| A5 | Low | A soulbound intelligence can still be sold: clone it to the buyer, then burn the original | `test_A5_SoulboundIntelligenceSoldByCloneThenBurn` |
| A6 | Low | A paid royalty clearance is not bound to whoever paid: the owner can spend a venue's payment | `test_A6_OwnerSpendsTheClearanceAMarketplacePaidFor` |
| A7 | Informational | The `bankonVaultFor`/`Ref` and `agenticPlaceFor` pointers survive a sale and point the buyer at the seller | `test_A7_VaultAndListingPointersSurviveTheSale` |
| A8 | Low / Info | The agency creator chooses the royalty policy, and with it the platform's receiver and amount | `test_A8_CreatorChosenPolicyNamesItselfAsThePlatform` |

All PoCs are in `test/hostile/A_Findings.t.sol`.

### A1 (Medium): an agency parent can be sold empty

**Impact.** "Selling the parent sells the agency" is the Agency's selling point, and nothing enforces it. A
seller keeps `releaseAgent` rights over the children until the parent actually moves. On any approval-based
venue (Seaport-style signed orders, OpenSea, Blur, or a naive market like the one in `A_Base`), the seller can:

- list the parent;
- watch for the buyer's fill;
- land `releaseAgent` for every open agent ahead of it, with a higher gas price, a bundle, or simply before
  the fill.

The buyer pays the full price and gets an empty parent. The view a buyer would check before paying still
advertises the drained agents afterwards: `agentsOf()` and `getAgency().agents` never change, and
`getAgency().owner` stays the seller. This is the same class as Uniswap V3 LP NFTs being drained before a
sale.

**Preconditions.** The agency holds open agents with no enforced royalty. While enforced agents remain inside,
the parent is frozen anyway (`royaltyAgentsHeld`), and sealed agents can never leave. The venue must not
escrow the item, which is true of most venues.

**Reproduced on a node.** `anvil/a1_parent_drain.sh` uses anvil with automine off and `--order fees`. Bob
submits his fill first, at 2 gwei. Alice then submits three `releaseAgent` calls at 90 gwei. Anvil mines
Alice's three transactions first, and Bob's fill succeeds after them. The log is in
`anvil/a1_parent_drain.log`.

Note that anvil 0.3.0 did *not* reorder EIP-1559 transactions by tip in this setup: the first attempt, with
1559 tips, mined Bob first. The script therefore uses legacy gas prices. A real builder orders by effective
tip, and any searcher can bundle.

**Suggested fix (prose).** Make the parent's contents part of what is sold:

1. Give each agency a `contentsNonce` that `releaseAgent` increments, and expose it, so a venue order can
   commit to it and fail if it changed. Or make `releaseAgent` impossible while the parent has a token
   approval or an operator. That second option is cheaper but blunt.
2. Separately, remove released ids from `agents` (or mark them) and update `AgencyRecord.owner` in `_update`,
   so the on-chain record stops misrepresenting what is held.
3. At minimum, document that a buyer must verify `inft.ownerOf(child) == agency` in the same transaction as
   the fill.

### A2 (Low): a stale usage grant revives on a round trip (bypasses the N-2 fix)

**Impact.** N-2 binds each grant to the owner it was made under, but never deletes it. If the token ever
returns to that owner, every grant made before the sale is live again, with its original permissions and
expiry. That covers a buy-back, a loan or escrow that returns the token, a bridge round trip, or a
cancelled sale.

The intermediate owner cannot see the grant: `getUsageGrant` reads empty for them. So they cannot know to
revoke it, even though `revokeUsage` would work. Grants made by an approved operator revive the same way,
even though the operator's approval was cleared by the first transfer. F-3 still holds: the bits are a
published expectation, not a control. That caps the severity at Low.

**Preconditions.** The token goes back to a previous owner while the old grant is unexpired.

**Suggested fix.** Make a grant expire at the end of the ownership period rather than when the owner field
differs. For example, keep a per-token `ownershipEpoch` that `_update` increments on every non-mint move,
store the epoch with each grant, and treat a grant as live only while the epochs match. This is one appended
mapping, and the ABI is unchanged.

### A3 (Medium): a clone made before revocation escapes censura permanently (bypasses the N-1 fix)

**Impact.** N-1 stopped cloning *after* a root is revoked. But `cloneAgent` does not copy `thotRootOf` to the
child. So a holder who expects a censure clones first (to their own second wallet, or to a buyer), paying only
the clone fee. After the revocation:

- the parent is frozen, as designed;
- the child, which carries the same `contentRoot` and so the same intelligence, still sells through
  `transferWithSealedKey`;
- the child still clones into grandchildren;
- `attachThotRoot(child, root)` reverts `ThotRootRevoked`, so the OVERLORD cannot close the gap after the
  fact.

The revoke gate reaches only the original token, never the intelligence.

**Preconditions.** The registry is wired (it is still B-2, so this is not live anywhere yet), a root is
attached, and the clone happens before the revocation.

**Suggested fix.** In `cloneAgent`, copy `thotRootOf[tokenId]` to `thotRootOf[childId]`. The parent's root was
checked as not revoked in the same call, so the child inherits the same revocation exposure. This needs no new
storage. Alternatively, have the revoke gate walk `clonedFrom` up to the root token. That is bounded only by
clone depth, so the copy is preferable.

### A4 (Low): agentId squatting and permanent poisoning

**Impact.** `bindAgentId` has no uniqueness check. Two tokens can bind the same id, and whoever binds first is
the first `AgentIdBound` event an indexer sees. Through the permissionless Agency, an outsider gets an open
token for the fee alone, releases it, and squats a canonical id such as `savante`.

The binding is one-shot per token and is never cleared by a transfer. A seller, or any operator the seller
approved, can bind a hostile or impersonating id just before a sale, and the buyer can never change it.

**Suggested fix.** Choose one:

1. Keep a global `agentIdHash → tokenId` reservation, so the first binder owns the id. Pair it with an
   OVERLORD-only reservation list for canonical ids, like the N-3 options.
2. Make the binding re-bindable by the current owner and cleared on transfer, and have indexers key on
   `(tokenId, owner)`.

Either way, document that `agentId` is self-asserted.

### A5 (Low): a soulbound intelligence can be sold by clone and burn

**Impact.** `bind()` promises the token "can never move", and clones of a soulbound parent are born
soulbound. But soulbound status is per token, not per intelligence. The holder clones to a buyer (with an
oracle-signed clone to that buyer) and burns the original. The intelligence has now changed hands. The
buyer's copy is soulbound too, which makes this a clean sale of a non-transferable agent. The only costs are
the clone fee and, for enforced tokens, `fixedWei`.

**Preconditions.** The oracle will sign a clone to an arbitrary recipient. It cannot see the bond, because
the clone digest does not include it.

**Suggested fix.** Choose one:

1. Refuse `cloneAgent` on a soulbound parent unless `to == ownerOf(tokenId)`. A soulbound intelligence may be
   replicated only to its holder.
2. Include the bond state in `CLONE_TYPEHASH`, so the TEE oracle can apply a policy. That changes the
   typehash, which earns a new folder.

### A6 (Low): a paid clearance is not bound to whoever paid

**Impact.** `payRoyalty` lets an approved operator pay, "which is how a marketplace settles: it pays on its
real price, then transfers." The clearance belongs to the token, not to the payer or to a destination. If a
venue pays and transfers in separate transactions (a keeper, a relayer, an off-chain matched order settled in
two steps), the owner can spend the clearance on a move of their own first:

- the venue's payment is gone;
- its transfer reverts;
- the owner moved an enforced token without paying anything themselves.

The royalty receiver is not harmed. The venue or buyer is.

**Preconditions.** The venue does not pay and move atomically.

**Suggested fix.** Choose one:

1. Bind the clearance to the payer: store `clearedBy[tokenId] = msg.sender` and accept the move only when the
   `_update` `auth` is that payer, or when the payer is the owner.
2. Add a `payRoyaltyAndTransfer(tokenId, price, to)` that does both atomically, and document the two-step
   flow as unsafe.

### A7 (Informational): stale pointers after a sale

`bankonVaultFor` and `bankonVaultRef` (described in the contract as the vault holding the sealed-key escrow)
and `agenticPlaceFor` are cleared only on burn. After a sealed-key sale, the buyer's token still points at
the seller's vault and listing. A client that resolves the key escrow through `bankonVaultFor` is sent to the
seller. The buyer can overwrite both, but nothing prompts them to.

**Suggested fix.** Clear all three in `_update` on every non-mint move. Do the same for
`AgencyRecord.owner` on the Agency side (see A1).

### A8 (Low / Info): the creator writes the royalty policy, platform cut included

`royaltyFor` says platform policy "belongs to whoever runs the bazaar". But `AgencyParams.royaltyPolicy` is
supplied by the agency creator. That policy returns both the creator's royalty and the platform's
`(receiver, amount)`. In the PoC, the creator names itself as the platform and claims 100% of the price. Any
venue that settles on `royaltyFor` is paying whatever the creator wrote. The policy contract can also be
mutable after the sale.

**Suggested fix.** Take the platform cut only from the admin-set `defaultRoyaltyPolicy` (or from a separate
admin-set platform policy), and use the creator's policy only for the creator's own royalty. Or allow only
allow-listed policies.

## Probes that found nothing (kept as regression)

These are in `test/hostile/A_Probes.t.sol` and `test/hostile/A_7702.t.sol`. Each test asserts the safe
behaviour.

**Reentrancy and callbacks**

- `test_A_probe_CloneCallbackCannotMoveTheChild`: the child is cloned from a soulbound, royalty-enforced
  parent and delivered to a hostile receiver. Inside `onERC721Received` the child's bond is not yet written.
  All five move attempts still fail (`transferFrom`, `safeTransferFrom`, `transferWithSealedKey`,
  `payRoyalty`, `cloneAgent`), and the child ends at bond 2.
- `test_A_probe_OpenMintCallbackSeesFlagUnsetButCannotMove`: this is read-only reentrancy, recorded. During a
  `mintOpenAgent` callback, `openMint` is still false and `sealedKeyHash` is zero. A third-party reader sees a
  "sealed token with no key" for that window. The token cannot move in it. Integrators should not read
  `openMint` from inside a mint callback.
- `test_A_probe_HostileIdentityAdapterCannotBreakTheAgency`: an adapter that reverts, returns a 100 KB
  return bomb, or re-enters `createAgency` only affects the caller who chose it, and the re-entry is refused.
- `test_A_probe_HostileRoyaltyReceiverCannotBlockOrDoubleWithdraw`: a receiver that rejects ETH does not
  block the sale (pull payment), and a receiver that re-enters `withdrawRoyalty` is paid exactly once.

**Access**

- `test_A_probe_StrangerCannotTouchAnyTokenScopedFunction`: a stranger is refused by all 12 token-scoped
  functions on both a sealed and an open enforced token, and by mint, `setOracle`, `sweepEth`,
  `attachThotRoot` and `setFeeRecipient`.

**Agency**

- `test_A_probe_AgencyCrossOwnerAndGiftedTokens`: a stranger cannot release someone else's agent, including
  through their own agency. A token gifted into the Agency is trapped, not claimable.
- `test_A_probe_ReturnedRoyaltyAgentCannotDoubleDecrement`: I tried to clear `royaltyAgentsHeld` by sending a
  released enforced agent back into the Agency and releasing it again. It fails: the returned agent is due,
  the Agency never pays, and the release reverts. The agent is trapped, which harms only the person who sent
  it back, and the parent stays frozen.
- `test_A_probe_AgencyCapHolds`: an agency of 51 seats is refused before any mint.

**Signatures**

- `test_A_probe_CloneSignatureDiesWithASale`: the clone digest is not bound to the owner, but every owner
  change of a sealed token consumes the shared nonce, so a pre-signed clone dies with the sale.
- `test_A_probe_HandoffSignatureCannotBeRedirectedOrReused`: an approved operator cannot change `to` or the
  ciphertext, or replay the signature onto a clone that has the same `contentRoot` and starting nonce.
- `test_A_probe_MalformedProofsAreRefused`: empty, 64-byte, 66-byte and zero 65-byte proofs are all refused,
  and no nonce is consumed.

**Roots, royalty accounting and THOT**

- `test_A_probe_BurnedRootCannotBeRemintedViaAgency`: a burned root cannot be reminted through the Agency.
- `test_A_probe_BpsOnlyTermsAreOptionalAtDeclaredZero`: by design, and recorded. With `fixedWei` set to 0, a
  declared price of 0 moves the token for nothing.
- `test_A_probe_ForcedEthCannotBreakRoyaltyAccounting`: ETH forced in by `selfdestruct` only adds surplus,
  and `sweepEth` still cannot take royalties.
- `test_A_probe_THOTCommitIsPillarOnly`: `commit` requires `PILLAR_ROLE`, and an idempotent repeat with a bogus
  parent returns the existing id.

**EIP-7702**

- `test_A_probe_7702DelegatedRecipientCannotMoveACloneInItsCallback`: an EOA delegated through
  `vm.signAndAttachDelegation` gets callbacks like a contract, and the same guards hold.
- `test_A_probe_7702DelegatedOracleStillVerifiesByKeyOnly`: an oracle EOA delegated to code still verifies by
  raw ECDSA. There is no EIP-1271 path to abuse.

**Checked by reading, not worth a test.** No function verifies an EOA or EIP-1271 signature other than the
oracle's. The suite never uses `tx.origin` or `extcodesize`. Every typehash uses `abi.encode`, so there is no
`encodePacked` ambiguity. THOT's `encodePacked(address, bytes32, bytes32)` has only fixed-width fields.
`_setRoyaltyTerms`' pre-assigned id is protected by `nonReentrant` on all mint paths. Clone fee arithmetic
cannot underflow.

## What I could not test, and why

- **Real builder ordering for EIP-1559 transactions.** Anvil 0.3.0 did not order by tip in my first run, so
  A1's node reproduction uses legacy gas prices. The forge PoC does not depend on ordering mechanics.
- **The live registry.** A3 runs against the vendored `THOTCommitmentRegistry`. Nothing is deployed (B-2).
- **Off-chain consumers.** The real-world impact of A4, A7 and A8 depends on indexers, the TEE oracle's
  policy, and venues that are not in this repo. The PoCs show what the chain allows; whether a consumer
  trusts it is outside the code.
- **Gas griefing on the target chain.** The 50-seat Agency bound and the adapter gas burn were checked on
  anvil only (B-4). A gas-burning adapter (mode 3 in `HostileAdapter`) is not exercised, because it only
  costs the caller who chose it.

## Reproduce

```
git checkout hostile/inft4-A
git clone --quiet --depth 1 --branch v1.16.2 https://github.com/foundry-rs/forge-std shambaluv/lib/forge-std
git clone --quiet --depth 1 --branch v5.0.2 https://github.com/OpenZeppelin/openzeppelin-contracts contracts-evm/deltaverse/lib/openzeppelin-contracts
cd deploy/iNFT4
forge test                                        # 265 passed (238 baseline + 27)
forge test --match-path 'test/hostile/*' -vv      # the 27 angle-A tests
bash test/hostile/anvil/a1_parent_drain.sh        # A1 on anvil (port 28545; override with PORT=); exits 0 when reproduced
```

Toolchain: forge 0.3.0 (70cd140), solc 0.8.24, via_ir, OZ 5.0.2, forge-std 1.16.2; anvil and cast from the
same Foundry build, plus `jq` and `python3` for the script.
