# iNFT4 hostile pass, angle B: stateful invariants and economics

> **Post-fix state (2026-11-28):** this report is the record as written, before any fix. v4.3.0 fixed or
> mitigated many of its findings, and their PoC tests now assert the fix. The current state of every finding
> is in [`../../RED_TEAM.md`](../../RED_TEAM.md), which supersedes the "suggested fix" text below.

Branch `hostile/inft4-B`, cut from `audit/inft4-final` at `524ee49`. **Local only. Never push.**
Machine review by the house, 2026-11-27. It is not an independent audit. The standard is cypherpunk2048:
every finding below has a Foundry test that demonstrates it, and every held property has a regression.

Nothing in `src/`, `script/`, `foundry.toml` or the existing tests was changed. All new code is in
`test/hostile/B_*.t.sol` and `test/hostile/handlers/B_*.sol`.

## Scope and threat model

The contracts are live and every participant is hostile, with unlimited time, capital and MEV. This
angle covers stateful fuzzing of iNFT_7857 + Agency + THOT_v1 together (with Fee inlined through
Agency), and the economics. Two other passes cover user call paths (A) and privileged keys and the
deploy environment (C). Privileged actions appear here only as actors in the fuzz (the treasurer
sweeps, the minter mints).

## Files

| file | what |
|---|---|
| `handlers/B_SuiteHandler.sol` | one handler, 22 actions, ghost ledger for supply, roots, grants, ETH and THOT; `B_ForceFeeder` (selfdestruct in constructor); `B_PaidAdapter` |
| `handlers/B_Base.sol` | shared deployment for the unit tests (real oracle key, treasury, 0.001 ETH clone fee, THOT pillar) |
| `B_Invariants.t.sol` | 11 invariants + `test_B_handlerReachesEveryPath` (the anti-vacuity check) |
| `B_Findings.t.sol` | B1 to B7, each pinned as today's behaviour (11 tests) |
| `B_Gas.t.sol` | gas of every heavy path under adversarial state (4 tests) |
| `B_FeeFuzz.t.sol` | Fee, `Agency.quote` and royalty arithmetic (9 fuzz + 1 unit), run at 50,000 |

## The handler

Actors: 5 EOAs (holders, creators, burners, grantors), 3 executors (grantees), the minter, the
treasurer, a THOT pillar, the royalty receiver, the handler itself as force-feeder. Actions, all with
bounded but adversarial inputs and every revert swallowed (`fail_on_revert = false`), so the ghost
ledger records only what the chain did:

- **mint:** sealed, open, and royalty-enforced (sealed or open; bps up to 3,000, above the 2,500 cap, so
  some must be refused). Content roots come from a 1,024-value space, so collisions and refusals happen
  within a run.
- **clone:** an oracle-signed clone paying exact, under, over (+1 wei to 1 ETH) or zero.
- **sealedTransfer** (an oracle-signed handoff, attempted on open tokens too), **openTransfer**
  (attempted on sealed, locked and soulbound tokens too), **payRoyalty**, **withdrawRoyalty**, **bind**.
- **grant / revoke / warp:** usage grants with 1 s to 365 d expiries and time travel of up to 30 days a
  step.
- **burn.**
- **createAgency:** 1 to 4 seats; per-seat sealed, royalty and soulbound masks; pays exact, under (−1 wei),
  over (+1 wei to 1 ETH) or zero; with or without a paid identity adapter.
- **releaseAgent**, and **moveAgencyParent** (attempted while it holds enforced agents).
- **thotCommit** (repeat triples, known parents and unknown parents) and **thotTransfer**.
- **sweep:** within surplus, and deliberately surplus + 1 or more.
- **forceFeed:** `selfdestruct` from a constructor, and `vm.deal`, into Agency, the iNFT and THOT;
  **plainSendToNft** (and one wei at Agency, which must bounce).
- **setGasPrice:** `vm.txGasPrice` ∈ {0, 1, 7, 1 gwei, 3 gwei, 100 gwei, 10,000 gwei, 1 ether, 1e40,
  2²⁵⁶−1, random ≤ 1e30}. At the top values `quote()` overflows, and the handler records that nothing
  moved.

