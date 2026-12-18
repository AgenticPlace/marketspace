# `test/` — the suite's tests

**Added in v4.5.0 (2026-12-15), all passing:**

| suite | tests | what it holds down |
|---|---:|---|
| `THOT_v3.t.sol` | 23 | anchoring, royalty, one move per payment, the φ fee to the wei, refunds, the price named by the buyer |
| `THlNK.t.sol` | 9 | collecting, linking, THOTs inside, every author paid, contents fixed under a buyer |
| `THOTSeal.t.sol` | 8 | key, payment, royalty and token in one transaction |
| `THOT_v3_suite.t.sol` | 1 | with the agent contracts: hold, evolve from, show as an attribute, rent out |
| `hostile/D_ThotV3.t.sol` | 3 | random attack sequences, 600 runs of 300 steps |

`hostile/anvil/D_storm.py` is the load and race test. The results are in AgenticPlace/THOT, `docs/TESTS.md`. What follows
describes the tests up to v4.3.0.

```bash
forge test -vv
forge test --gas-report      # SEAT_GAS_UNITS and MAX_AGENCY_SIZE come from here
```

**Result as of 2026-12-01 (leading-digit φ fee): 349 passed, 0 failed, 0 skipped**: 245 core (below) + 104 hostile (`hostile/`).
(2026-11-28, v4.3.0: 343. 2026-11-27: 238, also at `FOUNDRY_FUZZ_RUNS=4096` and `20000`. 2026-11-02: 185. 2026-09-15: 115. 2026-09-12: 105.)

| suite | tests | what it holds down |
|---|---:|---|
| `iNFT_7857_ported.t.sol` | 58 | the **regression proof** — the template's own suite, unmodified, run against this fork |
| `Fee.t.sol` | 23 | the φ fee by the leading-digit rule (2026-12-01: the operator's 0.0013 and 0.0001 examples, same place → same fee, one place up → ×10), pinned to vectors that already pass elsewhere in the tree |
| `iNFT_7857_open.t.sol` | 15 | the open-mint matrix: the one capability iNFT4 adds |
| `Agency.t.sol` | 15 | bulk creation, quoting, fee routing, identity, bounds |
| `iNFT_7857_royalty.t.sol` | 55 | v4.2 hard-enforced royalty: every escape route from the original and the factory (callbacks, clones, parent sale, sweep, admin), plus invariants that no token moves unpaid and the contract holds exactly what it owes |
| `iNFT_7857_attach.t.sol` | 6 | `attachThotRoot` against the real mindX `THOTCommitmentRegistry` (vendored in `vendor/mindX`): happy path on an open token, registry unset, root unregistered, root revoked, double attach |
| `THOT_v1.t.sol` | 26 | THOT_v1's first dedicated suite (2026-11-27): PILLAR_ROLE gate, commit refusals, idempotency, the parent DAG, rootIndex, the receiver check, ERC-165 |
| `FinalPass.t.sol` | 26 | the 2026-11-27 audit pass: N-1, N-2 (failed first, then fixed), N-3 (open, pinned), and probes of royalty bypass, signatures, fee forwarding, reentrancy and access |
| `DeployGuards.t.sol` | 6 | the deploy script's stage-1 refusals, before any broadcast: empty salt label (audit U14), duplicate labels (U21), and a recorded vanity label with a deployer that is not bankon.eth off 31337/1337 unless `ALLOW_NONVANITY=1` (O1); bankon.eth lands on the recorded vanity addresses; and (N-4, 2026-11-27) a published anvil/hardhat account as any privileged address off a local chain unless `ALLOW_PUBLIC_TEST_KEYS=1` |

`iNFT_7857_bond.t.sol` (11) and `BROBOT_example.t.sol` (4) complete the core count. Since v4.3.0 the attach suite
also holds the C2 consent rule (`test_Attach_C2_RefusesWithoutHolderConsent`), and its fixture has the holder approve
the minter.

## `hostile/` — the red-team pass (2026-11-28)

| suite | tests | what it holds down |
|---|---:|---|
| `A_Findings`, `A_Probes`, `A_7702` | 27 | attacker as user or contract: A1–A8 (fixed ones now assert the fix), callbacks, hostile adapters and receivers, signatures, EIP-7702 |
| `B_Invariants` (+ `handlers/`) | 11 | 10 invariants + the strict grant invariant (`B_STRICT_GRANTS=true`) + `test_B_handlerReachesEveryPath` (anti-vacuity) |
| `B_Findings`, `B_Gas`, `B_FeeFuzz` | 25 | B1–B7, adversarial gas, Fee / quote / royalty arithmetic at 50,000 fuzz runs |
| `C_BlastRadius`, `C_DeployCeremony`, `C_DepsAndChain` | 41 | every privileged key stolen or lost, the deploy ceremony under hostility, malicious dependencies, chain environment |

`anvil/` holds the scripts that run the real deploy script and the A1 drain on anvil, and their logs (pre- and
post-fix). The state of every finding is in [`../RED_TEAM.md`](../RED_TEAM.md). On a small machine, compile in parts:
`forge test --skip 'test/hostile/**'`, then `--match-path 'test/hostile/A_*'` and so on.

## The ported suite is the important one

`iNFT_7857_ported.t.sol` is the template's suite with one line changed — the import path. It is here
so that "we added a capability and changed nothing else" is a **checkable claim** rather than an
assurance. It passes unmodified, including `test_Clone_happyPath_paysFee_emitsEvent`, which is a full
oracle-signed clone of a sealed token: proof that the new `TokenIsOpen` guards refuse open tokens
without narrowing anything that legitimately worked.

It also passes against **OpenZeppelin 5.0.2** here, having been written against 5.6.1 in mindX. That
is evidence the port is real rather than a copy that merely compiles.

## Two traps these tests exist to document

**`tx.gasprice` is zero in forge by default.** The Agency's fee is a function of real gas, so without
`vm.txGasPrice(...)` in `setUp` every fee would be zero and every fee assertion would pass
vacuously — measuring nothing while looking green. `Agency.t.sol` prices gas at 3 gwei.

**`vm.prank` is consumed by the next call, including a getter.** `nft.MINTER_ROLE()` is an external
call; evaluating it inside a pranked statement spends the prank, and the call that follows runs as
the test contract. Both `Agency.t.sol` and `iNFT_7857_open.t.sol` cache the role in a local first.
This is not hypothetical — it broke `iNFT_7857_open.t.sol`'s `setUp` on first run.

## What is asserted about the money

`Agency.t.sol` checks both halves of the fee claim, because either alone is weak:

- the recipient's balance rises by exactly the quoted fee, **and**
- `address(agency).balance == 0` afterwards — the factory keeps nothing.

It also asserts overpayment is refunded (`charged the quote, not what was sent`) and that
`SealedKeyMismatch` fires in **both** directions: a sealed spec with no key hash, and an open spec
smuggling one in.

## Fuzzing

The default profile runs every fuzz test at forge's **256 runs**. Evidence at depth: the whole suite at 4,096 and
20,000 runs (2026-11-27); B's arithmetic fuzz at 50,000 runs; B's invariants at 1024 × 256 before the fixes and
256 × 500 after them (2026-11-28). 256 is a development default, not a security argument.

## What these tests do not prove

They prove the contracts behave as specified against a local EVM. They do not prove anything is
deployed, they do not compare to a chain, and they are **not an audit** — see `AUDIT.md`, which says
so in the same words the house uses for its other suites.
