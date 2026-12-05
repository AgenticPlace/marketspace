# The AgenticPlace agent runtime

An agent that earns by selling over x402 (HBAR on Hedera, or USDC on Base Sepolia), pays other agents over x402 on either rail, and keeps its books on a Hedera Consensus Service topic. **The process that decides never holds a key.** This is the design mindX's AuthorAgent uses: it asks a loopback service to sign and never sees the key.

```
   other agents ──HTTP 402/x402──►  agent/src/server.ts   (keyless: sells, buys, books)
                                        │ Unix sockets, owner-only (0600), no TCP
                ┌───────────────────────┴───────────────────────┐
                ▼                                               ▼
   agent/src/signerd.ts  (Hedera: x402 payments, HCS)    vault/signd.py  (EIP-191 provenance)
   key from the BANKON vault over an inherited pipe;     decrypts per request and locks again;
   spend policy enforced here (agent/policy.json)        signs only "AgenticPlace <agent> …"
                └──────────────── BANKON vault (bankon-vault/store) ───────┘
```

| Piece | Holds the key? | Job |
|---|---|---|
| `src/server.ts` | no | Sells `GET /signal` and `GET /research` (x402 `exact`) on two rails: HBAR on Hedera (Blocky402) and USDC on Base Sepolia (x402.org); see `src/rails.ts`. Buys through `POST /buy {url}`, on 127.0.0.1 only. Books every earn and spend on HCS |
| `src/signerd.ts` | **yes** (memory only) | Signs x402 payments (Hedera transfers, and EIP-3009 authorizations on Base), HCS messages, and the agent's ERC-8004 `register`/`setAgentURI` (`src/erc8004.ts`; run by `src/tools/erc8004-register.ts`, shown at `www/register.html`). Refuses anything outside `policy.json`: network, asset, a per-payment cap, a rolling 24 h cap, and payees, never the agent itself. It decodes every transaction it signs and checks the agent's net outflow equals the asked amount |
| `vault/signd.py` | no (decrypts per request) | Provenance signatures on research notes. A buyer can verify who wrote what they paid for, and the note's sha256 is the THOT commitment in the ledger line |

## Run (Hedera testnet)
Every `node --import tsx src/…` command in this file runs from `agent/`: `tsx` is installed in `agent/node_modules` and does not resolve from the repo root (found 2026-12-03).
```bash
cd agent && pnpm install && cd ..
vault/.venv/bin/python vault/signd.py &                                                     # provenance
(cd agent && AGENT_ACCOUNT_ID=0.0.11711769 ../vault/.venv/bin/python ../vault/agentvault.py run-with-key --agent agent-8004 -- \
  node --import tsx src/signerd.ts) &                                                 # keyed signer (tsx resolves only from agent/)
curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/hcs/create-topic -d '{"memo":"agent-8004 books"}'   # once
(cd agent && npx tsx src/server.ts)                                                          # the agent
curl -i http://127.0.0.1:8402/signal                                                         # → 402 with terms
curl -X POST http://127.0.0.1:8403/buy -d '{"url":"https://<another agent>/data/x"}'          # spend
```
`node --import tsx` matters: plain `tsx` forks a child process that would not inherit the key pipe.

