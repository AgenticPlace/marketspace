# Pre-existing work

Everything below existed before ETHGlobal Agentic Markets (2026-12-03 to 2026-12-10). It was imported verbatim in
commit `3624ad7` (2026-12-02 08:08 UTC), followed by one build-plumbing commit, `86df1ff` (2026-12-03 01:47 UTC, which
is the evening of 2026-12-02 in the team's time zone). The tag **`pre-hackathon`** points at `86df1ff`. Every commit
after that tag is work done during the event, and all of it is new except the two imports listed under
"Pre-existing code imported during the event" below.

The list of what is new, with commits, is in
[docs/project/TRACK_HEDERA_CONTINUITY.md](docs/project/TRACK_HEDERA_CONTINUITY.md). Every statement on this page that
git can show is checked by `python3 -I hedera/scripts/check-continuity.py`.

```bash
git diff pre-hackathon..main          # everything built during the hackathon
git log  pre-hackathon..main --stat   # commit-by-commit
```

| Path in this repo | Origin | Origin commit | What it is |
|---|---|---|---|
| `contracts/inft4/` | DeltaVerse-inft4-final · `deploy/iNFT4` | `1e483d9` (2026-12-01) | iNFT_7857 (ERC-7857 intelligent NFT), THOT_v1/v2 memory commitments, THOTRails, Agency, Fee, iNFTAccount (ERC-6551), ERC6551Registry, iNFTEvolution, tests incl. hostile suites, deploy scripts |
| `contracts/artifacts/create3d/Create3d.json` | same commit · `deploy/artifacts/create3d` | `1e483d9` | published Create3d creation bytecode (must not be recompiled — it fixes the factory address) |
| `contracts/create3d/` | DeltaVerse · `contracts-evm/create3d` | `5adc91d` (2026-07-17) | Create3d deterministic deploy factory (CREATE3), tests |
| `contracts/erc8004-legacy/` | mindX · `daio/contracts/agenticplace/evm` | `2e60dd9` (2026-04-10) | earlier ERC-8004-style Identity/Reputation/Validation registries (reference only) |

Not included: build output, vendored libraries, website index pages.

## Build plumbing changes (pre-hackathon, in the tagged baseline)
- `contracts/lib/openzeppelin-contracts` @ v5.0.2 and `contracts/lib/forge-std` @ v1.16.2 as submodules —
  the same versions the suite was developed against (forge-std commit identical).
- `inft4/foundry.toml`, `create3d/foundry.toml`, `create3d/remappings.txt`: remappings repointed from
  absolute DeltaVerse paths to `../lib`. No Solidity changed.

## Already live before the event
- Create3d factory `0xa5A2581d564248801cc5e06DbB764c99c170320A` on Ethereum, Optimism, Polygon, Arbitrum, Base.
- Nothing from iNFT4 or THOT was deployed on any public chain before the event.
- The AgenticPlace site, [agenticplace.pythai.net](https://agenticplace.pythai.net), was live before the event. Its
  source is in the team's mindX repository and is not in this one.

## On Hedera before the event
Nothing of this project was deployed on Hedera, on testnet or mainnet, before the event. The team's only Hedera work
before the event was source code that had not been deployed:
- `BankonPAIHedera.sol` with its deploy script and six tests, in the team's DeltaVerse repository at commit `93cf215`
  (2026-11-30). It is the BANKON PAI contract plus self-association with a Hedera Token Service token through the
  HIP-719 interface. Its own README records it as "not deployed". It is not imported here, and the hbarPAI contract
  in this repository was written during the event and is a different contract: an adapter that creates a Hedera Token
  Service token and mints and burns it for the bridge.
- Hedera mainnet (chain 295) was added to the DeltaVerse RPC map on the same day.

The agent's account, the ledger topic, the hbarPAI token and every contract this project has on Hedera testnet were
created during the event. `python3 -I hedera/scripts/check-continuity.py --live` reads each creation time from the
mirror node and compares it with the tag.

## Pre-existing work that new code was ported from (the originals are not in this repository)
The code in this repository for the items below was written during the event. The design it follows is older, so it
is listed here.

| New code here | Older work it follows | Where the older work is | Relation |
|---|---|---|---|
| `agent/src/login333.ts`, `agent/src/login333-modules/`, `agent/src/recognition.ts` | login333, the team's wallet sign-in (first commit `70f0ce6`, 2026-11-27; last commit before the event `cca018e`, 2026-11-30) | the team's login333 repository, MIT | Ported from JavaScript (`server/core.mjs`) to TypeScript on the agent's HTTP stack. The Hedera module and the recognition rules are new |
| `vault/agentvault.py`, `vault/agentsign.py`, `vault/signd.py` | the BANKON credential vault package and the signing method of the team's AuthorAgent | a private repository; the package is kept out of git by `vault/.gitignore` and pinned by `vault/PROVENANCE.sha256` | The three files are new and call the older package. The package itself is not published here |
| `uniswap/hook/src/AgentHolderFeeHook.sol` | two draft Uniswap v4 hooks, `GoldenRatioFeeHook.sol` and `BonaFideGateHook.sol`, which did not build on `BaseHook` | the team's x402 repository | The idea of a fee that depends on what the swapper holds. No code was carried over; the hook here is written on OpenZeppelin uniswap-hooks |

## Pre-existing code imported during the event
These files were made before the event, but imported after the `pre-hackathon` tag. Their import is not new work. Every
later change to these paths is new work.

- `bridge/drawbridge/` was imported **byte-exact in its own commit**, `38cb090`: 20 files from the origin, each with its
  hash in `PROVENANCE.sha256`. The same commit adds `IMPORT.md`, `.gitignore`, `PROVENANCE.sha256`, eight lines in this
  file and one test log, and nothing else.
- The site icon files were derived from one pre-existing image by cropping and resizing, so they are not byte-exact
  copies. They arrived in commit `373ed70`, which also carries new work (search and sharing tags on every page).

| Path in this repo | Origin | Origin commit | Imported | What it is |
|---|---|---|---|---|
| `bridge/drawbridge/` | DeltaVerse · `contracts-evm/drawbridge` (bridge files only) | `a26e000` (2026-07-18) | 2026-12-03 | DrawbridgeV2 (LayerZero V2 burn-and-mint with two-phase closure), Troll (golden toll + moat), RoyalT, PAIm, DeterministicBreaker, their tests, deploy scripts, design docs. The CDP modules (vat, abacus, oracle, collateral factory, spring, toll dial, canonical PAI) were left out. See `bridge/drawbridge/IMPORT.md`. Since the import, 51 later commits have changed this folder. `pai_multichain.sol`, the two deploy scripts and the scaffold invariant test are no longer in it: `pai.sol`, `hbar_pai.sol`, `DeployDrawbridge.s.sol` and the new test files took their place. `royalt.sol` was moved out of the bridge to `contracts/royalt/` |
| `www/gfx/fav/` | DeltaVerse · `gfx/chainmarketcap/chainmarketcap-glyph.png` (the chain-link $ mark) | `d127b0b` | 2026-12-05 | the site icon: the operator's own mark, cropped and resized into `favicon.ico`, 32/96 px PNGs, the Apple touch icon and the 192/512 px app icons. It is also in the sharing image `www/gfx/og-drawbridge.png`, which was made during the event |

## Data taken from the operator's earlier work, 2026-12-06

`www/chains.json` orders its chain list with twenty round figures from the operator's ALLCHAIN board data (DeltaVerse `deploy/chain-marketcap.json`). The figures only order the list and are never shown. The connector `www/ap-chains.js` and the page `www/mint.html` are new, written during the event; the chain list itself is read live from chainid.network.

## New contracts beside the imported iNFT suite, 2026-12-06

`contracts/inft4/src/iNFTAttributes.sol` and `contracts/inft4/src/dNFTEvolution.sol` were written during the event and sit in the imported folder. No imported source file was edited: `check-continuity.py` fails on any edit to a baseline source and lists added files separately.
