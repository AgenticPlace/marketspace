# The /markets/ page: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The public page that shows the agent, its products and its books.

## Done on 2026-12-05

- markets/app.js: `defi.swap` lines are read as ledger lines (kind defi, amount shown as hbarPAI in and least HBAR out, counted apart); decision lines show their action and reason instead of '+0 ℏ'
- markets/app.js: Hedera payment ids are resolved to a consensus timestamp on the mirror node (four lookups at a time, each id asked once) before linking to HashScan; HCS message links use the message's consensus timestamp
- markets/app.js: per-chain explorer links (HashScan contract, token, account, transaction; EVM explorers address, tx); the contracts table reads code on any configured network; a config naming an unknown network is reported on the page instead of throwing; Base counterparties link to the Base explorer
- markets/app.js: summary wording fixed (singular and plural), a 'DeFi lines' total row added, config-loaded line shows the contract count and how many are not yet deployed; `start`, `amountOf` and `consensusOf` exported for tests
- markets/config.json: bridge `fromBlock` set to the second deployment's Drawbridge deploy blocks (Base 67638890, Hedera 43950535) and notes dated 2026-12-05; stale notes on agenticplace.eth, the agent name and Create3d corrected; duplicate `hashscan` key removed
- markets/config.json: 14 rows added to contracts (Drawbridge, hbarPAI minting contract, hbarPAI HTS token 0.0.11740529, Troll, Treasury, SaucerSwap pool on Hedera; Create3d, Drawbridge, basePAI, CreditWell, Troll, Treasury, swapPAI on Base; AgentHolderFeeHook as TODO). Every deployed address was checked for code on chain and is in testnet/proof.json
- markets/index.html: nav reduced to a relative `../` home link, canonical and og:url removed, hero and 'How it works' text rewritten to match what is on chain and which endpoints are read
- markets/style.css: one rule for defi and decision rows
- markets/README.md: rewritten: where the page is served and that it is not uploaded yet, what is true on chain on 2026-12-05, all five endpoints, explorer link forms, all ledger kinds, crossings scan window, tests, upload checklist; retired name DrawbridgeV2 removed
- markets/test/markets.test.cjs: new offline test file with no dependencies, 8 tests: config against bridge/drawbridge/deployments/testnet.json and testnet/proof.json, no retired names, relative links only, defi and decision lines, transaction id lookup, the whole page rendered into a test document, unknown network handling

## Open: what remains, and why

- The page is not uploaded; that needs the operator's approval and I did not check whether any live URL answers.
- No hook pool is shown, because the Uniswap v4 hook is not deployed on any network (uniswap/README.md). The contracts table has a 'not yet deployed' row for it.
- ROADMAP section 3.4 itself is not edited: docs/status/ is outside markets/. The exact changes are listed in needsElsewhere.
- The crossings view reads at most the newest 200,000 blocks per chain (between four and five days at two-second blocks), so older crossings will leave the list. I left the default and documented the `maxChunks` setting in the README rather than raise the number of requests to Hashio.
- Whether HashScan also accepts a transaction id in its /transaction/ path was not tested (it is a single-page app, so a curl cannot tell). The page avoids the question by linking by consensus timestamp, the form the repo's README already uses.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Decide where the page is served. The agent's ENS record `agent-endpoint[web]` (read live on Sepolia) and `www/index.html` (`../markets/`) both assume https://agenticplace.pythai.net/markets/ beside /marketspace/. If it goes to /marketspace/markets/ instead, the ENS record must be rewritten with `ens/scripts/agentens.sh records`, which is a signed Sepolia transaction, and the `www/index.html` link changed to `markets/`.
- Approve and run the upload of exactly four files (index.html, app.js, style.css, config.json) to public_html/markets/ with hpanel.py, following the checklist in markets/README.md: record sha256 locally, upload, compare each live file's sha256, then open the live page and check the console.
- Choose the chain for the Uniswap v4 hook and deploy it (uniswap/README.md line 82). Until then the page truthfully shows AgentHolderFeeHook as not yet deployed and there is no hook pool to show. After deployment, put the hook address and its network in markets/config.json.
- Commit the markets/ changes; they are uncommitted in the working tree, which is on branch `next`.

## Needed in other folders

- docs/status/ROADMAP.md section 3.4, first item: stale. agentId 222, tokenId 1 and the TBA are filled; the only TODO left in markets/config.json is the undeployed Uniswap hook. Record the 2026-12-05 Chrome check under the /marketspace/ prefix and the tests in markets/test/markets.test.cjs.
- docs/status/ROADMAP.md section 3.4, third item: the page now shows the ENS name and records, the ledger lines including defi, the balance and the contract links. Only the hook pool is missing, because the hook is not deployed. Split that part off so the rest can be ticked.
- docs/status/ROADMAP.md line 37 (status table row for the `/markets/` page): update to say the bridge stack and pool are listed, defi lines are read, and it was checked in Chrome on 2026-12-05; the upload is still open.
- operator_todo.md line 199: 'Upload /markets/ once A1 and A2 have filled markets/config.json' is stale; the config is filled. Line 201's file list is still right (four files).
- agent/test/markets-crossings.test.ts line asserting the string 'no kind earn|test|spend|bridge|fund|decision': if the page's message is later changed to mention defi, this assertion must change with it. A defi.swap case could also be added there; markets/test/markets.test.cjs already covers it.
- www/sitemap.xml has no entry for the markets page; add one once the served URL is decided (docs/review/seo.py generates it).
- For information only, no change possible: ledger message 2 on topic 0.0.11711903 carries the old unit name 'hPAI' inside its on-chain reason text. The page shows chain text as written.

## Tests last run

- node --check markets/app.js && node --check markets/test/markets.test.cjs: both pass with no output
- python3 -c "import json;json.load(open('markets/config.json'))": config json ok
- node --test markets/test/markets.test.cjs: tests 8, pass 8, fail 0
- (in agent/) node --import tsx --test test/markets-crossings.test.ts test/books.test.ts: tests 6, pass 6, fail 0 (run after the app.js and config.json changes)
- node live.cjs (scratchpad script that loads markets/app.js and runs its readers against the public endpoints, read-only): agenticplace.eth registered; agent-8004.agenticplace.eth addr, agent-context, three endpoints and ENSIP-25 = 1; code present at all Hedera, Base and Sepolia addresses; no code on 0G; one landed crossing from Base (5 PAI) and one from Hedera (1 PAI), 0 ranges missed
- curl POST eth_blockNumber with an Origin header to the four RPCs and a GET to the mirror node: all five answered access-control-allow-origin: *
- Chrome at http://127.0.0.1:8791/marketspace/markets/ (python3 -m http.server over a symlink, since stopped): config loaded, 1 agent, 23 contracts, 1 not yet deployed; no row left pending; payment links hashscan.io/testnet/transaction/1796450140.100673104, 1796446224.599147557 and 1796291005.689578104; nav link resolves to /marketspace/; no horizontal scroll; console held only warnings from a browser extension
