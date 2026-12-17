# The 100 year plan for names under mindx.eth

A roadmap, written 2026-12-16 UTC, audited 2026-12-17. **Nothing here is built, except where it says so.** It sets out how a name sold today can
still work in 100 years, what that costs, how the fees collected can pay for it, and what nobody can promise.

## In short

- `yourname.mindx.eth` is sold for **100 years**. It works only while **mindx.eth** itself is registered, and that is paid to **2032-12-14**. For a name sold today the gap is 94 years; the rule below aims at 96, to cover sales until late 2028.
- At ENS's prices today, closing the 94 years costs **about $423, once**, and the 96 years $432. Anyone may pay it, to ENS directly, and paid time cannot be shortened.
- **The six years already paid are enough to open sales.** The sales then pay for the rest.
- **68.3% of all revenue is used to extend mindx.eth until the 100 year renewal date is met.** The operator does this by hand at the beginning.
- After that, each further year of sales needs one more year of mindx.eth: **$4.50 to $8 a year**.
- **Whatever sales are, mindx.eth is renewed by 6 years every 5th year: 20 renewals from 2031 to 2126.** Once the 68.3% rule has met the date, this keeps it met, because it gains a year every 5 years.
- **[The agenda](100yearplan/README.md)** sets out one action each quarter, in three steps, from Q1 2027 to Q4 2127, with an annual goal for each year.
- Later, a small contract can take a share of the fees and do this without anyone being trusted.
- The record of who owned what can be stored on Arweave, whose fee is set to pay for **200 years** at today's costs.

## What has to last

| Layer | Lasts until | Who can extend it |
|---|---|---|
| Ethereum | while people run it | nobody alone |
| ENS | while Ethereum does | nobody alone |
| **mindx.eth** | **2032-12-14** | **anyone, by paying ENS** |
| the link from mindx.eth to its names registry | for good, after the lock (transaction 9) | not needed |
| `yourname.mindx.eth` | 100 years from its mint | only mindx.eth's holder today; see phase 4 |
| the owner's key | while the owner keeps it | the owner |

mindx.eth is the weak layer, and it is the cheap one to fix. If it lapses, every name under it stops resolving, sovereign or
not. ENS allows 28 days after the end to renew. After that somebody else can register mindx.eth, and the names are lost
in practice. The minter already stops selling if mindx.eth lapses (built and tested).

## What it costs

Read from ENS's price contract on Ethereum, 2026-12-16, for the label `mindx`. ENS is paid in USDC or DAI, not in ETH.

| Extend by | Price | Per year |
|---|---|---|
| 1 year | $8.00 | $8.00 |
| 2 years | $14.00 | $7.00 |
| 3 years | $16.50 | $5.50 |
| 6 years or more | $27.00 for 6 | **$4.50** |
| 94 years | $423.00 | $4.50 |
| 100 years | $450.00 | $4.50 |
| 200 years | $900.00 | $4.50 |

ENS counts a year as 365 days. The last discount step is at 6 years, so there is no gain in buying longer except safety from a
later price rise.

**Tested on a copy of Ethereum, 2026-12-16:** a stranger renewed mindx.eth by 94 years (to 2126-11-22) and then by 106 more
(to 2232-10-27). ENS accepted both, each for about 116,000 gas. There is no longest term in its code.

| To cover every name sold up to | mindx.eth must last to | Extend by | Cost |
|---|---|---|---|
| 2026-12-31 | 2126-12-07 | 94.0 years | $423 |
| 2027-12-31 | 2127-12-07 | 95.0 years | $428 |
| 2036-12-31 | 2136-12-07 | 104.0 years | $468 |

At $1,373 for one ETH (Chainlink, the same day), $423 is 0.31 ETH. That is 191 sovereign fees, or four names of 1 to 3
characters.

## The guarantee, in one rule

> **mindx.eth is always paid for at least as long as the newest name sold under it.**

Anyone can check it with two free reads: `getExpiry` of mindx.eth on ENS's .eth registry, and `getExpiry` of the name on
mindx.eth's registry. If the first is later than the second, the name is covered.

**Why prepaying is stronger than a promise**

- ENS's registry refuses to shorten an expiry, whoever asks (`CannotReduceExpiry`).
- ENS's .eth registry reports that nobody holds the rights to remove names from it (`isEmancipated()` is true, read the same day). `locked()` on the minter checks this too.
- It does not depend on us, our keys or our company being there.
- Renewing needs no permission. If we vanish, any name owner can do it.

