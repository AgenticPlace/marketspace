# The test network book

Everything was built and proven on test networks first. That work is **done and complete**, and its book is kept as it was: [the test network documentation](https://agenticplace.pythai.net/marketspace/docs/).

Nothing in that book is a statement about mainnet. This table says what each part became.

| On the test networks | What it became |
|---|---|
| agenticplace.eth and agent-8004.agenticplace.eth on Sepolia | the pattern for names on mainnet. ENS later replaced its Sepolia contracts, so those names no longer resolve |
| AgentNames, the first registrar, on Sepolia | **SovereignNames**, the [prefix minter](prefix-minter.md) on Ethereum |
| A test copy of bankon.eth on Sepolia, with names under it | not carried over: [mindx.eth mints, bankon.eth does not](bankon-eth.md) |
| NameEscrow, mintPAI and the name desk on Base Sepolia | not carried over. Names are paid in ETH, straight to the minter |
| The iNFT suite on Base Sepolia and Hedera testnet | the [contracts on Base](base.md), with THOT_v3 in place of THOT_v1 |
| The Drawbridge on Base Sepolia and Hedera testnet, over LayerZero | [PAIbridge](bridge.md), over our own messenger; still on test networks |
| ERC-8004 agentId 222 on Hedera testnet | agents are listed on Base. Hedera's mainnet has no ERC-8004 registry |
| The Uniswap fee hook, the agent runtime, x402 payments | stay in the test network book |

## The first page of that book for names

[ENS contribution](https://agenticplace.pythai.net/marketspace/docs/ens/README.html) describes the Sepolia work as it stood in early December 2026. Its mainnet counterpart is [The prefix minter](prefix-minter.md) and [ENS underneath](ens-v2.md).

## Still running there

The bridge's test deployment is live and is where a new version is tried first. See [The PAI bridge](bridge.md).
