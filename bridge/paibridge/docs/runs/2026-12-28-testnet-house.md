# Testnet run, 2026-12-28: Base Sepolia and Hedera Testnet

92 transactions: 91 succeeded, 1 reverted, 0 not found. Status, block and gas were read back from the chains by `ops/log.mjs`. The money is test money.

## What was tested on the live testnets

| Test | Result |
|---|---|
| Three crossings Base to Hedera, three Hedera to Base | all six delivered, answered and settled; 0 PAI left in flight |
| 1 PAI sent to a Hedera contract that cannot hold PAI | refused there, and refunded on Base within a minute |
| Books | USDC held covers PAI issued and PAI in flight; the read-back says "as written" |
| Bench two (laptop) stopped | the crossing waited with 0 of 2 signatures from bench two, and landed after it came back |
| Guardian halts Base with a delivery ready | refused with `Halt`; delivered by itself after the guardian lifted the halt |
| 14 forged deliveries, against a replay of a real one that is accepted | every one refused, each with a named error |
| 7 forged posts at the carrier's door | every one refused |
| ETH to PAI and back, HBAR to PAI and back | all four completed |
| Guardian stops the well from issuing, on each chain | nothing could be issued, USDC was still paid for PAI, and issuing went on after the restart |
| Redeem for USDC | paid on both chains; refused on Hedera for more than its well held |
| watcher.pythai.net as a stranger | nothing behind the sign-in could be read or changed; a stalled request is cut after 11 s |

Not tested on a public network: a real sign-in by the OVERLORD at watcher.pythai.net, a bridge crossing made from the page with a browser wallet, and a long run under load. These pass on local chains, except the real sign-in.

## Contracts

