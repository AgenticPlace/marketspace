# bankon.ar.io: a name on ar.io, and its minter

**bankon.ar.io** and **bankon.eth** are two different things. They share a word and nothing else: not a network, not a key, not a contract, not a price.

| | bankon.eth | bankon.ar.io |
|---|---|---|
| What it is | a name in ENS | a name on ar.io |
| Where it lives | Ethereum | Solana, with its pages on Arweave |
| Who holds it | the OVERLORD's Ethereum wallet, `0x10f7…D169` | the Solflare wallet, on Solana |
| What it does | signs deployments on Base, and receives what the mindx.eth minter earns | has names minted under it |
| Names under it | none. [It mints no names](bankon-eth.md) | yes: `yourname_bankon` |
| What a name looks like | | `https://yourname_bankon.ar.io/` |
| What a name costs | | a small deposit in SOL and the network's fee; the slot is already paid for |
| Who mints | | the Solflare wallet, or a controller it has added |

Holding one gives no right over the other. A name under bankon.ar.io is not a name under bankon.eth, and is not a mindx.eth name. For names on Ethereum, see [Mint yourname.mindx.eth](name.md).

## The minter, as it is today

The bankon.ar.io minter is the [permanent names page](https://agenticplace.pythai.net/marketspace/main/names.html?name=bankon) with **bankon** chosen. Its heading reads "Mint a bankon name".

Read from that page on 2027-01-01:

- bankon has **217 slots**, and all 217 were free. A [slot](slots.md) is room for one name.
- Checking a name, making its page and asking for a name are free and need no payment.
- The owner of bankon mints. Anyone else presses **SUBMIT**, which sends the name to the owner, who decides.

The page reads these numbers live, so the page is right where this chapter and the page differ.

## An example: `yourname_bankon`

1. Open the page with bankon chosen. The picker beside the slot count offers the other names.
2. Type `yourname`. The page answers at once, for example: "`https://yourname_bankon.ar.io/` is free: it can be minted".
3. Make the page the name will show: publish a file or a folder, or use the simple page the minter makes. Files up to about 105 KB each are normally free.
4. Connect a Solana wallet (Phantom, Solflare or Backpack).
5. If your wallet is the owner or a controller, **MINT** runs a dry run first and then asks for one signature. If it is not, **SUBMIT** signs one message, sends nothing on chain and costs nothing.

The name token on Solana decides who may mint, not the page. A mint from any other wallet is refused by the token itself.

## What is yours, and what is not

The page on Arweave is beyond anyone's reach, and nobody can delete it. The record that points `yourname_bankon` at it can be changed by you, and also by the owner of bankon. If you need a name that nobody else can change, that is a sovereign mindx.eth name: see [Sovereign names](sovereign.md).

## Read next

- [Slots and submissions](slots.md): what a slot is, what each action costs, and how a request reaches the owner.
- [Permanent pages and ar.io names](permaweb.md): what Arweave keeps, and what it is not for.
- [Who signs](signers.md): the three wallets and why they are kept apart.
