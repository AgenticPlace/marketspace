# What is live, and where

Read from the chains on 2026-12-31. A row says **live** only when the address holds code today. `deploy/check_mainnet_map.py` asks the chains again, and [the map as data](suite/mainnet.json) is what it checks.

| Chain | What | Signed by | State |
|---|---|---|---|
| **Ethereum** | the prefix minter of mindx.eth: prefix.mindx.eth | mindx.eth | **live** since 2026-12-25, blocks 26707290 to 26707383; open and locked |
| **Base** | the agent contracts: iNFT, Agency, THOT, THlNK, dNFT and their companions | bankon.eth | **live**; 4 iNFTs minted when read |
| **Base and Hedera** | the PAI bridge | bankon.eth, when it signs | **not deployed**; live on the test networks since 2026-12-28 |
| **Hedera** | nothing of ours | | not deployed |
| **Solana, through ar.io** | bankon.ar.io, overlord.ar.io, spintrade.ar.io, deltaverse.ar.io | one Solflare wallet | owned; prefixes are minted from it |

Ethereum holds the names. Base holds the agents. They are two launches by two signers, and neither can act for the other. See [Who signs](signers.md).

## Ethereum: the prefix minter

<!-- map:names -->

How it works, and every call: [The prefix minter](prefix-minter.md). What it stands on: [ENS underneath](ens-v2.md).

## Base: the agents

<!-- map:agents -->

Contract by contract: [The contracts on Base](base.md).

## The PAI bridge: prepared, not deployed

<!-- map:bridge -->

The addresses for Base and Hedera are known in advance and were empty on both chains when read. See [The PAI bridge](bridge.md).

## The factory

<!-- map:factory -->

## Not deployed

- **A registry of our own for bankon.eth names.** Superseded on 2026-12-15, when mindx.eth became the prefix minter. See [bankon.eth today](bankon-eth.md).
- **The agent contracts on Ethereum, 0G and Hedera**, and the BANKON PYTHAI and MASTERMIND tokens. They wait in [the handoff](handoff.md).

None of our contracts has had an outside audit.
