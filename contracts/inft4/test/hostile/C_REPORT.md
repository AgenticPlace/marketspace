# iNFT4 hostile audit, angle C: privileged keys, operators, deploy environment

> **Post-fix state (2026-11-28):** this report is the record as written, before any fix. v4.3.0 fixed or
> mitigated many of its findings, and their PoC tests now assert the fix. The current state of every finding
> is in [`../../RED_TEAM.md`](../../RED_TEAM.md), which supersedes the "suggested fix" text below.

Branch `hostile/inft4-C`, cut from `audit/inft4-final` at `524ee49` on 2026-11-27. This is a machine review by the
house, so it is **not an independent audit**. The standard is cypherpunk2048: each finding has a Foundry test or a
recorded anvil run behind it. A probe that found nothing stays as `test_C_probe_*` and asserts the safe behaviour.
Nothing in `src/`, `script/` or the existing tests was changed.

- Foundry: `test/hostile/C_Base.t.sol` (fixture), `C_BlastRadius.t.sol` (22), `C_DeployCeremony.t.sol` (10) and
  `C_DepsAndChain.t.sol` (9). That makes **41 tests, all passing**, next to the existing 238.
- Anvil: `test/hostile/anvil/C_ceremony.sh` runs the real `DeployINFT4.s.sol` on anvil with
  `--chain-id 8453`, so the script's live-chain guards are on. The record is `anvil/C_ceremony.log`.
- Fixture: production custody per `OVERLORD_HANDOFF.md`, which is **OVERLORD-direct**. bankon.eth holds every role on
  all three contracts and is also the treasury, the fee recipient and the default royalty receiver. The oracle
  (kairos-oracle) is a separate key, and the Agency holds `MINTER_ROLE`. Every key is vm-made or a published test key.

## Headline

In production, one key, bankon.eth, holds every row of the matrix below. **A thief holding it cannot take, burn,
re-root, re-key or unbind a holder's token, cannot change enforced royalty terms, and cannot take a receiver's
royalty balance.** It can do the following:

- freeze every token on the deployment forever, with no exit, not even burn (C1);
- permanently censor any sealed token it picks (C2, C6);
- make every sealed handoff impossible, or make it verify nothing (C3, N-7);
- capture clone and Agency fees and reprice clones (C5, C7);
- forge THOT memories and provenance (C6b, C8);
- deploy any code at the canonical vanity addresses on every chain where the suite is not yet deployed. The handoff
  cannot retire this power (C15).

The ceremony itself has three ways to report custody that does not exist: C13, C23 and C24. The N-4 stand-in guard
can be bypassed (C14).

## 1. Blast-radius matrix

"Thief" means the key alone. Rows marked *(prod: bankon.eth)* are all the same key under OVERLORD-direct custody.