**The handler is not vacuous.** `test_B_handlerReachesEveryPath` drives 3,000 pseudo-random calls and
requires every action to have succeeded at least once. Successes in that run: mintSealed 118,
mintOpen 110, mintRoyalty 102, clone 31, sealedTransfer 42, openTransfer 33, payRoyalty 29,
withdrawRoyalty 25, bind 19, grant 124, revoke 100, burn 39, createAgency 23 (4 of them at gas price 0),
releaseAgent 23, moveAgencyParent 122, thotCommit 131, thotTransfer 127, sweep 123, forceFeed 123,
plainSendToNft 141.

**Two harness pitfalls found and fixed, not findings.**
1. Picking a token held by the Agency and pranking as its owner impersonates the Agency, which can only act
   through `releaseAgent`. The handler never picks Agency-held tokens.
2. Left to itself, forge 0.3.0 sometimes picks a contract under test as the tx **sender**. With
   `tx.gasprice` non-zero it then credits that contract the unused-gas refund,
   (gas limit − gas used) × gasprice (3.22 ETH at 3 gwei, 1.07 gwei at 1 wei). That is ETH from nowhere,
   and it broke the conservation invariants for a reason that is not on chain. Senders are pinned to three
   EOAs with `targetSender`. Per-action drift probes (`firstAgencyDrift`, `firstNftDrift`,
   `firstAdapterDrift`) stay in the handler, so a real drift is attributed to the action that caused it.

## Invariants

The `targetSelector`s are set deliberately: the 22 actions, with `openTransfer` and `grant` weighted ×2,
because they are the paths where supply and grants can drift.

Run: `FOUNDRY_INVARIANT_RUNS=1024 FOUNDRY_INVARIANT_DEPTH=256 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false`, on
the suite as committed at `cdb4dc5` (the handler and the invariants are unchanged since then). That is
**262,144 calls per invariant, 2.6M calls in all**, in 1,331 s. The forge "reverts" column counts only
reverts that escaped the handler: 155 to 194 per invariant, all from `bound` or `vm` edge cases. Every
action catches its own reverts.

