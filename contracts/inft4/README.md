# iNFT4 — the deployable suite

The intelligent NFT, THOT, and the modular extensions, in one Foundry project with a deploy
ceremony that ends in the OVERLORD's hands.

```bash
forge build
forge test -vv          # v4.4.0: 522 passed, 0 failed (2026-12-09). v4.5.0 adds 44, all passing. On a machine with under 8 GB, run by --match-path groups
forge test --gas-report # where SEAT_GAS_UNITS and MAX_AGENCY_SIZE come from
```

## Why "4"

| folder | what it is |
|---|---|
| `mindX daio/contracts/inft/` | the **frozen template**. Untouched, still green, the regression baseline. |
| `mindX daio/contracts/iNFT2/` | the iteration that added the honest open mint. |
| `iNFT3` | proposed, never built. The number is skipped rather than reused. |
| **`deploy/iNFT4/`** (here) | the first one that carries **THOT and the extensions**, not the token alone. |

**The rule for what earns a new folder:** a change to a deployed ABI, storage layout, or security
invariant. NatSpec, comments, test helpers and new `pure`/`view` functions are edits in place. Once
an address holds bytecode, its ABI and storage are a promise to everything that already calls it; a
folder is how that promise stays readable.

## The file map — every `.sol` has a `.md`

```
src/iNFT_7857.sol   · .md    the intelligent NFT + the open (unsealed) mint path
src/THOT_v3.sol     · .md    a fixed reference to data, locked until its royalty is paid; THlNK.sol collects and links them
src/THOT_v1.sol     · .md    the earlier memory anchor, on Hedera testnet only
src/THOTSeal.sol             the encrypted private field of a THOT, sold with its key; not on the mainnet list
src/Fee.sol         · .md    the BANKON φ/10 fee — every fee formula, nothing else
src/Agency.sol      · .md    bulk agent creation: one parent token that OWNS N agents
src/interfaces/
  ITHOTCommitmentRegistry.sol · .md   the substrate the iNFT consults for roots and revocation
  IIdentityAdapter.sol        · .md   optional BANKON identity, attached at mint
  IRoyaltyPolicy.sol          · .md   the slot a royalty implementation drops into
script/DeployOps.sol     · .md    the eight deploy stages, reusable
script/DeployINFT4.s.sol · .md    the suite deploy + OVERLORD handoff
test/*.t.sol             · test/README.md   418 core tests
test/hostile/            · A/B/C_REPORT.md  104 red-team tests (anvil scripts + logs in anvil/)
foundry.toml   AUDIT.md   RED_TEAM.md   CARRIED_FORWARD.md   audit.json   OVERLORD_HANDOFF.md   DEPLOY.md   CHANGELOG.md
```

## What this suite actually does

**An intelligence can be minted honestly whether or not it is sealed.** The template requires a
non-zero `sealedKeyHash`, which is impossible for an agent whose whole value is that anyone can read
it. `mintOpenAgent` writes a zero hash and sets `openMint`, so the chain states the truth instead of
carrying a fabricated key hash. Both sealed-key doors — `transferWithSealedKey` and `cloneAgent` —
refuse open tokens, so nothing can quietly convert one into a sealed one.

**A participant can buy a whole agency in one transaction.** `Agency.createAgency` mints N agents,
optionally gives each a BANKON identity, and hands the buyer a parent token that owns them. It is
priced by `quote()` **before** anything is signed, overpayment is refunded, and 100% of the fee goes
to bankon.eth — the factory keeps nothing.

**The fee is an addend, not a multiplier.** `fee = place × φ/10` at 18 decimals, where `place` is the cost's
leading digit place (the leading-digit rule: 0.0013 → 0.000161803…), on top of the gas the
participant already pays, because the fee and the gas go to different recipients. See `src/Fee.md`.

**Deployment ends with the deployer holding nothing, and proving it.** Stage 7 fails the run if any
role is still held, even though the contracts deployed successfully.

## Layer doctrine