| key / role | powers | a thief alone can | lost key | rotation / renounce | test(s) |
|---|---|---|---|---|---|
| iNFT `DEFAULT_ADMIN_ROLE` *(prod: bankon.eth)* | grant and revoke every role; `setOracle`, including 0 (dev mode); `setCommitmentRegistry`; `setDefaultRoyalty` and `setTokenRoyalty` (ERC-2981, advisory) | grant itself PAUSER and freeze all forever (C1); swap in an evil registry and censor chosen sealed tokens (C2, C2b); kill or replace the oracle (C3); silently rewrite ERC-2981 for any unenforced token (C11b). **Cannot** move, burn or rewrite a holder's token (probe) | no oracle rotation, no unpause, no registry fix, the Agency's MINTER can never be revoked; with the oracle also lost, sealed tokens are frozen forever (C9) | one-step `grantRole` + `renounceRole`, with no check that the successor can sign (probe, C12) | C1, C2, C2b, C3, C9, C11b, C12, probe_AdminRotation, probe_NoRoleEscalates |
| iNFT `MINTER_ROLE` *(prod: bankon.eth, plus the Agency)* | mint sealed, open or royalty tokens to anyone; `attachThotRoot` on **any** token; `bind()` takes the delivery bond | attach a foreign THOT root to a holder's token with no consent, immutably, so that an unrelated revocation freezes it (C6); forge provenance and squat canonical roots (C6b, the N-3 class); force royalty-locked spam on a victim, which the victim can burn (probe) | nothing stuck | revocable by admin | C6, C6b, probe_MinterSpam |
| iNFT `PAUSER_ROLE` *(prod: bankon.eth)* | `pause` / `unpause`, which gate every `_update`, **including burn** | freeze every transfer, handoff, clone, burn, royalty payment and usage grant, plus all Agency creation (C1) | if paused when lost, the admin must grant a new pauser; if the admin is lost too, frozen forever | revocable by admin | C1 |
| iNFT `TREASURER_ROLE` *(prod: bankon.eth)* | `setTreasury`, `setCloneFee`, `sweepEth` (surplus only) | redirect every clone fee and keep all of any overpayment (C5); block every clone with a reverting treasury or an unpayable fee (C5b). **Cannot** touch royalty balances (probe) | fees go to a dead treasury until the admin grants a new treasurer | revocable by admin | C5, C5b, probe_StolenTreasurer |
| oracle key (`oracle` storage, **not** `ORACLE_ROLE`) *(prod: kairos-oracle)* | the attestation for `transferWithSealedKey` and `cloneAgent` | alone: nothing (probe). With any operator the holder approved (a marketplace), or a malicious seller: move or clone sealed tokens under a key hash that seals nothing (C4) | every sealed handoff and clone stops until the admin calls `setOracle`; permanent if the admin is also lost (C9) | `setOracle` (admin). The oracle renouncing `ORACLE_ROLE` changes nothing (C10) | C4, C9, C10, probe_StolenOracleAlone |
| `ORACLE_ROLE` | **none**: no function checks it | nothing; it only misleads (C10) | n/a | n/a | C10 |
| treasury address *(prod: bankon.eth)* | receives clone fees | n/a (it receives) | fees burned until rotated; if it reverts, every paid clone reverts (C5b) | `setTreasury` | C5b |
| Agency `AGENCY_ADMIN_ROLE` *(prod: bankon.eth)* | `setFeeRecipient`, `setDefaultRoyaltyPolicy`, `pause` | redirect every Agency fee; brick creation with a reverting recipient (C7); point new agencies at a policy it controls (C20). **Cannot** release held agents or mint outside `createAgency` (probe) | with a reverting fee recipient, creation is bricked forever, except at gas price 0 (C9b) | revocable by Agency admin | C7, C9b, C20, probe_StolenAgencyAdmin |
| Agency `DEFAULT_ADMIN_ROLE` *(prod: bankon.eth)* | grants the above | as above | as above | one-step | C9b |
| fee recipient *(prod: bankon.eth)* | receives 100% of Agency fees | n/a | if it starts reverting (e.g. a 7702 delegate without a payable receive), `createAgency` is bricked (C9b, C21) | `setFeeRecipient` | C9b, C21 |
| THOT `DEFAULT_ADMIN_ROLE` *(prod: bankon.eth)* | grants `PILLAR_ROLE` | grants a pillar, see the next row | no new pillars; existing memories are unaffected | one-step | (via C8) |
| THOT `PILLAR_ROLE` *(prod: bankon.eth)* | `commit` a memory for any author, with any chatID and provider | mint forged memories into victims' wallets, and claim `rootIndex[root]` first, permanently (C8) | nothing stuck | revocable | C8 |
| enforced royalty receiver (chosen per token by the minter) | pull its own balance | n/a | if it cannot call `withdrawRoyalty` (a contract without the call, a lost key), every royalty is locked forever and each move adds more; no role can rescue it (C19) | terms are immutable | C19 |
| registry `CENSURA_ROLE` / admin / gate (external, THOTCommitmentRegistry) | revoke and unrevoke; issue roots | freeze every attached sealed token in one call (C18) | revocations become irreversible | registry-side | C18 |
| royalty policy owner (external) | the answers of `Agency.royaltyFor` | rewrite the royalty answer of every agency that recorded the policy, up to 100%, or make it revert (C20) | n/a | n/a | C20 |
| deployer key (bankon.eth as the create3d namespace) | `Create3d.deploy(salt, *)` at f(factory, deployer, salt) on every chain | **after handoff**: put any code at `0x7857…5d88` and `0x8887…b888` on every chain not yet deployed, and deny the genuine deployment there forever (C15) | nothing stuck; it is the theft that cannot be undone | **cannot be retired** | C15 |

