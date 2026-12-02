# `DeployOps.sol` — the deploy template, as reusable stages

Every `Deploy*.s.sol` inherits this so each iteration gets the **same procedure** instead of an
ad-hoc one. Modelled on what the live deployments in this constellation actually did — SHAMBA LUV
and SCIEN·TIFIC: predict → fund → deploy → verify → configure → hand off → record — with the two
stages those runs had to do by hand made mandatory here.

## The eight stages

| # | stage | machine-checkable post-condition |
|---|---|---|
| 0 | `stage0Preflight(expectedChainId)` | refuses to run on the wrong chain (`0` accepts any — local only) |
| 1 | `stage1Factory(pk)` · `stage1Predict(deployer, label)` / `stage1Confirm` | the create3d factory is at its canonical address; every address is printed **before** the broadcast, cross-checked against `factory.addressOf`, refused if occupied, and asserted after |
| 2 | `stage2Fund(deployer, minWei)` | balance covers the run |
| 3 | DEPLOY · `stage3Create3d(salt, creationCode)` | the caller's own broadcast, through the create3d factory |
| 4 | `stage4Verify(target, artifact)` | code exists and its **length matches the artifact** |
| 5 | CONFIGURE | the caller's setters, each read back |
| 6 | `stage6Handoff(target, overlord, roles, deployer)` | **grant to OVERLORD, then renounce from deployer — in that order** |
| 7 | `stage7Assert(...)` | ∀ roles: `hasRole(R, deployer) == false` ∧ `hasRole(R, OVERLORD) == true` |
| 8 | `stage8Ledger(...)` | a receipt recording the handoff, not merely the address |

## Stage 1: addresses come from create3d, never from a nonce

`address = f(factory, deployer, salt)` — independent of the deployer's nonce, the bytecode and the
constructor arguments. The first version predicted `computeCreateAddress(deployer, getNonce(deployer))`,
which gives a different address on every chain the deployer has used differently. cypherpunk4096 C1 is
explicit that *a deployment whose address depends on a deployer nonce MUST NOT claim the mark*, so that
prediction is gone.

- **The factory** is `0xa5A2581d564248801cc5e06DbB764c99c170320A` on every chain: CREATE2 through Nick's
  proxy `0x4e59…956C`, salt `keccak256("deltaverse.create3d.v1")`, creation code
  `deploy/artifacts/create3d/Create3d.json`. `stage1Factory` places it from that artifact **on 31337/1337
  only**. On any other chain an absent factory is a refusal: bootstrapping it is its own one-way door
  (`OVERLORD_HANDOFF.md`, door 4) and belongs to `scripts/deploy-create3d.mjs bootstrap`.
- **The salt** is `keccak256(label)`, the `engine/ngn/create2.js` convention, so the labels recorded in
  `deploy/*-salt.json` are used verbatim. Salts are namespaced by `msg.sender`: a recorded vanity address
  holds only for the deployer it was ground for.
- **Two implementations must agree.** `create3dAddress` here and `scripts/deploy-create3d.mjs` compute the
  same thing independently; `stage1Predict` also requires `factory.addressOf` to match before anything is
  signed, and refuses a predicted address that already holds code.
- **Refusals before anything is signed** (`stage1Factory` · `stage1Predict`):

  | condition | refusal |
  |---|---|
  | factory absent, chain not 31337/1337 | `create3d factory absent on this chain` |
  | local `create3dAddress` ≠ `factory.addressOf` | `local create3d arithmetic disagrees with the factory` |
  | predicted address already holds code | `predicted address already occupied` |
  | label is `""` (e.g. `INFT_SALT=` set but empty) — added 2026-09-14, audit U14 | `empty salt label - unset the variable to use the recorded default` |
  | label is a recorded vanity label (`deltaverse.inft7857.pisfuu8j`, `deltaverse.thot.pisd1vol`), deployer is not bankon.eth `0x10f7…D169`, chain not 31337/1337, and `ALLOW_NONVANITY` is not exactly `1` — added 2026-09-14, audit O1 | `recorded vanity salt label with a deployer that is not bankon.eth` |

  `_isPublicTestAccount` (used by `DeployINFT4._refuseStandIns`) lists 33 published accounts since 2026-11-28:
  the "test … junk" mnemonic indices 0-19, ganache's deterministic mnemonic 0-9, and private keys 1-3 (audit C14;
  N-4 had the first ten). `test/hostile/C_DeployCeremony.t.sol` derives each from its source rather than trusting
  the list.

  The vanity guard (`VANITY_DEPLOYER`, `_isRecordedVanityLabel`, `_allowNonVanity`) is only a warning on
  31337/1337, so the anvil rehearsal still runs the default labels with anvil's deployer. It uses the same
  local-chain predicate as `stage1Factory` and the oracle guard, unchanged.

  Duplicate labels across one suite are the caller's check, not this file's: `stage1Predict` sees one label
  at a time. `DeployINFT4.s.sol` refuses them after its three predictions.
