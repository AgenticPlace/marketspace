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
| `src/signerd.ts` | **yes** (memory only) | Signs x402 payments (Hedera transfers, and EIP-3009 authorizations on Base), HCS messages, the agent's ERC-8004 `register`/`setAgentURI`, hbarPAI swaps, bridge crossings, PAI transfers and allowance draws. Every request is listed under [What signerd will sign](#what-signerd-will-sign). Refuses anything outside `policy.json`: network, asset, a per-payment cap, a rolling 24 h cap, and payees, never the agent itself. It decodes every transaction it signs and checks it against what was asked |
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

### What signerd will sign
The daemon listens on a Unix socket only its owner can open (`bankon-vault/run/hedera-signerd.sock`, mode 0600). Each request is checked against `policy.json` before anything is signed, and a refusal names the rule that failed.

| Request | What it signs | Limits (`policy.json`) | State |
|---|---|---|---|
| `GET /status` | nothing | reports the account, the ledger topic, and for each enabled part its caps and what was used in the last 24 h | on |
| `POST /x402/pay {paymentRequired}` | one x402 payment: an HBAR transfer on Hedera, or an EIP-3009 authorization for USDC on Base | top level and `base` | on |
| `POST /hcs/submit {line}` | one JSON line, at most 1 KB, on the agent's ledger topic | the topic in `state/topic.json` | on |
| `POST /hcs/create-topic {memo}` | the ledger topic, once | refused when a topic exists | done (0.0.11711903) |
| `POST /erc8004/register`, `/erc8004/set-uri` | `register` or `setAgentURI` on the IdentityRegistry | only a `data:` registration-v1 file about this agent, 8 KB at most, gas capped (`src/erc8004.ts`) | on |
| `POST /defi/swap {amountIn}` | an exact HTS allowance, then hbarPAI to HBAR on SaucerSwap | `defi` | on (the token id is set) |
| `POST /allowance/draw {amountTinybar}` | an approved transfer from the owner to the agent | `allowance` | off until `allowance.owner` is set |
| `POST /bridge/raise {amountUsdc}` | approve, deposit and raise on Base | `bridge` | off (`bridge.enabled` is false) |
| `POST /transfer {intent}` | one PAI send, crossing or redeem | `transfer` | off (`transfer.enabled` is false) |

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
agent-8004 is **0.0.11711769**, the same key as `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` on every EVM chain. Its account was completed by its first vault-signed transaction, the creation of its ledger topic **[0.0.11711903](https://hashscan.io/testnet/topic/0.0.11711903)** (2026-12-03). Read from the mirror node and Base Sepolia on 2026-12-05: 193.78 HBAR and 1.696697 hbarPAI on Hedera, 25.00725 USDC and 3.007568 basePAI on Base. The balances move; the command above reads the Hedera side again.

## The owner's budget (allowance draws)
The owner keeps the agent's budget in their own account behind a native HBAR allowance. They grant and revoke it with Hedera's `hcli` and their own key.
When the agent's balance falls below `drawBelowTinybar`, the server asks `signerd` to draw enough to reach `drawToTinybar`. `signerd` checks the caps per draw, per 24 h and the float ceiling, builds the approved transfer owner → agent, inspects the frozen bytes and sends it. The agent is the spender and pays the fee, as Hedera requires.
Each draw is booked as `kind: "fund"`, never as earnings. It is off until `policy.allowance.owner` is set. Design and why: [docs/project/AGENT_ACCOUNTS.md §4](../docs/project/AGENT_ACCOUNTS.md).
```bash
curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/allowance/draw -d '{"amountTinybar":"2000000000"}'
```

## Bridging Base revenue home
Base USDC earnings reach Hedera through the drawbridge in three steps: USDC is deposited in the CreditWell for basePAI at 1:1, `Drawbridge.raise` burns the basePAI on Base, and the same amount of hbarPAI is minted to the agent on Hedera.

| Piece | Rule | Where |
|---|---|---|
| **Decide (keyless)** | Hold under `thresholdUsdc` (5 USDC). Otherwise bridge balance − `keepUsdc`, capped at `maxPerCrossingUsdc` (20) and by what is left of `maxPerDayUsdc` (50) over a rolling 24 h. Hold if that is under `minCrossingUsdc` (1) | `src/bridge.ts` → `decideBridge`; `tools/bridge.ts` prints the decision, `--execute` asks signerd |
| **Sign (signerd only)** | `POST /bridge/raise {amountUsdc}` builds exactly three transactions and decodes them again before signing: `approve(well, amount)` (never unlimited), `deposit(amount, agent)`, `raise(40285, agent, amount×1e12, options)` with value ≤ `maxNativeWei`. Any other target, selector, amount, recipient, eid, options or value is refused. It also checks the lane is active and not frozen, and reserves the amount against the daily cap before sending | `src/signerd.ts`, `policy.json` → `bridge` |
| **Delivery gas** | The bridge owner enforces a minimum executor gas per lane (1,500,000 into Hedera, 700,000 into Base), and `raise` adds the caller's options to it. `lzReceiveGas` is what the agent adds on top, and LayerZero's executor charges for the sum. It is 1,000,000 in the policy; `"0"` sends empty options, so a crossing pays for the enforced minimum alone | `src/bridge.ts` → `lzReceiveOptions` |
| **Off by default** | `policy.bridge.enabled` is false. The addresses in the policy are the second deployment of the bridge (2026-12-05, `bridge/drawbridge/deployments/testnet.json`); `test/policy-deployment.test.ts` fails if the two files disagree | |
| **Booked** | A successful crossing is an HCS `bridge` line with the crossing id from `GateOpened` | `tools/bridge.ts` |

## Programmable transfers (`POST /transfer`)
A program that drives the agent states an intent, and signerd turns it into exactly one transaction, decodes that transaction again and signs it only if it matches (`src/transfer.ts`). Amounts are always 18-decimal PAI units in whole multiples of 1e12, because hbarPAI and USDC have 6 decimals.

| Intent | Transaction | Notes |
|---|---|---|
| `{"kind":"send","chain":"base"\|"hedera","to","amountPai"}` | the token's `transfer(to, amount)` | basePAI on Base (18 decimals); on Hedera the hbarPAI HTS token through its ERC-20 facade (6 decimals, so the amount is divided by 1e12) |
| `{"kind":"cross","chain","dstEid","to","amountPai"}` | `Drawbridge.raise(dstEid, to, amount, options)` | Base to Hedera (eid 40285) or Hedera to Base (eid 40245); value at most the chain's `maxNativeWire`, refunded above cost |
| `{"kind":"redeem","chain":"base","amountPai"}` | `CreditWell.redeem(amount, agent)` | basePAI back to USDC at 1:1, always to the agent itself |

- **Who can be paid:** the agent itself or an address on `policy.transfer.payees`. The list is in the policy file, so a prompt cannot add a payee.
- **Caps:** 20 PAI per transfer and 50 PAI per rolling 24 h, reserved before sending.
- **Before a crossing** signerd reads the chain: the lane is active and not frozen, the drawbridge is down on this side (`gate`), the far side's moat can pay the return message (`ackCapacity`), and the agent holds the amount.
- **Prepaid return fare:** a crossing from Hedera to Base carries one LayerZero native drop to Base's Troll, the far `ackFee` plus 10 %, at most `maxDrop` (0.0005 ETH). The drop in the options must be the one signerd read, to that Troll. Base to Hedera cannot prepay: the executor caps drops into Hedera at 0.01 HBAR (`bridge/drawbridge/FINDINGS.md` 31).
- **Rehearsal:** `src/tools/transfer-fork.ts` runs a send, a crossing and a redeem against the deployed contracts on a local fork with the agent impersonated, and refuses any RPC that is not local.
- **Off by default:** `policy.transfer.enabled` is false.

## ERC-8004 registration
`src/registration.ts` builds the registration file in the EIP-8004 `registration-v1` shape, from the same config the server uses. It is served at `/.well-known/agent-registration.json`.
- **Services listed:** web, the A2A card, MCP, the ENS name, and the agent's wallets on Hedera and Base.
- **`x402Support: true`.**
- **`registrations`:** agent-8004 is **agentId 222** in the IdentityRegistry on Hedera testnet (`0x8004A818…BD9e`); `ownerOf(222)` returned the agent's address when read on 2026-12-05. A file built without `AGENT_ID` leaves the list empty.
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

## Being found, and signing in
| Route | What it serves | Where |
|---|---|---|
| `GET /.well-known/agent-card.json` | the A2A v1.0 card, with the x402 extension and live prices per skill | `src/a2a.ts` |
| `GET /.well-known/agent-registration.json` | the ERC-8004 registration file | `src/registration.ts` |
| `GET /.well-known/ucp` | a Universal Commerce Protocol business profile (release 2026-08-25): the MCP and A2A doors and one x402 payment handler per rail, built from the same offers as the 402 | `src/ucp.ts` |
| the 402 on `/signal` and `/research` | x402 Bazaar discovery metadata (`extensions.bazaar`, `serviceName`, tags), so a facilitator that keeps a catalog can list the routes after the first settled payment | `src/bazaar.ts` |
| `/login333/health`, `/chains`, `/challenge`, `/verify`, `/session`, `/recognize` | wallet sign-in for the AgenticPlace pages: the server writes the EIP-4361 message, nonces are single-use, and a session is an HMAC token with a CAIP-10 subject. Signing is free and nothing is sent on chain. The chains are listed in `login333-chains.json` | `src/login333.ts`, `src/login333-modules/` |
| `/login333/recognize` | what the signed-in wallet is recognised as, read live from what it holds or controls. Every rule is a row of `recognition.json`; bankon.eth is recognised through ENS, never from an address list. `destination` says where the wallet goes next from the OVERLORD page, from the rows of `destinations.json` | `src/recognition.ts`, `src/destinations.ts` |
| `/login333/access`, `/login333/access/mine` | the doors that open for holders (`access.json`): the public list, and, for a session, which doors this wallet opens. What is inside a door is sent only for a holding read from the chain at that moment | `src/access.ts` |

`src/login-server.ts` serves the sign-in routes on their own (port 8333), without the signer. It is configured through `LOGIN333_DOMAIN`, `LOGIN333_URI`, `LOGIN333_SECRET`, `LOGIN333_ORIGINS` and `LOGIN333_CHAINS` (`src/login-wire.ts`).

**Sending the holders of a token to a substrate** takes rows and no code. Add the token to `recognition.json` (chain, contract, `min`, and a rung; `member` recognises it without adding rank), then a route to `destinations.json`:
```json
{ "holds": "patron", "id": "access-luv", "label": "SHAMBA LUV access", "url": "https://agenticplace.pythai.net/marketspace/access/#luv" }
```
Routes are read top to bottom and the first match wins; `holds` may be a list, any one of which is enough, and `rung` can be used in its place. Live routes: the MASTERMIND and MINDZ NFTs, SCIEN·TIFIC and SHAMBA LUV, each to its door on `/marketspace/access/`. A door is a row of `access.json`. With no match the wallet goes to the default, the Marketspace. Only bankon.eth stays on the OVERLORD page, by the two ENS rules the gate also asks for (MASTERMIND ranks above OVERLORD but comes with an NFT anyone can buy), and nobody is moved while a rule that makes an OVERLORD could not be read. The server reads the file at start, so restart it after an edit. A destination is not a lock: a page meant only for holders must check the holding on its own server, as `src/access.ts` does.

## Ledger line (one HCS message per event)
```json
{"v":1,"agent":"agent-8004","kind":"earn","amount":"20000000","asset":"0.0.0","counterparty":"0.0.x","tx":"0.0.x@...","resource":"/research","thot":"0x<sha256 of the note>","ts":1796270000000}
```
Anyone can read it: `https://testnet.mirrornode.hedera.com/api/v1/topics/<topicId>/messages`. The topic's submit key is the agent's key and it has no admin key, so only the agent can write its books and nobody can delete them.

| `kind` | Written when | Counted as revenue |
|---|---|---|
| `earn` | a buyer's x402 payment settled, on any door; carries `rail` and `mode` | yes |
| `test` | the same, but the payer is one of the builder's own accounts in `market.json` → `builderAccounts` (`src/books.ts`). The `/markets/` page applies the same list from its own config | no |
| `spend` | the agent paid another agent through `POST /buy`, paid for inference, or booked its own Hedera fees (`resource: "hedera:fees"`) | no |
| `fund` | a draw from the owner's allowance | no |
| `bridge` | a crossing from Base to Hedera, with the crossing id | no |
| `defi.decision`, `defi.swap` | each treasury decision, holds included, and each swap with its quote, floor and transaction ids | no |

## Treasury: hbarPAI → HBAR on SaucerSwap (Smartest DeFi Agent)
The agent earns USDC on Base (x402), turns it into PAI in the CreditWell, and bridges it to Hedera as **hbarPAI**, an HTS token (0.0.11740529 on testnet; its on-chain symbol is `hbarPAI`) (see `bridge/DESIGN.md`, Naming). It pays for its own inputs in HBAR, so it has to decide when to turn hbarPAI into HBAR.

### Decision logic (`src/defi.ts`, run with `src/tools/sweep.ts`)
- **Hold** while the HBAR balance is at or above `floorTinybar` (`sweep.json`).
- **Below the floor,** swap enough hbarPAI to bring HBAR back to `targetTinybar`. The amount is sized from a live QuoterV2 quote for 1 hbarPAI and rounded up.
- **Limits:** never more than the agent holds or the signer's per-swap cap, and never less than `minSwapUnits` (dust isn't worth the fees). No quote, meaning no liquidity, means hold.
- **Every decision goes to the HCS ledger,** holds included, with the reason and the quote. A swap line also carries signerd's quote, floor and transaction ids.

