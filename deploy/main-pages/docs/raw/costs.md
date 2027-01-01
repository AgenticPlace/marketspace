# What it costs

Two things: the **price**, if there is one, and **gas**, which goes to the network and not to us. The page adds up both, for everything you have switched on, and shows the total in PAI before you confirm anything. 1 PAI is 1 USDC. The figures here were read from the contracts on 2026-12-29; the page reads them live, and the page is right if they differ.

## A name, on Ethereum

Each letter is a step. The row of boxes under the field shows the price of every length, and your letters fill it as you type.

| Length of the prefix | Price, once | Sovereign? |
|---|---|---|
| 1 to 3 characters | 0.1618 ETH | from the mint |
| 4 to 6 characters | 0.01618 ETH | from the mint |
| 7 to 9 characters | 0.001618 ETH | from the mint |
| 10 to 12 characters | 0.000632 ETH | from the mint |
| 13 characters or more | no price, only the service fee | yes, for 0.000632 ETH once; switch **Sovereign** off to leave it out |

- It is paid once. There is no yearly fee to you.
- The **service fee** applies only to names of 13 characters or more. It is small and follows the gas price, and the page shows the exact amount.
- What "sovereign" means is in [Ordinary or sovereign](sovereign.md).

## With the name

| Extra | Price | Also needs |
|---|---|---|
| Payments to your own wallet | nothing | nothing: the mint does it |
| Permanent storage | nothing | one more confirmation, gas only |
| A different receiving address | nothing | the same confirmation, shared with storage |

## The agent, on Base

| Step | Fee | Transactions |
|---|---|---|
| iNFT | one mint fee that follows the gas price, shown first | three: mint, release, open its account |
| Listing | none; the list is not ours | one |
| THOT | none | one |
| dNFT | none | one |

**Joined together** is one more confirmation on Ethereum: it writes the agent's numbers into the name. The total counts it whenever you take a name and an agent.

## How the total is made

The price, the fees and the gas prices are read from the chains at that moment. The gas of each part was measured on copies of the chains, with a tenth added, so your wallet will usually show a little less. If any figure cannot be read, the page says so and gives no total. The second THOT of the [six steps](start.md) comes later in an agent's life and is not counted.

**You may see twice the mint fee in your wallet.** The fee can move between the check and the send, so the page sends double and the contract returns the rest in the same transaction.

## If a transaction fails

Gas for a failed transaction is spent; the price is not. The page's free dry run catches most failures beforehand.
