# Slots under overlord, and how to submit a name to the OVERLORD

Written 2026-12-10. The page is the [Names page](https://agenticplace.pythai.net/marketspace/names.html): it reads
every number below live, so where this page and that one differ, the page is right.

## What overlord is

`overlord` is a permanent name on [ar.io](https://ar.io), the access network for Arweave. It opens
<https://overlord.ar.io/> on every ar.io gateway. A name under it is called an **undername** and is written with an
underscore: `yourname_overlord`, which opens `https://yourname_overlord.ar.io/`. The page it opens is stored on
Arweave, and stays there for good.

The name is held on Solana mainnet by a name token (an ANT). Its owner is the OVERLORD. The page also mints under
the other names we hold (bankon, dreamodus, spintrade, deltaverse) with `?name=` or the picker beside the slot
count; everything here holds for each of them, with its own count.

## Slots

A **slot** is room for one undername. The owner bought the name's slots once, with the name, and keeps them for good:
`overlord` has **111**. The page shows how many are **available** (not yet used), in large type above the form, and
a meter of how many are used.

| What you do | Slots it takes | What it costs |
|---|---|---|
| Mint a new name | one | a small SOL deposit for the record's account, and the network fee |
| Point a name you already minted at a new page | none | the network fee |
| Remove a name | gives one back | the deposit comes back |

- The deposit is read from the network (Solana's rent for one record) and shown on the page beside the MINT button,
  also in PAI.
- When every slot is used, the owner can buy more with ARIO. The page reads today's price for one more slot from the
  network and shows it, in ARIO and in PAI.
- Removing a name frees its slot; what it pointed at stays on Arweave, because nothing on Arweave can be removed.

**Who can fill a slot.** Only the owner of the name, or a **controller** the owner added. The name token checks
this, not the page: a mint from any other wallet is refused by the token itself. The page runs every mint as a dry
run first, and says which you are when your Solana wallet connects.

## Submitting

Everyone who is not the owner or a controller **submits** a name to the OVERLORD instead.

1. **Make the page.** Publish your own files (one file, or a folder with `index.html`), or use *Make a simple page*.
   Files up to about 105 KB each are free and need no wallet. Larger files are paid for in USDC on Base or with Turbo
   credits, at a price the page shows first.
2. **Type the name** you want. The page says at once whether it is free.
3. **Connect your Solana wallet** (Phantom, Solflare, Backpack). The page sees that it is not the owner and shows
   **Submit to the OVERLORD** under the MINT button.
4. Optionally write a note for the owner, and give a different Solana address to own the name under *More options*.
5. **Press SUBMIT.** Your wallet asks you to sign one message. Nothing is sent on chain and nothing is paid.

What that does: the page puts a small JSON record on Arweave, signed by your wallet, that says which name, which
page, and which address should own it. It is free (far under the free size), public and permanent. Its tags make it
findable without any server:

| Tag | Value |
|---|---|
| `Type` | `overlord-submission` |
| `Base-Name` | `overlord` (or the name you minted under) |
| `Undername` | the name you asked for |
| `Target` | the Arweave id of your page |
| `Owner` | the Solana address that should own the name |
| `Signed-By-Owner` | `yes` when your wallet signed it |

The record itself:

```json
{ "type": "overlord-submission", "version": 1, "base": "overlord", "undername": "yourname",
  "name": "yourname_overlord", "target": "<43-character Arweave id>", "owner": "<Solana address>",
  "submitted": "2026-12-10T00:00:00.000Z", "note": "optional", "binding": "<optional: an iNFT binding's Arweave id>" }
```

**What the OVERLORD sees.** On the Names page with the owner's wallet connected, a **Submissions** card lists every
request under the name, read from Arweave by its tags. Each row shows whether it was **signed** by the wallet that
will own the name (the record's signing key is compared with its `Owner` tag), and whether the name is still open,
already minted as asked, or taken by someone else. **Fill in** copies a request into the form; MINT then runs the
dry run and opens the owner's wallet. A submission reaches the list within minutes to an hour, as gateways index it.

**What a submission is not.** It is a request, not a reservation. It does not hold the name: anyone the owner mints
first takes it. It obliges no one to mint. It cannot be withdrawn, because it is on Arweave; a later submission for
the same name supersedes it in practice.

## Binding the name to an agent (iNFT and THOT)

After a mint, or for a name you already hold, the **Bind the name to an agent** card ties the name to an iNFT
(the agent you can hold) and its THOT (the agent's memory):

1. A **binding record** on Arweave (tags `Type: named-nft-binding`, `Namespace: arns`, `Standard: iNFT|THOT`) that
   names the iNFT by chain, contract and number, its token-bound account, its agent id, its THOT root, and the name.
   Free. A submission made after it carries the binding's id, so the OVERLORD sees the agent behind the request.
2. The holder of the iNFT writes two attributes to the token through `iNFTAttributes`: `arns` (the name) and
   `binding` (`ar://` and the record's id). Each is a dry run, then one signature in the holder's Ethereum wallet.
3. Optionally the token's URI is pointed at `https://yourname_overlord.ar.io/agent.json`.

This follows [THOT_ECONOMY.md section 8](../../contracts/inft4/THOT_ECONOMY.md). The chains offered are those in
`www/chains.json` with the iNFT suite: Hedera testnet today; the livenet chains appear when the suite is deployed
there. Nothing here is audited.

## Prices in PAI

Every cost on the page is also shown in **PAI**, the unit of account of AgenticPlace: **1 PAI = 1 USDC**. The
conversion is done by PAI.oracle (`www/pai-oracle.js`): the asset's price in USD divided by USDC's price in USD, from
the same public source at the same moment (DeFiLlama, else CoinGecko), cached for a minute. It is for reading and
for records. A payment is always signed in its own asset, for the amount your wallet shows.

## Your transactions

Every mint, change, removal, controller change, publish, purchase, submission and binding sent from the page is
recorded under **Your transactions**: when, what, the name, the chain and transaction (linked to its explorer), what
it spent in its own asset, and the same amount in PAI at that moment. A deposit returned on removal shows as a
negative amount. Dry runs are not recorded. The list is kept in your browser only; export it as CSV for a
spreadsheet or JSON for everything. The chains hold the transactions themselves.
