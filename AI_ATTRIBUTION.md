# AI attribution

ETHGlobal requires disclosure of AI assistance. This project is built with **Claude Code (Claude Opus 5.5)**, directed
by the team (Professor Codephreak / codephreak). Pre-existing code (see [PREEXISTING.md](PREEXISTING.md)) is not counted
here: the baseline tagged `pre-hackathon`, the byte-exact import of `bridge/drawbridge/` in its own commit `38cb090`,
and the site icon files under `www/gfx/fav/`, which were cropped and resized from the team's own earlier image.

**Which model.** The work was done in Claude Code sessions. The team recorded the model as Claude Opus 5.5 on
2026-12-03. On 2026-12-05 the per-track review and build sessions, this file's update among them, ran in Claude Code
on the model `claude-fable-5-2`. All of it is Claude Code; no other AI coding tool was used.

**In short: every file that is new work in this repository was written by Claude Code under the team's direction.**
The team decides, reviews and approves. Claude drafts, implements, tests and documents. No line here was written by
another AI tool.

## What the team does, and what Claude does
| The team (human) | Claude Code (AI) |
|---|---|
| Picked the event, the track (Ship a Feature), the partners (Hedera, ENS, Uniswap) and the product: self-funding iNFT agents on AgenticPlace | Read the docs and sponsor sources (mirrored locally, `~/ethglobal-refs`) and drafted the plan, committed verbatim as `docs/project/plan.md` |
| Made the design calls: D1 = (b), a credit token PAI bridged as hPAI and swapped to HBAR; the naming (PAI, hPAI, gPAI, xPAI; revised 2026-12-04 to basePAI, hbarPAI, gPAI, xPAI for display); testnet first | Turned each call into code, tests and docs, with the source line it rests on cited in comments |
| Set the security rules: Claude never holds the bankon.eth key; keys live in the vault and never appear in chat or on command lines; vault code stays private; mirrored third-party repos are read, never run | Built to those rules: a keyless deciding process, `signerd` as the only key holder, a guard on every signature, attack scripts that check the key never leaks |
| Approves every deploy, upload, outward post, install and mainnet transaction, one at a time; funds the testnet accounts; signs every bankon.eth transaction | Prepares and rehearses them (forks, anvil, dry runs) and stops for the OK. Downloads and installs only after approval |
| Records the demo video in their own voice (no TTS) and submits | Drafts the script (`docs/project/VIDEO_SCRIPT.md`) and the submission checklist |

## Per area
Commit links show when each piece landed (`git log pre-hackathon..main`). There are 163 commits after the tag as of
`8eb251c` (2026-12-05 11:00 UTC). All of them are new work, except the import in `38cb090` and the icon files in
`373ed70`. What each area added, with its commits, is in
[docs/project/TRACK_HEDERA_CONTINUITY.md](docs/project/TRACK_HEDERA_CONTINUITY.md).