### Priced decision (`src/treasury.ts`, run with `src/tools/treasury.ts`)
The rule above sizes a swap from one quote and does not see fees. The priced decision weighs four live readings: the balances, the network's HBAR/USD exchange rate (1 hbarPAI is worth 1 USD of HBAR, since it redeems one for one for USDC on Base), a QuoterV2 quote at every candidate size, and the network fees of the swap itself.
- **All-in cost** of each size, in basis points of fair value: one minus (quoted HBAR less fees) over fair HBAR. Fees dominate small sizes and price impact large ones.
- **Tolerance rises with urgency:** `calmCostBps` (5%) at the floor, `urgentCostBps` (40%) at the critical balance, linear between. Between the floor and the target it sells only at `opportunityPremiumBps` (2%) over fair value.
- **Size:** from the smallest size within tolerance, up through larger quotes while the target is unmet and the added slice alone is within tolerance. Never past the pool's depth.
- **No exchange rate:** hold, except at full urgency, where the pool's spot price is the reference.
- **It binds the signer:** the request carries `minOut` (the quote less `bindBps`). signerd refuses when its own quote is under it.
- **Thresholds** are in `treasury.json`. The priced decision has run as a dry run only; no swap or ledger line has come from it yet.

```bash
node --import tsx src/tools/treasury.ts --scenario all     # offline: recorded quotes, nine scenarios
node --import tsx src/tools/treasury.ts                    # live and read-only: decide and show every check
node --import tsx src/tools/treasury.ts --hbar 800000000   # the live pool, as if the agent held 8 HBAR
node --import tsx src/tools/treasury.ts --execute          # ask signerd, then write the decision to HCS
```
The judges' page for this track, with the live readings and the requirement table, is [`docs/project/TRACK_HEDERA_DEFI.md`](../docs/project/TRACK_HEDERA_DEFI.md).

