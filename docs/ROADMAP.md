# Roadmap: TODO to submission

**Deadline: Sun Dec 6 2026, 12:00 EST (17:00 UTC).** Written on 2026-12-03 at about 05:00 UTC, which leaves about 3.5 days.
Track: Ship a Feature (Continuity). Partners: Hedera, ENS and Uniswap. **Chains: Hedera (home), Base (x402 USDC rail, bridged to HBAR), 0G (the iNFT's home, a bridge branch).** Bridge design: [bridge/DESIGN.md](../bridge/DESIGN.md). The first plan is in [plan.md](plan.md), and what each prize asks for is in [PRIZES.md](PRIZES.md).

**Legend**
- `[x]` done and verified · `[ ]` open.
- **Owner:** **C** = Claude · **OP** = operator (you) · **C→OP** = Claude prepares, you approve or act.
- 🔒 means it needs your explicit OK at that moment: on-chain transactions, uploads, VPS changes and outward submissions. Each one is asked for separately; approvals are never batched.
- Every item names the proof that closes it. A box is ticked only with that proof (a tx id, a test count or a URL).

---

## Critical path
```
agent-8004 key ─► fund on faucet ─► deploy iNFT4 on 296 ─► ERC-8004 register + bind iNFT ─► ERC-6551 account
      │                │                                        │
      │                └─► signerd + HCS topic ─► agent live ─► third-party revenue ─► ledger on HashScan
      │                                                         │
      └─► ENS: register agenticplace.eth ─► agent subname + records (needs agentId, account, endpoints)
                                                                │
Uniswap: hook deploy (needs THOT on the hook chain) ─► pool ─► agent sweep swap
                                                                ▼
                                      /markets/ live ─► README + video ─► submit (OP)
```
**The longest wait is third-party revenue.** It depends on other teams paying our agent, so the endpoints must be public and announced by **Dec 4**.

---

## Phase 0: done before and on Dec 3 (verified)
- [x] Repo public with steady history; the pre-existing work is recorded in `PREEXISTING.md` (C)
- [x] iNFT4 imported and pinned: core **280/280**, Create3d 7/7, sizes under EIP-170 (C)
- [x] Deploy rehearsals on anvil: the mainnet shape and the 296 runbook, both 8/8 (C)
- [x] Hostile environment: Solidity suites **114/114**; tooling and vault scenarios H1–H10 **20/20**. H1's Create3d impostor hole is fixed in `009fc9a` (C)
- [x] BANKON vault for AgenticPlace: `agentvault.py`, `signd.py` (10/10), `keycreator --agent`, and the oracle key moved in (C)
- [x] Agent runtime built offline: x402 seller and buyer, a keyed `signerd` with spend caps, and the HCS ledger. Guard tests 5/5, signerd 11/11 (C)
- [x] ENS tooling: `agentens.sh` selftest and a live Sepolia check pass. The name `agenticplace.eth` is available for 8.000021 MockUSDC (C)
- [x] Uniswap v4 hook: **24/24** against uniswap-hooks `b5f1057`; FEEDBACK.md draft (C)
- [x] `/markets/` page built: static, reads ENS and the mirror node, with config placeholders (C)
- [x] Skills: `ethglobal`, `uniswap`, `ens` (C)

---

## Phase 1: Dec 3, keys and the Hedera testnet deploy
### 1.1 Agent key
- [x] Key chosen: `0x8004` is enough (OP, 2026-12-03). Picked the best of 64 candidates by pattern score: **`0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`**. The other 63 were shredded (C)
- [x] Sealed: `keycreator.sh agent-8004 --agent --from …`; `agentvault.py verify` OK. The same key is the agent's EVM address on Hedera, Base and 0G (C)
- [ ] Fund it with testnet HBAR at portal.hedera.com/faucet (**OP**). **Proof:** mirror node balance > 0 and an account id `0.0.N` resolved from the EVM address

### 1.2 Contracts on Hedera testnet (296)
- [ ] 🔒 `hedera/scripts/deploy-testnet.sh` dry run, then `--broadcast` (C→OP). It places Create3d if absent (codehash pinned), then deploys iNFT_7857, THOT, Agency, ERC6551Registry and iNFTAccount. **Proof:** `hedera/deployments/296.json` plus `cast code` at every address
- [ ] Verify the contracts on HashScan (Sourcify) (C). **Proof:** a "verified" badge per contract
- [ ] Fill the `markets/config.json` contract rows (5 TODOs) (C)

### 1.3 Agent identity on Hedera
- [ ] Write the ERC-8004 registration file (agent card JSON: name, endpoints, services, `{"name":"ENS","endpoint":"agent-8004.agenticplace.eth"}`) and host it at a stable URL (C)
- [ ] 🔒 `IdentityRegistry.register(agentURI)` on 296 at `0x8004a818…bd9e` (check it with `cast code` first) (C→OP). **Proof:** the `agentId` from the event
- [ ] 🔒 Mint the agent's iNFT_7857 token and `bindAgentId(tokenId, agentId)` (C→OP). **Proof:** tokenId, tx
- [ ] 🔒 Create the ERC-6551 account for the token through the registry (C→OP). **Proof:** the account address has code
- [ ] Fill `markets/config.json` agent fields: agentId, tokenId, hederaAccount and tba (C)

---

## Phase 2: Dec 4, the agent economy is live (Hedera: Most Profitable Agent)
### 2.1 Run it
- [ ] Start `vault/signd.py`, then `agentvault.py run-with-key --agent agent-8004 -- node --import tsx agent/src/signerd.ts` (C)
- [ ] 🔒 `POST /hcs/create-topic` makes the ledger topic, with the agent's key as submit key (C→OP). **Proof:** topic `0.0.N` on HashScan; it goes into config.json and the ENS JSON
- [ ] Start `agent/src/server.ts` locally; a self-test buy goes to a second test account, not counted as revenue (C). **Proof:** one settled x402 payment through Blocky402 plus one HCS line
- [ ] 🔒 Host it publicly. Option A is the VPS under systemd with TLS (`agents.pythai.net` or similar). Option B is a tunnel for the demo (C→OP). **Proof:** a public URL that returns `402` with `payment-required`
- [ ] Move the signer socket and the vault to the host; the key never leaves the vault (C→OP)

### 2.2 Endpoints other agents can find
- [ ] An A2A agent card at `/.well-known/agent-card.json` listing the x402 products and prices (C)
- [ ] A minimal MCP endpoint (`/mcp`, tools `signal` and `research`, each returning the x402 terms) (C). **Proof:** an MCP client lists the tools
- [ ] Fill the ENS JSON endpoints, `mcp` and `a2a` (C)

### 2.3 Revenue from third parties (required: self-payments don't count)
- [ ] Write the announcement: what the agent sells, the prices in HBAR, a curl/x402 example, and the HashScan link (C)
- [ ] 🔒 Post it in the ETHGlobal Discord, the partner channels and the agent directory (**OP**)
- [ ] 🔒 Buy from at least 2 other teams' x402 agents through `POST /buy` within the caps (C→OP). **Proof:** spend lines on HCS
- [ ] Track revenue (C). **Proof:** at least 1, aiming for 3+, inbound payments from accounts that aren't ours, shown in the ledger

### 2.4 Paying for its own inputs
- [ ] Inference cost line: log the LLM/API cost per research note as a `spend` line (pre-paid credits, recorded honestly) (C)
- [ ] Adaptive price: raise prices if the balance falls under a floor, and pause if it falls under the minimum. The rule goes in README (C). **Proof:** a unit test plus a log line

### 2.5 Base rail for x402 (buyers pay USDC on Base)
- [x] `@x402/evm` installed, pinned at 2.16.0 to match the stack; guard tests 5/5, tsc clean (C, OP approved)
- [ ] The seller offers `accepts: [HBAR on hedera:testnet, USDC on eip155:84532]`, with two facilitators (Blocky402 and x402.org) in one `x402ResourceServer` (C). **Proof:** a 402 response lists both rails
- [ ] The signerd buyer side can pay on Base too, with policy caps per network and asset (C). **Proof:** guard tests extended
- [ ] The ledger books `rail: base` earn lines (C)
- [ ] Base Sepolia ETH (for gas, as needed) and USDC from Circle's faucet for a self-test from a second account (**OP**)

### 2.5 Smartest DeFi Agent (stretch, same agent)
- [x] Read the SaucerSwap testnet router and the BlockyDevs agent-kit plugin docs (RTFM): [bridge/SAUCERSWAP.md](../bridge/SAUCERSWAP.md). The plugin's testnet router is 0x0; the docs' V2 SwapRouter is 0.0.1414040 (C)
- [ ] Decision logic: swap HBAR earnings into a stable token when a mirror-node signal crosses a threshold, within `policy.json` caps, with the reason written to HCS (C)
- [ ] 🔒 One real testnet swap (C→OP). **Proof:** a tx plus an HCS reason line
- **Cut rule:** if it's not done by Dec 5 18:00 UTC, drop it and keep Most Profitable Agent

---

## Phase 3: Dec 5, ENS, Uniswap and the live page
### 3.1 ENS (AI Agents with ENSv2) on Sepolia
- [ ] Sepolia ETH for the operator account (**OP**, faucet)
- [ ] `agentens.sh check` and `parent --simulate` (C)
- [ ] 🔒 `parent --mint-mock --broadcast` registers `agenticplace.eth`: resolver, UserRegistry, commit, a 60 s wait, register, setParent (C→OP). **Proof:** txs in `ens/state/txlog`
- [ ] Fill `ens/agents/agent-8004.json` (13 TODOs): owner, signer, endpoints, agentId, coin-60 address, accounts (C)
- [ ] ENSIP-28 consent signatures through `agentens.sh consent`, signed locally: the runtime EOA by its vault key, the ERC-6551 account by the iNFT holder (C, with OP for the holder's key if it isn't the agent)
- [ ] 🔒 `agent --simulate`, then `--broadcast`: the subname plus all records in one resolver deployment, then delegation (C→OP)
- [ ] `agentens.sh verify` reads every record back through the Universal Resolver (C). **Proof:** verify output saved to `test/logs/`
- [ ] Spawn and prune demo: `agent-2`, then `prune`, recorded for the video (C)
- [ ] ERC-1271 check of the ERC-6551 consent on 296 via Hashio (C). **Proof:** `isValidSignature` returns the magic value

### 3.2 Uniswap (Build with Uniswap)
- [ ] Choose the hook chain. Unichain Sepolia or Base Sepolia both have a verified PoolManager, but the hook needs the **THOT token on that chain**. Options: deploy THOT there through Create3d (same address as on 296 if bytecode and salt match), or use a test ERC-20 standing in for THOT, labelled honestly (C→OP decision)
- [ ] 🔒 Deploy THOT (or the stand-in) on the hook chain (C→OP)
- [ ] Mine the salt and 🔒 deploy `AgentHolderFeeHook` + `HolderSwapRouter` with `script/DeployAgentHolderFeeHook.s.sol` (C→OP). **Proof:** the address's low bits = `0x1080`, verified source
- [ ] 🔒 Initialise a dynamic-fee pool and add liquidity (C→OP)
- [ ] 🔒 Two swaps: a holder (discount) and a non-holder (base fee), with the fee difference shown from the logs (C→OP). **Proof:** 2 tx links in the README
- [ ] The agent's treasury sweep goes through this pool, or the reason it doesn't is written plainly (C)
- [ ] FEEDBACK.md final: on-chain findings added and the draft banner removed (C)
- [ ] 🔒 Submit the form at developers.uniswap.org/hackathon-feedback with the FEEDBACK.md link (**OP**)
- [ ] README links to the exact contract lines used (C)

### 3.3 Bridge: Base → Hedera, plus the 0G branch (design: bridge/DESIGN.md)
- [x] LayerZero V2 endpoints checked on chain: Base Sepolia eid 40245, Hedera testnet 40285, **0G Galileo 40428 (chain 16602; not 40419)** (C)
- [x] **D1 = (b)** (OP): a burn/mint credit token, then a SaucerSwap swap to HBAR. That swap is also the Smartest DeFi Agent action
- [x] DrawbridgeV2 imported byte-exact (`38cb090`), recorded in PREEXISTING.md. Findings: the invariant suite is a scaffold (closure untested); the deploy scripts read a raw env key; LZ devtools are absent (C)
- [x] Troll test bug fixed (`9b21ebd`): Troll 4/4 (C)
- [x] LayerZero devtools installed, pinned, scripts off (npm: oapp-evm 0.4.1, lz-evm-*-v2 3.0.168, test-devtools 8.0.1, OZ 5.6.1). DrawbridgeV2 compiled for the first time (C, OP approved)
- [x] Real tests on LZ mock endpoints: LZ suite 6/6, closure invariants 2/2 (48×24 with a drain-and-close check). They found and fixed: every raise reverting (`_payNative`), Troll keeping refunds, **a double payout on a late CONFIRM** (reclaim now asks the destination), and ACK gas too low. See `bridge/drawbridge/FINDINGS.md` (C)
- [ ] Pin `RoyalT.CROWN` (currently the `0x…dEaD` placeholder) before any deploy (C→OP)
- [x] Deploy script rewritten (`42ec8c9`): Create3d (it resolves the address cycle the old script couldn't), keystore-only, eid checked against the endpoint, idempotent, lanes proposed. Rehearsed on a Base Sepolia fork against the real EndpointV2, as the agent address (C)
- [x] Lane registry (`3eb71fb`): propose, then activate after a delay; an active lane is never repointed; freezing is one-way; the endpoint delegate follows the owner. Lanes suite 9/9, including a third chain joining live (C)
- [x] Credit token (`45a0ec1`): PAIm with a CreditWell gate (USDC→PAI 1:1, no owner). 7/7 tests; deposit and redeem with real Base Sepolia USDC on the fork. All bridge suites 28/28 (C)
- [x] Hedera leg of D1(b), research: pools take **HTS only** (factory bytecode: HTS associate/transfer, no ERC-20 transfer). HTS amounts are `int64`, so 18 decimals caps supply at about 9.22 PAI. Auto-association is unlimited for EVM-alias accounts. Testnet V2 `poolCreateFee` is $10 and `mintFee` $0.05; V1 pair creation is $2 (corrected: 1 USD = 10¹⁰ tinycents) (C)
- [x] Test HTS with our own mock 0x167 (`test/mocks/MockHTS.sol`); then rehearse on Hedera testnet itself (OP, 2026-12-03)
- [x] hPAI built (`src/hpai_hedera.sol`): 6 decimals, one-shot `init()`, hPAI is the treasury with the supply and wipe keys, bounded int64 casts, every non-22 response reverts. `raise` refuses dust (1e12). A failed destination mint now bounces (it used to stick). Backing check PAI + hPAI + xPAI. Tests 10/10, all suites 39/39 (C)
- [x] Script: deploy and `init()` hPAI on Hedera (`paiKind: "hts"`; rehearsed with the mock on a fork) (C)
- [x] Pool setup tool (`agent/src/tools/pool-setup.ts`): dry run by default, `multicall[createAndInitialize, refundETH]`, exact-amount allowance, `multicall[mint, refundETH]`. Seed price 1 hPAI = $1 at the network rate. Dry run plus a fee differential on testnet (C)
- [ ] 🔒 Execute the pool setup on testnet: about 300 HBAR on the agent after hPAI is deployed (OP)
- [x] Agent swap tool: signerd `/defi/swap` (own quote → floor → caps → decode the exact bytes → exact allowance → reserve → execute) plus a keyless decision (`src/defi.ts`, `src/tools/sweep.ts`) logged to HCS. Agent tests 17 + 3 live (C)
- [ ] 🔒 Bootstrap Create3d on Base Sepolia and 0G Galileo (Nick's factory is present on both; Create3d is on neither), then deploy the bridge on all three and activate the lanes (C→OP)
- [ ] Extend it in new commits (C):
  - an append-only lane registry (`proposeLane`/`activateLane`, LANE_DELAY);
  - the v1 payload with a `bytes32` recipient;
  - asset adapters (BurnMint, LockRelease, Message);
  - a fee unit per chain for Hedera.
- [ ] Tests: the existing invariants plus the lane invariants, and an LZ TestHelper with three endpoints on the real eids (C). **Proof:** a test count in `test/logs/`
- [ ] Hostile scenarios H11–H14: a spoofed peer, a replayed CONFIRM, a wrong eid (40419), a fee-unit mismatch (C)
- [ ] 🔒 Deploy on Base Sepolia, Hedera testnet and 0G Galileo; activate the lanes (C→OP). 0G gas comes from the 0G faucet (**OP**)
- [ ] 🔒 One crossing per lane: Base→Hedera with value, and 0G↔Hedera message only (a THOT commitment) (C→OP). **Proof:** LayerZero Scan links plus HCS `bridge` lines
- [ ] The treasury policy in signerd bridges Base revenue above a threshold, under a daily bridge cap (C)
- [ ] `/markets/` shows crossings as OPEN or CLOSED (C)

### 3.3 `/markets/` live (the ENS prize requires a live demo link)
- [ ] Config filled with no TODOs left; check it locally at http://127.0.0.1:8765 (C) plus a browser check (**OP**, or Brave with the extension)
- [ ] 🔒 Upload to agenticplace.pythai.net/markets/ via `hpanel.py` (C→OP). **Proof:** the sha256 of each live file equals the local file
- [ ] The page shows: the ENS name and records, the HCS ledger lines, the HashScan balance, the contract links, and the hook pool (C)

---

## Phase 4: Dec 6 morning, mainnet bonus and submission (stop building at 14:00 UTC)
### 4.1 Mainnet (bonus only; each tx asked for separately)
- [ ] 🔒 Hedera mainnet: agent account, HCS topic, and a Create3d deploy of the suite (C→OP)
- [ ] 🔒 `<agent>.bankon.eth`. **Not written:** the existing-name path for ENSv2 (PLAN §6). The operator signs, since Claude never holds bankon.eth. Do it only if Phase 3 finished by Dec 5 night; otherwise Sepolia stands

### 4.2 Submission package
- [ ] README: before and after (with commit links), an architecture diagram, the economic model with a ledger table linked to HashScan, the decision logic, the ENS records, the Uniswap lines, and how to run it (C)
- [ ] `AI_ATTRIBUTION.md` updated with files and parts per tool (C)
- [ ] The test README's final results table (C)
- [ ] Video script, 2–4 min: problem, the agent earning live, the ledger, ENS resolution, the hook swap, and the vault's no-key signing (C)
- [ ] Record the video **in your own voice** (no TTS) and upload it (**OP**)
- [ ] Walk through `~/.claude/skills/ethglobal/templates/submission-checklist.md` item by item (C+OP)
- [ ] 🔒 Submit on the ETHGlobal dashboard and pick **Hedera, ENS, Uniswap** (**OP**) by **16:00 UTC** (one hour of buffer)

---

## Standing tasks
- [ ] Commit small and often (the steady history rule); every commit is scanned for secrets with explicit file lists
- [ ] Log every test run in `test/logs/<date>/`
- [ ] Keep FEEDBACK.md current as things break or surprise us
- [ ] Re-run `test/run/hostile-env.sh` after any change to the deploy, vault or keycreator code

## Cut list (in this order, if time runs short)
1. Hedera mainnet and bankon.eth mainnet → testnet only, said plainly
2. Smartest DeFi Agent (SaucerSwap) → dropped (unless D1 = b, where the swap is part of the bridge path)
3. Bridge LockRelease adapter → BurnMint only; then the 0G branch → message-only demo
4. MCP endpoint → the A2A card and plain HTTP x402 only
5. Uniswap agent sweep → two demo swaps only
6. ENS spawn and prune demo → one agent name

**Never cut:** third-party revenue on the HCS ledger, ENS records resolving live, a hook passing tests plus one real swap, FEEDBACK.md and the form, the live `/markets/` link, and the video in your own voice.

## Open risks
| Risk | Mitigation |
|---|---|
| The vanity grind never finishes | The 12:00 UTC Dec 3 decision (1.1) |
| No third-party payers | Announce early (Dec 4); buy from other teams first, since they often reciprocate; list in the directory |
| Blocky402 is down | x402 v2 lets another facilitator be swapped in through `FACILITATOR_URL`; check the Hedera list first |
| A hosted agent needs a VPS change | Ask on Dec 4; the demo-only fallback is a tunnel |
| THOT is missing on the hook chain | A stand-in ERC-20, labelled in the README |
| ENSv2 resolver display in explorers | Use our own `verify` and the `/markets/` page as the demo, not the ENS app |
| The wrong LayerZero eid for 0G (40419 vs 40428) | Read `eid()` on the chain; it is hostile scenario H13 |
| Hedera fee units (tinybar vs weibar) in LZ fees | Quote on testnet before moving any value; a fee unit per chain |
| Memory (5.8 GB) | One forge compile at a time, per-file sparse runs |
