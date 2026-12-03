# Rehearsals (local anvil only; nothing here is on a public network)

| File | Chain | Signer | What it proves |
|---|---|---|---|
| `31337-bankon-impersonated.json` | anvil 31337 | bankon.eth impersonated (`--unlocked --sender`, no key) | The mainnet shape: default vanity salts land at `0x7857…5d88`, `0x8887…b888` and `0x77AE…9777`. OVERLORD-direct custody. Largest transaction 5.64M gas |
| `296-anvil-throwaway-signer.json` | anvil started with `--chain-id 296` | throwaway keycreator keystore | The testnet runbook `hedera/scripts/deploy-testnet.sh` end to end with every live-chain guard active. Create3d is placed via Nick's proxy, roles are handed to bankon.eth, and stage 7 shows the deployer holds nothing |
| `296-fork-agent8004-impersonated.json` | anvil **fork of Hedera testnet** (Hashio, block 43,873,659), 2026-12-03 | agent-8004 impersonated (`--unlocked --sender`, no key) | The real testnet run, against real testnet state: agent-8004's real 998.55 HBAR, Nick's proxy as deployed on Hedera. Create3d lands at `0xa5A2…320A` with the same code hash as on Ethereum and Base. All 8 stages pass. 19 transactions + the Create3d placement, 11.43M gas in all, largest 7.78M (cap 15M). Cost about 10–20 HBAR. Log: `test/logs/2026-12-03/deploy-dryrun-296.log` |

The real Hedera testnet receipt goes to `hedera/deployments/296.json` once it is deployed.
