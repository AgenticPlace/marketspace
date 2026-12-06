<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/hedera-logo-white.svg">
    <img src="brand/hedera-logo-black.svg" alt="Hedera" width="240">
  </picture>
</p>

# Hedera contribution

> Prize pool: [ethglobal.com/events/agenticmarkets/prizes#hedera](https://ethglobal.com/events/agenticmarkets/prizes#hedera) · Tracks entered: **Most Profitable Agent**, **Smartest DeFi Agent**, **Built on Hedera** (Continuity)

## What is on Hedera
1. **Contracts on Hedera EVM** (testnet 296 today; mainnet 295 is not deployed), placed deterministically through Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`:
   iNFT_7857, THOT_v1, Agency, ERC6551Registry and iNFTAccount. Addresses and transactions are recorded in `deployments/<chainId>.json`.
2. **An agent with its own account that earns and spends.**
   - Earns: it sells `/research` and `/signal` behind **x402**, settled in HBAR through the **Blocky402** facilitator (`hedera:testnet`, scheme `exact`). `payTo` is the agent's own Hedera account, `0.0.11711769` (`agent/src/rails.ts:45`). A second rail takes USDC on Base Sepolia.
   - Spends: a separate keyed process, `signerd`, holds the agent's ECDSA key and signs only inside the caps of `agent/policy.json`. It pays other agents' x402 endpoints and the agent's own Hedera fees. An owner can fund the agent through a native HBAR allowance, which `signerd` draws within its own limits (`agent/src/allowance.ts`); granting it is an open operator step (ROADMAP 2.7).
   - The agent also owns iNFT_7857 #1 and that token's ERC-6551 account (below). The account is the agent's identity anchor: ENSIP-28 consent is signed through its ERC-1271. Payments do not pass through it.
3. **Books on HCS.** One Consensus Service topic per agent, [`0.0.11711903`](https://hashscan.io/testnet/topic/0.0.11711903). Each line records the kind, the rail, the amount in tinybars, the counterparty, the transaction id and, for a sale, the THOT commitment hash (`agent/src/server.ts:58`). The topic has no admin key, so nobody can delete it. Anyone can read it on the [mirror node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11711903/messages).
4. **A guarded DeFi decision.** A rule without a key (`agent/src/defi.ts`) decides when to turn hbarPAI into HBAR on SaucerSwap V2: hold while HBAR is at or above a floor, otherwise swap toward a target, sized from a live quote. The swap is a request to `signerd`, which quotes again for itself, sets the minimum output, approves the exact amount and may refuse. The reasoning is written to the HCS topic. The Hedera Agent Kit and its SaucerSwap plugin were read as references ([bridge/SAUCERSWAP.md](../bridge/SAUCERSWAP.md)); the swap path is the project's own code.
5. **Identity.** Registered in the official ERC-8004 Identity registry on Hedera testnet, `0x8004A818BFB912233c491871b3d84c89A494BD9e`, as **agentId 222**, and bound to the iNFT with `bindAgentId`.

## Live on Hedera testnet
Read from the mirror node and the JSON-RPC relay on 2026-12-05 by [`scripts/check-deployments.py`](scripts/check-deployments.py), 84 checks, none failing. HashScan links take a Hedera id or an EVM address.

| What | Hedera id | EVM address | Record |
|---|---|---|---|
| agent-8004, the agent's account (ECDSA key) | [`0.0.11711769`](https://hashscan.io/testnet/account/0.0.11711769) | `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` | [HEDERA_DEPLOY.md §0.1](../docs/reference/HEDERA_DEPLOY.md) |
| The agent's ledger topic | [`0.0.11711903`](https://hashscan.io/testnet/topic/0.0.11711903) | | 3 lines: one fee, two swaps |
| Create3d | [`0.0.11718620`](https://hashscan.io/testnet/contract/0.0.11718620) | `0xa5A2581d564248801cc5e06DbB764c99c170320A` | [`296.json`](deployments/296.json) |
| iNFT_7857 | [`0.0.11718625`](https://hashscan.io/testnet/contract/0.0.11718625) | `0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953` | [`296.json`](deployments/296.json) |
| THOT_v1 | [`0.0.11718627`](https://hashscan.io/testnet/contract/0.0.11718627) | `0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6` | [`296.json`](deployments/296.json) |
| Agency | [`0.0.11718629`](https://hashscan.io/testnet/contract/0.0.11718629) | `0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD` | [`296.json`](deployments/296.json) |
| ERC6551Registry | [`0.0.11718632`](https://hashscan.io/testnet/contract/0.0.11718632) | `0xB326b72FCC6C241A80DB92B67DBe361E4858b788` | [`296.json`](deployments/296.json) |
| iNFTAccount (implementation) | [`0.0.11718634`](https://hashscan.io/testnet/contract/0.0.11718634) | `0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678` | [`296.json`](deployments/296.json) |
| ERC-8004 identity, agentId 222 | | registry `0x8004A818BFB912233c491871b3d84c89A494BD9e` | [`296-erc8004.json`](deployments/296-erc8004.json) |
| iNFT_7857 #1 and its ERC-6551 account | [`0.0.11719727`](https://hashscan.io/testnet/contract/0.0.11719727) | `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459` | [`296-agent-inft.json`](deployments/296-agent-inft.json) |
| hbarPAI (HTS token, symbol `hbarPAI`, 6 decimals, no admin key) | [`0.0.11740529`](https://hashscan.io/testnet/token/0.0.11740529) | | [bridge/drawbridge/deployments](../bridge/drawbridge/deployments/README.md) |
| SaucerSwap V2 pool hbarPAI/WHBAR, fee 0.3% | [`0.0.11740619`](https://hashscan.io/testnet/contract/0.0.11740619) | `0x7c5219e87e50050cd9465ee0cb89697e95fc16f3` | [bridge/SAUCERSWAP.md](../bridge/SAUCERSWAP.md) |

- **Roles.** bankon.eth (`0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, Hedera account `0.0.11711689`) holds `DEFAULT_ADMIN_ROLE` on iNFT_7857, THOT_v1 and Agency. The deployer, agent-8004, holds no role on any of them. Agency holds `MINTER_ROLE` on iNFT_7857.
- **Cost, read from the mirror node.** The suite: 22 transactions, 23.72 HBAR. The ERC-8004 registration: 2 transactions, 2.62 HBAR. The mint, release, account and bind: 4 transactions, 1.72 HBAR, of which 0.0324 HBAR is the fee paid to bankon.eth.
- **Balance.** agent-8004 held 193.78 HBAR on 2026-12-05 10:50 UTC. The deploy lane's floor is 100 HBAR, so about 93 HBAR of deploys remain before it refuses.
- **Transaction ids.** Every transaction sent through the Hashio relay carries the relay's account, `0.0.7314364`, as the payer in its Hedera transaction id. The sender is the agent: the mirror node's contract result names `0.0.11711769` in `from`, and the check compares it.
- The first hbarPAI token (`0.0.11725983`, symbol `hPAI`) and its pool (`0.0.11739867`) belong to the first bridge deployment and are no longer used.

