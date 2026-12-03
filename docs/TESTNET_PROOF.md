# Proof of testnet

Every account, topic, transaction and contract AgenticPlace has on a public testnet, or plans to, **checked live against the network**
(Hedera mirror node; chain JSON-RPC). Source: [`testnet/proof.json`](../testnet/proof.json). Checker: [`docs/review/testnet_proof.py`](review/testnet_proof.py).
Last checked: **2026-12-03 22:16 UTC**. All entries agree with the chain.

✅ verified on chain · ⏳ planned: predicted or rehearsed, not deployed yet (no code at that address, as expected) · 🆕 on chain: a planned contract now has code · ❌ the chain disagrees

## Hedera accounts

| Account | Name | Role | Chain says | Status | Evidence |
|---|---|---|---|---|---|
| [0.0.11711769](https://hashscan.io/testnet/account/0.0.11711769) | agent-8004 | The agent's own account: earns, pays, signs (key only in the BANKON vault) | key ECDSA_SECP256K1; balance 970.49 HBAR | ✅ verified | `docs/HEDERA_DEPLOY.md §0.1` |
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
| [`0.0.7314364@1796329949.499637802`](https://hashscan.io/testnet/transaction/1796329954.870314393) | Create3d placed through Nick's proxy at 0xa5A2…320A (contract 0.0.11718620), code hash 0xf037…63a7; EVM 0xe51f5456… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 0.51565956 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796329990.735540007`](https://hashscan.io/testnet/transaction/1796329997.322811608) | Create3d deploy: iNFT_7857 (0.0.11718625); EVM 0x43a163d2… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 9.52389022 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796329995.000149635`](https://hashscan.io/testnet/transaction/1796330001.910072104) | Create3d deploy: THOT_v1 (0.0.11718627); EVM 0x13367c95… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 2.23399748 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796329998.774307561`](https://hashscan.io/testnet/transaction/1796330006.188904295) | Create3d deploy: Agency (0.0.11718629); EVM 0xd0c54aad… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 5.97613068 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330004.426822030`](https://hashscan.io/testnet/transaction/1796330009.193190613) | Create3d deploy: ERC6551Registry (0.0.11718632); EVM 0x89246716… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 0.45421116 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330006.036297212`](https://hashscan.io/testnet/transaction/1796330013.730007104) | Create3d deploy: iNFTAccount (0.0.11718634); EVM 0x1bffbcdd… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 3.94261790 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330010.319426464`](https://hashscan.io/testnet/transaction/1796330018.313247874) | iNFT_7857 grantRole: role to bankon.eth; EVM 0xd39ae1cc… | ETHEREUMTRANSACTION SUCCESS; fee 0.08689135 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330017.901306210`](https://hashscan.io/testnet/transaction/1796330023.030292013) | iNFT_7857 grantRole: role to bankon.eth; EVM 0xbd2bd9d4… | ETHEREUMTRANSACTION SUCCESS; fee 0.08689135 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330017.655926255`](https://hashscan.io/testnet/transaction/1796330025.513206104) | iNFT_7857 grantRole: role to bankon.eth; EVM 0x699d6eb3… | ETHEREUMTRANSACTION SUCCESS; fee 0.08689135 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330022.123538843`](https://hashscan.io/testnet/transaction/1796330030.050166723) | iNFT_7857 grantRole: role to bankon.eth; EVM 0x64cff781… | ETHEREUMTRANSACTION SUCCESS; fee 0.08689135 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330029.276786789`](https://hashscan.io/testnet/transaction/1796330034.328466559) | iNFT_7857 grantRole: role to bankon.eth; EVM 0x4b35158e… | ETHEREUMTRANSACTION SUCCESS; fee 0.08624239 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330031.738266718`](https://hashscan.io/testnet/transaction/1796330038.270250104) | iNFT_7857 renounceRole: role renounced by the deployer; EVM 0xa11be11a… | ETHEREUMTRANSACTION SUCCESS; fee 0.04249843 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330038.875881452`](https://hashscan.io/testnet/transaction/1796330042.590226073) | iNFT_7857 renounceRole: role renounced by the deployer; EVM 0x85f2841e… | ETHEREUMTRANSACTION SUCCESS; fee 0.04249843 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330044.034499434`](https://hashscan.io/testnet/transaction/1796330047.929984104) | iNFT_7857 renounceRole: role renounced by the deployer; EVM 0x7726eb67… | ETHEREUMTRANSACTION SUCCESS; fee 0.04249843 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330047.340403280`](https://hashscan.io/testnet/transaction/1796330052.462959117) | iNFT_7857 renounceRole: role renounced by the deployer; EVM 0xdb937246… | ETHEREUMTRANSACTION SUCCESS; fee 0.04184947 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330050.117439669`](https://hashscan.io/testnet/transaction/1796330057.290580104) | THOT_v1 grantRole: role to bankon.eth; EVM 0x222d5016… | ETHEREUMTRANSACTION SUCCESS; fee 0.08649589 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330055.587906909`](https://hashscan.io/testnet/transaction/1796330060.968652290) | THOT_v1 grantRole: role to bankon.eth; EVM 0x33596922… | ETHEREUMTRANSACTION SUCCESS; fee 0.08584693 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330057.757118619`](https://hashscan.io/testnet/transaction/1796330065.412861251) | THOT_v1 renounceRole: role renounced by the deployer; EVM 0x0e2f8301… | ETHEREUMTRANSACTION SUCCESS; fee 0.04142528 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330062.669045699`](https://hashscan.io/testnet/transaction/1796330069.785894104) | Agency grantRole: role to bankon.eth; EVM 0x8ed8ac51… | ETHEREUMTRANSACTION SUCCESS; fee 0.08674601 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330068.976164312`](https://hashscan.io/testnet/transaction/1796330072.372741104) | Agency grantRole: role to bankon.eth; EVM 0x2ee4d762… | ETHEREUMTRANSACTION SUCCESS; fee 0.08611733 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330070.627910942`](https://hashscan.io/testnet/transaction/1796330076.910163104) | Agency renounceRole: role renounced by the deployer; EVM 0x7daeff7c… | ETHEREUMTRANSACTION SUCCESS; fee 0.04231253 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0.0.7314364@1796330076.186746515`](https://hashscan.io/testnet/transaction/1796330081.305909104) | Agency renounceRole: role renounced by the deployer; EVM 0x255bc252… | ETHEREUMTRANSACTION SUCCESS; fee 0.04168385 HBAR | ✅ verified | `hedera/deployments/296.json` |
| [`0x0f13b8ad09b680629f7dcb699fc1ba10d5317c7dab341cc7d9690c8c49fddb6d`](https://sepolia.etherscan.io/tx/0x0f13b8ad09b680629f7dcb699fc1ba10d5317c7dab341cc7d9690c8c49fddb6d) | bankon.eth funds agent-8004 with 1 Sepolia ETH (the ENS operator on testnet), 2026-12-03, signed by the operator | status 0x1, block 12265499, 1 ETH 0x10f7ee… → 0x80040c… | ✅ verified | `test/logs/2026-12-03/ens-parent-simulate-funded.log` |
| [`0.0.7314364@1796334686.228861012`](https://hashscan.io/testnet/transaction/1796334693.496870856) | ERC-8004 register: agent-8004 is agentId 222 in IdentityRegistry 0x8004A818…BD9e | ETHEREUMTRANSACTION SUCCESS; fee 2.16736684 HBAR | ✅ verified | `hedera/deployments/296-erc8004.json` |
| [`0.0.7314364@1796334693.272977578`](https://hashscan.io/testnet/transaction/1796334697.684411605) | ERC-8004 setAgentURI: agentId 222's file names its own registration | ETHEREUMTRANSACTION SUCCESS; fee 0.45737036 HBAR | ✅ verified | `hedera/deployments/296-erc8004.json` |
| [`0.0.7314364@1796336058.947506706`](https://hashscan.io/testnet/transaction/1796336065.809960718) | agentmint: createAgency (iNFT_7857 #1, agency #1); EVM 0x26a30557… | ETHEREUMTRANSACTION SUCCESS; fee 1.21094246 HBAR | ✅ verified | `hedera/deployments/296-agent-inft.json` |
| [`0.0.7314364@1796336066.268098511`](https://hashscan.io/testnet/transaction/1796336071.150025104) | agentmint: releaseAgent (iNFT_7857 #1, agency #1); EVM 0x727cd32e… | ETHEREUMTRANSACTION SUCCESS; fee 0.18794152 HBAR | ✅ verified | `hedera/deployments/296-agent-inft.json` |
| [`0.0.7314364@1796336070.693555192`](https://hashscan.io/testnet/transaction/1796336077.149901104) | agentmint: createAccount (iNFT_7857 #1, agency #1); EVM 0x6cf30d90… | ETHEREUMTRANSACTION SUCCESS + CONTRACTCREATEINSTANCE SUCCESS; fee 0.16220789 HBAR | ✅ verified | `hedera/deployments/296-agent-inft.json` |
| [`0.0.7314364@1796336079.397498345`](https://hashscan.io/testnet/transaction/1796336086.788539305) | agentmint: bindAgentId(#1, 222); EVM 0x0ec5606a… | ETHEREUMTRANSACTION SUCCESS; fee 0.12238135 HBAR | ✅ verified | `hedera/deployments/296-agent-inft.json` |

## Contracts

| Network | Contract | Address | Ours? | Role | Chain says | Status | Evidence |
|---|---|---|---|---|---|---|---|
| hedera-testnet | Nick's CREATE2 proxy | [`0x4e59b44847b379578588920cA78FbF26c0B4956C`](https://hashscan.io/testnet/contract/0x4e59b44847b379578588920cA78FbF26c0B4956C) | third party | Places Create3d at the same address as on Ethereum and Base | 69 bytes of code | ✅ verified | `—` |
| hedera-testnet | ERC-8004 IdentityRegistry | [`0x8004A818BFB912233c491871b3d84c89A494BD9e`](https://hashscan.io/testnet/contract/0x8004A818BFB912233c491871b3d84c89A494BD9e) | third party | Agent identity registry; agent-8004 registers here (ENSIP-25 link) | 130 bytes of code | ✅ verified | `—` |
| hedera-testnet | Create3d | [`0xa5A2581d564248801cc5e06DbB764c99c170320A`](https://hashscan.io/testnet/contract/0xa5A2581d564248801cc5e06DbB764c99c170320A) | ours | Deterministic deployer; code hash 0xf037271d…63a7 as on Ethereum and Base | 1,160 bytes of code; Sourcify exact_match · 0.0.11718620 · deploy tx `0.0.7314364@1796329949.499637802` | ✅ verified | `hedera/deployments/296.json` |
| hedera-testnet | iNFT_7857 | [`0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953`](https://hashscan.io/testnet/contract/0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953) | ours | Agent iNFTs (ERC-7857); roles to bankon.eth | 24,076 bytes of code; Sourcify match · 0.0.11718625 · deploy tx `0.0.7314364@1796329990.735540007` | ✅ verified | `hedera/deployments/296.json` |
| hedera-testnet | THOT_v1 | [`0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6`](https://hashscan.io/testnet/contract/0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6) | ours | Memory commitments | 5,255 bytes of code; Sourcify exact_match · 0.0.11718627 · deploy tx `0.0.7314364@1796329995.000149635` | ✅ verified | `hedera/deployments/296.json` |
| hedera-testnet | Agency | [`0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD`](https://hashscan.io/testnet/contract/0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD) | ours | Minting agency (holds MINTER_ROLE) | 15,155 bytes of code; Sourcify exact_match · 0.0.11718629 · deploy tx `0.0.7314364@1796329998.774307561` | ✅ verified | `hedera/deployments/296.json` |
| hedera-testnet | ERC6551Registry | [`0xB326b72FCC6C241A80DB92B67DBe361E4858b788`](https://hashscan.io/testnet/contract/0xB326b72FCC6C241A80DB92B67DBe361E4858b788) | ours | Token-bound account registry (the canonical one is absent on Hedera); no owner, no roles | 806 bytes of code; Sourcify exact_match · 0.0.11718632 · deploy tx `0.0.7314364@1796330004.426822030` | ✅ verified | `hedera/deployments/296.json` |
| hedera-testnet | iNFTAccount | [`0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678`](https://hashscan.io/testnet/contract/0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678) | ours | ERC-6551 account implementation: each agent iNFT's own wallet | 10,237 bytes of code; Sourcify exact_match · 0.0.11718634 · deploy tx `0.0.7314364@1796330006.036297212` | ✅ verified | `hedera/deployments/296.json` |
| base-sepolia | CreditWell | [`0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d`](https://sepolia.basescan.org/address/0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d) | ours | Base USDC -> PAI for the bridge home | no code yet | ⏳ planned | `agent/policy.json bridge._predicted` |
| base-sepolia | DrawbridgeV2 | [`0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39`](https://sepolia.basescan.org/address/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39) | ours | LayerZero bridge Base -> Hedera (crossings shown at /markets/) | no code yet | ⏳ planned | `agent/policy.json bridge._predicted` |
| hedera-testnet | agent-8004 TBA (iNFT_7857 #1) | [`0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`](https://hashscan.io/testnet/contract/0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459) | ours | agent-8004's ERC-6551 token-bound account (iNFTAccount proxy); ENSIP-28 account | 173 bytes of code · 0.0.11719727 · deploy tx `0.0.7314364@1796336070.693555192` | ✅ verified | `hedera/deployments/296-agent-inft.json` |

## Keeping it current
- Every new testnet action adds its entry to `testnet/proof.json` in the same commit, then this page is regenerated.
- Hedera testnet suite deployed 2026-12-03 (receipt [`hedera/deployments/296.json`](../hedera/deployments/296.json)). Any later deploy: set its status to `deployed` and add its transactions. The checker flags any planned address that gains code (🆕).
- Rehearsals are never listed as deployed. Their receipts are in [`hedera/deployments/rehearsals/`](../hedera/deployments/rehearsals/).
