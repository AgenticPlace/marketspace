# Contracts

These are the addresses the pages use, read from the chains on 2026-12-31. The same list, for programs, is in [agent.json](https://agenticplace.pythai.net/marketspace/main/agent.json) and in [the map](suite/mainnet.json). Who signed each, and what is not deployed: [What is live, and where](mainnet.md).

## Ethereum: names

<!-- map:names -->

ENS's own contracts below these: [ENS underneath](ens-v2.md).

## Base: agents

<!-- map:agents -->

## The PAI bridge: not deployed

<!-- map:bridge -->

## The factory

<!-- map:factory -->

## Checking the code yourself

[Sourcify](https://sourcify.dev) compares published source with the code at an address. Read on 2026-12-29:

- **SovereignNames and our contracts on Base:** the published source matches the deployed code.
- **The names registry:** not listed there. It is a small proxy made by ENS's factory that points at ENS's registry code.

A match shows that you are reading the real source. It does not show that the source is free of faults: **none of our contracts has had an outside audit.**

Every source, whole: [Sources](sources.md). Repository: [the agent contracts](https://github.com/AgenticPlace/marketspace/tree/main/contracts/inft4) and [the names contracts](https://github.com/AgenticPlace/marketspace/tree/main/ens/contracts).
