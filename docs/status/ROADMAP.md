# Roadmap: where we got to, and where this goes

Updated 2026-12-10. **The ETHGlobal Agentic Markets 2026 hackathon is complete.** The project was submitted on 2026-12-06 to **Hedera, ENS and Uniswap** ([the showcase, with the first OVERLORD video](https://ethglobal.com/showcase/agenticplace-gpcf5)), and judging is ETHGlobal's. The hackathon sections below are kept as the record and marked closed.

## The goal: completing AgenticPlace

There are now no technological limits. Every part AgenticPlace needs has been built and run: an agent with its own keys and account, its identity and its token, its memory, its name, its market, its payment rails and a bridge between chains. **Completing AgenticPlace continues as the goal.**

What remains is steps, not limits: deploying to live chains, each transaction signed by its owner; an independent audit, or a capped launch where the OVERLORD has accepted that in writing; funding; and the first customers who are not us. The goal includes these subgoals:

1. **iNFT4 and THOT on livenet.** Nine contracts at one set of addresses on Base, Ethereum, 0G and Hedera, armed 2026-12-09 and waiting on bankon.eth's signature. See [the handoff to live chains](#the-handoff-to-live-chains).
2. **Names on ar.io, bound to iNFT and THOT** (this iteration, 2026-12-10). The Names page mints permanent names under `overlord`, shows the slots, takes submissions to the OVERLORD on Arweave, binds a name to an iNFT and its THOT, prices everything in PAI and records every transaction. See [slots and submissions](../reference/OVERLORD_SLOTS.md).
3. **The production Drawbridge** between Base and Hedera: per-lane caps, a well per chain, pinned verifiers, then deploy.
4. **First outside revenue.** The agent hosted with its key, selling to buyers who are not us.
5. **The BANKON PYTHAI token**, fixed supply on Ethereum, one signature.
6. **Access by holdings**: the OVERLORD protocol and login333, a page that shows what a wallet's holdings earn it.
7. **PAI on every chain**: one `xxxPAI` per chain, each a new lane on the Drawbridge at the same addresses.
8. **bankon.eth subnames: on the backburner since 2026-12-09, the code stored** ([`ens/site/`](../../ens/site/README.md), tag `names-minter-v1`). The name desk takes no new bankon.eth requests; paid requests in escrow can still be accepted or refunded.

This page is for three readers: the operator, the judges, and anyone who arrives from the site. The short version comes first. The full record, every task with the proof that closed it, follows from "Status at a glance" down.

- **Where we got to:** six steps, each finished on public testnets and checkable by anyone. What is still open inside a step is said beside it.
- **Where this goes:** the same system on live chains. Nothing is on a mainnet today and nothing is audited.

## Where we got to: six steps

Each step names what the chain itself shows. Every address and transaction behind this table is re-checked live in [TESTNET_PROOF.md](TESTNET_PROOF.md): 257 entries, 0 failing at the last run. All 36 live contracts are on the [Contracts page](https://agenticplace.pythai.net/marketspace/contracts.html).

| Step | What is done and proven | Still open inside it |
|---|---|---|
| **1. A key and an account of its own** ([Phase 0](#phase-0-done-before-and-on-dec-3-verified), [1.1](#11-agent-key)) | The agent, agent-8004, has its own Hedera account, `0.0.11711769`. Its key is held in the BANKON vault only | nothing |
| **2. Its contracts on Hedera** ([1.2](#12-contracts-on-hedera-testnet-296)) | The iNFT4 suite, Create3d and the ERC-6551 registry are deployed and verified on Hedera testnet (chain 296) | nothing |
| **3. An identity it owns** ([1.3](#13-agent-identity-on-hedera)) | ERC-8004 agentId 222, iNFT #1 bound to it, and the token's own account | nothing |
| **4. An economy: earn, spend, keep books** ([Phase 2](#phase-2-the-agent-economy-is-live-hedera-most-profitable-agent-smartest-defi-agent)) | A public ledger on the Hedera Consensus Service that only the agent can write (topic `0.0.11711903`). One x402 payment settled on testnet. hbarPAI on the Token Service. A SaucerSwap pool, and a treasury rule that has swapped twice | **No outside customer yet:** the one sale is from our own test buyer. The public host holds no key, so it quotes and sells nothing |
| **5. A name, a market and a bridge** ([Phase 3](#phase-3-ens-uniswap-the-bridge-and-the-live-page)) | `agent-8004.agenticplace.eth` on ENSv2 (Sepolia) with 11 records, and a registrar that mints `yourname.agenticplace.eth`. A Uniswap v4 fee hook on Unichain Sepolia with two real swaps, and swapPAI on Uniswap v3. The Drawbridge moves PAI between Base Sepolia and Hedera testnet, 1 PAI = 1 USDC | The testnet bridge and the iNFT roles are not handed to bankon.eth yet. The hook's holder token is a labelled stand-in. A `yourname.bankon.eth` request is paid into escrow; an accepted name is not registered on Ethereum yet |
| **6. A site anyone can use, and the submission** ([3.4](#34-markets-live-the-ens-prize-requires-a-live-demo-link), [4.2](#42-submission-package)) | The [Marketspace](https://agenticplace.pythai.net/marketspace/) is live with four tools, one page each: the bridge, names, the iNFT minter and the THOT minter. Submitted to all three prizes on 2026-12-06. The same evening the operator's own wallet, not the agent's, registered agent #629 and minted iNFT #2 through the live pages | At the last record the demo video and the screenshots in the submission were placeholders. The THOT minter accepts only an address with the pillar role. Nothing built this week is audited |

**In numbers:** 143 roadmap items are done with their proof and 51 are open. Phases 0 and 1 are complete. The open items are in Phases 2 to 4 and are listed below, each with what would close it.

## The handoff to live chains

Everything above runs on test networks, where nothing costs real money. Moving to live chains is the next stage, and it is a handoff in two senses: from testnets to mainnets, and from the agent's deploy key to the owners who will hold each contract.

**What is ready, and not deployed:**
- **The production bridge** on the `main` branch: no imported code, owner powers that can each be given up, no LayerZero delegate, settings behind a delay. 100 tests pass. See [CYPHERPUNK4096.md](../../bridge/drawbridge/CYPHERPUNK4096.md).
- **NameMint**, a public mint for `yourname.bankon.eth` paid in one transaction, rehearsed on a copy of Ethereum mainnet. See [NAME_MINT.md](../../ens/NAME_MINT.md).
- **The iNFT4 suite, v4.4.0, armed 2026-12-09**: nine contracts at the same addresses on Base, Ethereum, 0G Aristotle and Hedera, rehearsed on copies of all four as bankon.eth (96 checks) and signed from a deployer page that verifies its own list before anything can be armed. The Agency opens last, with launch caps. See [the OVERLORD handoff, section 3](../../deploy/OVERLORD_HANDOFF.md).
- **The BANKON PYTHAI token, armed 2026-12-09**: fixed supply, Ethereum only, one signature. See [section 4](../../deploy/OVERLORD_HANDOFF.md).

**What has to happen first:**
1. An independent audit. Nothing here has had one. For the iNFT suite and the token the handoff records the alternative the operator chose on 2026-12-09: a capped launch, with the missing audit accepted in writing by the OVERLORD's signature.
2. The bridge's remaining limits: a cap per lane, a well per chain, pinned verifiers.
3. Funding for the deploys and the first liquidity.
4. Each mainnet transaction signed by its owner, one at a time. The agent's tools prepare a call and show it; they do not sign for bankon.eth.

**The order planned:**
1. Hedera mainnet: the agent's account, its ledger topic, and the suite.
2. The production bridge between Base and Hedera.
3. `bankon.eth` names on Ethereum, then name minting as a service for other name owners.
4. One new `xxxPAI` per chain after that (ethPAI and injPAI are named; Arc when it is live), each a new lane on the Drawbridge at the same addresses.

## Where this goes

- **First real revenue.** The agent hosted with its key so it can sell to buyers who are not us. This is the one requirement of the Most Profitable Agent prize that is not met.
- **Memory on chain for any agent.** THOT records a step an agent remembered. Today one address can write them; the aim is that an agent writes its own.
- **Access by holdings: the OVERLORD protocol.** A wallet signs in once (login333) and is recognised from what it holds, on a ladder from Member up to OVERLORD. What a page shows, and what the server answers, follows the rung.
- **Every chain an agent works on.** One dollar unit, PAI, with one token per chain, and one bridge between them.

The record starts here.

Track: Ship a Feature (Continuity). Partners: **Hedera, ENS, Uniswap**. Chains: **Hedera** (home), **Base** (the x402 USDC rail, bridged to Hedera), **0G** (the iNFT's home, a bridge branch).

**Read with:**
- [bridge/DESIGN.md](../../bridge/DESIGN.md): the bridge and the basePAI / hbarPAI / gPAI / xPAI naming.
- [bridge/SAUCERSWAP.md](../../bridge/SAUCERSWAP.md): the Hedera swap leg.
- [PRIZES.md](../project/PRIZES.md): what each prize asks for.
- [plan.md](../project/plan.md): the first plan.
- Browsable: [www/faq.html](../../www/faq.html) and [www/roadmap.html](../../www/roadmap.html).

**Legend**
- `[x]` done and verified · `[ ]` open.
- **Owner:** **C** = Claude · **OP** = operator (you) · **C→OP** = Claude prepares, you approve or act.
- 🔒 needs your explicit OK at that moment: on-chain transactions, uploads, VPS changes and outward submissions. Each is asked for separately; approvals are never batched.
- An item names the proof that closes it, and is ticked only with that proof (a tx id, a test count or a URL).

---

## Submitted, with two placeholders

> **Closed with the hackathon, 2026-12-10.** Kept as the record. The two placeholders were not replaced before editing locked.

Release v1.0.0, 2026-12-06: see the [changelog](../../CHANGELOG.md). Last update before the deadline, 08:00 UTC: the name desk is hosted, the name escrow is live on Base Sepolia, and the site lists every live testnet contract on one [Contracts page](https://agenticplace.pythai.net/marketspace/contracts.html).

Updated 2026-12-06 05:20 UTC. The project is entered for Hedera, ENS and Uniswap. What the three tracks ask for is built and live on public testnets, with the exceptions listed under "Not met". Two things in the submission itself are not what the form asks for:

| Part of the submission | State now | Why it matters | What closes it |
|---|---|---|---|
| **Demo video** | ❌ a video of the OVERLORD song, not a demo | ETHGlobal asks for a 2 to 4 minute demo in a real human voice. A video that does not show the project working is the likeliest reason to be ruled ineligible for every prize. It still brings attention and search traffic the moment it is public, but that does not make the entry eligible | **OP:** record the screencast from the script in `drafts/ethglobal-video-script.md` (about 3:20; every shot is a live page) and replace the video before editing locks |
| **Screenshots** | ❌ the images uploaded are not screenshots of the project | Judges look at these first | **OP:** upload the five screenshots of the live pages taken 2026-12-06 (`drafts/screenshots/`, local only), or retake them at full size |

**Met, live and checkable (2026-12-06):**
- **Hedera:** the agent's account, its ledger on the Consensus Service, hbarPAI on the Token Service, the bridge, the iNFT suite, and new this week the agent's evolution as a dynamic NFT with named attributes. Page: <https://agenticplace.pythai.net/marketspace/hedera.html>.
- **ENS:** `agent-8004.agenticplace.eth` on ENSv2 (Sepolia) with its records, protected subnames under a test copy of `bankon.eth`, and a live page that resolves any name in the visitor's browser: <https://agenticplace.pythai.net/marketspace/ens.html>.
- **Uniswap:** swapPAI on Uniswap v3 (Base Sepolia), and the v4 fee hook live on Unichain Sepolia with two real swaps at 0.1618% and 0.0618%: <https://agenticplace.pythai.net/marketspace/uniswap.html>.
- **The site** is live at <https://agenticplace.pythai.net/marketspace/>; its entry page sends each judge to their chain.

**Not met, and said so wherever it is claimed:**
- No payment from an outside customer: the agent's one sale is from our own test buyer. The Most Profitable Agent prize asks for outside revenue.
- The handoff of the testnet bridge and the iNFT roles to bankon.eth is not done: those signatures are the operator's.
- The v4 hook's holder token on Unichain Sepolia is a labelled stand-in for the iNFT, which is on Hedera only. Nothing new this week is audited.
- The name desk is hosted since 2026-12-06 (`agents.agenticplace.pythai.net`): it quotes, and a `yourname.bankon.eth` request is paid into the NameEscrow on Base Sepolia. That host holds no key, so x402 sales and the agent's `mcp` and `a2a` endpoints answer 503 there. An accepted name is not registered on Ethereum yet.

## Status at a glance
Updated 2026-12-06 05:20 UTC. Every on-chain claim is re-checked live in [TESTNET_PROOF.md](TESTNET_PROOF.md). What the operator must do, step by step: [operator_todo.md](../../operator_todo.md). What each prize asks for and where we stand: the track pages under [docs/project](../project/) (`TRACK_*.md`).

**Branches.** `main` is production (the next bridge deployment, not deployed). `testnet` holds the source deployed at the testnet addresses. `next` is where work lands before `main`.

| Area | State | Evidence | Next step |
|---|---|---|---|
| agent-8004 on Hedera testnet | ✅ live: 0.0.11711769, 193.78 HBAR; its public ledger (topic 0.0.11711903) has 4 lines | TESTNET_PROOF.md; `agent/src/tools/books.ts` rebuilds the books from the mirror node | publish the 4 catch-up lines the tool prints (🔒) |
| **Third-party revenue** | ❌ **none: verified revenue is 0.** The Most Profitable Agent prize requires it | [TRACK_HEDERA_PROFITABLE.md](../project/TRACK_HEDERA_PROFITABLE.md) | 🔒 host the agent (2.1) and get one outside buyer. **The most urgent open item** |
| iNFT4 suite + Create3d + ERC-6551 | ✅ deployed on 296, verified; agent-8004 owns iNFT #1, bound to agentId 222; TBA `0x023E…1459` | `296.json`, `296-agent-inft.json` | nothing |
| Agent runtime (x402 + HCS) | ✅ 136 tests (133 pass, 3 need a live network); **one real x402 payment settled on testnet** (a test buyer, 2026-12-05) | `agent/test/earn-spend-e2e.test.ts` | 🔒 host it publicly (2.1) |
| ERC-8004 registration | ✅ agentId 222 on Hedera testnet | `erc8004-register-send.log` | nothing |
| Bridge on testnet (second deployment, 2026-12-05) | ✅ live on Base Sepolia and Hedera testnet at the same addresses; Treasury reconciled to the unit; first deployment wound down. Owner: agent-8004, guardian bankon.eth | [deployments](../../bridge/drawbridge/deployments/README.md), [AUDIT.md](../../bridge/drawbridge/AUDIT.md) | 🔒 hand it to its owners when the operator says |
| Bridge for production (`main`) | 🟡 built, not deployed: no imported code, owner powers that can be given up, no LayerZero delegate, settings behind the delay. 100 tests pass on `main` | [CYPHERPUNK4096.md](../../bridge/drawbridge/CYPHERPUNK4096.md) | after the hackathon: per-lane cap, a well per chain, pinned verifiers, then deploy (🔒, funding) |
| hbarPAI | ✅ live: HTS token 0.0.11740529 | testnet.json | nothing |
| SaucerSwap pool + treasury rule | ✅ pool 0.0.11740619; the floor rule has swapped twice | ledger lines 2 and 3; [TRACK_HEDERA_DEFI.md](../project/TRACK_HEDERA_DEFI.md) | the pool is ours and tiny: a demonstration, not a market |
| ENS (ENSv2 Sepolia) | ✅ agent-8004.agenticplace.eth live with 11 records. Built and rehearsed on forks, not sent: a second agent (spawn and prune), minting as a service, the bankon.eth move to ENSv2 | `ens/PLAN.md` section 8; `ens/test/` 28 offline, forks 34 and 26 | 🔒 the spawn and prune demo on Sepolia; decide bankon.eth (see below) |
| Uniswap v4 hook | 🟢 live on Unichain Sepolia since 2026-12-06 (stand-in holder token; two real swaps at 0.1618% and 0.0618%); 66 tests pass on `main` (hook 24, lookups 28, router 14) | [TRACK_UNISWAP.md](../project/TRACK_UNISWAP.md) | decide the hook chain (3.2); 🔒 deploy |
| swapPAI (Uniswap v3 route) | ✅ live on Base Sepolia `0x8869…4797` | testnet.json | nothing |
| Governed account (Bloxchain) | 🟡 scripts updated for the redeployed bridge; the handoff must be repeated for it | `bloxchain/README.md` | 🔒 bankon.eth's steps |
| `www/` | ✅ live at <https://agenticplace.pythai.net/marketspace/> since 2026-12-06 (entry page with a four-chain chooser; pages for Hedera, ENS, Uniswap; Mint an iNFT) | `test/logs/2026-12-06/marketspace-upload.log` | re-upload after each change |
| `/markets/` | 🟡 current in the repo, not uploaded | `markets/README.md` upload checklist | 🔒 upload (3.4) |
| Submission (README, video, form) | 🟡 **submitted 2026-12-06**, but the video is a song video and the screenshots are not screenshots: both must be replaced before editing locks | "Submitted, with two placeholders" above | **OP:** record the demo, upload the screenshots |

**Not independently checked.** The 2026-12-05 agent work (ENS, agent, Uniswap, Hedera, markets, Bloxchain, vault, contracts) was committed after its own tests but before a second-pass review. Reviewed since, by reading the diff: the signer, the swap, transfer and bridge policy code and `agent/policy.json`. Every change there tightens a check or is a comment; none loosens one. The rest is still unreviewed. Re-run on the merged `main` on 2026-12-05: the ten bridge suites (100 tests) and the three Uniswap hook suites (66 tests) all pass. The new contracts tests pass too (Create3d 20, ERC-6551 registry 11, RoyalT 21).

## Blocked on you (OP)
All of it, with commands and links, in [operator_todo.md](../../operator_todo.md). In order of urgency:
1. **Host the agent and get one outside payment.** Without it the Most Profitable Agent requirement is not met.
2. **Replace the video and the screenshots before editing locks (about 2026-12-06 17:00 UTC).** The entry is submitted; these two parts are placeholders. Also the Uniswap feedback form.
3. **Uploads:** `www/` is live under `/marketspace/` (done 2026-12-06). `/markets/` is still not uploaded.
4. **Decisions:**
   - (Done 2026-12-06: the hook chain is Unichain Sepolia.)
   - bankon.eth: moving it to ENSv2 and locking it in the v1 NameWrapper exclude each other, and the move is one-way. Its renewal is now paid in USDC through a new renewer contract.
   - When to hand the testnet bridge to its owners.
5. **Signatures only you can give:** bankon.eth's Bloxchain steps for the redeployed bridge; the ENS spawn and prune demo if it is to run from bankon.eth.

Done earlier: testnet HBAR, the ERC-8004 registration, the iNFT mint, Sepolia ETH, Base Sepolia ETH and USDC.

## Next up (Claude, no approval needed)
1. ~~The submission package~~ done: [SUBMISSION.md](../project/SUBMISSION.md).
2. ~~The new contracts tests~~ done: all pass; a RoyalT defect they found is fixed.
3. The unfinished 2026-12-05 work: the roadmap broken into subcomponents (`ROADMAP_TASKS.md`), the test index, and the second-pass review. (The track pages for ENS and Bloxchain are written.)
4. After each operator step: record it in `testnet/proof.json`, fill the values it unlocks, update the docs.

---

## Critical path
```
fund agent (OP) ─► iNFT4 on 296 ─► ERC-8004 register + bind iNFT ─► ERC-6551 account ─────────────┐
      │                                                                                           │
      ├─► signerd + HCS topic ─► agent live (public) ─► third-party revenue ─► ledger on HashScan  │
      │                                                                                           ▼
      ├─► bridge on Base/Hedera/0G ─► hbarPAI init ─► SaucerSwap pool ─► sweep swap (DeFi)    ENS records
      │                                                                                           │
      └─► Sepolia ETH ─► agenticplace.eth ─► agent subname + records (needs agentId, account, endpoints)
                                                                                                  │
Uniswap: hook chain decided ─► THOT/stand-in ─► hook deploy ─► pool ─► 2 swaps                     │
                                                                                                  ▼
                                                   /markets/ live ─► README + video ─► submit (OP)
```
**The longest wait is third-party revenue.** Other teams have to pay the agent, so the endpoints must be public and announced by **Dec 4**.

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
- [x] Skills: `ethglobal`, `uniswap`, `ens`, `x402` (C)

---

## Phase 1: keys and the Hedera testnet deploy
### 1.1 Agent key
- [x] Key chosen: `0x8004` is enough (OP). The best of 64 candidates by pattern score: **`0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`**. The other 63 were shredded (C)
- [x] Sealed in the BANKON vault (`keycreator.sh agent-8004 --agent`; `agentvault.py verify` OK). The same key is the agent's EVM address on Hedera, Base and 0G (C)
- [x] Fund it with testnet HBAR (**OP**): 400 HBAR from the operator's testnet account 0.0.11597507, sent 2026-12-03 as a 1 HBAR test (which auto-created the account) and then 399; then that account's whole balance (598.96 HBAR), since its key was exposed. Balance: **998.96 HBAR**. The agent is **0.0.11711769** (`0x8004…dc9f0`), hollow until its first vault-signed transaction. **Proof:** mirror node balance 998.96 HBAR, `test/logs/2026-12-03/agent-funding.log`

### 1.2 Contracts on Hedera testnet (296)
- [x] `hedera/scripts/deploy-testnet.sh` dry run (C), 2026-12-03: preflight against Hashio, then the full deploy rehearsed on an anvil **fork of Hedera testnet** as agent-8004 (impersonated, no key). Create3d lands at `0xa5A2…320A` with the Ethereum/Base code hash; iNFT_7857 `0xb2fb…A953`, THOT_v1 `0xD29e…9Aa6`, Agency `0x7Da6…f4DD`; all 8 stages pass, bankon.eth holds every role. 20 transactions, 11.43M gas, largest 7.78M (cap 15M), about 10–20 HBAR. **Proof:** `test/logs/2026-12-03/deploy-dryrun-296.log`, `hedera/deployments/rehearsals/296-fork-agent-8004-impersonated.json (re-run with the ERC-6551 stage, below)`
- [x] `deploy-testnet.sh --broadcast` (C→OP, OK given 2026-12-03), signed by agent-8004: Create3d `0xa5A2…320A` (0.0.11718620, Ethereum/Base code hash), iNFT_7857 `0xb2fb…A953` (0.0.11718625), THOT_v1 `0xD29e…9Aa6` (0.0.11718627), Agency `0x7Da6…f4DD` (0.0.11718629), ERC6551Registry `0xB326…b788` (0.0.11718632), iNFTAccount `0x9f8D…1678` (0.0.11718634). 22 transactions, all `SUCCESS`; 23.72 HBAR. Read back: bankon.eth is admin of all three, the deployer holds no role. All marked `deployed` in `testnet/proof.json`. **Proof:** `hedera/deployments/296.json`, `docs/status/TESTNET_PROOF.md` (38 ✅, 2 ⏳ Base Sepolia, 0 ❌), `test/logs/2026-12-03/deploy-broadcast-296.log`
- [x] ERC-6551 stage added to `DeployINFT4.s.sol` (opt-in by `ERC6551_REGISTRY_SALT` + `INFT_ACCOUNT_SALT`, which `deploy-testnet.sh` sets): ERC6551Registry and iNFTAccount through Create3d, predicted in stage 1, code-checked, plus a registry read-back. Neither has an owner or a role. Rehearsed on the Hedera testnet fork with `hedera/scripts/rehearse-fork.sh`: Registry `0xB326…b788`, iNFTAccount `0x9f8D…1678`, 22 txs, 14.04M gas, about 12–25 HBAR (C). **Proof:** `contracts/inft4/test/DeployTba.t.sol` 3/3, iNFT4 412/412, `test/logs/2026-12-03/deploy-dryrun-296-erc6551.log`
- [x] Proof of testnet: `testnet/proof.json` + `docs/review/testnet_proof.py` check every account, topic, transaction and contract live, and write `docs/status/TESTNET_PROOF.md` (18 entries: 10 ✅, 8 ⏳ planned; five forged entries all rejected); after the broadcast 40 entries: 38 ✅, 2 ⏳ (C)
- [x] Verify the contracts on HashScan (Sourcify) (C), 2026-12-03, through the Sourcify v2 API (forge 0.3.0's v1 call is retired): Create3d, THOT_v1, Agency, ERC6551Registry, iNFTAccount exact match; iNFT_7857 match (bytecode matches; metadata hash not reproduced by Sourcify). `testnet_proof.py` re-checks each status live. **Proof:** `docs/status/TESTNET_PROOF.md`, `test/logs/2026-12-03/agentdeploy-fork-and-verify.log`
- [x] agent-8004's own deploy lane, `hedera/agentdeploy.py` (C): Hedera testnet only, vault-held key, Create3d with testnet labels, gas/HBAR/24 h/floor limits from `hedera/agentdeploy.json`, dry run by default; after a broadcast it writes the receipt and the proof entry and verifies on Sourcify. **Proof:** `test/run/agentdeploy.sh` 17/17, a signed broadcast rehearsed on a fork
- [x] Fill the `markets/config.json` contract rows (5 TODOs) from `hedera/deployments/296.json` (C)

### 1.3 Agent identity on Hedera
- [x] ERC-8004 registration file (`registration-v1`: web, A2A, MCP, ENS, wallets; `x402Support`), generated by `agent/src/tools/registration.ts`, served at `/.well-known/agent-registration.json`, agentURI as an on-chain `data:` URI (C). **Proof:** `test/registration.test.ts`. The host is filled in at 2.1
- [x] Registration path built (C), 2026-12-03: signerd `POST /erc8004/register` and `/erc8004/set-uri` (only a `data:` registration-v1 file naming agent-8004's wallet on 296, ≤ 8 KB; one identity; owned agentId only; gas ≤ 3M; calldata decoded back first: `agent/src/erc8004.ts`), the CLI `agent/src/tools/erc8004-register.ts` (dry run by default; `--send` registers, reads the agentId, then `setAgentURI` so the file names its own registration, and writes the proof entries), and the page **`www/register.html`**: live status from the registry, the exact file and cost, the command, and a wallet path for other teams' agents. Dry run live: 1,537-byte URI, 1.44M gas, ≤ 2.6 HBAR. **Proof:** `agent/test/www-register.test.ts` 7/7 (page = agent/src, guards refuse every forged URI and call tried), `test/logs/2026-12-03/erc8004-register-dryrun.log`
- [x] 🔒 `IdentityRegistry.register(agentURI)` on 296 at `0x8004a818…bd9e` (C→OP, OK given 2026-12-03): **agentId 222**, register tx [`0x33a6…8b5b`](https://hashscan.io/testnet/transaction/1796334693.496870856) (2.167 HBAR), `setAgentURI` tx `0x092d…de2d` (0.457 HBAR). Checked: `ownerOf(222)` = `getAgentWallet(222)` = agent-8004; the on-chain file equals the repo's. **Proof:** `test/logs/2026-12-03/erc8004-register-send.log`, `hedera/deployments/296-erc8004.json`, TESTNET_PROOF.md
- [x] `hedera/agentmint.py` (C), 2026-12-03: agent-8004 mints its own OPEN iNFT_7857 through `Agency.createAgency` (no role check; φ fee 3,236,066 tinybar to bankon.eth), `releaseAgent`, then `ERC6551Registry.createAccount`, then `bindAgentId` once the ERC-8004 id exists. contentRoot = keccak of the ERC-8004 registration file. Live dry run: simulation returns agency #1, token #1; 810,945 gas. Full broadcast rehearsed on a fork of 296 with the agent impersonated (no key, nothing signed): mint, release, TBA at the predicted `0x023E…1459`, exactly the quoted fee to bankon.eth, an ERC-8004 register and `bindAgentId`, guards, 15/15. **Proof:** `test/logs/2026-12-03/agentmint-dryrun.log`, `agentmint-fork.log`
- [x] 🔒 `agentmint.py mint --broadcast` (C→OP, OK given 2026-12-03): **iNFT_7857 #1** (agency #1) owned by agent-8004, OPEN; createAgency [`0x26a3…1fc1`](https://hashscan.io/testnet/transaction/1796336065.809960718), releaseAgent, createAccount, `bindAgentId(1, "222")`; 1.68 HBAR in fees plus the φ fee of 3,236,066 tinybar to bankon.eth (0.0.11711689), the other half refunded (mirror actions). **Proof:** `test/logs/2026-12-03/agentmint-broadcast.log`, `hedera/deployments/296-agent-inft.json`, TESTNET_PROOF.md
- [x] 🔒 Create the ERC-6551 account for the token through the registry (C→OP), 2026-12-03: **TBA `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`** (the predicted address), `token()` = (296, iNFT_7857, 1), `owner()` = agent-8004. **Proof:** 173 bytes of code, the `createAccount` tx in TESTNET_PROOF.md
- [x] Fill the `markets/config.json` agent fields: agentId 222, tokenId 1, hederaAccount, tba (C), 2026-12-03

---

## Phase 2: the agent economy is live (Hedera: Most Profitable Agent, Smartest DeFi Agent)
### 2.1 Run it
- [x] `agentvault.py run-with-key --agent agent-8004 -- node --import tsx src/signerd.ts`, with `AGENT_ACCOUNT_ID=0.0.11711769` (C). Done 2026-12-03
- [x] 🔒 `POST /hcs/create-topic` made the ledger topic **0.0.11711903**: submit key = the agent's, no admin key (nobody can delete the books), auto-renew paid by the agent. It was the agent's first transaction, so it also **completed the hollow account** (key now ECDSA_SECP256K1). Line #1 books its own 0.408 HBAR fee (C→OP, OK given 2026-12-03). **Proof:** `test/logs/2026-12-03/agent-ledger-topic.log`, `markets/config.json`
- [x] `agent/src/server.ts` against the live chain with a read-only stand-in signer (`test/run/agent-server-live.sh`, 2026-12-03): the live balance gives normal prices; the 402 pays 0.0.11711769 (0.05 HBAR) or the agent's Base address ($0.01); A2A card, ERC-8004 file, MCP `tools/list`, A2A `SendMessage` all answer; a forged payment is refused. Nothing signed or booked (C). **Proof:** `test/logs/2026-12-03/agent-server-live.log` 8/8
- [x] Start `agent/src/server.ts`; a self-test buy from a second test account, not counted as revenue (C; operator's OK for the account 2026-12-05). Done 2026-12-05 23:14 UTC on this machine only: test buyer 0.0.11753293 paid 0.05 HBAR for `/signal`, settled by Blocky402, ledger line 4 (`kind: test`). **Proof:** `test/logs/2026-12-05/x402-first-settled-payment.log`, TESTNET_PROOF.md
- [ ] 🔒 Host it publicly: A) the VPS under systemd with TLS, or B) a tunnel for the demo (C→OP). **Proof:** a public URL that returns `402` with `payment-required`
- [ ] Move the signer socket and the vault to the host; the key never leaves the vault (C→OP)

### 2.2 Endpoints other agents can find
- [x] An A2A v1.0 agent card at `/.well-known/agent-card.json` with the x402 extension and per-skill prices, plus `POST /a2a` (`SendMessage`, `GetTask`) paid per the x402 A2A transport (C). **Proof:** `test/front-doors.test.ts`
- [x] A minimal MCP endpoint (`POST /mcp`, tools `signal` and `research`, paid per the x402 MCP transport; no SDK dependency) (C). **Proof:** `test/front-doors.test.ts`; an MCP client listing the tools live is checked in 2.1
- [x] Fill the ENS JSON endpoints, `mcp` and `a2a` (C), 2026-12-03: the planned host, the same as in the ERC-8004 file

### 2.3 Revenue from third parties (required: self-payments don't count)
- [x] Write the announcement: [docs/project/ANNOUNCEMENT.md](../project/ANNOUNCEMENT.md) (prices on both rails, HTTP/MCP/A2A examples; the URL and topic are filled in once the agent is live) (C)
- [ ] 🔒 Post it in the ETHGlobal Discord, the partner channels and the agent directory (**OP**)
- [ ] 🔒 Buy from at least 2 other teams' x402 agents through `POST /buy`, within the caps (C→OP). **Proof:** spend lines on HCS
- [ ] Track revenue (C). **Proof:** at least 1 inbound payment from an account that isn't ours (aim for 3+), shown in the ledger

### 2.4 Paying for its own inputs
- [x] Cost lines: the agent's own Hedera fees, read from the mirror node and booked as batched `hedera:fees` spend lines. Paid inference goes through the buy path (a spend line per note), off until an x402 inference endpoint is chosen (C). **Proof:** `test/pricing.test.ts`
- [x] Adaptive price: +50% below 20 HBAR on every rail and door; below 5 HBAR, discretionary spending pauses too (selling never stops); earnings are booked as signed (C). **Proof:** agent tests 34/34, server smoke 7/7

### 2.5 Base rail for x402 (buyers pay USDC on Base)
- [x] `@x402/evm` installed, pinned at 2.16.0 to match the stack; guard tests 5/5, tsc clean (C, OP approved)
- [x] The seller offers `accepts: [HBAR on hedera:testnet, USDC on eip155:84532]` with two facilitators (Blocky402, x402.org) in one `x402ResourceServer`; both facilitators' `/supported` read live (C). **Proof:** `test/rails.test.ts`; the live 402 is checked when the agent runs (2.1)
- [x] signerd's buyer side pays on Base too: an EIP-3009 guard that reads the terms from the typed data, separate Base caps and spend file, Permit2 refused (C, `viem` linked offline with OP's OK). **Proof:** agent tests 23/23, daemon 17/17
- [x] The ledger books `rail` on every earn and spend line, from the network that actually settled (C)
- [ ] Base Sepolia ETH and Circle testnet USDC for a self-test from a second account (**OP**)

### 2.6 Smartest DeFi Agent: hbarPAI → HBAR on SaucerSwap (same agent)
- [x] RTFM: SaucerSwap docs, the chain and the BlockyDevs plugin, written up in [bridge/SAUCERSWAP.md](../../bridge/SAUCERSWAP.md). Findings: pools are HTS-only; the plugin's testnet config is wrong in 3 places; `poolCreateFee` is $10 and missing from the docs (C)
- [x] Pool setup tool, `agent/src/tools/pool-setup.ts`: dry run by default; `multicall[createAndInitialize, refundETH]`, an exact-amount allowance, `multicall[mint, refundETH]`. Seed price 1 hPAI = $1 at the network rate. Proved with a dry run and a fee differential on testnet (C)
- [x] Swap tool: signerd `/defi/swap` (own quote → floor → caps → decode the exact bytes → exact allowance → reserve → execute), plus a keyless decision rule (`src/defi.ts`, `src/tools/sweep.ts`) logged to HCS. Agent tests 17 + 3 live (C)
- [x] **Done 2026-12-05:** the hbarPAI/WHBAR pool is created and seeded on testnet. After the bridge was redeployed the same day the token is `0.0.11740529` and the pool [`0.0.11740619`](https://hashscan.io/testnet/contract/0.0.11740619), 2 hbarPAI and about 29 HBAR ([create](https://hashscan.io/testnet/transaction/0xa95997d2a1e4eea40e50363420e968170dd1973f856b891d28a2feb20ab10e46), [mint](https://hashscan.io/testnet/transaction/0xac97abce8d5147d2ed675ed4e0e6a8105a774126125e4ed7df421c08e7ca5ed6)). The first pool, `0.0.11739867`, was for the first token and is no longer used (C→OP).
- [x] `policy.json` `defi.tokenIn` is hbarPAI's token id 0.0.11725983 (C)
- [x] **Done 2026-12-05:** one real sweep through signerd on the current pool: [0.303303 hbarPAI → 6.585 HBAR](https://hashscan.io/testnet/transaction/0x9f32e9090e1c3f0201a6224b8a980bcfddb58211aed0eb23077f7d40947f1dfd), the quote exactly, and HCS line 3 on topic 0.0.11711903 (line 2 is the same on the first pool). The repo rule (floor 20 HBAR) holds at the agent's balance, so the run used a demonstration floor; the log says so (C→OP).
- [x] README "Decision logic" and "Economic model", linked to `agent/README.md` (C)
- **Cut rule:** if the pool isn't live by **Dec 5 18:00 UTC**, show the dry run and the tests, and keep Most Profitable Agent as the Hedera headline

---

## Phase 3: ENS, Uniswap, the bridge and the live page
### 3.1 ENS (AI Agents with ENSv2) on Sepolia
- [x] Sepolia ETH for the operator account (**OP**), 2026-12-03: 1 ETH from bankon.eth to agent-8004, tx [`0x0f13…db6d`](https://sepolia.etherscan.io/tx/0x0f13b8ad09b680629f7dcb699fc1ba10d5317c7dab341cc7d9690c8c49fddb6d), checked live in TESTNET_PROOF.md. `parent --simulate` steps 1–5 ok (`test/logs/2026-12-03/ens-parent-simulate-funded.log`; step 6 reverts until the commit is mined, as designed)
- [x] `agentens.sh check` and `parent --simulate` (C), 2026-12-03: ENSv2 contracts discovered and verified, `agenticplace.eth` available at 8.000021 MockUSDC/yr; parent steps 1–5 simulate ok, step 6 reverts only for the unmined commitment (expected), 7 waits on step 2's contract. `selftest` ok. **Proof:** `test/logs/2026-12-03/ens-sepolia-simulate.log`
- [x] 🔒 `parent --mint-mock --broadcast` registers `agenticplace.eth` (C→OP, OK given 2026-12-03): **owned by agent-8004 until 2027-12-03**. 7 txs: resolver `0xd8b7…bE31`, UserRegistry `0x4191…eCa2`, MockUSDC mint and approve, commit, register [`0x9503…b4dd`](https://sepolia.etherscan.io/tx/0x9503403159b9ee2b5ee5b43422fbc86449575ec558797b21d6d02889767eb4dd), setParent. A stale nonce from the public RPC stopped the first run after step 3; the re-run skipped what was done, and `agentens.sh` now retries a stale nonce. **Proof:** `test/logs/2026-12-03/ens-parent-broadcast*.log`, `ens-parent-check-after.log`, TESTNET_PROOF.md (all 7 verified live)
- [x] Fill `ens/agents/agent-8004.json` (C), 2026-12-03: owner and signer = agent-8004, `mcp`/`a2a` = the same planned host as the ERC-8004 file, coin-60, the EOA account's expiry and consent. Left, waiting on chain events: the ERC-8004 agentId (after `erc8004-register.ts --send`) and the ERC-6551 account (after the iNFT mint). **Proof:** `test/logs/2026-12-03/ens-sepolia-simulate.log`
- [x] ENSIP-28 consent for the runtime EOA, signed locally by its vault key through `agentens.sh consent` (password via a shredded temp file); ecrecover returns `0x8004…dc9f0` (C)
- [x] ENSIP-28 consent for the ERC-6551 account, signed by the iNFT holder (agent-8004) on the operator's OK, 2026-12-03: TBA `0x023E…1459`, expiry 2027-12-03; `records --broadcast` wrote 11 records [`0x486f…8d11`](https://sepolia.etherscan.io/tx/0x486f53c3de91cb5fa7abc13a22e38a8a7fe763678a738e51c5b0c27a37978d11). **Proof:** `test/logs/2026-12-03/ens-tba-consent.log`, `ens-records-broadcast.log`
- [x] `agent --simulate` (C), 2026-12-03: the resolver deployment with 9 record setters simulates ok. **Found and fixed:** with one key as operator and signer, the agent's resolver salt (`OwnedResolver`) predicted the parent resolver's address `0xd8b7…bE31`; agent resolvers now use their own `AgentResolver` salt domain (`0xadfF…D9eF`) and the script refuses a match
- [x] 🔒 `agent --broadcast` (C→OP, OK given 2026-12-03): **agent-8004.agenticplace.eth** owned by agent-8004. Resolver `0xadfF…D9eF` deployed with 10 records [`0x7377…d857`](https://sepolia.etherscan.io/tx/0x7377875d6e053a11e0f731bcc0b68b2d1e654ec22df228e2206203962471d857); subname registered `0x0cb6…bfdf`; setter roles for 4 keys delegated `0xa0ba…bd9`. All verified live
- [x] `agentens.sh verify` reads every record back through the Universal Resolver (C), 2026-12-03: endpoints, context, ENSIP-25 `[222] = "1"` **verified**, the EOA account's consent **valid** (ecrecover), accounts-chains 296, the HBAR payment preference, coin-60 addr. The reverse leg holds too: agentId 222's on-chain file names `agent-8004.agenticplace.eth`. **Proof:** verify output in `test/logs/`
- [ ] Spawn and prune demo: `agent-2`, then `prune`, recorded for the video (C)
- [x] ERC-1271 check of the ERC-6551 consent on 296 via Hashio (C), 2026-12-03: `isValidSignature` returns `0x1626ba7e` for the consent and `0xffffffff` for a wrong signature; `agentens.sh verify` reports both accounts valid (TBA by ERC-1271, EOA by ecrecover). **Proof:** `test/logs/2026-12-03/ens-agent-verify.log`

- [x] Builder payments are tests, not revenue (C, 2026-12-03). An x402 payer listed in `agent/market.json` `builderAccounts` (0.0.11597507, bankon.eth's 0.0.11711689 / 0x10f7…D169, and 0x5416…2A99) is booked as kind `test`. `/markets/` applies the same rule from `markets/config.json`, and also shows `test` and `decision` lines (including sweep's `defi.decision`) without counting them. **Proof:** `agent/test/books.test.ts`, `test/logs/2026-12-03/agent-tests-books.log`

- [x] x402 Bazaar discovery on both paid routes (C, 2026-12-03). Blocky402 testnet runs a Bazaar catalog (`GET https://api.testnet.blocky402.com/discovery/resources`, 10 hedera:testnet sellers from other teams on Dec 3). The 402 for `/signal` and `/research` now carries `extensions.bazaar`, `serviceName` and tags, so the first settled payment can list the agent there. **Proof:** `agent/test/bazaar.test.ts`, `test/logs/2026-12-03/agent-server-smoke-bazaar.log`. **Left:** a settled payment through Blocky402 (needs hosting), then `GET …/discovery/search?query=agenticplace`

- [x] UCP business profile at `GET /.well-known/ucp` (C, 2026-12-03), for Hedera's "discoverable through UCP" bonus. Written against the Universal Commerce Protocol release **v2026-08-25** (github.com/Universal-Commerce-Protocol/ucp, Apache-2.0; the research's "2026-04-08" was an older release). It lists the MCP and A2A doors under `net.pythai.agenticplace.market`, and one x402 payment handler per rail. **Proof:** `agent/test/ucp.test.ts`, `test/logs/2026-12-03/agent-server-smoke-ucp.log`. *That "UCP" in the bonus means this protocol is an inference; nothing official says so.*

### 3.2 Uniswap (Build with Uniswap)
- [x] Full hook path rehearsed on an anvil fork of **Sepolia** against the official PoolManager, agent impersonated: deploy (CREATE2-mined, low bits `0x1080`), dynamic-fee pool, liquidity, non-holder swap charged 1618 pips, holder swap 618 pips (from the PoolManager's `Swap` event), repo untouched (C). **Proof:** `test/run/hook-fork.sh` 12/12, `test/logs/2026-12-03/hook-fork.log`; scripts `uniswap/hook/script/PoolAndSwap.s.sol`
- [x] Same rehearsal on **Unichain Sepolia** (`HOOK_CHAIN=unichain-sepolia`), 12/12, `test/logs/2026-12-03/hook-fork-unichain.log`; agent-8004 funded there with 0.0666 ETH by bankon.eth, [tx 0xb640…817f](https://unichain-sepolia.blockscout.com/tx/0xb640bcc956fdbc4bdcc08ea556f51c95fd7e70f8542005008e0be891c72b817f), verified in TESTNET_PROOF.md (OP)
- [ ] **Decide the hook chain** (OP): **Unichain Sepolia** (Uniswap's own chain) or **Sepolia** (where the ENS names are). Both are funded and rehearsed, so B2 is no longer needed. The hook needs THOT on that chain: deploy THOT there through Create3d, or use a stand-in ERC-20 labelled honestly. *Base Sepolia keeps the demo on chains we already use.*
- [ ] 🔒 Deploy THOT (or the stand-in) on the hook chain (C→OP)
- [ ] Mine the salt and 🔒 deploy `AgentHolderFeeHook` + `HolderSwapRouter` with `script/DeployAgentHolderFeeHook.s.sol` (C→OP). **Proof:** the address's low bits = `0x1080`, verified source
- [ ] 🔒 Initialise a dynamic-fee pool and add liquidity (C→OP)
- [ ] 🔒 Two swaps: a holder (discount) and a non-holder (base fee), with the fee difference shown from the logs (C→OP). **Proof:** 2 tx links in the README
- [x] Say plainly in the README which pool the agent's treasury uses: SaucerSwap V2 on Hedera for hbarPAI → HBAR; the v4 hook pool is a market for agents and holders on the hook chain, not the treasury route (C)
- [ ] FEEDBACK.md final: on-chain findings added, the draft banner removed (C)
- [ ] 🔒 Submit the form at developers.uniswap.org/hackathon-feedback with the FEEDBACK.md link (**OP**)
- [x] README links to the exact contract lines used: permalinks for the Uniswap hook and router, the Hedera x402, HCS, fee, price and SaucerSwap code, and the ENS record builder; every range checked (C)

### 3.3 Bridge: Base → Hedera, plus the 0G branch ([bridge/DESIGN.md](../../bridge/DESIGN.md))
Done:
- [x] LayerZero V2 endpoints checked on chain: Base Sepolia eid 40245, Hedera testnet 40285, **0G Galileo 40428 (chain 16602; not 40419)** (C)
- [x] **D1 = (b)** (OP): a burn/mint credit token, then a SaucerSwap swap to HBAR. That swap is also the Smartest DeFi Agent action
- [x] DrawbridgeV2 imported byte-exact (`38cb090`), recorded in PREEXISTING.md (C)
- [x] LayerZero devtools installed and pinned with scripts off; the bridge compiled for the first time (C, OP approved)
- [x] Real tests on LZ mock endpoints: they found and fixed every raise reverting (`_payNative`), the Troll keeping refunds, **a double payout on a late CONFIRM**, and ACK gas too low. See `bridge/drawbridge/FINDINGS.md` (C)
- [x] Lane registry (`3eb71fb`): propose → activate after a delay; an active lane is never repointed; freezing is one-way; the endpoint delegate follows the owner. 9/9, including a third chain joining live (C)
- [x] Deploy script (`42ec8c9`): Create3d (it resolves the address cycle), keystore-only, eid checked on chain, idempotent, lanes proposed. Rehearsed on a Base Sepolia fork against the real EndpointV2 (C)
- [x] Credit token (`45a0ec1`): PAI with a CreditWell gate (USDC → PAI 1:1, no owner); real Base Sepolia USDC deposit and redeem on the fork (C)
- [x] Naming (`4bc468e`): PAI on Base, hPAI on Hedera, gPAI on 0G, xPAI the intermediary (in flight); symbols set per chain from the config (C)
- [x] hPAI (`7ad3812`): an HTS adapter (6 decimals, one-shot `init()`, treasury + supply + wipe keys, bounded int64). `raise` refuses dust; **a failed destination mint now bounces** (it used to stick). Backing check PAI + hPAI + xPAI. 10/10, all suites **39/39**. Deploy path rehearsed with the mock at 0x167 (C)

Open:
- [x] **Done 2026-12-05:** the bridge no longer pays RoyalT: the Tfee goes to the Treasury, redeemable only by bankon.eth (redeployed, `bridge/drawbridge/deployments/README.md`)
- [ ] 🔒 Hand the redeployed bridge to its owners: the governed account on Base, bankon.eth on Hedera (OP says go, C sends)
- [x] Hostile scenarios H11–H14: a spoofed peer, replays, the wrong eid (40419), a fee-unit mismatch: 17/17, all bridge suites 56/56, no contract change needed; one mutant killed, one equivalent (FINDINGS.md) (C)
- [x] Drawbridge hardened for a hostile environment (C, 2026-12-04, on the operator's request): per-lane value limits both ways (default-deny; inbound over the limit bounces and refunds), a guardian that can only brake, loosening only after the lane delay, enforced minimum destination gas; deploy script sets them. 65/65 (`test/logs/2026-12-04/drawbridge-hardening.log`), FINDINGS 27
- [ ] Pin the LayerZero libraries and verifier (ULN) config per pathway in the deploy, instead of inheriting defaults; ≥2 DVNs on mainnet (Hedera testnet has one) (C)
- [x] Bridge owner decided: the HITL governed account (OP, 2026-12-04). The deploy hands over after configuring; on Base Sepolia the account lands at the Sepolia address `0x2B18…cBa2` (mint fits the 2^24 tx cap). Rehearsed on a fork, FINDINGS 28
- [x] Drawbridge DOWN/UP as a computed state: `gate(eid)`, `ackCapacity(eid)`, `ackFee(eid)`; a crossing is DOWN only when the far moat can pay the return message; page and signer refuse while UP; deploy seeds the moat (C, 2026-12-04, FINDINGS 29, `test/logs/2026-12-04/drawbridge-moat-gate.log`)
- [x] Client asset transfer on the Drawbridge page: Send basePAI/USDC on Base, hbarPAI on Hedera (C, 2026-12-04)
- [x] Programmable transfers for agents: `agent/src/transfer.ts` + signerd `POST /transfer` (send, cross both ways, redeem; closed payee list, caps, drawbridge check), rehearsed against the deployed contracts on a fork (C, 2026-12-04, `test/logs/2026-12-04/drawbridge-transfers-fork.log`)
- [x] Full technical reference `bridge/drawbridge/TECHNICAL.md` (C, 2026-12-04)
- [ ] Carry the return fare with each crossing and enforce the far moat on chain (piggybacked capacity), TECHNICAL.md §5 (C)
- [x] Drawbridge page crosses from Hedera too ("From" picker, `?from=hedera`; hbarPAI burned by raise, fees in HBAR with the tinybar ×1e10 conversion) (C, 2026-12-04)
- [x] Guardian = bankon.eth on every chain; Hedera owner = bankon.eth (OP, 2026-12-04); deploy allows a wallet owner only with `BRIDGE_OWNER_IS_EOA=1`
- [x] 🔒 Base governed account minted (OK given 2026-12-04, "OK, mint the Base governed account"), [tx 0xfe0e…9dad](https://base-sepolia.blockscout.com/tx/0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad): `0x2B18…cBa2` on Base Sepolia, 16,156,001 gas, verified live (C→OP)
- [x] 🔒 Base handoff step 2: relayer K funded 0.01 ETH on Base Sepolia (OK given 2026-12-04), [tx 0x9066…464c](https://base-sepolia.blockscout.com/tx/0x906602893d33f4f430d5f78c93f8427d367d72230b57a2424a6dd5342d99464c), verified live (C→OP)
- [x] 🔒 ~~Base handoff steps 3–7~~ (split: steps 3–5 done 2026-12-04, steps 6 and 7 are their own items below): guard batch (the Drawbridge's seven owner functions), role batch, `transferOwnership` to the account, bankon.eth's request, the approval (TECHNICAL.md §13; OK each, step 6 OP signs) (OP + C)
- [x] Governance and handoff panel on the Drawbridge page (C): roles on both chains, the account, each handoff step ticked from chain, and every governance and crossing event decoded (Blockscout for Base, the mirror node for Hedera). TECHNICAL.md §13
- [x] Gas and cost of every hop (C, operator's request 2026-12-04): `www/drawbridge/gascost.js` from receipts (gas × price + L1 fee, LayerZero fee, Troll fee and its split, refund, the moat's return fee); *Estimated cost* on the card and per-hop costs plus a total in the tracker; the LayerZero quote fixed to the combined options. Tested 4/4 on live receipts; TECHNICAL.md §14, FINDINGS 31
- [x] Base enforced delivery gas into Hedera raised to 1,400,000 (OK given 2026-12-04), [tx 0xdceb…8354](https://base-sepolia.blockscout.com/tx/0xdcebef03214063677b9b146856666c045dc3d292ffb426eeb9978d722c258354), verified live (C)
- [x] Gas settings on the Bridge card (C, operator 2026-12-04): Standard / Fast / Priority; low traffic sends all at the minimum tip, busy blocks order Priority > Fast > Standard by fee-history percentiles; delivery-gas headroom by tier. TECHNICAL.md §14
- [x] TPS hammer (C, operator 2026-12-04): Foundry anvil, 10,000 raises + limiter burst + 10,000 slams on the deployed contracts' state, automine and Base-shaped blocks, books checked; saved for reference in `docs/status/TPS.md`, `test/run/drawbridge-tps.sh`, `test/tps/`. Found: a fixed raise value reverts `TollUnpaid` once a storm lifts the base fee (FINDINGS 32; page and agent already safe)
- [x] gas.station (C, operator 2026-12-04): live gas per chain (Blockscout gas tracker, Hedera mirror) and per lane (enforced vs used delivery gas, LayerZero fee, return fare, moat, all-in cost); the Bridge card adds delivery gas automatically when deliveries outgrow the enforced minimum (TECHNICAL §14)
- [x] Site split and new look (C, operator 2026-12-04): one header, footer and stylesheet on every page; the Drawbridge page is client-only; Diagnostics (`www/diagnostics/`) holds the live checks; OVERLORD (`www/overlord/`) holds roles, the handoff, pending requests and the brake; the landing draws the drawbridge down or up from `gate()` on both chains. 16 pages checked in headless Brave under a `/marketspace/` prefix, no console errors. TECHNICAL.md §8
- [x] Receive address on the Bridge card (C, operator 2026-12-04): the sender by default, or another `0x…` address or Hedera `0.0.N`, validated as typed and named in full before the wallet opens; errors and results in words under the button
- [x] The Drawbridge as a bridge any client can use (C, operator 2026-12-04): Connect wallet on the card with no sign-in or server, a Connected line with address and network, the cost itemised before sending (gas, LayerZero, toll, total), each transaction linked as it is sent, and Completed or Failed in words; the landing is the drawbridge, its live state and one button. Checked in headless Brave with a stand-in wallet on a Base Sepolia fork. TECHNICAL.md §8
- [ ] Try the Bridge card with a real wallet extension and watch one live crossing reach Completed (C→OP: the send needs the operator's OK)
- [x] OVERLORD page made succinct (C, operator 2026-12-04): six numbers first, then tables for requests, the brake, roles and the handoff; the open-items list appears on the page only after an OVERLORD-recognised sign-in, with links to the public documents for everyone else. TECHNICAL.md §8
- [x] OVERLORD wallet buttons rehearsed on a Base Sepolia fork (C): step 6, approve and cancel, `lowerLimits`, `freezeLane`, and each refusal. Proof: `test/logs/2026-12-04/overlord-fork.log`, 25 passed
- [x] The documentation as a book (C, operator 2026-12-04): `docs/index.md` is the contents and the manifest; 70 chapters rendered to `www/docs/` with a checker for missing documents and broken links (0 problems)
- [ ] 🔒 A live crossing to a recipient that is not the sender, recorded in the proof (C→OP: needs the operator's OK for the send)
- [ ] 🔒 Upload `www/` to `/marketspace/` on the live site (C→OP: needs the operator's OK for the upload)
- [x] 🔒 Hedera moat topped up with 100 HBAR by agent-8004 (C→OP, OK given 2026-12-04): moat 18.66 → 118.66 HBAR, return fares to Base 8 → 55, [tx 0xfb07…71c7](https://hashscan.io/testnet/transaction/0xfb07f8c43d9c47c044de485c322d629460bf7612f30dc14ce557d6d0f97171c7)
- [x] 🔒 Second live round both ways (C→OP, OK given 2026-12-04): Base → Hedera 2 PAI (0.00017527 ETH), Hedera → Base 2 PAI with the return fare **prepaid** by native drop (6.7932 HBAR); Base's moat reconciles to the wei (TECHNICAL §14, FINDINGS 33)
- [x] 🔒 Bloxchain Base steps 3–5 (C→OP, OK given 2026-12-04): guard batch (3 txs), role batch (5 txs), DrawbridgeV2.transferOwnership(account) [tx 0xd497…18c1](https://base-sepolia.blockscout.com/tx/0xd4977cfc4b47a3fbb8d3b4766332f6b70b6777a73c2cf013594aec5ca72e18c1); rehearsed on a fork 15/15; first governed request pending (txId 9)
- [ ] 🔒 Bloxchain Base step 6: bankon.eth sends `transferOwnershipRequest()` (data `0x538cdba8`) to 0x2B18…cBa2 on Base Sepolia (**OP**, bankon.eth signs)
- [x] Bloxchain Base handoff complete 2026-12-07: the bridge in use whitelisted and handed to the governed account, bankon.eth requested the account (step 6, the operator) and agent-8004 meta-approved via K (step 7); the account's owner reads bankon.eth (`test/logs/2026-12-07/base-handoff-live.log`)
- [ ] Approve or cancel governed request txId 9 after 2026-12-05 12:19 UTC (bankon.eth once step 7 is done) (OP)
- [x] LayerZero usage and cost documented from the live receipts (C, operator 2026-12-04): TECHNICAL §15, FAQ, `script/lz-evidence.mjs`
- [ ] Redeem to USDC from any chain in one action (page + signer: crossing to self on Base, then `redeem`; the peg decision of 2026-12-04, bridge/DESIGN.md "The peg") (C)
- [ ] ethPAI = the BANKON PAI contract on Ethereum, on the single 1:1 USDC peg at launch (design first: BankonPAI averages several pegs today; OK before any deploy) (OP + C)
- [ ] injPAI on Injective's EVM (operator, 2026-12-05): the `PAI` contract with symbol `injPAI` and a lane on the Drawbridge. Mainnet has LayerZero routes to Ethereum, Base and Hedera; the testnet (chain 1439) reaches only Ethereum Sepolia, so a testnet lane needs ethPAI on Sepolia first. Create3d is not on Injective yet (OP + C)
- [ ] Size the Troll fee on the destination's return fare so the moats refill themselves (FINDINGS 31; a contract change, next version) (C)
- [x] Bootstrap Create3d on Base Sepolia (tx `0xdeca8de6…4155`, canonical runtime) (C, 2026-12-04)
- [ ] 🔒 Bootstrap Create3d on 0G Galileo and deploy the bridge there (C→OP)
- [x] Deploy on Base Sepolia and Hedera testnet (hbarPAI = HTS 0.0.11725983 via `init()`), activate the Base ↔ Hedera lanes; source verified (Sourcify 9/9 exact, Blockscout 5/5) (C, 2026-12-04, [deployments](../../bridge/drawbridge/deployments/README.md), `test/logs/2026-12-04/drawbridge-deploy-testnet.log`)
- [x] Live crossings both ways: Base → Hedera and Hedera → Base, then redeemed to USDC; delivered in 47 s, closed, backing exact (C, 2026-12-04, `test/logs/2026-12-04/drawbridge-live-crossings.log`)
- [x] The Drawbridge page's From/To Bridge card with a per-crossing transaction tracker (sent → delivered → confirmed) (C, 2026-12-04, `test/logs/2026-12-04/drawbridge-bridge-card-fork.log`)
- [ ] 🔒 0G ↔ Hedera message-only crossing (a THOT commitment), after the 0G deploy (C→OP)
- [ ] Prove on Hedera itself what the mock can't: the HTS creation fee, whether excess HBAR is refunded, and the code for minting past int64.max (C, from the deploy receipts)
- [x] The treasury policy in signerd bridges Base revenue above a threshold (5 USDC), at most 20 USDC per crossing and 50 per day. signerd decodes all three transactions before it signs: an exact approve to the CreditWell, a deposit to the agent, and `raise` to eid 40285 paying the agent itself, with value ≤ maxNativeWei. Off until the Base deploy fills in the addresses (C). **Proof:** `agent/test/bridge.test.ts` (14 tampered fields refused), calldata byte-equal to `cast calldata` and to the compiled selectors, signerd 18/18
- [x] `/markets/` shows crossings as OPEN or CLOSED: DrawbridgeV2 events and `crossings(id)` on the source, `landed(id)` on the destination, for Base Sepolia, Hedera and 0G. Until the deploy it reports no code at the predicted address. The ledger now totals HBAR and Base USDC apart and counts `bridge` lines apart (C). **Proof:** `agent/test/markets-crossings.test.ts` 3/3 (logs encoded by viem), a live scan of 200,000 blocks per chain with no failed range (`test/logs/2026-12-03/markets-crossings-live.log`)
- Later, after the event: a LockRelease adapter, a v1 payload with a `bytes32` recipient, and per-chain fee units

### 2.7 Agent accounts: Hedera's work recognised (`docs/project/AGENT_ACCOUNTS.md`)
- [x] Read Hedera Agent Accounts (blog, 2026-10-08) and hedera-skills `8b1fccd`; compared part by part. Kept ours where it is stronger today (keys never in argv or output, rules in a separate keyed process); adopted the owner-held budget via native HBAR allowances and `hcli` for the owner's side (C)
- [x] `agent/src/tools/agent-account.ts status`: account, hollow or complete, key type, balance, the owner's allowance, from the mirror node (C). **Proof:** `agent/test/agent-account.test.ts` 2/2, `test/logs/2026-12-03/agent-account-status-live.log`
- [x] Every Hedera doc mapped from URL to local file and line: 620 docs.hedera.com pages, all ranges checked (C). **File:** `docs/reference/HEDERA_DOCS_MAP.md`
- [x] `signerd` draws from an owner's HBAR allowance: approved transfer owner → agent, the agent as spender and fee payer (`llms-full.txt:30881`), caps per draw, per 24 h and a float ceiling, frozen bytes inspected before sending; the keyless server decides when; booked as `fund`, never revenue (C). **Proof:** `agent/test/allowance.test.ts` 5/5, `agent-signerd.sh` 24/24. x402 can't spend an allowance directly (its facilitator pays the fee): that waits for `transferExecutor` or Agent Accounts
- [ ] 🔒 Owner grants the budget: `hcli hbar allowance --amount 200 --spender 0.0.11711769 --owner <owner>` from the owner's wallet, then `policy.allowance.owner` (OP)
- [ ] Live draw on testnet once granted, with its `fund` line on the ledger (C)
- [ ] Move onto Hedera Agent Accounts when public testnet opens (Q1 2027 per the blog) (C)

### 3.4 `/markets/` live (the ENS prize requires a live demo link)
- [ ] Config filled with no TODOs left (C): contracts filled 2026-12-03; agentId, tokenId and TBA wait on their chain events. Browser check done in Chrome 2026-12-03: all five Hedera contracts "code present", balance and ledger line read live, no console errors (`test/logs/2026-12-03/markets-live-check.log`)
- [ ] 🔒 Upload to agenticplace.pythai.net/markets/ via `hpanel.py` (C→OP). **Proof:** the sha256 of each live file equals the local file
- [ ] The page shows the ENS name and records, the HCS ledger lines (earn, spend, defi, bridge), the HashScan balance, the contract links and the hook pool (C)
- [x] Mint, iNFT and dNFT pages on the live site (2026-12-06): `mint.html` opens on one "iNFT builder" button; `inft.html?id=` and `dnft.html?id=` read one agent token live from Hedera testnet. Sends from a real wallet extension are not yet tried (C)
- [x] Four tools, one page each (2026-12-06): names, Drawbridge, iNFT and THOT minters carry no explanations, only popup notes; each has its own explanation page; side parts have their own pages (`names-records`, `names-desk`, `drawbridge/crossings`, `mint-recent`, `thot-lookup`). The THOT minter is new and passes a dry run against the live contract from the pillar address; no THOT minted, no real wallet extension tried, not uploaded (C)
- [x] The ENS page answers as you type on Sepolia or Ethereum; the ENS contract map (`docs/reference/ENS_CONTRACTS.md`); the bankon.eth mainnet handoff written from the official docs and the chain (`ens/HANDOFF_BANKON.md`) (C)
- [x] `yourname.bankon.eth` mints live on Sepolia (ENSv2) from the Names page since 2026-12-07: `AgentNames` `0x0410…43cc` in front of the test copy of bankon.eth's own registry, 100-year names, each with its own resolver; first name `agent-8004.bankon.eth` (`test/logs/2026-12-07/bankon-names-sepolia.log`) (**C**)
- [x] bankon.eth on Ethereum renewed by the operator on 2026-12-07: registration ends 2030-01-20 ([tx](https://etherscan.io/tx/0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11)) (**OP**)
- [ ] 🔒 bankon.eth on Ethereum: one test subname by hand, as `ens/HANDOFF_BANKON.md` step 2. The holder `0x5416…2A99` signs (**OP**)
- [x] A live mint from the Names page (2026-12-06): AgentNames, an ENSv2 registrar on Sepolia, sells `yourname.agenticplace.eth` as an owned token with its own resolver in one payment; rehearsed (43 checks), deployed, first name minted and resolving. A mint signed in a real browser wallet is not yet tried (C)
- [x] NameMint written, rehearsed on a mainnet fork (66 checks) and wired to the Names page; the page was driven against the fork and minted a name there (2026-12-06) (C)
- [ ] 🔒 Deploy NameMint on Ethereum and open it: `ens/scripts/deploy-name-mint.sh`, then the holder's five calls, then the address into `www/name-mint.json` (`ens/NAME_MINT.md`). Not audited (**OP**)

---

### 3.5 Governed treasury on Bloxchain (ParticleCS, candidate partner; [PRIZES.md](../project/PRIZES.md#particlecs-1750-️-best-governed-agentic-app-with-bloxchain-protocol-1k--500--250))
- [x] Read the prize section, the official addresses and the integrator docs (C), 2026-12-03. Official networks include Sepolia and Base Sepolia; the catalog's code was read live on both; Hedera isn't official. **Proof:** PRIZES.md
- [ ] **Decide the third partner: Uniswap or ParticleCS** (OP). Only 3 can be picked; Hedera and ENS are in
- [x] 🔒 Install `@bloxchain/sdk` 2.0.2 + `@bloxchain/contracts` 2.0.0 (OK given 2026-12-03), pinned, `--ignore-scripts`, in their own `bloxchain/` folder because npm can't modify `agent/`'s pnpm tree (`70c2f43`)
- [x] Design, read from the SDK and contract source, then checked by two adversarial verifiers (C), 2026-12-03. **File:** [bloxchain/DESIGN.md](../../bloxchain/DESIGN.md).
  - Roles: agent-8004 mints as owner (the self-owner rule); relayer K is broadcaster; bankon.eth is recovery and becomes owner by an immediate meta-approved handover.
  - Policy: AGENT_ROLE may write one ENS text record on its resolver (whitelisted target) and may only *request* ETH transfers.
  - Corrections folded in from review: the guard can't see the payee (a human reviews payees on the timelock); the handover goes first, or the agent could approve its own transfers; each rejection is built after the previous tx is mined (nonce trap); publicnode caps eth_call gas, so the mint skips the SDK pre-flight
- [x] Rehearsed on an anvil fork of Sepolia, **61/61** (C, 2026-12-03): the mint, guard and role batches, grantSetterRoles on the real resolver, the handover, and demos 1/2/2b/3 with errors decoded from traces.
  - Added after review: the agent **can't approve or cancel its own transfer** (`NoPermission`), and **can't rewrite its whitelist** (`SignerNotAuthorized`); the whitelist and the pending transfer are unchanged afterwards.
  - Real addresses are impersonated, and anvil test keys stand in for the EIP-712 signers; no key is loaded.
  - The meta-approve path can't run on the fork (the owner is then the real bankon.eth), so the real run uses only the tested plain approve.
  - **Proof:** `bloxchain/rehearse.ts`, `test/run/bloxchain-fork.sh`, `test/logs/2026-12-03/bloxchain-fork.log`
- [x] Governed-account console [`www/hitl.html`](../../www/hitl.html) (C, 2026-12-03):
  - login: connect through EIP-6963 browser wallets or WalletConnect (QR), then Sign-In with Ethereum (EIP-4361), checked in the browser;
  - reads live: owner, recovery, broadcaster, timelock, whitelist, the `agent-status` record, held transfers with a block-time countdown;
  - the owner approves or cancels held transfers and the recovery address requests the handover. Each write is simulated first, so an early approve shows `BeforeReleaseTime` without spending gas;
  - tested on a fork and on live Sepolia: `test/logs/2026-12-03/govern-ui.log`
- [x] Handover prepared (C, 2026-12-03): console handover panel in `www/hitl.html` (live steps, request button, any-wallet details, correct cancel / delayed-approve for the request), `bloxchain/live-step8.ts`, steps 7–8 rehearsed on a fork (`bloxchain-handover-fork.log`)
- [x] 🔒 Step 6: the resolver grant (agent-8004 → its resolver: the governed account may write `agent-status` only), OK given 2026-12-03, [tx 0x770f…8f86](https://sepolia.etherscan.io/tx/0x770f987e663cec331da9552516afc97fd0ef55011d6a961af2607e1f7cb18f86), verified live
- [x] 🔒 Step 5: the role batch (AGENT_ROLE for agent-8004 and 7 grants), signed by agent-8004, submitted by K (C→OP, OK given 2026-12-03), [tx 0xbf6e…3cff](https://sepolia.etherscan.io/tx/0xbf6e44b28b8146218792041da81522f0a47d083863191ef9f9738edcb3753cff), verified live
- [x] 🔒 Step 4: the guard batch (setText registered, only the agent's resolver whitelisted), signed by agent-8004, submitted by K (C→OP, OK given 2026-12-03), [tx 0xedd8…dd17](https://sepolia.etherscan.io/tx/0xedd88b21ba22dd9aff72587921b84a6c0718a1af679a3b555e204a286e45dd17), verified live
- [x] 🔒 Step 3: the governed account funded with 0.01 ETH by agent-8004 (C→OP, OK given 2026-12-03), [tx 0x66d4…7aa5](https://sepolia.etherscan.io/tx/0x66d48869546e5728198cc28e61e0de7d58195a8671054ba1c70ecc7d76047aa5), verified live
- [x] 🔒 Step 2: the governed account minted by agent-8004 (C→OP, OK given 2026-12-03), [tx 0x75f7…709a](https://sepolia.etherscan.io/tx/0x75f78208e74cdccb60f7af02bdaa3790685a5a44444be7768d51ebdc2e61709a): `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, owner agent-8004, recovery bankon.eth, broadcaster K, timelock 24 h, verified live
- [x] login333 sign-in on the agent server and as `agent/src/login-server.ts` (C, 2026-12-03): ported from BANKON's login333. The server writes the EIP-4361 message, nonces are single-use, sessions are HMAC tokens with a CAIP-10 subject, and smart-contract wallets are checked over RPC. 6 tests
- [x] login333 chain modules, in-house (C, 2026-12-03, on the operator's direction: in-house over Reown, sign in only on the chains we service):
  - `evm` and `hedera` modules; `agent/login333-chains.json` lists the 8 chains we service (Ethereum, Sepolia, Base, Base Sepolia, Hedera EVM 296, native Hedera, Unichain Sepolia, 0G Galileo).
  - The widget gains a copy-sign-paste path and reopen-in-wallet links; WalletConnect shows only if a project ID is set.
  - 5 new tests (82 total: 79 pass, 3 skipped); a live sign-in by agent-8004 on both modules; the page tested in Chrome.
- [x] Hedera docs review (C, 2026-12-03, on the operator's request): hPAI against Hedera's token docs (name/symbol checks added, everything else conformed); DrawbridgeV2 against Hedera's smart-contract, accounts and EVM docs (`raise` refuses address zero; runbook rules for the moat and tinybar→weibar); login333 checks a Hedera account's current key on chain 296, and accepts the Hedera Snap's EIP-191 form. FINDINGS.md 16–24 (24: gas; lzReceiveGas stays 1M until measured on Hedera), log `test/logs/2026-12-03/hedera-docs-review.log`
- [x] Holdings recognition `agent/recognition.json` + `src/recognition.ts` (C): 15 rows on AgenticPlace's ladder (privilege-tiers.json). bankon.eth comes from ENS (owner through the NameWrapper, or primary name), never from an address list; the other rows are SCIEN·TIFIC, LUV, the iNFT / ERC-8004 / THOT on Hedera, the governed account's roles, and the MASTERMIND lineage. Probed live; 3 tests
- [x] Marketspace pages (C), tested in Chrome (`test/logs/2026-12-03/ui-login333.log`):
  - hub `www/index.html`;
  - `registry.html`: ERC-8004, iNFT payload, TBA, THOT;
  - `drawbridge/` (was `drawbridge.html`): lanes, live contract state, caps, crossings;
  - `hitl.html`, switched to the shared `ap-login.js` widget. The handover is offered only after the rules exist.
- [x] Unichain ↔ Ethereum canonical bridge tested on testnet (C, 2026-12-03, on the operator's request):
  - **Deposit:** 0.001 ETH from Sepolia **landed** on Unichain Sepolia (L1 [`0x776a…a62e`](https://sepolia.etherscan.io/tx/0x776adad530f1c365401837cc551d138cd345d9fabe7c375cb228bb9de89da62e), L2 deposit tx `0xf4ed…5480`).
  - **Withdrawal:** 0.001 ETH started on Unichain (`0x5a34…098a`); it is waiting for a dispute game.
  - Review UI `www/unichain.html`, CLI `agent/src/tools/unichain-status.ts`; all three transactions verified live in TESTNET_PROOF.md
- [ ] Prove the Unichain withdrawal once a dispute game covers it (about 2026-12-04 01:45 UTC); finalize after the 7-day proof maturity (about 2026-12-11, after the deadline) (C→OP, each an on-chain send)
- [ ] 🔒 Deploy the marketspace to `agenticplace.pythai.net/marketspace/`, a subfolder, because the live `/register` is a different page. Host login333 on the agent's public host (OP: hosting decision; each upload needs an OK)
- [ ] Operator: a Reown (WalletConnect) project ID for the console, in `www/hitl.config.json` (`walletConnectProjectId`). It is public, not a secret; browser wallets work without it (OP)
- [x] Relayer key K created on the operator's OK (C, 2026-12-03): `blox-relayer` `0xB10cB75dF2287a56a2811F7fDB196e7860463F80`, through `keycreator.sh --agent` (keystore, password sealed in the vault, no plaintext left). Resolver key name `agent-status` (OP)
- [x] Operator confirmed bankon.eth `0x10f7…` signs plain Sepolia txs (OP, 2026-12-03)
- [x] 🔒 Step 1: K funded with 0.05 ETH by agent-8004 (C→OP, OK given 2026-12-03), [tx 0xe529…7253](https://sepolia.etherscan.io/tx/0xe529e1e35968690bc8745e344503624a1b948e9790fa5756ffd0806e06407253), verified live
- [ ] 🔒 Real run on Sepolia, each tx on its own OK (C→OP). **Proof:** links for allowed `setText`, `TargetNotWhitelisted` revert, `SignerNotAuthorized` revert, CANCELLED and COMPLETED held transfers
- [ ] FEEDBACK.md gains a Bloxchain section; 🔒 the [Builder Feedback Form](https://forms.gle/DKkTisEkeEeh7nay7) (**OP**)

## Phase 4: Dec 6 morning, mainnet bonus and submission

> **Closed with the hackathon, 2026-12-10.** The mainnet items carry on under [the goal](#the-goal-completing-agenticplace); the open submission items were not done and are closed as they stand.

### 4.1 Mainnet (bonus only; each tx asked for separately)
- [ ] 🔒 Hedera mainnet: agent account, HCS topic, a Create3d deploy of the suite (C→OP)
- [ ] 🔒 bankon.eth subnames and subname minting as a service (operator decision 2026-12-03): the facts read live and the 7 operator steps are in [ens/PLAN.md §6a](../../ens/PLAN.md). The holder wallet is `0x5416…2A99`. The name is Emancipated but not Locked, and registration ends ~2027-01-20. Pre-existing `BankonSubnameRegistrar` and `BankonDomainHosting` do the minting (OP signs; C prepares and rehearses on a mainnet fork)
- [ ] 🔒 `<agent>.bankon.eth`. **Not written yet:** the existing-name path for ENSv2 (ens/PLAN §6). The operator signs, since Claude never holds bankon.eth. Do it only if Phase 3 finished by Dec 5 night; otherwise Sepolia stands

### 4.2 Submission package
- [ ] README: before and after (with commit links), the architecture diagram, the economic model with a ledger table linked to HashScan, the decision logic, the ENS records, the Uniswap lines, how to run it (C). 2026-12-03: milestone commit links and the live ledger table (line #1, HashScan) added; the ENS records and more ledger lines follow their chain events
- [x] `AI_ATTRIBUTION.md` updated with files and parts per tool: the team's decisions and approvals vs Claude Code's work, per area, with imports excluded (C)
- [x] The test README's final results table: a final run of every fast suite, 163 passed, 0 failed, per suite and per file, plus the failures kept on purpose (C). **Proof:** `test/logs/2026-12-03/final/`
- [x] Video script, 3:45: the problem, the agent earning live, the ledger, the sweep swap, ENS resolution, the hook swap, the vault's no-key signing, each with a fallback shot that is true before the deploys (C). **File:** `docs/project/VIDEO_SCRIPT.md`
- [ ] Record the demo video **in your own voice** (no TTS) and replace the one submitted (**OP**). **State 2026-12-06:** the submitted video is the OVERLORD song, not a demo; left as it is, the entry is likely ineligible. The script for a 3:20 screencast of the live pages is in `drafts/ethglobal-video-script.md`
- [ ] Replace the submitted images with real screenshots of the live pages (**OP**); five were taken 2026-12-06 into `drafts/screenshots/`
- [ ] Walk through `~/.claude/skills/ethglobal/templates/submission-checklist.md` item by item (C+OP)
- [x] 🔒 Submitted on the ETHGlobal dashboard for **Hedera, ENS, Uniswap** (**OP**, 2026-12-06). Editing stays open for about 12 hours; the prize answers are in `drafts/ethglobal-prizes.md`

---

## Funding
Testnet estimates, from fees read on chain (2026-12-03, at 4.88¢/HBAR). Test HBAR comes from [portal.hedera.com/faucet](https://portal.hedera.com/faucet): signed in, up to 1,000 testnet HBAR every 24 hours (operator, 2026-12-07).

| What | Chain | About |
|---|---|---|
| iNFT4 suite + Create3d deploy, ERC-8004 register, iNFT mint, ERC-6551 account | Hedera | gas only; measure in the dry run |
| HCS topic + ledger lines | Hedera | cents each |
| hbarPAI `init()` (HTS token creation) | Hedera | 35 HBAR sent (10 was too little; done 2026-12-04) |
| SaucerSwap pool creation | Hedera | ~215 HBAR (fee $10 + 5% margin, refunded if unused) + ~9.5 HBAR tx fee |
| First position: fee + HBAR side for 5 hbarPAI | Hedera | ~1 + ~65 HBAR |
| Bridge deploys (Create3d + 5 contracts each) | Base Sepolia, 0G | gas; Hedera's share is above |
| LayerZero message fees per crossing | each | quote on chain before sending |
| ENS registration | Sepolia | 8.000021 MockUSDC (minted by the tool) + gas |
| **Hedera total to plan for** | | **~350 HBAR** |

---

## Standing tasks
- Commit small and often (the steady-history rule); scan every commit for secrets, with explicit file lists
- Log every test run in `test/logs/<date>/`
- Keep FEEDBACK.md current as things break or surprise us
- Re-run `test/run/hostile-env.sh` after any change to the deploy, vault or keycreator code
- Regenerate the review pages after editing this file: `python3 docs/review/build.py`

## Cut list (in this order, if time runs short)

> **Closed with the hackathon, 2026-12-10.** Nothing more is cut; the goal is completion.

1. Hedera mainnet and bankon.eth mainnet → testnet only, said plainly
2. The 0G branch → message-only demo; then no 0G deploy at all (the bridge still shows Base → Hedera)
3. MCP endpoint → the A2A card and plain HTTP x402 only
4. The SaucerSwap real swap → the dry run, the tests and the signer guard shown in the video (the cut rule in 2.6)
5. Uniswap: two demo swaps only, no agent use of the hook pool
6. ENS spawn and prune demo → one agent name

**Never cut:** third-party revenue on the HCS ledger, ENS records resolving live, a hook passing tests plus one real swap, FEEDBACK.md and the form, the live `/markets/` link, and the video in your own voice.

## Open risks
| Risk | Mitigation |
|---|---|
| **The submitted video is not a demo and the images are not screenshots** | Replace both before editing locks; the script and five screenshots are ready. A song video may bring attention, but it does not meet the demo rule |
| No third-party payers | Announce early (Dec 4); buy from other teams first, since they often reciprocate; list in the directory |
| Funding falls short (~350 HBAR on Hedera) | Fund early; the pool can be seeded smaller (`--hpai`); the pool fee is fixed at $10 |
| Blocky402 is down | x402 v2 lets another facilitator be swapped in through `FACILITATOR_URL` |
| A hosted agent needs a VPS change | Ask on Dec 4; the demo-only fallback is a tunnel |
| THOT is missing on the hook chain | A stand-in ERC-20, labelled in the README |
| ENSv2 resolver display in explorers | Use our own `verify` and the `/markets/` page as the demo, not the ENS app |
| Real HTS differs from the mock | The deploy receipts settle it (3.3); every non-22 code reverts, and failed destination mints bounce and refund |
| Pool creation can't be simulated (relay `INVALID_CONTRACT_ID`) | Fee math proved by the differential; the first real create is the test; `refundETH` returns any excess |
| The wrong LayerZero eid for 0G (40419 vs 40428) | The deploy script reads `eid()` on chain; hostile scenario H13 |
| Hedera fee units (tinybar vs weibar) | Wire values in weibars, the EVM sees tinybars; written into the configs and the script |
| Memory (5.8 GB) | One forge compile at a time, per-file sparse runs |

## Thank you

Thank you to [ETHGlobal](https://ethglobal.com) for their continued inspiration, and to the Ethereum Foundation for its pioneering spirit. Agentic Markets 2026 gave this project a deadline, a room full of builders and a reason to ship. The entry, with the first OVERLORD video: <https://ethglobal.com/showcase/agenticplace-gpcf5>.
