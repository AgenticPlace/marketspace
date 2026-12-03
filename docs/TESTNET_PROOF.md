# Proof of testnet

Every account, topic, transaction and contract AgenticPlace has on a public testnet, or plans to, **checked live against the network**
(Hedera mirror node; chain JSON-RPC). Source: [`testnet/proof.json`](../testnet/proof.json). Checker: [`docs/review/testnet_proof.py`](review/testnet_proof.py).
Last checked: **2026-12-03 10:45 UTC**. All entries agree with the chain.

✅ verified on chain · ⏳ planned: predicted or rehearsed, not deployed yet (no code at that address, as expected) · 🆕 on chain: a planned contract now has code · ❌ the chain disagrees

## Hedera accounts

| Account | Name | Role | Chain says | Status | Evidence |
|---|---|---|---|---|---|
| [0.0.11711769](https://hashscan.io/testnet/account/0.0.11711769) | agent-8004 | The agent's own account: earns, pays, signs (key only in the BANKON vault) | key ECDSA_SECP256K1; balance 998.55 HBAR | ✅ verified | `docs/HEDERA_DEPLOY.md §0.1` |
| [0.0.11597507](https://hashscan.io/testnet/account/0.0.11597507) | portal funder | Operator's portal account (ED25519). Funded the agent, then swept to dust because its key was exposed. No project role | key ED25519; balance 0.01 HBAR | ✅ verified | `test/logs/2026-12-03/agent-funding.log` |

## HCS topics

| Topic | Name | Role | Chain says | Status | Evidence |
|---|---|---|---|---|---|
| [0.0.11711903](https://hashscan.io/testnet/topic/0.0.11711903) | agent-8004 ledger | HCS books: one JSON line per earn, spend, fund, defi, bridge. Read live at /markets/ | admin key none; submit key ECDSA_SECP256K1; 1 message(s) | ✅ verified | `test/logs/2026-12-03/agent-ledger-topic.log` |

## Transactions

| Transaction | What | Chain says | Status | Evidence |
|---|---|---|---|---|
| [`0.0.11597507@1796290062.599419788`](https://hashscan.io/testnet/transaction/1796290070.383858104) | 1 HBAR to agent-8004's EVM alias: auto-created account 0.0.11711769 (hollow) | CRYPTOCREATEACCOUNT SUCCESS + CRYPTOTRANSFER SUCCESS; fee 1.02299175 HBAR | ✅ verified | `test/logs/2026-12-03/agent-funding.log` |
| [`0.0.11597507@1796290100.913153422`](https://hashscan.io/testnet/transaction/1796290106.390759104) | 399 HBAR funding | CRYPTOTRANSFER SUCCESS; fee 0.00204188 HBAR | ✅ verified | `test/logs/2026-12-03/agent-funding.log` |
| [`0.0.11597507@1796290253.207963564`](https://hashscan.io/testnet/transaction/1796290258.363885104) | Sweep of the exposed funder: 598.96 HBAR to the agent | CRYPTOTRANSFER SUCCESS; fee 0.00204188 HBAR | ✅ verified | `test/logs/2026-12-03/agent-funding.log` |
| [`0.0.11711769@1796290998.202343812`](https://hashscan.io/testnet/transaction/1796291005.689578104) | Agent's first vault-signed tx: ledger topic created; hollow account completed (child CRYPTOUPDATEACCOUNT) | CRYPTOUPDATEACCOUNT SUCCESS + CONSENSUSCREATETOPIC SUCCESS; fee 0.40837993 HBAR | ✅ verified | `test/logs/2026-12-03/agent-ledger-topic.log` |
| [`0.0.11711769@1796291043.147898227`](https://hashscan.io/testnet/transaction/1796291047.430794104) | Ledger line #1: the agent books its own topic-creation fee | CONSENSUSSUBMITMESSAGE SUCCESS; fee 0.00585941 HBAR | ✅ verified | `test/logs/2026-12-03/agent-ledger-topic.log` |

## Contracts

| Network | Contract | Address | Ours? | Role | Chain says | Status | Evidence |
|---|---|---|---|---|---|---|---|
| hedera-testnet | Nick's CREATE2 proxy | [`0x4e59b44847b379578588920cA78FbF26c0B4956C`](https://hashscan.io/testnet/contract/0x4e59b44847b379578588920cA78FbF26c0B4956C) | third party | Places Create3d at the same address as on Ethereum and Base | 69 bytes of code | ✅ verified | `—` |
| hedera-testnet | ERC-8004 IdentityRegistry | [`0x8004A818BFB912233c491871b3d84c89A494BD9e`](https://hashscan.io/testnet/contract/0x8004A818BFB912233c491871b3d84c89A494BD9e) | third party | Agent identity registry; agent-8004 registers here (ENSIP-25 link) | 130 bytes of code | ✅ verified | `—` |
| hedera-testnet | Create3d | [`0xa5A2581d564248801cc5e06DbB764c99c170320A`](https://hashscan.io/testnet/contract/0xa5A2581d564248801cc5e06DbB764c99c170320A) | ours | Deterministic deployer; code hash 0xf037271d…63a7 as on Ethereum and Base | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| hedera-testnet | iNFT_7857 | [`0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953`](https://hashscan.io/testnet/contract/0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953) | ours | Agent iNFTs (ERC-7857); roles to bankon.eth | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| hedera-testnet | THOT_v1 | [`0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6`](https://hashscan.io/testnet/contract/0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6) | ours | Memory commitments | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| hedera-testnet | Agency | [`0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD`](https://hashscan.io/testnet/contract/0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD) | ours | Minting agency (holds MINTER_ROLE) | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| hedera-testnet | ERC6551Registry | [`0xB326b72FCC6C241A80DB92B67DBe361E4858b788`](https://hashscan.io/testnet/contract/0xB326b72FCC6C241A80DB92B67DBe361E4858b788) | ours | Token-bound account registry (the canonical one is absent on Hedera); no owner, no roles | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| hedera-testnet | iNFTAccount | [`0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678`](https://hashscan.io/testnet/contract/0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678) | ours | ERC-6551 account implementation: each agent iNFT's own wallet | no code yet | ⏳ planned | `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json` |
| base-sepolia | CreditWell | [`0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d`](https://sepolia.basescan.org/address/0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d) | ours | Base USDC -> PAI for the bridge home | no code yet | ⏳ planned | `agent/policy.json bridge._predicted` |
| base-sepolia | DrawbridgeV2 | [`0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39`](https://sepolia.basescan.org/address/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39) | ours | LayerZero bridge Base -> Hedera (crossings shown at /markets/) | no code yet | ⏳ planned | `agent/policy.json bridge._predicted` |

## Keeping it current
- Every new testnet action adds its entry to `testnet/proof.json` in the same commit, then this page is regenerated.
- After `hedera/scripts/deploy-testnet.sh --broadcast`: set each contract's status to `deployed` and add the deploy transactions. The checker flags any planned address that gains code (🆕).
- Rehearsals are never listed as deployed. Their receipts are in [`hedera/deployments/rehearsals/`](../hedera/deployments/rehearsals/).
