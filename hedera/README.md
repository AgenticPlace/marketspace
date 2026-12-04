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
| [`scripts/deploy-testnet.sh`](scripts/deploy-testnet.sh) | Places Create3d if needed, then deploys iNFT_7857, THOT_v1, Agency, ERC6551Registry and iNFTAccount, signed by the agent keystore, with every role handed to bankon.eth. **Ran live 2026-12-03:** [`deployments/296.json`](deployments/296.json) |
| [`agentdeploy.py`](agentdeploy.py) + [`agentdeploy.json`](agentdeploy.json) | **agent-8004's own deploy lane** on Hedera testnet (below) |
| [`agentmint.py`](agentmint.py) | agent-8004 mints its own iNFT_7857 through Agency, releases it, opens its ERC-6551 account, binds the ERC-8004 agentId (below) |

## agent-8004's deploy lane: `hedera/agentdeploy.py`
After the suite ceremony, the agent puts its own contracts on testnet (an executor, a test token, a fixture) without a ceremony each time, and leaves proof behind. Stdlib Python; it shells out to `cast`/`forge` only.

```bash
python3 -I hedera/agentdeploy.py status                                   # balance, limits, 24 h spend
python3 -I hedera/agentdeploy.py predict --label agenticplace.hedera-testnet.<name>.v1
python3 -I hedera/agentdeploy.py deploy --project contracts/inft4 --contract src/X.sol:X \
        --label agenticplace.hedera-testnet.x.v1 [--sig 'constructor(address)' --arg 0x..]   # dry run
python3 -I hedera/agentdeploy.py deploy ... --broadcast                   # sign, deploy, receipt, proof, Sourcify
python3 -I hedera/agentdeploy.py verify --project P --contract src/X.sol:X --address 0x.. [--args 0x..] [--tx 0x..]
python3 -I hedera/agentdeploy.py verify-receipt deployments/296.json      # every contract of a forge-script receipt
```

| Guard | What it does |
|---|---|
| Network | `eth_chainId` must be 296. There is no flag for another chain; mainnet stays a ceremony with the operator's OK |
| Signer | agent-8004's keystore. Its password goes vault → 0600 temp file → `cast`, then is shredded; never printed or in argv. Keystore address must equal `bankon-vault/agent-8004.address` |
| Addresses | Create3d only (code hash checked), salt label must start with `agenticplace.hedera-testnet.`; the address is printed before signing; occupied or already-listed addresses are refused |
| Limits | `agentdeploy.json`: 8M gas per deploy (Hedera's cap is 15M), 15 HBAR per deploy, 50 HBAR per rolling 24 h (from this lane's receipts), 100 HBAR balance floor. Checked against a fresh estimate. A test override (`AGENTDEPLOY_CONFIG`) can only tighten them |
| Dry run | The default. Nothing is signed without `--broadcast` |
| Proof | After a broadcast: waits for the code (Hashio lags receipts), compares runtime bytes with the artifact, writes `deployments/296-agent/<label>.json`, adds the contract and its Hedera tx id to `testnet/proof.json`, verifies on Sourcify |