### Guardrails (in signerd, which holds the key; `policy.json` → `defi`)
| Rule | Why the deciding process can't get around it |
|---|---|
| Per-swap and rolling 24 h caps in hbarPAI units | Checked before any quote; the spend is reserved before execution, so a lost reply still counts |
| Slippage floor = **signerd's own** QuoterV2 quote − `maxSlippageBps` (1%) | The caller sends `amountIn` and, optionally, a minimum of its own. A signerd quote under that minimum is refused before anything is signed; the minimum can raise the floor and never lower it |
| Optional oracle backstop, `maxOracleShortfallBps` (not set, so off) | When set, signerd reads the network exchange rate itself and refuses a quote that far under fair value, and refuses when the rate can't be read |
| The exact bytes are decoded before signing | Two calls only: `exactInput` with route hbarPAI → WHBAR at the policy fee and the router as recipient, then `unwrapWHBAR` to the agent. Amounts must match, and the deadline must fall within `maxDeadlineSec` |
| HTS allowance = exactly `amountIn`, per swap | The router never holds a standing allowance |
| Refused while `defi.tokenIn` (hbarPAI's token id) is empty | It is set to 0.0.11740529, the token of the second bridge deployment (2026-12-05), and that token's pool is seeded, so swaps are on within the caps |

```bash
AGENT_ADDRESS=0x8004… node --import tsx src/tools/sweep.ts             # decide and print, no signing
AGENT_ADDRESS=0x8004… node --import tsx src/tools/sweep.ts --execute   # ask signerd, then log to HCS
```
One sweep has run on the current pool: line 3 of the ledger topic is a `defi.swap` of 0.303303 hbarPAI for 6.585 HBAR at the quoted amount (read from the mirror node on 2026-12-05). The rule in `sweep.json` holds at the agent's balance, so that run used a floor set for the demonstration; the line's `reason` shows the floor it used.

### The pool (one time, operator: `src/tools/pool-setup.ts`)
- **Creates** the hbarPAI/WHBAR V2 pool (fee 3000) and seeds the first position (±50%).
- **Seed price:** 1 hbarPAI = 1 USD (hbarPAI is USDC-backed 1:1) at the network's own HBAR/USD rate from the mirror node. **On testnet the pool's price is ours.**
- **Cost:** pool creation is $10 at the network's HBAR/USD rate (about 221 HBAR at the rate read on 2026-12-05), plus a 5% margin that `refundETH` returns if unused. Add the $0.05 position fee and the HBAR side of the position.
- **Dry run by default;** `--execute` signs under the vault key pipe. `--hbarpai <units>` sets the hbarPAI side of the first position. Addresses and fees are verified in `bridge/SAUCERSWAP.md`.
- **Live:** the pool for the current token is [0.0.11740619](https://hashscan.io/testnet/contract/0.0.11740619), created on 2026-12-05 and holding 2.303303 hbarPAI when read that day.
- **Leaving a pool:** `src/tools/pool-exit.ts --sn <position>` withdraws a whole position and pays its WHBAR out as HBAR, with a dry run by default. It was written for the position in the first token's pool, which the second bridge deployment left unused.

## Tools (`src/tools/`, run from `agent/` with `node --import tsx`)
| Tool | What it does | Signs? |
|---|---|---|
| `books.ts` | recomputes the agent's books from the public mirror node: the account statement, every ledger line checked against its transaction, profit and loss with builder payments left out; `--since` for a period, `--catch-up` prints the lines that bring the topic up to the statement ([judges' page](../docs/project/TRACK_HEDERA_PROFITABLE.md)) | no |
| `agent-account.ts status` | reads an agent's Hedera account from the mirror node: hollow or complete, key type, balance, the owner's allowance | no |
| `registration.ts` | writes the ERC-8004 registration file and prints its `data:` URI | no |
| `erc8004-register.ts` | registers the agent or updates its file; a dry run unless `--send` | through signerd |
| `sweep.ts` | runs the treasury decision once; `--execute` asks signerd to swap and books the result | through signerd |
| `bridge.ts` | decides whether to bridge Base USDC; `--execute` asks signerd and books the crossing | through signerd |
| `pool-setup.ts` | creates and seeds the hbarPAI/WHBAR pool; a dry run unless `--execute` | under the vault key pipe |
| `pool-exit.ts` | withdraws a whole liquidity position; a dry run unless `--execute` | under the vault key pipe |
| `transfer-fork.ts` | rehearses send, cross and redeem on a local fork | no (impersonation on the fork) |
| `unichain-status.ts` | reports where an Ethereum Sepolia and Unichain Sepolia canonical-bridge crossing stands | no |

