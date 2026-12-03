# Rehearsals (local anvil only; nothing here is on a public network)

| File | Chain | Signer | What it proves |
|---|---|---|---|
| `31337-bankon-impersonated.json` | anvil 31337 | bankon.eth impersonated (`--unlocked --sender`, no key) | The mainnet shape: default vanity salts land at `0x7857…5d88`, `0x8887…b888` and `0x77AE…9777`. OVERLORD-direct custody. Largest transaction 5.64M gas |
| `296-anvil-throwaway-signer.json` | anvil started with `--chain-id 296` | throwaway keycreator keystore | The testnet runbook `hedera/scripts/deploy-testnet.sh` end to end with every live-chain guard active. Create3d is placed via Nick's proxy, roles are handed to bankon.eth, and stage 7 shows the deployer holds nothing |

The real Hedera testnet receipt goes to `hedera/deployments/296.json` once it is deployed.
