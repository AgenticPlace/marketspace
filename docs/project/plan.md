# AgenticPlace × ETHGlobal Agentic Markets 2026: plan

## Context
The goal is to put agenticplace.pythai.net into production during ETHGlobal Agentic Markets, with a submission strong enough to make the top-10 finalists and win partner prizes. The submission is built on the existing iNFT (ERC-7857) and THOT contracts, deployed through Create3d where a deterministic address matters. A reusable `ethglobal` skill captures how to win these events using the tools and kits ETHGlobal and its sponsors provide.

**Decisions taken (user, 2026-12-02):**
- Partners: **Hedera + ENS + Uniswap**. The cap is 3, so Tachi is documented in the skill only.
- Track: **Ship a Feature** (Continuity).
- Networks: **testnets first, then mainnet**, with an explicit OK from you before each mainnet transaction.

## Event facts
These were read from ethglobal.com in your logged-in Chrome session on 2026-12-02.
- **Format:** async, Dec 3–10. **Submission deadline: Sun Dec 6, 12:00 pm EST.**
- **Demo video:** 2–4 min, in a real voice. AI voiceover or text-to-speech is forbidden.
- **Partner prizes:** at most 3, chosen on the last step of the submission form.
- **Commits:** steady commit history required. A large single commit risks disqualification.
- **AI attribution:** you must state which files or parts were AI-assisted. Spec and plan files must be committed, so this plan goes in the repo.
- **Continuity rules:** the README must clearly separate pre-existing work from new work.
- **Judging:** Technicality · Originality · Practicality · Usability · WOW.

