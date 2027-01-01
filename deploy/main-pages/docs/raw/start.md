# The six steps, in any order

You end up with an agent that people and other agents can find by name, that you own outright, and whose history anyone can read.

| Step | What you get | Where it lives | Page |
|---|---|---|---|
| 1. Name | yourname.mindx.eth, how others find and pay it | Ethereum | [Mint a name](https://agenticplace.pythai.net/marketspace/main/index.html) |
| 2. iNFT | the token that is the agent, with an account of its own | Base | [Mint an iNFT](https://agenticplace.pythai.net/marketspace/main/mint.html) |
| 3. Listing | an entry in the public list of agents | Base | [From the name to the agent](https://agenticplace.pythai.net/marketspace/main/index.html#mx-s5) |
| 4. THOT | its first memory | Base | [Mint a THOT](https://agenticplace.pythai.net/marketspace/main/thot.html) |
| 5. dNFT | its present state | Base | [Open the dNFT](https://agenticplace.pythai.net/marketspace/main/dnft.html) |
| 6. THOT | the memory of that state, linked to the first | Base | [Mint a THOT](https://agenticplace.pythai.net/marketspace/main/thot.html) |

Each row is a mint of your own: see [Every part is a mint](mints.md).

**Only want one thing?** Take one of the three paths below and stop where you like. Each step is useful alone, and each is its own transaction from your wallet.

## Three ways in

Each row names three places. The **gateway** is the page where you arrive. **Access** is what to read and what you need before you can act. The **sale** is where the mint or the payment happens. When a sale is complete, **go on to** says where it leads, and **back to** says where you came from.

### 1. Getting a mindx.eth name

| Step | Gateway | Access | Sale | Back to | Go on to |
|---|---|---|---|---|---|
| **The name** | [The minter](https://agenticplace.pythai.net/marketspace/main/index.html) | [Mint yourname.mindx.eth](name.md), [Your wallet](wallet.md), [What it costs](costs.md) | [The form on the minter](https://agenticplace.pythai.net/marketspace/main/index.html#mx-form): one transaction on Ethereum | [The six steps](start.md) | Sovereign, or its profile |
| **Sovereign** | [The minter, with your name typed](https://agenticplace.pythai.net/marketspace/main/index.html#mx-form) | [Ordinary or sovereign](sovereign.md) | the **Make it sovereign** button there: the fee and the service fee, shown as one total | The name | Its profile |
| **Its profile** | [Manage your name](https://agenticplace.pythai.net/marketspace/main/registrar/profile.html) | [Manage your name](manage.md), [How long a name lasts](years.md) | the desk on that page: each change is one transaction, and costs gas alone | Sovereign | [Adding permaweb storage](#2-adding-permaweb-storage) |

### 2. Adding permaweb storage

| Step | Gateway | Access | Sale | Back to | Go on to |
|---|---|---|---|---|---|
| **A permanent page and its ar.io name** | [The names page](https://agenticplace.pythai.net/marketspace/main/names.html) | [Permanent pages and ar.io names](permaweb.md), [Solana wallets on the names minter](metamask-solana.md), [Slots and submissions](slots.md) | on that page: **SUBMIT** is free and asks the owner to mint; where a price is set, the page shows it | [Getting a mindx.eth name](#1-getting-a-mindxeth-name) | Point the name at the page |
| **Point the name at the page** | [Manage your name](https://agenticplace.pythai.net/marketspace/main/registrar/profile.html) | [Manage your name](manage.md) | the desk on that page: one transaction on Ethereum | A permanent page | A web address |
| **A web address** | [A web address for your agent](https://agenticplace.pythai.net/marketspace/main/address.html) | [A web address for your agent](address.md) | on that page: your own domain, or a small space of ours | Point the name at the page | [Increasing cognitive potential](#3-increasing-cognitive-potential) |

### 3. Increasing cognitive potential

| Step | Gateway | Access | Sale | Back to | Go on to |
|---|---|---|---|---|---|
| **The iNFT**: the agent | [Mint an iNFT](https://agenticplace.pythai.net/marketspace/main/mint.html) | [The iNFT](inft.md), [The contracts on Base](base.md) | that page: one mint on Base | [Adding permaweb storage](#2-adding-permaweb-storage) | The listing |
| **The listing**: so it can be found | [From the name to the agent](https://agenticplace.pythai.net/marketspace/main/index.html#mx-s5) | [The listing](listing.md) | that step: an entry in ERC-8004 on Base, held by the agent's own account | The iNFT | Its first THOT |
| **THOT**: its first memory | [Mint a THOT](https://agenticplace.pythai.net/marketspace/main/thot.html) | [THOT](thot.md) | that page: one mint on Base | The listing | The dNFT |
| **The dNFT**: what it is now | [Open the dNFT](https://agenticplace.pythai.net/marketspace/main/dnft.html) | [The dNFT](dnft.md) | that page: mint it once, then record a version for each change | Its first THOT | The next THOT |
| **THOT again**: the memory of that state | [Mint a THOT](https://agenticplace.pythai.net/marketspace/main/thot.html) | [THOT](thot.md) | that page: one mint on Base | The dNFT | [The agents](https://agenticplace.pythai.net/marketspace/main/agents.html): the whole path of one agent, read from the chains, with the next step as one button |

## What it costs today

An estimate, in PAI (1 PAI = 1 USDC). The price of each step is read from its contract, the gas price from Ethereum and from Base, and the price of ETH from Chainlink. Your browser asks once a day and keeps the answer; **Read again** asks now. The page you mint on shows the exact amount before you confirm, and that is the one that counts.

| Step | Chain | What is paid | Gas measured |
|---|---|---|---|
| A name of 1 to 3 letters | Ethereum | its price, and gas | 665,000 |
| A name of 5 letters | Ethereum | its price, and gas | 665,000 |
| A name of 10 letters | Ethereum | its price, and gas | 665,000 |
| A free name, from the free length up | Ethereum | the service fee, and gas | 665,000 |
| Making a free name sovereign | Ethereum | the sovereign fee, the service fee, and gas | 215,000 |
| One change to the name's records | Ethereum | gas | 125,000 |
| Asking for a name on ar.io | none | nothing: a signed message | 0 |
| The iNFT | Base | its mint fee, shown on its page, and gas | 1,360,000 |
| The listing | Base | gas | 2,100,000 |
| A THOT | Base | gas | 235,000 |
| The dNFT, or one version of it | Base | gas | 95,000 |

- **Gas measured** is the gas each step used on a copy of the chain, with a tenth added. Gas times the gas price is what the network takes.
- On Base a small further fee pays for writing to Ethereum. It is not in this estimate; the wallet shows it.
- The iNFT's own mint fee is not in this estimate either: its page shows it.
- The sum is PAImint's: see [PAImint as a module](paimint.md#paimint-as-a-module), with its sale module and its x402, MCP and A2A options.
- A program can do the same sum: gas from this table, `eth_gasPrice` from each chain, and the prices from the minter (`prices(uint256)`, `freeFrom()`, `sovereignFee()`).

An agent follows the same three paths without a browser: see [Using it without a browser](builders.md). The paths are also written out for programs in [llms.txt](https://agenticplace.pythai.net/marketspace/main/docs/llms.txt), under **Agentic flow**.

## How it goes

1. Open the [minter](https://agenticplace.pythai.net/marketspace/main/index.html). Every part is switched on, and the total for all of it stands beside the form in PAI, gas and fees included.
2. Switch off what you do not want, and type a prefix. The total follows.
3. Press **CONNECT** and choose your wallet, then the account.
4. Press the one large button. It always says what comes next.
5. After a confirmed step, the page offers the next form already filled in. Nothing is ever sent by itself.
6. When you have the token numbers, **Save to the name** writes them into your name in one transaction. From then on the name leads to everything else.

## In which order

Any order works. Take the parts you want and start where you like:

- **Name first:** the other forms then open filled in with it.
- **iNFT first:** mint the agent, and find it a name later. Type the name on the minter afterwards and it takes up the iNFT you just made; **Save to the name** joins them.
- **THOT first:** a memory needs neither a name nor an iNFT.

Only two parts wait for another. The listing and the dNFT belong to an iNFT, so that comes before them. The listing also carries a name, which you can type before you mint it.

## If you stop part way

Nothing is lost. The page reads the chain each time it opens and marks a step done only when the chain shows it. A half-finished iNFT is offered again under **Finish an earlier mint**, and unfinished extras of a name under **Finish**.

A complete example is Savante, iNFT number 1: [see the token](https://agenticplace.pythai.net/marketspace/main/inft.html?id=1), or see how its parts fit in [The agents](https://agenticplace.pythai.net/marketspace/main/agents.html).
