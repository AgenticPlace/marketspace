# Contracts: roadmap

Written 2026-12-05 (UTC). The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md).

## Where it stands

- **iNFT4** (`inft4/`): deployed and verified on Hedera testnet. agent-8004 owns iNFT #1, bound to ERC-8004 agentId 222.
  Its audit is not cleared; see `inft4/` for the open items before a live network.
- **Create3d** (`create3d/`): the factory at `0xa5A2581d564248801cc5e06DbB764c99c170320A`, which gives each contract
  the same address on every chain.
- **RoyalT** (`royalt/`): the royalty extension for iNFT, moved out of the bridge on 2026-12-05. Not deployed. The
  crown address must be set before it compiles.
- **ERC-8004, earlier contracts** (`erc8004-legacy/`) and **pinned artifacts** (`artifacts/`): reference only.

## Open

- The agent that reviewed this folder on 2026-12-05 was stopped before it finished. It left READMEs for create3d,
  royalt, erc8004-legacy and artifacts, and new tests (`create3d/test/Create3dCanonical.t.sol`,
  `inft4/test/ERC6551Registry.t.sol`, `royalt/test/`). **None of these tests has been run.** Run each, one file at a
  time, and fix or remove what fails.
- Finish the review: each README against its code and tests.

## Waiting on the operator

- iNFT4 on a live network: the audit items, then bankon.eth's own signature. Claude never holds that key.
