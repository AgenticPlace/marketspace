# Solana wallets on the names minter: Solflare, Phantom and MetaMask

The [names minter](https://agenticplace.pythai.net/marketspace/names.html) mints names on ar.io, and ar.io's names are kept on **Solana**. MetaMask and MetaMask Flask began as Ethereum wallets and now hold Solana accounts too. This chapter says how the two sides of one wallet meet on that page, where it stops, and what gets it going again.

## New to crypto: get a wallet first

A **wallet** is a small program in your browser that holds your keys. A key proves an address is yours, the way a signature does. The names minter never sees your keys: it asks the wallet, and the wallet asks you.

You need one wallet. Get it from the wallet's own site and nowhere else.

| Wallet | Its own site | Good for |
|---|---|---|
| **Solflare** | [solflare.com/download](https://www.solflare.com/download/) | Solana only. The simplest start for a name on ar.io |
| **Phantom** | [phantom.com/download](https://phantom.com/download) | Solana first, and other networks as well |
| **MetaMask** | [metamask.com/download](https://metamask.com/download) | Ethereum first, with a Solana account too. Choose it if you will also mint under mindx.eth |
| **MetaMask Flask** | [MetaMask's page on installing Flask](https://docs.metamask.com/snaps/get-started/install-flask/) | MetaMask's version for developers. Not for a first wallet |

Each link was checked on 2027-01-01. Each site sends you to your browser's extension store for the install. Start from the wallet's site, not from a search in the store: copies with the same name and picture are made to steal.

Then, once:

1. **Create a new wallet** in the extension. It shows a **recovery phrase** of 12 or 24 words.
2. **Write the words on paper** and keep the paper. The words are the wallet. Whoever has them has everything in it, and nobody can give them back to you if they are lost.
3. **Never type the words into a web page**, and never send them to anyone. No page of ours asks for them. The wallet itself asks only when you restore it.
4. **Choose a password.** It unlocks the extension on this computer. It is not the recovery phrase.

You do not need to buy anything to ask for a name. The wallet can stay empty.

### These are hot wallets: wallets for doing things

All four are **hot wallets**. A hot wallet keeps its keys on a computer that is connected to the internet, so that it can sign the moment you press a button. That is what makes it useful here, and it is also its risk: whatever reaches that computer or that browser can try to reach the keys.

Call it your **action wallet**: the one you act with.

| | Hot wallet, the action wallet | Cold wallet |
|---|---|---|
| Where the keys are | in the browser extension, on a computer that is online | on a device or on paper, kept offline |
| What it is for | connecting to pages, signing in, minting, paying small amounts | keeping what you do not mean to move |
| How fast | a press | slow, on purpose |
| What to keep in it | only what you are ready to use | the rest |

**Safe today, not fortified.** These wallets work and are in wide use, and nothing is known here against them. What we keep watch over ourselves is shown in the open at [WATCHER](https://watcher.pythai.net/): every crossing of the PAI bridge, as it happens. That watch covers our bridge; no one watches your wallet but you.

None of them is **fortified** against a determined attacker. A hot wallet trusts the browser and the computer it runs in, and it signs with the kind of key that a large quantum computer would break. The measure we hold our own work to, and where each kind of key stands against it, is at [cypherpunk.pythai.net](https://cypherpunk.pythai.net/). See [Learn more](#learn-more-cypherpunk4096-and-quantum-compliance) at the end of this chapter.

How to use an action wallet well:

- **Keep little in it.** For a name on ar.io a client needs nothing in it at all. An owner needs a little SOL for the deposit and the fee.
- **Read what the wallet shows before you approve.** Connecting shares your address. Signing a message sends nothing. A transaction spends: the wallet shows the amount.
- **One wallet for acting, another for keeping.** Anything of value that you are not using belongs in a wallet that is not connected to pages.
- **Disconnect when you are done.** On the names minter, **Log out** ends the wallet's connection to the page.


## A new client, start to finish

A new client needs a Solana wallet in the browser and nothing else: no SOL, and no name yet. Publishing a small page and asking for a name are free. These are the steps with each of the three wallets.

### The same steps for every wallet

1. Open the [names minter](https://agenticplace.pythai.net/marketspace/names.html) and press **Connect wallet**. The page lists the Solana wallets it found in this browser.
2. Press the row of your wallet. Only that wallet is asked.
3. Approve in the wallet. This shares your Solana address with the page. Nothing is signed and nothing is spent.
4. The tag beside **Connect wallet** now shows the wallet's name and your address, and the page says which you are: the owner, a controller, or a client. A client cannot mint under the name itself, and **submits**.
5. Type the name you want. The page says whether it is free.
6. Make its page, or keep the template. A page under 105 KB is published free, from the browser.
7. Press **SUBMIT**. Your wallet asks you to sign a **message**: it sends nothing on the chain and costs nothing. The request goes to the owner of the name, who mints it to your address.

Where a price is set for names, the page shows it and offers to buy in place of submitting.

### With Solflare

Solflare is a Solana wallet and nothing else, so there is one side to it and no network to choose.

- Step 2: press **Solflare**. It is first in the list.
- Step 3: Solflare opens its own window and asks to connect the site. If it is locked it asks for your password first. Press **Connect**.
- Step 7: Solflare shows the message to sign. Press **Approve**.

Solflare is also the wallet that owns the ar.io names today, so for the owner the same row mints in place of submitting.

### With Phantom

Phantom holds accounts on several networks, and shows itself to this page as a Solana wallet.

- Step 2: press **Phantom**.
- Step 3: Phantom asks for your password if it is locked, then asks to connect. Press **Connect**.
- If the page says Phantom "shared no Solana mainnet account", Phantom is in its testnet mode. Turn that off in Phantom's settings, under its developer settings, and press the row again.
- Step 7: Phantom shows the message. Press **Confirm**.

### With MetaMask or MetaMask Flask

MetaMask has two sides, and this is where a new client most often stops. The rest of this chapter is about it.

- Step 2: press **MetaMask** or **MetaMask Flask**. Or sign in with **CONNECT** at the top using MetaMask: the page then goes on to its Solana account by itself.
- Step 3: MetaMask asks for your password if it is locked, then shows its accounts. **Choose an account that has a Solana address**, and approve.
- If MetaMask does not open, press its icon in the browser's toolbar: its question is waiting there.
- If the page says it shared no Solana account, see [When it stops](#when-it-stops).
- Step 7: MetaMask shows the message. Press **Confirm**.

### The three side by side

| | Solflare | Phantom | MetaMask, MetaMask Flask |
|---|---|---|---|
| Networks it holds | Solana | Solana and others | Ethereum and others, and Solana |
| Row in the list | first | second | third and fourth |
| Solana account from the start | yes | yes | only if the chosen account has a Solana address |
| What most often stops a new client | nothing | testnet mode | a request left waiting, or a grant with no Solana account |
| Also signs in with CONNECT at the top | no: that is an Ethereum sign-in | with its Ethereum side | yes, and the page carries on to Solana |

This chapter is about the ar.io names: `overlord`, `bankon` and the others in [Permanent pages and ar.io names](permaweb.md). The mindx.eth minter is on Ethereum and needs none of this.

## Two wallets in one

MetaMask shows itself to a page twice, in two different ways.

| | The Ethereum side | The Solana side |
|---|---|---|
| How a page finds it | as an Ethereum wallet (EIP-6963, `window.ethereum`) | as a Solana wallet (the Wallet Standard), under the same name |
| What it offers | accounts on Ethereum, Base and the other EVM networks | one account on Solana: mainnet, devnet or testnet |
| What uses it here | **CONNECT** at the top of the page, which signs you in | the row **MetaMask** or **MetaMask Flask** under **Connect wallet**, which mints |
| What it signs | a message, to sign in; a USDC payment on Base for a large page | the Solana transaction that mints, changes or removes a name |

The page lists Solana wallets in this order: Solflare, Phantom, MetaMask, MetaMask Flask, then any other it finds.

## One grant for a site

MetaMask keeps **one grant** for each site. The grant lists networks, and under each network the accounts the site may use. Both sides of the wallet read and write that one grant.

- Signing in with **CONNECT** writes the Ethereum part.
- Pressing the wallet's row under **Connect wallet** asks for the Solana part.
- The Solana part can be in the grant with **no account** under it. Then the wallet answers the page with an empty list, and it does not open to ask again: as far as it is concerned the site has been answered.

That last case is the usual reason the page says a wallet "shared no Solana account".

## What the page does, in order

1. **You press the wallet's row.** The page asks the wallet for its Solana account. If the wallet is locked it asks for your password first.
2. **If the wallet is slow**, after five seconds the page says to open it from the browser's toolbar and approve. A page cannot open a wallet's window.
3. **If an earlier request is still waiting** in the wallet's window, MetaMask refuses the new one with "already pending". The page says where to look and asks again by itself for two minutes. Approve or close the waiting request and it carries on.
4. **If the wallet answers before its Solana account is shared**, which a wallet that was just unlocked can do, the page waits six seconds for the account to appear.
5. **If there is still none**, the page takes back the Solana part of the grant and asks afresh. MetaMask then opens on its choice of accounts. The Ethereum part stays: you remain signed in.
6. **If you sign in with CONNECT using MetaMask**, the page goes straight on to the same wallet's Solana account. It does this only for a sign-in you have just made, and only when one MetaMask is found among the Solana wallets.

When it works the tag beside **Connect wallet** shows the wallet's name and the start and end of its Solana address.

## What a page cannot do

- **Create a Solana account in MetaMask.** Only you can, inside the wallet: **Add account**, then **Solana**. If the accounts you chose have no Solana address, choose one that has.
- **Add Solana as a network.** On Ethereum a page can ask a wallet to add a network and its address (`wallet_addEthereumChain`); the chain board does this. The Solana side of the wallet has no such request, and needs none: Solana mainnet is built into MetaMask.
- **Give the wallet a Solana endpoint.** The wallet only signs. The page reads Solana and sends the signed transaction through its own endpoint, which you can change under **Solana endpoint** in the page's settings.
- **Open the wallet's window or answer its question.** That is a press on the wallet's icon in the toolbar.

## When it stops

| The page says | What it means | What to do |
|---|---|---|
| the wallet "has a request from this site waiting" | an earlier request was never answered | open the wallet from the toolbar, approve or close it; the page carries on |
| the wallet "is waiting for you" | its window is open behind the browser, or closed | open the wallet from the toolbar and approve, with a Solana account chosen |
| it "was asked again and still shared no Solana account" | the accounts offered have no Solana address | in the wallet, choose an account that has one, or add one, then press the row again |
| "That wallet shared no Solana mainnet account" | a wallet other than MetaMask is on devnet or testnet | choose mainnet in the wallet's own settings |
| "You closed the wallet. Nothing is connected." | you declined | press the row again when ready |

## What is kept

Nothing about the wallet is kept in the browser. A wallet connects only when you press its row or sign in, and leaving the page disconnects it. **Log out** tells the wallet to end the Solana part of the grant and takes back the Ethereum permission used for paying.

## Who may mint

Connecting a wallet does not make it a minter. Only the owner of the ar.io name, or a controller the owner has added, can mint under it; on Solana that is the Solflare wallet today. Any other wallet, MetaMask included, submits a name for the owner to mint, or buys one where a price is set. See [Slots and submissions](slots.md) and [bankon.ar.io and its minter](bankon-ario.md).

## Learn more: cypherpunk4096 and quantum compliance

**cypherpunk4096** is the standard we build to. It is public, and anyone may hold work to it. Its report on keys and quantum computers is at [cypherpunk.pythai.net](https://cypherpunk.pythai.net/).

The short of it:

- **What breaks.** The signatures and key exchanges that wallets use today rest on elliptic curves. A quantum computer large enough would break them. Hashes and ciphers hold.
- **Why it matters now.** Someone can record signed and sealed data today and open it when that computer exists. Recording costs almost nothing, so it is assumed to be happening.
- **Where a system stands.** The report gives each system one of three labels.

| Label | In plain words | Example from the report |
|---|---|---|
| **Tier-C** | classical keys, fixed in place. It needs a written plan | Bitcoin signing today |
| **Tier-A** | classical keys, but made so they can be replaced | smart accounts on Ethereum and Base |
| **Tier-Q** | a post-quantum signature live on mainnet | Algorand's Falcon accounts |

Our stance goes in three steps, and we say which step each thing is on:

1. **Quantum aware.** Know which keys would break, and say so in plain words. This chapter is that step for the wallets above: all of them sign with classical keys today.
2. **Quantum ready.** Build so that the way of signing can be changed without moving everything it protects. That is the report's Tier-A.
3. **Quantum compliant.** Sign with a post-quantum scheme, live. That is Tier-Q.

Nothing in this book is called quantum compliant. The wallets here are hot wallets with classical keys: good for acting, as long as you keep little in them and know what they are.

Read the whole report, with its sources and its working code, at [cypherpunk.pythai.net](https://cypherpunk.pythai.net/). The standard itself is at [github.com/cypherpunk4096](https://github.com/cypherpunk4096).
