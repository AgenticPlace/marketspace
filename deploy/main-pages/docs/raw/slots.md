# Slots and submissions

This is how names under an ar.io name are counted, minted and asked for. It holds for each of the four names the Solflare wallet owns: bankon, overlord, spintrade and deltaverse. The examples use bankon. It was first written for overlord on the test network book's site; [that page is kept whole](rec-overlord-slots.html).

## What a slot is

A **slot** is room for one name under a name such as bankon. A name under it is written with an underscore, `yourname_bankon`, and opens `https://yourname_bankon.ar.io/` on every ar.io server. The page it opens is stored on Arweave and stays there for good.

The owner bought the slots once, with the name, and keeps them for good. bankon has **217**; on 2027-01-01 all 217 were free. The [minter](bankon-ario.md) shows the live count in large type, with a meter of how many are used.

| What you do | Slots it takes | What it costs |
|---|---|---|
| Mint a new name | one | a small deposit in SOL for the record's account, and the network's fee |
| Point a name you already minted at a new page | none | the network's fee |
| Remove a name | gives one back | the deposit comes back |

- The deposit is Solana's rent for one record. The page reads it from the network and shows it beside the MINT button, also in PAI.
- When every slot is used, the owner can buy more with ARIO. The page reads today's price for one more slot and shows it.
- Removing a name frees its slot. What it pointed at stays on Arweave, because nothing on Arweave can be removed.

## Who can fill a slot

Only the owner of the name, or a **controller** the owner has added. The name token checks this, not the page. The page runs every mint as a dry run first, and says which you are when your Solana wallet connects.

## Submitting a name

Everyone else **submits** a name to the owner.

1. **Make the page.** Publish your own files (one file, or a folder with `index.html`), or use the simple page the minter makes.
2. **Type the name** you want. The page says at once whether it is free.
3. **Connect your Solana wallet.** The page sees that it is not the owner and shows **SUBMIT** under the MINT button.
4. Optionally write a note for the owner, and give a different Solana address to own the name.
5. **Press SUBMIT.** Your wallet asks you to sign one message. Nothing is sent on chain and nothing is paid.

The page then puts a small record on Arweave, signed by your wallet, that says which name, which page, and which address should own it. It is free, public and permanent, and its tags make it findable without any server:

| Tag | Value |
|---|---|
| `Type` | `overlord-submission` |
| `Base-Name` | `bankon`, or the name you asked under |
| `Undername` | the name you asked for |
| `Target` | the Arweave id of your page |
| `Owner` | the Solana address that should own the name |
| `Signed-By-Owner` | `yes` when your wallet signed it |

```json
{ "type": "overlord-submission", "version": 1, "base": "bankon", "undername": "yourname",
  "name": "yourname_bankon", "target": "<43-character Arweave id>", "owner": "<Solana address>",
  "submitted": "2027-01-01T00:00:00.000Z", "note": "optional" }
```

**What the owner sees.** With the owner's wallet connected, a **Submissions** card lists every request under the name, read from Arweave by its tags. Each row shows whether it was signed by the wallet that will own the name, and whether the name is still open, already minted as asked, or taken. A request reaches the list within minutes to an hour.

**What a submission is not.** It is a request, not a reservation. It does not hold the name, it obliges no one to mint, and it cannot be withdrawn, because it is on Arweave. A later submission for the same name replaces it in practice.

## Binding the name to an agent

After a mint, the page can tie the name to an iNFT and its THOT: a binding record on Arweave, then two attributes written to the token by its holder, each after a dry run. The chains offered are the ones the page lists. See [Mint an iNFT](inft.md) and [Mint a THOT](thot.md).

## Prices in PAI, and your record

Every cost on the page is also shown in **PAI**; 1 PAI is 1 USDC. That figure is for reading. A payment is always signed in its own asset, for the amount your wallet shows. See [Paying in PAI](paimint.md).

Everything you send from the page is listed under **Your transactions**, kept in your browser only, and can be saved as a file.
