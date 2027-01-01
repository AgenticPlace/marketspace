# Two versions of the mindx.eth minter

There are two pages for minting `yourname.mindx.eth`. Each carries a small switch beside its title, "version 1" or "version 2", that opens the other.

**A version is a page and a price rule. It is not a contract.** Both versions send to the same contract on Ethereum, [the prefix minter](prefix-minter.md) at `0x6665a32C4E10131dB66f693CDF00fa01191b6666`, and that contract holds one set of prices at a time. What you pay is what the contract holds when you mint, whichever page you use.

| | Version 1 | Version 2 |
|---|---|---|
| Page | [main/index.html](https://agenticplace.pythai.net/marketspace/main/index.html) | `main/minter-v2.html` |
| Is it live | **yes** | **no**: on 2027-01-01 the page was not on the site. It is on the public branch `mindx/new-today-minter-v2` |
| What it adds | every part a toggle, any order, one total in PAI | a table of each length's price beside what the contract holds now; how long the name is yours; payments to your wallet |
| Price rule it shows | the contract's own | up to six letters, one ETH divided by the letters; from seven, halved for each letter more; free where that is under one US dollar |

Version 2 also says how long a name is yours: mindx.eth has a mandate of one hundred years, and anyone, not only its holder, can pay to extend it. A time-locked fund that extends it every five years is planned, and not yet made.

## Three sets of prices, one contract

The contract has nine prices: one for 1 to 3 letters, one each for 4 to 10, and one from 11 up. Three sets have been written for it. Only the first is on chain.

| Letters | On the contract now | Version 2's rule | The rule of 2027-01-01 |
|---|---|---|---|
| 1 to 3 | 0.1618 ETH | 1 ETH | 0.87 dollars in ETH |
| 4 | 0.01618 | 0.25 | the same |
| 5 | 0.01618 | 0.2 | the same |
| 6 | 0.01618 | 0.1667 | the same |
| 7 | 0.001618 | 0.0833 | the same |
| 8 | 0.001618 | 0.0417 | the same |
| 9 | 0.001618 | 0.0208 | the same |
| 10 | 0.000632 | 0.0104 | the same |
| 11 and more, until free | 0.000632 | 0.0052 | the same |
| Free from | 13 letters | 14 letters | 13 letters |
| Fee to make a free name sovereign | 0.000632 ETH | unchanged | 0.87 dollars in ETH |

- "On the contract now" was read from Ethereum on 2026-12-31.
- The rule of 2027-01-01 replaces the ladder of 2026-12-31, which was never signed. 0.87 dollars was 0.000539 ETH when read on 2027-01-01, with ETH at 1,614 dollars. The contract holds the amount of ETH, so its dollar value moves with ETH until it is set again. Every priced name is sovereign from its mint. The minter shows the whole cost of a transaction in PAI: the price, the service fee and the gas.
- Version 2's rule and the rule of 2027-01-01 are **unsigned**. Their calls are kept in `deploy/minter-v2.prices.json` and `deploy/mindx-prices-proposed.json`.
- Putting either on chain takes the signature of mindx.eth, from the [control room](https://agenticplace.pythai.net/marketspace/main/admin.html). See [The OVERLORD handoff](handoff.md).
- The two cannot both be on the contract. Choosing a version's prices is choosing which calls mindx.eth signs.

A name you pay for is sovereign in every version. A free name is still your mint, and stays ordinary until the sovereign fee is paid: see [Sovereign names](sovereign.md).
