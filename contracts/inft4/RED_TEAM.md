# iNFT4 — hostile red-team pass (2026-11-27 → 2026-11-28)

**Machine review by the house. It is not an independent audit, and it does not claim to be one.** `audit.json` stays
`cleared: false`. Branch `audit/inft4-final`, local only: the operator keeps it unpushed until the suite is deployed
on chain.

The brief was to attack the suite as if it were live and every participant were hostile, with unlimited time,
capital and MEV. Three agents worked in parallel from `524ee49` (v4.2.2, 238 tests), each on its own branch, each
writing only new tests. The house standard applied throughout: a finding is real only with a passing Foundry PoC
or a recorded anvil run.

| angle | report | tests added | findings |
|---|---|---|---|
| **A** — the attacker as an ordinary user or contract | [`test/hostile/A_REPORT.md`](test/hostile/A_REPORT.md) | 27 | 8 (2 Medium) |
| **B** — stateful invariants and economics | [`test/hostile/B_REPORT.md`](test/hostile/B_REPORT.md) | 36 | 7 (all Low / Info) |
| **C** — privileged keys, operators and the deploy environment | [`test/hostile/C_REPORT.md`](test/hostile/C_REPORT.md) | 41 | 24 (4 High) |

The three reports are the record of what each agent found, written **before** any fix. This page is the state
**after** the fixes, and it supersedes their "suggested fix" sections where the two differ.

## Result

- **v4.3.0** fixes every finding that has a code fix and does not change what the product is. Each finding's PoC
  became a regression test asserting the fix.
- **343 tests, all passing** (`forge test`, 2026-11-28): 239 in the core suites, plus 27 + 36 + 41 hostile.
- **B's 10 invariants plus the strict grant invariant hold** at 256 runs × 500 calls (128,000 calls each). The strict
  one broke on B1 before the fix. The pre-fix campaign ran at 1024 × 256 (262,144 calls each). The deeper
  5000 × 512 campaign did not complete before the session ended, and nothing here claims it.
- **Slither 0.11.6**, solc path (the N-5 fix): no High, no parse errors. iNFT_7857 4 Low, Agency 22 (the earlier
  triage; nothing new), THOT_v1 0.
- **Sizes:** iNFT_7857 **24,076 B** (500 B under EIP-170: the next feature needs a split), Agency 15,059 B,
  THOT_v1 5,255 B.
