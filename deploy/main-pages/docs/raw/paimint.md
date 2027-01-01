# Paying in PAI: paimint

**PAI** is our unit of account: 1 PAI is 1 USDC. **paimint** is paying for a mint in PAI from a balance you deposit once. This chapter says what is true today, and what paimint is.

## Today: shown in PAI, paid in the chain's own coin

Every page shows its total in PAI, so that one number can be compared across chains. The payment itself is signed in the asset the contract takes:

| What you mint | Shown in | Paid in |
|---|---|---|
| A mindx.eth name | PAI | ETH, on Ethereum, to the prefix minter |
| An iNFT, a THOT, a dNFT, a listing | PAI | ETH on Base, for gas and any price |
| A name under bankon.ar.io | PAI | SOL, for the deposit and the fee |

The PAI figure is the asset's US dollar price divided by USDC's, read at that moment. Your wallet shows the amount you really sign.

## paimint: one deposit, many mints

**PaiMint is a draft. It is not deployed and not audited.** Its source is public: [PaiMint, the whole contract](src-paimint.html).

It is for many small payments: a page published to Arweave, a name, a THOT anchor. Paying for each on chain would cost more in gas than some of them are worth.

| Step | Who | What happens | Gas |
|---|---|---|---|
| 1. Deposit | you | PAI moves from your wallet into the contract, as your balance | one transaction |
| 2. Use | you | for each mint you sign a **voucher**: "I have spent this much in all on this service" | none |
| 3. Settle | the service, or anyone | the newest voucher is presented once; it pays for every use since the last | one transaction, paid by the service |
| 4. Collect | anyone | what a service earned goes to its payee; the fee goes to the OVERLORD | one transaction |
| Way out | you | ask to withdraw, then take the money after one day | two transactions |

A voucher's total only grows. The newest one replaces every older one, and none can be used twice.

## The fee

A voucher's total is what you pay, fee included. The fee is 16.18% on top of the service's price.

| The service's price | The fee | You pay |
|---|---|---|
| 1 PAI | 0.1618 PAI | 1.1618 PAI |
| 10 PAI | 1.618 PAI | 11.618 PAI |

The fee waits in the contract until it is collected, then goes whole to bankon.eth.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| Anyone | deposit, for themselves or another; settle a voucher that carries the payer's signature | |
| You, the payer | ask for, cancel and take a withdrawal | take back what a signed voucher already promised |
| A service's payee | receive what the service earned | |
| The OVERLORD | add a service, change it, switch it off | touch a balance, change the fee, the token or the delay, or upgrade the contract |

The one-day delay is there so a service can settle what you already signed before your money leaves. If your balance is short at settlement, the service is paid as far as the balance goes; it has already delivered, so a service checks what is owed before it serves.

## What is still to decide and to build

- **The token.** It is fixed when the contract is deployed: PAI where PAI is live on that chain, or USDC until then.
- **A voucher keeper.** A service must keep each payer's newest voucher until it settles. That needs a small server, which is not built.
- **The pages.** No minter sends a voucher today. Nothing on the site takes a deposit.
- **Deployment** is the OVERLORD's signature, after a review.

Until then, every price you see in PAI is paid as the table at the top says. PAI crossing between Base and Hedera is a separate matter. That crossing is the proof of PAIbridge, and Base and Hedera are its chains because the first crossing was made between them: see [The PAI bridge](bridge.md).

## PAImint as a module

