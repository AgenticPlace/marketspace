# Hedera, Most Profitable Agent: the judges' page

This page says what the prize asks for, what agent-8004 has today, and how to check every number yourself from public data. It was written on 2026-12-05 at 11:10 UTC. The figures below were read from the Hedera testnet mirror node at that time.

## The short answer

The agent has its own Hedera account, a public ledger on a Hedera Consensus Service topic, a working shop that sells over x402, a working wallet that buys over x402, and a tool that recomputes its books from the mirror node alone.

**It has no revenue yet.** No third party has paid it, because the server is not hosted at a public address yet. The owner has funded it with 998.96 HBAR, and it has spent 805.19 HBAR of that on network fees, contract deployments, bridge fees and its SaucerSwap pool. We state this plainly because the prize is for the healthiest books, and books are only healthy when they say what happened.

What remains is listed under "What the operator still has to do". Each step needs a host, a signature or another team, so none of it could be done from the repository.

## Where to look

| What | Where |
|---|---|
| The agent's account | [0.0.11711769](https://hashscan.io/testnet/account/0.0.11711769) on Hedera testnet |
| The agent's ledger | topic [0.0.11711903](https://hashscan.io/testnet/topic/0.0.11711903); only the agent's key can write to it, and it has no admin key, so nobody can delete it |
| On-chain identity | ERC-8004 agentId 222 in the IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` on Hedera testnet. `ownerOf(222)` returns the agent's address `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` (read through the Hashio relay on 2026-12-05) |
| The shop and the wallet | [`agent/src/server.ts`](../../agent/src/server.ts) |
| The key holder and its limits | [`agent/src/signerd.ts`](../../agent/src/signerd.ts), [`agent/policy.json`](../../agent/policy.json) |
| The books, recomputed | [`agent/src/ledger.ts`](../../agent/src/ledger.ts), [`agent/src/tools/books.ts`](../../agent/src/tools/books.ts) |

## Check the books yourself

You need Node 22 and the repository. Nothing is signed and nothing is written; the tool sends GET requests to the public mirror node and nothing else.

```bash
cd agent && pnpm install
npx tsx src/tools/books.ts                                  # the whole history
npx tsx src/tools/books.ts --since 1796446000.000000000     # a period, for example the demo period
npx tsx src/tools/books.ts --json                           # the same as JSON
```

The tool does three things.

1. **It builds the account statement from the mirror node only.** It reads every transaction of the account and sorts each movement of HBAR into owner funding (HBAR that came from one of the builder's accounts), money received from anyone else, money sent to others, and network fees. The four add up to the closing balance, and the tool compares that with the balance the mirror node reports. This part does not depend on anything the agent wrote.
2. **It checks every ledger line against the transaction the line names.** An `earn` line is confirmed only when its transaction succeeded, the account received exactly the stated amount, and the stated payer is on the sending side. A `spend` line is confirmed the same way in the other direction. A transaction can back one line only, so the proceeds of a swap cannot be booked again as revenue.
3. **It computes profit and loss from confirmed lines only.** Revenue is the sum of confirmed `earn` lines whose payer is not a builder account. Network fees are taken from the mirror node, never from the agent's own fee lines. A line that contradicts its transaction is reported as a mismatch, is not counted, and makes the tool exit with code 1.

Every line of the output carries a HashScan link.

### What counts as revenue

- The payer must not be on the builder list in [`agent/market.json`](../../agent/market.json) under `builderAccounts`. That list holds the operator's testnet account `0.0.11597507`, the bankon.eth account `0.0.11711689` and its two EVM addresses. A payment from any of them is booked as kind `test` by the server ([`agent/src/books.ts`](../../agent/src/books.ts)), shown as a test by the `/markets/` page, and counted as owner funding by the statement.
- A payment from the agent to itself is a test as well. The signer also refuses to pay the agent's own account in the first place ([`agent/src/signerd.ts`](../../agent/src/signerd.ts) line 88).
- Owner funding, draws from the owner's allowance (kind `fund`), swap proceeds and bridge crossings are never revenue.

One limit is worth stating. The tool knows a builder account only by that list. If you doubt a payer, open it on HashScan and look at who created and funded it.

## The books today

Read on 2026-12-05 at 11:05 UTC with `npx tsx src/tools/books.ts`. The same history is saved in [`agent/test/fixtures/ledger-snapshot.json`](../../agent/test/fixtures/ledger-snapshot.json) and the test suite checks these figures against it.

| Statement of account 0.0.11711769, 2026-12-03 09:27 UTC to 2026-12-05 06:30 UTC | HBAR |
|---|---|
| Opening balance | 0 |
| Owner funding, three deposits from the operator's account 0.0.11597507 | + 998.96496637 |
| Received from others (all of it from SaucerSwap's WHBAR contract: two swaps and one withdrawal of liquidity) | + 35.55520760 |
| Sent to others | − 690.22486234 |
| Network fees, 83 transactions | − 150.51548545 |
| Closing balance, equal to the balance on the mirror node | 193.77982618 |

The largest amounts sent to others are 456.33 HBAR to the SaucerSwap V2 factory for creating two pools (the second after the bridge was redeployed), 143.33 HBAR to the bridge's Troll contracts, and 57.70 HBAR of liquidity through the WHBAR contract. The tool lists every one with its HashScan link.

| Profit and loss | HBAR |
|---|---|
| Revenue from other parties | 0 |
| Inputs bought over x402 | 0 |
| Network fees | − 150.51548545 |
| Operating result | − 150.51548545 |
| Change in balance apart from owner funding | − 805.18514019 |

The ledger topic holds three lines, and all three are confirmed by their transactions:

| # | Line | Check |
|---|---|---|
| 1 | spend, 0.40837993 HBAR, the fee for creating the topic | equals the fee charged |
| 2 | swap of hbarPAI for HBAR on SaucerSwap, decided by the floor rule | 5.83643777 HBAR received |
| 3 | swap of hbarPAI for HBAR on SaucerSwap, decided by the floor rule | 6.58513342 HBAR received |

The ledger is incomplete, and the tool says so. The three owner deposits have no `fund` line, 150.11 HBAR of fees are not yet booked on the topic, and 15 movements to other parties (deployments, pool creation, bridge crossings) are named by no line. These transactions were sent by the operator with the agent's key before the server ran, so the server never booked them. The statement above includes them all the same, because it is built from the account history and not from the topic.

## The requirements

| Requirement | State | Evidence |
|---|---|---|
| The agent has its own Hedera account | Met | Account `0.0.11711769`, key held in the vault and used only by `signerd` |
| It receives at least one payment for work done | **Not met** | No payment has arrived. The earn path is built and tested: `agent/src/server.ts` lines 201 to 213 book each settled x402 payment, and `agent/test/earn-spend-e2e.test.ts` runs the real server through a sale |
| It pays for at least one of its own inputs | Partly met | It pays its own network fees (150.52 HBAR so far) and LayerZero messaging fees. It has not yet bought an input over x402. The spend path is built and tested: `agent/src/server.ts` lines 227 to 245, the same end-to-end test, and the signer's caps in `agent/test/guard.test.ts` |
| A revenue and cost ledger covers the demo period, with every transaction viewable on HashScan | Partly met | The topic exists and its three lines are confirmed. The full statement with a HashScan link per transaction comes from `books.ts`. The topic itself does not yet cover the deposits and most fees; `books.ts --catch-up` prints the lines that close that gap, for the operator to publish |
| Revenue comes from counterparties other than the builder | **Not met** | Revenue is zero. The rule that keeps builder payments out is enforced in three places: the server's booking, the `/markets/` page, and `ledger.ts` |
| Public repository whose README covers setup, architecture and the economic model | Met | [README.md](../../README.md), sections "Economic model" and "Build and test"; [agent/README.md](../../agent/README.md) |
| Demo video of five minutes or less showing the agent earning and spending | **Not met** | Not recorded. Script: [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md). It can only be recorded once the agent has earned and spent |

### What the prize says it wants

| Wanted | State | Evidence |
|---|---|---|
| Earn from real counterparties | Not yet | As above |
| Pay for its own inference, data and compute | Partly | Fees are paid and counted. Paid inference is built as a purchase through the same buy path, and is switched off in `agent/market.json` until an x402 inference endpoint is chosen |
| Keep running without the builder topping it up | Built, not yet shown live | Prices rise by 50% under 20 HBAR and discretionary buying pauses under 5 HBAR (`agent/src/pricing.ts`). Under an HBAR floor the agent swaps hbarPAI for HBAR on SaucerSwap, which it has done twice on testnet (ledger lines 2 and 3). Any draw from the owner's allowance is booked as `fund`, never as revenue |

### Extra points

| Extra | State | Evidence |
|---|---|---|
| Running on mainnet with real revenue | Not met | Testnet only |
| Earning from other teams' agents | Not met | No payment yet |
| Publishing the ledger on HCS | Met | Topic `0.0.11711903` |
| Discoverable through UCP or a directory | Built, not yet reachable | `GET /.well-known/ucp` (`agent/src/ucp.ts`, `agent/test/ucp.test.ts`), the A2A agent card and x402 Bazaar discovery are served by the server; they become reachable when the server is hosted |
| On-chain identity through ERC-8004 or HCS-14 | Met | ERC-8004 agentId 222 on Hedera testnet, owner read on chain as above |

## How the agent earns and spends

**Earning.** `GET /signal` and `GET /research` answer with HTTP 402 and x402 terms in HBAR on Hedera or USDC on Base Sepolia. The same two products are sold through MCP (`POST /mcp`) and A2A (`POST /a2a`). When a payment settles, the server writes one line to the topic with the amount the buyer signed, the payer, the settlement transaction and the price mode. If the payer is a builder account, the line's kind is `test`.

**Spending.** `POST /buy` on the loopback admin port pays another agent's x402 endpoint. The server holds no key: it relays the 402 terms to `signerd`, which decodes the transfer, checks it against the caps in `agent/policy.json` and only then signs. A settled purchase is written to the topic as a `spend` line with the payee and the transaction. The agent's own fees for writing to the topic are read from the mirror node and booked as batched `spend` lines with the resource `hedera:fees`.

**Adapting.** The agent reads its own balance from the mirror node. Selling never stops, prices rise when the balance is low, and buying pauses when it is very low.

## Tests

Run from `agent/`. All are offline.

| Test | What it shows | Result on 2026-12-05 |
|---|---|---|
| `npx tsx --test test/ledger.test.ts` | The saved real history adds up to the reported balance; the three real lines are confirmed; inflated amounts, wrong payers, failed or foreign transactions, double booking and re-booked swap proceeds are all rejected; builder payments are tests; the catch-up lines, once on the topic, check out | 10 pass |
| `npx tsx --test test/earn-spend-e2e.test.ts` | The real server sells `/signal` to a third party and to a builder account, buys an input through `/buy` and flushes its fee line; the recorded lines and the matching account history give the third party's payment as the only revenue | 1 pass |
| `npx tsx --test test/books.test.ts` | The server's rule and the `/markets/` page's rule for builder payments agree | 3 pass |
| `npm test` | The whole agent suite | 133 pass, 3 skipped (the three need `LIVE=1`), 0 fail |
| `npm run typecheck` | | clean |

## What the operator still has to do

These are in the order that makes the claim true. Steps 1 to 4 are sections D1 to D5 of [operator_todo.md](../../operator_todo.md).

1. **Host the server at a public address.** Start `signerd` under the vault and `agent/src/server.ts` on the host, with `PUBLIC_URL` set to the public address. Proof: `curl -i <public address>/signal` returns `402` with a `payment-required` header.
2. **Get paid by someone else.** Post [ANNOUNCEMENT.md](ANNOUNCEMENT.md) with the live address in the ETHGlobal channels, and ask other teams' agents to buy `/signal` (0.05 HBAR) or `/research` (0.2 HBAR). A payment from any account on the builder list will not count, and the tool will show it as a test.
3. **Buy an input from another team.** `curl -X POST 127.0.0.1:8403/buy -d '{"url":"<their x402 endpoint>"}'`. The signer's caps apply. This writes a `spend` line.
4. **Decide on paid inference.** Choose an x402 inference endpoint and set `inference.enabled` and `inference.url` in `agent/market.json`. Each research note then pays for its own analysis, and the cost is a `spend` line.
5. **Bring the topic up to the statement.** Run `npx tsx src/tools/books.ts --catch-up`. Today it prints four lines: three `fund` lines for the owner's deposits and one fee line for 150.10710552 HBAR that carries a `through` timestamp. Run it again just before publishing, because every new transaction changes the fee line. Publish each printed line through the signer; each one is a transaction on testnet signed with the agent's key and costs a fraction of a cent in HBAR:

   ```bash
   curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/hcs/submit \
     -H 'content-type: application/json' -d '{"line": <one printed line>}'
   ```

   Afterwards `books.ts` confirms the fee line by itself: the fees booked on the topic must equal the fees the account paid up to that timestamp. The 15 movements to other parties are not proposed as lines, because their purpose (a deployment, a pool, a crossing) is the operator's to state.
6. **Run the check and record the video.** `npx tsx src/tools/books.ts --since <start of the demo period>` must exit with code 0 and show revenue above zero with at least one payer. Then record the video from [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md), showing one sale, one purchase, the two lines on HashScan and this tool's output.
7. **Update this page** with the new figures. Until steps 1 to 3 are done, the three "Not met" rows above stand.

## Known limits

- Base Sepolia lines are not checked by `books.ts`. It reports them as not checked and leaves them out of the HBAR result. Check them on the Base explorer.
- A fee line written by the server covers several ledger writes and names only the first, so the tool cannot confirm it line by line. This does not affect the result, because fees are counted from the mirror node.
- For a transaction sent through the JSON-RPC relay, the mirror node names the relay as payer. The tool treats the sender's loss, up to the charged fee, as the fee, and the rest as money sent to the other party.
- The pool the agent swaps in is its own and small. The two swaps show that the floor rule works; they are not market income, and the books do not count them as revenue.
- The tokens the account holds (1.696697 hbarPAI and two SaucerSwap liquidity position NFTs) are not valued in the statement, which is in HBAR only.