**Escalation.** MINTER, PAUSER and TREASURER cannot reach admin. No Agency or THOT role is an iNFT role. The Agency
has no grant path (probe_NoRoleEscalates, probe_StolenAgencyAdmin).

**Two-key collusion that matters:**
- oracle + approved operator (C4);
- MINTER + registry censura: attach a root, then revoke it (C6 + C18);
- admin + MINTER, which is one key in production: an evil registry plus attach (C2).

### What the OVERLORD can still do to a holder's token after handoff, exactly

| can | cannot |
|---|---|
| freeze it indefinitely, burn included (`pause`); permanently, by also renouncing (C1) | transfer it, burn it, or call `setTokenURI` on it (probe) |
| make a sealed token immovable by sealed handoff and clone: bind a THOT root it chooses (MINTER) and point the registry at one that reports it revoked or reverts (C2); or set the oracle to an address nobody holds (C3a) | change its `contentRoot`, payload, sealed-key hash or `openMint` flag |
| turn the oracle proof into a formality: dev mode via `setOracle(0)` (N-7), or its own key (C3b, C3c) | change its bond (soulbound stays soulbound) |
| raise the clone fee without limit, and take all of it plus any overpayment (C5) | change enforced royalty terms, or take royalty balances (probe) |
| rewrite its ERC-2981 answer, silently, if it has no enforced terms (C11b) | revoke a holder's usage grants |
| attach an immutable THOT root to it without consent (C6) | |

The OVERLORD alone cannot take the token. It can trap it, and it can make sealed-key attestations meaningless.

## 2. Findings

Severity is for a live deployment under the OVERLORD-direct custody the docs prescribe.

