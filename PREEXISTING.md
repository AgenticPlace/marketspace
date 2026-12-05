# Pre-existing work

Everything below existed before ETHGlobal Agentic Markets started (2026-12-03) and was imported on
2026-12-02 in commit `3624ad7` (verbatim) plus one build-plumbing commit, both before the tag
**`pre-hackathon`**. Every commit after that tag is new work done during the event.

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

## Pre-existing code imported during the event
These files were written before the event, but imported after the `pre-hackathon` tag. Each was imported **byte-exact in
its own commit**, with a `PROVENANCE.sha256`, so that commit's diff is not new work. Every later change to these paths is new work.

| Path in this repo | Origin | Origin commit | Imported | What it is |
|---|---|---|---|---|
| `bridge/drawbridge/` | DeltaVerse · `contracts-evm/drawbridge` (bridge files only) | `a26e000` (2026-07-18) | 2026-12-03 | DrawbridgeV2 (LayerZero V2 burn-and-mint with two-phase closure), Troll (golden toll + moat), RoyalT, PAIm, DeterministicBreaker, their tests, deploy scripts, design docs. The CDP modules (vat, abacus, oracle, collateral factory, spring, toll dial, canonical PAI) were left out. See `bridge/drawbridge/IMPORT.md` |
| `www/gfx/fav/` | DeltaVerse · `gfx/chainmarketcap/chainmarketcap-glyph.png` (the chain-link $ mark) | `d127b0b` | 2026-12-05 | the site icon: the operator's own mark, cropped and resized into `favicon.ico`, 32/96 px PNGs, the Apple touch icon and the 192/512 px app icons. It is also in the sharing image `www/gfx/og-drawbridge.png`, which was made during the event |
