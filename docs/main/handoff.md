# The OVERLORD handoff

A live deployment is the OVERLORD's signature, never a script's and never an agent's. This page says what has been signed and what waits. The state column was read from the chains on 2026-12-31 where it says so; the rest is from the records.

## Signed

| Launch | Chain | Signer | When | Read today |
|---|---|---|---|---|
| The prefix minter of mindx.eth, nine steps | Ethereum | mindx.eth | 2026-12-25 | open, locked, payee bankon.eth |
| iNFT, Agency, THOT, THlNK, dNFT and companions, ten contracts | Base | bankon.eth | by 2026-12-29 | code at all ten; not paused |
| mindx.eth moved to its present wallet | Ethereum | its earlier holder | 2026-12-25 | held by 0x6660…0666 |

## Waiting for bankon.eth

| What | Chain | State | Blocked by |
|---|---|---|---|
| **The PAI bridge**: 21 signatures on Base, 25 on Hedera | Base, Hedera | rehearsed on copies of both mainnets, 2026-12-29 | five items below |
| The agent contracts | Ethereum | rehearsed; addresses reserved | the OVERLORD's decision, and gas |
| The agent contracts | 0G Aristotle | rehearsed | the OVERLORD's decision |
| The agent contracts | Hedera | rehearsed | the OVERLORD's decision, and HBAR |
| BANKON PYTHAI, the token | Ethereum | prepared, reviewed in house | the OVERLORD's decision |
| MASTERMIND, the token | Ethereum | prepared, reviewed in house | the OVERLORD's decision |

## Waiting for mindx.eth

| What | State |
|---|---|
| **New name prices**, asked on 2027-01-01: 0.87 dollars in ETH for every name of 1 to 12 letters, sovereign included; free from thirteen letters, for gas and the service fee; and 0.87 dollars to make a free name sovereign. This replaces the ladder asked on 2026-12-31, which was never signed | not signed. The contract holds amounts of ETH, so each is 0.87 dollars on the day it is set and moves with ETH after that; the calls are prepared in `deploy/mindx-prices-proposed.json`, and [the control room](https://agenticplace.pythai.net/marketspace/main/admin.html) fills them in at the day's price of ETH for the controller to sign |

Until then the prices are those in [The prefix minter](prefix-minter.md), and the minter page always shows what the contract says.

## The bridge: what is missing

`node ops/handoff.mjs mainnet` reads the files and both chains and signs nothing. On 2026-12-31 it said **NOT READY, 5 waiting**:

| | For whom |
|---|---|
| Six watchers seated in the network file: none yet | operator |
| A guardian apart from the owner | **OVERLORD** |
| An address of its own for the carrier | operator |
| HBAR in the owner's Hedera account: 14.49 held, about 135 needed | **OVERLORD** |
| 100 USDC for the well on Hedera | **OVERLORD** |

It found in order: the contracts committed and rehearsed, every address free on both chains, the factory in place on Base, enough ETH on Base, and USDC at a dollar.

Only the OVERLORD can say: that an alarm reached every channel, that the guardian can act within the hour, that a second machine built the same bytecode, where the page lives, and that no outside auditor has read the contracts.

## Doors that open one way

| | |
|---|---|
| The names lock | signed. mindx.eth can never be given another registry while it stays registered |
| The names payee | signed. Only bankon.eth can change it |
| Every deployment | spends its salt on that chain: the address cannot be used again |
| The Agency's gas figures and fee floor | fixed at deployment |
| The companions on Base | tied to this iNFT and this THOT for good |

## The records, whole

- [The OVERLORD handoff: the PAI bridge](rec-bridge-handoff.html), with [launch day](rec-bridge-launch.html) and [the guardian](rec-bridge-guardian.html)
- [The OVERLORD handoff: the marketspace's contracts](rec-overlord-handoff.html)
- [The OVERSEER handoff: opening yourname.mindx.eth](rec-overseer-handoff.html)

All records: [Records](records.md).
