# Contracts: roadmap

Written 2026-12-05 (UTC); iNFT4 and BANKON PYTHAI updated 2026-12-15. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md).

## Where it stands

- **iNFT4** (`inft4/`): deployed and verified on Hedera testnet. agent-8004 owns iNFT #1, bound to ERC-8004 agentId 222.
  **v4.5.0 (2026-12-15) is armed for mainnet** on Base, Ethereum, 0G Aristotle and Hedera: ten contracts, with THOT_v3
  and THlNK. In use on Base Sepolia, and rehearsed on copies of all four:
  [deploy/OVERLORD_HANDOFF.md, section 3](../deploy/OVERLORD_HANDOFF.md). Not deployed. No independent audit; signing is
  the OVERLORD's acceptance of that.
- **THOTSeal** (`inft4/src/THOTSeal.sol`): a THOT's encrypted private field, sold with its key. On Base Sepolia. Not on the
  mainnet list until someone is chosen to run its oracle.
- **BANKON PYTHAI** (`bankon-pythai/`): the fixed-supply token, armed for Ethereum only, 25 tests, rehearsed on a copy
  of Ethereum. Not deployed. [Section 4](../deploy/OVERLORD_HANDOFF.md).
- **MASTERMIND** (`mastermind-token/`, name MASTER, symbol MIND): the fixed-supply token, armed for Ethereum only, 24
  tests, rehearsed on a copy of Ethereum. Not deployed. [Section 5](../deploy/OVERLORD_HANDOFF.md).
- **SCIEN·TIFIC** (`scientific/`): live on four chains; armed for Injective, 0G Aristotle, Hedera, Polygon and Avalanche at
  the same address. [Section 6](../deploy/OVERLORD_HANDOFF.md).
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

- iNFT4 and BANKON PYTHAI on a live network: the open decisions listed in the handoff (the outside audit, the
  delegation on Ethereum, the provisional salts, launch values and canonical
  tokens, HBAR for Hedera), then bankon.eth's own signature on the deployer page. Claude never holds that key.
- The Hedera testnet suite is still the earlier Agency and THOT_v1. The present code is on Base Sepolia.