- **Constructors must take their admin explicitly.** Through create3d the constructor's `msg.sender` is the
  factory's proxy. `iNFT_7857`, `THOT_v1` and `Agency` all take `admin` as an argument and read no
  `msg.sender` in construction; a contract that did would hand its roles to a proxy nobody controls.

## Stage 6: the order is not stylistic

Grant first, renounce second. Renouncing `DEFAULT_ADMIN_ROLE` before granting it leaves a contract
**nobody can administer** — unrecoverable, on chain, forever. Renouncing is performed by the deployer
itself because AccessControl only lets an account renounce its own role, so this must run inside the
deployer's broadcast.

## Stage 7 is the point of the whole file

A deploy can succeed, a handoff can half-happen, and nothing complains. Here, **a failed
post-condition fails the run even though the contract deployed.**

That matters because in this tree the handoff machinery has been built and rehearsed but **never
executed on mainnet** — every LUV contract still shows the deployer as owner. Stage 7 exists so that
state is impossible to mistake for a finished deployment.

## Stage 4 does not claim bytecode equality, and that is deliberate

It asserts the code is non-empty and that its **length** matches the artifact, then records
`keccak256(code)` for later comparison. It does **not** assert byte equality with the artifact,
because OZ v5's `EIP712` caches `address(this)` and the chain id in **immutables**, which are written
into the deployed code at construction. Any contract with immutables therefore differs from its
artifact by construction, and a naive `code == artifact` check would fail on a perfectly good
deployment — the kind of false alarm that teaches operators to skip the stage.

Corollary a reader should expect: **`runtimeHash` is fixed per (build, chain, deployer, salt)**. The
address baked into the immutables is `f(factory, deployer, salt)`, so it repeats; the chain id does not.
Re-run 2026-09-14 on fresh anvils: chain 31337 gives `iNFT_runtimeHash` `0xaa5f…c8d3` again, chain 1337
gives `0xfbdc…f2d8` at the same address, and `THOT_v1` and `Agency` hash the same on both. A second run
on the same chain yields no second hash, because stage 1 refuses the occupied address. The earlier
wording, *the same source deployed twice yields two different values*, held only for nonce addressing.
None of this is nondeterminism in the source.

## Receipt fields

`stage8Ledger` writes `deployments/<chainId>/<stage>.json`. Two fields carry the weight:

- `handoff_done` — whether stage 6 ran at all.
- `deployer_holds_none` — whether stage 7 *proved* the deployer kept nothing.

`simulatedAtBlock` is named for what it is: a forge script serialises during **simulation**, so it is
the block the run was simulated against (`0` on a fresh anvil), not the inclusion block. The
broadcast log holds that. Naming it `blockNumber` would invite a reader to treat it as proof of when
the transaction landed.

## Env helpers

`_envOr`, `_envAddrOr`, `_envUintOr`, `_flagOn` — each returns a default rather than reverting on an
unset variable, so a local rehearsal needs one env var (`DEPLOYER_PRIVATE_KEY`) and a mainnet run
sets the rest explicitly.

A variable that is **set but empty is not unset**: `_envOr` returns `""`, not the default. That is kept
deliberately (2026-09-14) — an operator who typed `INFT_SALT=` meant something, and silently substituting
the recorded label would hide it; `stage1Predict` refuses the empty label instead. `_flagOn` and
`ALLOW_UNSET_ORACLE` are unaffected: `""` reads as on for `_flagOn` and as not-`1` for the override, as before.
