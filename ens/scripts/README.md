# ens/scripts: agentens.sh

One script, [`agentens.sh`](agentens.sh), does everything this folder does on chain. It needs `cast` and `jq`.

## Commands
| Command | What it does |
|---|---|
| `check` | read-only: contracts, availability, price, predicted addresses |
| `parent` | set up the parent name: its resolver, its subname registry, and registration if the name is free |
| `agent` | create a subname with its own resolver and all of its records |
| `records` | write records again for an existing subname |
| `delegate` | let the agent's signer set the keys listed in its records file |
| `consent` | write the ENSIP-28 consent data per account; with a keystore, sign it locally |
| `verify` | read every record back through the Universal Resolver and check the encodings and proofs |
| `prune` | unregister a subname |
| `service-grant`, `service-revoke`, `service-status` | let another account register and prune subnames of a name, take that back, or read it |
| `parent-records` | write the parent name's own records (`PARENT_RECORDS`) to a resolver that already exists |
| `reserve` | hold `LABELS` back on chain: reserved, no owner, not registrable by an account that only holds the register role |
| `emancipation` | read-only: can anyone still remove or change the subnames of a name? |
| `emancipate` | the sender gives up every root role that can remove or change a subname. One-way |
| `selftest` | offline: encodings, hashes and predicted addresses against the specifications' examples |

## Inputs
`RPC`, `NAME` (the parent), `AGENT` (the label), and optionally `RECORDS`, `PARENT_RECORDS`, `CONFIG` and `STATE`. Record values come from [`../agents/`](../agents/README.md), addresses from [`../config/`](../config/README.md).

## Safety
- **A dry run is the default.** Each step prints its target, its calldata and the matching `cast send` line, and nothing is sent.
- `--simulate` also runs each step as an `eth_call` from `--sender`.
- A transaction is sent only with `--broadcast`, `--keystore`, `--password-file` and `--sender` together. There is no private-key flag, and no key is read from the environment.

## Examples
```bash
export RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth
ens/scripts/agentens.sh selftest
AGENT=agent-8004 ens/scripts/agentens.sh verify
AGENT=agent-2 ens/scripts/agentens.sh agent --sender <holder> --simulate
ens/scripts/agentens.sh service-status --service <address>
```

## With the name desk
The agent's [name desk](../NAME_DESK.md) sells subnames over x402 and then uses the `agent` command to register each paid name. For that, the desk's account needs the roles `service-grant` gives. `node --import tsx src/tools/names.ts fulfil <label>` (in `agent/`) prints the exact command.

`SUBNAME_EXPIRY=max` registers a subname with no expiry of its own; `SERVICE_ROLES=0x1` grants a service account the register role only.
