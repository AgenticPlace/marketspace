# Docs index

Every document in the repo, with one line on what it is for. Start with the first block.

## Start here
| Doc | What it is |
|---|---|
| [README.md](../README.md) | The submission: what's new vs pre-existing, status, live ledger, how to run it |
| [operator_todo.md](../operator_todo.md) | Every step the OVERLORD (operator) still has to take, with commands, costs and links |
| [ROADMAP.md](ROADMAP.md) | Status at a glance, the critical path, every item with its proof |
| [TESTNET_PROOF.md](TESTNET_PROOF.md) | Every testnet claim, re-checked live against the mirror node, Hashio and Sourcify (built from `testnet/proof.json`) |
| [PREEXISTING.md](../PREEXISTING.md) | What existed before the hackathon, with origin repos and commits |
| [AI_ATTRIBUTION.md](../AI_ATTRIBUTION.md) | Which files and parts were AI-assisted |

## Design and plan
| Doc | What it is |
|---|---|
| [plan.md](plan.md) | The original plan (committed as the rules require) |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, trust boundaries, where keys live |
| [PRIZES.md](PRIZES.md) | The partner prizes and how each requirement is met |
| [REFERENCES.md](REFERENCES.md) | Primary sources (docs and code) with path:line citations |
| [X402.md](X402.md) | **x402 on Base, complete reference**: protocol, EVM `exact` scheme, facilitators, SDKs, discovery, what we have, GitHub links to the Coinbase/Base x402 work |
| [X402_MAP.md](X402_MAP.md) | The x402 spec and SDK mapped onto the agent's code |
| [AGENT_ACCOUNTS.md](AGENT_ACCOUNTS.md) | Hedera Agent Accounts compared with ours; the owner allowance |
| [ANNOUNCEMENT.md](ANNOUNCEMENT.md) | The post for Discord and partner channels (prices, examples) |
| [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md) | The demo video script (recorded by the operator, own voice) |
| [BRANDING.md](../BRANDING.md) | Names, marks, colours |
| [FEEDBACK.md](../FEEDBACK.md) | Uniswap (and partner) developer feedback, required for the Uniswap prize |

## Hedera
| Doc | What it is |
|---|---|
| [hedera/README.md](../hedera/README.md) | The Hedera folder: deploy, agentdeploy, agentmint, deployments |
| [HEDERA_DEPLOY.md](HEDERA_DEPLOY.md) | How the suite was deployed on 296: Create3d, units, gas, verification |
| [HEDERA_DOCS_MAP.md](HEDERA_DOCS_MAP.md) | The Hedera docs mapped to what we use (generated) |
| [hedera/deployments/rehearsals/README.md](../hedera/deployments/rehearsals/README.md) | Fork rehearsals, kept apart from real receipts |
| [bridge/SAUCERSWAP.md](../bridge/SAUCERSWAP.md) | SaucerSwap v2 on testnet: pool, fees, swap path |

## Agent
| Doc | What it is |
|---|---|
| [agent/README.md](../agent/README.md) | The runtime: keyless server, signerd, policy, tools, how to run (from `agent/`) |
| [vault/AGENTICPLACE.md](../vault/AGENTICPLACE.md) | The agent vault: keystore, password, run-with-key |
| [keycreator/README.md](../keycreator/README.md) | Creating agent keys |
| [test/README.md](../test/README.md) | Every test suite and log, with results |

| [agent/src/login333.ts](../agent/src/login333.ts) · [login333-modules/](../agent/src/login333-modules/) · [login333-chains.json](../agent/login333-chains.json) | In-house wallet sign-in: chain modules (evm, hedera), the chains AgenticPlace services, holdings recognition ([recognition.json](../agent/recognition.json)) |

## ENS
| Doc | What it is |
|---|---|
| [ens/README.md](../ens/README.md) | `agentens.sh`: ENSv2 agent names with ENSIP-25/26/28/31 records |
| [ens/PLAN.md](../ens/PLAN.md) | The ENS plan and what is left |
| [ens/agents/agent-8004.context.md](../ens/agents/agent-8004.context.md) | agent-8004's ENSIP-26 context text |

## Uniswap
| Doc | What it is |
|---|---|
| [uniswap/README.md](../uniswap/README.md) | Uniswap use, with the contract lines |
| [uniswap/hook/README.md](../uniswap/hook/README.md) | `AgentHolderFeeHook`: the holder discount, swapper resolution, address bits |

