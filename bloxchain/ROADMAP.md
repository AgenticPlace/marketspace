# The governed account (Bloxchain): roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The governed account that is to own the bridge on Base. The bridge was redeployed on 2026-12-05, so the handoff is repeated for the new one.

## Done on 2026-12-05

- bloxchain/base-handoff.ts: added batches w1/w2 (seven ADD_TARGET_TO_WHITELIST actions for the new Drawbridge) and x1/x2 (seven REMOVE_TARGET_FROM_WHITELIST actions for the first bridge 0xEA9a...cA39)
- bloxchain/base-handoff.ts: `prepare` now reads the account and refuses a batch that would be refused on chain (g/r batches on an already-configured account, a target already listed, a target not listed)
- bloxchain/base-handoff.ts: `state` prints the Drawbridge address, owner and delegate and a numbered 'left to do' list; run live read-only, it lists the whitelist batches, the bridge transfer, the optional removal and the handover
- bloxchain/base-handoff.ts: fixed the outLimits/inLimits field order to (limit, window, used, at) as read live; the drill now checks the whitelist first and skips step 5 if the account already owns the bridge; `prepare` prints the real signer nonce (8) instead of the placeholder 0; unknown commands print usage; change-history comments removed from the header
- bloxchain/base-rebind.sh (new, executable): modes fork (anvil on port 8564, batches, state, drill), live (batches signed by agent-8004, sent by K), bridge (Drawbridge.transferOwnership to the account, refuses until the whitelist is complete and agent-8004 is the bridge owner), approve (Base handover approval through live-step8.ts). Syntax-checked and usage path run only; no signing mode was run
- bloxchain/live-step8.ts: CHAIN=sepolia (default) or CHAIN=base selects the network, with a check that the RPC answers for that chain; the Sepolia behaviour and the 'STEP 8 OK' line are unchanged
- bloxchain/overlord-fork.ts: stops with a clear message if the fork's account does not whitelist the new bridge; makes the bridge transfer and one lowerLimits request on the fork if missing; uses the pending request that targets the live bridge; two pre-existing type errors (TS2322 at line 46) fixed
- bloxchain/README.md: status rewritten for 2026-12-05, a file table added, and the type-check command recorded
- bloxchain/DESIGN.md: the Base Sepolia section is split into what was done for the first bridge, the live state of the redeployed bridge with source citations, and steps A to F for what is left
- Confirmed read-only that the redeployed bridge has the same seven owner functions and selectors (git show testnet:bridge/drawbridge/src/drawbridge.sol and cast sig), and that an eth_call of cancelTimeLockExecution(9) from agent-8004 succeeds today

## Open: what remains, and why

