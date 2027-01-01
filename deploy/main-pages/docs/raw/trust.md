# What is checked, and what is not

Plain answers, before you spend anything.

## Who can do what

| Can we… | Answer |
|---|---|
| …move your name, iNFT or THOT? | no |
| …edit your name's records? | no |
| …take back a **sovereign** name? | no |
| …take back an **ordinary** name? | **yes**, with no refund |
| …change the price of names, or close minting? | yes, for names not yet minted |
| …pause the iNFT contract? | **yes**, and most actions on iNFTs then stop until it is resumed |
| …stop or change a THOT? | no |
| …stop the PAI bridge, once it is live? | **yes**: its guardian can pause it for up to 7 days at a time. Turning PAI back into USDC is never stopped |
| …see your key? | no, it never leaves your wallet |

## What has been done

- What is live is listed with its signer and date in [What is live, and where](mainnet.md), and a script asks the chains whether that list is true.
- Each step was rehearsed on private copies of Ethereum and Base before it opened.
- The published source of our contracts matches the deployed code. See [Contracts](contracts.md).
- The pages run a free check before opening your wallet, and mark a step done only when the chain shows it.

## What has not

- **The PAI bridge is not on a mainnet.** It runs on test networks. See [The PAI bridge](bridge.md).
- **No outside audit** of any of our contracts. Do not put in more than you can afford to lose.
- The plan to keep mindx.eth paid for 100 years is **a plan**. What is paid today is 14 December 2032.
- Nobody can promise that Ethereum, Base, ENS or Arweave will last as long as the plan does.

## What we see

The pages have no account system and hold no key. Your browser asks public servers about the chain, and those servers can see your internet address and what was asked. Names, tokens and everything written on a chain are public, for good.

**Your transactions** on the minter is a list kept in your own browser. Clearing the browser's data clears it, so export it first if you need it for your books.

## Staying safe

- Check that the address begins with https://agenticplace.pythai.net/ before you connect.
- Read the amount and the network in your wallet, every time.
- Nobody from here will ask for your key or recovery words. Anyone who does is a thief.