| id | sev | finding | test / record |
|---|---|---|---|
| C1 | **High** | One key (admin or PAUSER) freezes every token forever: pause, then renounce. Burn is pause-gated too, so a holder cannot even leave | `test_C1_StolenAdmin_PauseThenRenounce_FreezesEveryTokenForever` |
| C2 | **High** | Admin + MINTER (one key in production) censors chosen sealed tokens permanently: an evil registry plus a non-consensual, immutable `attachThotRoot`. C2b: a registry swap freezes tokens that were attached honestly | `test_C2_…`, `test_C2b_…` |
| C15 | **High** | A stolen deployer key places arbitrary code at the canonical vanity addresses on every chain where the suite is not yet live, and blocks the genuine deployment there. The handoff does not reduce this; create3d addresses do not commit to bytecode | `test_C15_StolenDeployerKey_SquatsVanityAddressesWithAnyCodeOnEveryUndeployedChain` |
| C14 | **High** (deploy path) | The N-4 stand-in guard lists 10 of the 20 accounts hardhat publishes, and no other published keys (ganache, private key 1). On anvil `--chain-id 8453`, `OVERLORD=` hardhat #10 completed all eight stages, the receipt carried no override flag, and the published key then paused the suite and made a stranger admin | `test_C14_StandInGuard_MissesPublishedKeys`; anvil scenario 2 |
| C13 | Medium | Stage 7 and the receipt (`deployer_holds_none: true`) ignore the oracle, `ORACLE_ROLE`, the treasury, the fee recipient and the royalty receiver. With `ORACLE=deployer` the "handed-off" deployer still signs every sealed handoff and receives every fee | `test_C13_…`; anvil scenario 3 |
| C23 | Medium | The receipt is written during simulation. A dry run (no `--broadcast`) wrote `handoff_done: true` for addresses with no code, and it would overwrite a real receipt at the same path | anvil scenario 4 |
| C24 | Medium | A reorg that drops stage 6: anvil `anvil_reorg 15` left the deployer as admin and the OVERLORD with nothing, while the receipt still says handed-off. The receipt records no inclusion block and no confirmation depth | anvil scenario 6 |
| C12 | Medium | The handoff to the OVERLORD is one-step with no proof of control. A typo, a Safe that exists only on another chain, or a contract passes stage 7, and the suite is then unadministrable forever | `test_C12_HandoffToAnAddressThatCannotSign_PassesStage7AndLocksTheSuite` |
| C3 | Medium | The admin replaces the oracle at will: an unheld key freezes every sealed handoff; its own key makes the attestation its own; 0 is dev mode (N-7) | `test_C3_…` |
| C4 | Medium | A stolen oracle key plus any approved operator moves and clones sealed tokens under a key hash that seals nothing. Oracle proofs have no expiry | `test_C4_…` |
| C6 | Medium | MINTER binds a THOT root to any token without the holder's consent, and immutably. An unrelated censura revocation then freezes it. C6b: forged provenance and squatted canonical roots | `test_C6_…`, `test_C6b_…` |
| C9 | Medium | Lost admin, then lost oracle: every sealed token is frozen forever, and only burn remains. C9b: lost Agency admin plus a fee recipient that starts reverting bricks the Agency forever | `test_C9_…`, `test_C9b_…` |
| C18 | Medium | The registry's censura key, an external key, freezes every attached sealed token at once | `test_C18_…` |
| C8 | Medium | A stolen pillar forges memories into victims' wallets and permanently claims `rootIndex` for a canonical root (first writer wins) | `test_C8_…` |
| C5 | Low | Treasurer: redirects fees, keeps 100% of any clone overpayment (no refund), censors clones (C5b) | `test_C5_…`, `test_C5b_…` |
| C7 | Low | Agency admin: redirects fees, bricks creation | `test_C7_…` |
| C17 | Low | A half-finished run cannot be resumed: the rerun is refused at stage 1, the deployer holds every role, and no receipt exists | `test_C17_…`; anvil scenario 5 |
| C16 | Low | `EXPECTED_CHAIN_ID` defaults to "any chain", and the live guards key only on chainid 31337/1337 | `test_C16_PreflightAcceptsAnyChainByDefault` |
| C19 | Low | A royalty receiver that cannot pull locks those royalties forever, and every move adds more | `test_C19_…` |
| C20 | Low | An external royalty policy rewrites or breaks `royaltyFor` for existing agencies | `test_C20_…` |
| C21 | Low (operational) | EIP-7702: a role-holding EOA delegated to wallet code with an unauthenticated entry point hands its roles to anyone. A chain_id-0 authorization does this on every chain at once. Modelled with `vm.etch` | `test_C21_7702DelegatedOverlord_AnyoneExercisesItsRoles` |
| C22 | Low (B-4) | The seat fee ignores caller-controlled gas. Measured: 522,030 gas for one minimal seat (reference 532,400 = seat + creation, so the anvil constants hold on Cancun) against **3,267,331 gas (6.3×)** with two 2048-byte strings, at the same fee. The price is the caller's own `tx.gasprice`: a 50-seat agency costs 0.01018 ETH at 4 gwei (the 0G preflight price), 2,543,935 wei at 1 wei, and 0 at 0 (N-6) | `test_C22_…` |
| C10 | Info (monitoring) | `ORACLE_ROLE` gates nothing. `RoleGranted(ORACLE_ROLE)` looks like an oracle change and isn't one, and renouncing it keeps the power | `test_C10_…` |
| C11b | Info (monitoring) | `setTokenRoyalty` and `setDefaultRoyalty` emit no event | `test_C11b_…` |

### Fixes and operational mitigations (suggested, not applied)

- **C1, C2, C3, C9, C12 (key concentration).**
  - Do not run production on OVERLORD-direct custody with a single EOA. Put `DEFAULT_ADMIN_ROLE` behind a multisig and
    a timelock, so a watcher has time to react to `Paused`, `CommitmentRegistryUpdated` and `OracleUpdated`.
  - In code, which is a new folder by the house rule:
    - `AccessControlDefaultAdminRules` (two-step, delayed admin transfer; it also fixes C12);
    - exempt burn from pause, or give pause a maximum duration;
    - require the holder's consent for `attachThotRoot`, or a timelock on `setCommitmentRegistry`;
    - forbid `setOracle(0)` after construction.
