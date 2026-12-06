# The name desk: subnames sold over x402

The agent sells subnames of its parent ENS name. A buyer, a person with a wallet or another agent, pays once over x402 and the name is registered to the address they give. Status on 2026-12-06: built and tested against local stand-ins and the live Sepolia registry; **no name has been sold and no order has been registered on chain yet.**

## Where it came from
The idea is adapted from two earlier pieces of the operator's own work, read as concepts only; no code was copied.
- **Parsec wallet's bankon.eth adapter** (`parsec-wallet/docs/ens.md`): the label rule (lowercase `a-z 0-9 -`, no hyphen at either end, so no Unicode normalisation is needed), the reserved labels the service keeps back, and the checks made before any transaction.
- **Parsec's name desk and x402 assessment** (`parsec-wallet/docs/integration/toon-naming-x402.md`): a thin HTTP endpoint that turns a price into an x402 document makes names purchasable by any x402 client, and a settled payment is the proof of purchase.

What differs here: the names are on ENSv2 (Sepolia), where a name's own registry lets the holder give another account the register role (PLAN.md section 3a), so no new contract is needed. The bankon.eth registry Parsec talks to is a separate contract with public minting closed; it is not used here.

## Parts
| Part | File |
|---|---|
| Rules: label, price tier, owner, order book | `agent/src/names.ts` |
| HTTP routes and the x402 gate | `agent/src/server.ts` (the name desk section) |
| Prices and settings | `agent/market.json`: `names`, and the products `name3`, `name4`, `name5` in `prices` and `base.prices` |
| Page | `www/names.html`, `www/names.js` |
| Terminal tool | `agent/src/tools/names.ts` |
| Tests | `agent/test/names.test.ts` (8) |

## Prices
The price depends only on the label's length and is paid once. It includes the registry's gas, which the desk pays (a registration with its resolver measured about 1.07 million gas on a Sepolia fork: `ens/test/logs/2026-12-05/rehearse-fork.log`).

| Length | Product | USDC on Base Sepolia | HBAR on Hedera testnet |
|---|---|---|---|
| 3 characters | `name3` | 1.00 | 20 |
| 4 characters | `name4` | 0.25 | 5 |
| 5 or more | `name5` | 0.05 | 1 |

These are testnet list prices from `agent/market.json`. Like every product, they rise by half when the agent's balance is low (`pricing` in the same file), so the desk's answer is the price, not this table.

## Routes
| Route | Cost | Answer |
|---|---|---|
| `GET /names` | free | the parent, the tiers and the current price of each on every rail |
| `GET /names/quote?label=&owner=` | free | whether the name can be bought, its price, and the claim URL |
| `GET /names/claim/<product>?label=&owner=` | the tier's price, x402 | `402` with the price until paid; then the order |
| `GET /names/orders` | free | paid orders: name, owner, payment transaction |

There is one claim route per tier because an x402 route has one price. A label is accepted only on the route of its own tier, so a 3-character name cannot be bought at the 5-character price.

## What is checked before any payment
The checks run before the payment gate, so a refused name is never charged: the label rule; the reserved list; the tier; the owner (a `0x` address, not zero); no earlier order for the label; and the parent's registry, read live (`findOwner(label)` is the zero address while a label is free). If the registry cannot be read the desk answers `503` and sells nothing.

## After payment
An order is written only when the payment has settled, with the payer and the transaction, to `agent/state/name-orders.jsonl` (not in git). The sale is booked to the agent's public ledger like any other; a payment from a builder account is booked as `test`, never as revenue.

Registration is a separate step and is not automatic:
```
cd agent && node --import tsx src/tools/names.ts orders
cd agent && node --import tsx src/tools/names.ts fulfil <label>
```
`fulfil` writes the records file for the order and prints the `agentens.sh agent --simulate` command that registers the name to its owner. Sending it is a transaction from the account that holds the register role on the parent, and needs the operator's OK.

## For a person
Open `www/names.html` with the agent running. Check a name, connect a browser wallet, and sign one USDC transfer authorisation (EIP-3009) for the exact price on Base Sepolia. The page sends no transaction and asks for no approval. The desk's address is the page's `name-desk` meta tag; it is `http://127.0.0.1:8402` because the agent is not hosted publicly.

## For an agent
```
curl http://127.0.0.1:8402/names
curl "http://127.0.0.1:8402/names/quote?label=yourname&owner=0x…"
curl -i "http://127.0.0.1:8402/names/claim/name5?label=yourname&owner=0x…"    # 402 and the price
```
An agent running this project's signer pays the claim URL through `POST /buy {"url": …}` on its admin port, under its own spending policy. Any x402 client can pay in HBAR or USDC.

## Not done
- No real payment has been made at the desk, and the page's wallet payment has not been tried in a browser with a funded wallet.
- Registration after payment is manual. If the desk cannot register a paid name there is no automatic refund.
- Two buyers can pass the checks for the same label at the same moment; the first settled payment gets the order and the second is logged for the operator to refund.
- Names are registered for the term in `ens/config/sepolia.json` and cannot outlive the parent; renewal is not sold.
- bankon.eth: the same desk serves it by changing `names.parent`, `names.registry` and the ENS configuration, once bankon.eth is on ENSv2 and its holder grants the desk the register role. Both are the operator's decisions (PLAN.md sections 3a and 5a).
