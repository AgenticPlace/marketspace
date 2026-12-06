# Uniswap: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The Uniswap track: the v4 agent-holder fee hook in `hook/`. The second integration, swapPAI, lives in `bridge/drawbridge`. Prize requirements one by one: [TRACK_UNISWAP.md](../docs/project/TRACK_UNISWAP.md).

## Done on 2026-12-05

- uniswap/hook/test/HolderSwapRouter.t.sol: new, 14 tests of the router alone (both directions, caller pays and receives, router keeps nothing, deadline, zero amount, native-currency pool refused, minimum output, missing approval, unlockCallback caller, partial fill at the price limit, a reentering token that is refused and sees msgSender() equal to the caller, one fuzz test)
- uniswap/hook/test/AgentHolderFeeHookLookups.t.sol: new, 28 tests of the hook's lookups and account check (holder token that reverts, has no code, returns too little, returns too much, burns its gas with the cost shown capped; trusted router without msgSender(), returning more than an address, or lying; zero, one and three trusted routers; THOT unset; account path unset; accounts for a THOT, another salt, another chain id, another registry, copied bytecode, an unminted token; zero holder fee; equal fees; maximum base fee; holder status read at each swap; wrong address flags; one fuzz test)
- uniswap/hook/logs/2026-12-05-forge-test.log: new, the output of the three test runs (66 passed)
- uniswap/hook/README.md: status, test table, dependencies section, fork rehearsal, deployment steps, risks and the tested section brought in line with the code; the wrong treasury-sweep claim removed; the stale 'Verification so far' section removed
- uniswap/README.md: rewritten around the two integrations (v4 hook not deployed, swapPAI on Uniswap v3 live on Base Sepolia), with corrected line references, the swapPAI section, which pool the treasury uses, layout and checklist
- uniswap/hook/foundry.toml: header comment corrected (dependencies are fetched by fetch-deps.sh; run one test file at a time); no setting changed
- Checked and left unchanged: uniswap/hook/src/AgentHolderFeeHook.sol, uniswap/hook/src/HolderSwapRouter.sol, uniswap/hook/script/*.sol, uniswap/hook/test/AgentHolderFeeHook.t.sol; every line citation in the READMEs to v4-core, v4-periphery, uniswap-hooks and contracts/inft4 was read and matches
- uniswap/hook/script/rehearsal/DryRun.s.sol (new): runs the three operator scripts unchanged by delegatecall in one forge script simulation, asserts hook flags, PoolManager, trusted router and the fee in the PoolManager Swap event for a non-holder and a holder swap; refuses to run with --broadcast
- uniswap/hook/script/rehearsal/dry-run.sh (new): runs the dry run for sepolia, base-sepolia and unichain-sepolia, with optional HEAVY_LOCK, and prints a summary per chain
- uniswap/hook/logs/2026-12-05-dry-run.log (new): output of the three-chain dry run, 3 passed
- docs/project/TRACK_UNISWAP.md (new): the judges page for the track
- FEEDBACK.md (edited): draft label removed, status corrected, v3 feedback and agent-builder section added, suggestions 6 to 8 added, form answers prepared
- uniswap/README.md (edited): swap_pai.sol line references corrected for this branch, note on which source is deployed, dry-run row and link to the judges page
- uniswap/hook/README.md (edited): new section on the three-chain dry run; the sentence saying Base Sepolia was not rehearsed replaced
- README.md (edited, one line): hook status row changed from 24/24 to 66 tests plus the dry run, with a link to the judges page

## Open: what remains, and why

- The hook is not deployed and no pool or swap exists on any chain: this needs the operator's chain decision, a holder token on that chain, and signed transactions.
- The fork rehearsal (test/run/hook-fork.sh) was not re-run today; it lives outside my folder, starts anvil and uses a live RPC. The contracts and scripts it exercises are unchanged since its 12/12 runs on 2026-12-03.
- No mutation run was made against the new tests; they were only confirmed to pass.
- Universal Router and PositionManager as trusted routers remain untested and unlisted: their testnet addresses are not in the local mirror and have not been checked on chain.
- The two new test files and the existing one each carry their own copy of the small deploy and fee-reading helpers; I did not refactor the existing passing test file to share them.
- The 'about 420 MB' size of lib/ in the hook README is carried over from fetch-deps.sh and was not re-measured.
- The hook is not deployed on any chain; no real holder or non-holder swap exists.
- The feedback form is not submitted.
- www/pai.html and www/pai.js were read and left unchanged; pai.js does not call Uniswap (the quoter and swapPAI calls are in www/drawbridge/drawbridge-cross.js).
- The dry run leaves the ERC-6551 account path and THOT unset, and uses a stand-in holder token and test pool tokens; those paths are covered only by the unit tests.
- www/roadmap.html still shows the hook as 24/24; I did not edit the site pages.
- uniswap/README.md still says the Base Sepolia USDC/WETH pools hold little; the pool the swaps used held about 24,555 USDC and 7.276 WETH when read. I left that sentence, which another agent wrote, and gave the figures on the judges page.
- Nothing was committed, as instructed.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Decide the hook chain: Unichain Sepolia or Sepolia (roadmap 3.2, operator_todo.md section E). Both are funded and rehearsed 12/12.
- On the chosen chain, provide the holder token the hook will read: deploy iNFT_7857 (and optionally THOT, the ERC-6551 registry and the iNFTAccount implementation) there, or approve a stand-in ERC-721 that is labelled as a stand-in. The addresses must be final before the salt is mined.
- Then approve the broadcasts, in this order, from uniswap/hook: INFT=<addr> [THOT=<addr>] [ACCOUNT_REGISTRY=<addr> ACCOUNT_IMPLEMENTATION=<addr>] forge script script/DeployAgentHolderFeeHook.s.sol --rpc-url <rpc> --account <keystore> --broadcast; then HOOK=<addr> ROUTER=<addr> forge script script/PoolAndSwap.s.sol:CreatePool ... --broadcast; then script/PoolAndSwap.s.sol:Swap twice with TOKEN0 and TOKEN1 set, once from a non-holder and once from a holder. Check that the hook address's low 14 bits are 0x1080 and verify the source.
- Submit the Uniswap feedback form at developers.uniswap.org/hackathon-feedback with the FEEDBACK.md link, after FEEDBACK.md is marked final.
- Commit, merge to main and push: until then the public FEEDBACK.md on origin/main is the old draft and TRACK_UNISWAP.md is not public.
- Submit the form at https://developers.uniswap.org/hackathon-feedback with the link https://github.com/AgenticPlace/marketspace/blob/main/FEEDBACK.md. Factual answers are in FEEDBACK.md, section 'Answers prepared for the feedback form'; name, email, Telegram handle, the two ratings and the follow-up choice are the operator's.
- Optional, and the only step that makes the v4 integration live: choose the hook's chain (the dry run passes on Sepolia, Base Sepolia and Unichain Sepolia), have a holder token on it, then in uniswap/hook run: INFT=0x... forge script script/DeployAgentHolderFeeHook.s.sol --rpc-url <rpc> --account <keystore> --broadcast; then HOOK=.. ROUTER=.. forge script script/PoolAndSwap.s.sol:CreatePool ... --broadcast; then HOOK=.. ROUTER=.. TOKEN0=.. TOKEN1=.. forge script script/PoolAndSwap.s.sol:Swap ... --broadcast once as a holder and once as a non-holder. Forge estimated about 6.46 million gas in total on Base Sepolia. Record the transactions in testnet/proof.json and replace the 'not deployed' statements.
- Decide whether the swapPAI source mismatch matters for judging: the live contract was compiled from commit 9d23de0 (solmate transfers), while main and next hold a later text with the same Uniswap calls and the in-house Coin library. Both readmes now say so; deployments/testnet.json still gives sourceLine src/swap_pai.sol:45, which matches neither text (44 in both), and I did not edit that file.

## Needed in other folders

- FEEDBACK.md (repo root): the banner still says draft and 'passes 24/24'; update to 66 tests in three files and add the two fork rehearsals. It also still needs the on-chain findings once the hook is deployed (roadmap 3.2).
- README.md lines 207 and 122: 'passes 24/24' should read 66 tests in three files; line 122 describes uniswap/ as 'v4 hook on OpenZeppelin BaseHook, treasury sweep', which contradicts line 55 of the same file (the treasury does not route through the v4 pool) and omits swapPAI.
- docs/status/ROADMAP.md lines 36 and 84: the hook test count is 24/24; it is now 66 (24 + 14 + 28), log uniswap/hook/logs/2026-12-05-forge-test.log.
- docs/project/PRIZES.md line 182 and docs/project/plan.md lines 57 and 105: they still describe the agent's treasury sweeping through the v4 pool via BonaFideGateHook; the built hook is AgentHolderFeeHook and the treasury swaps on SaucerSwap.
- test/run/hook-fork.sh: it accepts only sepolia and unichain-sepolia; if Base Sepolia is ever chosen for the hook, a base-sepolia case is needed (PoolManager 0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408, StateView 0x571291b572ed32ce6751a2Cb2486EbEe8DEfB9B4, both already in uniswap/hook/README.md).
- bridge/drawbridge/TECHNICAL.md line 163: it gives swapPAI's salt as 'agenticplace/drawbridge/swappai/v1' next to the current address 0x88695F29...; deployments/testnet.json records the salt for that address as 'agenticplace/bridge/swappai/v2'. One of the two is stale.

## Tests last run

- cd uniswap/hook && FOUNDRY_SPARSE_MODE=true forge test --match-path "test/AgentHolderFeeHook.t.sol" : Suite result: ok. 24 passed; 0 failed; 0 skipped
- cd uniswap/hook && FOUNDRY_SPARSE_MODE=true forge test --match-path "test/HolderSwapRouter.t.sol" : Suite result: ok. 14 passed; 0 failed; 0 skipped
- cd uniswap/hook && FOUNDRY_SPARSE_MODE=true forge test --match-path "test/AgentHolderFeeHookLookups.t.sol" : Suite result: ok. 28 passed; 0 failed; 0 skipped
- cast call 0x88695F29e3A56F38411C27b1a9b03eC9C6854797 router()/weth()/well()/treasury()/usdc()/pai() --rpc-url https://sepolia.base.org (read-only): code present; router 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4, weth 0x4200000000000000000000000000000000000006, well 0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979, treasury 0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3
- Not run: test/run/hook-fork.sh (it starts anvil and needs a live RPC; its 12/12 results from 2026-12-03 are cited from the existing logs, not re-run)
- forge test --match-path test/AgentHolderFeeHook.t.sol (sparse mode, under the shared lock): 24 passed, 0 failed
- forge test --match-path test/HolderSwapRouter.t.sol: 14 passed, 0 failed
- forge test --match-path test/AgentHolderFeeHookLookups.t.sol: 28 passed, 0 failed
- script/rehearsal/dry-run.sh (forge script DryRun.s.sol, no broadcast, simulated as agent-8004 0x80040C8C06B886654bCc48fFf648514b7A2dC9F0): Sepolia PASS, Base Sepolia PASS, Unichain Sepolia PASS; fees 1618 and 618 pips on each
- Read-only cast calls on Base Sepolia: swapPAI code present; router, weth, well, treasury, pai, usdc read; SwapRouter02 and QuoterV2 return the same factory 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24; receipts of both live swaps status 1 with a v3 Swap event; pool fee 3000 and balances read
- Sourcify read for swapPAI: creation and runtime match; the served swap_pai.sol is byte-identical to the file at commit 9d23de0
- Relative-link check over TRACK_UNISWAP.md, FEEDBACK.md, uniswap/README.md and uniswap/hook/README.md: none broken; bash -n on dry-run.sh passes
- Not run: bridge/drawbridge/test/swapPAI.fork.t.sol (cited from test/logs/2026-12-05/bridge-audit.log, 13 passed); test/run/hook-fork.sh (the anvil rehearsal of 2026-12-03)

## 2026-12-06: the hook goes live on Unichain Sepolia
- Deployed by agent-8004: AgentPass (stand-in holder token), HolderSwapRouter, AgentHolderFeeHook, a pool of two test tokens, liquidity, and two swaps (0.1618% then 0.0618% after minting a pass). Record: `hook/deployments/1301.json`.
- A page to try it: `www/uniswap.html`.
- Still open: a deployment on a chain that has iNFT_7857 itself; an audit.
