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

## The whole of that book, part by part

Every part of the test network book is either carried into this one or kept there as a record. Nothing is left between the two.

| Part of the test network book | In this book | Otherwise |
|---|---|---|
| 1. Start here: the submission, pre-existing work, architecture | [What is live, and where](mainnet.md), [Who signs](signers.md) | the submission papers stay there, as the record of the event |
| The 100 year plan | named in [Two versions of the minter](versions.md) as planned | a roadmap, not built |
| 2. The agent: the runtime, x402, the vault, the markets page | [Run your own agent](builders.md) | the runtime and its ledger stay there; they ran on test networks |
| 3. The bridge: design, the Drawbridge, audits, findings, load | [The PAI bridge](bridge.md), [The bridge's contracts](bridge-contracts.md), [Records](records.md) | the first bridge, over LayerZero, stays there |
| 4. Identity and contracts: iNFT, THOT, Agency, Create3d | [The contracts on Base](base.md), [Sources](sources.md), [Mint an iNFT](inft.md), [Mint a THOT](thot.md), [Mint a dNFT](dnft.md) | THOT_v1 stays there; it was on Hedera testnet only |
| ENS: the plan, the records, the scripts, the tests | [The prefix minter](prefix-minter.md), [ENS underneath](ens-v2.md), [Mint yourname.mindx.eth](name.md) | the Sepolia scripts and logs stay there |
| The name desk, NameEscrow and mintPAI | [Paying in PAI: paimint](paimint.md) for what paying in PAI is now | the desk and its contracts were not carried over |
| bankon.eth on Sepolia, and the bankon.eth records | [bankon.eth today](bankon-eth.md) | the test copy stays there |
| Slots under overlord, and submissions | [Slots and submissions](slots.md), [bankon.ar.io and its minter](bankon-ario.md) | [the page as written](rec-overlord-slots.html) |
| The OVERLORD handoff of the suite | [The OVERLORD handoff](handoff.md) | the Hedera testnet section stays there |
| Cryptonomics, the permagent, what an iNFT can hold | [What it costs](costs.md), [Every part is a mint](mints.md), [Manage what you have minted](manage.md) | the design essays stay there |
| 5. Partners: Hedera, Uniswap, the prize tracks | none | all of it stays there; it answers the event, not mainnet |
| 6. Operations: the operator's to-do, the roadmap | [The OVERLORD handoff](handoff.md) | the old to-do is closed by it |

## The first page of that book for names

[ENS contribution](https://agenticplace.pythai.net/marketspace/docs/ens/README.html) describes the Sepolia work as it stood in early December 2026. Its mainnet counterpart is [The prefix minter](prefix-minter.md) and [ENS underneath](ens-v2.md).

## Still running there

The bridge's test deployment is live and is where a new version is tried first. See [The PAI bridge](bridge.md).
