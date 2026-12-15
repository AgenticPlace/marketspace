# iNFT4 — audit package

Staged 2026-09-12; final pre-production pass 2026-11-27; **hostile red-team pass 2026-11-28 (v4.3.0)**, recorded
in full in [`RED_TEAM.md`](RED_TEAM.md). Everything a reviewer needs, in one place: what ships, every test, what was
found, and what is still open.

## Status — read this first

**Nothing here is deployed, and none of it is independently audited.** That is the one remaining
gate, and it is not something the authors can tick.

As of 2026-12-09 (v4.4.0): **522 tests, all passing** (418 core, 104 hostile), run in groups by `--match-path`.
**v4.5.0 (2026-12-15) puts THOT_v3 and THlNK in the run in place of THOT_v1. They have their own tests and no outside
audit; results are in AgenticPlace/THOT `docs/TESTS.md`. K-1 is closed by it. The text below describes v4.4.0.**

v4.4.0 changes the Agency and the deploy run only; `iNFT_7857` and `THOT_v1` are byte for byte v4.3.0. It closes N-3
(by deploy order), N-6 (fee floor) and B-4 (per-chain gas figures), wires the THOT commitment registry (B-2, on
forks), adds launch caps, and brings the five companions into the run with a first findings pass (K-1 to K-6,
`audit.json` `companions_2026_12_09`; K-1 is a decision: `iNFTEvolution` cannot cite a THOT_v1 memory). The mainnet
preparation is in [`deploy/OVERLORD_HANDOFF.md`, section 3](../../deploy/OVERLORD_HANDOFF.md). B1 is unchanged. What
follows is the v4.3.0 record.

As of 2026-11-28 (v4.3.0): **343 tests, all passing** (`forge test`): the 239 core tests below plus 104 hostile
tests from the red-team pass. B's 11 invariant properties (the strict grant invariant included) hold at 128,000
calls each. See [`RED_TEAM.md`](RED_TEAM.md).

| | tests that hold it down (2026-11-27, core) | verdict |
|---|---|---|
| `iNFT_7857` | ported 58 · open 15 · bond 11 · royalty 55 · attach 5 · BROBOT 4 · final pass 26 (shared with Agency) | engineering-complete, **unaudited** |
| `THOT_v1` | **26, its first dedicated suite** (`test/THOT_v1.t.sol`) | ported unchanged, **unaudited** |
| `Agency` | 15 + the Agency cases in royalty and final pass | **unaudited** |
| `Fee` (library) | 17 (3 fuzz) | arithmetic pinned to existing house vectors |
| deploy scripts | `DeployGuards.t.sol` 6 | guards tested before any broadcast |

Runtime sizes after the red-team fixes (`forge build --sizes`, 2026-11-28, v4.3.0): iNFT_7857 **24,076 B** (500 B
under the EIP-170 limit: the next feature will not fit without a split), Agency 15,059 B, THOT_v1 5,255 B. After the
final pass (2026-11-27): 23,128 / 14,168 / 5,255 B. The 2026-09-12 figures (18,865 / 5,255 / 10,235 B) predate v4.1
and v4.2.

## The standard being claimed

cypherpunk2048 — **audited by compiling and executing, never by reading alone.** Every finding below
was written as a failing test before it was called fixed. That is the only claim being made.

**A machine reading its own house's code is not an independent audit and this document does not
claim to be one.** The same sentence appears on the liq-locker package for the same reason.

## Hostile red-team pass — 2026-11-28 (v4.3.0)

Three parallel attackers on `524ee49`: **A** the user or contract (8 findings), **B** stateful invariants and
economics (7), **C** privileged keys, operators and the deploy environment (24). The full table, the post-fix state
of every finding, the stolen-key matrix and the monitoring gaps are in [`RED_TEAM.md`](RED_TEAM.md); the
agents' own pre-fix reports are `test/hostile/{A,B,C}_REPORT.md`.