## The 68.3% rule

Decided by the operator, 2026-12-16.

> **68.3% of all revenue is used to extend mindx.eth until the 100 year renewal date is met.**

| | |
|---|---|
| Revenue | everything the minter earns: the price of every name and every sovereign fee, counted when it is redeemed, before gas |
| The other 31.7% | the operator's, through the payee |
| The renewal date to meet | **2128-11-21**: 96 more years, so that every name sold until late 2028 is covered for its full 100 years |
| What that costs | $432 at ENS's price today, 0.31 ETH at $1,373 |
| Revenue needed | **$633, about 0.46 ETH**: 285 sovereign fees, or five names of 1 to 3 characters |
| Who does it | the operator, by hand, at the beginning; later the century fund (phase 3) |

If it takes longer than 2028, the date moves on with the newest name sold. The rule above decides, not the calendar.

**In steps, not all at the end.** ENS's best price starts at 6 years, so each time 68.3% of what came in reaches **$27** (about $40 of
revenue), mindx.eth can be extended by 6 more years. Sixteen such steps make the 96 years and cost the same as one payment. Each step is
safe at once from a later price rise, and buyers see the date move.

**It is the operator's word, not code.** The minter does not enforce it: it pays everything to the payee. What can be checked by anyone is
the result. Every sale, every `redeem` and every renewal is on Ethereum, so what came in can be set against what was spent on
mindx.eth. The table of renewals below is where it is shown.

| Date | Revenue redeemed | 68.3% of it | Extended by | mindx.eth paid until | Transaction |
|---|---|---|---|---|---|
| before launch | | | | 2032-12-14 | |

## The schedule: 20 renewals, and a quarterly agenda

Added 2026-12-17. **The 68.3% rule catches up; the schedule keeps up.**

- **20 scheduled renewals.** mindx.eth is renewed by 6 years (189,216,000 seconds, since ENS counts a year as 365 days) in the fourth quarter of every 5th plan year: 2031, 2036 and so on to 2126. That is 120 years in all, $540 at today's price. It is paid from the reserve. If the reserve is short, the operator pays, and anyone may.
- **Why every 5 years for 6.** Every new year of sales needs one more year of mindx.eth. The schedule adds 1.2. Once the 68.3% rule has reached the 100 year renewal date, the schedule alone keeps every name covered, with a margin that grows.
- **What the schedule alone does not do.** From 2032-12-14, the schedule reaches 2128-11-21 only at renewal 16, in 2106. The catch-up has to come from the 68.3% rule in the first years.
- **One action each quarter, in three steps.** Q1 records last year on Arweave, Q2 accounts for the revenue and applies the 68.3% rule, Q3 takes one subject in a ten-year rotation, and Q4 holds the scheduled renewal or the check of the rule. The three steps of each quarter are the steps of its one action.
- **The span.** The plan years are 2027 to 2126: 400 quarters, 1,200 steps, 100 annual goals. 2127 is added as the closing year, when the first names, sold in 2027, reach their 100 years: 404 quarters, 1,212 steps and 101 goals in all.

**[The agenda: the 101 annual goals, the 20 renewals and the four quarters](100yearplan/README.md).** One file per decade, from [2027 to 2036](100yearplan/2027-2036.md) to [2117 to 2127](100yearplan/2117-2127.md). All of it is written by [`build.py`](100yearplan/build.py) from the numbers read on the chain; change that file and run it again, never the pages it writes.

## The audit, 2026-12-17

Every number in this plan was checked again against Ethereum and ENS's source.

| What | Found | Done |
|---|---|---|
| mindx.eth paid until | `getExpiry(keccak("mindx"))` on the .eth registry: 1986613403, 2032-12-14 | holds |
| price of 6 years | `getRenewPrice("mindx", 189216000, USDC)`: 27.000071 USDC | holds; the agenda allows 1% over |
| the grace after expiry | `GRACE_PERIOD`: 2,419,200 seconds, 28 days | holds |
| USDC accepted | `isPaymentToken(USDC)` on the price contract: true | holds |
| mindx.eth's holder | `findOwner("mindx")`: `0x92d7…4871` | holds |
| a renewal is one call | ENS takes the payment with `transferFrom`, so the USDC must be approved first | corrected to two transactions |
| the years in the cost table | 94.1, 95.1 and 104.1 were rounded up from 94.04, 95.04 and 104.05 | corrected |
| 94 years and $423, against 96 years and $432 | both right, for different dates: a name sold today, and sales until late 2028 | both now stated |
| nothing renews if sales are slow | the 68.3% rule depends on sales | the 20 scheduled renewals |
| "each December" | one date a year, with no check in between | the quarterly agenda |
| owners read with `ownerOf` | ENS token ids carry a version, so `ownerOf` on the label's id gives nobody | `findOwner(label)` |

