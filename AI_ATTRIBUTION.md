# AI attribution

ETHGlobal requires disclosure of AI assistance. This project is built with **Claude Code (Claude Opus 5.5)**, directed
by the team (Professor Codephreak / codephreak). Pre-existing code (see [PREEXISTING.md](PREEXISTING.md)) is not counted
here: the baseline tagged `pre-hackathon`, and the byte-exact import of `bridge/drawbridge/` in its own commit `38cb090`.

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
Commit links show when each piece landed (`git log pre-hackathon..main`). All 65+ commits since the tag are new work,
except `38cb090`.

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

## How to check
- Every commit is by the team's git identity, with the footer "Professor Codephreak". The work behind each commit was
  done in Claude Code sessions directed by the team.
- `git diff pre-hackathon..main` is the new work; `git show 38cb090` is the bridge import and is not new work.
