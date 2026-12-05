# Bridge deployments: contracts mapped to source and transactions

> **Which branch holds which code.** `main` is the production bridge: the contracts under `../src` are the next deployment and are **not** the ones at the addresses below. The source that is deployed and verified at these testnet addresses is kept on the branch [`testnet`](https://github.com/AgenticPlace/marketspace/tree/testnet/bridge/drawbridge/src). The differences are listed in [AUDIT.md](../AUDIT.md) section 4 and [CYPHERPUNK4096.md](../CYPHERPUNK4096.md).

Testnet, second deployment, 2026-12-05. Machine-readable record: [testnet.json](testnet.json) (constructor arguments, salts, every configuration transaction).

It replaces the first deployment of 2026-12-04, kept for the record in [README-v1.md](README-v1.md) and [testnet-v1.json](testnet-v1.json). What changed: the Tfee (the troll fee) is paid to the **Treasury**, where the first deployment paid RoyalT; the contracts are named **Drawbridge**, **PAI** and **hbarPAI** (they were DrawbridgeV2, PAIm and HPAI); the Treasury's redeem right can be passed on in two steps; and the comments in every contract were rewritten. The first deployment's contracts still exist on chain and are no longer used.

Same address on both chains (Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`, deployer agent-8004). Compiler: solc 0.8.26, via_ir, optimizer 200 runs, cancun, no metadata. All ten are exact matches (runtime and creation) on Sourcify.

| Chain | Contract | Address | Source | Deploy tx | Verified source |
|---|---|---|---|---|---|
| Base Sepolia | Treasury | `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3` | [src/treasury.sol:22](../src/treasury.sol#L22) | [0xf30c606d…](https://base-sepolia.blockscout.com/tx/0xf30c606d962e2f48ce2c969dc7cdf02ab6b815880df201e3e495350ae53ef883) | [Sourcify](https://repo.sourcify.dev/84532/0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3) · [explorer](https://base-sepolia.blockscout.com/address/0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3?tab=contract) |
| Base Sepolia | Troll | `0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0` | [src/troll.sol:19](../src/troll.sol#L19) | [0x6145e62d…](https://base-sepolia.blockscout.com/tx/0x6145e62d286626f3cca250a6fda8e25c56b42b59b359919384e671b295a10ab4) | [Sourcify](https://repo.sourcify.dev/84532/0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0) · [explorer](https://base-sepolia.blockscout.com/address/0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0?tab=contract) |
| Base Sepolia | CreditWell | `0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979` | [src/credit_well.sol:21](../src/credit_well.sol#L21) | [0x5fc4956b…](https://base-sepolia.blockscout.com/tx/0x5fc4956b28d54474f50a58e78e0bd801f62eeb011a02e38a573b25c4772b19e1) | [Sourcify](https://repo.sourcify.dev/84532/0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979) · [explorer](https://base-sepolia.blockscout.com/address/0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979?tab=contract) |
| Base Sepolia | PAI | `0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE` | [src/pai.sol:15](../src/pai.sol#L15) | [0x5d5498c3…](https://base-sepolia.blockscout.com/tx/0x5d5498c33762c46f5325f4e75d66cbb0966d294ebe572ec1bd5299df04debc48) | [Sourcify](https://repo.sourcify.dev/84532/0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE) · [explorer](https://base-sepolia.blockscout.com/address/0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE?tab=contract) |
| Base Sepolia | Drawbridge | `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa` | [src/drawbridge.sol:54](../src/drawbridge.sol#L54) | [0x41e33935…](https://base-sepolia.blockscout.com/tx/0x41e33935ab915bdc40d6c447ccdb5bcc172201b072c95ad58fb0986787c4f7f6) | [Sourcify](https://repo.sourcify.dev/84532/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa) · [explorer](https://base-sepolia.blockscout.com/address/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa?tab=contract) |
| Base Sepolia | swapPAI | `0x88695F29e3A56F38411C27b1a9b03eC9C6854797` | [src/swap_pai.sol:45](../src/swap_pai.sol#L45) | [0xb133a754…](https://base-sepolia.blockscout.com/tx/0xb133a754e082561030b0ed290effbdba96f85597f9fbadee6731db12b3bf34e0) | [Sourcify](https://repo.sourcify.dev/84532/0x88695F29e3A56F38411C27b1a9b03eC9C6854797) · [explorer](https://base-sepolia.blockscout.com/address/0x88695F29e3A56F38411C27b1a9b03eC9C6854797?tab=contract) |
| Hedera testnet | Treasury | `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3` | [src/treasury.sol:22](../src/treasury.sol#L22) | [0x918a4e05…](https://hashscan.io/testnet/transaction/0x918a4e05b9d485397b36621a087dbb905d10821644143d3acc549f511785a686) | [Sourcify](https://repo.sourcify.dev/296/0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3) · [explorer](https://hashscan.io/testnet/contract/0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3) |
| Hedera testnet | Troll | `0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0` | [src/troll.sol:19](../src/troll.sol#L19) | [0xbfb276ea…](https://hashscan.io/testnet/transaction/0xbfb276ea6875fe972624ebe9a3a1804969e2617706176c966a286aebbf7fe8bd) | [Sourcify](https://repo.sourcify.dev/296/0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0) · [explorer](https://hashscan.io/testnet/contract/0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0) |
| Hedera testnet | hbarPAI | `0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE` | [src/hbar_pai.sol:27](../src/hbar_pai.sol#L27) | [0xc26a8662…](https://hashscan.io/testnet/transaction/0xc26a86625584c8ea8e52307f3310d246a180498e5568ef2632f106be4dba7a3e) | [Sourcify](https://repo.sourcify.dev/296/0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE) · [explorer](https://hashscan.io/testnet/contract/0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE) |
| Hedera testnet | Drawbridge | `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa` | [src/drawbridge.sol:54](../src/drawbridge.sol#L54) | [0x91ee4afe…](https://hashscan.io/testnet/transaction/0x91ee4afe853869a76950c55c355788e6cf2a18d1fc3b6a48dbc12fb569607868) | [Sourcify](https://repo.sourcify.dev/296/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa) · [explorer](https://hashscan.io/testnet/contract/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa) |

**hbarPAI token (Hedera):** [`0.0.11740529`](https://hashscan.io/testnet/token/0.0.11740529), EVM address `0x0000000000000000000000000000000000B32571`, name "PAI on Hedera", symbol `hbarPAI`, 6 decimals; keys: supply and wipe, both held by the hbarPAI contract; no admin key. Created by [`init()`](https://hashscan.io/testnet/transaction/0x8908d986897a97f4968d339a70de280b0ef97281716caef73356af36699895da).

**basePAI token (Base):** name "PAI on Base", symbol `basePAI`, 18 decimals.

## State

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Owner | agent-8004, interim | agent-8004, interim |
| Guardian | bankon.eth | bankon.eth |
| Treasury's OVERLORD | bankon.eth | bankon.eth |
| Lane to the other chain | active | active |
| Enforced delivery gas for a crossing arriving on the other chain | 1,500,000 (to Hedera) | 700,000 (to Base) |
| Limit | 1,000 PAI a day each way | 1,000 PAI a day each way |
| Moat seed | 0.005 ETH | 20 HBAR |

The owner is interim on purpose: the first deployment's owners were the governed account `0x2B18…cBa2` on Base and bankon.eth on Hedera. Giving this deployment to them is `transferOwnership` on Hedera, and on Base one more whitelist batch in the governed account first (it lists the bridge it may call by address).

**Delivery gas.** The first crossing to Hedera was delivered on the second try: a first transfer of an HTS token to an account that has never held it costs about 720,000 gas for the transfer alone, and the delivery used 1,090,006 in all, above the 1,000,000 the lane enforced. The lane now enforces 1,500,000 (`config/testnet.json`). Record: `test/logs/2026-12-05/bridge-redeploy-v2.log`.

## Configuration transactions

**Base Sepolia**

- proposeLane(40285): [0x82bf7154…](https://base-sepolia.blockscout.com/tx/0x82bf7154b150a81653c516b06eab1e7180bb12d29248228a1faead8601a80105)
- setLimits(40285): [0x293efbe0…](https://base-sepolia.blockscout.com/tx/0x293efbe0f7391797f58e4a0ab74f8f74095ac02fef7144c2c55c9bc59669e2f3)
- setEnforcedOptions(40285): [0x29c0690b…](https://base-sepolia.blockscout.com/tx/0x29c0690b47586de3b25be02ece02ef1d2f53d30a852a8767609cab7581f951f8)
- proposeLane(40428): [0x0f895c74…](https://base-sepolia.blockscout.com/tx/0x0f895c745b2c49664a6906bc9aa3eb121076baa10ec941be6f3c977de16fb647)
- setLimits(40428): [0xfecb5d7d…](https://base-sepolia.blockscout.com/tx/0xfecb5d7d64daf6e48ef55b036f189b5be2b356bbc05473a173534620c5b30a1b)
- setEnforcedOptions(40428): [0xbb45af9d…](https://base-sepolia.blockscout.com/tx/0xbb45af9d66a58bde003170ed15309af381f4c6e908748a1bab8c32edf26a8ad1)
- moat seed 0.005 ETH: [0xa8a0e191…](https://base-sepolia.blockscout.com/tx/0xa8a0e191b7e018308b75d7152b3ee5079598e5105da5c35cdbb7545a604d1f0b)
- setGuardian(bankon.eth): [0xe5f7c4cd…](https://base-sepolia.blockscout.com/tx/0xe5f7c4cd6ac0a5c6b83d74256bdd87b6d96480b8a894972bfb032e79604b59ac)
- activateLane(40285): [0x9cbd218a…](https://base-sepolia.blockscout.com/tx/0x9cbd218a5626c6416fea0ec4daf0b3435e4ef6866faaeff359b02929bc10d9f2)
- setEnforcedOptions(40285): delivery gas 1,000,000 -> 1,500,000: [0xf53946a7…](https://base-sepolia.blockscout.com/tx/0xf53946a78d8a6f16bb2f58755d857039ade192a66ab0d326006df27850f112a0)

**Hedera testnet**

- hbarPAI.init() 35 HBAR: [0x8908d986…](https://hashscan.io/testnet/transaction/0x8908d986897a97f4968d339a70de280b0ef97281716caef73356af36699895da)
- proposeLane(40245): [0xde83b148…](https://hashscan.io/testnet/transaction/0xde83b1488e22cbfe62e3f1a84aa8895dafe95720469b834ec15710c4e8fa425e)
- setLimits(40245): [0x4e48b496…](https://hashscan.io/testnet/transaction/0x4e48b4965e40f8d7a9ed810927803e3b1279b054617a7a422ad60941063f89c2)
- setEnforcedOptions(40245): [0x62ad4fe3…](https://hashscan.io/testnet/transaction/0x62ad4fe39da813ac89a4902d24f907400a552741b042234d1d1009128ee10d1b)
- proposeLane(40428): [0x1be89814…](https://hashscan.io/testnet/transaction/0x1be89814d71bbf80573d20aeb79a1f863a86cf0db2e441bfa9a8fbfb6f88f34c)
- setLimits(40428): [0xa473552d…](https://hashscan.io/testnet/transaction/0xa473552db12e522462f11f4606598a446c70d0c54a5188612aca00d5a8a00ffe)
- setEnforcedOptions(40428): [0x2af2aa7d…](https://hashscan.io/testnet/transaction/0x2af2aa7d1da8bdb2df856ed1fc4c00b19f0d72daefbafd2663a8aaa5817fe685)
- moat seed 20 HBAR: [0xcf577dd4…](https://hashscan.io/testnet/transaction/0xcf577dd43d803819ff33d6d2a5c5312300928786b98eb8d05e6d303aa427d48c)
- setGuardian(bankon.eth): [0xf05c48a2…](https://hashscan.io/testnet/transaction/0xf05c48a204901fe80bb2a0b1846bad907197589f7d2853545411ab6070da92a3)
- activateLane(40245): [0x2eef119e…](https://hashscan.io/testnet/transaction/0x2eef119ed1a57ed5425d3856c75c010d8073e173108dd533ee1a4fd18d5bcff4)