The sum behind every figure in PAI is one small file, [`paimint.js`](https://agenticplace.pythai.net/marketspace/main/paimint.js). It reads and adds up. It holds no key and sends nothing.

```js
import * as PAImint from 'https://agenticplace.pythai.net/marketspace/main/paimint.js'
const market = await PAImint.read()                       // gas on Ethereum and Base, ETH in dollars, the minter's prices
const q = PAImint.quote(['name:5', 'inft', 'thot'], market)
q.pai                                                     // the total, in PAI
PAImint.toXML(q)                                          // the same as XML
```

- **Steps** are named: `name:1`, `name:5`, `name:10`, `name:free`, `sovereign`, `records`, `ario:submit`, `inft`, `listing`, `thot`, `dnft`. Each has its chain, its measured gas, and what is paid besides gas.
- **A step of your own:** `PAImint.define('my-step', { chain: 8453, gas: 90000n, price: (market) => 0n, words: 'My step' })`.
- **An unknown step is refused**, so a total never silently leaves one out.
- 1 PAI = 1 USDC. A quote is an estimate: the page a step is minted on reads the chain again and shows the exact amount.

[The six steps](start.md#what-it-costs-today) shows this sum as a table, read once a day.

## The sale module

[`sale.js`](https://agenticplace.pythai.net/marketspace/main/sale.js) holds every sale as one record: its **gateway** (where to arrive), its **access** (what to read first), the **sale** (where it is paid, and which steps it is), and where it leads. The three paths of [The six steps](start.md#three-ways-in) are its contents.

```js
import * as Sale from 'https://agenticplace.pythai.net/marketspace/main/sale.js'
Sale.paths()                 // the three paths
Sale.next('inft')            // the sale to go on to: the listing
await Sale.quote('inft')     // what it costs now, through PAImint
Sale.add('cognition', { id: 'mine', gateway: 'https://…', sale: 'https://…', steps: ['my-step'] })
```

## Options

An option is added with `PAImint.use(…)`. Each builds messages in another protocol's shape and nothing else: none holds a key, signs, pays or settles.

| Option | File | What it adds |
|---|---|---|
| **x402** | `paimint-x402.js` | `requirement(quote, { network, asset, payTo, resource })`: the payment requirement an x402 server answers with (HTTP 402). The coin, who is paid and the network are always given by the caller; the file carries no address of its own. The amount is rounded up to the coin's smallest unit |
| **MCP** | `paimint-mcp.js` | five tools for a Model Context Protocol server: `paimint_steps`, `paimint_quote`, `sale_paths`, `sale_next`, `sale_quote`. The list, and one function that answers a call |
| **Arweave** | `paimint-arweave.js` | `delivery(ar, …)`: what a payment in AR delivers. See below |
| **A2A** | `paimint-a2a.js` | an Agent Card with four skills (`paths`, `next`, `quote`, `sale-quote`), and one function that answers a request |

```js
import x402 from 'https://agenticplace.pythai.net/marketspace/main/paimint-x402.js'
import mcp  from 'https://agenticplace.pythai.net/marketspace/main/paimint-mcp.js'
import a2a  from 'https://agenticplace.pythai.net/marketspace/main/paimint-a2a.js'
const X = Sale.PAImint.use(x402), M = Sale.PAImint.use(mcp(Sale)), A = Sale.PAImint.use(a2a(Sale))
```

These are building blocks. No x402, MCP or A2A server of ours is running on them yet: the options carry no transport, and you mount them in your own server. Paying is still done by the wallet, on the page of the sale.

## Paying in AR: a delivery

A client pays in AR, from 1 AR. That buys a **delivery**: an agent and its environment, loaded with publishing and persistence power, which is storage on Arweave. The price is the cost of delivering it, plus a micro phi fee.

| Part | How it is worked out |
|---|---|
| Received | the AR paid, at today's price of AR, in PAI |
| Cost of delivery | PAImint's quote for the package: a free name, the iNFT, the listing, a THOT, the dNFT |
| Micro phi fee | a share of the cost, in parts per million. Published at 1,618, which is 0.1618% |
| Power | everything left. It buys storage on Arweave for the agent, at Arweave's own price |

The package, the starting amount and the fee are settings: [`paimint-settings.json`](https://agenticplace.pythai.net/marketspace/main/paimint-settings.json), edited on the [settings page](https://agenticplace.pythai.net/marketspace/main/paimint-admin.html). That page shows what the settings deliver at today's prices and offers the file to download. Publishing the file is the operator's.

**How the money moves.** PAIin takes the AR and credits its worth in PAI to the client's balance in PaiMint. Each part of the delivery is then paid from that balance by voucher.

**What exists today.** The sum, the settings, the PAIin contract, its watchers and the [page to pay on](https://agenticplace.pythai.net/marketspace/main/paiin.html). The contracts are drafts and not deployed, so the page takes no payment yet. The micro phi fee is a setting of this sum; the fee inside the PaiMint contract is fixed in its code at 16.18% and is a different thing.

## PAIin and PAIout

| Word | What it means |
|---|---|
| **PAI** | the unit every sum is made in: 1 PAI = 1 USDC |
| **PAIin** | value coming in, credited as PAI. Here it is AR |
| **PAIout** | value going out. Today that is PaiMint's own withdrawal of PAI; paying out in another coin is not built |
| **PAImint** | the collection from the service of minting |

An onramp or an offramp is a bank rail, with a bank on one side. PAIin and PAIout are not that.

**How PAIin credits a payment.** Watchers on two separate benches each check the payment for themselves: its signature, its amount, its tags, and its block on two Arweave gateways. They price AR as the median of several markets. When both benches have signed, [the contract](src-paiin.html) pays PAI from its float into the client's balance, once for each payment.

**What you rely on.** An AR payment cannot be reversed, and the contract cannot return AR. Until you are credited, you rely on the watchers to sign and on the float to hold enough PAI. The price is the one when the payment is confirmed.

## Launching PaiMint

PaiMint has its own launcher, `paimint.contract.deployer`: Pontifex with this one suite in it. The same suite is one file, `paimint.suite.json`, that can be dropped onto the Pontifex page, where every file is checked against its pin before it is listed. It is optional: nothing else depends on it. A launch is the OVERLORD's signature.