- **Fixed in v4.3.0** (each PoC now a regression asserting the fix): A2/B1 grant revival (ownership epoch), A3
  pre-revocation clone (clones inherit the THOT root), A5 soulbound sold by clone, A6 clearance spent by the wrong
  party, A7 stale pointers, B3/C5 clone overpayment (exact fee), C2/C6 attach without consent, C11b silent royalty
  setters, C14 published keys missed by N-4, C13 oracle on the deployer's key, C16 any-chain default, C23 dry-run
  receipt.
- **Mitigated:** A1 the emptied-agency sale (release refused while the parent is approved, accurate records,
  `contentsHash`), C1 the permanent freeze (burn is no longer pause-gated), B4/B5 (64-byte label cap).
- **Open, each with its reason in RED_TEAM.md:** A4, A8, B6 (= N-3), B7 (= N-6), C4, C8, C12, C17, C18, C19, C20,
  C22 (= B-4), C10, and the custody items C2b, C3, C5 redirect, C7, C9, C15, C21, C24.

**Engineering verdict after this pass.** No code finding that the house can fix without changing the product
remains open. What stands between the suite and production is: B-1 (independent audit), B-3 (operator act),
B-2 (registry), B-4 / N-6 (pricing), N-3 (mint-ordering rule), and **custody**: the single bankon.eth key holds
every power in RED_TEAM.md's matrix. A multisig with a timelock on the admin and pauser roles, a cold key for the
create3d namespace, and verification on chain after finality are the mitigations the ceremony now names.

## Final pre-production pass — 2026-11-27

Machine review, by the house, of `main` at `ac99a3a` (v4.2.1), on branch `audit/inft4-final`. **It is not
an independent audit and does not claim to be one.** Same standard: a fixed finding had a Foundry test fail on
the unfixed code first; an open finding has a test that pins the behaviour; N-5 is a tooling finding shown by
execution; anything else is reported as suspected.

**Coverage of v4.2 and v4.2.1 before this pass.** The 2026-09-12 sections below predate both. v4.2 (the
hard-enforced royalty, 55 tests) and v4.1 (the bond) were tested but never reviewed in this file, and
`audit.json` still said 105 tests. v4.2.1 appeared only as the re-measure date in B-4. Both are reviewed
below.

### Tests

| run | result |
|---|---|
| `forge test -vv`, main `ac99a3a`, before this pass | **185 passed**, 0 failed (12 suites) |
| new tests on unfixed code | **4 failed by design**: N-1, N-2 ×2, N-4 (log kept with the pass) |
| `forge test -vv`, after the fixes | **238 passed**, 0 failed (14 suites) |
| `FOUNDRY_FUZZ_RUNS=4096 forge test` | 238 passed; every fuzz test at 4,096 runs |
| `FOUNDRY_FUZZ_RUNS=20000 FOUNDRY_INVARIANT_RUNS=1024 forge test` | 238 passed; 10 fuzz tests at 20,000 runs, 3 invariants at 1,024 runs × 500 calls (512,000 calls each) |

New: `test/THOT_v1.t.sol` (26), `test/FinalPass.t.sol` (26), and in `DeployGuards.t.sol` the N-4 scenarios
plus `test_PublicTestAccounts_AllTenAreKnown` (+1). Toolchain: forge 0.3.0 locally (CI uses stable, 1.9.0
on the last run), solc 0.8.24, via_ir, OZ 5.0.2, forge-std 1.16.2.

### New findings

**N-1 (Medium), closed — `cloneAgent` ignored the THOT revoke gate.** `transferWithSealedKey` refuses a
token whose attached THOT root has been censura-revoked; `cloneAgent`, the other sealed-key door, did not
look. A holder could replicate a revoked intelligence to a new owner under a fresh sealed key, and the
child, which carries no `thotRootOf`, then moved freely. Same class as F-1: a guard on one door, not the
other. Fix: both doors call `_requireThotRootNotRevoked`. Tests: `test_N1_CloneAgent_RefusesARevokedThotRoot`
(failed on main), `test_N1_CloneAgent_UnrevokedAttachedRootStillClones`. Not live anywhere until B-2.

