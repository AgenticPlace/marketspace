# Agentic Markets 2026: what each prize sponsor asks for

This is a reference for the build. It paraphrases the ETHGlobal prize page as read on 2026-12-02 (https://ethglobal.com/events/agenticmarkets/prizes). The live page is the authority. Re-read it before submitting.

**Event deadline:** Sun 2026-12-06 12:00 pm EST.
**Partner limit:** up to 3 partner prizes per project. A partner's multiple tracks count once.
**Our picks:** Hedera, ENS, Uniswap Foundation.

| Sponsor | Pool | Link | Targeted |
|---|---|---|---|
| Agentic Markets Finalist (top 10) | per person | [#finalist-prizes](https://ethglobal.com/events/agenticmarkets/prizes#finalist-prizes) | ✅ |
| Hedera | $15,000 | [#hedera](https://ethglobal.com/events/agenticmarkets/prizes#hedera) | ✅ |
| Uniswap Foundation | $5,000 | [#uniswap-foundation](https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation) | ✅ |
| ENS | $5,000 | [#ens](https://ethglobal.com/events/agenticmarkets/prizes#ens) | ✅ |
| Tachi | $1,750 | [#tachi](https://ethglobal.com/events/agenticmarkets/prizes#tachi) | — (3-partner cap) |

Sponsor GitHub organizations:
- Hedera: [hashgraph](https://github.com/hashgraph) · [hedera-dev](https://github.com/hedera-dev) · [hiero-ledger](https://github.com/hiero-ledger)
- Uniswap: [Uniswap](https://github.com/Uniswap), plus [OpenZeppelin/uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks) for `BaseHook`
- ENS: [ensdomains](https://github.com/ensdomains)
- Tachi: [tachibtc](https://github.com/tachibtc)
- Cross-cutting: [erc-8004](https://github.com/erc-8004) · [x402-foundation](https://github.com/x402-foundation) · [blockydevs](https://github.com/blockydevs) (Blocky402)

The full URL → source map is in [REFERENCES.md](REFERENCES.md).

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