| Sponsor · track | $ | Requirements we must meet |
|---|---|---|
| Hedera · Most Profitable Agent | 4k/2k/1k | Agent has its own Hedera account and **earns from third parties** (your own wallets don't count) and **pays for its own inputs**. Revenue/cost ledger visible on HashScan. README with the economic model. Video ≤5 min. Bonus: mainnet, HCS ledger, ERC-8004/HCS-14 identity, directory discoverability, earning from other teams' agents |
| Hedera · Smartest DeFi Agent | 4k/2k/1k | AI decides and executes ≥1 DeFi action on Hedera (SaucerSwap). README explains the decision logic. Bonus: guardrails, HCS audit trail, x402-paid data |
| Hedera · Built on Hedera (Continuity) | 1k split | Only if prior Hedera work counts (`BankonPAIHedera`, drawbridge). README before/after |
| Uniswap · Build with Uniswap | 1.5k/1k/0.5k (+ Continuity 1k/1k) | Public repo, **FEEDBACK.md**, the form at developers.uniswap.org/hackathon-feedback submitted with the FEEDBACK.md link, README pointing to contract lines |
| ENS · AI Agents with ENSv2 | 2k/1.5k/1k/0.5k | Agent names registered and resolving on Sepolia/Mainnet (mainnet earns a bonus). No hard-coded values. **A live demo link is required.** ENSIP-25 (registry verification), ENSIP-26 (agent text records), ENSIP-28 (owned accounts), ENSIP-31 (payment preferences) |
| Tachi (not targeted) | 1.75k | Contract on Tachi Bitcoin Signet with an end-to-end flow. Kept in the skill for future events |

## What already exists (reuse, don't rewrite)
- **iNFT4 (canonical):** `~/DeltaVerse-inft4-final/deploy/iNFT4/`, branch `audit/inft4-final`.
  - Contracts: `iNFT_7857.sol`, `THOT_v1.sol`, `THOT_v2.sol`, `THOTRails.sol`, `Agency.sol`, `Fee.sol`, `iNFTAccount.sol` (ERC-6551), `ERC6551Registry.sol`, `iNFTEvolution.sol`.
  - Build: solc 0.8.24, cancun, via_ir, OpenZeppelin 5.0.2. The README reports 185+ tests passing. Deploy script: `script/DeployINFT4.s.sol`.
  - Not deployed publicly yet.
- **Create3d:** `~/DeltaVerse/contracts-evm/create3d/src/Create3d.sol`.
  - Factory `0xa5A2…320A` was placed through Nick's factory with salt `deltaverse.create3d.v1`. It is live on 1/10/137/8453/42161 and absent on 0G.
  - Tooling: `~/DeltaVerse/scripts/deploy-create3d.mjs`, plus a key-derived lane for chains without CREATE2.
  - Salts: `~/DeltaVerse/deploy/{inft7857,thot}-salt.json`. These reserved 0x7857…/0x888…888 addresses apply to the bankon.eth deployer only.
- **ERC-8004-style registries** (Identity/Reputation/Validation, UUPS): `~/mindX/daio/contracts/agenticplace/evm/`.
- **ENS:**
  - bankon.eth is wrapped and owned by the operator: `~/mindX/openagents/bankoneth/contracts/` (subname registrar, resolvers, `BankonInftAdapter`, CCIP-Read).
  - `~/DeltaVerse/contracts-evm/ens-multichain/` (registry live on 1 and 8453).
- **Hedera:** `~/DeltaVerse/contracts-evm/bankon-pai/src/BankonPAIHedera.sol` (HTS through HIP-719) and the CCIP drawbridge. No hedera-agent-kit is used anywhere yet.
- **Uniswap:**
  - V2 LUV/WETH is in production.
  - Draft v4 hooks: `~/cryptoAGI/x402/DAIO/contracts/hooks/GoldenRatioFeeHook.sol` and `BonaFideGateHook.sol`. They don't inherit `BaseHook` yet.
  - `~/DeltaVerse/uniswap-anvil-fork/` has official addresses and fork tests.
- **x402:** `X402Receipt.sol` (`~/mindX/daio/contracts/x402/`). The off-chain client and server are AVM-side: `~/cryptoAGI/x402/` and `~/mindX/AgenticPlace/api/x402_avm.ts`.
- **AgenticPlace:** `~/mindX/AgenticPlace/` contains static zero-dependency pages (`listings/` is the pattern to copy) and `live-sync/tools/hpanel.py` for Hostinger uploads.
  - The live site is Hostinger shared hosting, so only static files go there. Every upload needs your OK.
  - Node services run on the VPS (168.231.126.58).

## The feature: "AgenticPlace Agent Markets", self-funding iNFT agents
**What it does:** each AgenticPlace agent is an **iNFT_7857** with **THOT** memory commitments and an **ERC-6551 account**. It is:
1. **Named** in ENS (`<agent>.bankon.eth` on mainnet, `<agent>.agenticplace.eth` on Sepolia). Its records follow ENSIP-26/25/28/31: the MCP/A2A endpoint, its 8004 registry entry, the accounts it operates, and payment preferences (HBAR/USDC on Hedera).
2. **Earning and spending on Hedera.** It sells research and inference behind **x402** using the Blocky402 facilitator, buys data from other agents through x402, writes every revenue and cost line to an **HCS topic**, and is identified with ERC-8004 on Hedera EVM.
3. **Managing its treasury on Uniswap.** The agent sweeps earnings through the Uniswap Trading API, or through a v4 pool where THOT-holding agents get a discounted fee via `BonaFideGateHook` ported to `BaseHook`.
4. **Visible** at `agenticplace.pythai.net/markets/`. This live page resolves agents through ENS, then reads the HCS ledger and HashScan balances from the mirror node. Nothing is hard-coded.

Smartest DeFi Agent comes almost for free: the same agent decides on a SaucerSwap action within guardrails (a spending cap enforced on chain by THOTRails or Agency) and logs its reasons to HCS.

## Steps

### 0. Today (Dec 2, before the event)
- **Write the skill** `~/.claude/skills/ethglobal/` (see the Skill section). It holds no project code, so it doesn't affect the commit-history rule.
- **Memory note:** add a project memory with the deadline, the 3 partners and the track.
- **Your manual setup (leave this to you):**
  - Create the GitHub repo.
  - Make sure you have Hedera testnet and mainnet accounts via portal.hedera.com, a Sepolia ETH faucet, and access to the bankon.eth NameWrapper owner key.
  - Verify you are registered for Ship a Feature.

### 1. Dec 3: repo and contracts on testnet
- **Repo:** `/home/hacker/agenticplace` becomes the hackathon repo (`git init`, branch `main`).
  - **Commit 1** imports the pre-existing code, tagged `pre-hackathon`: iNFT4 from `DeltaVerse-inft4-final` (src, test, script), Create3d, and the 8004 registries. Their origin and commit hashes are recorded in `PREEXISTING.md`.
  - **All later commits** are new work, committed small and often.
- **Layout:** `contracts/` (Foundry), `agent/` (TS, Node 20), `web/markets/` (static), `docs/`, `FEEDBACK.md`, `AI_ATTRIBUTION.md`, `README.md`.
- **Tests:** run `forge test` and confirm the full iNFT4 suite passes.
- **Hedera testnet (296) deploy:**
  - Check `eth_getCode(0x4e59b448…956C)` on Hedera's JSON-RPC relay.
  - If Nick's factory is present, place Create3d at its usual address and deploy iNFT_7857, THOT_v1, Agency and the 8004 registries through it.
  - If it is absent, use the key-derived lane (the "create3d when necessary" case) and record the addresses in `deployments/296.json`.
- **Sepolia deploy:** deploy iNFT and THOT via Create3d if the factory is there, otherwise place it first. Register `agenticplace.eth` on Sepolia.

### 2. Dec 4: the agent economy on Hedera
- **Runtime:** `agent/` uses `hedera-agent-kit-js` and `@hashgraph/sdk`, with an x402 server (Hono, using the Blocky402 facilitator) that sells `/research` and `/signal`. Inference runs on Claude via the Anthropic API.
- **Paying its own way:**
  - The agent pays for its own inputs through x402 calls to other agents' or data endpoints.
  - It must also cover its inference spend from earnings: the agent buys credits and logs them as a cost line.
- **Treasury guardrails:**
  - Each agent's treasury is its Hedera account, plus an ERC-6551 account with on-chain spend caps.
  - An adaptive pricing loop raises prices or pauses as the balance changes.
- **Ledger:** every earn and spend writes an HCS message (JSON: tx id, counterparty, amount, kind, THOT commitment hash). The THOT commitment links the agent's memory to the ledger.
- **Getting third-party revenue:**
  - List the agents in the 8004 registry, which also feeds the ETHGlobal Discord directory.
  - Post the endpoints in the hackathon Discord so other teams' agents can pay them. This is required, because self-payments don't count.
- **Hosting:** the agent runs on the VPS under systemd (the same pattern as the mindx services). This needs your OK, since it's a production VPS change.

### 3. Dec 5: ENS, Uniswap and the live page
- **ENS:**
  - A script spawns agent subnames under the namespace (spawn and prune, following the "fleet as subtree" idea).
  - It sets ENSIP-26 text records (`agent-endpoint`, MCP/A2A), the ENSIP-25 registry link to the 8004 entry, ENSIP-28 owned accounts with signed consent, and ENSIP-31 payment preferences.
  - It uses ENSv2 Enhanced Access Control to delegate record edits to the agent key. **Before relying on this,** check from the ensv2/overview docs and ens-cli that ENSv2 contracts are live on Sepolia. If they aren't, fall back to NameWrapper fuses and note it in the README.
  - Reuse the `bankoneth` subname registrar or resolver where it fits.
- **Uniswap:**
  - Port `BonaFideGateHook` to `BaseHook` (v4-periphery). Test it on a fork in `uniswap-anvil-fork`.
  - Deploy the hook on Unichain Sepolia or Base Sepolia (CREATE2 mined for the hook-flag address bits).
  - The agent sweeps earnings through that pool, or through the Uniswap Trading API if the bridge path is too slow.
  - Write FEEDBACK.md as we go, then submit the feedback form (which you do yourself, since it's an outward submission).
- **The `/markets/` page:**
  - A static page with zero dependencies, following the `listings/` pattern, that reads ENS (public RPC), the HCS mirror node and HashScan links.
  - Upload it via `hpanel.py` once you give the OK for that upload. Then check each live URL's sha256 against the local file.

### 4. Dec 6 morning: mainnet and submission (deadline 12:00 EST)
- **Mainnet**, with an explicit OK from you before each transaction:
  - Hedera mainnet agent account and HCS topic.
  - Create3d deploys on Hedera mainnet.
  - `<agent>.bankon.eth` subnames on Ethereum mainnet.
- **README sections:**
  - Before vs new, with commit links.
  - Architecture diagram.
  - The economic model, with a ledger table linked to HashScan.
  - The agent's decision logic.
  - The contract lines used for Uniswap.
  - The ENS records, with links.
  - AI attribution.
  - This plan, committed under `docs/project/plan.md`.
- **Video:** 2–4 min. I draft the script; you record it in your own voice.
- **Submission:** you submit on the ETHGlobal dashboard (outward action) and select Hedera, ENS and Uniswap.

## The `ethglobal` skill (`~/.claude/skills/ethglobal/`)
- **`SKILL.md`:** triggers (ethglobal, hackathon, finalist, partner prize, a sponsor name plus "prize"), the winning playbook and rule gates, and a day-by-day timeline template.
- **`references/rules.md`:**
  - The track rules (Classic vs Continuity) and the cap of 3 partner prizes.
  - The rules on commit history, AI attribution and spec files.
  - The judging criteria and the video rules (2–4 min, no TTS).
  - How finalist payouts depend on team size.
- **`references/agenticmarkets-2026.md`:** the full prize map above, with resource URLs and the dates.
- **`references/sponsors/{hedera,uniswap,ens,tachi}.md`:** each sponsor's SDKs and kits, its repos, how its prizes are judged, and the qualification checklist.
  - **hedera:** hedera-agent-kit-js, hedera-skills, scaffold-hbar, code-snippets, Blocky402, HCS, HTS, HIP-719, JSON-RPC relay, HashScan.
  - **uniswap:** v4 hooks, the Trading API, CCA, Unichain, FEEDBACK.md and the form.
  - **ens:** ENSv2, ENSIP-25/26/28/31, ens-cli, the building-with-ai docs.
  - **tachi:** Signet, sats-denominated EVM, x402, ERC-8004, ERC-8183.
- **`references/ethglobal-tools.md`:** the ETHGlobal Faucet, Packs, Plus, Showcase (for researching past winners), workshops on YouTube, and Scaffold-ETH. It also covers the resources page, the AWS credits finalists get, and how to read the dashboard via Chrome, since the site blocks curl (403).
- **`templates/`:** `README.continuity.md`, `PREEXISTING.md`, `FEEDBACK.md`, `AI_ATTRIBUTION.md`, `video-script.md` and `submission-checklist.md`.
- **Links:** to the in-house skills `agenticplace`, `overlord` (Create3d), `professor-codephreak` (iNFT4), `solidity-dev` and `foundry-framework`.

## Verification
- **Contracts:** `forge test` passes for iNFT4, the hook and the 8004 registries. Run `forge build --sizes` with via_ir.
- **Deterministic addresses:** `Create3d.addressOf(salt)` matches the deployed address on every chain, checked with `cast code`.
- **Hedera:** HashScan shows the agent account with ≥1 inbound payment from a third party and ≥1 outbound payment for an input. The HCS topic messages match the ledger, checked against the mirror node `/api/v1/topics/{id}/messages`.
- **ENS:** `cast resolve-name` and ens-cli resolve each agent name. Text records return live values, and the ENSIP-25 link points to the 8004 entry.
- **Uniswap:** a fork test exercises the hook. A real swap on the testnet pool shows in the explorer, and FEEDBACK.md is linked in the form.
- **Live site:** after the upload, `curl` each `/markets/` file and compare its sha256 with the local file. Then load the page in Chrome and confirm the agents resolve with no console errors.
- **Submission checklist:** go through `templates/submission-checklist.md` item by item before noon EST Dec 6.

## Risks
- **Deadline:** it is Dec 6, which leaves about 3.5 build days. If time runs out, Uniswap falls back from the v4 hook to the Trading API, and mainnet ENS falls back to Sepolia.
- **Third-party revenue** depends on other teams paying the agents. Start outreach on Dec 4.
- **Nick's factory may be missing on Hedera.** In that case use the key-derived lane, and the address won't match the other chains. Document this.
- **ENSv2 may not be live on Sepolia.** Fall back to NameWrapper and say so.
- **Production changes need your OK each time:** keys, uploads, VPS changes and mainnet transactions. These are never batched into one approval.