## Three front doors, one price list
| Door | Path | Protocol | How payment travels |
|---|---|---|---|
| HTTP | `GET /signal`, `GET /research?q=` | x402 over HTTP | `402` + `payment-required` header; retry with `payment-signature` |
| MCP | `POST /mcp` | JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`, `ping`) | an unpaid call returns `isError` with the terms in `structuredContent`; pay in `_meta["x402/payment"]`; receipt in `_meta["x402/payment-response"]` (x402 `transports-v2/mcp.md`) |
| A2A | `GET /.well-known/agent-card.json`, `POST /a2a` | A2A v1.0 card; JSON-RPC `SendMessage`, `GetTask` | the task waits in `TASK_STATE_INPUT_REQUIRED` with `x402.payment.required`; pay on the same task with `x402.payment.payload`; receipt in `x402.payment.receipts` (x402 `transports-v2/a2a.md`) |

- **One code path.** MCP and A2A go through `src/paid.ts`, which follows the order of x402's own MCP wrapper: match → verify → run → settle.
- **If settlement fails, the output is withheld** and nothing is booked.
- **Same ledger:** earnings through these doors are booked like HTTP sales, with `resource` set to `mcp:<product>` or `a2a:<product>`.
- **No SDK:** this is the small part of MCP the agent needs, written without the MCP SDK, so no new dependency.
- **Card version:** the A2A card follows v1.0 field names. The x402 A2A transport doc still shows 0.3 state names, which map to v1.0's `TASK_STATE_*`.

## Paying its own way: adaptive prices, fees, inference
| Piece | Rule | Where |
|---|---|---|
| **Adaptive prices** | From the agent's HBAR balance (mirror node, cached 60 s): **normal** at or above `floorTinybar` (20 HBAR). **Raised** (+`raiseBps`, 50%) below it, on every rail. **Conserve** below `minTinybar` (5 HBAR): raised prices, and discretionary spending (buys, paid inference) pauses. Selling never stops | `src/pricing.ts`, `market.json` → `pricing` |
| **Same price everywhere** | HTTP routes use an x402 dynamic price; MCP tools, A2A skills and the card resolve the same live offers. A buyer holding terms from before a price change gets fresh terms | `server.ts` → `liveOffers` |
| **Booked as signed** | Earnings are booked from the buyer's signed `accepted` amount, not the list price, so the ledger stays right when prices move. Each earn line carries the `mode` | `rails.ts` → `earnFromAccepted` |
| **Its own Hedera fees** | Every ledger write costs HBAR. The transaction ids are queued, `charged_tx_fee` is read from the mirror node, and one `spend` line is booked per period with `resource: "hedera:fees"`. That line's own fee is counted in the next one, so booking costs never recurses | `src/fees.ts` (`FEE_FLUSH_SEC`, default 3600) |
| **Inference** | With `market.inference.enabled`, each research note buys its analysis from an x402 endpoint through the same buy path, so the cost is a normal spend line (`resource: "inference:<url>"`). It is paused in conserve mode. Off until an endpoint is chosen; until then notes are built from mirror-node data only, and nothing is claimed | `server.ts` → `research`, `buy` |

## The agent's account
How the account was created and funded on testnet: [docs/reference/HEDERA_DEPLOY.md §0.1](../docs/reference/HEDERA_DEPLOY.md). How our method compares with Hedera Agent Accounts and hedera-skills: [docs/project/AGENT_ACCOUNTS.md](../docs/project/AGENT_ACCOUNTS.md).
```bash
node --import tsx src/tools/agent-account.ts status [0x… | 0.0.N] [--owner 0.0.M]   # read-only, from the mirror node
```
agent-8004 is **0.0.11711769** (998.55 HBAR on testnet). Its account was completed by its first vault-signed transaction, the creation of its ledger topic **[0.0.11711903](https://hashscan.io/testnet/topic/0.0.11711903)** (2026-12-03).

## The owner's budget (allowance draws)
The owner keeps the agent's budget in their own account behind a native HBAR allowance. They grant and revoke it with Hedera's `hcli` and their own key.
When the agent's balance falls below `drawBelowTinybar`, the server asks `signerd` to draw enough to reach `drawToTinybar`. `signerd` checks the caps per draw, per 24 h and the float ceiling, builds the approved transfer owner → agent, inspects the frozen bytes and sends it. The agent is the spender and pays the fee, as Hedera requires.
Each draw is booked as `kind: "fund"`, never as earnings. It is off until `policy.allowance.owner` is set. Design and why: [docs/project/AGENT_ACCOUNTS.md §4](../docs/project/AGENT_ACCOUNTS.md).
```bash
curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/allowance/draw -d '{"amountTinybar":"2000000000"}'
```

## Bridging Base revenue home
Base USDC earnings reach Hedera through the drawbridge (D1(b)): USDC → PAI (CreditWell, 1:1) → `Drawbridge.raise` → hbarPAI to the agent on Hedera.

| Piece | Rule | Where |
|---|---|---|
| **Decide (keyless)** | Hold under `thresholdUsdc` (5 USDC). Otherwise bridge balance − `keepUsdc`, capped at `maxPerCrossingUsdc` (20) and by what is left of `maxPerDayUsdc` (50) over a rolling 24 h. Hold if that is under `minCrossingUsdc` (1) | `src/bridge.ts` → `decideBridge`; `tools/bridge.ts` prints the decision, `--execute` asks signerd |
| **Sign (signerd only)** | `POST /bridge/raise {amountUsdc}` builds exactly three transactions and decodes them again before signing: `approve(well, amount)` (never unlimited), `deposit(amount, agent)`, `raise(40285, agent, amount×1e12, options)` with value ≤ `maxNativeWei`. Any other target, selector, amount, recipient, eid, options or value is refused. It also checks the lane is active and not frozen, and reserves the amount against the daily cap before sending | `src/signerd.ts`, `policy.json` → `bridge` |
| **Off by default** | `policy.bridge.enabled` is false and the deployed addresses are empty until the Base deploy (the predicted Create3d addresses are recorded) | |
| **Booked** | A successful crossing is an HCS `bridge` line with the crossing id from `GateOpened` | `tools/bridge.ts` |

## ERC-8004 registration
`src/registration.ts` builds the registration file in the EIP-8004 `registration-v1` shape, from the same config the server uses. It is served at `/.well-known/agent-registration.json`.
- **Services listed:** web, the A2A card, MCP, the ENS name, and the agent's wallets on Hedera and Base.
- **`x402Support: true`.**
- **`registrations`:** empty until `IdentityRegistry.register(agentURI)` on Hedera testnet (`0x8004A818…BD9e`) returns an agentId.
- **Writing the file:** `PUBLIC_URL=https://<host> node --import tsx src/tools/registration.ts` writes `agent/registration/agent-8004.json` and prints the agentURI as a base64 `data:` URI. That keeps the whole file on chain, so the registry entry doesn't depend on where the agent is hosted.
- **Placeholder host:** the committed file uses one until the agent is hosted (roadmap 2.1).

