# Hedera: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

Deploying and minting on Hedera, and the Continuity record. Track pages: [Continuity](../docs/project/TRACK_HEDERA_CONTINUITY.md).

## Done on 2026-12-05

- hedera/scripts/check-deployments.py (new): read-only check of hedera/deployments/296.json, 296-erc8004.json and 296-agent-inft.json against the mirror node, the relay (cast call) and Sourcify, plus a cross-check that every address and transaction id is listed in testnet/proof.json. Flags: --quick, --deployments DIR. Exits 1 on any difference.
- hedera/scripts/deploy-testnet.sh: the preflight reads only the public address file and opens no keystore or password; each predicted address is reported as OCCUPIED or free; --broadcast is refused before signing when any address is occupied; on --broadcast the keystore's address must equal the address file; salt labels are defined once; change-history wording removed from comments.
- hedera/README.md: corrected the payTo, spending, DeFi and layout statements; added a 'Live on Hedera testnet' table (accounts, topic, six contracts, ERC-8004 id, iNFT #1 and its account, the current hbarPAI token 0.0.11740529 and pool 0.0.11740619) with roles, costs and the balance; documented check-deployments.py; added doc line citations to the Hedera facts; split the technology list into dependencies and references; updated the requirement checklist and the tested table.
- hedera/agentdeploy.py: docstring and one comment reworded to remove change history. No behaviour change; compiles.
- hedera/scripts/rehearse-fork.sh: header note that the five salted addresses are occupied on the present testnet, so a fork can only rehearse under new salt labels. No behaviour change.
- docs/project/TRACK_HEDERA_CONTINUITY.md (new): the judges' page for the track. Each rule and extra-point item with state and evidence, the ETHGlobal Continuity rules, what existed before (with origin commits), what was on Hedera before (nothing), Hedera services integrated with commits and entity ids, new features by area with commits, the architecture change, what is not done, the after-event roadmap, a video shot list, and all 163 post-tag commits with UTC times
- hedera/scripts/check-continuity.py (new): read-only checker, standard library only. Checks the tag, commit spread and size, baseline folders unchanged in source, the bridge import against PROVENANCE.sha256 and its origin commit, the baseline against origin commits when those repositories are present, every commit hash cited in PREEXISTING.md, AI_ATTRIBUTION.md, the track page and the README continuity section, and with --live the creation time of 12 Hedera testnet entities against the tag
- test/logs/2026-12-05/continuity-check.log (new): output of the live run, every check passed
- PREEXISTING.md: corrected dates to UTC, corrected the byte-exact claim, added 'On Hedera before the event', the pre-existing live site, and a table of older work that new code was ported from
- AI_ATTRIBUTION.md: commit count, model statement, eight missing areas, the icon import, the checker
- README.md: continuity section only. Added the before/new table, the checker command, the link to the track page and five later Hedera milestones
- hedera/README.md: section 'Prior Hedera work (Continuity)' only. Removed the unsupported claim of a CCIP drawbridge between Base Sepolia and Hedera testnet before the event; states that nothing was deployed on Hedera before
- bridge/drawbridge/IMPORT.md: one line, 21 files corrected to 20 (the 21st provenance line is the list's own entry)
- docs/index.md: one line linking the track page

## Open: what remains, and why

- The --broadcast path of the edited hedera/scripts/deploy-testnet.sh was not re-run end to end: its rehearsal needs a throwaway key and anvil on port 8548, both forbidden here. Only the preflight and the refusals were tested.
- hedera/agentdeploy.py status, predict and deploy dry runs, hedera/agentmint.py status and mint dry run, test/run/agentdeploy.sh (17 guards) and test/run/agentmint-fork.sh were not run: each reads files under bankon-vault/, which this task forbids. Their last recorded results (17/17 and 15/15, 2026-12-03) are quoted in the README with that date, not re-verified.
- hedera/scripts/rehearse-fork.sh was not run: it reads bankon-vault/ address files and starts an anvil fork. Its code is unchanged apart from a header note.
- Nothing was checked on Hedera mainnet (295): nothing is deployed there, and the README now says so.
- Whether an owner has already granted an HBAR allowance to the agent was not read on chain: the mirror node lists allowances by owner and the owner account is not named in the repository. The README states only that it is an open roadmap step.
- The video: not recorded, cannot be done by me.
- Real users or traction, and any mainnet deployment: not attempted (needs hosting, funds and signatures).
- docs/project/plan.md and docs/project/VIDEO_SCRIPT.md were not edited.
- The README outside its continuity section was not reviewed for accuracy; other rows of its status table may be stale (for example the header still says the video and live demo are coming, which is true).
- www/docs was not regenerated, so the generated book still shows the old PREEXISTING and AI attribution pages.
- I could not verify which Claude model earlier sessions used; the Opus 5.5 statement is kept as the team recorded it, and only this session's model was added.
- One network read beyond chain and explorer queries: a single git ls-remote --tags origin against the project's own GitHub remote, to confirm the tag is pushed.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Top up agent-8004 (0.0.11711769) with testnet HBAR at https://portal.hedera.com/faucet (signed in: up to 1,000 every 24 hours) or by a direct transfer: it holds 193.78 HBAR, below the ~400 HBAR threshold operator_todo.md B4 names, and the deploy lane refuses below 100 HBAR.
- Host the agent publicly (ROADMAP 2.1) and post the announcement (2.3): the ledger topic 0.0.11711903 holds no earn line, and the Hedera prize needs at least one payment from a third party.
- Approve buying from at least two other teams' x402 agents through POST /buy (ROADMAP 2.3, operator_todo D5): the only spend on the ledger is the agent's own Hedera fee.
- Optional: grant the owner's HBAR allowance, `hcli hbar allowance --amount 200 --spender 0.0.11711769 --owner <owner>`, then set policy.allowance.owner (ROADMAP 2.7).
- Record the video (5 minutes or less for Hedera) showing earn, spend and the DeFi decision.
- Decide whether to enter Built on Hedera at all. Read strictly, 'already exists on Hedera' is not true: nothing of the project was on Hedera before the event. If the iNFT4 or Create3d work was shown at a previous hackathon, say which one in the submission and add it to PREEXISTING.md; the repository does not record it.
- Confirm the event's official opening hour. The first new-work commit caec4b0 is dated 2026-12-03 01:47 UTC (the evening of 2026-12-02 in the team's time zone). If hacking opened later, about 75 commits predate it and need an explanation.
- Re-read the live rules page https://ethglobal.com/events/agenticmarkets/info/details before submitting; it is not mirrored locally and the rules here are from the 2026-12-02 reading recorded in docs/project/plan.md.
- Commit today's working-tree changes as several small commits (one per piece of work, with the Professor Codephreak footer) and push, so the README and PREEXISTING.md corrections are public and the history stays steady. After committing, update the '163 commits' figures in README.md, AI_ATTRIBUTION.md and the track page, or leave them pinned to 8eb251c as written.
- Record the video (2 to 4 minutes, own voice). For this track use the six-shot list at the end of docs/project/TRACK_HEDERA_CONTINUITY.md.
- docs/project/plan.md line 43 still names 'the CCIP drawbridge' as earlier Hedera work. I left the plan untouched because it is kept as committed; decide whether to annotate it.
- Regenerate www/docs with docs/review/build.py if the book should carry the corrected pages (I did not run it, as instructed).

## Needed in other folders

- docs/status/ROADMAP.md:27: the status row says '974.83 HBAR' and next step 'ERC-8004 register (1.3)'. The balance is 193.78 HBAR (mirror node, 2026-12-05 10:50 UTC) and the registration is done (agentId 222).
- docs/status/ROADMAP.md:33: the hbarPAI row names HTS token 0.0.11725983 with symbol hPAI. The current token is 0.0.11740529, symbol hbarPAI; 0.0.11725983 belongs to the first bridge deployment.
- docs/status/ROADMAP.md:152: says policy.json defi.tokenIn is 0.0.11725983; agent/policy.json:26 holds 0.0.11740529.
- docs/status/ROADMAP.md:3: the header still reads 'Updated 2026-12-03 07:30 UTC: about 3 days 9 hours left'.
- operator_todo.md:93: 'Balance now: 974.83 HBAR. That covers A, D and F.' The balance is 193.78 HBAR.
- docs/project/ARCHITECTURE.md:19-22 and :37-38: describes the ERC-6551 account as the treasury with a module allowance (setModuleEthAllowance, NotPermitted / EthAllowanceExceeded) and the DeFi decision as going through the BlockyDevs Agent Kit plugin. The running code pays and spends from 0.0.11711769 under signerd's caps and uses its own swap path (agent/src/defi.ts, signerd /defi/swap).
- README.md:149 (root): lists the Hedera Agent Kit beside the Hiero SDK as technology; agent/package.json has no Agent Kit dependency. Suggest marking it as a reference.
- test/run/: consider adding hedera/scripts/check-deployments.py to the standing test runs and a log under test/logs/2026-12-05/; I did not write outside hedera/.
- test/run/rehearse-testnet-296.sh: re-run it once (it creates a throwaway key and uses anvil port 8548, both outside my limits) to confirm the edited deploy-testnet.sh still passes 8/8 on the --broadcast path.

## Tests last run

- python3 -I hedera/scripts/check-deployments.py gives '84 passed, 0 failed' (live Hedera testnet, read-only)
- python3 -I hedera/scripts/check-deployments.py --quick gives '55 passed, 0 failed'
- python3 -I hedera/scripts/check-deployments.py --deployments (scratch file) (copy of the receipts with eight statements changed) gives '65 passed, 19 failed', exit 1
- VAULT=<scratch dir holding only public address files> hedera/scripts/deploy-testnet.sh gives chain id 296, five addresses reported OCCUPIED, 'preflight done; there is nothing to deploy with these labels', exit 0
- Same with --broadcast gives 'refused: nothing is signed while an address is occupied', exit 1 (no keystore exists in that directory)
- Same with SIGNER=other (an address that deployed nothing) gives five addresses free, exit 0; with --broadcast gives 'missing keystore', exit 1
- Same with HEDERA_RPC_URL=https://base-sepolia-rpc.publicnode.com gives 'not Hedera testnet', exit 1
- python3 -I -m py_compile hedera/agentdeploy.py hedera/agentmint.py hedera/scripts/check-deployments.py gives compiled
- bash -n hedera/scripts/deploy-testnet.sh and hedera/scripts/rehearse-fork.sh gives syntax ok
- python3 -I hedera/agentdeploy.py verify --project contracts/inft4 --contract src/THOT_v1.sol:THOT_v1 --address 0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6 gives 'already exact_match on Sourcify'; same for iNFT_7857 gives 'already match on Sourcify'
- README relative links and images: all resolve
- python3 -I hedera/scripts/check-continuity.py --live: exit 0, 'RESULT: every check passed' (tag holds 2 commits; 163 commits after it; 20 of 20 bridge import files match PROVENANCE.sha256 and DeltaVerse a26e000; baseline 107 of 107 files match origin commits; all cited commits resolve on the correct side of the tag; 12 Hedera entities created after the tag). Log saved to test/logs/2026-12-05/continuity-check.log
- python3 -I hedera/scripts/check-continuity.py (offline) after the final edits: exit 0
- Negative test of the checker from the scratchpad (no repository file touched): a bogus cited hash, a wrong import commit and a too-late tag time produced 15 FAIL lines as expected
- Read-only reads from the Hedera testnet mirror node for account 0.0.11711769, topic 0.0.11711903 (3 messages), token 0.0.11740529 and 9 contracts
- No forge, npm, tsc or anvil run was needed; nothing heavy was run