## Bridge
| Doc | What it is |
|---|---|
| [bridge/DESIGN.md](../bridge/DESIGN.md) | The bridge and the PAI / hPAI / gPAI / xPAI naming |
| [bridge/drawbridge/TECHNICAL.md](../bridge/drawbridge/TECHNICAL.md) | **Full technical reference**: contracts, messages, state machine, toll and moat, drawbridge DOWN/UP, limits and roles, the page, agent transfers, deploy, tests |
| [bridge/drawbridge/README.md](../bridge/drawbridge/README.md) | DrawbridgeV2 and its contracts |
| [bridge/drawbridge/FINDINGS.md](../bridge/drawbridge/FINDINGS.md) | Findings from testing and attacking it |
| [bloxchain/DESIGN.md](../bloxchain/DESIGN.md) | agent-8004's governed account on Bloxchain: roles, the eight steps (1–6 done), demos, rehearsal |
| [bridge/drawbridge/IMPORT.md](../bridge/drawbridge/IMPORT.md) | Where it was imported from |
| [bridge/drawbridge/SALT_REGISTRY.md](../bridge/drawbridge/SALT_REGISTRY.md) | CREATE3 salts per contract |
| [bridge/drawbridge/docs/](../bridge/drawbridge/docs/) | Design notes 02–05 (Spring, Troll gateway, salt conventions, v2 + RoyalT) |

## Contracts (iNFT4)
| Doc | What it is |
|---|---|
| [contracts/inft4/README.md](../contracts/inft4/README.md) | The suite: iNFT_7857, THOT, Agency, ERC-6551 |
| [contracts/inft4/OVERLORD_HANDOFF.md](../contracts/inft4/OVERLORD_HANDOFF.md) | Roles handed to bankon.eth; what it can do |
| [contracts/inft4/DEPLOY.md](../contracts/inft4/DEPLOY.md) | The deploy script and its stages |
| [contracts/inft4/AUDIT.md](../contracts/inft4/AUDIT.md) · [RED_TEAM.md](../contracts/inft4/RED_TEAM.md) | Audit and red-team results |
| [contracts/inft4/test/hostile/](../contracts/inft4/test/hostile/) | Hostile reports A, B, C (role powers in C) |
| [contracts/inft4/THOT_ECONOMY.md](../contracts/inft4/THOT_ECONOMY.md) | THOT's economy |
| [contracts/inft4/CHANGELOG.md](../contracts/inft4/CHANGELOG.md) · [CARRIED_FORWARD.md](../contracts/inft4/CARRIED_FORWARD.md) | Changes and open items carried forward |
| `contracts/inft4/src/*.md` | Per-contract notes (Agency, Fee, iNFT_7857, THOT_v1, interfaces) |

## Web pages
| Page | What it is |
|---|---|
| [www/faq.html](../www/faq.html) | The FAQ: every doc summarised for reviewers |
| [www/roadmap.html](../www/roadmap.html) | The roadmap as a page |
| [www/register.html](../www/register.html) | ERC-8004 registration: agent-8004's live status, and a wallet form to register your own agent |
| [www/index.html](../www/index.html) | The marketspace hub: registry, bridge, Unichain review, governed account; one CONNECT (login333) button |
| [www/unichain.html](../www/unichain.html) | Unichain ↔ Ethereum canonical bridge, testnet review: contracts, test crossings, lookup, deposit / withdraw / prove / finalize |
| [www/hitl.html](../www/hitl.html) | HITL, human in the loop: the console for agent-8004's governed account (Bloxchain, Sepolia); bankon.eth's handover, approvals and cancels |
| [www/drawbridge/](../www/drawbridge/) | The Drawbridge dapp (self-contained folder: page, [bridge FAQ](../www/drawbridge/faq.html), [technical reference](../www/drawbridge/technical.html)): lanes, contracts checked live, crossings, and the crossing desk (USDC → PAI → hPAI/gPAI, redeem, look up, reclaim) |
| [markets/index.html](../markets/index.html) · [markets/README.md](../markets/README.md) | The `/markets/` page and its upload checklist |

## Not targeted
- [tachi/README.md](../tachi/README.md): Tachi notes, kept for later events.

Rebuild the review pages after editing docs: `python3 docs/review/build.py`.
