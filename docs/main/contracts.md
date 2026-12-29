# Contracts

These are the addresses the pages use. The same list, for programs, is in [agent.json](https://agenticplace.pythai.net/marketspace/main/agent.json).

## Ethereum

| Contract | What it does | Address |
|---|---|---|
| SovereignNames | sells and mints names under mindx.eth | [0x6665a32C4E10131dB66f693CDF00fa01191b6666](https://etherscan.io/address/0x6665a32C4E10131dB66f693CDF00fa01191b6666) |
| The names registry | ENS's own registry code, holding the names | [0x66600D1e6a6893C03026A7E232c5a949eE291666](https://etherscan.io/address/0x66600D1e6a6893C03026A7E232c5a949eE291666) |

## Base

| Contract | What it does | Address |
|---|---|---|
| iNFT_7857 | the agent tokens | [0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88](https://basescan.org/address/0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88) |
| Agency | mints an iNFT for you, for one fee | [0x77AE89c2042777Ad87917922Fb820d79f0619777](https://basescan.org/address/0x77AE89c2042777Ad87917922Fb820d79f0619777) |
| THOT_v3 | the memories | [0x88877Da0d977536504375DC79c9b36b3465ab888](https://basescan.org/address/0x88877Da0d977536504375DC79c9b36b3465ab888) |
| iNFTEvolution | an agent's versions | [0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6](https://basescan.org/address/0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6) |
| dNFTEvolution | the dNFT | [0xd7857C2F393FE0cD100879e115C52F9997b30EAC](https://basescan.org/address/0xd7857C2F393FE0cD100879e115C52F9997b30EAC) |
| iNFTAttributes | an agent's named facts | [0xa78572B180EBD53B0e3A7Fc69c031827C3050e43](https://basescan.org/address/0xa78572B180EBD53B0e3A7Fc69c031827C3050e43) |
| ERC6551Registry | opens an iNFT's account | [0x655147068AB83b996183f597c2d68816c6A93E92](https://basescan.org/address/0x655147068AB83b996183f597c2d68816c6A93E92) |
| iNFTAccount | the code every such account runs | [0xa65511eb1e10D994FeE7E4cD4ecA34236709A707](https://basescan.org/address/0xa65511eb1e10D994FeE7E4cD4ecA34236709A707) |
| ERC-8004 registry | the public list of agents; **not ours** | [0x8004A169FB4a3325136EB29fA0ceB6D2e539a432](https://basescan.org/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432) |

## Checking the code yourself

[Sourcify](https://sourcify.dev) compares published source with the code at an address. Read on 2026-12-29:

- **SovereignNames and our eight contracts on Base:** the published source matches the deployed code.
- **The names registry:** not listed there. It is a small proxy made by ENS's factory that points at ENS's registry code.

A match shows that you are reading the real source. It does not show that the source is free of faults: **none of our contracts has had an outside audit.**

Source: [the agent contracts](https://github.com/AgenticPlace/marketspace/tree/main/contracts/inft4) and [the names contracts](https://github.com/AgenticPlace/marketspace/tree/main/ens/contracts).