| invariant | runs × depth | calls | result |
|---|---|---|---|
| `invariant_B_supplyEqualsSumOfBalances` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_noOrphanNoReuse` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_sealedOpenExclusive` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_grantOnlyUnderItsOwner` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_strict_noGrantAcrossOwnerChange` | 256 × 128 with `B_STRICT_GRANTS=true` | 27,520 | **BROKEN → B1** (found at run 215) |
| `invariant_B_agencyFeeConservation` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_nftEthAccounting` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_agencyHoldsItsAgents` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_thotAnchorsImmutable` | 1024 × 256 | 262,144 | **held** |
| `invariant_B_royaltyInfoBounded` | 1024 × 256 | 262,144 | **held** |

The deeper campaign (5000 × 512, run in the background) did **not** complete: the session ended before it
reported. Nothing here claims its result. After the v4.3.0 fixes every invariant above, `strict` included,
was re-run at 256 × 500 (128,000 calls each) with `B_STRICT_GRANTS=true`: **all held** (2026-11-28).

Each invariant is derived from a sentence in the source or in AUDIT.md, quoted in its NatSpec:

- **supplyEqualsSumOfBalances:** minted − burned = Σ balanceOf over the closed holder set; every minted id
  is in the ghost ledger; THOT supply = Σ THOT balances.
- **noOrphanNoReuse:** ids are dense and monotone (id *i* is the *i*-th mint). A burned id has no owner.
  A live id has one. No id is ever minted twice.
- **sealedOpenExclusive:** open ⇔ `sealedKeyHash == 0` for every live token. No clone of an open
  parent; a clone is never open and carries its parent's root. An open token's root is shared with no
  other token, so no sealed key ever sits over an inspectable root. `contentRoot` never changes. No sealed
  handoff of an open token ever succeeded.
- **grantOnlyUnderItsOwner:** a live grant answers only while the token sits with the owner the grant was
  made under, and never on a burned token. This is N-2 as written. **Held.**
- **strict_noGrantAcrossOwnerChange:** no live grant after *any* change of owner since it was made. This
  is the brief's reading. **Broken: B1.** It is gated behind `B_STRICT_GRANTS=1` so the suite stays green
  while B1 is open. With it set, the fuzzer finds B1 unaided: 256 × 128 found it at run 215,
  after mintOpen → openTransfer → grant → openTransfer → openTransfer.
- **agencyFeeConservation:** createAgency never accepts less than the quote. The creator ends with
  exactly `value − total`. feeRecipient's balance = Σ(creation + seat fees) exactly. The adapter's
  balance = Σ its quotes. The Agency's balance is exactly what was force-fed into it, so ETH in = ETH out
  + refunds + balance.
- **nftEthAccounting:** `totalRoyaltyHeld` = the receiver's balance = credited − withdrawn. The balance is
  always ≥ held. The balance is exactly forced + royalties in − withdrawn − swept. The treasury is
  exactly clone fees + overpayments + sweeps. No sweep beyond surplus ever succeeded, although the handler
  tries one on every other sweep.
- **agencyHoldsItsAgents:** `royaltyAgentsHeld` matches the ghost count. Every agent maps back to its
  agency, and every unreleased agent is owned by the Agency. A parent holding enforced agents never moved.
- **thotAnchorsImmutable:** each Memory hashes to its first-written snapshot after any sequence, including
  repeat commits and transfers. `rootIndex` stays on the first commit of a root.
- **royaltyInfoBounded:** for every token and prices {0, 1, 1 ETH, 2¹²⁸−1}, the ERC-2981 amount is ≤ the
  price and ≤ 25%.

## Fuzzing every arithmetic path (50,000 runs)

`FOUNDRY_FUZZ_RUNS=50000`. All passed.

| test | property |
|---|---|
| `testFuzz_B_GoldenFeeMonotone` | a ≤ b ⇒ fee(a) ≤ fee(b), over the whole non-overflowing domain |
| `testFuzz_B_GoldenFeeOverflowBoundaryIsExact` + `test_B_GoldenFeeOverflowBoundaryPoints` | `goldenFee` works up to ⌊(2²⁵⁶−1)/PHI_WAD⌋ ≈ 7.156e58 and reverts (Panic 0x11) at +1. It never wraps. The NatSpec's "~7.1e58" is right |
| `testFuzz_B_FloorAndRemainderReconstruct` | fee·10¹⁹ + rem = cost·PHI_WAD, and rem < 10¹⁹ (floored, never rounded up) |
| `testFuzz_B_AtLeast` | atLeast = max(fee, floor) |
| `testFuzz_B_PerSeatGapBoundFullDomain` | batch ≥ per-seat sum, and batch − sum ≤ seats − 1, for seats up to 10⁶ and the full cost domain (Fee.t.sol covered uint96 × uint8) |
| `testFuzz_B_FibLadderBounds` | discount ≤ fee ≤ surcharge; both within [½, 2]× for k ∈ [2, 89] |
| `testFuzz_B_QuoteMonotoneAndZeroOnlyAtZero` | `quote` is monotone in gas price and in seats; total = creation + seats; **zero iff gas price = 0**; the rounding loss vs exact φ/10 is < seats + 1 wei and always in the payer's favour |
| `testFuzz_B_QuoteRevertsOnlyAboveTheOverflowThreshold` | `quote` reverts only at a gas price above ≈ 2.3e53 wei/gas, a price no transaction can pay |
| `testFuzz_B_RoyaltyDueAndInfo` | royaltyDue = max(fixedWei, price·bps/10⁴); royaltyInfo = 0 for enforced terms, else the default ≤ 25% |

## Findings

Severity is on the house scale used in AUDIT.md. None is High or Medium. All are open; none was fixed
(per the brief, fixes are suggested in prose only).

### B1 (Low): a usage grant revives when the token comes back to its old owner

**New variant of N-2.** N-2's fix stores the owner each grant was made under, and treats the grant as
live whenever `ownerOf` equals that owner again. So a grant that died on a sale comes back to life,
unrenewed and with its original expiry, when the token returns: A → B → A, by sale and buy-back, a gift
returned, or the most common case, **an escrow marketplace listing then cancelled**.

The sharper form involves operators. A single-token **operator's** grant revives even though the transfer
cleared the operator's approval and it was never restored. The ex-operator could not make that grant
today (`authorizeUsage` reverts `NotAuthorized`), yet it answers true. The same holds through the sealed
door: two oracle key rotations later, a grant made under key 0 is live under key 2.

- **Impact:** an off-chain executor keyed on `isUsageAuthorized` regains a capability its grantor
  believes was revoked by the sale (AUDIT.md N-2: "usage grants survived a sale"). F-3 still applies: the
  chain enforces nothing on the bitmap, so the damage is to whatever trusts the answer.
- **Preconditions:** the token returns to a previous owner while a grant made under that owner is still
  unexpired and was never revoked. B can revoke it only if B knows it exists, because `getUsageGrant`
  hides it from B.
- **Tests:** `test_B1_UsageGrantRevivesAfterOwnerRoundTrip` (the fuzzer's minimised sequence),
  `test_B1_OperatorGrantRevivesAfterItsApprovalWasCleared`,
  `test_B1_SealedRoundTripRevivesAcrossTwoKeyRotations`, `test_B1_EscrowListAndCancelRevivesEveryGrant`.
  Found unaided by `invariant_B_strict_noGrantAcrossOwnerChange`.
- **Suggested fix (not applied):** key grants to an ownership *epoch*, not an owner address. Add a
  per-token counter incremented in `_update` on every change of owner (not on mint), record it in the
  grant, and compare epochs in `_grantIsCurrent`. Cost: one warm SSTORE per transfer (about 5,000 gas;
  22,100 on the first transfer), and roughly 100 to 150 bytes of runtime. That fits the 1,448 B headroom.

### B2 (Informational): ETH forced into Agency is stranded forever

Agency has no `receive`, no fallback and no withdraw path. It only ever moves `msg.value`. ETH forced in by
`selfdestruct`, a coinbase reward or a pre-funded CREATE address stays there forever.

- **Impact:** only the sender's own funds are lost. It cannot be used against anyone: Agency never reads
  `address(this).balance`, and settlement stays exact with 5 ETH stranded inside.
- **Test:** `test_B2_ForceFedEthIsStrandedInAgency_AndChangesNoSettlement`. It stays as the property
  that force-feeding changes nothing. The invariant `agencyFeeConservation` holds with force-feeding in the
  action mix.
- **Fix:** none needed. Optionally, an admin `rescueEth(to)` that sends `address(this).balance` (Agency
  holds no escrow, so all of its balance is surplus).

### B3 (Low): clone overpayment is kept, and a fee cut is pocketed, not passed on

`cloneAgent` requires `msg.value ≥ cloneFeeWei + fixedWei` and forwards **all** of `msg.value − fixedWei`
to the treasury. Agency refunds overpayment; the iNFT's clone door does not.

- **Impact:** a cloner who adds a buffer against a fee change loses the buffer. If `TREASURER_ROLE` lowers
  the fee while the clone is pending (in the same block, or by front-running it), the cloner still pays
  the old fee.
- **Tests:** `test_B3_CloneOverpaymentGoesToTreasury` (+1 ETH kept),
  `test_B3_FeeCutBetweenQuoteAndInclusionIsPocketed`.
- **Suggested fix:** either require `msg.value == required`, as `payRoyalty` already does, or refund
  `msg.value − required` to `msg.sender` after the mint, under the existing `nonReentrant`. The exact
  match is smaller and fits the size budget.

### B4 (Low): the Agency fee ignores how much gas the caller's own inputs cost

The fee is φ/10 × a **fixed** reference gas (310,000 per seat, 222,400 per agency) × gas price. The real
gas is set by the caller's own specs: 2,048-byte `storageURI` and `tokenURI`, a soulbound `bind`, and an
**uncapped** `label`.

| 1-seat agency | gas | fee at 3 gwei | effective rate (fee ÷ gas cost) |
|---|---|---|---|
| thin (11-byte URI, 1-byte label) | 540,063 | 258,432,388,683,132 wei | 15.95% |
| fat (2 × 2,048-byte URIs, soulbound, 4 KiB label) | 6,737,477 | same | **1.27%** |

- **Impact:** the "φ/10 of what the chain charges" claim (Agency.sol) holds only for thin seats. A
  participant can cut the effective rate by about 12.6×. This is fee avoidance, not theft.
- **Test:** `test_B4_FatSeatPaysTheThinSeatsFee`. It sits next to B-4 (constants measured on anvil only)
  and N-6.
- **Suggested fix:** price on bytes as well as seats. Either add a per-byte term over the URIs and label
  to `quote()`, or cap `label` (it is the only uncapped string) and recompute `SEAT_GAS_UNITS` at the
  maximum URI length.

### B5 (Informational): MAX_AGENCY_SIZE is not a gas bound under adversarial specs

50 fat seats cost **156,563,624 gas**. That is over 4× a 36M L1 block and over 2.5× a 60M block. With a
36M gas cap the call runs out of gas. `quote()` still prices it happily.

- **Impact:** nothing is bricked. The call cannot be included and writes nothing. But the NatSpec
  ("bounded because an unbounded loop is a gas trap … the value comes from the gas report") holds only for
  thin seats.
- **Test:** `test_B5_FiftyFatSeatsExceedAnL1Block`.
- **Fix:** document it, or bound the total spec bytes per call (the same lever as B4).

### B6 (Low, a new variant of N-3): a one-seat squat reverts a whole fifty-seat batch

N-3 records the squat of a canonical root. What it does not record is the **griefing economics**. The
attacker needs one seat, and the victim's whole batch reverts `ContentRootAlreadyMinted`. With the
squatted root last in a 50-seat batch, at 3 gwei:

| | gas | ETH at 3 gwei |
|---|---|---|
| attacker: a 1-seat agency with the victim's 50th root | 522,667 | 0.00157 gas + 0.000258 Agency fee = 0.00183 |
| victim: the reverted 50-seat createAgency | 10,922,821 | 0.0328 |
| **ratio** | **20.9×** | **17.9×** |

The attacker can repeat this on every retry, and each retry costs the victim a canonical root for good.
At gas price 0 (N-6) the squat's Agency fee is 0 (shown in the same test).

- **Test:** `test_B6_OneSeatSquatRevertsAFiftySeatBatch`.
- **Suggested fix:** the same operator decision as N-3. Namespace Agency-minted roots, for example by
  storing `keccak256(agency, root)` as the uniqueness key, or keep a reserved-root list. Operationally,
  use a private relay for batches.

### B7 (Low, a new variant of N-6): at gas price 0 the Agency is a free state-growth faucet

N-6 records the zero quote. What it enables, measured: one transaction writes 50 agents plus a parent with
an 8 KiB label, **19,048,557 gas of permanent state, for 0 wei of fee.** Each agent is a full ERC-721
with payload storage. There is no per-account or per-block limit.

- **Where it is reachable:** wherever the effective `tx.gasprice` can be 0: a chain or rollup with a zero
  base fee, a permissioned chain, or a builder's own zero-price bundle where the protocol allows it. On
  Ethereum L1 and Base, `tx.gasprice ≥ basefee > 0`, so the fee is never exactly 0. It is only tiny (see
  the table below).
- **Test:** `test_B7_ZeroGasPriceMintsFiftyAgentsForNothing`.
- **Suggested fix:** the one Fee.sol already names. Wrap both fee terms in `Fee.atLeast(…, minWei)` with a
  per-chain floor set at deploy (an immutable, so create3d addresses are unaffected).

## Economics under hostility

**What the fee is, in numbers.** Per seat it is 50,159 × gas price wei (310,000 × 0.161803…), and per
agency it is 35,985 × gas price wei on top.

| effective gas price | 1-seat agency fee | 50-seat agency fee | note |
|---|---|---|---|
| 0 | 0 | 0 | N-6 / B7 |
| 0.01 gwei (L2-like) | 8.6e11 wei | 2.54e13 wei (≈ 0.0000254 ETH) | spam is nearly free |
| 3 gwei | 2.58e14 wei | 7.63e15 wei (≈ 0.0076 ETH) | the default in the tests |
| 100 gwei | 8.6e15 wei | 0.254 ETH | |

**Spam (free minting) and its storage cost to the system.** At 0.01 gwei, one million agents cost about
0.25 ETH of fee plus about 3.1 ETH of gas (310k gas × 10⁶ × 0.01 gwei). They write about 310 billion gas
worth of permanent state. At gas price 0 they cost nothing (B7). Neither the iNFT nor the Agency has a rate
limit, and roots are one-shot, so spam also burns content-root namespace.

**Griefing cost vs victim cost.**
- **Root squat on a batch:** 20.9× gas, 17.9× ETH (B6).
- **Grant revival:** no cost to the attacker beyond a round trip (B1).
- **Force-feeding:** pure loss to the attacker (B2).
- **THOT:** pillar-only, so no outside griefing. A pillar can anchor under any author and any known
  parent; that is by design ("we don't enforce same-author lineage").

**MEV extractable from Agency pricing: zero.** `quote()` depends only on two constants and the payer's
own `tx.gasprice`. It has no reserve, curve, oracle or shared state that another transaction can move, so
it cannot be sandwiched or front-run into mispricing. Settlement is exact, as the invariant shows. The only
ordering-sensitive state is root availability (N-3, B6). One second-order effect: in a race for a root,
both sides bid gas price, and since the fee is linear in `tx.gasprice`, the fee recipient takes 16.18% of
the reference cost on top of the gas war.

**Rounding that favours the attacker (dust).** The rounding loss is < seats + 1 wei per agency, always in
the payer's favour (fuzzed at 50,000). It is at most 51 wei per 50-seat agency. A million maximal agencies
lose < 5.1e7 wei (5.1e-11 ETH) in total. `royaltyDue` floors the bps term, but `fixedWei` is the floor
that a low declared price cannot dodge. A royalty with `fixedWei = 0` can be unlocked for 0 by declaring a
price of 0. That is documented ("the only floor a low declared price can't dodge") and is not a new finding.

**An attacker with $1M and a block builder.**
- **Misprice the suite:** they cannot. No price depends on state they can move, and the overflow threshold
  of the fee arithmetic (≈ 2.3e53 wei/gas) is unreachable.
- **Drain it:** they cannot. Royalties are always covered, a sweep is limited to surplus, Agency keeps
  nothing, and every ETH invariant holds at 1,024 × 256.
- **Stall it:**
  - They can squat every canonical root seen in the mempool. At 3 gwei, $1M (about 330 ETH at $3k)
    buys about 180,000 squats, each killing a victim's whole batch (B6). A builder can order every squat
    ahead of its victim for free.
  - Where gas price 0 is reachable, they can grow state without limit for no fee (B7).
  - They cannot pause anything, lock a token they don't own, or brick a token: no user path iterates over
    state another party can grow (see Gas below).

## Gas and size

Under adversarial state (`B_Gas.t.sol`, numbers from `-vv`):

| path | state | gas |
|---|---|---|
| `authorizeUsage` | 1st grant on the token / 502nd grant on the token | 72,504 / 72,475 |
| `transferFrom` (open) | 1 grant / 501 grants on the token | 38,058 / 12,158 (difference = cold vs warm and zero vs non-zero balance slots) |
| `burn` | 1 grant / 501 grants | 18,088 / 18,124 |
| `transferWithSealedKey` | 2,048-byte URI | 163,222 |
| `cloneAgent` | 2,048-byte URI (copies `storageURI`) | 1,702,452 |
| `cloneAgent` | the 302nd clone of the same parent | 1,648,470 |
| `transferWithSealedKey` | after 302 clones | 151,894 |
| `releaseAgent` | from a 50-seat agency / a 1-seat agency | 44,133 / 20,227 |
| `createAgency` | 1 seat + 32 KiB label | 26,309,817 |
| `getAgency` (view) | 32 KiB label | 375,171 |
| `THOT.commit` | parent-chain depth 1 / depth 199 | 165,849 / 165,868 |
| `createAgency` | 50 fat seats | 156,563,624 (B5) |

**No path can exceed a block and brick a token.** Grants, clones and THOT lineage live in mappings and
counters; nothing iterates over them. The two loops in the suite are Agency's, bounded by 50, and they run
only at creation, so the worst case is a creation that cannot be included (B5), never a stuck token. The
largest per-token write is a max-URI clone at about 1.7M gas. The uncapped `label` makes `getAgency`
return arbitrarily large data (a 32 KiB label costs 26.3M gas to write, so about 40 KiB is the practical
ceiling at a 36M block). That burdens readers, not on-chain paths.

**Size.** Runtime sizes, from this build's artifacts:

| contract | runtime | headroom to 24,576 |
|---|---|---|
| iNFT_7857 | 23,128 B | 1,448 B |
| Agency | 14,168 B | 10,408 B |
| THOT_v1 | 5,255 B | 19,321 B |

What fits in the iNFT's 1,448 B: the B1 epoch fix (~100–150 B), the B3 exact-match check (~50 B), and an
`atLeast` floor (B7). The floor belongs in Agency, which has room to spare.

What would push the iNFT over the limit:
- `ERC721Enumerable`, about 2–3 KB. It is the obvious way to get a real `totalSupply`, which this pass had
  to rebuild as minted − burned.
- an EIP-2612/4494-style permit, about 1.5–2 KB.
- moving the royalty policy or `royaltyFor` into the token.
- clearing grants or bonds on burn by iterating.
- a second enforced-royalty mode.

Any of these needs a library split or a facet. The compiler setting (optimizer runs 200, via_ir) is
already the size-friendly one.

## Reproduce

```sh
git checkout hostile/inft4-B           # local branch, never pushed
git clone --quiet --depth 1 --branch v1.16.2 https://github.com/foundry-rs/forge-std shambaluv/lib/forge-std
git clone --quiet --depth 1 --branch v5.0.2 https://github.com/OpenZeppelin/openzeppelin-contracts \
    contracts-evm/deltaverse/lib/openzeppelin-contracts
