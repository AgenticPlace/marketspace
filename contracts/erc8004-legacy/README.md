# erc8004-legacy

An earlier set of ERC-8004-style registries, kept for reference. Nothing in this repository builds, tests or
deploys from this folder, and the agent's live ERC-8004 registration does not use these files.

Origin: mindX `daio/contracts/agenticplace/evm`, commit `2e60dd9` (2026-04-10), imported before the event
(see `PREEXISTING.md` at the repository root).

## What is here

| file | what it is |
|---|---|
| `IdentityRegistryUpgradeable.sol` | an ERC-721 registry of agents behind a UUPS proxy: `register`, `setAgentURI`, `getMetadata`, `setMetadata`, `getAgentWallet`, `setAgentWallet` (EIP-712 signature, with ERC-1271 as a fallback), `unsetAgentWallet` |
| `ReputationRegistryUpgradeable.sol` | feedback on an agent: `giveFeedback`, `revokeFeedback`, `appendResponse`, `readFeedback`, `getSummary` |
| `ValidationRegistryUpgradeable.sol` | validation requests and responses: `validationRequest`, `validationResponse`, `getValidationStatus`, `getSummary` |
| `BonaFide.sol` | an in-house ERC-20 reputation token with clawback, a penalty score and blocking. It is not part of ERC-8004 |
| `MinimalUUPS.sol`, `MinimalUUPSMainnet.sol`, `HardhatMinimalUUPS.sol`, `ERC1967Proxy.sol`, `SingletonFactory.sol` | proxy and factory scaffolding for placing the registries at chosen addresses |
| `deploy.ts`, `hardhat.config.ts`, `package.json` | a Hardhat deploy script and its configuration |
| `testnet-deploy.json` | a record dated 2026-03-28 of two applications on **Algorand** testnet (an agent minter and an agent registry). It does not describe the Solidity files in this folder and it is not an ERC-8004 deployment |

## What it is not

- **It is not the registry agent-8004 is registered in.** agent-8004 holds agentId 222 in the
  `IdentityRegistry` at `0x8004A818BFB912233c491871b3d84c89A494BD9e` on Hedera testnet (chain 296). That
  contract was deployed by others and is used as it stands; the record is `hedera/deployments/296-erc8004.json`
  and the code that talks to it is `agent/src/erc8004.ts`.
- **It does not run as it is.** `package.json` names `test/` and `scripts/` folders that were not imported,
  the dependencies are not installed, and `deploy.ts` and the `deploy:testnet` script name networks
  (localhost, goerli, mainnet) that this project does not use. `hardhat.config.ts` loads a `.env` file; do
  not run it in this repository.
- **It has no tests here**, so nothing in this folder is claimed to work.

## Why it is kept

It is the line between what existed before the event and what was built during it: the Continuity record in
`PREEXISTING.md` lists this folder, and `hedera/scripts/check-continuity.py` compares it with its origin
commit. Do not edit the imported files.
