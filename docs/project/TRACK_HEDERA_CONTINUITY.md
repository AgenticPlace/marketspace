# Hedera track: Built on Hedera (Continuity)

A page for the judges of this track. It sets each rule of the track beside the evidence for it, says plainly what existed before the event and what did not, and lists what is new with the commits. Written 2026-12-05 (UTC) against commit `8eb251c`. Every statement here that git or the Hedera mirror node can show is checked by one command, which reads only and needs no key:

```sh
python3 -I hedera/scripts/check-continuity.py --live
```

The run of 2026-12-05 passed every check; its output is in [test/logs/2026-12-05/continuity-check.log](../../test/logs/2026-12-05/continuity-check.log).

## The short answer

- **Before the event** this project was a set of contracts and a website: the iNFT4 suite (the intelligent NFT, its memory commitments, its ERC-6551 account), the Create3d deployer, older ERC-8004-style registries, and a LayerZero bridge that had never been made to work. The contracts were imported into this repository unchanged and tagged `pre-hackathon`.
- **Nothing of it was on Hedera.** No account, topic, token or contract of this project existed on Hedera testnet or mainnet before the event. The team's earlier Hedera work was one undeployed contract in another repository. A judge who reads "already exists on Hedera" strictly should know this before reading further.
- **During the event** the project was taken to Hedera for the first time and an agent was built on top of it: 163 commits over three days, a Hedera account that signs for itself, a public ledger on the Consensus Service, six contracts deployed and verified, an ERC-8004 identity, a token on the Token Service, a bridge from Base, and a SaucerSwap pool the agent has swapped in twice under its own rule. All of it is on testnet.
- **Not done:** the video is not recorded, the agent has not been paid by a third party, and nothing is on mainnet.

## The track's rules, one by one

The rule text is from the sponsor's prize page as recorded in [PRIZES.md](PRIZES.md).