- The fork rehearsal of the rebind (bloxchain/base-rebind.sh fork) was not run: it needs agent-8004's EIP-712 signature from the vault, which this task forbids. base-rebind.sh has only been syntax-checked and its usage path run.
- The gas of the w and x batches is not measured. The 4,000,000 limit comes from the first deployment's register batches (3.6M at most for five actions); `submit` prints the real estimate before anything is sent.
- The Base handover meta-approval (base-rebind.sh approve, live-step8.ts with CHAIN=base) is type-checked and its refusal paths were run live read-only, but it has not been rehearsed on a Base fork; the fork mode does not cover it.
- overlord-fork.ts was type-checked but not run against a fork; in today's live state it would stop at its new precondition, because the whitelist does not name the new bridge yet.
- No live step was taken: the whitelist, the bridge transfer, the handover on Base and the handover on Sepolia are all still open and wait on the operator.
- rehearse.ts, live-step4.ts and live-step5.ts were left as they are; they concern Sepolia, which the bridge redeploy does not touch. Their headers still carry 'New work' date notes.
- package.json was not changed: the folder still has no TypeScript compiler of its own (no installs allowed), so the type-check uses the one in agent/node_modules.
- The working tree is on branch next, not main as the task text stated. I did not switch branches; all changes are uncommitted on next.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Order matters: steps A to D below must come before bankon.eth's handover (E, F), because the whitelist batch is signed by the account's owner, which is agent-8004 only until the handover. Run everything from the repository root.
- A. Rehearse on a fork (nothing goes to a live chain; the vault asks for agent-8004's password twice): bloxchain/base-rebind.sh fork. Expect 'OK' after w1 and w2, the new bridge on all seven whitelists in `state`, and the drill ending '0 fail'.
- B. Give the OK to whitelist the new Base bridge, then run: bloxchain/base-rebind.sh live. This sends two meta-transactions signed by agent-8004 and submitted by relayer K, 4,000,000 gas limit each; K holds 0.00989 ETH on Base Sepolia.
- C. Give the OK to hand the new Base bridge to the governed account, then run: bloxchain/base-rebind.sh bridge. This is one transaction from agent-8004: Drawbridge.transferOwnership(0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2) on 0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa. Expect `state` to show owner and endpoint delegate as the account.
- D. Decide whether to tidy the first bridge (optional). If yes: agent-8004 sends cancelTimeLockExecution(9) to 0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2 on Base Sepolia, then run BATCHES="x1 x2" bloxchain/base-rebind.sh live. Request txId 9 names the first bridge 0xEA9a...cA39, became releasable at 2026-12-05 12:19 UTC, and changes nothing on the live bridge. Once the first bridge is off the whitelist, txId 9 can only be cancelled.
- E. Base step 6, bankon.eth authorises from any wallet on Base Sepolia (chain 84532; a direct transaction, or from a smart-account wallet a signed one-call delegation sent by its relayer): to 0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2, data 0x538cdba8 (transferOwnershipRequest()), value 0, gas limit 2,000,000.
- F. Base step 7, immediately after E: give the OK to approve the Base handover, then run: bloxchain/base-rebind.sh approve. Expect 'Base Sepolia: STEP 8 OK'. This meta-approval path was rehearsed on a Sepolia fork only; if it is refused on Base, the fallback rehearsed on a Base fork is transferOwnershipDelayedApproval(<txId>) sent to the account by agent-8004 or bankon.eth 24 hours after E.
- Sepolia steps 7 and 8 are unchanged and still open: bankon.eth sends transferOwnershipRequest() (data 0x538cdba8) to the account on Sepolia, then agent-8004 approves through bloxchain/live-step8.ts.
- Still your decision at submission: whether the third partner slot goes to Uniswap or ParticleCS (ROADMAP 3.5).

## Needed in other folders

- docs/status/ROADMAP.md section 3.5: 'Bloxchain Base steps 3-5' is ticked done, but that was for the first bridge 0xEA9a...cA39. Add open items for the new bridge 0xA3c0...DFaa: the whitelist batches w1/w2 (bloxchain/base-rebind.sh live) and Drawbridge.transferOwnership(account) (bloxchain/base-rebind.sh bridge), both before Base steps 6 and 7. Reword the txId 9 item: it names the first bridge and should be cancelled, not approved.
- operator_todo.md section F (around lines 152-158) and F1 'Open' (line 170): replace 'guard batch / role batch' for Base with the w1/w2 whitelist batch and the bridge transfer, point to bloxchain/DESIGN.md 'What is left on Base Sepolia: exact steps', and say the whitelist must precede bankon.eth's step 6.
- test/run/bloxchain-base-fork.sh and test/run/bloxchain-base-live.sh: both default to batches g1..r5, which base-handoff.ts now refuses on this account. Either point them at bloxchain/base-rebind.sh or change the batch list to ${BATCHES:-w1 w2} (the fork script hardcodes the list).
- test/run/overlord-fork.sh: no code change needed, but its header should say the fork must be taken after the whitelist batches (step B); until then overlord-fork.ts stops with a message.
- bridge/drawbridge/TECHNICAL.md section 13 and the pages www/drawbridge/governance.js and www/overlord/overlord.js: check that the handoff steps they tick account for the new state (whitelist names the first bridge only; the new bridge is owned by agent-8004). I did not read these files in detail.
- bridge/drawbridge/deployments/testnet.json: after step C lands, change the Base 'owner' line from agent-8004 (interim) to the governed account. Record steps B and C in testnet/proof.json when they happen.
- test/README.md: add bloxchain/base-rebind.sh to the list of run scripts, and the fork log once step A has been run.

## Tests last run

- agent/node_modules/.bin/tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --typeRoots agent/node_modules/@types --types node bloxchain/*.ts (from the repository root) => exit 0, no errors. Before my edits the same check gave 2 errors, both TS2322 at overlord-fork.ts(46).
- flock <lock> npx --no-install tsx base-handoff.ts plan => lists g1-g3, r1-r5, w1 (5 actions), w2 (2), x1 (5), x2 (2)
- flock <lock> npx --no-install tsx base-handoff.ts state (read-only, live Base Sepolia) => all seven whitelists show only 0xEA9a...cA39; Drawbridge 0xA3c0...DFaa owner and delegate agent-8004; 'left to do' lists 4 items
- flock <lock> npx --no-install tsx base-handoff.ts prepare g1 <scratch> => refused: 'g1 is for a new account, and this account already has the owner functions registered: use the w batches'
- flock <lock> npx --no-install tsx base-handoff.ts prepare w1 <scratch> and prepare x1 <scratch> (keyless, read-only) => 'prepared w1 (guard, 5 actions)' and 'prepared x1 (guard, 5 actions)'; unsigned.json carried signer nonce 8. Run before the nonce-print fix; scratch files deleted.
- flock <lock> CHAIN=base npx --no-install tsx live-step8.ts prepare <scratch> => refused as expected: 'expected one held handover request, found 0: bankon.eth's transferOwnershipRequest comes first'
- flock <lock> CHAIN=sepolia RPC_URL=https://sepolia.base.org npx --no-install tsx live-step8.ts => refused as expected: 'the RPC answers for chain 84532, not 11155111'
- bash -n bloxchain/base-rebind.sh => syntax ok; bash bloxchain/base-rebind.sh with no mode => usage line, exit 2
- NOT RUN: bloxchain/base-rebind.sh fork, test/run/overlord-fork.sh and the base-handoff.ts drill. They need anvil plus agent-8004's vault signature, which this task forbids.
