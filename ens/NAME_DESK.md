# The name desk: subnames sold over x402

The agent sells subnames under the names it is offered: `agenticplace.eth` (on sale on testnet) and `bankon.eth` (built and rehearsed, not on sale). A buyer, a person with a wallet or another agent, pays once over x402 and the name is registered to the address they give. Status on 2026-12-06: built and tested against local stand-ins, the live Sepolia registry and a fork of mainnet; **no name has been sold and no order has been registered on chain yet.**

## Where it came from
The idea is adapted from two earlier pieces of the operator's own work, read as concepts only; no code was copied.
- **Parsec wallet's bankon.eth adapter** (`parsec-wallet/docs/ens.md`): the label rule (lowercase `a-z 0-9 -`, no hyphen at either end, so no Unicode normalisation is needed), the reserved labels the service keeps back, and the checks made before any transaction.
- **Parsec's name desk and x402 assessment** (`parsec-wallet/docs/integration/toon-naming-x402.md`): a thin HTTP endpoint that turns a price into an x402 document makes names purchasable by any x402 client, and a settled payment is the proof of purchase.

What differs here: the names are on ENSv2 (Sepolia), where a name's own registry lets the holder give another account the register role (PLAN.md section 3a), so no new contract is needed. The bankon.eth registry Parsec talks to is a separate contract with public minting closed; it is not used here.

## The two offers
| Parent | Where | How a name is registered | On sale |
|---|---|---|---|
| `agenticplace.eth` | Sepolia, ENSv2 | the desk's account holds the register role on the name's own registry (PLAN.md section 3a) | yes, for test money |
| `bankon.eth` | Ethereum, ENSv1 NameWrapper | paid in PAI into the [NameEscrow contract](contracts/README.md) and pending until bankon.eth's wallet accepts or rejects; then registered by the [NameDesk contract](contracts/README.md) | no: neither contract is deployed |

Offers are `names.offers` in `agent/market.json`. Every route takes `parent=`; without it the first offer on sale is used. An offer that is listed but not on sale answers `404` and takes no payment. The same label under two parents is two different names.

## bankon.eth: prices, pending, accept or reject
**Live on Base Sepolia since 2026-12-06** (deployed by agent-8004; not audited):