**N-2 (Medium), closed — usage grants survived a sale and a burn.** The source said "Clear all delegations
on transfer — new owner starts clean" and nothing did. A seller could `authorizeUsage` an executor of their
own for a year, sell, and `isUsageAuthorized` kept answering true on the buyer's token; the royalty doesn't
reach usage either. Fix: each grant records the owner it was made under (`_grantOwner`, appended storage).
`isUsageAuthorized` and `getUsageGrant` treat a grant from a previous owner as absent, and `revokeUsage`
clears the record. ABI unchanged. Tests: `test_N2_UsageGrant_DiesWithAChangeOfOwner` and
`test_N2_UsageGrant_DiesOnSealedTransferAndOnBurn` (both failed on main),
`test_N2_OperatorGrant_ValidWhileOwnerUnchanged` (unchanged behaviour). F-3 still stands: the permission
bits are still enforced by nothing.

**N-3 (Medium), open — anyone can squat a canonical `contentRoot` through the Agency.** A content root can
be minted once per deployment, and `Agency` holds `MINTER_ROLE` for anyone who pays its fee. So whoever
learns a canonical root first can mint it into an agency of their own: from a published manifest
(savante's `identity.contentRoot` is public in `cryptoAGI/sagi`) or from the mempool. The canonical mint
then reverts `ContentRootAlreadyMinted` forever on that deployment, and the squatter holds a token that
asserts the canonical root. Test: `test_N3_AgencyLetsAnyoneSquatACanonicalContentRoot`. It passes because
it asserts the squat succeeds. **Not fixed, because every fix is an operator decision.** Operationally,
mint genesis and canonical roots before stage 5 grants the Agency `MINTER_ROLE`, or before a manifest is
published, and use a private relay. In code, namespace Agency-minted roots or keep a reserved-root list.
Either one changes the contract's semantics.

**N-4 (High, deploy path), closed — a stand-in key on a live chain.** The rehearsal runs with anvil
account[0] as deployer and account[1] as the OVERLORD stand-in, and both keys are published. Nothing refused
the same values off a local chain. A live run with the rehearsal's `OVERLORD` would hand every role, the
fee and the treasury to anyone who has read the Foundry docs. Fix: `DeployINFT4._refuseStandIns`. Off
31337/1337 it refuses any of the ten published accounts as deployer, OVERLORD, fee recipient, royalty
receiver, treasury or oracle. Only `ALLOW_PUBLIC_TEST_KEYS=1` overrides it: the variable is read raw and is
off by default, and the receipt records `allow_public_test_keys: true` when it is used. Tests: the N-4
scenarios in `test_Run_refusesEmptyDuplicateAndNonVanityLabels_beforeDeploy` (failed on main) and
`test_PublicTestAccounts_AllTenAreKnown`. The O1 scenario in the same test now sets the override, so it
still reaches the vanity guard it tests.

**N-5 (High, CI), closed in the workflow; not yet run on GitHub — the Slither gate was blind.** Through the
Foundry framework, Slither 0.11.6 cannot resolve this build's AST. The CI log of run 41575070868 shows
`Failed to resolved name for reference id …` and `Missing inheritance` for AccessControl, ERC721Burnable,
ERC721URIStorage, ERC2981 and EIP712. Slither then analysed a model with the inherited bodies missing,
found nothing and exited 0, so the gate was green without having looked. Parsed cleanly, the same code
reports a High that `--fail-high` would have stopped on. This was reproduced locally with forge 0.3.0 as
well. Fix: `.github/workflows/inft4.yml` compiles for Slither with solc 0.8.24 directly, with
`foundry.toml`'s settings, and fails the step if a parse failure ever reappears. Demonstrated by execution,
not by a Foundry test: it is a tooling finding, and no Foundry test can see it.

**N-6 (Low), open — `quote()` is zero at a zero gas price, and Agency applies no floor.** The fee is
`φ/10 × reference gas × tx.gasprice` (since 2026-12-01: `φ/10 ×` the leading digit place of that cost —
see `src/Fee.md`; zero cost is still zero fee). An `eth_call` made at gas price 0, the default in most clients,
quotes 0, and the real transaction then reverts `Underpaid`. On a chain or a bundle where the effective gas
price is 0, an agency costs nothing. `Fee.atLeast` exists for exactly this ("a fee that rounds to nothing
… is a bug that makes the service free"), and Agency doesn't call it. Test:
`test_P_Agency_QuoteAtZeroGasPriceIsZero`. Not fixed: a minimum fee is a pricing decision.

**N-7 (Informational), recorded — the admin can return the deployed contract to dev mode.**
`setOracle(address(0))` brings back "any signature accepted", and the F-7 deploy guard covers only the
constructor argument. Test: `test_P_Access_SetOracleZeroReEntersDevMode`. This is a trust assumption on
the OVERLORD. Changing the dev-mode branch is a security-invariant change the house reserves.

**Suspected or by design, no finding:**
- An OPEN token whose attached THOT root is revoked still moves by `transferFrom`. The revoke gate guards
  the sealed-key doors only. `src/iNFT_7857.md` now says so. Whether open tokens should honour censura is
  an operator question.
- A sealed agent minted through `createAgency` can never leave the agency
  (`test_P_Agency_SealedAgentCannotBeReleased`). This is the same reason `SealedRoyaltyNotDeliverable` exists.
- Any enforced royalty can be bypassed by one paid move into a wrapper contract that is then traded. This
  is inherent to on-token enforcement; `Agency` itself is guarded against being that wrapper.
- `bindBankonVault` will record a sealed-key escrow vault on an OPEN token, which has no key. It is
  metadata only and moves nothing.
- On OP-stack L2s `tx.gasprice` excludes the L1 data fee, so the Agency fee prices L2 execution only.

### Probes that found nothing (kept as regression, `test/FinalPass.t.sol`)

- **Royalty (v4.2):** an approved operator or `setApprovalForAll` operator cannot move an unpaid token by
  `transferFrom` or either `safeTransferFrom`. One payment buys exactly one move, and a self-transfer spends
  it. A stranger cannot pay. The payment must be exact both ways. A sealed enforced token needs the
  payment *and* the handoff. A clone charges the floor and is born locked. `sweepEth` cannot touch
  royalties. Agency delivery is free, then the agent locks and the parent stays frozen until it has been
  released.
- **Signatures:** a used signature is dead once the nonce moves. The high-s malleable twin is refused by
  OZ ECDSA. A signature for chain 31337 is refused after a chain-id change, a signature for one deployment
  is refused by a twin at another address, and a transfer signature cannot authorise a clone (separate
  typehashes).
- **Fee and Agency:** at 4,096 fuzz runs the fee is forwarded exactly and any overpayment refunded exactly,
  and the agency keeps nothing. A fee recipient that re-enters `createAgency` hits the reentrancy guard. An
  owner whose `onERC721Received` tries to move the parent or release an agent is refused both ways.
- **Access:** a renounced admin leaves every role ungrantable. A stranger cannot reach `attachThotRoot`
  through the Agency's `MINTER_ROLE`.
- **Deploy scripts:** create3d addresses depend only on the factory, the deployer and the salt. The three
  recorded labels land on `0x7857…5d88`, `0x8887…b888` and `0x77AE…9777` for bankon.eth (already tested).
  Constructor arguments are read back at stage 5. What is wired: Agency `MINTER_ROLE`, and the optional
  registry. What is deliberately left unwired: `COMMITMENT_REGISTRY` (B-2), the Agency royalty policy, and
  THOT_v1 `PILLAR_ROLE` (granted only to the OVERLORD at stage 6). The comments that called the Agency
  label "unrecorded" were stale and are corrected, since `deploy/agency-salt.json` records it.

### Slither 0.11.6 — every Low, Medium and High, triaged

The tool was run per contract, as CI runs it, but with Low and Medium included and the solc compile path
(N-5). Before the fix: **iNFT_7857** 1 High, 4 Low. **Agency** (which includes the iNFT_7857 results) 2
High, 2 Medium, 19 Low. **THOT_v1**: none. Informational findings (low-level-calls, naming-convention,
cyclomatic-complexity) were read and are not listed.

| detector | where | triage |
|---|---|---|
| arbitrary-send-eth (High) | `iNFT_7857.sweepEth` | **intended.** `TREASURER_ROLE` only, to the role-set treasury, surplus only (`test_P_Royalty_SweepCannotTakeRoyalties`). Inline `slither-disable` with the reason |
| arbitrary-send-eth (High) | `Agency._payFee` | **intended.** `feeRecipient` is set by `AGENCY_ADMIN_ROLE` only. The adapter is the caller's own choice, paid its own quote from the caller's own `msg.value`, under `nonReentrant`. Inline `slither-disable` |
| reentrancy-no-eth (Medium) | `_createAgency` writes `royaltyAgentsHeld` after the mints | **false positive.** The calls go to the immutable iNFT, whose callback into Agency is `pure`. The only attacker code that runs mid-create is the owner's parent callback, after the write (`test_P_Agency_OwnerCallbackCannotMoveParentOrRelease`) |
| uninitialized-local (Medium) | `createAgency.none` | **false positive.** It is deliberately the empty royalty array |
| reentrancy-benign (Low) | `_createAgency` writes `agencyOfAgent` | **false positive**, for the same reason as reentrancy-no-eth |
| calls-loop (Low) ×12 | the mint loop and the identity loop | **intended.** Bounded by `MAX_AGENCY_SIZE` = 50. The callee is the immutable iNFT. The adapter calls are `try`-wrapped, and the adapter is the caller's own |
| missing-zero-check (Low) | `setTreasury`, `setOracle`, `setDefaultRoyaltyPolicy` | **intended.** Zero means "unset" for each one. For `setOracle` that is dev mode (N-7) |
| timestamp (Low) ×3 | `authorizeUsage`, `isUsageAuthorized`; `royaltyFor` | **intended** for expiry. `royaltyFor` is a false positive: it compares an address |

After the fix and the two inline disables, the CI gate (Medium and High, `--fail-high`) reports **0** on
iNFT_7857, **2 Mediums (both false positives above)** on Agency, and **0** on THOT_v1, with no parse errors.
Through the Foundry framework (the old gate) the same contracts report only naming-convention, plus
`locked-ether` (Medium). That `locked-ether` is a **false positive** and an artefact of the broken parse:
`sweepEth` and `withdrawRoyalty` both send ETH.

### Source changes in this pass, every one

| file | change | why |
|---|---|---|
| `src/iNFT_7857.sol` | `cloneAgent` calls `_requireThotRootNotRevoked`; `transferWithSealedKey` uses the same helper | N-1 |
| `src/iNFT_7857.sol` | `_grantOwner` (appended); `authorizeUsage` sets it, `revokeUsage` clears it, `isUsageAuthorized` and `getUsageGrant` honour it; stale comment corrected | N-2 |
| `src/iNFT_7857.sol`, `src/Agency.sol` | `slither-disable-next-line arbitrary-send-eth`, with the reason (comments only; metadata hash moves) | N-5 triage |
| `script/DeployINFT4.s.sol` | `_refuseStandIns` + receipt flag; comments on the Agency label corrected | N-4 |
| `script/DeployOps.sol` | `_isPublicTestAccount` (pure) | N-4 |
| `.github/workflows/inft4.yml` | Slither compiles with solc; a parse failure fails the step | N-5 |

No selector changed. Storage gained one appended mapping. create3d addresses don't depend on bytecode, so
the recorded vanity addresses still hold. Runtime hashes change, so F-5's recorded hashes are superseded
until the next rehearsal.

### Blockers, as of 2026-11-27

| | state | note |
|---|---|---|
| B-1 no independent audit | **open** | This pass and the 2026-11-28 red-team pass are machine reviews by the house. They change nothing here |
| B-2 THOTCommitmentRegistry deployed nowhere | **open** | Still unwired by `DeployINFT4`. N-1 hardens the gate for when it exists |
| B-3 transferable vs soulbound | **open, for humans** | The CHANGELOG records an operator decision of 2026-10-02 ("both", per token, v4.1 bond). Closing B-3 against that record is the operator's act, not this review's |
| B-4 gas constants anvil-only | **open** | `SEAT_GAS_UNITS` 310,000 and `CREATION_GAS_UNITS` 222,400 are unchanged. Still to be measured on the target chain. N-6 sits next to it. C22 (2026-11-28) measured them holding on Cancun for minimal seats; B4/C22 show fat URIs still unpriced |
| B-5 fuzzing at the default | **evidence recorded** | 4,096 runs in this pass; 20,000 fuzz and 1,024 invariant runs: 238 passed; 10 fuzz tests at 20,000 runs, 3 invariants at 1,024 runs × 500 calls (512,000 calls each). The default profile stays at 256 |

**Engineering verdict.** After this pass, two engineering items stand between the suite and production,
apart from the human-owned blockers. **N-3** needs an operator choice, or a mint-ordering rule written into
the ceremony. **B-4** needs a measurement on the target chain. N-6 is a pricing choice next to B-4. N-5's
workflow fix still has to go green on GitHub once, with no parse errors in the log.

## What the 2026-09-12 pass found

**F-1 (High), closed — `cloneAgent` could manufacture a sealed token from an open one.**
`transferWithSealedKey` was guarded against open tokens; `cloneAgent` was not. It derives the
child's key hash from `sealedKey` and writes it into the child's payload, so cloning an open parent
would have minted a **sealed** child asserting a key over the parent's own inspectable content
root — making the transfer guard cosmetic. Closed with a `TokenIsOpen` revert and two tests. The
ported suite's full oracle-signed clone of a *sealed* token still passes, which is what proves the
guard refuses open tokens without narrowing anything legitimate.

This one is worth naming honestly: it was **not** found by the author of the guard. It surfaced from
a one-line review note against a test matrix its author considered complete.

**F-2 (High), mitigated — the `uint32`/`uint256` selector divergence is invisible to dry runs.**
`mintAgent(…uint32…)` is selector `0xbabb11b9`; `…uint256…` is `0x3eaa48c1`. Both types occupy one
32-byte word, so **the calldata is byte-identical** and a client on the wrong ABI passes every dry
run and reverts only on its first live broadcast. `AgentMinted` diverges the same way
(`0x0d880a2b…` vs `0xc7c9f3bf…`), so a receipt parser silently returns nothing for a mint that
landed. iNFT4 standardises on `uint256`, matching the artifact already salted for 0G.

**F-3 (Medium), by design — the permission bitmap is enforced by nothing.**
`authorizeUsage` stores a `uint256 permissions` the chain never reads; `isUsageAuthorized` returns
true on expiry alone. A holder receives a published expectation, never a capability. Never describe
it as a control.

**F-4 (Low), by design — an identity adapter failure is swallowed.** `Agency` wraps
`IIdentityAdapter.attach` in `try/catch` so a registrar outage cannot destroy an otherwise good
agency. The consequence is that a caller must read the `AgentAttached` event to learn whether an
identity actually attached; `bytes32(0)` means it did not.

**F-7 (High), closed in the deploy path — an unset oracle makes the sealed-key handoff decorative.**
`_verifyOracleSignature` returns early when `oracle == address(0)`, accepting any signature, and the
deploy script defaulted `ORACLE` to exactly that while this package's own documentation called it
"legal." Each half was defensible alone; together they meant a deployment following the documented
default had `transferWithSealedKey` and `cloneAgent` succeeding on empty proof bytes. `_isAuthorized`
still restricts *who* can call them, so the exposure is not theft by a stranger — it is that the
attestation the contract calls the heart of its security model verifies nothing. Closed by refusing
an unset oracle off local chains (`ALLOW_UNSET_ORACLE=1` to override deliberately, recorded). The
contract's dev-mode branch is **unchanged**: altering it is a security-invariant change and earns a
new folder, not an edit. Found by composing two files, which is where this class of defect lives.

**F-5 (Informational) — stage 4 cannot assert bytecode equality.** OZ v5's `EIP712` caches
`address(this)` and the chain id in immutables, so a deployed contract always differs from its
artifact. Stage 4 therefore compares length and records `keccak256(code)`. Corollary: `runtimeHash` is
fixed per (build, chain, deployer, salt). Re-run 2026-09-14 on fresh anvils: chain 31337 reproduces
`0xaa5f…c8d3` and a byte-identical receipt; chain 1337 puts `iNFT_7857` at the same address with
`0xfbdc…f2d8`. `THOT_v1` and `Agency` hash the same on both chains. A second run on the same chain is
refused at stage 1 (address occupied), so it records no second hash. That is not nondeterminism.

**F-6 (Informational) — agency fee rounding has a direction.** `agencyFee` rounds once at the end and
is always ≥ `agencyFeePerSeatSum`, by up to `seats − 1` wei. `Agency` uses the per-seat sum
deliberately: it charges exactly what the same agents would have cost minted one at a time, which a
participant can verify for themselves.

## Blockers — none of these are code

**B-1. No independent audit.** The gate the authors cannot tick.

**B-2. `THOTCommitmentRegistry` is deployed nowhere.** `attachThotRoot` is therefore unavailable on
any live chain, and a bundle's on-chain binding stops at the token's `contentRoot`. `DeployINFT4`
leaves it unwired rather than pointing at a plausible address.

**B-3. Transferable vs soulbound is undecided.** Open mint makes an agent plainly transferable by
ordinary `transferFrom`. This is an operator signature.

**B-4. `SEAT_GAS_UNITS` and `CREATION_GAS_UNITS` are measured on anvil only.** (Still open 2026-11-27.) Re-measured 2026-11-03 from real
`createAgency` transactions (`src/Agency.md`). Measure them on the target chain before pricing real agencies; a
stale constant misprices every agency.

**B-5. Fuzzing is at the development default.** 256 runs. Raise it before a mainnet deployment; 256
is not a security argument. (2026-11-27: re-run at 4,096 and 20,000; see the final pass.)

## What a reviewer should attack first

1. `Agency.createAgency` — the loop, the refund path, and whether a hostile `IIdentityAdapter` or
   `feeRecipient` can grief it (both are `call`-based and the adapter is `try`-wrapped, but the fee
   transfer is not).
2. `Agency.releaseAgent` — it moves an agent out of the parent. Confirm a sealed agent cannot leave
   without the sealed-key handoff.
3. The three `TokenIsOpen` guards — is there a **fourth** door? `cloneAgent` was the one that was
   missed.
4. `Fee` at extreme inputs — the overflow boundary is `cost × PHI_WAD` (since 2026-12-01,
   `PHI_WAD × leadingPlace(cost)`: a cost ≥ 1e59 wei), which reverts rather than
   wrapping in 0.8.x, but confirm no caller relies on a silent zero.