## Layout
| Path | Contents |
|---|---|
| [`deployments/`](deployments/) | Addresses and transactions per chain. [`rehearsals/`](deployments/rehearsals/) holds the anvil receipts |
| [`scripts/check-deployments.py`](scripts/check-deployments.py) | Read-only: compares every statement in `deployments/*.json` with the mirror node, the relay and Sourcify (below) |
| [`scripts/deploy-testnet.sh`](scripts/deploy-testnet.sh) | Places Create3d if needed, then deploys iNFT_7857, THOT_v1, Agency, ERC6551Registry and iNFTAccount, signed by the agent keystore, with every role handed to bankon.eth. **Ran live 2026-12-03:** [`deployments/296.json`](deployments/296.json). Without `--broadcast` it is a preflight that opens no keystore; it now reports the five addresses as occupied and refuses a second broadcast |
| [`scripts/deploy-attributes-testnet.sh`](scripts/deploy-attributes-testnet.sh) | Deploys iNFTEvolution, dNFTEvolution and iNFTAttributes beside the suite, then agent-8004's iNFT #1 evolves once, receives its evolution dNFT and names four attributes. Done 2026-12-06; receipt `deployments/296-attributes.json` |
| [`scripts/rehearse-fork.sh`](scripts/rehearse-fork.sh) | The same deploy on a local anvil fork of Hedera testnet, with the signer impersonated and no key. It was run before the live deploy; its receipt is in `deployments/rehearsals/` |
| [`agentdeploy.py`](agentdeploy.py) + [`agentdeploy.json`](agentdeploy.json) | **agent-8004's own deploy lane** on Hedera testnet (below) |
| [`agentmint.py`](agentmint.py) | agent-8004 mints its own iNFT_7857 through Agency, releases it, opens its ERC-6551 account, binds the ERC-8004 agentId (below). **Ran live 2026-12-03** |
| [`../agent/`](../agent/) | The runtime, outside this folder: the x402 seller and buyer, `signerd`, the HCS ledger, the SaucerSwap tools |
| [`../bridge/`](../bridge/) | The LayerZero Drawbridge between Base and Hedera, hbarPAI and the SaucerSwap pool |

