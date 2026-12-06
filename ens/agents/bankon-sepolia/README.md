# ens/agents/bankon-sepolia: bankon.eth on Sepolia ENSv2

A testnet copy of `bankon.eth`, registered on Sepolia on 2026-12-06 and held by agent-8004 (`0x8004…C9F0`). It is not the mainnet name, which is still on ENSv1 and only bankon.eth's own wallet can move. It exists to show, on a live network, how `bankon.eth` subnames behave on the ENSv2 [Permissioned Registry](https://docs.ens.domains/ensv2/permissioned-registry).

| Name | Resolves to | Records file |
|---|---|---|
| `bankon.eth` | `0x10f7…D169` (the OVERLORD address, as on mainnet) | [`bankon.eth.json`](bankon.eth.json) |
| `agenticplace.bankon.eth` | agent-8004 | [`agenticplace.json`](agenticplace.json) |
| `agent8004.bankon.eth` | agent-8004; carries the ERC-8004 registration (agentId 222 on Hedera testnet) | [`agent8004.json`](agent8004.json) |
| `inft.bankon.eth` | the ERC-6551 account of iNFT #1; coin type `0x80000128` (Hedera testnet) gives the iNFT contract | [`inft.json`](inft.json) |
| `www`, `admin`, `wallet` | reserved: no owner, no token | |

Subname registry `0xA1b073df3E524cF6293B1164566475a03dAb530c`; parent resolver `0xd8b71bf47E5CFf148b6aD20bCA45838046b6bE31`. The 17 transactions are in [`testnet/proof.json`](../../../testnet/proof.json) and the log is [`sepolia-bankon-live.log`](../../test/logs/2026-12-06/sepolia-bankon-live.log).

## What protects a subname holder
- **No expiry of its own.** `SUBNAME_EXPIRY=max` registers the subname with the largest expiry the registry holds, so it never has to be renewed. It still ends if `bankon.eth` itself lapses: the parent must be kept renewed (on Sepolia it is registered for one year).
- **The holder may move it.** Each subname is registered with two roles: set its resolver, and transfer it.
- **Nobody else can change it, once the parent holder gives up its powers.** `agentens.sh emancipate` revokes every root role that can remove a subname, re-point it, put a registry beneath it, or upgrade the registry, together with the admin roles, so they cannot be granted again. `agentens.sh emancipation` reads the current state. **This has not been sent on Sepolia:** it is one-way, and it is the operator's decision (see the trade below).

## What protects bankon.eth from a subname
- A subname owner gets no root role, so it cannot register, remove or re-point any other name, and cannot touch `bankon.eth`'s own records or registry.
- It gets no role to put a registry beneath its name, so it cannot issue names under `x.bankon.eth`.
- Labels that could be used to impersonate the parent are reserved on chain (`agentens.sh reserve`). An account that only holds the register role cannot register a reserved label.
- The desk account is given the register role only (`SERVICE_ROLES=0x1`): it can sell free names and nothing else.

## The trade
Before `emancipate`, the holder of `bankon.eth` can remove a malicious subname, and can equally remove an honest one. After it, neither is possible. The two cannot both hold: a name that no one can take away is also a name that cannot be taken down. One further power remains after `emancipate`: the holder of `bankon.eth` can replace the whole subname registry through `bankon.eth`'s own entry in the `.eth` registry, until that role is given up as well.

All of this is rehearsed on a fork in [`rehearse-bankon-sepolia.sh`](../../test/rehearse-bankon-sepolia.sh) (38 checks).