## Roadmap

### Phase 0. Decide (the operator)

1. **Decided:** grow into 100 years from sales, on the six years already paid.
2. **Decided:** 68.3% of all revenue until the renewal date is met.
3. Open: the share after that date is met. Keeping up then costs $8 to $14 a year. Suggested: 10%.
4. Open: what buyers are told. Suggested words are below.

### Phase 1. Reach 100 years, by hand, with no new code

mindx.eth is paid for six years already, so this does not hold up the launch. From the first sale on, the operator:

1. Redeems the minter's ETH and notes the amount.
2. Sets 68.3% of it aside, and changes it into USDC.
3. Each time that reaches $27, renews mindx.eth by 6 years or more, in ENS's own app or on ENS's registrar: an `approve` of the USDC, then `renew("mindx", 189216000, USDC, 0x0)`. Two transactions, because ENS takes the payment itself.
4. Checks the new expiry on the chain and adds a line to the table above.

It is done when mindx.eth is paid until 2128-11-21. Until then the names page should show the date it is paid until, read from the chain.

Gas is the one thing to watch: a renewal is about 116,000 gas, and the `approve` before it a little more. That is one cent at 0.07 gwei, the price on 2026-12-16, and about $2.70 at 17 gwei, the highest of the week before. If gas is high, wait and do two steps in one.

### Phase 2. A yearly habit, paid from sales

Once phase 1 is done, until phase 3 replaces it. [The agenda](100yearplan/README.md) puts these steps in the second and fourth quarters of each year:

1. Redeem the minter's ETH.
2. Change what is needed into USDC.
3. Renew mindx.eth so that the rule holds for the next two years of sales.
4. Publish one line: date, transaction, new expiry, what was collected, what was spent.

Cost: $8 to $14 a year. Buying 6 years at a time is $27.

### Phase 3. The century fund, a small contract

It does phase 2 by itself, and lets buyers stop trusting us for it: the 68.3% becomes code. **The minter needs no change:** the payee can be any
address, and the payee itself may call `redeem`.

```
 sales ─► minter ──redeem()──► century fund ──► ENS's registrar: renew("mindx")
                                   │
                                   └─ what is over ─► the mindx.eth wallet
```

| Call | Who | What |
|---|---|---|
| `collect()` | anyone | has the minter pay out to the fund, keeps the share, passes the rest to the mindx.eth wallet |
| `extend()` | anyone | if the rule needs it, changes ETH into USDC and renews mindx.eth |
| `covered(label)` | anyone, free | is mindx.eth paid past the end of this name |
| `share()` | anyone, free | 68.3% until the renewal date is met; after that the share decided in phase 0 |

**Rules it must keep**

- The reserve can go to one place only: ENS's registrar, to renew mindx.eth. There is no withdrawal, for us either.
- A price check on the ETH to USDC trade against an independent price feed, with a small limit per trade, so nobody can profit from triggering it.
- ENS may replace its registrar in the next 100 years. The fund accepts a new one only if ENS's own .eth registry gives that contract the right to renew, and only after a public delay of 90 days.
- The same care for the token ENS is paid in.
- If the fund ever fails, mindx.eth can set another payee, and anyone can still renew by hand. The fund can never stop renewal.

**Keep little in it.** Money already paid to ENS is safe from a bug and from a price rise. Money waiting in the fund is not. So it
should renew early and hold only the next step.

