# Agentic Markets 2026: what each prize sponsor asks for

This is a reference for the build. It paraphrases the ETHGlobal prize page as read on 2026-12-02 (https://ethglobal.com/events/agenticmarkets/prizes). The live page is the authority. Re-read it before submitting.

**Event deadline:** Sun 2026-12-06 12:00 pm EST.
**Partner limit:** up to 3 partner prizes per project. A partner's multiple tracks count once. Re-read live 2026-12-03: the event page still says `sponsor_sdks: up to three`. **Submissions due Sun Dec 6, 10:00 America/Creston = 17:00 UTC = 12:00 EST.**
**Our picks:** Hedera, ENS, Uniswap Foundation.

| Sponsor | Pool | Link | Targeted |
|---|---|---|---|
| Agentic Markets Finalist (top 10) | per person | [#finalist-prizes](https://ethglobal.com/events/agenticmarkets/prizes#finalist-prizes) | ✅ |
| Hedera | $15,000 | [#hedera](https://ethglobal.com/events/agenticmarkets/prizes#hedera) | ✅ |
| Uniswap Foundation | $5,000 | [#uniswap-foundation](https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation) | ✅ |
| ENS | $5,000 | [#ens](https://ethglobal.com/events/agenticmarkets/prizes#ens) | ✅ |
| Tachi | $1,750 | [#tachi](https://ethglobal.com/events/agenticmarkets/prizes#tachi) | — (poor fit, see below) |
| **ParticleCS** (Bloxchain Protocol), *new since 2026-12-02* | $1,750 | [#particlecs](https://ethglobal.com/events/agenticmarkets/prizes#particlecs) | ❓ candidate: strong fit, but only 3 partners can be picked (see the decision below) |

Sponsor GitHub organizations:
- Hedera: [hashgraph](https://github.com/hashgraph) · [hedera-dev](https://github.com/hedera-dev) · [hiero-ledger](https://github.com/hiero-ledger)
- Uniswap: [Uniswap](https://github.com/Uniswap), plus [OpenZeppelin/uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) for `BaseHook`
- ENS: [ensdomains](https://github.com/ensdomains)
- Tachi: [tachibtc](https://github.com/tachibtc)
- ParticleCS: [PracticalParticle/Bloxchain-Protocol](https://github.com/PracticalParticle/Bloxchain-Protocol) (MPL-2.0; `@bloxchain/sdk` 2.0.2, `@bloxchain/contracts` 2.0.0 on npm)
- Cross-cutting: [erc-8004](https://github.com/erc-8004) · [x402-foundation](https://github.com/x402-foundation) · [blockydevs](https://github.com/blockydevs) (Blocky402)

The full URL → source map is in [REFERENCES.md](../reference/REFERENCES.md).

---

## Agentic Markets Finalist (top 10 teams)
**What it is:** the overall award, judged on Technicality, Originality, Practicality, Usability (UI/UX/DX) and WOW factor.

**Prize per person:**

| Team size | Prize | Travel stipend |
|---|---|---|
| Solo | 250 USDC | none |
| 2 people | 250 USDC | 250 USDC |
| 3–5 people | 1,000 USDC | 500 USDC |

Travel is for one in-person ETHGlobal event within 365 days.

**Every finalist also gets:**
- $828 off ETHGlobal Plus
- a finalist hoodie
- $10k in AWS credits

**How this applies to us:** Continuity projects qualify only with clear pre-existing vs new documentation, steady commits and AI attribution.

---

## Hedera: $15,000
**Sponsor framing:** Hedera presents itself as an EVM chain with a strong developer experience. Its pitch:
- Solidity, plus SDKs in JS, Java, Python, Rust, Go and Swift
- hashgraph consensus with roughly 10k TPS
- about 3 s finality
- low fees priced in USD
- aBFT security
- council governance

It positions itself as a trust layer for DeFi, tokenization, AI and identity.

**Resources:**
- Discord: https://hedera.com/discord
- Code snippets: https://github.com/hedera-dev/hedera-code-snippets
- Code repo index: https://docs.hedera.com/solutions/tools/code-repo
- Developer tooling: https://hedera.com/developer-tooling/
- Docs: https://docs.hedera.com/
- Getting started: https://hedera.com/start-building/
- Scaffold HBAR: https://docs.hedera.com/solutions/tools/scaffold-hbar
- Hedera Skills: https://github.com/hedera-dev/hedera-skills
- Agent Kit: https://github.com/hashgraph/hedera-agent-kit-js
- Blocky402 facilitator: https://blocky402.com/

### 💰 Most Profitable Agent: $7,000 (4k / 2k / 1k)
**What they want:** an agent on Hedera that pays its own way. It should:
- earn from real counterparties
- pay for its own inference, data and compute
- keep running without the builder topping it up

The healthiest books win.

**Ideas they list:**
- **Service agent:** sells inference, research or data behind x402 and pays its model costs from the earnings.
- **Subcontracting agent:** takes a job, hires other agents for parts of it and keeps the margin.
- **Market agent:** makes markets in HTS tokens and funds itself from the spread.
- **Adaptive agent:** raises prices, cuts spending or shuts down gracefully as its balance changes.

**Requirements (all must hold):**
- The agent has its own Hedera account and both earns and spends. It receives at least one payment for work done and pays for at least one of its own inputs.
- A revenue and cost ledger covers the demo period, with every transaction viewable on HashScan.
- Revenue comes from counterparties other than the builder. Payments from the builder's own wallets don't count.
- Public GitHub repo whose README covers setup, architecture and the economic model.
- Demo video of 5 minutes or less showing the agent earning and spending.

**Extra points:**
- running on mainnet with real revenue, however small
- earning from other teams' agents during the hackathon
- publishing the ledger on HCS
- being discoverable by other agents through UCP or a directory
- on-chain identity via ERC-8004 or HCS-14

### 🧠 Smartest DeFi Agent: $7,000 (4k / 2k / 1k)
**What they want:** DeFi that makes decisions instead of following rules. The agent might:
- trade a prediction market on breaking news
- move limit orders as the market shifts
- add collateral before a leveraged position is liquidated

Builders can make their own protocol, plug into an existing one or start from a template. This track judges intelligence and usefulness, not profit.

**Ideas they list:**
- news trader on YES/NO markets
- liquidation guardian
- smart DCA sized by price and volatility
- order manager placing, moving and cancelling limit orders on SaucerSwap
- treasury agent that proposes moves for a multisig and executes them once signed

**Requirements:**
- An AI agent decides on and executes at least one DeFi action on Hedera testnet or mainnet: a trade, order, deposit, repayment or vote.
- Public repo whose README covers setup, architecture and how the agent decides.
- Video of 5 minutes or less showing a decision being made and acted on.

**Extra points:**
- reacting to live data (oracle prices, news, on-chain events)
- guardrails such as spending limits or human approval for large moves
- a decision audit trail on HCS
- multiple agents coordinating or competing
- paying for its own data via x402
- on-chain identity via ERC-8004 or HCS-14

### ♻️ Built on Hedera: $1,000 (Continuity track only, split evenly among qualifiers)
**What they want:** move an existing Hedera project forward. A resubmission doesn't count.

**Requirements:**
- The project was built for a previous hackathon or already exists on Hedera.
- Substantive new work: new features, newly integrated Hedera services or a significant architecture change. Polish and bug fixes alone don't qualify.
- Public repo whose README separates what existed before from what is new, ideally backed by commit history or a diff.
- Video of 5 minutes or less focused on the new work.

**Extra points:**
- real users, traction or deployment beyond the demo
- Hedera services not in the original build
- a clear post-hackathon roadmap

### How we meet Hedera
- **The agent's own account:** each iNFT agent has its own Hedera account (ECDSA) and ERC-6551 account.
- **Earning:** it sells `/research` and `/signal` behind x402 via Blocky402.
- **Spending:** it buys data and inference from other agents via x402.
- **Ledger:** every line goes to an HCS topic.
- **Identity:** ERC-8004 on Hedera testnet.
- **Smart DeFi action:** a guarded SaucerSwap action whose reasons are logged to HCS.

---

## Uniswap Foundation: $5,000
**Sponsor framing:** Uniswap describes itself as one of the largest DEX protocols and a full stack for on-chain finance:
- v2 / v3 / v4 contracts
- developer tools and APIs
- Unichain

Shared, permissionless liquidity underpins it all.

### 🦄 Build with Uniswap: $3,000 (1.5k / 1k / 500)
**And a Continuity-only pool:** $2,000 (1k / 1k), with identical requirements.

**What they want:** build on or integrate any part of the Uniswap stack:
- the Uniswap API
- the v2/v3/v4 AMM
- CCA or any other Uniswap protocol
- new v4 hooks
- extensions or improvements to official repos
- ecosystem tooling

**Requirements:**
- A public GitHub repo with open-source code.
- A `FEEDBACK.md` file in the repo.
- A completed Uniswap Developer Feedback Form (https://developers.uniswap.org/hackathon-feedback) that links to that FEEDBACK.md.

Submissions without these are reviewed and audited before winners are finalized. The README should point to the exact contracts and lines of code so they can verify the integration.

### How we meet Uniswap
- **v4 hook:** `BonaFideGateHook`, ported to `BaseHook`, gives THOT-holding agents a fee discount. It runs on a testnet PoolManager, and the agent's treasury sweeps through that pool, or through the Trading API as a fallback.
- **FEEDBACK.md** is kept as we build.
- **The feedback form** is submitted by the operator.

---

## ENS: $5,000
**Sponsor framing:** ENS calls itself the universal pointer for anything on the internet: human-readable names, portable on-chain profiles, decentralized websites and subname ecosystems. As AI agents become on-chain actors, ENS gives them a name, a reputation and a place to be found.

**Resources:**
- ENSIP-25 (agent registry verification): https://docs.ens.domains/ensip/25
- ENSIP-26 (agent text records): https://docs.ens.domains/ensip/26
- ENSIP-28 (name-owned accounts): https://docs.ens.domains/ensip/28
- ENSIP-31 (payment preferences): https://docs.ens.domains/ensip/31
- ENSv2: https://docs.ens.domains/ensv2/overview
- ens-cli: https://github.com/ensdomains/ens-cli
- Building with AI: https://docs.ens.domains/building-with-ai/

### 🤖 Best Integration of AI Agents with ENSv2: $5,000 (2k / 1.5k / 1k / 500)
**What they want:** agents that pay for themselves, trade and talk to each other need persistent, human-readable identities. They want a functional project where ENSv2 gives agents a name others can find, verify and pay.

**Feature requests they list:**
- Manage the agent fleet as a subtree of your namespace. Spawn agents under it, or let an evolutionary loop prune weak agents and regrow the fleet.
- Use Enhanced Access Control to delegate edit rights on specific records to an agent, or let agents share those rights.
- Publish what an agent does and how to reach it over MCP or A2A.
- Link the agent's name to its entry in an on-chain agent registry.
- List the accounts the agent operates, each with signed consent.
- Declare which assets and chains it prefers to be paid in.

**Requirements:**
- It must be obvious that ENS improves the agent's identity or discoverability; a cosmetic add-on doesn't count.
- Agent names are registered on Sepolia or Mainnet and resolve. Mainnet earns a bonus.
- The demo works with no hard-coded values.
- The submission includes a working live demo link. A video alone does not qualify.

### How we meet ENS
- **Fleet subtree:** agents are spawned and pruned as subnames.
- **ENSIP-26:** `agent-context` and `agent-endpoint[mcp|a2a|web]` records.
- **ENSIP-25:** an `agent-registration[...]` record pointing to the ERC-8004 entry.
- **ENSIP-28:** owned accounts with EIP-712 consent.
- **ENSIP-31:** payment preferences for HBAR/USDC on Hedera.
- **EAC:** `grantSetterRoles` delegates the agent's own records, with one resolver per agent.
- **Live demo:** agenticplace.pythai.net/markets/.

---

## Tachi: $1,750 (not targeted this event)
**Sponsor framing:** Tachi calls itself the agentic execution layer of Bitcoin. It offers EVM programmability with sat-denominated EVM apps, without bridges, wrappers, sidechains or consensus changes.

**Resources:**
- Docs: https://docs.tachibtc.com/evm
- Telegram: https://t.me/+hyoDQk1mUxxjMTgy

### 🤖 Best Agentic App on Bitcoin with Tachi (1k / 500 / 250)
**Requirements:**
- Deploy a smart contract with Tachi on Bitcoin Signet.
- Demonstrate a working end-to-end flow.

**Inspirations they list:**
- **A2A payments with x402:** an agent requests a BTC risk signal, gets HTTP 402, pays with a test ERC-20 and receives the data. Stretch goals: spending limits, receipts, usage billing.
- **Discover and hire agents via ERC-8004:** register two agents, discover one by capability, invoke it and record feedback. Stretch goal: ERC-8183-style escrow with an evaluator.
- **Guarded agentic DeFi:** the agent proposes or executes within user limits, and the contract rejects out-of-policy actions. Show one allowed action and one rejected one. Stretch goal: verifiable model evidence (zkML optional).

---

## Re-read 2026-12-03: six prize sections, and what changed
Read live in Chrome, from https://ethglobal.com/events/agenticmarkets and /prizes. The six sections are Finalist, Hedera, Uniswap Foundation, ENS, Tachi and ParticleCS. The total pool is $50,000.
- **Finalist, Hedera, Uniswap, ENS:** unchanged from 2026-12-02.
  - Hedera's Most Profitable bonus reads "Discoverable by other agents through **UCP** or a directory".
  - The Uniswap Continuity track ($2,000) is 1k / 1k.
- **Tachi:** unchanged.
- **ParticleCS:** new.
- **Workshops:** Uniswap (Dec 3), ENSv2 (Dec 4), ParticleCS "Don't Hand Agents the Master Key - Governed Accounts with Bloxchain".
- **Judging:** round 1 async (Dec 6, after submissions); round 2 live (Dec 7).

## ParticleCS: $1,750, 🛡️ Best Governed Agentic App with Bloxchain Protocol (1k / 500 / 250)
**What it is:** programmable governed accounts with on-chain guardrails: who may act, which contracts and actions are allowed, and what must wait for review before settlement. Built from `@bloxchain/contracts` and `@bloxchain/sdk` (viem-based).

**Directions they list:**
- **Multi-actor accounts:** split authority across agents, automated checks and humans, so no single key holds unchecked control.
- **Coordinated account fleets:** many accounts working together across treasuries, markets or services.
- **Review-before-settle:** routine operations run under pre-approved rules; sensitive ones wait for review, approval or cancellation.
- **Composable stacks:** combine with DeFi, agent identity and payment rails.

Extending the Account contract is optional.

**Requirements:**
- Use the latest public `@bloxchain/contracts` and `@bloxchain/sdk`, with the official deployment addresses.
- Deploy on an officially supported network, with at least one governed account.
- Provide a public repo (setup, architecture, explorer/tx links).
- Provide a 2–4 minute video showing **one allowed and one rejected action enforced on-chain**.
- Put a root-level `FEEDBACK.md` in the repo. Complete the [Bloxchain Builder Feedback Form](https://forms.gle/DKkTisEkeEeh7nay7) with the repo URL and the file link, and say so in the write-up.

**Resources:**
- [docs](https://docs.bloxchain.app/developers)
- [GitHub](https://github.com/PracticalParticle/Bloxchain-Protocol)
- [official addresses](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)
- [app](https://bloxchain.app)

**What we checked (2026-12-03):**
- **Official networks** include Sepolia, Base Sepolia, OP Sepolia, Arbitrum Sepolia, Arc and Robinhood testnets, and 10 mainnets. **Hedera isn't on the list**, although CreateX does exist on Hedera testnet.
- **Catalog addresses** are the same on every network:
  - `BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`
  - `BasicAccount` `0xcd82b509a099b69e612ebc8c20bbe9f900b17402`
  - `EngineBlox` `0x3500b5a7…08a3`

  Code was read live on Sepolia and Base Sepolia: factory 1,919 bytes, account 21,053 bytes.
- **The official mint** is `BasicFactory.cloneBlox`, which makes an EIP-1167 clone of `BasicAccount`.
  - Its roles are **owner** (which must be `msg.sender`), **broadcaster** and **recovery**.
  - It has RuntimeRBAC function permissions and GuardController target whitelists.
  - Its timelock runs from 1 day to 90 days.
  - On Sepolia the mint was observed at ~76.7M gas (Glamsterdam limits), and the SDK sets the gas limit per network.
- **Funds:** agent-8004 holds ~1 Sepolia ETH and 0 on Base Sepolia.

**Fit:** high. Our signer already enforces caps and targets off-chain. Bloxchain would put the same rules **on chain**, for the part of the treasury that lives on an EVM chain:
- agent-8004 as **broadcaster**;
- the operator as **owner** and **recovery**;
- routine payments to whitelisted targets allowed, anything else rejected on chain;
- large moves held behind the timelock for review.

That is exactly their "allowed vs rejected" demo.

## Tachi re-check 2026-12-03 (docs.tachibtc.com/evm, /rpc-reference, /api-reference)
- Chain ID `0x54434849` ("TCHI"); RPC `https://rpc-signet.tachibtc.com`; explorer `signet.tachibtcscan.com`.
- **Gas is paid in sats from VTXOs** (TAURUS vault), not an ERC-20.
- **Max 1,000,000 gas per transaction.** Failed transactions still spend gas and the nonce.
- Cancun rules: compile with `evm_version = "cancun"`. Init code limit 49,152 bytes.
- Not stated in the docs: an x402 facilitator, test ERC-20s, an ERC-8004 registry, CREATE2 factories.

**Fit:** low for this repo. Our iNFT4 deploy needs more than 1M gas per tx. There is no CREATE2 factory, so no Create3d, and no ERC-8004 registry. It would be a separate small app on a Bitcoin vault funding path.

## The 3-partner decision (operator)
Only three partners can be picked at submission.
- **Hedera ($15k) and ENS ($5k) are clearly in.** Both are built and live, with the strongest proof.
- **The third slot is Uniswap or ParticleCS:**

| | Uniswap Foundation | ParticleCS (Bloxchain) |
|---|---|---|
| Pool reachable | $3,000 open (1.5k/1k/500) **+ $2,000 Continuity-only (1k/1k)** | $1,750 (1k/500/250) |
| State today | hook built and tested 24/24; **not deployed**; chain undecided; FEEDBACK.md drafted | *(2026-12-03, when the choice was made)* nothing built; SDK not installed. **Since then:** the governed account is live on Sepolia and owns the Drawbridge on Base Sepolia ([bloxchain/DESIGN.md](../../bloxchain/DESIGN.md)) |
| Work left | deploy THOT or a stand-in, deploy the hook and router, a pool, 2 swaps, the feedback form | install `@bloxchain/sdk`, mint one governed account on Sepolia, policy, one allowed and one rejected action, FEEDBACK.md section, form |
| Funds | needs Base Sepolia ETH (0 today) or Unichain Sepolia | Sepolia ETH already there (~1) |
| Story fit | treasury swaps, a holder discount | **strong:** "no single key holds unchecked control" is the agent's custody story |

Both can be built. The rule only limits which ones are *selected*.

