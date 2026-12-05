# Contracts: roadmap

Written 2026-12-05 (UTC). The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md).

## Where it stands

- **iNFT4** (`inft4/`): deployed and verified on Hedera testnet. agent-8004 owns iNFT #1, bound to ERC-8004 agentId 222.
  Its audit is not cleared; see `inft4/` for the open items before a live network.
- **Create3d** (`create3d/`): the factory at `0xa5A2581d564248801cc5e06DbB764c99c170320A`, which gives each contract
  the same address on every chain.
- **RoyalT** (`royalt/`): the royalty extension for iNFT, moved out of the bridge on 2026-12-05. Not deployed. It imports nothing. The
  crown address must be set before it compiles.
- **ERC-8004, earlier contracts** (`erc8004-legacy/`) and **pinned artifacts** (`artifacts/`): reference only.

## Open

- The agent that reviewed this folder on 2026-12-05 was stopped before it finished. The tests it left were run
  afterwards and pass: Create3d 7 and 13, the ERC-6551 registry 11, RoyalT 17 and 4.
- Its one finding is fixed: RoyalT could not collect a royalty that an iNFT enforces. `collect(source)` now does.
- Finish the review: each README against its code and tests.

## Waiting on the operator

- iNFT4 on a live network: the audit items, then bankon.eth's own signature. Claude never holds that key.