| Contract | Address | Deploy transaction |
|---|---|---|
| NameEscrow | [`0xb51aee635743Ba1628faAbD833d08D2EfBBA614F`](https://base-sepolia.blockscout.com/address/0xb51aee635743Ba1628faAbD833d08D2EfBBA614F) | [`0x0d5ddb62…fedbc`](https://base-sepolia.blockscout.com/tx/0x0d5ddb62e8ce722b800437b60037943b3f32fbce7c603ae30a41710f00afedbc) |
| mintPAI | [`0x5F703253C2002A239d4AE4121d287eD886a2A9FA`](https://base-sepolia.blockscout.com/address/0x5F703253C2002A239d4AE4121d287eD886a2A9FA) | [`0xec3a7fcb…5a2c`](https://base-sepolia.blockscout.com/tx/0xec3a7fcbf4f47c81f49e77421ccc608641b638084ca2798f83b58dbfdb745a2c) |

The approver and payee are the wallet bankon.eth resolves to (`0x10f7…D169`). Two requests of our own are pending there, 2 PAI held: `marketspacejudge.bankon.eth` (paid 1 PAI) and `judgesrequest.bankon.eth` (paid 1 USDC through mintPAI). Both were sent exactly as the desk lists the transactions ([log](test/logs/2026-12-06/escrow-base-sepolia-requests.log)). Deploy with [`scripts/deploy-escrow-base-sepolia.sh`](scripts/deploy-escrow-base-sepolia.sh); addresses are kept in [`deployments/84532.json`](deployments/84532.json).

**Not done:** an accepted name is not registered on Ethereum. NameDesk is not deployed there, and bankon.eth's holder has not approved it. 

**Hosted since 2026-12-06:** the desk answers at `https://agents.agenticplace.pythai.net` (quotes, name search, the escrow's payment steps, sign-in, ENS lookups), and the [names page](https://agenticplace.pythai.net/marketspace/names.html) uses it. That host holds no key: it runs with `NO_SALES=1` beside a stand-in signer, so `/signal`, `/research`, `/mcp`, `/a2a` and `/names/claim/*` answer 503 there, and the x402 name offer is listed as not on sale. Installed by [`agent/deploy/vps-desk.sh`](../agent/deploy/vps-desk.sh).

| Length | Price in PAI, paid once |
|---|---|
| 1 to 3 characters | 100 |
| 4 characters | 50 |
| 5 characters | 20 |
| 6 characters | 10 |
| 7 characters | 5 |
| 8 characters | 4 |
| 9 characters | 3 |
| 10 characters | 2 |
| 11 or more | 1 |

- **Pending:** the payment is held by the escrow, not by the agent or by bankon.eth, until the request is decided.
- **Decided by hand:** the wallet `bankon.eth` resolves to connects on `www/names-desk.html`, sees each pending request with its owner, payer, amount and whether the name is still free, and accepts or rejects it. The contract enforces who may decide; the page only shows the buttons.
- **Rejected:** the whole payment returns to the address that paid. **Accepted:** the payment goes to bankon.eth's payee.
- **Not decided in 7 days:** the requester takes the payment back themselves.
- **Lifetime:** no renewal fee; the name lasts as long as `bankon.eth` is registered.
- **Pay with PAI, USDC or ETH.** PAI goes straight to the escrow. USDC and ETH go through the [mintPAI contract](contracts/README.md), which turns them into PAI first (USDC at the CreditWell 1:1, ETH through Uniswap) and pays the escrow for the buyer. The quote lists each way to pay as ready-to-send transactions, with a live Uniswap quote for ETH plus 3%; what the swap gives over the price returns as PAI. HBAR is not built for these names.
- These names are **not** paid over x402: x402 settles at once and cannot hold a payment pending, so the claim route refuses them and the quote gives the two escrow transactions instead.

## Free and paid: two tiers with different promises
| | Free | Paid |
|---|---|---|
| Label | 10 or more characters, a-z and 0-9 only | any length the price table covers |
| Price | none | once: 100 PAI down to 1 PAI by length |
| Where it lives | in the desk's gateway, not on chain | a token in bankon.eth's ENSv2 registry, with its own resolver |
| How it resolves | CCIP-Read: bankon.eth's resolver sends the lookup to the gateway and checks its signature | on chain |
| Who can edit or remove it | the desk | only its owner, once the parent holder has given up its powers ([`agents/bankon-sepolia/README.md`](agents/bankon-sepolia/README.md)) |
| Can be transferred | no | yes |

- **The contract keeps the free tier in its place.** [`FreeNames`](contracts/src/free_names.sol) refuses, on chain, any label shorter than 10 characters, any character outside a-z and 0-9, and any name beneath a subname. The gateway, or someone holding its key, cannot give away a short name.
- **A paid name is out of the gateway's reach.** A registered name has its own resolver, and the Universal Resolver uses the deepest one it finds, so the gateway is never asked. Paying for a name that was free moves it on chain; the old free record no longer matters.
- **Any chain as a source.** A free name can be tied to a Hedera account id; the gateway answers with the address Hedera reports for that account at the time of the lookup.
- **On the page:** a "Free or paid" table and a claim form, which is switched on only when the desk reports the free tier open.
- **Free routes:** `GET /names/free`, `GET /names/free/<label>`, `POST /names/free/claim` (`{label, owner}`); `PUT` and `DELETE /names/free/<label>` with the desk's token; `GET /ccip/{sender}/{data}.json` for resolvers.
- **Status: rehearsed on a fork of Sepolia (45 checks, [`test/rehearse-free-names.sh`](test/rehearse-free-names.sh)), not deployed.** Off in `agent/market.json` (`names.free`). Going live needs the contract deployed, the gateway hosted at a public address, a signing key for it, and bankon.eth's resolver set to the contract.
- **What a free name depends on:** the gateway being up and its key being safe. Whoever holds the key can answer anything for any free name. If the gateway is down, free names do not resolve; paid names and bankon.eth itself are unaffected.

## ENS names in the application
The agent resolves ENS names, following the ENS documentation (docs.ens.domains: address lookup, primary names, name processing): input is normalised before use, resolution goes through the Universal Resolver by way of viem, so wildcard and offchain names work, and a reverse lookup is reported only when the name points back to the address.

| Route | Answer |
|---|---|
| `GET /ens/resolve?name=nick.eth[&network=sepolia][&coinType=60]` | the name's address, or `null` when it has none |
| `GET /ens/reverse?address=0x…[&network=sepolia]` | the address's primary name, or `null` |

Mainnet is the default; Sepolia is offered because this project's own names live there. Code: `agent/src/ens-resolve.ts`. Wherever the desk takes an owner, an ENS name works: `owner=bankon.eth` is resolved on mainnet first, and the page shows the address it resolved to before anything is paid. An owner address in mixed case with a wrong checksum is refused.

Read live on 2026-12-06: `bankon.eth` resolves to `0x10f7…D169` and that address's primary name is `bankon.eth`; `agent-8004.agenticplace.eth` resolves on Sepolia to the agent's address.

## Look up a name
`GET /ens/profile?name=<name>&network=sepolia|mainnet` returns what a name says about itself: its address, `alias`, `description`, `avatar`, `url`, the `agent-context` record and the `agent-endpoint` records. The page's "Look up a name" section shows it as a card, with the live names as one-click picks (`names.live` in `agent/market.json`). An avatar is shown only when it is an `https` address. To see the page on this machine: `test/run/preview-names.sh`.

## Search
`GET /names/search?parent=&q=` answers for the name asked for and up to seven near variants: available with its price, already registered, already ordered, kept back, or not valid. It reads the registry live, takes no payment, and works for a parent that is listed but not yet on sale. The page shows the results under the search box, each available one with a Choose button.

## Parts
| Part | File |
|---|---|
| Rules: label, price tier, owner, order book | `agent/src/names.ts` |
| HTTP routes and the x402 gate | `agent/src/server.ts` (the name desk section) |
| Prices and settings | `agent/market.json`: `names`, and the products `name3`, `name4`, `name5` in `prices` and `base.prices` |
| Page | `www/names.html` (ask for a name and pay), `www/names-desk.html` (prices, free names, pending requests with accept or reject, paid orders, the calls for an agent), `www/names.js`, `www/names-escrow.js` |
| Terminal tool | `agent/src/tools/names.ts` |
| ENS resolution | `agent/src/ens-resolve.ts` |
| Contracts for bankon.eth | `ens/contracts/src/name_escrow.sol`, `ens/contracts/src/mint_pai.sol`, `ens/contracts/src/name_desk.sol` |
| Tests | `agent/test/names.test.ts` (12), `agent/test/ens-resolve.test.ts` (3); `ens/test/rehearse-name-escrow.sh` (66 checks); `ens/test/rehearse-mint-pai.sh` (27 checks on a Base Sepolia fork); `ens/test/rehearse-name-desk.sh` (37 checks on a mainnet fork) |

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
| `GET /names` | free | the offers, the tiers and the current price of each on every rail |
| `GET /names/quote?parent=&label=&owner=` | free | whether the name can be bought, its price, and the claim URL |
| `GET /names/claim/<product>?parent=&label=&owner=` | the tier's price, x402 | `402` with the price until paid; then the order |
| `GET /names/search?parent=&q=` | free | the name and near variants, each with its status and price |
| `GET /names/orders` | free | paid orders: name, owner, payment transaction |

There is one claim route per tier because an x402 route has one price. A label is accepted only on the route of its own tier, so a 3-character name cannot be bought at the 5-character price.

## What is checked before any payment
The checks run before the payment gate, so a refused name is never charged: the label rule; the reserved list; the tier; the owner (a `0x` address, not zero); no earlier order for the label; and the parent's registry, read live (ENSv2: `findOwner(label)` is the zero address while a label is free; a wrapped parent: the ENS registry's `owner(namehash)`). If the registry cannot be read the desk answers `503` and sells nothing.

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
- The accept and reject buttons were not clicked in a browser; the page's request and its reading of pending requests were run against a local chain.
- Accepting on Base does not register the name on Ethereum by itself; registration through NameDesk follows, by hand.
- bankon.eth is not on sale. The steps that put it on sale, each the operator's, are in [contracts/README.md](contracts/README.md). Until the parent is Locked, a `bankon.eth` subname can be replaced or removed by the holder of `bankon.eth`.

## Corrections from the mainnet review (2026-12-06)
Read [HANDOFF_BANKON.md](HANDOFF_BANKON.md) before anything is done on Ethereum. Where this page and that one differ, that one is right:
- The real `bankon.eth` is **held** by `0x5416…2A99` in the ENSv1 Name Wrapper and **resolves to** `0x10f7…D169`. Only the holder can issue subnames or approve a contract.
- A paid name registered on mainnet through NameDesk would be a Name Wrapper token with no fuses on the shared resolver. The parent's holder could replace or remove it. The "own registry and resolver" description above is true of the Sepolia copy only.
- NameEscrow and mintPAI are live on Base Sepolia; NameDesk is deployed nowhere.
- The registration of `bankon.eth` ends 2030-01-20 (renewed 2026-12-07).