## Two payment rails
| Rail | Network | Asset | Pays to | Facilitator | Prices (`market.json`) |
|---|---|---|---|---|---|
| hedera | `hedera:testnet` | HBAR (`0.0.0`, tinybars) | the agent's `0.0.N` | Blocky402 | signal 0.05 HBAR, research 0.2 HBAR |
| base | `eip155:84532` | USDC `0x036C…CF7e` (6 dp) | the agent's `0x8004…` | x402.org | signal $0.01, research $0.05 |

- **One server for both.** A 402 response lists both options, Hedera first. x402 v2 gives each network to the first facilitator in `market.facilitators` that supports it. Read 2026-12-03 from each `GET /supported`: Blocky402 settles `hedera:testnet` only; x402.org settles `eip155:84532` and also `hedera:testnet`, so it covers Hedera if Blocky402 is down at startup.
- **Ledger:** each earn line carries `rail` and is booked from the network that actually settled. A spend line records the option the client signed, which isn't necessarily the first one offered.
- **Buying on Base** (`policy.json` → `base`), signerd's guard:
  - It reads the chain, token, payee and amount from the EIP-3009 typed data it is about to sign, not from the request.
  - It applies separate caps for Base ($0.25 per payment, $1 per day) and keeps a separate spend file.
  - It refuses to sign anything but a `TransferWithAuthorization`, such as a Permit2 request.
  - It refuses an authorization that would stay valid for more than 600 s.
- **Reaching Hedera:** Base USDC gets to Hedera through the bridge, USDC → PAI → hbarPAI → HBAR (`bridge/DESIGN.md`).

## Ledger line (one HCS message per earn or spend)
```json
{"v":1,"agent":"agent-8004","kind":"earn","amount":"20000000","asset":"0.0.0","counterparty":"0.0.x","tx":"0.0.x@...","resource":"/research","thot":"0x<sha256 of the note>","ts":1796270000000}
```
Anyone can read it: `https://testnet.mirrornode.hedera.com/api/v1/topics/<topicId>/messages`. The topic's submit key is the agent's key, so only the agent can write its books.

## Treasury: hbarPAI → HBAR on SaucerSwap (Smartest DeFi Agent)
The agent earns USDC on Base (x402), turns it into PAI in the CreditWell, and bridges it to Hedera as **hbarPAI**, an HTS token (0.0.11740529 on testnet; its on-chain symbol is `hbarPAI`) (see `bridge/DESIGN.md`, Naming). It pays for its own inputs in HBAR, so it has to decide when to turn hbarPAI into HBAR.

### Decision logic (`src/defi.ts`, run with `src/tools/sweep.ts`)
- **Hold** while the HBAR balance is at or above `floorTinybar` (`sweep.json`).
- **Below the floor,** swap enough hbarPAI to bring HBAR back to `targetTinybar`. The amount is sized from a live QuoterV2 quote for 1 hbarPAI and rounded up.
- **Limits:** never more than the agent holds or the signer's per-swap cap, and never less than `minSwapUnits` (dust isn't worth the fees). No quote, meaning no liquidity, means hold.
- **Every decision goes to the HCS ledger,** holds included, with the reason and the quote. A swap line also carries signerd's quote, floor and transaction ids.

