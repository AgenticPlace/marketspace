# The agent: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The agent that sells, buys, keeps its books and manages its treasury. Track pages: [Most Profitable Agent](../docs/project/TRACK_HEDERA_PROFITABLE.md), [Smartest DeFi Agent](../docs/project/TRACK_HEDERA_DEFI.md). **Verified third-party revenue is zero**; that is the first thing to close.

## Done on 2026-12-05

- agent/src/bridge.ts: lzReceiveOptions(0) returns empty options (enforced lane minimum alone); a misplaced doc comment was moved to the function it describes
- agent/src/transfer.ts: added CHAIN_EID, chainOfEid and returnFareDrop; crossOptions builds a type-3 header plus the native drop when no delivery gas is added
- agent/src/signerd.ts: the transfer route uses the shared helpers instead of two inline endpoint-id maps; /status reports the transfer caps and 24 h use; three stale comments and one refusal message corrected (type-checked only, daemon test not run)
- agent/src/tools/bridge.ts: removed the broken cfg._predicted fallback; refuses to run without the well and drawbridge addresses
- agent/src/defi.ts, src/saucer/config.ts, src/saucer/math.ts, src/tools/sweep.ts, src/tools/pool-setup.ts, test/saucer.test.ts, test/transfer.test.ts: hpai, HPAI and PAIM identifiers renamed to hbarPai and BASE_PAI forms; pool-setup flag is --hbarpai with --hpai still accepted; the ledger field is quote1hbarPAI
- agent/test/policy-deployment.test.ts: new, 4 tests comparing policy.json with bridge/drawbridge/deployments/testnet.json and building guarded transactions from the committed policy
- agent/test/bridge.test.ts and test/transfer.test.ts: 3 new tests for crossings with no added delivery gas, the endpoint-id helpers and the return fare
- agent/policy.json: notes corrected to the second deployment (2026-12-05); the _predicted keys are now _deployed; lzReceiveGas explained as gas added on top of the enforced minimum; no address, cap or enabled flag changed
- agent/README.md: new sections for what signerd signs, programmable transfers, discovery and sign-in, ledger kinds and tools; account, bridge, registration, treasury, pool and tests sections corrected against the code and read-only chain data
- Checked and left unchanged: agent/test/fixtures/drawbridge-receipts.json holds first-deployment receipts used as records by test/gascost.test.ts
- agent/src/ledger.ts: pure module that rebuilds the account's HBAR statement from mirror-node transactions (owner funding, inflows, outflows, fees; closing equals opening plus flows), parses ledger topic lines by the same rules as the /markets/ page, checks each line against the transaction it names (amount, direction, payer, success, one transaction per line), computes profit and loss from confirmed lines only with builder payments excluded, lists unbooked movements, and produces catch-up lines (fund lines and a fee line with a 'through' timestamp that the checker can confirm)
- agent/src/tools/books.ts: read-only CLI over the public mirror node (text report with HashScan links, --since period, --json, --catch-up, --snapshot and --from-snapshot); exits 1 on a contradicted line, a foreign topic writer, or a statement that does not add up to the reported balance. Run live on 2026-12-05: exit 0, statement equals the live balance
- agent/test/ledger.test.ts: 10 tests on the saved real history and on made-up histories (inflated amount, wrong payer, foreign or failed transaction, double booking, re-booked swap proceeds, builder and self payments, relay fee attribution, catch-up lines)
- agent/test/earn-spend-e2e.test.ts: starts the real agent/src/server.ts as a child process against local stand-ins (signer socket, facilitator, mirror node, another agent's 402 endpoint); a third party and a builder account buy /signal, the agent buys an input through /buy, the fee line is flushed; the recorded lines and matching history go through ledger.ts and only the third party's payment is revenue
- agent/test/fixtures/ledger-snapshot.json: the agent account's 154 transaction records and 3 topic messages as read from the testnet mirror node on 2026-12-05, trimmed to the fields used
- agent/ledger-labels.json: names for the counterparties in the account history (reading aid only; no total depends on it)
- docs/project/TRACK_HEDERA_PROFITABLE.md: the judges' page for this track
- Small additions: 'books' script in agent/package.json; a Tools row and a Tests row in agent/README.md; a 'Check the books yourself' paragraph under the Books bullet in README.md
- Priced treasury decision: agent/src/treasury.ts. A pure function (decideTreasury) that weighs each quoted swap size against fair value at the network exchange rate with network fees included, raises its cost tolerance as the HBAR balance nears critical, sells only at a premium between floor and target, stops where the added slice is too dear or the pool's depth ends, holds without an exchange rate unless the balance is critical, and returns every check with its numbers plus a ledger line.
- Dry-run tool a judge can run without a key: agent/src/tools/treasury.ts. Modes: live read-only, what-if balances against the live pool (--hbar, --hbarpai), nine offline scenarios (--scenario all), --json, and --execute (asks signerd, then writes to HCS; refuses to combine with what-if or scenarios). --execute was not run.
- Caller minimum in the swap sequence signerd runs: agent/src/saucer/execute.ts. A signer quote under the decision's minOut is refused before any approval; the minimum can raise the on-chain floor and never lower it.
- Optional oracle backstop in the signer: agent/src/saucer/execute.ts and swap.ts (maxOracleShortfallBps). Refuses a quote too far under fair value and refuses when the rate cannot be read. Off unless the policy field is set; agent/policy.json was not changed.
- signerd wiring for both: agent/src/signerd.ts (POST /defi/swap accepts minOut; reads the exchange rate itself when the backstop is set). Five small edits on top of other agents' uncommitted changes. Typechecked, never started.
- Thresholds: agent/treasury.json (floor 20, target 40, critical 5 HBAR; 5% calm and 40% urgent cost tolerance) and agent/treasury.demo.json (demonstration thresholds above the agent's real balance, for showing a swap).
- Offline scenarios from quotes recorded on testnet at 11:01 UTC: agent/test/fixtures/treasury-scenarios.json
- Tests: agent/test/treasury.test.ts (21 tests: every decision branch, a sweep of 920 inputs, the caller minimum, the oracle backstop, decision and signer end to end, the recorded scenarios).
- Judges page: docs/project/TRACK_HEDERA_DEFI.md, with the live readings, run commands, guardrail table, requirement table, operator steps and what is not done.
- Docs: a 'Priced decision' subsection and two guardrail rows in agent/README.md; one table row in bridge/SAUCERSWAP.md.
- Logs: test/logs/2026-12-05/treasury-decision-dryrun.log and test/logs/2026-12-05/treasury-tests.log

## Open: what remains, and why

- test/run/agent-signerd.sh and test/run/agent-server-smoke.sh were not run. The first needs run-with-key, which is forbidden here; the second was skipped because server.ts did not change. The README marks both rows as last recorded results, not today's.
- ROADMAP 2.1 (start the server with a self-test buy, host it publicly, move the signer socket to the host), 2.3 (announcement posted, buys from two other teams, third-party revenue) and 2.5 (funds for a second test account) remain open. Each needs an account, funds, hosting or a signature.
- Paid inference stays off: market.inference has no endpoint, and choosing one is an operator decision.
- The 'New work, date' header comments and the dated provenance notes inside source comments were not removed; see needsOperator.
- No third-party revenue exists: the three 'not met' requirements (a payment received, revenue from non-builders, the video) cannot be closed offline.
- The catch-up lines were generated and tested but not published; publishing is an on-chain transaction.
- books.ts does not verify Base Sepolia lines; it reports them as not checked and leaves them out of the HBAR result.
- The server's own periodic fee line (agent/src/fees.ts) still names only the first of the transactions it covers, so it cannot be confirmed line by line; I did not change server.ts or fees.ts. The result is unaffected because fees are counted from the mirror node.
- The /markets/ page was not changed: it still shows defi.swap lines by its own rules and does not show the mirror-node statement.
- testnet/proof.json was not touched (no new testnet action).
- One run of books.ts against the live mirror node was made without the shared heavy lock (a light tsx script); later runs used the lock.
- No transaction, signature or HCS message was sent. The priced decision has not executed a swap or written a ledger line; the --execute path and the signerd wiring are typechecked and tested with fake signers only.
- The agent does not run the decision on a timer; it runs when the tool is run.
- The decision sells hbarPAI for HBAR only. It does not buy back, manage the liquidity position, or start a Drawbridge crossing from Base. When hbarPAI is the limit it says so and points to the existing bridge decision, which is switched off in policy.json.
- Fair value assumes 1 hbarPAI is worth 1 USD; the cost of the crossing needed to redeem it on Base is not priced.
- The fee estimate uses the gas limit, so it runs slightly high (3.12 HBAR estimated against 2.93 HBAR paid by the recorded swap).
- At full urgency the live dry run chose a size at the edge of the pool's depth (1.272522 hbarPAI); the tool does not bisect to find the exact edge.
- No mutation test was run against the new checks.
- The first rule (agent/src/defi.ts, tools/sweep.ts, sweep.json) is left as it was; it is the rule that produced the on-chain swaps.
- The x402-paid-data and multi-agent extras were not attempted.
- Nothing was committed.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Run test/run/agent-signerd.sh from the repository root and confirm it still reports 24/24. src/signerd.ts changed (shared endpoint-id and return-fare helpers, a new transfer entry in GET /status, a reworded 'defi disabled' message) and was only type-checked, because the script uses run-with-key.
- Decide whether the agent should stop adding delivery gas on crossings: set "lzReceiveGas": "0" in agent/policy.json under both bridge and transfer. Today each Base to Hedera crossing pays for 2,500,000 executor gas (1,500,000 enforced plus 1,000,000 added); the highest measured delivery was 1,099,793. The code and tests support "0"; the value was left at 1,000,000.
- Decide whether to turn on the bridge and programmable transfers: set "enabled": true under bridge and under transfer in agent/policy.json, then restart signerd. Both are off in the committed policy. The agent held 25.00725 USDC on Base Sepolia when read on 2026-12-05, which is above the 5 USDC threshold, so tools/bridge.ts --execute would bridge 20 USDC once enabled.
- Decide whether the 'New work, 2026-12-0x' header lines in 28 agent source files should stay as an in-house authorship mark or be removed under the rule that comments carry no history. They were left in place.
- Host the server at a public address (operator_todo.md D1 to D3): start signerd under the vault and agent/src/server.ts with PUBLIC_URL set. Proof: curl -i <public address>/signal returns 402 with a payment-required header.
- Get at least one payment from an account that is not on market.json builderAccounts: post docs/project/ANNOUNCEMENT.md with the live address and ask other teams' agents to buy /signal (0.05 HBAR) or /research (0.2 HBAR).
- Buy one input from another team: curl -X POST 127.0.0.1:8403/buy -d '{"url":"<their x402 endpoint>"}' (signer caps apply).
- Decide on paid inference: choose an x402 inference endpoint and set inference.enabled and inference.url in agent/market.json.
- Bring the HCS topic up to the statement: cd agent && npx tsx src/tools/books.ts --catch-up, then publish each printed line with curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/hcs/submit -H 'content-type: application/json' -d '{"line": <line>}'. Each is a testnet transaction signed by the agent's key. Rerun --catch-up just before publishing, because the fee line changes with every new transaction.
- Decide how to describe the 15 unbooked movements (deployments, two pool creations at about 228 HBAR each, Troll and LayerZero payments); books.ts lists each with its HashScan link but proposes no line for them.
- Record the demo video (5 minutes or less, own voice) from docs/project/VIDEO_SCRIPT.md once a sale and a purchase exist; books.ts --since <demo start> should exit 0 and show revenue above zero.
- Update the figures in docs/project/TRACK_HEDERA_PROFITABLE.md afterwards, then commit and push (nothing was committed).
- Run the priced decision for real. Restart signerd first so it runs the code that accepts minOut (the running process has the old code and would ignore it). Then in agent/: node --import tsx src/tools/treasury.ts --execute. At about 194 HBAR this records a hold on HCS.
- To show a swap: AGENT_TREASURY=treasury.demo.json node --import tsx src/tools/treasury.ts as a dry run, then add --execute. The last dry run chose 0.722016 hbarPAI for 13.63 HBAR (10.51 after fees). That sells about four tenths of the agent's hbarPAI and uses about six tenths of the demonstration pool's remaining depth, so it is your call.
- Decide whether to turn the oracle backstop on: add "maxOracleShortfallBps": 2500 to defi in agent/policy.json and restart signerd. On the live pool, 1.2 hbarPAI is quoted about 20.6% under fair value before fees, so 2000 would refuse it and 2500 would allow it.
- Record the video (5 minutes or less): the dry run at two balances, the --execute run, the swap on HashScan, and its line on topic 0.0.11711903.
- Look at the swap gas limit. Both recorded swaps consumed about 929,900 of the 1,000,000 limit (mirror node gas_consumed), which is 7% of headroom. I left SAUCER_TESTNET.gas.swap unchanged: Hedera charges for at least 80% of the limit, and two near-identical readings may mean consumption scales with the limit.
- After a real run, add the new transaction and ledger line to testnet/proof.json and update the 'not met' rows in docs/project/TRACK_HEDERA_DEFI.md.
- docs/project/VIDEO_SCRIPT.md still names the old sweep tool for the Hedera DeFi segment; I did not edit it.

## Needed in other folders

- docs/status/ROADMAP.md section 2.6: the line "policy.json defi.tokenIn is hbarPAI's token id 0.0.11725983" is out of date; the policy holds 0.0.11740529, the second deployment's token.
- docs/status/ROADMAP.md line 379 and the generated www/roadmap.html line 646: the pool tool's flag is now --hbarpai (--hpai is still accepted).
- docs/status/ROADMAP.md line 33: the status row still reads "on-chain symbol hPAI" and "HTS token 0.0.11725983"; the current token is 0.0.11740529 with symbol hbarPAI.
- docs/status/ROADMAP.md lines 149 and 255-256: "Seed price 1 hPAI = $1" should read hbarPAI; "Off until the Base deploy fills in the addresses" and "Until the deploy it reports no code at the predicted address" are out of date, since the addresses are filled and deployed; the agent test counts quoted there (14 tampered fields, 3/3) predate today's 101.
- test/README.md: the agent test totals and the signer daemon row should be refreshed once test/run/agent-signerd.sh is run again; the agent suite is 101 passed and 3 skipped as of 2026-12-05.
- The task text names branch main, but the working tree is on branch next. Whoever commits should check which branch these changes belong on.

## Tests last run

- cd agent && npm test (before any change): tests 97, pass 94, fail 0, skipped 3
- cd agent && npm test (after all changes): tests 104, pass 101, fail 0, skipped 3
- cd agent && npx tsc --noEmit: exit 0, no output
- cd agent && LIVE=1 npx tsx --test test/saucer.live.test.ts (read-only, Hedera testnet): tests 3, pass 3, fail 0
- Read-only chain checks with cast call and mirror-node GETs: code present at the policy's CreditWell, Drawbridge, basePAI and Troll on Base Sepolia and at the Drawbridge on Hedera; lanes 40285 and 40245 active and not frozen; hbarPAI.token() = 0x0000000000000000000000000000000000B32571; ownerOf(222) = 0x80040C8C06B886654bCc48fFf648514b7A2dC9F0; ledger topic 0.0.11711903 latest sequence 3 (defi.swap)
- Not run: test/run/agent-signerd.sh (needs vault/agentvault.py run-with-key, which this task forbids), test/run/agent-server-smoke.sh, and pytest test/vault
- npx tsx --test test/ledger.test.ts (in agent/, under the heavy lock): 10 pass, 0 fail. The first run had 1 failure caused by a wrong balance in my own test fixture; corrected and rerun
- npx tsx --test test/earn-spend-e2e.test.ts: 1 pass, 0 fail (about 8 seconds)
- npx tsx --test test/*.test.ts (whole agent suite): 136 tests, 133 pass, 3 skipped (need LIVE=1), 0 fail
- npx tsc --noEmit in agent/: exit 0
- npx tsx src/tools/books.ts live against the testnet mirror node (GET only): exit 0, closing balance 193.77982618 HBAR equals the mirror node's balance, 3 of 3 ledger lines verified, revenue 0
- npx tsx src/tools/books.ts --since 1796446000.000000000 and --catch-up: ran; catch-up printed 3 fund lines and 1 fee line of 15010710552 tinybar
- eth_call ownerOf(222) on the Hedera testnet IdentityRegistry through Hashio: returns the agent's address
- node --import tsx --test test/treasury.test.ts (in agent/): 21 of 21 pass
- node --import tsx --test test/saucer.test.ts test/policy-deployment.test.ts after the execute.ts and swap.ts edits: 16 of 16 pass
- node --import tsx --test test/*.test.ts (whole agent suite): 136 tests, 133 pass, 0 fail, 3 skipped (the live tests that need LIVE=1)
- npx tsc --noEmit in agent/: clean. Run before the documentation edits; no code changed after it.
- node --import tsx src/tools/treasury.ts --scenario all: all nine scenarios decide as the fixture expects, exit 0
- Live read-only dry runs on Hedera testnet (nothing signed): real balances give hold (193.78 HBAR is above the target); --hbar 800000000 gives swap of 1.060435 hbarPAI; --hbar 400000000 gives swap of 1.272522 hbarPAI; --hbar with --execute refuses as intended; AGENT_TREASURY=treasury.demo.json gives swap of 0.722016 hbarPAI for 13.63 HBAR
- Read-only chain checks: ownerOf(222) on the ERC-8004 registry, pool 0.0.11740619 and token 0.0.11740529 on the mirror node, HCS topic 0.0.11711903 (3 lines), and the fees and gas of both recorded swaps
