# ens/agents/mainnet: records for bankon.eth

**Nothing in this folder is on chain.** These files are the inputs of a path that was simulated on mainnet and rehearsed on a mainnet fork on 2026-12-05, and never sent.

| File | For |
|---|---|
| [`bankon.eth.json`](bankon.eth.json) | the records of `bankon.eth` itself (`texts` and `addresses`), given to the script as `PARENT_RECORDS` |
| [`agent-8004.json`](agent-8004.json) | `agent-8004.bankon.eth`, given as `RECORDS` |

Use them with the mainnet configuration:
```bash
CONFIG=ens/config/mainnet.json NAME=bankon.eth PARENT_RECORDS=ens/agents/mainnet/bankon.eth.json \
  ens/scripts/agentens.sh parent --sender <holder> --simulate
```

Moving `bankon.eth` from ENSv1 to ENSv2 is one-way, and it excludes locking the name on ENSv1. It is the operator's decision and the holder's signature; see [`../../PLAN.md` section 5a](../../PLAN.md). The rehearsal is [`../../test/rehearse-mainnet-fork.sh`](../../test/rehearse-mainnet-fork.sh).
