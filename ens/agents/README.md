# ens/agents: one records file per name

Every record value the script writes comes from a file here. Nothing is hard-coded in [`../scripts/agentens.sh`](../scripts/agentens.sh), which reads `agents/$AGENT.json` unless `RECORDS` names another file.

| File | Name | On chain? |
|---|---|---|
| [`agent-8004.json`](agent-8004.json), [`agent-8004.context.md`](agent-8004.context.md) | `agent-8004.agenticplace.eth` | Yes, Sepolia, since 2026-12-03 (11 records) |
| [`agent-2.json`](agent-2.json), [`agent-2.context.md`](agent-2.context.md) | `agent-2.agenticplace.eth`, the spawn and prune demo | No: rehearsed on a fork only |
| [`bankon-sepolia/`](bankon-sepolia/README.md) | `bankon.eth` on Sepolia with `agenticplace`, `agent8004` and `inft` beneath it | Yes, Sepolia, since 2026-12-06 |
| [`mainnet/`](mainnet/) | `bankon.eth` and `agent-8004.bankon.eth` | No: see [`mainnet/README.md`](mainnet/README.md) |

## Fields
| Field | Meaning |
|---|---|
| `label` | the subname's label, without the parent |
| `owner` | the address that owns the subname's token |
| `signer` | the address that may edit the records listed in `delegate` |
| `tokenRoleBitmap` | roles the owner gets on the token (`0x0` = none beyond ownership) |
| `contextFile` | the Markdown published as the ENSIP-26 `agent-context` record |
| `endpoints` | ENSIP-26 `agent-endpoint[mcp|a2a|web]` URLs |
| `registrations` | ENSIP-25 registry entries: chain, registry and agentId |
| `addresses` | `addr` records by coin type |
| `accounts`, `publishAccountChains` | ENSIP-28 accounts the name operates, and whether the per-chain lists are published |
| `paymentPreference` | ENSIP-31: the chain and token the agent wants to be paid in |
| `delegate` | the text and data keys the signer may set |
| `texts` | plain text records (used for a parent name's own records) |

A value that starts with `TODO` is skipped with a warning. The encodings are in [`../PLAN.md` section 4](../PLAN.md#4-record-keys-and-value-encodings).

## Names sold by the name desk
The agent's [name desk](../NAME_DESK.md) writes a records file of this shape for each paid order, under `agent/state/name-orders/` (not in git): the name is registered to its buyer's address with one `addr` record and nothing else.

## Add a name
Copy `agent-2.json`, change `label`, `owner`, `signer` and the records, then dry-run: `AGENT=<label> ens/scripts/agentens.sh agent --sender <holder> --simulate`.