- **What is left is custody, not code.** In production every privileged power sits on one key, bankon.eth. The
  open High items (C1's freeze, C2b, C15) are what that key can do if it is stolen. Their mitigations are a
  multisig and timelock, cold storage, and verification after finality, written below and in `DEPLOY.md`.

## Every finding, and its state now

States: **fixed** (code changed, regression test) · **mitigated** (the harm is reduced; what remains is named) ·
**open** (unchanged, with the reason) · **custody** (a power of a privileged key; the answer is how the key is held).

### A — attacker as user or contract

| id | sev | finding | state |
|---|---|---|---|
| A1 | Medium | an agency parent sold empty: the seller releases every agent ahead of the buyer's fill, and `agentsOf` / `getAgency().owner` stay stale | **mitigated.** `releaseAgent` reverts `ParentListed` while the parent carries a single-token approval; the record (agents, reverse index, owner) follows every release and sale; `contentsHash(agencyId)` lets a venue assert the contents in the fill transaction. A venue that lists by `setApprovalForAll` is not covered by the approval check and **must** assert `contentsHash` |
| A2 | Low | a usage grant revives when the token returns to its grantor (bypass of N-2) | **fixed.** Grants are bound to an ownership epoch, bumped on every change of owner |
| A3 | Medium | a clone made before a censura revocation escapes it for ever (bypass of N-1) | **fixed.** A clone inherits the parent's attached THOT root |
| A4 | Low | `agentId` is not unique; anyone can squat one, and a seller can name the buyer's token for ever | **open.** Uniqueness is a naming decision (and costs bytes the contract does not have); an indexer must key on `(contract, tokenId)`, never on `agentId` alone |
| A5 | Low | a soulbound intelligence sold by clone-to-buyer then burn | **fixed.** A soulbound token clones only to its own holder |
| A6 | Low | a paid royalty clearance spent by the owner instead of the venue that paid it | **fixed.** Only the payer spends a paid clearance; the factory's free delivery has no payer |
| A7 | Info | vault and listing pointers survive a sale | **fixed.** Cleared on every change of owner |
| A8 | Low/Info | the agency creator chooses the royalty policy, which also names the platform's cut | **open, by design.** `royaltyFor` is advisory routing; a venue decides whose policy it honours |

### B — invariants and economics

| id | sev | finding | state |
|---|---|---|---|
| B1 | Low | = A2, found unaided by the strict grant invariant | **fixed** (the invariant now holds) |
| B2 | Info | ETH forced into Agency is stranded | **accepted.** Only the sender's own funds; settlement stays exact |
| B3 | Low | clone overpayment kept; a fee cut before inclusion pocketed | **fixed.** The clone fee must be exact, like `payRoyalty` |
| B4 | Low | the Agency fee ignores the caller's own bytes (≈12.6× rate cut with fat specs) | **mitigated.** The label is capped at 64 bytes. Two 2,048-byte URIs still cost ≈4–6× the gas for the same fee: a pricing decision beside B-4 |
| B5 | Info | 50 fat seats exceed an L1 block | **mitigated** by the label cap; documented. Nothing is bricked: the call simply cannot be included |
| B6 | Low | one-seat squat reverts a whole 50-seat batch (variant of N-3; 17.9× cost ratio) | **open**, with N-3: an operator decision |
| B7 | Low | at gas price 0 the Agency is a free state faucet (variant of N-6) | **open**, with N-6: a minimum-fee decision |

### C — keys, operators, deploy environment

| id | sev | finding | state |
|---|---|---|---|
| C1 | High | pause then renounce freezes every token for ever, burn included | **mitigated.** Burn is no longer pause-gated, so every holder can leave. The freeze of moves is a power of the pauser: **custody** |
| C2 | High | admin + minter (one key) censor chosen sealed tokens: evil registry + non-consensual attach | **fixed (the attach half).** `attachThotRoot` needs the holder's consent. C2b (a registry swap freezes honestly attached tokens) is an admin power: **custody** |
| C15 | High | a stolen deployer key squats the vanity addresses on every chain not yet deployed; the handoff cannot retire it | **custody.** The create3d namespace is the bankon.eth key for ever: cold storage, never 7702-delegated; publish a per-chain (address, chainid, codehash) registry; never tell users "0x7857… on any chain" is the iNFT |
| C14 | High | the N-4 published-key guard lists 10 of hardhat's 20 accounts, and no ganache or low keys | **fixed.** 33 published accounts refused off local chains |
| C13 | Medium | stage 7 and the receipt ignore the oracle, treasury and fee recipient | **fixed.** An oracle on the deployer's or OVERLORD's own key is refused off local chains; the receipt records oracle, treasury and fee recipient |
| C23 | Medium | a dry run writes a "handed-off" receipt | **fixed.** The receipt records `broadcast: true/false` |
| C24 | Medium | a reorg that drops the handoff leaves a stale receipt | **custody / runbook.** Verify on chain after finality (`DEPLOY.md` §8); the receipt is the script's claim, never the chain's |
| C12 | Medium | one-step handoff to an address that cannot sign locks the suite | **open (no handoff under OVERLORD-direct).** Before any later devolution: prove control first (signed message, or a transaction from the target on that chain; check `extcodesize` for a Safe) |
| C3 | Medium | the admin replaces the oracle (unheld key, own key, or dev mode) | **custody** |
| C4 | Medium | stolen oracle + any approved operator moves sealed tokens | **open.** Oracle proofs carry no deadline (an ABI change); the oracle service must rate-limit and log, and a holder should not leave standing approvals on sealed tokens |
| C6 | Medium | the minter attaches a root to any token without consent | **fixed** (same change as C2). C6b (forged provenance, squatted roots by minting) is the N-3 class: **open** |
| C9 | Medium | lost admin + lost oracle freezes sealed tokens; lost Agency admin + reverting fee recipient bricks the Agency | **custody.** Backup keys, a multisig |
| C18 | Medium | the registry's censura key freezes every attached token | **open, now by consent.** A holder agrees to the attach and accepts the registry's censura with it |
| C8 | Medium | a stolen pillar forges memories and claims `rootIndex` first | **open.** THOT_v1 is ported unchanged from mindX; indexing by `(author, root)` is a change for its own folder |
| C5 | Low | treasurer redirects clone fees and keeps overpayment | **mitigated.** Overpayment is impossible (exact fee); redirect is the treasurer's power: **custody** |
| C7 | Low | Agency admin redirects fees or bricks creation | **custody** |
| C17 | Low | a half-finished run cannot be resumed | **open.** `--resume` finishes an interrupted broadcast (DEPLOY.md §7); a run that failed between stages needs the manual recovery named there |
| C16 | Low | `EXPECTED_CHAIN_ID` accepts any chain by default | **fixed.** Required off local chains |
| C19 | Low | a royalty receiver that cannot call `withdrawRoyalty` locks its royalties for ever | **open, documented.** A minter must choose a receiver that can pull |
| C20 | Low | an external royalty policy rewrites `royaltyFor` beneath existing agencies | **open, by design** (advisory) |
| C21 | Low | EIP-7702: a role-holding EOA delegated to unauthenticated code hands its roles to anyone | **custody.** Never 7702-delegate a role key |
| C22 | Low | the seat fee ignores caller-controlled gas; constants hold on Cancun | **open = B-4** |
| C10 | Info | `ORACLE_ROLE` gates nothing; its events mislead watchers | **open, documented.** Watch `OracleUpdated`, not `RoleGranted(ORACLE_ROLE)` |
| C11b | Info | royalty setters emit no event | **fixed.** `DefaultRoyaltyUpdated`, `TokenRoyaltyUpdated` (and `EthSwept`) |

## What a stolen bankon.eth key can still do (after v4.3.0)

**It cannot:** take, transfer or burn a holder's token; change its content root, payload, sealed-key hash, bond or
enforced royalty terms; take royalty balances; attach a THOT root without the holder's consent; stop a holder from
burning.

**It can:**

| power | through | answer |
|---|---|---|
| freeze every move, clone and grant (not burn), permanently if it also renounces | `pause`, `renounceRole` | multisig + timelock on admin and pauser; watch `Paused` |
| make sealed handoffs impossible, or verify nothing | `setOracle` (unheld key, its own key, or 0 = dev mode, N-7) | watch `OracleUpdated`; the oracle is a separate key (kairos-oracle) |
| freeze honestly attached sealed tokens | `setCommitmentRegistry` (C2b) | watch `CommitmentRegistryUpdated` |
| capture or block clone and Agency fees, reprice clones | treasurer, Agency admin | watch `TreasuryUpdated`, `CloneFeeUpdated`, `FeeRecipientUpdated` |
| rewrite ERC-2981 of tokens without enforced terms | `setDefaultRoyalty`, `setTokenRoyalty` | now evented |
| forge THOT memories, squat roots by minting | pillar, minter (C8, C6b, N-3) | mint canonical roots before stage 5 (N-3 rule) |
| deploy any code at the vanity addresses on undeployed chains | the create3d namespace (C15) | cold storage for ever; per-chain codehash registry |

## Monitoring — what a watcher can and cannot see

| gap (C §4) | state |
|---|---|
| `sweepEth` emitted nothing | **fixed** — `EthSwept` |
| royalty setters emitted nothing | **fixed** — `DefaultRoyaltyUpdated`, `TokenRoyaltyUpdated` |
| `ORACLE_ROLE` events say nothing about the real oracle | open — watch `OracleUpdated` |
| `ThotRootAttached` does not name the minter | open — consent is now required, so the holder's approval precedes it on chain |
| `AgentCloned` carries no fee | mitigated — the fee is exact: `cloneFeeWei + fixedWei` at that block |
| dev-mode transfers carry no "unverified" marker | open — alert on `OracleUpdated(_, 0)` |
| a new registry's honesty is invisible from the iNFT | open |
| a vanity squat shows only on its own chain | open — per-chain codehash registry |
| the receipt is not an observation of the chain | mitigated — `broadcast` field; verify after finality |
| a 7702-delegated role holder is invisible | open — operational |

## Source changes (v4.3.0)

| file | change | finding |
|---|---|---|
| `src/iNFT_7857.sol` | `_ownerEpoch` / `_grantEpoch` (appended); bumped in `_update` on change of owner; checked in `_grantIsCurrent` | A2, B1 |
| | `cloneAgent` copies `thotRootOf` to the child (emits `ThotRootAttached`) | A3 |
| | `cloneAgent` refuses a soulbound parent to anyone but its holder | A5 |
| | `_clearedBy` (appended); set in `payRoyalty`, required in `_update` when a paid clearance is spent | A6 |
| | `_update` clears `agenticPlaceFor`, `bankonVaultFor`, `bankonVaultRef` on change of owner | A7 |
| | `cloneAgent` requires `msg.value == cloneFeeWei + fixedWei` | B3, C5 |
| | `_update` pause check skips burns | C1 |
| | `attachThotRoot` requires owner or approved | C2, C6 |
| | events `DefaultRoyaltyUpdated`, `TokenRoyaltyUpdated`, `EthSwept` (emitted before the call) | C11b |
| `src/Agency.sol` | `releaseAgent`: `ParentListed` while single-token approved; removes the agent from the list and the reverse index | A1 |
| | `getAgency` reads the owner live; `_update` keeps `AgencyRecord.owner` current; `contentsHash` | A1 |
| | `MAX_LABEL_LENGTH = 64`, `LabelTooLong` | B4, B5 |
| `script/DeployOps.sol` | `_isPublicTestAccount`: 33 published accounts | C14 |
| `script/DeployINFT4.s.sol` | `EXPECTED_CHAIN_ID` required off local; oracle ≠ deployer / OVERLORD off local; receipt `oracle`, `treasury`, `feeRecipient`, `broadcast` | C16, C13, C23 |

No selector changed. Storage gained appended mappings only. create3d addresses do not depend on bytecode, so the
recorded vanity addresses hold. Runtime hashes changed: F-5's recorded hashes need re-recording at the next
rehearsal. Committed rehearsal receipts predate the new receipt fields.

Behaviour a client must know: the clone fee is exact; attach needs consent; a soulbound token clones only to its
holder; a paid clearance belongs to its payer; `releaseAgent` refuses while the parent is approved; `agentsOf`
shrinks as agents leave; a label is at most 64 bytes.

## Reproduce

```bash
cd deploy/iNFT4
forge test                                                   # 343 passed
B_STRICT_GRANTS=true forge test --match-path 'test/hostile/B_Invariants.t.sol'
FOUNDRY_INVARIANT_RUNS=1024 FOUNDRY_INVARIANT_DEPTH=256 forge test --match-path 'test/hostile/B_Invariants.t.sol'
bash test/hostile/anvil/C_ceremony.sh                        # the real script on anvil --chain-id 8453
bash test/hostile/anvil/a1_parent_drain.sh                   # A1 on anvil (pre-fix record in its .log)
```

On a 6 GB machine compile in parts if solc is killed: `forge test --skip 'test/hostile/**'`, then each
`--match-path 'test/hostile/A_*'` (B_*, C_*). Anvil logs: `C_ceremony.log` (before the fixes),
`C_ceremony_after_fixes.log`, `a1_parent_drain.log` (before the fix).

## Not tested, and why

- native EIP-7702 type-4 transactions (forge/anvil 0.3.0, cancun): modelled with `vm.etch`;
- 0G's real gas schedule and a real-chain reorg: no live RPC, by rule; `anvil_reorg` used;
- zkSync-style CREATE2 chains: reasoned only;
- the deep 5000 × 512 invariant campaign: did not complete.
