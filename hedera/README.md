<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/hedera-logo-white.svg">
    <img src="brand/hedera-logo-black.svg" alt="Hedera" width="240">
  </picture>
</p>

# Hedera contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#hedera](https://ethglobal.com/events/agenticmarkets/prizes#hedera) · Tracks entered: **Most Profitable Agent**, **Smartest DeFi Agent**, **Built on Hedera** (Continuity)

## What we are building on Hedera
1. **Contracts on Hedera EVM** (testnet 296, then mainnet 295), placed deterministically through Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`:
   ERC-6551 registry → `iNFT_7857` → THOT → Agency. Addresses are recorded in `deployments/<chainId>.json`.
2. **An agent with its own account that earns and spends.**
   - Earns: sells `/research` and `/signal` behind **x402**, settled in HBAR through the **Blocky402** facilitator (`hedera:testnet`, scheme `exact`). `payTo` is the agent's ERC-6551 account.
   - Spends: pays other agents' x402 endpoints and its own inference from an ECDSA runtime account that draws a capped allowance from the ERC-6551 account (`iNFTAccount.setModuleEthAllowance`).
3. **Books on HCS.** One Consensus Service topic per agent. Each message records tx id, counterparty, amount in tinybars, kind, and the THOT commitment hash. Anyone can audit it on the mirror node.
4. **A guarded DeFi decision.** The agent chooses a SaucerSwap action with the Hedera Agent Kit, executes it within its module grant, and logs its reasoning to HCS. Out-of-policy calls revert on-chain (`NotPermitted`, `EthAllowanceExceeded`).
5. **Identity.** Registered in the official ERC-8004 Identity registry on Hedera testnet `0x8004A818BFB912233c491871b3d84c89A494BD9e`, bound to the iNFT with `bindAgentId`.

## Layout (filled in as it is built)
| Path | Contents |
|---|---|
| [`deployments/`](deployments/) | Addresses and tx hashes per chain, with HashScan links. [`rehearsals/`](deployments/rehearsals/) holds the anvil receipts |
| `agent/` | Runtime: Hedera Agent Kit, x402 server and client, HCS ledger writer (planned) |
| [`scripts/deploy-testnet.sh`](scripts/deploy-testnet.sh) | Places Create3d if needed, then deploys iNFT_7857, THOT_v1 and Agency, signed by the agent keystore, with every role handed to bankon.eth |

## Who signs
| Network | Signer |
|---|---|
| Hedera testnet | The agent's own key `agent-8004`, from an encrypted keystore (`keycreator/`). The oracle is a separate key, `0x0AC1E4f9…3cf1` |
| Hedera mainnet | **bankon.eth** (`0x10f7…D169`), signed by the operator. The vanity addresses are `0x7857…5d88` (iNFT_7857), `0x8887…b888` (THOT_v1) and `0x77AE…9777` (Agency) |

## Tested so far
| Check | Result |
|---|---|
| Create3d placed via Nick's proxy (anvil) | Canonical `0xa5A2…320A`, 305,124 gas |
| Mainnet-shape deploy as bankon.eth (anvil, impersonated) | 8/8 stages. Largest transaction 5.64M gas, under Hedera's 15M cap |
| Testnet runbook on anvil `--chain-id 296` | 8/8. Roles handed to bankon.eth; deployer holds nothing |
| iNFT4 unit tests, one file at a time | All passing so far |

## Technology
[Hedera Smart Contract Service](https://docs.hedera.com/hedera/core-concepts/smart-contracts) · [Consensus Service](https://docs.hedera.com/hedera/sdks-and-apis/sdks/consensus-service) · [Mirror Node REST](https://docs.hedera.com/hedera/sdks-and-apis/rest-api) · [Hashio JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay) · [HashScan](https://hashscan.io) · [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js) · [Hiero SDK](https://github.com/hiero-ledger) · [x402](https://github.com/x402-foundation/x402) (`@x402/hedera`) · [Blocky402](https://blocky402.com) · [SaucerSwap plugin](https://github.com/blockydevs/hedera-agent-kit-saucer-swap-plugin) · [Foundry](https://getfoundry.sh) · [Sourcify](https://sourcify.dev)

## Hedera facts this design depends on
Each one is sourced in [docs/HEDERA_DEPLOY.md](../docs/HEDERA_DEPLOY.md) and [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).
- `msg.value` is in **tinybars** (1 HBAR = 10^8); the JSON-RPC relay uses weibars (1 tinybar = 10^10 weibar).
- A native HBAR transfer to a contract credits its balance without running `receive()`.
- Use ECDSA keys. Contract creation is capped near 24 KB; the gas limit is 15M per transaction.
- Nick's CREATE2 factory is present on 295 and 296, so Create3d addresses match other EVM chains.

## Prior Hedera work (Continuity)
`BankonPAIHedera.sol` (HTS via HIP-719) and the CCIP drawbridge between Base Sepolia and Hedera testnet predate the event. They live in the operator's DeltaVerse repository and are not imported here. What is new for this event is listed in [PREEXISTING.md](../PREEXISTING.md).

## Requirement checklist
- [ ] Agent account earns at least one payment from a third party (the builder's own wallets don't count)
- [ ] Agent pays for at least one of its own inputs
- [ ] Revenue and cost ledger for the demo period, on HashScan and HCS
- [ ] AI decides and executes at least one DeFi action, with decision logic in this README
- [ ] Video of 5 minutes or less showing earn, spend and the DeFi decision

## Logo
The Hedera™ logo above is the official primary logo, copied unaltered from [brand.hedera.com](https://brand.hedera.com/) (`brand/`). It is used under Hedera's brand guidelines to show that this contribution runs on Hedera. It does not imply endorsement. See [BRANDING.md](../BRANDING.md).