| layer | responsibility | fee boundary |
|---|---|---|
| **mindX** | the FACTORY — builds and mints | charges nothing |
| **BANKON** | the IDENTITY — subname, vault, TBA | the bankon.eth φ/10 fee, here and nowhere else |
| **AgenticPlace** | the BAZAAR AND THE CATHEDRAL | creator royalty + platform cut |
| **sAGI / Savante** | the DISCIPLINE — read-only review | never mints, never charges, never signs |

Anything charged in two layers is a defect.

## Status — read this before deploying anything

| | |
|---|---|
| version | **v4.4.0** (2026-12-09): fee floor, per-chain gas figures, launch caps, the companions and the THOT commitment registry in the run. See `CHANGELOG.md` |
| tests | **522 passed, 0 failed** (418 core + 104 hostile red-team), 2026-12-09, run in groups by `--match-path` |
| mainnet | armed, not deployed: Base, Ethereum, 0G Aristotle, Hedera. [`deploy/OVERLORD_HANDOFF.md` section 3](../../deploy/OVERLORD_HANDOFF.md) |
| red team | three parallel attackers, 39 findings, every code-fixable one fixed. `RED_TEAM.md` |
| deployer of record | **bankon.eth** `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`. The recorded vanity salts hold for it only; off 31337/1337 any other deployer with those labels is refused unless `ALLOW_NONVANITY=1` |
| custody (`OVERLORD`) | **OVERLORD-direct: bankon.eth deploys and holds every role** (operator decision 2026-10-02; DICTATOR until devolution to a DAIO, docs/GOVERNANCE.md). Run with `OVERLORD` = the deployer; receipt `custody: "overlord-direct"` |
| deploy ceremony | **rehearsed on anvil**: handoff mode 2026-09-14, OVERLORD-direct with v4.1 bytecode 2026-10-02. All eight stages ran — `script/DeployINFT4.md` |
| deployed anywhere public | **no** |
| independently audited | **no** — see `AUDIT.md` and `RED_TEAM.md`, which do not claim to be one |
| largest open risk | **custody**: every privileged power sits on bankon.eth. Multisig + timelock, a cold create3d key, verify after finality (`RED_TEAM.md`, `DEPLOY.md`) |
| `THOTCommitmentRegistry` | **deployed nowhere**, so `attachThotRoot` is unavailable on any live chain |
| transferable vs soulbound | **both, per token** (v4.1, ERC-5192 `bind`); the Agency mints either kind or both. A soulbound token clones only to its holder (v4.3). **dNFT**: `setTokenURI` (ERC-4906). Audit B-3 is closed only by the operator's act |
| hard-enforced royalty | **optional, per token** (v4.2): locked until paid, from the original or the factory. See `src/iNFT_7857.md` |

`dimensions` is `uint256` here, matching the artifact already salted for 0G. The older DeltaVerse
`cognition-inft` source uses `uint32`; the two selectors differ (`0x3eaa48c1` vs `0xbabb11b9`) while
the calldata is byte-identical, so a client on the wrong ABI **passes every dry run and reverts only
on a live broadcast**. Adopting `uint256` removes that divergence rather than creating it.

## Where to start reading

| read | why |
|---|---|
| `src/iNFT_7857.md` | what the open mint changes, and what it deliberately does not |
| `src/Agency.md` | how an agency is priced, and where the money goes |
| `src/Fee.md` | the arithmetic, the ordering rule, and the frozen legacy constant |
| `OVERLORD_HANDOFF.md` | the ceremony, and the post-condition that makes it checkable |
| `AUDIT.md` | what was found, what is open, and what this is not |
| `RED_TEAM.md` | the hostile pass: every finding's state, what a stolen key can do, what a watcher can see |
| `CARRIED_FORWARD.md` | what the live SHAMBA LUV and SCIEN·TIFIC launches taught, mapped onto this ceremony. Rendered with RED_TEAM.md in `pages/overlord-handoff.html` §⑤ and §⑥ |
| `examples/brobot/` | **the example**: BROBOT, the pioneering iNFT, the first mint candidate. It has its persona, metadata and `mintOpenAgent` params, and a rehearsal in `test/BROBOT_example.t.sol`. It is a candidate, not a mint, while `audit.json` is `cleared: false` |