cd deploy/iNFT4

# whole suite: the 238 baseline plus angle B
forge test

# angle B only (FOUNDRY_TEST narrows the build, which matters on a small machine: via_ir is memory-hungry)
export FOUNDRY_TEST=test/hostile FOUNDRY_SCRIPT=test/hostile

# invariants at 1,024 runs × 256 depth
FOUNDRY_INVARIANT_RUNS=1024 FOUNDRY_INVARIANT_DEPTH=256 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false \
  forge test --match-path test/hostile/B_Invariants.t.sol

# deep campaign
FOUNDRY_INVARIANT_RUNS=DEEP_RUNS FOUNDRY_INVARIANT_DEPTH=DEEP_DEPTH FOUNDRY_INVARIANT_FAIL_ON_REVERT=false \
  forge test --match-path test/hostile/B_Invariants.t.sol

# watch the fuzzer find B1 on its own
B_STRICT_GRANTS=true FOUNDRY_INVARIANT_RUNS=256 FOUNDRY_INVARIANT_DEPTH=128 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false \
  forge test --match-test invariant_B_strict

# findings, gas, and arithmetic at 50,000 fuzz runs (-vv prints the numbers above)
FOUNDRY_FUZZ_RUNS=50000 forge test --no-match-path test/hostile/B_Invariants.t.sol -vv
```

Invariant failures persist in `cache/invariant/` and are replayed first on the next run. Delete that
directory, or set `FOUNDRY_INVARIANT_FAILURE_PERSIST_DIR`, after changing the handler.

## What could not be tested, and why

- **Real block-builder behaviour and zero-price bundles on a live chain.** No live RPC was touched, by rule.
  B7's reachability on a given chain is argued, not executed.
- **L1 data fees on OP-stack chains.** AUDIT.md already notes that `tx.gasprice` excludes them. Forge cannot
  model them.
- **The gas constants on a target chain (B-4).** Everything here was measured in forge's EVM (cancun).
  The B4, B5 and B6 ratios hold on any EVM, but absolute numbers move with gas schedules.
- **THOTCommitmentRegistry interaction under fuzz.** It is deployed nowhere (B-2), so the invariant
  deployment leaves `commitmentRegistry` unset, and the revoke gate is unreachable in the fuzz. A, C and
  FinalPass cover it with unit tests.
- **Identity adapters that are hostile** (re-entering, gas-griefing, lying quotes). The handler uses one
  well-behaved paid adapter. Hostile adapters are the caller's own choice, and that is angle A's call path.
- **`forge` version.** Local forge is 0.3.0 (CI uses stable). Invariant shrinking in 0.3.0 sometimes
  printed one-call "minimal" sequences that do not reproduce. Every finding here was confirmed by a
  hand-written unit test, never by a shrunk sequence alone.
