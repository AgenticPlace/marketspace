# ens/config: protocol addresses per network

The script takes every contract address from one of these files (`CONFIG`, default `sepolia.json`). Its `check` command reads each one back from the chain before anything else is done.

| File | Network | Used for |
|---|---|---|
| [`sepolia.json`](sepolia.json) | Sepolia (11155111) | everything that is live: `agenticplace.eth` and its subnames |
| [`mainnet.json`](mainnet.json) | Ethereum (1) | the `bankon.eth` path, simulated and rehearsed only. Adds `v1`: the two ENSv1 contracts the migration uses |

## Fields
| Field | Meaning |
|---|---|
| `chainId` | the network; also the chain of the ENSIP-28 consent domain |
| `universalResolver` | the proxy every read goes through |
| `ethRegistrar` | where a `.eth` name is registered (commit, wait, register) |
| `verifiableFactory` | deploys each resolver and subname registry at a predictable address |
| `permissionedResolverImpl`, `userRegistryImpl` | the implementations those proxies point at |
| `paymentToken` | the ERC-20 the registrar is paid in |
| `registration` | the term in seconds and the referrer |
| `operatorRoleBitmap` | roles the name's holder gets on its own registry |
| `serviceRoleBitmap` | roles given to a minting service: register and unregister subnames, nothing else |
| `resolverSaltVersion`, `registrySaltVersion` | part of the salt, so an address can be changed deliberately |
| `accountRpcs` | RPC URLs of other chains, to check ENSIP-28 accounts there |

Keys that start with `$` are notes for the reader. Where each address was verified is in [`../PLAN.md` section 1](../PLAN.md).

The agent's [name desk](../NAME_DESK.md) reads the parent's subname registry directly; that address is `names.registry` in `agent/market.json`.
