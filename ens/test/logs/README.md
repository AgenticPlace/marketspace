# ens/test/logs

Results are kept by UTC date. Each file is the output of one command.

## 2026-12-06
| Log | Command | Result |
|---|---|---|
| [`rehearse-name-desk.log`](2026-12-06/rehearse-name-desk.log) | `ens/test/rehearse-name-desk.sh` | 37 passed, 0 failed (mainnet fork) |
| [`rehearse-name-escrow.log`](2026-12-06/rehearse-name-escrow.log) | `ens/test/rehearse-name-escrow.sh` | 61 passed, 0 failed (local chain) |
| [`rehearse-mint-pai.log`](2026-12-06/rehearse-mint-pai.log) | `ens/test/rehearse-mint-pai.sh` | 27 passed, 0 failed (Base Sepolia fork) |

## 2026-12-05
| Log | Command | Result |
|---|---|---|
| [`offline.log`](2026-12-05/offline.log) | `ens/test/run.sh` | 28 passed, 0 failed |
| [`rehearse-fork.log`](2026-12-05/rehearse-fork.log) | `ens/test/rehearse-fork.sh` | 34 passed, 0 failed (Sepolia fork) |
| [`rehearse-mainnet-fork.log`](2026-12-05/rehearse-mainnet-fork.log) | `ens/test/rehearse-mainnet-fork.sh` | 26 passed, 0 failed (mainnet fork) |
| [`sepolia-verify.log`](2026-12-05/sepolia-verify.log) | `agentens.sh verify` and `check` on Sepolia | the live records of `agent-8004.agenticplace.eth` read back |
| [`agent-2-dryrun.log`](2026-12-05/agent-2-dryrun.log) | `AGENT=agent-2 agentens.sh agent --simulate` on Sepolia | dry run; nothing sent |
| [`service-dryrun.log`](2026-12-05/service-dryrun.log) | `agentens.sh service-grant --simulate` on Sepolia | dry run; nothing sent |
| [`mainnet-check.log`](2026-12-05/mainnet-check.log) | `agentens.sh check` for `bankon.eth` on mainnet | read-only |
| [`mainnet-parent-simulate.log`](2026-12-05/mainnet-parent-simulate.log) | `agentens.sh parent --simulate` for `bankon.eth` on mainnet | dry run; nothing sent |

The rehearsal log also holds the gas measured for each step, which the [name desk](../../NAME_DESK.md) cites for the cost of a registration.
