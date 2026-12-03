# Rehearsals (local anvil only; nothing here is on a public network)

| File | Chain | Signer | What it proves |
|---|---|---|---|
| `31337-bankon-impersonated.json` | anvil 31337 | bankon.eth impersonated (`--unlocked --sender`, no key) | The mainnet shape: default vanity salts land at `0x7857…5d88`, `0x8887…b888` and `0x77AE…9777`. OVERLORD-direct custody. Largest transaction 5.64M gas |
| `296-anvil-throwaway-signer.json` | anvil started with `--chain-id 296` | throwaway keycreator keystore | The testnet runbook `hedera/scripts/deploy-testnet.sh` end to end with every live-chain guard active. Create3d is placed via Nick's proxy, roles are handed to bankon.eth, and stage 7 shows the deployer holds nothing |
| `296-fork-agent-8004-impersonated.json` | anvil **fork of Hedera testnet** via `hedera/scripts/rehearse-fork.sh` (block 43,874,867), 2026-12-03 | agent-8004 impersonated (`--unlocked --sender`, no key) | The real testnet run against real testnet state: agent-8004's real 998.55 HBAR, Nick's proxy as deployed on Hedera. Create3d lands at `0xa5A2…320A` with the Ethereum/Base code hash. All 8 stages pass, **including the ERC-6551 stage**: ERC6551Registry `0xB326…b788`, iNFTAccount `0x9f8D…1678`, a registry read-back predicting iNFT #1's account. 22 transactions, 14.04M gas, largest 7.78M (cap 15M), about 12–25 HBAR. Log: `test/logs/2026-12-03/deploy-dryrun-296-erc6551.log` |

The real Hedera testnet receipt is [`hedera/deployments/296.json`](../296.json) (deployed 2026-12-03, at the addresses the fork rehearsal predicted).
