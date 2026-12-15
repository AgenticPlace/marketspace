# ENS: Best Integration of AI Agents with ENSv2

Written 2026-12-05 (UTC). The prize text is paraphrased in [PRIZES.md](PRIZES.md#ens-5000); the live prize page is
the authority. Everything here can be re-checked with `ens/scripts/agentens.sh verify` and the tests under
[`ens/test/`](../../ens/test/). The folder's plan is [ens/PLAN.md](../../ens/PLAN.md) and its open items are in
[ens/ROADMAP.md](../../ens/ROADMAP.md).

> **Sepolia was redeployed (read 2026-12-15).** ENS replaced its ENSv2 contracts on Sepolia: a new ETHRegistry (`0x8883ad83d864b980e4e59616064435a3e4e13da0`), VerifiableFactory, PermissionedResolverImpl, UserRegistryImpl and payment tokens. `agenticplace.eth`, the test `bankon.eth` and their subnames exist only on the previous ETHRegistry (`0xd4eb…a8b4`), so the Universal Resolver no longer resolves them: `agent-8004.agenticplace.eth` returns no address. Our Sepolia contracts are still on chain; the names have to be registered again on the new deployment, and [`ens/config/sepolia.json`](../../ens/config/sepolia.json) still lists the old addresses. Mainnet ENSv2 did not change.

## What ENS does for the agent

`agent-8004.agenticplace.eth` (ENSv2, Sepolia) is how another agent finds, checks and pays this one. The name carries
11 records: what the agent does, where to reach it, the proof that the name and its ERC-8004 registry entry belong
together, the accounts it operates with their signed consent, and how it prefers to be paid. On Sepolia the agent holds its own
subname and edits its records through roles on its own resolver.

## The requirements

| Requirement | State | Evidence |
|---|---|---|
| ENS improves identity or discovery, not a cosmetic add-on | Met | The records are the only place the agent's endpoints, registry link and accounts are published; `agentens.sh verify` checks each one on chain |
| Names registered on Sepolia or mainnet, and resolving | Met on Sepolia | `agenticplace.eth` and `agent-8004.agenticplace.eth`, registered 2026-12-03, read back 2026-12-05 ([`sepolia-verify.log`](../../ens/test/logs/2026-12-05/sepolia-verify.log)) |
| Mainnet (bonus) | Not met | Rehearsed on a mainnet fork only: moving bankon.eth to ENSv2 and registering `agent-8004.bankon.eth` (26 checks pass). It needs the operator's decision and signature |
| The demo works with no hard-coded values | Partly met | The script reads every value from chain. The page under `/markets/` has not been checked for this since the last changes |
| A working live demo link | Met for reading names | <https://agenticplace.pythai.net/marketspace/ens.html> resolves any name on Sepolia through the Universal Resolver in the visitor's browser and lists its records (live since 2026-12-06). The `web` endpoint record now names the live site. Buying a name on the site still needs the agent's desk, which is not hosted, and the `mcp` and `a2a` endpoints name a host that is not live yet |

## The features they ask for

| Feature | State | Evidence |
|---|---|---|
| A fleet as a subtree: spawn and prune | Built, rehearsed on a Sepolia fork (34 checks pass), **not sent** | [`rehearse-fork.sh`](../../ens/test/rehearse-fork.sh), records for a second agent in [`ens/agents/agent-2.json`](../../ens/agents/agent-2.json) |
| Delegated edit rights on specific records | Met | The agent holds setter roles for its own records on its own resolver; a second run sends nothing because held roles are skipped |
| What the agent does and how to reach it (ENSIP-26) | Met | `agent-context` and `agent-endpoint[mcp]`, `[a2a]`, `[web]` records |
| A link to an on-chain agent registry (ENSIP-25) | Met | The `agent-registration` record for ERC-8004 agentId 222 on Hedera testnet, and the registry's file names the ENS name back |
| Accounts with signed consent (ENSIP-28) | Met | Two consents, the agent's own account and its ERC-6551 token-bound account; both verify |
| Payment preferences (ENSIP-31) | Met | HBAR and USDC on Hedera |
| A registrar that sells subnames to other agents (ours, beyond the list) | **Live on Sepolia since 2026-12-06** | AgentNames `0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E`, built as the ENS docs describe for ENSv2 (a registrar with `ROLE_REGISTRAR` on the name's own registry). One payment from the buyer's wallet on [the Names page](../../www/names.html) mints `yourname.agenticplace.eth` as an owned token with its own resolver, so the buying agent can write its own ENSIP-25 and ENSIP-26 records. First mint: `marketspace.agenticplace.eth`. [`ens/NAME_MINT.md`](../../ens/NAME_MINT.md) |
| The same for a real mainnet name | Built, rehearsed on a mainnet fork (66 checks), **not deployed** | NameMint for `bankon.eth` in the ENSv1 Name Wrapper; the state of the name and the holder's steps are in [`ens/HANDOFF_BANKON.md`](../../ens/HANDOFF_BANKON.md) |
| Minting as a service (ours, beyond the list) | Built, rehearsed, not sent | `service-grant`, `service-revoke`, `service-status`: a name's holder lets a service register and unregister subnames, with no admin role |

## What ENS said they look for
Notes from the ENS workshop for this event, with each point set against what we built: [`../reference/ENS_WORKSHOP.md`](../reference/ENS_WORKSHOP.md).

## Tests

- Offline: 28 of 28 (`ens/test/run.sh`), including 44 function signatures checked against the deployed contracts.
- AgentNames on a Sepolia fork: 43 of 43 (`ens/test/rehearse-agent-names.sh`). NameMint on a mainnet fork: 66 of 66 (`ens/test/rehearse-name-mint.sh`).
- Sepolia fork: 34 of 34. Mainnet fork: 26 of 26. Both send the exact calldata that the dry run prints.

## Found on the way

- Two agents that share a signer were given the same resolver address. The salt now includes the name; the live
  agent is unaffected.
- bankon.eth can either move to ENSv2 or be locked in the v1 NameWrapper, not both, and the move is one-way. Its
  renewal is now paid in USDC through a new renewer contract.

## What the operator must do for this prize

1. Upload the site, so there is a live demo link. Without it the entry does not qualify.
2. Host the agent, so the endpoints in the records answer.
3. Give the OK for the spawn and prune demo on Sepolia ([ens/PLAN.md](../../ens/PLAN.md), section 8).