- **C12.** Until the code changes, the ceremony should make the OVERLORD prove control before renouncing: a
  signed message from the OVERLORD address, or an `acceptRole` transaction sent from it on the same chain. Never hand
  off to a Safe address without checking `extcodesize` on that chain.
- **C13.**
  - Add `ORACLE_ROLE`, the oracle, the treasury, the fee recipient and the royalty receiver to stage 7: refuse, or
    record, any that equal the deployer.
  - Have `_refuseStandIns` refuse `ORACLE == deployer` off a local chain.
- **C14.**
  - Derive the refused set rather than listing it: refuse any of the first N (e.g. 100) keys of the "test … junk"
    mnemonic, the ganache deterministic accounts, and private keys 1–1000.
  - Better, require an explicit allow-list (`OVERLORD_EXPECTED=`) checked against the receipt.
- **C15.**
  - Treat the bankon.eth key as a perpetual root even after handoff: cold storage, never 7702-delegated.
  - Pre-occupy the salts on every chain you will ever care about, or publish a per-chain registry of
    (address, chainid, runtime codehash) that integrations must check.
  - Never tell users that "0x7857… on any chain" is the iNFT.
- **C23, C24.**
  - Write the receipt only after broadcast: read the broadcast run file, or let a separate stage re-read the chain.
  - Record inclusion blocks and require N confirmations before calling custody final.
  - Never write the canonical receipt from a dry run.
- **C17.** Add a resume mode that skips deployed addresses, verifies their code, and carries on from stage 5. Until
  then, the runbook should name the manual recovery steps.
- **C16.** Make `EXPECTED_CHAIN_ID` mandatory off 31337/1337.
- **C4.** Bind oracle proofs to a deadline. The oracle service should rate-limit and log every attestation.
- **C5.** Refund `msg.value - required` in `cloneAgent`.
- **C8.** Index by (author, root), or let only the original author's pillar claim a root.
- **C19.** Document that enforced royalty receivers must be able to call `withdrawRoyalty`, or allow
  `withdrawRoyaltyFor(receiver)` to push to the receiver.
- **C22.** Price seats by `bytes(storageURI).length + bytes(tokenURI).length`, or measure the constants at max-length
  strings. Apply `Fee.atLeast` (N-6). Measure on 0G (B-4 stays open): the measurement here is Cancun gas on the forge
  EVM. A chain with a different SSTORE or calldata schedule moves the actual cost while the fee stays fixed. On
  OP-stack chains, `tx.gasprice` excludes the L1 data fee.

## 3. Probes that found nothing (kept as regression)

- `probe_HostileFactoryBootstrapIsHarmless`: anyone can bootstrap the factory, and it lands ownerless with identical
  code (anvil scenario 1 too).
- `probe_FrontRunningTheSaltLandsElsewhere`: a copied salt lands in the copier's namespace (anvil scenario 1).
- `probe_LeftoverProxyCannotOverwriteTheTarget`: the CREATE3 proxy stays callable, but it creates at nonce 2+.
- `probe_NoUninitialisedSlotForAFirstCaller`: there are no initializers. Strangers are refused between deploy and
  handoff, and the Agency cannot mint before stage 5.
- `probe_StolenOracleAloneCannotMoveAnyToken`, `probe_StolenTreasurerCannotSweepRoyaltiesOrUserTokens`,
  `probe_StolenAgencyAdminCannotTouchHeldAgentsOrEscalate`, `probe_NoRoleEscalatesWithoutAdmin`,
  `probe_OverlordCannotTakeBurnOrRewriteAHolderToken`, `probe_MinterSpamWithRoyaltyLockIsBurnableByVictim`.