## Tests
| Test | Result |
|---|---|
| `npm test` (`tsx --test test/*.test.ts`), offline: the spend policy and guarded signer, signing real Hedera transfers with a throwaway key; SaucerSwap ABI (equal to `cast calldata`), the swap guard (a tamper case per field), math, decision, and the swap sequence with fake signers; the Base rail (offers, ledger mapping, and the guarded EIP-3009 signer driven by the real x402 EVM client, with the signature verified); MCP and A2A end to end with the real `x402ResourceServer` and a fake facilitator that checks signatures; the ERC-8004 registration file and the register page; adaptive prices, the balance cache and the fee meter; the bridge guard and the transfer guard (every tampered field refused), with and without added delivery gas; `policy.json` against the bridge's deployment record; allowance draws; the builder list; Bazaar and UCP shapes; sign-in and recognition; the `/markets/` crossings reader; the Drawbridge page's cost calculator | 101 passed, 3 live tests skipped (2026-12-05) |
| `npx tsx --test test/ledger.test.ts test/earn-spend-e2e.test.ts`, offline: the books recomputed from the saved real account history and ledger topic (`src/ledger.ts`), and the real server selling, buying and booking against local stand-ins | 11/11 (2026-12-05) |
| `npm run typecheck` (`tsc --noEmit`) | clean (2026-12-05) |
| `LIVE=1 npx tsx --test test/saucer.live.test.ts`: read-only on Hedera testnet (getPool with the WHBAR token, a QuoterV2 quote through our path, tick spacing, fees) | 3/3 (2026-12-05) |
| `test/run/agent-server-smoke.sh`: the real `server.ts` against local fakes (signer socket, facilitator, mirror at 10 HBAR) | 7/7 when last run on 2026-12-03: raised mode; HTTP 402 with both rails at the raised price; A2A card; registration file; MCP terms; A2A waiting for payment; the buy path |
| `test/run/agent-signerd.sh`: the real daemon under `run-with-key` with a throwaway key, attacked | 24/24 when last recorded (`test/README.md`), before `/status` gained its `transfer` entry and the transfer route took its endpoint ids and return fare from `src/transfer.ts`; run it again before relying on the daemon. It covers: allowance draws refused over the cap, as a fraction or zero, before any network call; stopping the vault wrapper stops the daemon; an owner-only socket; an in-policy payment signed on each rail; refusals for over-cap, self-payment, mainnet terms, another token, a Permit2 request, a burst past the daily cap and a ledger write without a topic; the bridge refused while disabled; the key absent from output, state and the process environment |
| `vault/.venv/bin/python -m pytest test/vault -q`: `signd` and `agentsign` | 10/10 when last run on 2026-12-03 |