## Check the records against the chain: `scripts/check-deployments.py`
```bash
python3 -I hedera/scripts/check-deployments.py            # 84 checks, about one minute
python3 -I hedera/scripts/check-deployments.py --quick    # without the per-transaction pass
```
It sends GET requests to the mirror node and Sourcify, and `eth_call` through the relay with `cast call`. It loads no key, reads nothing under `bankon-vault/`, signs nothing and writes no file. It exits 1 if anything differs.

| Record | What is compared |
|---|---|
| `296.json` | Each contract's Hedera id and EVM address; Create3d's code hash against `agentdeploy.json`; iNFT_7857's runtime hash; the roles; each Sourcify status; all 22 transactions (result, sender, callee, gas used, Hedera transaction id); the HBAR that left the agent against the recorded 23.72 |
| `296-erc8004.json` | `ownerOf(222)` and `getAgentWallet(222)` are the agent; the agent URI is an on-chain `data:` URI; both transactions |
| `296-agent-inft.json` | `ownerOf(1)` is the agent; the registry computes the recorded account; the account has code, names (296, iNFT_7857, 1) and is owned by the agent; the bound agentId is 222; all four transactions |
| `testnet/proof.json` | Every contract address and all 28 transaction ids above are listed there |

**Tested 2026-12-05:** 84 of 84 against live testnet. Run on a copy of the three receipts with eight statements changed (an address, a gas figure, a transaction id, a Sourcify status, the cost, the account, the bound agentId, the registered agentId), it failed 19 checks and exited 1.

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
| Limits | `agentdeploy.json`: 8M gas per deploy (Hedera's cap is 15M per transaction, `llms-full.txt:2199`), 15 HBAR per deploy, 50 HBAR per rolling 24 h (from this lane's receipts), 100 HBAR balance floor. Checked against a fresh estimate. A test override (`AGENTDEPLOY_CONFIG`) can only tighten them |
| Dry run | The default. Nothing is signed without `--broadcast` |
| Proof | After a broadcast: waits for the code (Hashio lags receipts), compares runtime bytes with the artifact, writes `deployments/296-agent/<label>.json`, adds the contract and its Hedera tx id to `testnet/proof.json`, verifies on Sourcify |

**Verification** uses Sourcify's v2 API (`llms-full.txt:75330`), which HashScan reads (`:2864`). Hedera's guide verifies with `forge verify-contract --verifier sourcify` (`evm/quickstart/deploy-with-foundry.md:329`). The forge on this machine is 0.3.0 and still calls the retired v1 `/verify` (404), so the lane builds forge's standard JSON input and posts it to the same server itself. Line numbers refer to `~/ethglobal-refs/docs/docs.hedera.com/`. The live suite is verified: Create3d, THOT_v1, Agency, ERC6551Registry, iNFTAccount **exact match**; iNFT_7857 **match** (runtime and creation bytecode match; Sourcify's recompile did not reproduce the metadata hash although every source hashes as the build recorded).