- `probe_AdminRotationIsOneStepAndUnconfirmed`: rotation works. It is recorded because it is unconfirmed.
- `probe_RegistryAbsent_AttachRefused_GateInert` (B-2): with no registry, attach is refused and transfers work.
- `probe_HostileIdentityAdapterOnlyHurtsItsOwnCaller`: the adapter is the caller's own choice, and a failure is
  swallowed.
- `probe_CrossChainAndForkReplayOfOracleProofsRefused`: same create3d address, token id, parties and oracle key on
  chains 1 and 16661. The chain-1 proof is refused on 16661, and a pre-fork proof dies after a chainid change. There
  is no other signed object in the suite: usage grants, royalties and Agency calls carry no signatures.
- `probe_TimestampSkewMovesOnlyAdvisoryState`: only usage expiry (advisory) and `mintedAt` read time.
- **Chain id lie (reasoned, not tested):** a hostile RPC that reports 31337 to switch off the guards gets
  transactions signed for 31337 (EIP-155), which are invalid on the real chain.

## 4. Monitoring gaps

Every role change emits `RoleGranted` / `RoleRevoked`. `Paused`, `OracleUpdated`, `TreasuryUpdated`,
`CloneFeeUpdated`, `CommitmentRegistryUpdated`, `FeeRecipientUpdated`, `RoyaltyPolicyUpdated` and `ThotRootAttached`
exist. The gaps:

1. `sweepEth` emits nothing: ETH leaving the contract is invisible except as a trace.
2. `setDefaultRoyalty` and `setTokenRoyalty` emit nothing (C11b).
3. `ORACLE_ROLE` events do not reflect oracle power, and the real oracle is visible only in `OracleUpdated` (C10).
   A watcher keyed on roles is wrong in both directions.
4. `ThotRootAttached` does not name the attaching minter, and nothing marks that the holder did not consent (C6).
5. `AgentCloned` does not carry the fee paid or the overpayment kept (C5).
6. Transfers made in dev mode (oracle = 0) carry no "unverified" marker. A watcher must track `OracleUpdated(_, 0)`
   itself.
7. The registry's behaviour is not observable from the iNFT. `CommitmentRegistryUpdated` names a new address, but
   whether it is honest has to be judged off-chain (C2).
8. Cross-chain vanity squats (C15) are visible only as `Create3d.Deployed(bankon.eth, salt, …)` on the chain where they
   happen. A watcher has to watch every chain, including chains nobody plans to use.
9. The deploy receipt is not a chain observation (C23, C24). Custody must be confirmed by reading the chain, never
   the JSON.
10. A 7702 delegation of a role holder emits nothing from these contracts. The watcher has to check `extcodesize` of
    role holders and recipients (C21, C9b).

## 5. Could not test

- **Native EIP-7702.** forge and anvil 0.3.0 (Jan 2025) with `evm_version = cancun` run no type-4 transactions, so C21
  is modelled with `vm.etch` of the delegate's code at the EOA.
- **0G's real gas schedule (B-4).** No live RPC was used, by rule. C22 is Cancun gas plus reasoning.
- **A live-chain reorg.** C24 uses `anvil_reorg`.
- **Non-standard CREATE2 chains** (zkSync-type EVMs, where Nick's proxy and CREATE3 derive different addresses).
  Reasoned only: the "one address on every chain" claim does not hold there.

## 6. Reproduce

```
git checkout hostile/inft4-C
git clone --quiet --depth 1 --branch v1.16.2 https://github.com/foundry-rs/forge-std shambaluv/lib/forge-std
git clone --quiet --depth 1 --branch v5.0.2 https://github.com/OpenZeppelin/openzeppelin-contracts contracts-evm/deltaverse/lib/openzeppelin-contracts
cd deploy/iNFT4
forge test                                   # 279 = 238 existing + 41 hostile-C
forge test --match-path 'test/hostile/*' -vv # angle C only; -vv prints the C22 gas figures
bash test/hostile/anvil/C_ceremony.sh 2>&1 | tee test/hostile/anvil/C_ceremony.log
```

The anvil script starts its own anvil on port 8645 with `--chain-id 8453` and uses throwaway keys plus the published
hardhat #10 key. It removes the `deployments/8453/hostile-C*.json` receipts on exit.