Two fixtures are records, not configuration. `test/fixtures/drawbridge-receipts.json` holds three receipts of real crossings on the first bridge deployment (2026-12-04), so its addresses are that deployment's and stay as they are: the cost calculator is checked against what those transactions actually paid. `test/fixtures/saucer-abi.json` is the reference encoding the SaucerSwap ABI code is compared with.

Built from the BlockyDevs x402 workshop's reference (`wad2026-x402-workshop`, Apache-2.0, read, not copied) and `@x402/*` 2.16.0. The difference: spend caps live in the process holding the key, not in the agent.

## The public desk host (no key)

`https://agents.agenticplace.pythai.net` runs this server with `NO_SALES=1` beside `test/run/fakes/readonly-signerd.mjs`,
a stand-in signer that holds no key and refuses to sign. Open there: `/names`, `/names/quote`, `/names/search`,
`/names/orders`, `/login333`, `/ens/*` and the agent's public files. Refused with 503 there: `/signal`, `/research`,
`/mcp`, `/a2a`, `/buy`, `/names/claim/*`, because a sale could not be written to the ledger without the key.
`agent/deploy/vps-desk.sh` installs it as the user `marketspace` (two systemd services, low priority, memory caps,
Apache proxy, Let's Encrypt). The agent's key stays in the vault on the operator's machine.