**Verification** uses Sourcify's v2 API (`llms-full.txt:75330`), which HashScan reads (`:2864`). The local forge 0.3.0 still calls the retired v1 `/verify` (404), so the lane builds forge's standard JSON input and submits it itself. The live suite is verified: Create3d, THOT_v1, Agency, ERC6551Registry, iNFTAccount **exact match**; iNFT_7857 **match** (runtime and creation bytecode match; Sourcify's recompile did not reproduce the metadata hash although every source hashes as the build recorded).

**Tested:** `test/run/agentdeploy.sh` 17/17 guards against live testnet with no signing and no balance change; a signed `--broadcast` rehearsed on an anvil fork of Hedera testnet (`AGENTDEPLOY_OUT` keeps its receipt out of the repo): `test/logs/2026-12-03/agentdeploy-fork-and-verify.log`.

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
| **Live suite on Hedera testnet** (2026-12-03) | 6 contracts, 22 txs `SUCCESS`, 23.72 HBAR; all 6 source-verified on Sourcify ([`docs/status/TESTNET_PROOF.md`](../docs/status/TESTNET_PROOF.md)) |
| `agentdeploy.py` guards / fork broadcast | 17/17; signed deploy on a fork, runtime matches the artifact |

## Technology
[Hedera Smart Contract Service](https://docs.hedera.com/hedera/core-concepts/smart-contracts) · [Consensus Service](https://docs.hedera.com/hedera/sdks-and-apis/sdks/consensus-service) · [Mirror Node REST](https://docs.hedera.com/hedera/sdks-and-apis/rest-api) · [Hashio JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay) · [HashScan](https://hashscan.io) · [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js) · [Hiero SDK](https://github.com/hiero-ledger) · [x402](https://github.com/x402-foundation/x402) (`@x402/hedera`) · [Blocky402](https://blocky402.com) · [SaucerSwap plugin](https://github.com/blockydevs/hedera-agent-kit-saucer-swap-plugin) · [Foundry](https://getfoundry.sh) · [Sourcify](https://sourcify.dev)

## Hedera facts this design depends on
Each one is sourced in [docs/reference/HEDERA_DEPLOY.md](../docs/reference/HEDERA_DEPLOY.md) and [docs/project/ARCHITECTURE.md](../docs/project/ARCHITECTURE.md).
- `msg.value` is in **tinybars** (1 HBAR = 10^8); the JSON-RPC relay uses weibars (1 tinybar = 10^10 weibar).
- A native HBAR transfer to a contract credits its balance without running `receive()`.
- Use ECDSA keys. Contract creation is capped near 24 KB; the gas limit is 15M per transaction.
- Nick's CREATE2 factory is present on 295 and 296, so Create3d addresses match other EVM chains.

## Prior Hedera work (Continuity)
`BankonPAIHedera.sol` (HTS via HIP-719) and the CCIP drawbridge between Base Sepolia and Hedera testnet predate the event. They live in the operator's DeltaVerse repository and are not imported here. (A different bridge, the LayerZero DrawbridgeV2, was imported and is live on Hedera testnet: [bridge/drawbridge/IMPORT.md](../bridge/drawbridge/IMPORT.md).) What is new for this event is listed in [PREEXISTING.md](../PREEXISTING.md).

## Requirement checklist
- [ ] Agent account earns at least one payment from a third party (the builder's own wallets don't count)
- [ ] Agent pays for at least one of its own inputs
- [ ] Revenue and cost ledger for the demo period, on HashScan and HCS
- [ ] AI decides and executes at least one DeFi action, with decision logic in this README
- [ ] Video of 5 minutes or less showing earn, spend and the DeFi decision

## Logo
The Hedera™ logo above is the official primary logo, copied unaltered from [brand.hedera.com](https://brand.hedera.com/) (`brand/`). It is used under Hedera's brand guidelines to show that this contribution runs on Hedera. It does not imply endorsement. See [BRANDING.md](../docs/project/BRANDING.md).

## agent-8004 mints its own iNFT: `hedera/agentmint.py`
```sh
python3 -I hedera/agentmint.py status
python3 -I hedera/agentmint.py mint               # dry run: spec, fee quote, eth_call simulation, gas, limits
python3 -I hedera/agentmint.py mint --broadcast   # needs the operator's OK
python3 -I hedera/agentmint.py bind --broadcast   # after the ERC-8004 agentId exists; one-shot
```
`Agency.createAgency` (`contracts/inft4/src/Agency.sol:166`) has no role check, and Agency holds MINTER_ROLE, so the agent mints with its own key. It pays the φ fee: 3,236,066 tinybar at today's gas price, sent to bankon.eth, with any overpayment refunded. No bankon.eth signature is needed.
- **The token is OPEN.** Nothing is sealed, and the contract refuses a fabricated key hash.
- **contentRoot** is the keccak of `agent/registration/agent-8004.json`, the same file the IdentityRegistry holds.
- **Steps after the mint:** `releaseAgent` delivers the token to the agent. `ERC6551Registry.createAccount` opens the TBA. Then comes `bindAgentId`.
- **Guards:** the limits and the 296-only check come from `agentdeploy.json` and `agentdeploy.py`. The tool refuses a second mint.
- **Records:** the receipt goes to `hedera/deployments/296-agent-inft.json`, and each tx and the TBA go into `testnet/proof.json`.
- **Dry run:** `test/logs/2026-12-03/agentmint-dryrun.log`.
- **Fork rehearsal:** `test/run/agentmint-fork.sh` runs with `AGENTMINT_FORK=1`, against a local RPC only. The agent is impersonated, so no key is loaded and no chain-296 transaction is signed. Anvil has no tinybar conversion, so fees are in wei there. Result 15/15, in `agentmint-fork.log`.