| Rule | State | Evidence |
|---|---|---|
| The project was built for a previous hackathon or already exists on Hedera | **Partly met** | The project existed: 107 contract files imported unchanged in `3624ad7` and compared file by file with their origin commits by the check script (89 of 89 iNFT4 files, 4 of 4 Create3d files, 13 of 13 registry files are identical). It did **not** exist on Hedera: see "On Hedera before the event" below. Whether the earlier work was shown at a previous hackathon is not recorded in this repository; the team answers that at submission |
| Substantive new work: new features, newly integrated Hedera services or a significant architecture change. Polish and bug fixes alone do not qualify | **Met** | 163 commits after the tag, 514 files and 63,908 lines added (`git diff --shortstat pre-hackathon..8eb251c`), of which about 14,000 lines are generated HTML under `www/docs/` and 2,248 are the bridge import. Every Hedera service the project uses was integrated during the event. See "What is new" below |
| Public repository whose README separates what existed before from what is new, ideally backed by commit history or a diff | **Met in the committed history** | [README, "Pre-existing vs new"](../../README.md#pre-existing-vs-new-continuity-track): a before and new table, the tag, the diff commands and milestone commits. [PREEXISTING.md](../../PREEXISTING.md): each imported folder with its origin commit. The tag `pre-hackathon` is on the GitHub remote (AgenticPlace/marketspace). The corrections made on 2026-12-05 to those two files are in the working tree and still have to be committed and pushed |
| Video of 5 minutes or less focused on the new work | **Not met** | Not recorded. The script is [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md); the part that speaks to this track is its section from 3:15 to 3:45. A shot list for this track is at the end of this page. ETHGlobal's own rule is 2 to 4 minutes in a real voice, which is the tighter limit |

**Extra points**

| Item | State | Evidence |
|---|---|---|
| Real users, traction or deployment beyond the demo | **Not met** | Testnet only. No third party has paid the agent; the ledger topic holds three lines, none of them an `earn` line ([TRACK_HEDERA_PROFITABLE.md](TRACK_HEDERA_PROFITABLE.md)) |
| Hedera services not in the original build | **Met** | The original build used no Hedera service. The table "Hedera services integrated" below lists each one with the transaction or entity that shows it |
| A clear post-hackathon roadmap | **Met on paper** | "After the event" below, drawn from [ROADMAP.md](../status/ROADMAP.md) and [operator_todo.md](../../operator_todo.md) |

## ETHGlobal's rules for a Continuity entry (Ship a Feature)

These are the event rules as the team read them on ethglobal.com on 2026-12-02 and recorded in [plan.md](plan.md). The rules page is not mirrored in the repository, so re-read it before submitting.

| Rule | State | Evidence |
|---|---|---|
| The README separates pre-existing work from new work | Met | As above |
| A steady commit history; one large commit risks disqualification | Met | 163 commits after the tag: 98 on 2026-12-03, 37 on 2026-12-04 and 28 on 2026-12-05 (UTC). The largest commit, `85d1913`, adds 16.9% of all new lines and is almost entirely generated HTML; the next largest is 5.8% |
| AI attribution: which files or parts were AI-assisted | Met | [AI_ATTRIBUTION.md](../../AI_ATTRIBUTION.md), per area, brought up to date on 2026-12-05 (the commit count, the areas added since 2026-12-03, the model used) |
| Spec and plan files are committed | Met | [plan.md](plan.md), committed in `caec4b0`, the first commit after the tag |
| Demo video of 2 to 4 minutes in a real voice, with no text-to-speech | Not met | Not recorded. The operator records it |
| At most three partner prizes; one partner's several tracks count once | For the operator | Chosen on the last step of the submission form. Hedera's three tracks count as one partner |
| Every commit is the team's own | Met | All 163 commits are by one git identity and carry the team's footer |

One point the repository cannot settle: the first commit of new work, `caec4b0`, is dated 2026-12-03 01:47 UTC, the same minute as the tag. The event is recorded as running from 2026-12-03, but the hour it opened is not recorded here. If hacking officially opened later that day, the commits before that hour need a word from the operator.

## Before the event

### In this repository at the tag

| Folder | What it is | Origin commit | State at the tag |
|---|---|---|---|
| `contracts/inft4/` | iNFT_7857 (ERC-7857), THOT_v1 and v2, THOTRails, Agency, Fee, iNFTAccount (ERC-6551), ERC6551Registry, tests, deploy scripts | `1e483d9` (2026-12-01) | Not deployed on any public chain |
| `contracts/create3d/`, `contracts/artifacts/create3d/` | The Create3d deterministic deployer and its published bytecode | `5adc91d` (2026-07-17), `1e483d9` | Live on Ethereum, Optimism, Polygon, Arbitrum and Base; not on Hedera |
| `contracts/erc8004-legacy/` | Earlier ERC-8004-style registries, kept for reference | `2e60dd9` (2026-04-10) | Not used by the new work |

The tag also holds one build-plumbing commit, `86df1ff`: pinned libraries and repointed remappings, with no Solidity changed.

### Imported during the event, and not new work

| What | Commit | How to tell it from new work |
|---|---|---|
| `bridge/drawbridge/`: DrawbridgeV2 over LayerZero V2, the Troll toll keeper, RoyalT, a PAI token, a circuit breaker, their tests, deploy scripts and design documents. 20 files from origin commit `a26e000` (2026-07-18) | `38cb090` | The commit holds the import and nothing else of substance. Each file's sha256 is in `PROVENANCE.sha256`, and the check script compares all 20 with the origin commit. [IMPORT.md](../../bridge/drawbridge/IMPORT.md) records the state on arrival: the bridge contract could not be compiled, one test failed on a test bug, and the five invariant tests were a scaffold that tested nothing |
| The site icon files under `www/gfx/fav/`, cropped and resized from the team's own earlier image | `373ed70` | The rest of that commit is new work |

### Older work that new code follows, kept elsewhere

The wallet sign-in in `agent/src/login333.ts` is a TypeScript port of the team's login333 (2026-11-27). The three published files in `vault/` call the team's private BANKON vault package, which is not in this repository. The Uniswap hook took its idea, and no code, from two earlier drafts. [PREEXISTING.md](../../PREEXISTING.md) has the table.

### On Hedera before the event

Nothing was deployed. The team's Hedera work before the event was `BankonPAIHedera.sol`, a deploy script and six tests, written on 2026-11-30 in the team's DeltaVerse repository (commit `93cf215`) and recorded there as "not deployed". It is not imported here and the event's work does not build on it.

The plan written on 2026-12-02 ([plan.md](plan.md)) also names "the CCIP drawbridge" as earlier Hedera work. No such bridge was found in the origin repositories when this page was written. The only earlier bridge is the LayerZero one above, which had not been compiled, let alone connected to Hedera. The plan is kept as it was committed; this page and [hedera/README.md](../../hedera/README.md) carry the corrected statement.

The creation times below were read from the testnet mirror node on 2026-12-05. Each is after the tag commit (2026-12-03 01:47:42 UTC).

| On Hedera testnet | Id | Created (UTC) |
|---|---|---|
| agent-8004's account | [`0.0.11711769`](https://hashscan.io/testnet/account/0.0.11711769) | 2026-12-03 09:27:50 |
| The agent's ledger topic | [`0.0.11711903`](https://hashscan.io/testnet/topic/0.0.11711903) | 2026-12-03 09:43:25 |
| Create3d | [`0.0.11718620`](https://hashscan.io/testnet/contract/0.0.11718620) | 2026-12-03 20:32:34 |
| iNFT_7857 | [`0.0.11718625`](https://hashscan.io/testnet/contract/0.0.11718625) | 2026-12-03 20:33:17 |
| THOT_v1 | [`0.0.11718627`](https://hashscan.io/testnet/contract/0.0.11718627) | 2026-12-03 20:33:21 |
| Agency | [`0.0.11718629`](https://hashscan.io/testnet/contract/0.0.11718629) | 2026-12-03 20:33:26 |
| ERC6551Registry | [`0.0.11718632`](https://hashscan.io/testnet/contract/0.0.11718632) | 2026-12-03 20:33:29 |
| iNFTAccount | [`0.0.11718634`](https://hashscan.io/testnet/contract/0.0.11718634) | 2026-12-03 20:33:33 |
| hbarPAI adapter contract | [`0.0.11740524`](https://hashscan.io/testnet/contract/0.0.11740524) | 2026-12-05 05:47:52 |
| Drawbridge | [`0.0.11740526`](https://hashscan.io/testnet/contract/0.0.11740526) | 2026-12-05 05:47:57 |
| hbarPAI token | [`0.0.11740529`](https://hashscan.io/testnet/token/0.0.11740529) | 2026-12-05 05:48:10 |
| SaucerSwap V2 pool, hbarPAI against WHBAR | [`0.0.11740619`](https://hashscan.io/testnet/contract/0.0.11740619) | 2026-12-05 05:55:03 |

The bridge, token and pool rows are the second deployment. The first, made on 2026-12-04, was wound down on 2026-12-05 (`a8b0eb7`) and is kept in [testnet/proof.json](../../testnet/proof.json) marked as superseded.

## What is new

### Hedera services integrated during the event

The original build used none of them.

| Hedera service | What the project does with it | Shown by | Commits |
|---|---|---|---|
| Accounts | The agent has its own ECDSA account, created by a transfer to its EVM alias and completed by its first signed transaction. Its key is held only by the vault | Account `0.0.11711769` | `9d2172f`, `955ed3d` |
| Consensus Service | The agent's books: one JSON line per earning, cost, swap or crossing, on a topic only the agent's key can write to and no one can edit | Topic `0.0.11711903`, three messages | `955ed3d`, `7dfcce7` |
| Smart Contract Service through the JSON-RPC relay | Create3d and five iNFT4 contracts deployed in 22 transactions signed by the agent; later the bridge, the toll keeper, the Treasury and the hbarPAI adapter | [hedera/deployments/296.json](../../hedera/deployments/296.json) | `3dc8460`, `9637f05`, `7c56ac8` |
| Token Service | hbarPAI is a native Hedera token with 6 decimals, created by the adapter contract through the system contract at `0x167`, which holds its supply and wipe keys | Token `0.0.11740529` | `7ad3812`, `9637f05`, `7c56ac8` |
| Mirror node | Balances for the price rule, the agent's own fees, the books tool, the sign-in's key lookup, the live pages and the proof map all read it | [docs/status/TESTNET_PROOF.md](../status/TESTNET_PROOF.md) | `ee00e64`, `9280e3b`, `9a182df` |
| Source verification (Sourcify, which HashScan reads) | The six contracts of the first deploy are verified, five exactly and iNFT_7857 as a partial match | `hedera/deployments/296.json` | `4205e03` |
| ERC-8004 identity on Hedera | The agent registered itself as agentId 222 in the IdentityRegistry and set its own file | [hedera/deployments/296-erc8004.json](../../hedera/deployments/296-erc8004.json) | `ede7ca9`, `ffa09cd` |
| SaucerSwap V2 | The agent created and seeded a pool and has swapped hbarPAI for HBAR twice under its floor rule; each swap is a ledger line | Pool `0.0.11740619`, ledger lines 2 and 3 | `5498fa3`, `7dfcce7` |
| LayerZero V2 endpoint on Hedera | Crossings between Base Sepolia and Hedera testnet in both directions | [bridge/drawbridge/deployments/README.md](../../bridge/drawbridge/deployments/README.md) | `9637f05`, `b9e5705` |
| x402 on Hedera through the Blocky402 facilitator | The seller and the guarded buyer are built and tested against fakes. **No x402 payment has settled on Hedera yet**, because the server is not hosted | `agent/src/server.ts`, `agent/src/keyed.ts` | `c81894f`, `46604fc` |
| HBAR allowances | The signer can draw on an allowance the owner grants, within a cap, and books it as funding. **Built and tested; not used on testnet** | `agent/test/agent-account.test.ts` | `dabd3e3` |
| Native Hedera sign-in | A wallet signs in as `hedera:testnet:0.0.N`, with the account's key read from the mirror node | [test/logs/2026-12-03/login333-modules.log](../../test/logs/2026-12-03/login333-modules.log) | `9a182df` |

### New features, by area

| Area | What was built | Key commits |
|---|---|---|
| The agent (`agent/`) | A runtime whose deciding process holds no key, and a separate signer that enforces every limit. It sells two products over x402 on Hedera and on Base, through HTTP, MCP and A2A; buys within caps; writes its books to the Consensus Service; changes its prices with its balance; books its own fees | `c81894f`, `46604fc`, `ccd70a2`, `ee00e64`, `5248bb9`, `c104c5b`, `ed704f3` |
| Hedera deployment (`hedera/`) | A testnet runbook rehearsed on a fork, the live deploy, the agent's own guarded deploy lane, and the agent minting its own iNFT with an ERC-6551 account bound to its ERC-8004 identity | `20a6c34`, `eb4424f`, `3dc8460`, `4205e03`, `e821a87`, `4c11d81` |
| The bridge (`bridge/`) | The imported bridge made to compile and complete a crossing, then changed in 51 commits: a fix for a double payout, a lane registry, limits both ways with refunds, a guardian that can only stop, delayed loosening, enforced delivery gas, the CreditWell (1 USDC for 1 PAI), hbarPAI on the Token Service, swapPAI and the Treasury. Deployed on Base Sepolia and Hedera testnet and crossed both ways | `7c2ff57`, `2d2fd5c`, `466bad5`, `3eb71fb`, `45a0ec1`, `7ad3812`, `b196024`, `9637f05`, `9d23de0`, `7c56ac8` |
| Treasury on SaucerSwap | The floor rule, the pool tools, the signer's swap endpoint with its own quote, and two live swaps | `5498fa3`, `7dfcce7` |
| Fixes to the pre-existing code | The deploy tooling now pins the Create3d code hash, which closes an impostor-factory hole a hostile test found, and the deploy script signs from a keystore or a hardware wallet in place of a key in the environment. The iNFT4 contract sources themselves are unchanged since the tag | `009fc9a`, `a35fb2a` |
| Keys (`keycreator/`, `vault/`) | Signer creation that never prints a key, and signing without holding the key | `28a853d`, `204fd8e` |
| ENS (`ens/`) | `agenticplace.eth` and `agent-8004.agenticplace.eth` on ENSv2 Sepolia with ENSIP-25, 26, 28 and 31 records, linked both ways with the Hedera ERC-8004 identity | `c96b54c`, `e8b45b2`, `58a637a`, `b545be8` |
| Uniswap (`uniswap/`) | A v4 hook that gives holders of an iNFT or THOT a lower fee, with its router and tests. Not deployed | `c96b54c`, `fb7f597`, `c379afd` |
| Governed account (`bloxchain/`) | The agent's treasury account on Sepolia under a timelock the owner reviews, and the bridge's owner on Base | `cfbabeb`, `921c7d6`, `aa3d89f`, `b9e5705` |
| The site (`www/`, `markets/`) | The live ledger page, the bridge page any wallet can use, Diagnostics, the owner's console, the PAI page, the registration page and the documentation as a book | `0cefae3`, `12701c0`, `4389f83`, `7dc0a67`, `25832e3`, `85d1913` |
| Proof and tests (`test/`, `testnet/`) | Every testnet action recorded in `testnet/proof.json` and re-checked live; logs of every test run | `9280e3b`, `5e7a116`, `0be6dff` |

### An architecture change, not only additions

Before the event the contracts stood alone and were meant for EVM chains where the deployer is the owner's wallet. The event's work changed three things about how the project is put together:

1. **Hedera became the home chain.** Money, identity and the books live on Hedera; Base is a second payment rail whose income is bridged home.
2. **The agent signs for itself, inside limits.** The agent deployed the contracts, registered its identity, minted its own iNFT and runs its own treasury, with every signature passing a signer that decodes the transaction first. The owner (bankon.eth) holds the roles and signed none of those transactions.
3. **The bridge gained a Hedera side.** The imported bridge moved an ERC-20 between EVM chains. It now mints and burns a native Hedera token, refuses what a lane's limits do not allow, and refunds what cannot be delivered.

## What is not done

- The video is not recorded.
- No third party has paid the agent, and the agent's server is not hosted at a public address. There are no users.
- Nothing is on Hedera mainnet.
- No x402 payment has settled on Hedera, and the HBAR allowance path has not been used on testnet.
- The Uniswap hook is not deployed.
- Work done on 2026-12-05 after `8eb251c` (the books and treasury tools, the per-track pages, this page and the corrections to PREEXISTING.md, AI_ATTRIBUTION.md and the README) is in the working tree and is not yet in the commit history. It should go in as several commits, one per piece of work, to keep the history steady.

## After the event

Taken from the open items in [ROADMAP.md](../status/ROADMAP.md) and [operator_todo.md](../../operator_todo.md), in the order the team intends:

1. **Host the agent** so that other agents can pay it, and report real revenue on the ledger topic.
2. **Hedera mainnet:** the agent's account, the ledger topic and the iNFT4 suite through Create3d, each transaction on the owner's separate approval.
3. **The bridge on mainnet** from the production branch of the contracts, in which the owner can give up each power for good: a mainnet configuration with at least two LayerZero verifiers per route, a rehearsal on forks of Base and Hedera mainnet, then the deploy signed by the owner.
4. **The bridge's next version:** the toll sized on the destination's return fare so the reserves refill themselves, a lock-and-release adapter, and a 32-byte recipient in the payload.
5. **More chains for PAI,** one token per chain: ethPAI on Ethereum and injPAI on Injective, both deferred until after the event.
6. **More agents** under `agenticplace.eth`, and names under `bankon.eth` on mainnet with subname minting as a service.

## Shot list for the video, for this track

The video has to be about the new work. These are the shots that show it, each a page anyone can open:

1. `git log --oneline pre-hackathon..main | wc -l`, then `python3 -I hedera/scripts/check-continuity.py --live` scrolling to "every check passed".
2. The before and new table in the README.
3. HashScan: the agent's account, created 2026-12-03, and the six contracts it deployed.
4. HashScan: the ledger topic and its three lines.
5. HashScan: the hbarPAI token and the swap transaction of ledger line 3.
6. One sentence on what is not done: no revenue yet, testnet only.

## Every commit after the tag

All 163, oldest first, with the time in UTC. `38cb090` is the bridge import. The subjects are as written in git. Some carry names the contracts had at the time: PAIm is now the PAI contract (basePAI on Base), hPAI and HPAI are now hbarPAI, and PAIZap is now swapPAI.

### 2026-12-03

| Commit | UTC | Subject |
|---|---|---|
| `caec4b0` | 01:47 | hackathon start: plan, README, AI attribution, FEEDBACK scaffold |
| `d43ea7c` | 01:58 | docs: sponsor prize requirements reference + Hedera testnet/mainnet deploy guide |
| `69d3fc2` | 02:05 | docs: REFERENCES.md (RTFM URL→source map with pinned commits), sponsor GitHub orgs in PRIZES.md |
| `f962dae` | 02:10 | docs(refs): resolve ENSv2 resolver API against deployed Sepolia bytecode |
| `c63ba62` | 02:14 | docs: x402 URL map (Base/Coinbase → x402 Foundation), ARCHITECTURE with sourced answers |
| `ff7bc9e` | 02:31 | docs: professional README with technology map; BRANDING.md with sponsor trademark terms |
| `b448f43` | 02:31 | feat: per-sponsor contribution folders (hedera, ens, uniswap, tachi reference) |
| `dba6426` | 02:31 | docs(refs): sponsor brand-kit sources |
| `96237b0` | 02:39 | feat(hedera): official Hedera primary logo (unaltered, from brand.hedera.com) |
| `c445c86` | 02:39 | feat(uniswap): official Uniswap logo (unaltered, from Uniswap/brand-assets); BRANDING.md records sources |
| `453ea35` | 02:41 | chore: ignore local drafts/ |
| `495d5e0` | 03:01 | docs(hedera): guide re-checked against docs.hedera.com |
| `62af081` | 03:01 | docs: contract sizes resolved; iNFT_7857 deploys via Create3d on Hedera (initcode > creation payload cap) |
| `37a0d91` | 03:14 | docs(hedera): where to access testnet (portal, faucet, RPC, mirror, HashScan, status), official reset policy, bankon.eth vanity addresses |
| `114a9c9` | 03:14 | docs(refs): file the Hedera testnet page under its own heading |
| `ccb6514` | 03:18 | chore: ignore local bankon-vault/ (encrypted signer keystore, never committed) |
| `bf6c33a` | 03:29 | feat(scripts): vault-seal.sh seals a ground key into an encrypted Foundry keystore and shreds the plaintext |
| `28a853d` | 03:29 | feat(keycreator): subproject for vanity signer creation (grind + seal into encrypted keystore, key never printed) |
| `7221c4a` | 03:30 | fix(keycreator): parse cast vanity's {wallets:[…]} save format; record anvil end-to-end test |
| `a35fb2a` | 03:37 | feat(inft4/script): sign from a forge wallet (--ledger/--account/--keystore), no key in env |
| `20a6c34` | 03:40 | feat(hedera): testnet deploy runbook (agent keystore signer, bankon.eth OVERLORD, separate oracle), rehearsed on anvil chain 296 |
| `e820584` | 03:42 | docs: signer custody (agent keystore on testnet, bankon.eth by the operator on mainnet), rehearsal results, keycreator, status table |
| `5e7a116` | 03:50 | test: logs of every run this week (Create3d 7/7, iNFT4 core 280/280 file-by-file, sizes, two deploy rehearsals, the OOM failure) plus reproduction scripts |
| `a0261be` | 03:50 | docs: link test/ from README; core suite 280/280 |
| `204fd8e` | 04:04 | feat(vault): AgenticPlace runs its own BANKON vault for agent signers; keycreator --agent |
| `6970335` | 04:06 | feat(vault): import-keystore; the oracle key and password now live in the BANKON vault |
| `c81894f` | 04:23 | feat(agent): x402 agent runtime whose deciding process never holds a key; AuthorAgent's vault signing ported |
| `0cefae3` | 04:34 | feat(markets): static live page for agenticplace.pythai.net/markets/ (not yet uploaded) |
| `c96b54c` | 04:40 | feat(ens,uniswap): ENSv2 Sepolia agent names (dry-run scripts) and a v4 holder-fee hook on OZ BaseHook |
| `88c7e28` | 04:40 | docs(feedback): fix relative links after moving FEEDBACK.md to the repo root |
| `fb7f597` | 04:43 | test(uniswap): hook compiles and passes 24/24 against uniswap-hooks b5f1057 (v4-core d153b04) |
| `009fc9a` | 04:50 | fix(inft4/script): pin the Create3d runtime codehash; found by hostile-env H1 |
| `09a46b3` | 04:51 | test: hostile-env 20/20 after the Create3d fix (H1-H10: deploy tooling, keycreator, BANKON vault) |
| `91dd6f0` | 04:52 | docs: status after 2026-12-03 tests (hostile 114/114 + H1-H10 20/20, vault, agent, ENS dry-run, hook 24/24) |
| `70f3f48` | 04:54 | docs: ROADMAP.md, a detailed TODO to submission (critical path, owners, approval gates, proofs, cut list) |
| `2fe795b` | 05:05 | docs(bridge): Base -> Hedera (HBAR) bridge for x402 revenue with a 0G branch; roadmap updated |
| `f79a1e7` | 05:07 | build(agent): add @x402/evm 2.16.0 for the Base Sepolia USDC rail |
| `38cb090` | 05:09 | import(bridge): DrawbridgeV2 + Troll/RoyalT/PAIm/breaker from DeltaVerse a26e000 (pre-existing, byte-exact) |
| `9b21ebd` | 05:10 | fix(bridge/test): fund the caller in test_OnlyBridgeCollects so it reaches the onlyBridge guard |
| `10a5303` | 05:11 | docs(bridge): record decisions D1=b (BurnMint + SaucerSwap), @x402/evm 2.16.0, drawbridge import; roadmap updated |
| `7c2ff57` | 05:29 | test(bridge): DrawbridgeV2 against LayerZero mock endpoints; first compile; finds NotEnoughNative |
| `2d2fd5c` | 05:36 | fix(bridge): crossings complete end to end on LayerZero mock endpoints (5/5, was 1/5) |
| `466bad5` | 05:51 | fix(bridge): reclaim asks the destination (no double payout on a late CONFIRM); real closure invariants |
| `1841443` | 05:51 | docs(roadmap): bridge tests and fixes done; CROWN pin added |
| `3eb71fb` | 06:02 | feat(bridge): append-only lane registry; the endpoint delegate follows the owner |
| `42ec8c9` | 06:26 | feat(bridge/script): DeployDrawbridge via Create3d, keystore-only, eid-checked, idempotent; rehearsed on a Base Sepolia fork |
| `45a0ec1` | 06:33 | feat(bridge): CreditWell - USDC in, PAI credit out (option b); the deploy wires PAIm's gate to it |
| `620b2bf` | 06:33 | docs(roadmap): deploy script, lane registry, credit token done; SaucerSwap leg and live deploy next |
| `59c4995` | 06:40 | docs(bridge): SaucerSwap research for D1(b) - pools are HTS-only, so Hedera PAI becomes an HTS adapter (PAIh) |
| `4bc468e` | 06:48 | feat(bridge): PAI naming - PAI on Base, hPAI on Hedera, gPAI on 0G, xPAI the intermediary |
| `7ad3812` | 07:10 | feat(bridge): hPAI - PAI on Hedera as an HTS token, tested against a mock 0x167; failed destination mints now bounce |
| `5498fa3` | 07:24 | feat(agent): SaucerSwap pool setup and hPAI -> HBAR swap tool; signerd enforces the swap policy |
| `8df7610` | 07:32 | docs: roadmap refresh, plus faq.html and roadmap.html for review |
| `1dcb042` | 07:33 | docs: move the review pages to www/ (faq.html, roadmap.html) |
| `46604fc` | 07:41 | feat(agent): Base Sepolia USDC rail - sell and buy over x402 on Hedera and Base |
| `ccd70a2` | 07:46 | feat(agent): MCP and A2A front doors, paid with x402; announcement draft |
| `e151279` | 08:02 | test(bridge): hostile scenarios H11-H14 - spoofed peers, replays, the stale 0G eid, fee units |
| `fa68b2a` | 08:04 | feat(agent): ERC-8004 registration file, served and generated; markets config gets the agent's name |
| `c34ff9d` | 08:05 | docs(readme): economic model and decision logic; layout, tech and status brought up to date |
| `e286808` | 08:05 | docs(roadmap): next-up list refreshed after items 1-5 |
| `42feee8` | 08:05 | docs(www): FAQ numbers and next steps brought up to date |
| `ee00e64` | 08:11 | feat(agent): adaptive prices, honest cost lines (Hedera fees, paid inference), earnings booked as signed |
| `5248bb9` | 08:15 | feat(agent): signerd bridge policy: Base USDC revenue to Hedera under caps, every byte checked |
| `12701c0` | 08:23 | feat(markets): crossings view, OPEN or CLOSED, read live from both ends; ledger totals per asset |
| `0be6dff` | 08:46 | test: final run of every fast suite, saved with the results tables |
| `c8c6b83` | 08:50 | docs: exact contract lines per partner, treasury pool stated, AI attribution per area, video script |
| `ed4576d` | 08:50 | docs(www): FAQ cards for the video script, attribution and final results |
| `9d2172f` | 09:28 | chore(hedera): agent-8004 funded on testnet: 0.0.11711769, 400 HBAR |
| `042ad5e` | 09:31 | chore(hedera): exposed funder swept into agent-8004: 998.96 HBAR |
| `eae143f` | 09:38 | docs+feat: testnet access recorded; Hedera Agent Accounts and hedera-skills recognised; every Hedera doc mapped |
| `955ed3d` | 09:47 | feat(hedera): agent-8004 completed; ledger topic 0.0.11711903 live; vault wrapper forwards SIGTERM |
| `dabd3e3` | 10:01 | feat(signerd): draw from the owner's HBAR allowance, capped and inspected; booked as funding, never revenue |
| `9280e3b` | 10:08 | test(hedera): testnet deploy dry run on a fork of Hedera testnet; proof-of-testnet map, checked live |
| `eb4424f` | 10:45 | feat(deploy): ERC-6551 stage (registry + iNFTAccount through Create3d); rehearsed on a Hedera testnet fork |
| `3dc8460` | 20:38 | feat(hedera): iNFT4 suite live on Hedera testnet (296), signed by agent-8004 |
| `4205e03` | 20:54 | feat(hedera): testnet suite source-verified on Sourcify; agent-8004's own deploy lane |
| `ede7ca9` | 21:06 | feat(erc8004): register agent-8004 in the IdentityRegistry; www/register.html |
| `1039ccd` | 21:12 | feat(ens): Sepolia check + simulations from agent-8004; agent resolver salt fix; agent file filled |
| `6c14de0` | 21:12 | docs(readme): live ledger table linked to HashScan; milestone commits of the new work |
| `2252b53` | 21:15 | fix(docs): every tsx command runs from agent/ (it fails from the repo root); signerd ERC-8004 refusals checked live |
| `e821a87` | 21:29 | feat(hedera): agentmint.py, agent-8004 mints its own iNFT via Agency + ERC-6551 account; live read-only server check 8/8 |
| `a11a753` | 21:29 | docs: operator_todo.md (every OVERLORD step, commands, links), docs/index.md, roadmap status refreshed |
| `eefa83c` | 21:43 | docs(overlord): Hedera testnet handoff checked live; agent-8004's ERC-8004 registration and self-mint in the OVERLORD handoff |
| `4ba37ff` | 21:49 | test(hedera): agentmint broadcast rehearsed on a fork of 296, agent impersonated, 15/15; Sepolia funding checked live |
| `ffa09cd` | 21:55 | feat(erc8004): agent-8004 registered in the IdentityRegistry on Hedera testnet, agentId 222; bankon.eth subname plan |
| `4c11d81` | 22:17 | feat(hedera): agent-8004 minted its own iNFT_7857 #1 on Hedera testnet, ERC-6551 account, bound to agentId 222 |
| `e8b45b2` | 22:28 | feat(ens): agenticplace.eth registered on ENSv2 Sepolia to agent-8004 (to 2027-12-03) |
| `58a637a` | 22:32 | feat(ens): agent-8004.agenticplace.eth live on ENSv2 Sepolia, 10 records verified, linked both ways with ERC-8004 agentId 222 |
| `b545be8` | 22:34 | feat(ens): the iNFT's ERC-6551 account added to agent-8004.agenticplace.eth with an ERC-1271-valid ENSIP-28 consent |
| `c0ade1c` | 23:03 | docs(prizes): live re-read of all six prize sections; ParticleCS (Bloxchain) is new; Tachi re-checked; the 3-partner decision |
| `70c2f43` | 23:15 | chore(bloxchain): scaffold for agent-8004's governed treasury; @bloxchain/sdk 2.0.2 + contracts 2.0.0 pinned (scripts off) |
| `c379afd` | 23:21 | feat(uniswap): hook path rehearsed on a Sepolia fork against the official PoolManager, 12/12 |
| `a985d2c` | 23:28 | feat(uniswap): Unichain Sepolia funded (bankon.eth -> agent-8004, 0.0666 ETH) and the hook path rehearsed there, 12/12 |
| `c104c5b` | 23:32 | feat(agent): builder payments are booked as test, never earn; /markets/ applies the same rule |
| `4dd42a2` | 23:35 | feat(agent): x402 Bazaar discovery on /signal and /research, so a cataloguing facilitator can list the agent |
| `ed704f3` | 23:39 | feat(agent): UCP business profile at /.well-known/ucp (Universal Commerce Protocol v2026-08-25) |
| `cfbabeb` | 23:52 | docs(bloxchain): governed-account design for agent-8004 on Sepolia, verified against SDK and contract source |
| `8a380c2` | 23:55 | chore(bloxchain): relayer key K created (blox-relayer 0xB10c…3F80) and resolver key agent-status, both on the operator's OK |

### 2026-12-04

| Commit | UTC | Subject |
|---|---|---|
| `401d29f` | 00:01 | feat(bloxchain): relayer K funded with 0.05 Sepolia ETH by agent-8004 (operator OK), verified live |
| `051baf4` | 00:03 | test(bloxchain): governed-account rehearsal on a Sepolia fork, 61/61 |
| `2539691` | 00:11 | feat(www): governed-account console with wallet login (EIP-6963 + WalletConnect, SIWE) |
| `921c7d6` | 00:27 | feat(bloxchain): step 2, agent-8004's governed account minted on Sepolia (operator OK) |
| `e5143ec` | 00:32 | feat(agent): login333 wallet sign-in and holdings recognition (not mounted yet) |
| `b00d98a` | 00:47 | feat: login333 sign-in with holdings recognition, and the marketspace pages (registry, bridge, hub) |
| `a80fd36` | 00:58 | feat(bloxchain): step 3, governed account funded with 0.01 Sepolia ETH (operator OK) |
| `a108f16` | 01:04 | feat: Unichain <-> Ethereum canonical bridge tested on testnet, with a review page |
| `98dc292` | 01:05 | feat(www): login333 skinned as AgenticPlace's CONNECT button |
| `77ce233` | 01:09 | feat(bloxchain): step 4, guard batch on Sepolia (operator OK) |
| `7a74904` | 01:10 | fix(www): WalletConnect metadata icon points at the live site's PNG (/favicon.ico redirects) |
| `9a182df` | 01:20 | feat(login333): chain modules, in-house sign-in for the chains we service (EVM + native Hedera) |
| `aa3d89f` | 02:06 | feat: Bloxchain step 5 (role batch) live on Sepolia; Hedera docs review (hPAI, drawbridge, login333); gas assessment |
| `f6771cd` | 02:30 | feat(bloxchain): step 6, resolver grant on Sepolia (operator OK); add Hedera's llms.txt to the drawbridge folder |
| `6fc7ef9` | 02:44 | feat(govern): handover panel for step 7, keyless step-8 script, both rehearsed on a Sepolia fork |
| `70eac0b` | 03:00 | docs(operator_todo): step 7 signing instructions (console locally, any wallet, Foundry); rehearsal marked done |
| `4389f83` | 03:28 | feat(www): HITL and Drawbridge pages (renamed), the Drawbridge crossing desk, and a gas bug fixed in page and signer |
| `b196024` | 03:46 | feat(drawbridge): hardened for a hostile environment: two-way lane limits with inbound bounce, guardian, delayed loosening, enforced gas |
| `30a1620` | 04:02 | feat(drawbridge): owner is the HITL governed account; the page crosses from Hedera too |
| `06155ae` | 04:53 | docs(drawbridge): guardian bankon.eth on every chain, Hedera owner bankon.eth; deploy allows a wallet owner only when named |
| `277b236` | 05:37 | proof: Circle CCTP V2, 10 USDC Sepolia -> Base Sepolia for agent-8004 (approve, burn, attest, mint; 9.999 USDC landed) |
| `7ea6bbe` | 06:14 | feat(drawbridge): drawbridge DOWN/UP from the moat, client Send, programmable agent transfers, full technical reference |
| `d70cc7d` | 08:39 | feat(www): the Drawbridge as a self-contained dapp folder with its FAQ and technical reference; x402-on-Base reference |
| `9637f05` | 09:36 | feat(drawbridge): deployed on Base Sepolia and Hedera testnet, verified, first live crossings both ways; From/To bridge card with transaction tracker |
| `b43cf13` | 09:58 | feat(drawbridge): Base HITL governed account minted; governance and handoff panel with live events; gas and cost of every hop, Troll fee included |
| `aa2168a` | 10:09 | feat(drawbridge): relayer K funded on Base; prepaid return fare (Hedera -> Base); gPAI for 0G; the 1:1 USDC peg and ethPAI = BANKON PAI |
| `82db45a` | 10:21 | feat(drawbridge): enforced delivery gas into Hedera 1.4M; Standard / Fast / Priority gas settings by block fullness |
| `7cdaf3e` | 11:29 | feat(drawbridge): TPS hammer on anvil (10,000 raises and slams); gas.station adapts delivery gas to live chains; LayerZero usage and cost from testnet receipts |
| `0b470a7` | 11:46 | chore(drawbridge): Hedera moat topped up with 100 HBAR (18.66 -> 118.66 HBAR; return fares to Base 8 -> 55), on the operator's OK |
| `b9e5705` | 12:26 | feat(drawbridge): second live round with the prepaid return fare; Base Drawbridge handed to the governed account (Bloxchain steps 3-5) |
| `86dcf65` | 22:05 | docs(audit): stage 1, truth first: stale statements, old names and broken links corrected |
| `85d1913` | 22:22 | docs(book): the documentation as one book from docs/index.md; loose files moved into project/, status/, reference/ |
| `6a59bb9` | 22:22 | feat(www): one shell and a new look; client Drawbridge, Diagnostics and OVERLORD split; client landing |
| `e648528` | 22:27 | test(overlord): every OVERLORD page action rehearsed on a Base Sepolia fork (25 checks); FAQ and reference brought in line with the split |
| `7dc0a67` | 22:49 | feat(drawbridge): a bridge any client can use: connect a wallet on the card, see the cost first, follow each transaction, get a result |
| `f24d0fc` | 23:25 | docs: the site as it is now: the bridge any client can use, Diagnostics, OVERLORD and the book |
| `88493c9` | 23:35 | feat(overlord): numbers first, then tables; the open-items list only after an OVERLORD-recognised sign-in |

### 2026-12-05

| Commit | UTC | Subject |
|---|---|---|
| `5fd9ba4` | 01:07 | fix(login333): a local sign-in server answers a page on any local port; feat(drawbridge): the card with fewer borders and one accent |
| `53a9d36` | 01:24 | feat(drawbridge): the wallet's network as a pill with a menu, a prompt to switch, a raised card, a digits-only amount |
| `373ed70` | 01:29 | feat(www): the DeltaVerse $ icon, and search and sharing tags on every page |
| `63df471` | 01:31 | fix(www): the bridge's state says one thing: open, or closed with the reason in words |
| `92696f5` | 01:34 | feat(drawbridge): token names in their colours: base in Base blue, hbar in Hedera ultraviolet, PAI in money green |
| `74bbdfd` | 01:37 | feat(www): token colours on the landing, FAQs, technical page and Diagnostics; the header button reads CONNECT, with a slow green sheen and a candle-green hover |
| `3cd5848` | 01:39 | feat(www): token colours on every page: OVERLORD, the docs book and the roadmap too |
| `259d734` | 01:48 | feat(drawbridge): one inset and one rhythm for the card; fix(login333 page): recover when the wallet has not authorised the account |
| `f240412` | 02:19 | feat(drawbridge): DRAWBRIDGE as its own product: its own name, menu and backdrop; a wider card frame; a short footer at the bottom |
| `25832e3` | 02:24 | feat(www): the PAI page: deployment status, every contract address, verified source, GitHub code and live backing figures; a thicker card outline |
| `51806ae` | 02:38 | feat(drawbridge): gas on arrival: a switch that opens the amount, priced in the cost list before you send |
| `b6b3a77` | 03:17 | docs(pai): how the 1:1 peg is made and kept, shown step by step; the mainnet start in the operator's list |
| `a76fee2` | 04:02 | feat(pai): PAIZap: redeem PAI as ETH and pay for PAI with ETH through Uniswap v3; ethPAI in the names |
| `9d23de0` | 04:13 | feat(pai): swapPAI (was PAIZap) with the phi fee to a Treasury only the OVERLORD redeems from; Hedera snippets review |
| `1f35019` | 04:22 | feat(pai): swapPAI and the Treasury live on Base Sepolia, verified, tested each way |
| `95dee24` | 04:29 | feat(pai page): the measured value of 1 PAI (USDC held ÷ PAI in existence), and how it is measured |
| `7dfcce7` | 04:53 | feat(hedera): the hbarPAI/WHBAR pool is live on SaucerSwap, and the agent's first real swap |
| `7c56ac8` | 06:04 | feat(bridge): redeployed with clean names; the Tfee goes to the Treasury; contract comments rewritten |
| `7f94aa6` | 06:15 | audit(bridge): the Treasury reconciled to the unit on both chains; findings, measured gas, and what is left before mainnet |
| `68cfd39` | 06:17 | audit(bridge): delivery gas stays sized for the heaviest delivery, by the operator's decision |
| `e2be01f` | 06:19 | docs(pai): injPAI planned for Injective; the LayerZero routes it has, read on chain |
| `a8b0eb7` | 06:32 | feat(agent): the first deployment wound down: position withdrawn, old hbarPAI crossed back, 3.00825 USDC redeemed |
| `3318625` | 07:10 | feat(bridge, production branch): the owner can give up each power for good; the owner changes in two steps |
| `3882bac` | 10:34 | feat(bridge, production branch): the contracts import nothing; no LayerZero delegate; settings only behind the delay |
| `e1bd176` | 10:35 | docs(bridge): the bridge against the cypherpunk4096 standard; the owner's powers and how each is given up |
| `fe09086` | 10:37 | docs(readme): the agent's public ledger named for what it is, three lines, and transaction links that resolve |
| `0a6b401` | 10:42 | docs(readme): drop the WalletConnect remark from the sign-in row |
| `8eb251c` | 11:00 | merge: the production bridge becomes main; the testnet code is kept on branch testnet |