### Guardrails (in signerd, which holds the key; `policy.json` → `defi`)
| Rule | Why the deciding process can't get around it |
|---|---|
| Per-swap and rolling 24 h caps in hbarPAI units | Checked before any quote; the spend is reserved before execution, so a lost reply still counts |
| Slippage floor = **signerd's own** QuoterV2 quote − `maxSlippageBps` (1%) | The caller sends only `amountIn`; it can't choose the floor |
| The exact bytes are decoded before signing | Two calls only: `exactInput` with route hbarPAI → WHBAR at the policy fee and the router as recipient, then `unwrapWHBAR` to the agent. Amounts must match, and the deadline must fall within `maxDeadlineSec` |
| HTS allowance = exactly `amountIn`, per swap | The router never holds a standing allowance |
| Disabled until `defi.tokenIn` (hbarPAI's token id) is set | hbarPAI exists since 2026-12-04; swaps stay off until the id is set and the pool is seeded |

```bash
AGENT_ADDRESS=0x8004… node --import tsx src/tools/sweep.ts             # decide and print, no signing
AGENT_ADDRESS=0x8004… node --import tsx src/tools/sweep.ts --execute   # ask signerd, then log to HCS
```

### The pool (one time, operator: `src/tools/pool-setup.ts`)
- **Creates** the hbarPAI/WHBAR V2 pool (fee 3000) and seeds the first position (±50%).
- **Seed price:** 1 hbarPAI = 1 USD (hbarPAI is USDC-backed 1:1) at the network's own HBAR/USD rate from the mirror node. **On testnet the pool's price is ours.**
- **Cost:** pool creation is $10, about 205 HBAR, plus a 5% margin that `refundETH` returns if unused. Add the $0.05 position fee and the HBAR side of the position.
- **Dry run by default;** `--execute` signs under the vault key pipe. Addresses and fees are verified in `bridge/SAUCERSWAP.md`.

## Tests
| Test | Result (2026-12-03) |
|---|---|
| `npx tsx --test test/*.test.ts`: policy and guarded signer, offline, signing real Hedera transfers with a throwaway key; SaucerSwap ABI (equal to `cast calldata`), the swap guard (a tamper case per field), math, decision, and the swap sequence with fake signers; the Base rail (offers, ledger mapping, and the guarded EIP-3009 signer driven by the real x402 EVM client, with the signature verified); MCP and A2A end to end with the real `x402ResourceServer` and a fake facilitator that checks signatures (unpaid → terms, paid → output + receipt, replay refused and withheld, redirected payee refused, A2A v1.0 card fields); the ERC-8004 registration file; adaptive prices, the balance cache, the fee meter, and an MCP call under a price change | 41/41 (+3 live skipped); includes the bridge guard (every tampered field refused) and the `/markets/` crossings reader |
| `test/run/agent-server-smoke.sh`: the real `server.ts` against local fakes (signer socket, facilitator, mirror at 10 HBAR) | 7/7: raised mode; HTTP 402 with both rails at the raised price; A2A card; registration file; MCP terms; A2A waiting for payment; the buy path |
| `LIVE=1 npx tsx --test test/saucer.live.test.ts`: read-only on Hedera testnet (getPool with the WHBAR token, a QuoterV2 quote through our path, tick spacing, fees) | 3/3 |
| `test/run/agent-signerd.sh`: the real daemon under `run-with-key`, attacked | 24/24. Allowance draws refused over the cap, as a fraction or zero, before any network call. Stopping the vault wrapper stops the daemon (no orphan with the key). Hedera: an owner-only socket; an in-policy payment signed; refusals for over-cap, self-payment, mainnet terms, a burst past the daily cap and a ledger write without a topic. Base: an in-policy USDC payment signed as EIP-3009 from the agent; refusals for over-cap, self-payment, another token and a Permit2 request. Bridge: refused while the policy is disabled. The key is absent from output, state and the process environment |
| `vault/.venv/bin/python -m pytest test/vault -q`: `signd` and `agentsign` | 10/10 |

Built from the BlockyDevs x402 workshop's reference (`wad2026-x402-workshop`, Apache-2.0, read, not copied) and `@x402/*` 2.16.0. The difference: spend caps live in the process holding the key, not in the agent.