| Contract | Base Sepolia (84532) | Hedera Testnet (296) |
|---|---|---|
| Treasury | [`0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB`](https://sepolia.basescan.org/address/0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB) | [`0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB`](https://hashscan.io/testnet/address/0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB) |
| Troll (toll) | [`0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e`](https://sepolia.basescan.org/address/0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e) | [`0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e`](https://hashscan.io/testnet/address/0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e) |
| PAI | [`0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC`](https://sepolia.basescan.org/address/0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC) | [`0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC`](https://hashscan.io/testnet/address/0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC) |
| Drawbridge | [`0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C`](https://sepolia.basescan.org/address/0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C) | [`0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C`](https://hashscan.io/testnet/address/0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C) |
| Well (USDC and PAI, 1:1) | [`0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90`](https://sepolia.basescan.org/address/0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90) | [`0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90`](https://hashscan.io/testnet/address/0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90) |
| PAIVerifier | [`0x534e6284Bb56da0aECaa524951D8370ACcF579aF`](https://sepolia.basescan.org/address/0x534e6284Bb56da0aECaa524951D8370ACcF579aF) | [`0x534e6284Bb56da0aECaa524951D8370ACcF579aF`](https://hashscan.io/testnet/address/0x534e6284Bb56da0aECaa524951D8370ACcF579aF) |
| Nuntius (messenger) | [`0x588e0cfB54E5C1a1aFe07d28329AF6391452395C`](https://sepolia.basescan.org/address/0x588e0cfB54E5C1a1aFe07d28329AF6391452395C) | [`0x588e0cfB54E5C1a1aFe07d28329AF6391452395C`](https://hashscan.io/testnet/address/0x588e0cfB54E5C1a1aFe07d28329AF6391452395C) |
| Exchange (coin and PAI) | [`0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b`](https://sepolia.basescan.org/address/0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b) | [`0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b`](https://hashscan.io/testnet/address/0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b) |
| USDC (not ours) | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `0x0000000000000000000000000000000000068cda` |
| Deployed from commit | `0d15b86` | `0d15b86` |
| First block | 77715026 | 44935137 |

## Accounts

| Role | Address |
|---|---|
| Owner | `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` |
| Guardian | `0xB67DD301CC141D6Bf422B8B74e2Ee65f4181F63E` |
| Carrier (server) | `0x934A36ebCeca78B481aAA750204c00c291C3652F` |
| Bench one (server) | `0x635aA9969C4D7f55eC24A95A72B1Ac0D96B20f09` |
| Bench one (server) | `0xCad7bB119A5003B7b1074abFd7f785f6c852a5bc` |
| Bench one (server) | `0x9508104c547CE2B97ba4458A502Cca87976f805d` |
| Bench two (laptop) | `0x75c6F1cBAb4221A993a4a9dE79d9E14E37151261` |
| Bench two (laptop) | `0x0fe5502a2d52C0Eb4C2650Cc317bC3EAd77fa65E` |
| Bench two (laptop) | `0x363Fb141719216aa72EE0D3cEa5273F557130f68` |

## Deployment

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 13:34:34 | Base Sepolia | Deploy verifier | 1,582,118 | ok | [`0x91a95d9b0bf7f21fad00fe6fb55a607606b814f411565a0718534e1212d912a2`](https://sepolia.basescan.org/tx/0x91a95d9b0bf7f21fad00fe6fb55a607606b814f411565a0718534e1212d912a2) |
| 13:34:35 | Base Sepolia | Seat the two benches of watchers | 396,615 | ok | [`0x1e06b46551c8cf70f29d78c93a232a7dd6cfeb06c34f2cfd021ae03513891b84`](https://sepolia.basescan.org/tx/0x1e06b46551c8cf70f29d78c93a232a7dd6cfeb06c34f2cfd021ae03513891b84) |
| 13:34:37 | Base Sepolia | Name the guardian | 51,989 | ok | [`0x52a47cb7737dec042ccf266e47f36cc2c9f9374b5be23a2dbbbd1fab1fe0329a`](https://sepolia.basescan.org/tx/0x52a47cb7737dec042ccf266e47f36cc2c9f9374b5be23a2dbbbd1fab1fe0329a) |
| 13:34:38 | Base Sepolia | Deploy nuntius | 1,850,910 | ok | [`0xb3ef3296a0b5fc047de2a13d2190b384e291a64f8636e9e436902bae37598011`](https://sepolia.basescan.org/tx/0xb3ef3296a0b5fc047de2a13d2190b384e291a64f8636e9e436902bae37598011) |
| 13:34:39 | Base Sepolia | Set how deep a watcher waits on the other chain | 47,903 | ok | [`0xf5d6c461eb5255beb83db30eeeffcff75856e31f9b8c5963c730e108394167ca`](https://sepolia.basescan.org/tx/0xf5d6c461eb5255beb83db30eeeffcff75856e31f9b8c5963c730e108394167ca) |
| 13:34:40 | Base Sepolia | Set the messenger's price for a lane | 72,323 | ok | [`0xf7fe9ce264f38d90e94003c754115feb9f676778a4003039aca9a413b6a8cc3f`](https://sepolia.basescan.org/tx/0xf7fe9ce264f38d90e94003c754115feb9f676778a4003039aca9a413b6a8cc3f) |
| 13:34:42 | Base Sepolia | Name the Drawbridge as the messenger's one client | 47,170 | ok | [`0x8ff1475f5051f2714b56d071a05e85ad3e6bf4af37600e676d9a707d48dcd5ee`](https://sepolia.basescan.org/tx/0x8ff1475f5051f2714b56d071a05e85ad3e6bf4af37600e676d9a707d48dcd5ee) |
| 13:34:43 | Base Sepolia | Deploy treasury | 405,186 | ok | [`0x20d93d96ea7ae60db52ed2278450f7ebdf9e195f29734bf667f02e07752d1937`](https://sepolia.basescan.org/tx/0x20d93d96ea7ae60db52ed2278450f7ebdf9e195f29734bf667f02e07752d1937) |
| 13:34:45 | Base Sepolia | Deploy troll | 415,273 | ok | [`0xa8c5d4cfca9fbe73e5c7a7aedb3b4322c46dd13285fa3061c4923105e2e8d333`](https://sepolia.basescan.org/tx/0xa8c5d4cfca9fbe73e5c7a7aedb3b4322c46dd13285fa3061c4923105e2e8d333) |
| 13:34:46 | Base Sepolia | Deploy creditwell | 480,459 | ok | [`0x03ad8946caaa3f70b70dca40fb65bf8c67c6c1d0e5d8b2974b8ec262d4d952f9`](https://sepolia.basescan.org/tx/0x03ad8946caaa3f70b70dca40fb65bf8c67c6c1d0e5d8b2974b8ec262d4d952f9) |
| 13:34:47 | Hedera Testnet | Deploy verifier | 1,582,118 | ok | [`0x238e2f8125ee151bf0f26e2da55afc2862d8d3a50ae8204d16d8c606749dd627`](https://hashscan.io/testnet/transaction/0x238e2f8125ee151bf0f26e2da55afc2862d8d3a50ae8204d16d8c606749dd627) |
| 13:34:47 | Base Sepolia | Deploy pai | 2,254,358 | ok | [`0x46e5655887978ae9fc61a72120a858701aecdddb805ee45e242f5a859c520254`](https://sepolia.basescan.org/tx/0x46e5655887978ae9fc61a72120a858701aecdddb805ee45e242f5a859c520254) |
| 13:34:49 | Base Sepolia | Deploy drawbridge | 4,838,029 | ok | [`0xa5263746c9e859c57d83fdad925b691a24880a3cf298c5536c409f9cd0d79a3b`](https://sepolia.basescan.org/tx/0xa5263746c9e859c57d83fdad925b691a24880a3cf298c5536c409f9cd0d79a3b) |
| 13:34:50 | Base Sepolia | Propose the lane | 117,557 | ok | [`0x076871bf6073da4a33a998f09b16d4f75224fe654d642f29011c3447cb8bd4b6`](https://sepolia.basescan.org/tx/0x076871bf6073da4a33a998f09b16d4f75224fe654d642f29011c3447cb8bd4b6) |
| 13:34:50 | Hedera Testnet | Seat the two benches of watchers | 396,615 | ok | [`0x17aed17e13e4976d283c03e396d8e9d780dae3fac06d226927b95b8437ced1a8`](https://hashscan.io/testnet/transaction/0x17aed17e13e4976d283c03e396d8e9d780dae3fac06d226927b95b8437ced1a8) |
| 13:34:51 | Base Sepolia | Set its daily limits | 129,547 | ok | [`0x6e0387df892000e39b3f70cb77e16b88013ffa908b450c3a3e0fc3559569aeff`](https://sepolia.basescan.org/tx/0x6e0387df892000e39b3f70cb77e16b88013ffa908b450c3a3e0fc3559569aeff) |
| 13:34:52 | Base Sepolia | Set its return fare | 50,997 | ok | [`0xd916e3171884574848a473736728d5094e6d0614d5575290111f5ef3e0e38a56`](https://sepolia.basescan.org/tx/0xd916e3171884574848a473736728d5094e6d0614d5575290111f5ef3e0e38a56) |
| 13:34:53 | Base Sepolia | Set its delivery gas | 109,946 | ok | [`0x225838a1057b2e18ff9b71f96626606ebf3134d6a27756a94514c4346820e315`](https://sepolia.basescan.org/tx/0x225838a1057b2e18ff9b71f96626606ebf3134d6a27756a94514c4346820e315) |
| 13:34:55 | Hedera Testnet | Name the guardian | 51,989 | ok | [`0xedc2d16788bd4aaf5372c629b6b3410567edad92c852bc63596a35efbd2b9a07`](https://hashscan.io/testnet/transaction/0xedc2d16788bd4aaf5372c629b6b3410567edad92c852bc63596a35efbd2b9a07) |
| 13:34:55 | Base Sepolia | Fill the moat | 43,231 | ok | [`0x1cc55253a001d3cccb9fdb288deee68d61f5a239da9e99ef65117dc36fac2977`](https://sepolia.basescan.org/tx/0x1cc55253a001d3cccb9fdb288deee68d61f5a239da9e99ef65117dc36fac2977) |
| 13:34:56 | Base Sepolia | Name the guardian | 52,584 | ok | [`0x6bcee4a86f68eb27c37f6b9c46f4b89c771b2562fc5c959342fd35842d0c08ea`](https://sepolia.basescan.org/tx/0x6bcee4a86f68eb27c37f6b9c46f4b89c771b2562fc5c959342fd35842d0c08ea) |
| 13:34:57 | Base Sepolia | Name the guardian | 52,136 | ok | [`0x2dff9775c5efdeea4ebb4bdab6c03b86f0e261e964438b79e1a2df668d79b1c7`](https://sepolia.basescan.org/tx/0x2dff9775c5efdeea4ebb4bdab6c03b86f0e261e964438b79e1a2df668d79b1c7) |
| 13:34:58 | Hedera Testnet | Deploy nuntius | 1,850,886 | ok | [`0x32bd8ccc00f81eeda4ee03a5e89eac38d88005ddd0545db65758ae4c66082d38`](https://hashscan.io/testnet/transaction/0x32bd8ccc00f81eeda4ee03a5e89eac38d88005ddd0545db65758ae4c66082d38) |
| 13:35:03 | Hedera Testnet | Set how deep a watcher waits on the other chain | 47,903 | ok | [`0x6e00119d83182089c357318253e80b99e545a6c5eee672954e0ba68c0fc14ccc`](https://hashscan.io/testnet/transaction/0x6e00119d83182089c357318253e80b99e545a6c5eee672954e0ba68c0fc14ccc) |
| 13:35:07 | Hedera Testnet | Set the messenger's price for a lane | 72,287 | ok | [`0x6db2f909b64e6c9e802360e99b8f1ba22de96b5cda957f46195d5684d35aa440`](https://hashscan.io/testnet/transaction/0x6db2f909b64e6c9e802360e99b8f1ba22de96b5cda957f46195d5684d35aa440) |
| 13:35:11 | Hedera Testnet | Name the Drawbridge as the messenger's one client | 47,170 | ok | [`0x0032892b620161eec9083bc428315569e95325f806987de4f43763be7bfb3b11`](https://hashscan.io/testnet/transaction/0x0032892b620161eec9083bc428315569e95325f806987de4f43763be7bfb3b11) |
| 13:35:15 | Hedera Testnet | Deploy treasury | 405,186 | ok | [`0xe92276162d713e0939ae8c0b09a37bc22b710ee0640bfdea10916ed49360a101`](https://hashscan.io/testnet/transaction/0xe92276162d713e0939ae8c0b09a37bc22b710ee0640bfdea10916ed49360a101) |
| 13:35:20 | Hedera Testnet | Deploy troll | 415,273 | ok | [`0xc8b5473f4de7049837380ef662bb67837dcbb1698cebb520df6a90a8a87e260d`](https://hashscan.io/testnet/transaction/0xc8b5473f4de7049837380ef662bb67837dcbb1698cebb520df6a90a8a87e260d) |
| 13:35:23 | Hedera Testnet | Deploy creditwell | 534,161 | ok | [`0x246146eae1847db44b4260853e84604a69d0309d9fa01a392ae7deb882176260`](https://hashscan.io/testnet/transaction/0x246146eae1847db44b4260853e84604a69d0309d9fa01a392ae7deb882176260) |
| 13:35:27 | Hedera Testnet | Deploy pai | 2,628,059 | ok | [`0xdcbc0a41e434ddd7d484df17d8540bf5152ceeec6b474a1dc8b98f384aa0a752`](https://hashscan.io/testnet/transaction/0xdcbc0a41e434ddd7d484df17d8540bf5152ceeec6b474a1dc8b98f384aa0a752) |
| 13:35:31 | Hedera Testnet | Deploy drawbridge | 4,838,029 | ok | [`0x3ad4f2673d07f1e00b73bc2f7a98738b52ac3eae91f59e6e1e23969226a437b1`](https://hashscan.io/testnet/transaction/0x3ad4f2673d07f1e00b73bc2f7a98738b52ac3eae91f59e6e1e23969226a437b1) |
| 13:36:22 | Hedera Testnet | Create hbarPAI | 188,496 | ok | [`0x0c67bbdc4827baef5070e063bdbf4f9ca099afb5224dbdb80d5cc2fc6dc1b20d`](https://hashscan.io/testnet/transaction/0x0c67bbdc4827baef5070e063bdbf4f9ca099afb5224dbdb80d5cc2fc6dc1b20d) |
| 13:36:37 | Hedera Testnet | Propose the lane | 117,557 | ok | [`0x1620d379c1d347eb6e2cb8faeca7766ce7f46390c0eda569c89c4cca41ffe34e`](https://hashscan.io/testnet/transaction/0x1620d379c1d347eb6e2cb8faeca7766ce7f46390c0eda569c89c4cca41ffe34e) |
| 13:36:41 | Hedera Testnet | Set its daily limits | 149,531 | ok | [`0x842fb3b6f7e92924764930a93f564f3d03327729acb7c9ec80c15a50e9a2dc09`](https://hashscan.io/testnet/transaction/0x842fb3b6f7e92924764930a93f564f3d03327729acb7c9ec80c15a50e9a2dc09) |
| 13:36:44 | Hedera Testnet | Set its return fare | 50,997 | ok | [`0xa46dd3232b0b940cc4262f60b19a35f17e35b55391287161dc5a3f2412225ab9`](https://hashscan.io/testnet/transaction/0xa46dd3232b0b940cc4262f60b19a35f17e35b55391287161dc5a3f2412225ab9) |
| 13:36:48 | Hedera Testnet | Set its delivery gas | 109,946 | ok | [`0x310fa7da594454fb3a596978d89c79487576ebe93ae2d7d78aa4e5961c8a6873`](https://hashscan.io/testnet/transaction/0x310fa7da594454fb3a596978d89c79487576ebe93ae2d7d78aa4e5961c8a6873) |
| 13:36:53 | Hedera Testnet | Fill the moat | 43,231 | ok | [`0x89daad8591f8d3f9eff1a9a237a40b97ed4da1081f3d59f21a47ee0307832566`](https://hashscan.io/testnet/transaction/0x89daad8591f8d3f9eff1a9a237a40b97ed4da1081f3d59f21a47ee0307832566) |
| 13:36:57 | Hedera Testnet | Name the guardian | 52,584 | ok | [`0x9a0339ae97d35a72a88f1881e79895e7d51861c7d91f6f3bc7264b3302fc0eb7`](https://hashscan.io/testnet/transaction/0x9a0339ae97d35a72a88f1881e79895e7d51861c7d91f6f3bc7264b3302fc0eb7) |
| 13:37:01 | Hedera Testnet | Name the guardian | 52,047 | ok | [`0x686b4c1063c3f5115accc668044638cdd73310ed9f705a5822607e4459f550d4`](https://hashscan.io/testnet/transaction/0x686b4c1063c3f5115accc668044638cdd73310ed9f705a5822607e4459f550d4) |
| 13:37:15 | Hedera Testnet | Associate the well with USDC | 733,327 | ok | [`0x5c0a33020ebf6038be1fabcebdd81694023bfdfcad06a071584c375f266e6def`](https://hashscan.io/testnet/transaction/0x5c0a33020ebf6038be1fabcebdd81694023bfdfcad06a071584c375f266e6def) |
| 13:48:20 | Base Sepolia | Open the lane | 82,123 | ok | [`0xa176dfe66b57c705df9b2f34e6edf45f726616acc65c5696b0c147c12a5538d6`](https://sepolia.basescan.org/tx/0xa176dfe66b57c705df9b2f34e6edf45f726616acc65c5696b0c147c12a5538d6) |
| 13:50:39 | Hedera Testnet | Open the lane | 82,123 | ok | [`0x6576c853f838c499e34afac4dab9b6f6404459aa1e9a10ad43c98fec64459810`](https://hashscan.io/testnet/transaction/0x6576c853f838c499e34afac4dab9b6f6404459aa1e9a10ad43c98fec64459810) |
| 13:51:43 | Base Sepolia | Deploy the exchange | 1,336,854 | ok | [`0x916a0bcfa8e847e20a737f297600540a9cc8deb77eb0f4864dfa1182cbc9885f`](https://sepolia.basescan.org/tx/0x916a0bcfa8e847e20a737f297600540a9cc8deb77eb0f4864dfa1182cbc9885f) |
| 13:52:03 | Hedera Testnet | Deploy the exchange | 1,077,127 | ok | [`0xa319ad980741625cee8b8b2d41b75dad60eb25689f5ccbda36af758877a31e31`](https://hashscan.io/testnet/transaction/0xa319ad980741625cee8b8b2d41b75dad60eb25689f5ccbda36af758877a31e31) |
| 13:53:29 | Hedera Testnet | Associate the exchange with USDC and PAI | 1,446,784 | ok | [`0xde4c64d4fe309101f5323be3ab2c471ccc7f0c37b059f2575db5daf05ea698a4`](https://hashscan.io/testnet/transaction/0xde4c64d4fe309101f5323be3ab2c471ccc7f0c37b059f2575db5daf05ea698a4) |

## Test money

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 13:43:24 | Hedera Testnet | Swap 50 HBAR for USDC at SaucerSwap | 847,883 | ok | [`0xf5f78c3ea526088368f452de1c2c671f99def7ad086d0416f9ab25ec595a0934`](https://hashscan.io/testnet/transaction/0xf5f78c3ea526088368f452de1c2c671f99def7ad086d0416f9ab25ec595a0934) |
| 13:43:30 | Base Sepolia | Fund the carrier with 0.02 ETH | 21,000 | ok | [`0x893d7ebfe90ecfce7d8ecf35c47737d3c61cfd180cbec6885766976ac384159d`](https://sepolia.basescan.org/tx/0x893d7ebfe90ecfce7d8ecf35c47737d3c61cfd180cbec6885766976ac384159d) |
| 13:43:34 | Hedera Testnet | Fund the carrier with 150 HBAR | 607,855 | ok | [`0x9c307ca3dca20c2f5fc201a84cdd39a428c6ed876bba9f58786fdd7b6164b0be`](https://hashscan.io/testnet/transaction/0x9c307ca3dca20c2f5fc201a84cdd39a428c6ed876bba9f58786fdd7b6164b0be) |
| 14:04:55 | Base Sepolia | Fund the testnet guardian with 0.002 ETH | 21,000 | ok | [`0x076c654ed78d49c0a17964e78d4b80b7450bc62846635dbef83fd8d1498b34f5`](https://sepolia.basescan.org/tx/0x076c654ed78d49c0a17964e78d4b80b7450bc62846635dbef83fd8d1498b34f5) |
| 14:46:29 | Hedera Testnet | Fund the testnet guardian with 5 HBAR | 607,855 | ok | [`0x75b47b8a15ad1f6bf095294ec38d82e0254f45f24cb6aef1b6a1b8aaa528365a`](https://hashscan.io/testnet/transaction/0x75b47b8a15ad1f6bf095294ec38d82e0254f45f24cb6aef1b6a1b8aaa528365a) |

## Exchange

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 13:55:14 | Base Sepolia | Buy basePAI with 0.01 ETH | 313,257 | ok | [`0x03d7b078e47da9ff397403508a5500656e7e6565cd227c873c6d839343025257`](https://sepolia.basescan.org/tx/0x03d7b078e47da9ff397403508a5500656e7e6565cd227c873c6d839343025257) |
| 13:55:19 | Hedera Testnet | Buy hbarPAI with 60 HBAR | 1,712,623 | ok | [`0x053b9509ca595ef9efa605588e04b0fe2583b8f329b57e62e78e9c775fc5eb59`](https://hashscan.io/testnet/transaction/0x053b9509ca595ef9efa605588e04b0fe2583b8f329b57e62e78e9c775fc5eb59) |
| 13:55:46 | Base Sepolia | Allow the exchange 5 basePAI | 45,937 | ok | [`0x3bf95cafd8032744482e1232d24fe7fb533f76d72d0cb001726f11d1278020c6`](https://sepolia.basescan.org/tx/0x3bf95cafd8032744482e1232d24fe7fb533f76d72d0cb001726f11d1278020c6) |
| 13:55:47 | Base Sepolia | Sell basePAI 5 | 255,990 | ok | [`0xa89c2bf6e38691a461ee4f634721707815489b208d81166b6cb5362d4cadb384`](https://sepolia.basescan.org/tx/0xa89c2bf6e38691a461ee4f634721707815489b208d81166b6cb5362d4cadb384) |
| 13:55:47 | Hedera Testnet | Allow the exchange 0.3 hbarPAI | 727,020 | ok | [`0x1e8d9e9f0fa36bd44f147e5c6da3b1b279175c667bebec62d3832ae17e906264`](https://hashscan.io/testnet/transaction/0x1e8d9e9f0fa36bd44f147e5c6da3b1b279175c667bebec62d3832ae17e906264) |
| 13:55:51 | Hedera Testnet | Sell hbarPAI 0.3 | 1,693,057 | ok | [`0xa136ac66b3025f9578e959353ac445bcecbea4516ececf095fc0e98f8a93ac2b`](https://hashscan.io/testnet/transaction/0xa136ac66b3025f9578e959353ac445bcecbea4516ececf095fc0e98f8a93ac2b) |

## Crossings sent

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 13:55:53 | Base Sepolia | 5 PAI to Hedera Testnet, crossing 0xdb4125a39cdcf7d2b915ac99448e3bf817913e12fb6d6c8536c3a1d37eb472fe | 292,238 | ok | [`0xc4707bcf1556949d5f6b68784e41cfd6f9812398d61df146c25bfe0633a54878`](https://sepolia.basescan.org/tx/0xc4707bcf1556949d5f6b68784e41cfd6f9812398d61df146c25bfe0633a54878) |
| 13:55:55 | Base Sepolia | 5 PAI to Hedera Testnet, crossing 0x857b57c2cc9188bfb483f46a1a06592d165bd02459eb946e7879c715e97818d5 | 223,894 | ok | [`0x05bb280efe1f8075b9e45bea232f6e937821369f19b4677fe6c68963a0148120`](https://sepolia.basescan.org/tx/0x05bb280efe1f8075b9e45bea232f6e937821369f19b4677fe6c68963a0148120) |
| 13:55:57 | Base Sepolia | 5 PAI to Hedera Testnet, crossing 0x6dea24d4e9f720a72d42372b905ec84eabab7ea536a99feff46bb59f5d3246e9 | 223,894 | ok | [`0xa0749017f172126e3e91837714388285398716e814fda280448a16ac681776f8`](https://sepolia.basescan.org/tx/0xa0749017f172126e3e91837714388285398716e814fda280448a16ac681776f8) |
| 14:02:11 | Hedera Testnet | 4 PAI to Base Sepolia, crossing 0x86321e8265d912781a1111480b05a1ce73149539c750d39db7c4b1d16e413c6b | 249,269 | ok | [`0xdf741659840a1278262fbd3441657d664e339088998a368fd2705d2a109514f5`](https://hashscan.io/testnet/transaction/0xdf741659840a1278262fbd3441657d664e339088998a368fd2705d2a109514f5) |
| 14:02:14 | Hedera Testnet | 4 PAI to Base Sepolia, crossing 0xc4d994fe3cc706c9a469064c0e50ee3a46cce5ede4203aad411a2208df25b341 | 232,225 | ok | [`0x35ecd77a675d90eecc2f3d2f8b23a2fefdb3c8d8b6ba45305e2b17cf5f951b82`](https://hashscan.io/testnet/transaction/0x35ecd77a675d90eecc2f3d2f8b23a2fefdb3c8d8b6ba45305e2b17cf5f951b82) |
| 14:04:03 | Hedera Testnet | 2 PAI to Base Sepolia, crossing 0x3d0021e2c3287dae1e5b00f8fc2915d1d2ff0a20f2743db3ac1eace535d68dc9 | 232,225 | ok | [`0x8d53a82b4f6fe1a57469415b4c8ba8a0b3c40f4d8b0f8bd9557a05bd9a7250c8`](https://hashscan.io/testnet/transaction/0x8d53a82b4f6fe1a57469415b4c8ba8a0b3c40f4d8b0f8bd9557a05bd9a7250c8) |
| 14:19:09 | Base Sepolia | 1 PAI to Hedera Testnet, crossing 0xe3f9a1c476e564f64ca34963f1ce269561c30079fdd1802f73fbe547afdf15d4 | 223,995 | ok | [`0x344d5df770a64411a225cc20884e908bcb63ff5bc923d71d7717566becfc7146`](https://sepolia.basescan.org/tx/0x344d5df770a64411a225cc20884e908bcb63ff5bc923d71d7717566becfc7146) |

## Carrier

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 13:56:01 | Base Sepolia | The carrier collects its fees | 32,322 | ok | [`0x6dee866f7ac33a562ba63694408a01851e8c1300e22be12d969ad71ccb1a67dd`](https://sepolia.basescan.org/tx/0x6dee866f7ac33a562ba63694408a01851e8c1300e22be12d969ad71ccb1a67dd) |
| 14:01:23 | Hedera Testnet | The carrier delivers message 0xfce8cc31 here | 326,262 | ok | [`0x77560b49ab8d9155c0b7a1242675d6d3778d085ff6fb429721cf81cf6e85f548`](https://hashscan.io/testnet/transaction/0x77560b49ab8d9155c0b7a1242675d6d3778d085ff6fb429721cf81cf6e85f548) |
| 14:01:32 | Hedera Testnet | The carrier delivers message 0x7feeb8d7 here | 275,130 | ok | [`0xa95b6d863936555ab6b3c44ac2e45f176365989d8c0fa8cf5a99531cbd91cc9a`](https://hashscan.io/testnet/transaction/0xa95b6d863936555ab6b3c44ac2e45f176365989d8c0fa8cf5a99531cbd91cc9a) |
| 14:01:58 | Base Sepolia | The carrier delivers message 0xc1858e5d here | 118,522 | ok | [`0xb4a386db6bc4a2f2d48526c7fee08dde3dc61ec2306c1df4cdbc36fb5a32631d`](https://sepolia.basescan.org/tx/0xb4a386db6bc4a2f2d48526c7fee08dde3dc61ec2306c1df4cdbc36fb5a32631d) |
| 14:01:59 | Hedera Testnet | The carrier delivers message 0x998c8398 here | 275,142 | ok | [`0x675bb3b00e99ff33623d82073903f4f0b6d096e455f42590bedbf518d53bce48`](https://hashscan.io/testnet/transaction/0x675bb3b00e99ff33623d82073903f4f0b6d096e455f42590bedbf518d53bce48) |
| 14:02:05 | Base Sepolia | The carrier delivers message 0x3778ab8c here | 118,534 | ok | [`0x3cf8a3693cd23a83bb87abba1884e9dc62f5ef8e3719b51ced2b253faaacbac9`](https://sepolia.basescan.org/tx/0x3cf8a3693cd23a83bb87abba1884e9dc62f5ef8e3719b51ced2b253faaacbac9) |
| 14:02:31 | Base Sepolia | The carrier delivers message 0x2c592916 here | 118,522 | ok | [`0x03efde825f3f772bdf31e3afd348f034fcb7b954770649194c9b9f58d4ec8cfe`](https://sepolia.basescan.org/tx/0x03efde825f3f772bdf31e3afd348f034fcb7b954770649194c9b9f58d4ec8cfe) |
| 14:02:31 | Hedera Testnet | The carrier collects its fees | 32,322 | ok | [`0x4da28a52ba717709ab79f2217dc10495f83c408a7c9accc64358118986233409`](https://hashscan.io/testnet/transaction/0x4da28a52ba717709ab79f2217dc10495f83c408a7c9accc64358118986233409) |
| 14:03:00 | Base Sepolia | The carrier delivers message 0x3656828b here | 249,664 | ok | [`0x25ca475b85933799fc588ad7dbf806f1f1c70ca0279859198e7057ebeeea4509`](https://sepolia.basescan.org/tx/0x25ca475b85933799fc588ad7dbf806f1f1c70ca0279859198e7057ebeeea4509) |
| 14:03:04 | Base Sepolia | The carrier delivers message 0x817bed13 here | 249,832 | ok | [`0xaac02dcc9b83f0627e5b8f62dface6d4a230ead6182d57b3eee1ef590c68971f`](https://sepolia.basescan.org/tx/0xaac02dcc9b83f0627e5b8f62dface6d4a230ead6182d57b3eee1ef590c68971f) |
| 14:03:08 | Base Sepolia | The carrier collects its fees | 32,322 | ok | [`0x54c0e4959905667486837812797ab573b056c470bc1845efc601176f7653a982`](https://sepolia.basescan.org/tx/0x54c0e4959905667486837812797ab573b056c470bc1845efc601176f7653a982) |
| 14:05:05 | Hedera Testnet | The carrier delivers message 0x528739b6 here | 118,534 | ok | [`0x4e6ca8b59efef2d14c9d5c3b681d7dd77efd12449816a2ce11be6e9b202ff5e9`](https://hashscan.io/testnet/transaction/0x4e6ca8b59efef2d14c9d5c3b681d7dd77efd12449816a2ce11be6e9b202ff5e9) |
| 14:05:11 | Hedera Testnet | The carrier delivers message 0x6da3e50e here | 118,534 | ok | [`0xaa6036bd4a76f35f964caa5446928be8f7617c6c9671e8fc8de6bc53b8b26744`](https://hashscan.io/testnet/transaction/0xaa6036bd4a76f35f964caa5446928be8f7617c6c9671e8fc8de6bc53b8b26744) |
| 14:07:05 | Base Sepolia | The carrier delivers message 0xcba9849d here | 249,796 | ok | [`0xb4286ebc77922f7d46910b97ea993d3e255f3c38c331f93c18ba943fbf005817`](https://sepolia.basescan.org/tx/0xb4286ebc77922f7d46910b97ea993d3e255f3c38c331f93c18ba943fbf005817) |
| 14:10:31 | Hedera Testnet | The carrier delivers message 0xd1891b9c here | 118,510 | ok | [`0x6a552d6f983814847f25d6aa5ec5d226d0dba5f0dfe530559fdd1bf82ec7a81a`](https://hashscan.io/testnet/transaction/0x6a552d6f983814847f25d6aa5ec5d226d0dba5f0dfe530559fdd1bf82ec7a81a) |
| 14:12:50 | Hedera Testnet | The carrier collects its fees | 32,322 | ok | [`0xddc3d8f16ba6d45a91d4ad2b066659dd191d94e248bfd99b0f59ffb4ec7512d5`](https://hashscan.io/testnet/transaction/0xddc3d8f16ba6d45a91d4ad2b066659dd191d94e248bfd99b0f59ffb4ec7512d5) |
| 14:13:15 | Base Sepolia | The carrier collects its fees | 32,322 | ok | [`0x100d06e690f0ff774b3d8d1d320f6cbde8e114daec15669ca9e15b73e153a6ab`](https://sepolia.basescan.org/tx/0x100d06e690f0ff774b3d8d1d320f6cbde8e114daec15669ca9e15b73e153a6ab) |
| 14:19:28 | Base Sepolia | The carrier collects its fees | 32,322 | ok | [`0x4b877c53310f973eaeb089fc47128f9725bb5e042efc8895e67073687190eacb`](https://sepolia.basescan.org/tx/0x4b877c53310f973eaeb089fc47128f9725bb5e042efc8895e67073687190eacb) |
| 14:21:31 | Hedera Testnet | The carrier delivers message 0x47bb0754 here | 267,270 | ok | [`0xdf266520e9c72c088f5f3ae16043ab19012038d76a987c24e21c95828e1114f7`](https://hashscan.io/testnet/transaction/0xdf266520e9c72c088f5f3ae16043ab19012038d76a987c24e21c95828e1114f7) |
| 14:22:22 | Base Sepolia | The carrier delivers message 0x26293249 here | 156,452 | ok | [`0x361792294f19265214b8d1947546096ec78641e9528922a8ba349829843e05da`](https://sepolia.basescan.org/tx/0x361792294f19265214b8d1947546096ec78641e9528922a8ba349829843e05da) |

## Redemptions

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 14:03:40 | Base Sepolia | Redeem 5 PAI for USDC | 82,159 | ok | [`0x5914cc78123bcbff9356e894c2566e0617ba266e9b3c2ad97714c7dd58efd00f`](https://sepolia.basescan.org/tx/0x5914cc78123bcbff9356e894c2566e0617ba266e9b3c2ad97714c7dd58efd00f) |
| 14:03:50 | Hedera Testnet | Redeem 0.3 PAI: refused, the well held 0.240246 USDC | 80,412 | reverted | [`0x830b9f69d196b43bcd88f562f88e6dec9150c716b44f9644ac5fb156c338b6df`](https://hashscan.io/testnet/transaction/0x830b9f69d196b43bcd88f562f88e6dec9150c716b44f9644ac5fb156c338b6df) |
| 14:04:20 | Hedera Testnet | Redeem 0.1 PAI for USDC | 82,675 | ok | [`0xffa58f734b606ce26d5cb84e72d3c5721210c960af66d645d52ed597df8fa57a`](https://hashscan.io/testnet/transaction/0xffa58f734b606ce26d5cb84e72d3c5721210c960af66d645d52ed597df8fa57a) |

## Brakes

| UTC | Chain | What | Gas | Result | Transaction |
|---|---|---|---:|---|---|
| 14:05:00 | Base Sepolia | Guardian: halt | 49,604 | ok | [`0xce3d36f8bc9a45053fb7a0816558c5cd4cf42d934eedfa210250ff5150613ae2`](https://sepolia.basescan.org/tx/0xce3d36f8bc9a45053fb7a0816558c5cd4cf42d934eedfa210250ff5150613ae2) |
| 14:06:43 | Base Sepolia | Guardian: unhalt | 25,562 | ok | [`0x76a64d83fe30a545f065eea2634f13c4096f2096c9e56119ef6bcab2f5aa630e`](https://sepolia.basescan.org/tx/0x76a64d83fe30a545f065eea2634f13c4096f2096c9e56119ef6bcab2f5aa630e) |
| 14:46:35 | Base Sepolia | Guardian: stop issuing PAI for USDC | 33,583 | ok | [`0x25c4bde4def6373fe8d824f7de634e8d4f253b917f5f26c298652f662dce6199`](https://sepolia.basescan.org/tx/0x25c4bde4def6373fe8d824f7de634e8d4f253b917f5f26c298652f662dce6199) |
| 14:46:37 | Base Sepolia | Guardian: restart issuing PAI for USDC | 30,438 | ok | [`0xda0bc9ec52a3729c2de8a9c9ed810f9564b0d0f94a9e56f107d92cfbb7333e55`](https://sepolia.basescan.org/tx/0xda0bc9ec52a3729c2de8a9c9ed810f9564b0d0f94a9e56f107d92cfbb7333e55) |
| 14:46:37 | Hedera Testnet | Guardian: stop issuing PAI for USDC | 33,494 | ok | [`0x39a274d26c07a44fd5c4b22cd210e62b84e68defd1d14d7f6a07f2b921ba829f`](https://hashscan.io/testnet/transaction/0x39a274d26c07a44fd5c4b22cd210e62b84e68defd1d14d7f6a07f2b921ba829f) |
| 14:46:41 | Hedera Testnet | Guardian: restart issuing PAI for USDC | 30,416 | ok | [`0xaf84a52a4cba4b97c67b8766ec695e5e0cd5d85177969a1ede0e6b7a83c50e8d`](https://hashscan.io/testnet/transaction/0xaf84a52a4cba4b97c67b8766ec695e5e0cd5d85177969a1ede0e6b7a83c50e8d) |
