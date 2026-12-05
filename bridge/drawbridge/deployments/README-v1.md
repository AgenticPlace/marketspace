# DrawbridgeV2 deployments: contracts mapped to source and transactions

> **Superseded on 2026-12-05** by the second deployment: [README.md](README.md). These contracts still exist on chain and are no longer used. Source links point at the commit they were deployed from (`7dfcce7`).

Testnet, 2026-12-04. Machine-readable record: [testnet.json](testnet-v1.json) (constructor args, every transaction). Raw Foundry broadcast records: [tx-records/](tx-records/). Every deployed contract carries `@custom:technical` and `@custom:deployments` pointing at [../TECHNICAL.md](../TECHNICAL.md) and here.

Same address on both chains (Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`, deployer agent-8004). Compiler: solc 0.8.26, via_ir, optimizer 200. All verified as exact matches (runtime and creation bytecode).

| Chain | Contract | Address | Source | Deploy tx | Verified source |
|---|---|---|---|---|---|
| Base Sepolia | RoyalT | `0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8` | [src/royalt.sol:13](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/royalt.sol#L13) | [0x62f48613…](https://base-sepolia.blockscout.com/tx/0x62f4861302b943becafff11ce286cb5e6c91d03e7034ee03fd536bf577c781d8) | [explorer](https://base-sepolia.blockscout.com/address/0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8) |
| Base Sepolia | Troll | `0x469c763A709082c775f0505F750b1A7591DC0d75` | [src/troll.sol:15](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/troll.sol#L15) | [0xf4dfbbfd…](https://base-sepolia.blockscout.com/tx/0xf4dfbbfd8c0dff13e9f22489084dde49f448167dd470d88af778267a28e9e000) | [explorer](https://base-sepolia.blockscout.com/address/0x469c763A709082c775f0505F750b1A7591DC0d75?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0x469c763A709082c775f0505F750b1A7591DC0d75) |
| Base Sepolia | CreditWell | `0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d` | [src/credit_well.sol:23](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/credit_well.sol#L23) | [0x39ca1322…](https://base-sepolia.blockscout.com/tx/0x39ca1322254d2671a8f49cac912abadec05f9611e7a1123580fd84c8eb9ef196) | [explorer](https://base-sepolia.blockscout.com/address/0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d) |
| Base Sepolia | Treasury (phi fees; only bankon.eth redeems) | `0xe0b30fFE1E1B08E0Fed63A7606a586d1a8C161C5` | [src/treasury.sol](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/treasury.sol) | [0x981d7bae…](https://base-sepolia.blockscout.com/tx/0x981d7baea8d865792b14d374cf8ad659318cff2de5b39c84ced8ad1c431dbea2) | [explorer](https://base-sepolia.blockscout.com/address/0xe0b30fFE1E1B08E0Fed63A7606a586d1a8C161C5?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0xe0b30fFE1E1B08E0Fed63A7606a586d1a8C161C5) |
| Base Sepolia | swapPAI (redeem as ETH, pay with ETH) | `0x38885F729880F5485B9325B4d5eb05e7Fe326fB3` | [src/swap_pai.sol](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/swap_pai.sol) | [0xacb2512c…](https://base-sepolia.blockscout.com/tx/0xacb2512cbefa6c28960980d8082fc33fe3446e93ae90c1651ac4eeb4b1306cb1) | [explorer](https://base-sepolia.blockscout.com/address/0x38885F729880F5485B9325B4d5eb05e7Fe326fB3?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0x38885F729880F5485B9325B4d5eb05e7Fe326fB3) |
| Base Sepolia | basePAI (on-chain symbol PAI; contract `PAIm`) | `0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3` | [src/pai_multichain.sol:12](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/pai_multichain.sol#L12) | [0x85d23eb0…](https://base-sepolia.blockscout.com/tx/0x85d23eb06e48e551836ba939722ece0fdcb04c993911be238b0630bad25af1f4) | [explorer](https://base-sepolia.blockscout.com/address/0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3) |
| Base Sepolia | DrawbridgeV2 | `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39` | [src/drawbridge.sol:29](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/drawbridge.sol#L29) | [0xba759f43…](https://base-sepolia.blockscout.com/tx/0xba759f431053c813b6304b31c6eb60716bba674ea7fc4d52ade6ecb573e46692) | [explorer](https://base-sepolia.blockscout.com/address/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39?tab=contract) · [Sourcify](https://repo.sourcify.dev/84532/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39) |
| Hedera testnet | RoyalT | `0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8` | [src/royalt.sol:13](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/royalt.sol#L13) | [0xec0b3e2b…](https://hashscan.io/testnet/transaction/0xec0b3e2b576a7d620ef3f6f9dac634cb41a1ade46af05babee77aedfad24cea3) | [explorer](https://hashscan.io/testnet/contract/0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8) · [Sourcify](https://repo.sourcify.dev/296/0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8) |
| Hedera testnet | Troll | `0x469c763A709082c775f0505F750b1A7591DC0d75` | [src/troll.sol:15](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/troll.sol#L15) | [0x51408257…](https://hashscan.io/testnet/transaction/0x514082576ce8221b9e7fa71213d1fb5d50973def6bcf3a8cd5e86c8853d34710) | [explorer](https://hashscan.io/testnet/contract/0x469c763A709082c775f0505F750b1A7591DC0d75) · [Sourcify](https://repo.sourcify.dev/296/0x469c763A709082c775f0505F750b1A7591DC0d75) |
| Hedera testnet | HPAI · hbarPAI adapter (HTS token 0.0.11725983, on-chain symbol hPAI) | `0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3` | [src/hpai_hedera.sol:25](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/hpai_hedera.sol#L25) | [0x5b63d691…](https://hashscan.io/testnet/transaction/0x5b63d691128e820cbb068da5112a748a2601adae8aba9cba288c8843b44ad6df) | [explorer](https://hashscan.io/testnet/contract/0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3) · [Sourcify](https://repo.sourcify.dev/296/0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3) |
| Hedera testnet | DrawbridgeV2 | `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39` | [src/drawbridge.sol:29](https://github.com/AgenticPlace/marketspace/blob/7dfcce7/bridge/drawbridge/src/drawbridge.sol#L29) | [0x6c37ea27…](https://hashscan.io/testnet/transaction/0x6c37ea27f89d6613b1ade49f27596d6454c2e40538b3c68dc564fdc180604732) | [explorer](https://hashscan.io/testnet/contract/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39) · [Sourcify](https://repo.sourcify.dev/296/0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39) |

hbarPAI token: `0x0000000000000000000000000000000000b2eC9F` = [0.0.11725983](https://hashscan.io/testnet/token/0.0.11725983) (HTS, 6 dp, treasury the HPAI adapter).

**Roles:** Base owner and LayerZero delegate: the HITL governed account `0x2B18…cBa2` since 2026-12-04 ([tx 0xd497…18c1](https://base-sepolia.blockscout.com/tx/0xd4977cfc4b47a3fbb8d3b4766332f6b70b6777a73c2cf013594aec5ca72e18c1); agent-8004 was the interim owner at deploy), guardian bankon.eth; Hedera owner and guardian bankon.eth. Lanes Base ↔ Hedera active, 1,000 PAI per day each way; 0G lanes proposed only.

## Configuration and activation transactions

**Base Sepolia**

- Create3d bootstrap via Nick's CREATE2 factory (canonical runtime 0xf037…63a7): [0xdeca8de6d6…](https://base-sepolia.blockscout.com/tx/0xdeca8de6d6f5f5cd72dd80c74a18fd0799f186bb76ae620d25cdc374f7304155)
- proposeLane(uint32,bytes32): [0x02898384d2…](https://base-sepolia.blockscout.com/tx/0x02898384d2a40d25ccff04f9d603cd718a76b217de89ffdc52e617697e9b9084)
- setLimits(uint32,uint128,uint128,uint64): [0xd212f8ec88…](https://base-sepolia.blockscout.com/tx/0xd212f8ec8886de675698c7517b87f916c766c6374dbc30611a7e830348d35c89)
- setEnforcedOptions((uint32,uint16,bytes)[]): [0x691e8d7717…](https://base-sepolia.blockscout.com/tx/0x691e8d77175463a98ad7b0ce369b564223b53d9bf836e7426e365d9c34da1735)
- proposeLane(uint32,bytes32): [0x30f0b0c955…](https://base-sepolia.blockscout.com/tx/0x30f0b0c9551b49a2b748c28e16df51b27d3431ae919500aff653f1c7b1e76205)
- setLimits(uint32,uint128,uint128,uint64): [0x8e2304a256…](https://base-sepolia.blockscout.com/tx/0x8e2304a25639308b7ad1a5eb9e25b0aed4b3b0b02db7bf3f6dc8307b6dd12ab7)
- setEnforcedOptions((uint32,uint16,bytes)[]): [0x0c9f6b9461…](https://base-sepolia.blockscout.com/tx/0x0c9f6b9461d5ddf65bd888110c20954c466735065173e877b5ff919f4985d6e8)
- moat seed (value): [0x251c63a0ae…](https://base-sepolia.blockscout.com/tx/0x251c63a0ae2905ceae99aa84e7be6d00c51e10ce678ae097fc30cb15792475a7)
- setGuardian(address): [0xfa41e3e553…](https://base-sepolia.blockscout.com/tx/0xfa41e3e553e923555c7505641aac292c560d634a50355dd44d915292fe334eca)
- activateLane(40285) Hedera: [0x39d466a225…](https://base-sepolia.blockscout.com/tx/0x39d466a2259af2549131a40f8d3d512f01cbbf7f2f0d2e2ca767799062d126e8)

**Hedera testnet**

- proposeLane(uint32,bytes32): [0x18243c5946…](https://hashscan.io/testnet/transaction/0x18243c594653d0bbb5912a786c2fbf75a636ed61059ccdc15cc923352caf84b1)
- setLimits(uint32,uint128,uint128,uint64): [0x1866c72497…](https://hashscan.io/testnet/transaction/0x1866c72497251ba16f4aa0faba6fe6863539df5be4b515ecbc91ffe9ae345602)
- setEnforcedOptions((uint32,uint16,bytes)[]): [0x85ad9c89ff…](https://hashscan.io/testnet/transaction/0x85ad9c89ff6f1f31f419184533e80ac1823640f046cd3a89d73fed3ff7917c3c)
- proposeLane(uint32,bytes32): [0x26f04cb0a9…](https://hashscan.io/testnet/transaction/0x26f04cb0a9cd3c3fd5fff4793d23f4184074fb73efaa08eb35fcc9c5a923d242)
- setLimits(uint32,uint128,uint128,uint64): [0xfcb0ab3d34…](https://hashscan.io/testnet/transaction/0xfcb0ab3d344833cb8ab1bbf2a1840175523faf1a1550e5feee2238b076fa2908)
- setEnforcedOptions((uint32,uint16,bytes)[]): [0x342a5b6f35…](https://hashscan.io/testnet/transaction/0x342a5b6f3569d9517eb084db0ca3919d9dbf3e0a9e44dfc63597fa909d4e51dd)
- moat seed (value): [0x0eb6c9dcec…](https://hashscan.io/testnet/transaction/0x0eb6c9dcecf8baeef7d6ea6a09bd9fc3d3db403fc0dce8dcdd448244be018a7b)
- setGuardian(address): [0xb35c637d2d…](https://hashscan.io/testnet/transaction/0xb35c637d2d079f3225b6011700eb04685ce4b13cf8ffc6370d62010498d84876)
- transferOwnership(address): [0xeaf4f22e2c…](https://hashscan.io/testnet/transaction/0xeaf4f22e2c8a938b58b18aaf4d54f27a5667e9b3ecca81401c00980fbf8a4178)
- HPAI.init() with 10 HBAR: reverted, HTS createFungibleToken rc 9 INSUFFICIENT_TX_FEE (FINDINGS 30): [0xe71369061f…](https://hashscan.io/testnet/transaction/0xe71369061f1be40ec8535cb50ae25a9d1728905544ea67f0237cf4c16eb13fbb) (reverted)
- HPAI.init() with 35 HBAR: hPAI token created: [0xbbd1fc77ee…](https://hashscan.io/testnet/transaction/0xbbd1fc77eeaf8543197359090dd2015517f544adf5cfa0a4f8a6103809d31b9a)
- activateLane(40245) Base: [0x8f3a07686c…](https://hashscan.io/testnet/transaction/0x8f3a07686cfe2588481bff09758676231a67ababd5365764ac1e88d398b26707)

## First live crossings

**Base -> Hedera**, 1 basePAI -> 1 hbarPAI, crossing `0xf88bab2312…`

- approve 1 USDC: [0xd1a61a2784…](https://base-sepolia.blockscout.com/tx/0xd1a61a2784585a38d85c99ceffdbf0a49afd4a76d9d2aeff006f6a7b9b9040de)
- deposit 1 USDC -> 1 basePAI: [0x345e34416f…](https://base-sepolia.blockscout.com/tx/0x345e34416fb3d8a11800d77159da5bcdf14e94402acc6f790c1a96024058b73c)
- raise (1st try, malformed options; reverted, nothing burned): [0x99fc98f26b…](https://base-sepolia.blockscout.com/tx/0x99fc98f26b10b2f71e58927feeef948ed72febf16d529f39db06ed09cd957de3)
- raise: burn 1 basePAI, send: [0x211cb4ff39…](https://base-sepolia.blockscout.com/tx/0x211cb4ff394bed6bcf6fe71e5a16efc28776bc7456f4ce7e09c4493ad51ced97)
- delivered: 1 hbarPAI minted on Hedera: [0x0f0ccd7087…](https://hashscan.io/testnet/transaction/0x0f0ccd708721d36b965a45cf28d3b7ae6bbb8b459fe0d63e5fd993b80a9c9830)
- confirmed: crossing closed on Base: [0x90638c0099…](https://base-sepolia.blockscout.com/tx/0x90638c009985e17fd098b45fe765db8645bb2b91956056d9612c838cdce74611)

**Hedera -> Base**, 1 hbarPAI -> 1 basePAI, crossing `0xf558fdbbb2…`

- raise: burn 1 hbarPAI, send: [0xf7f3182589…](https://hashscan.io/testnet/transaction/0xf7f318258973ae889af29934cbe40af78a6c30ec6f1b1f6d6b04280cb15ac494)
- delivered: 1 basePAI minted on Base: [0x4d861c6a26…](https://base-sepolia.blockscout.com/tx/0x4d861c6a2661d4bc3232583067bd5323d59f364ad3a7764f64576517d69365d0)
- confirmed: crossing closed on Hedera: [0x1fa8d6e6de…](https://hashscan.io/testnet/transaction/0x1fa8d6e6de8d636dd40528e75de29b81b64d6bb3c474a1bf9c2115c8143b9009)
- redeem 1 basePAI -> 1 USDC: [0x689c56ce3c…](https://base-sepolia.blockscout.com/tx/0x689c56ce3c49c59c8855f6ceff3e7191622ea736bdafe69e120d3a4f9c85b1e5)

Logs: [drawbridge-deploy-testnet.log](../../../test/logs/2026-12-04/drawbridge-deploy-testnet.log), [drawbridge-live-crossings.log](../../../test/logs/2026-12-04/drawbridge-live-crossings.log).

## Governance: the Base HITL governed account

| Chain | Contract | Address | Deploy tx | Status |
|---|---|---|---|---|
| Base Sepolia | Bloxchain BasicAccount clone (agent-8004's HITL governed account; the Drawbridge's decided owner) | `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2` | [0xfe0e7cca…](https://base-sepolia.blockscout.com/tx/0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad) | minted 2026-12-04; handoff steps 2–7 pending ([TECHNICAL.md §13](../TECHNICAL.md#13-governance-the-hitl-governed-account-and-the-handoff)) |

The account's code is Bloxchain's audited BasicAccount behind an EIP-1167 clone (factory `0xd0b7…8da8`, implementation `0xcd82…7402`, both official, MPL-2.0); not ours to verify.

## Gas and cost of each crossing

Computed from receipts by `node bridge/drawbridge/script/crossing-costs.mjs --write` (stored in `testnet.json` → `costs`); explained in [TECHNICAL.md §14](../TECHNICAL.md#14-gas-and-cost-of-every-hop).

| | Base → Hedera | Hedera → Base |
|---|---|---|
| Sender's gas | 696,046 gas · 0.0000041765 ETH | 468,441 gas · 0.81040 HBAR |
| LayerZero fee | 0.00019544 ETH | 2.2392 HBAR |
| Troll fee | 0.0000030220 ETH | 0.85056 HBAR |
| **Sender's total** | **0.00020264 ETH** | **3.9001 HBAR** |
| Delivery gas (executor) | 1,099,793 on Hedera | 372,276 on Base |
| Return fee (destination moat) | 2.1460 HBAR | 0.00011374 ETH |
| Confirmation gas (executor) | 85,687 on Base | 72,015 on Hedera |
| Gas, all hops | 1,881,526 | 912,732 |