How it fits the minter: [How a contract can own another contract](https://github.com/AgenticPlace/marketspace/blob/c9d7c2e/docs/reference/CONTRACT_OWNERSHIP.md). Setting the fund as payee
is one transaction, and can be undone by mindx.eth. That means the fund is a promise until it is also made permanent. The
paid years are permanent at once.

### Phase 4. Names that can be extended past 100 years

The minter's 100 years is fixed in its code. The names registry lets whoever holds its renewal right lengthen any name, and
mindx.eth's holder has that right and can give it on.

1. A renewal desk: a contract that holds **only** the renewal right. It can lengthen a name and can do nothing else to it.
2. Any name's owner pays it a small fee to add years, up to the end of mindx.eth.
3. The fee goes through the century fund, which first extends mindx.eth.

It must refuse names that have ended, or the old owner could be brought back over a new sale. With mindx.eth paid 200 years
ahead (about $900 at today's price), names could run for 200 years.

### Next: the minter on Arweave

Soon, and before phases 3 to 5. The page where names are minted goes onto Arweave, so that buying and managing a name does not depend
on our server.

**What goes there is the page, not the contract.** The minter's contract lives on Ethereum and stays there. The page is what people see; their
wallet signs, and Ethereum does the rest.

What it needs, read from the page as it is today:

| Part | Today | For Arweave |
|---|---|---|
| the page, its script and style | about 140 KB, in several files on our server | uploaded together, with links that work from any address |
| viem, the library that talks to Ethereum | our own copy, beside the page | uploaded with it: 308 KB, the largest part. All of it together costs about one cent at today's price |
| the settings, with the contract's addresses | a file that is read when the page opens | uploaded with it, **after** the contract is on Ethereum |
| reading Ethereum | one public node | a list of several, which the visitor can change, because any one will be gone in 100 years |
| sign-in and name requests | our server | optional. Without it, minting, sovereign names and managing a name must still work |
| menus and links to other pages | same folder | full addresses |

An upload can never be changed. A new version is a new upload, and an ArNS name such as one on ar.io points to the newest. The fingerprint of
each version belongs in this repository, so that anybody can tell ours from a copy.

### Phase 5. The 200 year record, on Arweave

ENS says who owns a name now. Arweave can keep the proof of it when nothing else is left. See the next section.

## The Arweave 200 year plan

Arweave is a storage network with one payment, at upload. In its own words:

> "Users pay for 200 years worth of replicated storage at present prices, such that only a 0.5% Kryder+ rate is sufficient to
> sustain the endowment for an indefinite term, in the absence of token price changes."
> ([Arweave lightpaper](https://www.arweave.org/files/arweave-lightpaper.pdf), section 5)

In plain words:

- The fee pays for **20 copies for 200 years at today's storage cost**. Most of it goes into a shared pool, the endowment.
- Miners are paid from the pool over time, for proving that they still hold the data.
- If storage gets cheaper by 0.5% a year or more, the pool should never run out. The paper puts the past average near 38.5% a year.
- **200 years is how the price is worked out. It is not a warranty.** The pool is held in AR, so it also depends on the price of AR, and the network has to keep running.

**The same idea, used for mindx.eth:** pay a long time ahead once, at today's price, and let later income push it further.

| | mindx.eth on ENS | A record on Arweave |
|---|---|---|
| Paid | ahead, for chosen years | once |
| Keeps | the name working | a copy of the data |
| 200 years cost, at today's prices | about $900 | about $0.02 for 1 MB, $20 for 1 GB |
| If the payment runs out | the name can be taken by others | fewer miners are paid to keep it |
| Can be changed later | yes, that is its purpose | no, that is its purpose |

Prices read 2026-12-16: 0.0107 AR for 1 MiB and 10.95 AR for 1 GiB from [arweave.net/price](https://arweave.net/price/1048576),
at $1.80 for one AR.

**Arweave does not keep a name alive.** It cannot renew mindx.eth or answer for ENS. It keeps the evidence.

**What to store**

| What | When | Why |
|---|---|---|
| the contracts' source, how they were built, and their addresses | once, after launch | anyone can check or rebuild them |
| this plan and the terms of sale | once, and when they change | what was promised, with a date nobody can alter |
| the list of names: label, owner, sovereign or not, expiry, at a named block | every year | who owned what, if ENS or Ethereum were ever lost |
| the names page itself | when it changes | a way to mint and manage names without our server |
| each renewal of mindx.eth | when it happens | the history of the guarantee |

Each yearly list carries the fingerprint of the one before and a signature from mindx.eth, so a missing or altered year shows.
It holds only what the chain already shows to everybody, and **nothing stored there can be deleted**, so nothing personal may ever
be added.

## What buyers should be told

Suggested for the names page:

> 68.3% of all revenue goes to extending mindx.eth until every name is covered for its 100 years.
>
> Your name is yours for 100 years. It works while mindx.eth is registered, which is paid until [date read from the chain]. Anyone
> can extend mindx.eth, including you. Your name's own 100 years can be extended only by mindx.eth.

The date is 2032-12-14 today. It should be read from the chain, never typed in.

## What nobody can promise

| Risk | What helps | What is left |
|---|---|---|
| ENS raises its price | paying years ahead | later years cost more |
| ENS replaces its contracts | paid years stand in the registry; the fund can follow with a delay | a move to a new system may need action by us |
| the mindx.eth key is lost | renewal needs no key; sovereign names do not need it | nobody can remove bad actors, set prices or extend names |
| the mindx.eth key is stolen | the lock; sovereign names; the thief cannot shorten what is paid | ordinary names could be removed, and the payee changed |
| mindx.eth is sold | the same protections hold against the new owner | the new owner runs the sales |
| USDC or DAI fails | either one works with ENS today | ENS would have to accept another |
| Ethereum or ENS ends | the record on Arweave | the names no longer resolve |
| Arweave ends | copies elsewhere; the files are ordinary files | the same as for any archive |

"Guaranteed for 100 years" would be too strong. **"Paid for 100 years, and checkable"** is true after phase 1. Until then:
**"paid until 2032, and 68.3% of revenue extends it"**.

## Order of work

| Phase | Needs | Built | Depends on |
|---|---|---|---|
| 0 Decide | the operator | no | nothing |
| 1 Reach 100 years | 68.3% of revenue, by hand, until about $432 is spent | no code needed | sales |
| Next: the minter on Arweave | the page made to stand alone, one upload | not built | the contract on Ethereum |
| 2 Yearly habit | the agenda's Q2 and Q4, by hand | no code needed | sales |
| The 20 scheduled renewals | about $27 every 5 years at today's price | no code needed | nothing |
| 3 Century fund | a contract, tests, an outside review | not built | steady sales; 2 is enough until then |
| 4 Renewal desk | a contract, tests, an outside review | not built | 3, or 1 alone |
| 5 Arweave record | an export script and one upload a year | not built | launch |

Phase 5 does not have to wait for 3 and 4. It is the cheapest after phase 1 and can start with the launch.

## Links

**Arweave and its 200 years**

- [Arweave lightpaper](https://www.arweave.org/files/arweave-lightpaper.pdf) (2023), section 5: the endowment, 200 years and 20 copies
- [Arweave yellow paper](https://arweave.org/yellow-paper.pdf), section 3.2.4: how the endowment pays miners
- [The storage endowment explained](https://permaweb-journal.ar.io/article/storage-endowment-explained.html), The Permaweb Journal
- [What is Arweave?](https://ar.io/articles/what-is-arweave/), AR.IO
- [A simulation of the endowment](https://hackmd.io/@YTnQkIXiSgyoU2Gnfq6BGg/ry5zORx7j): a community study, not the protocol's own
- [Arweave](https://arweave.org) and the [AR.IO documentation](https://docs.ar.io)

**ENS**

- [The .eth registrar](https://docs.ens.domains/registry/eth): registration and renewal
- [ENSv2](https://docs.ens.domains/ensv2) and [the deployed contracts](https://docs.ens.domains/learn/deployments)
- On Ethereum: the registrar [`0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81`](https://etherscan.io/address/0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81), its price contract [`0x76F29609A363a8A1a2a6abe2e859C0F8916Af469`](https://etherscan.io/address/0x76F29609A363a8A1a2a6abe2e859C0F8916Af469)

**Ours**

- [The agenda](100yearplan/README.md), from Q1 2027 to Q4 2127, and [`build.py`](100yearplan/build.py), which writes it
- [SovereignNames, the minter](https://github.com/AgenticPlace/marketspace/blob/c9d7c2e/ens/contracts/src/sovereign_names.md)
- [The names registry](https://github.com/AgenticPlace/marketspace/blob/c9d7c2e/ens/vendor/registry/UserRegistry.md)
- [How a contract can own another contract](https://github.com/AgenticPlace/marketspace/blob/c9d7c2e/docs/reference/CONTRACT_OWNERSHIP.md)
