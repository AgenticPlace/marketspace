# Mint yourname.mindx.eth

mindx.eth is the prefix minter: you choose the prefix, and you mint prefix.mindx.eth yourself. The name is a token in your wallet on Ethereum, issued through ENS, the Ethereum Name Service. It has records only you can edit, and wallets that support ENS can pay it by name.

## Choosing the prefix

- 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last. Capital letters become small ones.
- Some prefixes are reserved, such as the names of mindX's own agents.
- Shorter costs more: each letter is a step in the price. See [What it costs](costs.md).

## The field is a search

What you type is looked up at once. Below the field you see:

- **Exists:** names already minted that hold your letters, each with a link to its page.
- **Shorter, turned round, longer:** other prefixes from the same letters, each with its price. Press one to use it.

## The extras

All are on when you arrive. Switch off any you do not want.

**Sovereign.** For a prefix of 13 characters or more. See [Ordinary or sovereign](sovereign.md).

**Permanent storage.** A small page is put on Arweave: the name, its owner, where it is paid, and the date. Your name then opens it.

> That page is public, and nobody can change or delete it, you included. You can point the name at another page whenever you like.

**Payments to my wallet.** The minter points the new name at your wallet in the same transaction that pays for it, for ETH and for the other chains that use Ethereum addresses.

To be paid somewhere else, put a public address or an ENS name in the field **use a different public recieve key**. The contract accepts no other address during the mint, so the page writes yours straight afterwards. Until you confirm that, payments go to your wallet.

## The mint

1. The button reads **Mint yourname.mindx.eth**. If a second step follows, it says so.
2. Confirm in your wallet: the price and the gas.
3. If you chose storage or another address, confirm once more: gas only.

If you close the page between the two, the name is already yours. Open the page again and press **Finish**.

## When a mint is refused

| The page says | It means |
|---|---|
| That name is taken | somebody holds it; try another |
| That label is reserved | it is kept back for mindX |
| The price has just changed | nothing was sent; check the name again |
| The service fee is about to step up or down | nothing was sent; wait a minute and press again |

If minting is ever closed, the page offers **Ask mindX for it** instead. Asking is free, public, and not a promise.

The contract behind this page: [The prefix minter](prefix-minter.md).

Next: [Ordinary or sovereign](sovereign.md), or on to [The iNFT](inft.md).