| Area / files | Human | AI-assisted | Notes |
|---|---|---|---|
| `docs/project/plan.md`, `docs/status/ROADMAP.md`, `docs/project/PRIZES.md`, `docs/reference/REFERENCES.md`, `docs/reference/X402_MAP.md`, `docs/project/ARCHITECTURE.md`, `docs/reference/HEDERA_DEPLOY.md` | direction, decisions, review | written | The plan is committed verbatim |
| `docs/review/build.py`, `docs/review/style.css`, `www/faq.html`, `www/roadmap.html` | asked for a review site; review | written | `roadmap.html` is generated from ROADMAP.md |
| `docs/project/ANNOUNCEMENT.md`, `docs/project/VIDEO_SCRIPT.md` | approves, posts, records | drafted | Outward posting and the voice-over are the team's |
| `README.md`, `PREEXISTING.md`, `FEEDBACK.md`, `docs/project/BRANDING.md`, this file | review | written | |
| `contracts/inft4/` changes after the tag (`DeployOps` codehash pin, deploy guards) | approved the fix | written | Fixes H1, found by the hostile suite. The contracts themselves are pre-existing |
| `hedera/` (deploy runbook, rehearsals, brand) | funds and approves the deploy | written | Rehearsed on anvil `--chain-id 296` |
| `keycreator/` | defined the key rules | written | Grind, seal, shred; never prints a key |
| `vault/agentvault.py`, `vault/agentsign.py`, `vault/signd.py` | the in-house vault and AuthorAgent's signing method are the team's prior work | written (the AgenticPlace layer, and the port of the method) | The vault package itself is pre-existing, private and gitignored; `PROVENANCE.sha256` pins it |
| `agent/` (all of `src/`, `test/`, `market.json`, `policy.json`) | chose the economics (prices, floors, caps) and the rails | written | x402 seller and buyer, MCP and A2A doors, HCS ledger, adaptive prices, fee lines, SaucerSwap sweep, bridge policy, ERC-8004 file |
| `bridge/drawbridge/` changes after `38cb090` (`credit_well.sol`, `hpai.sol`, fixes in `drawbridge.sol` and `troll.sol`, the LZ, closure, lanes and hostile tests, `FINDINGS.md`) | design call D1(b); approves deploys | written | Each finding is listed with its fix in `FINDINGS.md` |
| `bridge/DESIGN.md`, `bridge/SAUCERSWAP.md` | decisions | written | |
| `uniswap/hook/` (`AgentHolderFeeHook.sol`, `HolderSwapRouter.sol`, tests, deploy script), `uniswap/README.md` | picks the hook chain | written | Built on OpenZeppelin uniswap-hooks `b5f1057`; the earlier hook drafts in the team's repos were the starting idea |
| `ens/` (`agentens.sh`, agent JSON, config, plan) | owns the names; signs registrations | written | Sepolia ENSv2; nothing is registered without the OK |
| `markets/` (the live page) | approves each upload | written | Static, zero dependencies; reads every fact live |
| `test/` (`run/*.sh`, `vault/`, `README.md`, `logs/`) | | written and run | Logs are verbatim apart from shortened paths |
| `tachi/README.md` | | written | Notes only; not a targeted prize |
| `agent/src/login333.ts`, `agent/src/login333-modules/`, `agent/src/recognition.ts`, `www/ap-login.js` | login333 is the team's earlier sign-in (its own repository, 2026-11-27) | written (the TypeScript port, the Hedera module, the recognition rules) | The design is the team's earlier work; see [PREEXISTING.md](PREEXISTING.md) |
| `bloxchain/` (design, rehearsal, the keyless step scripts) | chose the governed account as the bridge's owner; approves and signs each step | written | Uses `@bloxchain/sdk` and `@bloxchain/contracts` as published |
| `bridge/drawbridge/src/swap_pai.sol`, `treasury.sol`, `hbar_pai.sol`, `pai.sol`, `bridge/drawbridge/TECHNICAL.md`, `AUDIT.md`, `CYPHERPUNK4096.md`, `deployments/` | the naming, the Tfee and Treasury rule, the rule that the owner can give up each power | written | Deployed to testnet only on the operator's OK |
| `www/` apart from `www/docs/` and `www/gfx/fav/` (the landing, Drawbridge, Diagnostics, OVERLORD, PAI, registry, register, HITL and Unichain pages, the shared shell and styles) | asked for each page; reviews; approves each upload | written | Static pages; `www/docs/` is generated from the Markdown by `docs/review/build.py` |
| `docs/status/` (`ROADMAP.md`, `TESTNET_PROOF.md`, `TPS.md`), `testnet/proof.json`, `docs/review/testnet_proof.py`, `docs/review/seo.py`, `docs/review/hedera_docs_map.py` | review | written | `TESTNET_PROOF.md` is generated from `testnet/proof.json` and live reads |
| `docs/project/TRACK_*.md`, `hedera/scripts/check-continuity.py`, `hedera/scripts/check-deployments.py`, `operator_todo.md`, `docs/project/AGENT_ACCOUNTS.md`, `docs/reference/` | review | written | The per-track pages state what is met and what is not |
| `contracts/royalt/royalt.sol` | decided RoyalT belongs to the iNFT marketspace, not the bridge | moved and re-commented | The contract is pre-existing (it came with the bridge import); only its place and comments changed |

## How to check
- Every commit is by the team's git identity, with the footer "Professor Codephreak". The work behind each commit was
  done in Claude Code sessions directed by the team.
- `git diff pre-hackathon..main` is the new work; `git show 38cb090` is the bridge import and is not new work.
- `python3 -I hedera/scripts/check-continuity.py` checks the tag, the import's hashes, the size and spread of the
  commits and every commit this file cites.