**Tested (2026-12-03):** `test/run/agentdeploy.sh` 17/17 guards against live testnet with no signing and no balance change; a signed `--broadcast` rehearsed on an anvil fork of Hedera testnet (`AGENTDEPLOY_OUT` keeps its receipt out of the repo): `test/logs/2026-12-03/agentdeploy-fork-and-verify.log`.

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
| ERC-8004 registration and agent-8004's own iNFT (2026-12-03) | agentId 222; iNFT_7857 #1, ERC-6551 account `0x023E…1459`, bound to 222 |
| `agentmint.py` on a fork of 296, agent impersonated | 15/15 |
| `scripts/check-deployments.py` against live testnet (2026-12-05) | 84/84; 19 failures on a copy with eight changed statements |
| `scripts/deploy-testnet.sh` preflight, with public address files only (2026-12-05) | Reports the five addresses occupied; `--broadcast` refused before any keystore is opened; another chain refused |

## Technology
[Hedera Smart Contract Service](https://docs.hedera.com/hedera/core-concepts/smart-contracts) · [Consensus Service](https://docs.hedera.com/hedera/sdks-and-apis/sdks/consensus-service) · [Mirror Node REST](https://docs.hedera.com/hedera/sdks-and-apis/rest-api) · [Hashio JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay) · [HashScan](https://hashscan.io) · [Hiero SDK](https://github.com/hiero-ledger) (`@hiero-ledger/sdk` 2.80.0) · [x402](https://github.com/x402-foundation/x402) (`@x402/hedera` 2.16.0) · [Blocky402](https://blocky402.com) · SaucerSwap V2 · [Foundry](https://getfoundry.sh) · [Sourcify](https://sourcify.dev)

Read as references, not dependencies: the [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js), its [SaucerSwap plugin](https://github.com/blockydevs/hedera-agent-kit-saucer-swap-plugin) and [hedera-skills](https://github.com/hedera-dev/hedera-skills) ([docs/project/AGENT_ACCOUNTS.md](../docs/project/AGENT_ACCOUNTS.md), [bridge/SAUCERSWAP.md](../bridge/SAUCERSWAP.md)).

## Hedera facts this design depends on
Each one is sourced in [docs/reference/HEDERA_DEPLOY.md](../docs/reference/HEDERA_DEPLOY.md) and [docs/project/ARCHITECTURE.md](../docs/project/ARCHITECTURE.md).
- Inside the EVM, `msg.value` is in **tinybars** (1 HBAR = 10^8). On the JSON-RPC wire, a transaction's `value`, `eth_getBalance` and `eth_gasPrice` are in weibars (1 tinybar = 10^10 weibars) (`evm/differences/hbar-decimals.md:31`).
- A native HBAR transfer (a `CryptoTransfer`) to a contract credits its balance without running `receive()` or `fallback()`. They run only when HBAR arrives through a contract call (`llms-full.txt:1585`, `:2811`).
- Use ECDSA keys: the relay does not accept ED25519 accounts (`evm/tools/foundry/setup.md:100`). Contract creation through the relay is capped near 24 KB of call data (`evm/development/deploying.md:72`). The gas limit is 15M per transaction (`llms-full.txt:2199`).
- Gas is charged as used, and the unused part is refunded (`llms-full.txt:2193`).
- Nick's CREATE2 factory is present on 295 and 296, so Create3d addresses match other EVM chains.

## Prior Hedera work (Continuity)
Nothing of this project was deployed on Hedera before the event. The team's Hedera work before the event was source code only: `BankonPAIHedera.sol` (the BANKON PAI contract plus self-association with an HTS token through HIP-719), with its deploy script and six tests, written 2026-11-30 in the operator's DeltaVerse repository and recorded there as not deployed. It is not imported here. No bridge to Hedera existed before the event: the LayerZero Drawbridge was imported as pre-existing code whose bridge contract could not be compiled as imported and whose invariant tests were a scaffold ([bridge/drawbridge/IMPORT.md](../bridge/drawbridge/IMPORT.md)), and its Hedera side (the hbarPAI token on the Hedera Token Service, the lanes, the limits) was written during the event.

What existed before is listed in [PREEXISTING.md](../PREEXISTING.md). What is new for this event, with commits and the track's requirements one by one, is in [docs/project/TRACK_HEDERA_CONTINUITY.md](../docs/project/TRACK_HEDERA_CONTINUITY.md). `python3 -I hedera/scripts/check-continuity.py --live` checks both against git and the mirror node.

## Requirement checklist
State on 2026-12-05, each read from the ledger topic on the mirror node.
- [ ] Agent account earns at least one payment from a third party (the builder's own wallets don't count). **Open:** the topic holds no `earn` line. The agent is not hosted publicly yet.
- [ ] Agent pays for at least one of its own inputs. **Partly:** the agent pays its own Hedera fees from its own account, and line 1 books the topic's creation fee as a `spend`. No purchase from another agent has been made.
- [x] Revenue and cost ledger on HashScan and HCS: topic [`0.0.11711903`](https://hashscan.io/testnet/topic/0.0.11711903), 3 lines so far.
- [x] The agent decides and executes at least one DeFi action: line 3 of the topic, 0.303303 hbarPAI for 6.585 HBAR on SaucerSwap, transaction [`0.0.11711769@1796450132.012454776`](https://hashscan.io/testnet/transaction/0x9f32e9090e1c3f0201a6224b8a980bcfddb58211aed0eb23077f7d40947f1dfd), `SUCCESS`. The line carries the reasoning. That run used a demonstration floor above the agent's balance, as the line shows; the repository's rule is in `agent/sweep.json`. The pool is the project's own and small: a demonstration, not a market. The decision logic is in the root [README](../README.md#decision-logic) and [agent/README.md](../agent/README.md).
- [ ] Video of 5 minutes or less showing earn, spend and the DeFi decision (the operator records it).

## Logo
The Hedera™ logo above is the official primary logo, copied unaltered from [brand.hedera.com](https://brand.hedera.com/) (`brand/`). It is used under Hedera's brand guidelines to show that this contribution runs on Hedera. It does not imply endorsement. See [BRANDING.md](../docs/project/BRANDING.md).

## agent-8004 mints its own iNFT: `hedera/agentmint.py`
```sh
python3 -I hedera/agentmint.py status
python3 -I hedera/agentmint.py mint               # dry run: spec, fee quote, eth_call simulation, gas, limits
python3 -I hedera/agentmint.py mint --broadcast   # needs the operator's OK; refused now, the token exists
python3 -I hedera/agentmint.py bind --broadcast   # after the ERC-8004 agentId exists; one-shot, refused now
```
**Ran live 2026-12-03:** iNFT_7857 #1 (agency #1) is owned by agent-8004, its ERC-6551 account is `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`, and it is bound to ERC-8004 agentId 222 ([`deployments/296-agent-inft.json`](deployments/296-agent-inft.json)).

`Agency.createAgency` (`contracts/inft4/src/Agency.sol:166`) has no role check, and Agency holds MINTER_ROLE, so the agent minted with its own key. It paid the φ fee: 3,236,066 tinybar at that day's gas price, sent to bankon.eth, with the overpayment refunded. No bankon.eth signature was needed.
- **The token is OPEN.** Nothing is sealed, and the contract refuses a fabricated key hash.
- **contentRoot** is the keccak of `agent/registration/agent-8004.json`, the same file the IdentityRegistry holds.
- **Steps after the mint:** `releaseAgent` delivers the token to the agent. `ERC6551Registry.createAccount` opens the TBA. Then comes `bindAgentId`.
- **Guards:** the limits and the 296-only check come from `agentdeploy.json` and `agentdeploy.py`. The tool refuses a second mint.
- **Records:** the receipt goes to `hedera/deployments/296-agent-inft.json`, and each tx and the TBA go into `testnet/proof.json`.
- **Dry run:** `test/logs/2026-12-03/agentmint-dryrun.log`.
- **Fork rehearsal:** `test/run/agentmint-fork.sh` runs with `AGENTMINT_FORK=1`, against a local RPC only. The agent is impersonated, so no key is loaded and no chain-296 transaction is signed. Anvil has no tinybar conversion, so fees are in wei there. Result 15/15, in `agentmint-fork.log`.
