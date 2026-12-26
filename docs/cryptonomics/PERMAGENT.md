# The permagent

A **permagent** is a permanent agent: an agent whose name, body, memory and home are each kept on a public
network that no single operator can switch off, and whose owner is whoever holds its wallet.

This document describes the concept and the "ground floor" protocol that delivers one, using only contracts
that are already deployed. It is a working design. Where something is not built or not tested, it says so.

## Where it comes from

- [THOT and the knowledge economy](../../contracts/inft4/THOT_ECONOMY.md): the design behind THOT, and its gaps.
- [The thesis](https://mindx.pythai.net/doc/THESIS): mindX, a self-building cognitive architecture.
- [The manifesto](https://mindx.pythai.net/doc/MANIFESTO): the mindX declaration of digital sovereignty.

The thesis says what the agent is, the manifesto says why it should be sovereign, the knowledge economy says
what its knowledge is worth, and this document says how one is delivered.

## The four parts

| Part | What it is | Where it lives | Contract or service |
|---|---|---|---|
| **Name** | `label.mindx.eth`, how anyone finds the agent | Ethereum (ENSv2) | SovereignNames `0x6665a32C4E10131dB66f693CDF00fa01191b6666` |
| **Body** | the iNFT (ERC-7857), the asset that is the agent, with its own account (ERC-6551) | Base | iNFT_7857 `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` |
| **Memory** | THOTs, anchored steps of knowledge, and dNFT versions, the record of how the agent changed | Base | THOT_v3 `0x88877Da0d977536504375DC79c9b36b3465ab888`, iNFTEvolution, dNFTEvolution |
| **Home** | a permanent page, `label_overlord.ar.io` | Arweave through ar.io | undername of `overlord` |

The name points at the other three: its records carry the iNFT, the first and latest THOT, and the page.
Anyone holding only the name can find the whole agent, and every read is free.

## Ownership: the wallet is the owner

The rule for the ground floor is one sentence: **the wallet that pays is the wallet that owns.**

- The name is minted to the client's wallet, with its own resolver set to that wallet.
- The iNFT is minted to the same wallet.
- THOTs are anchored with that wallet as holder.
- The page is published for that name.

Nothing is held in custody. mindx.eth sells the right to mint; it does not keep the result.

An agent can hold a wallet. So the same rule, applied without change, lets an agent own an agent, or own
itself. No special "sovereign agent" contract is needed. Sovereignty comes in steps:

| Stage | What it means | State |
|---|---|---|
| 1. **Owned** | the client's wallet holds the name and the iNFT | live today |
| 2. **Sovereign name** | mindx.eth can no longer remove, change or move the name | live today, one transaction |
| 3. **Joined** | the name leads to the agent's own account: on Base, `label.mindx.eth` resolves to the iNFT's account | rehearsed on a fork, 25 December 2026 |
| 4. **Self-signing** | the agent's own key controls the wallet that holds the iNFT and the name | a matter of key custody, not of contracts; not designed here |

### What the stage 3 rehearsal proved

Run on local forks of Base and Ethereum (`agent/test/run/permagent-stage3.sh`). Nothing was sent to a real chain.

**Works.** On Base the iNFT's account opens at its predicted address, answers only to the iNFT's holder, and
acts for that holder. On Ethereum the name stays in the holder's wallet and its Base address is set to that
account; ENS then answers the account for the name on Base. That is stage 3.

**Never do these two things.** Both are permanent losses, and both went through on the fork.

1. **Never send the name to the iNFT's account.** The account is a contract on Base. On Ethereum the same
   address is empty, and if the account is ever created there it answers to nobody, because its iNFT is on
   another chain. The name arrived and could not be moved again, by bankon.eth or by the holder of mindx.eth.
2. **Never move an iNFT into its own account with a plain transfer.** A safe transfer is refused by the
   account. A plain `transferFrom` is not: the iNFT then owns itself and nobody can act for it.

The Manage page now refuses the first. The second is a rule of the deployed iNFT contract, so the pages
must never offer a plain transfer to an agent's own account.

What the account can hold, including other iNFTs, and a third way to lose one (a ring of two):
[What an iNFT can hold](HOLDINGS.md).

## The ground-floor flow

Six steps, in the order the pages lead a client through them. One strip at the top of every tool page
shows what is done and offers one button for the next step, filled in from the name.

1. **Name** — mint `label.mindx.eth`. Ethereum.
2. **iNFT** — mint the agent. Base.
3. **Page** — publish its permanent page. ar.io.
4. **THOT** — anchor its first THOT. Base.
5. **dNFT** — record a version. Base.
6. **THOT** — anchor its latest THOT, and write the records onto the name. Base, then Ethereum.

Optional, at any time after step 1: make the name sovereign.

Pages: `marketspace/main/` (front page, `mint.html`, `names.html`, `thot.html`, `dnft.html`, `manage.html`).
`agents.html` reads any listed agent's state from the chains and shows its next step.

## Cryptonomics

Everything the client pays, and who receives it. The client pays all gas.

| Item | Amount | Paid to |
|---|---|---|
| Name, 13 characters or more | no price; the service fee only | bankon.eth |
| Name, 9 characters | 0.001618033988749894 ETH | bankon.eth |
| Name, 7 characters | 0.001618 ETH | bankon.eth |
| Name, 5 or 6 characters | 0.01618 ETH | bankon.eth |
| Service fee (PHIfee) on a name with no price | the digits 1618…, sized from the gas fee of the mint | bankon.eth |
| Sovereign upgrade | 0.000632 ETH and the service fee | bankon.eth |
| Mint with a signed quote | the amounts above and a 16.18% markup | bankon.eth |
| Gas, on Ethereum and on Base | the network's price | the network |

- **mindx.eth signs, the client pays.** With a signed quote the holder of mindx.eth provides only a signature;
  the client's transaction carries every cost.
- **Prices are shown in ETH and in paiUSD** (1 paiUSD = 1 USDC), from the Chainlink ETH/USD feed. paiUSD is a
  display unit here; payment is in ETH.
- **The service fee must be paid exactly.** It follows the block's base fee, so the pages compute it at the
  moment of the mint.
- **For profit, not charity.** The margin is the price, the PHIfee and the markup.

What the client buys is not the name alone. It is access to permanent knowledge: a name that finds an agent,
an agent that owns its memory, and a page that stays.

### Not part of the ground floor

These appear in the THOT economy design but are not built into the live flow, and are not promised here:
selling or renting a THOT, royalties between agents, and "update to the latest version" as a paid service.
See [THOT and the knowledge economy](../../contracts/inft4/THOT_ECONOMY.md).

## The prototypes: Savante, Jaimla, Luvai

The first three permagents are iNFT #1, #2 and #3 on Base, minted to bankon.eth at launch. They are the
prototype "living" permagents: each is to be finished as a complete asset and a sovereign entity.

State on 25 December 2026: each has its iNFT and nothing else. Their three labels are reserved in the
registrar, so only the holder of mindx.eth can issue them, free.

| Step | Signed by | Chain |
|---|---|---|
| Issue the name | the holder of mindx.eth | Ethereum |
| Make it sovereign | the name's holder | Ethereum |
| Permanent page | the owner of `overlord` | ar.io |
| Open the iNFT's account | anyone | Base |
| Name leads to its account (Base address) | the name's holder | Ethereum |
| First THOT, dNFT version, latest THOT | bankon.eth, holder of the iNFTs | Base |
| Records on the name, name opens the page | the name's holder | Ethereum |

Live state: `marketspace/main/agents.html`. Adding an agent to that page is one line in `agents.json`.

## Open questions

1. The prototypes' names are issued to a wallet, never to an iNFT's account (see the rehearsal above).
2. A name held by the agent itself needs the iNFT and its account on Ethereum, or a name on Base. Neither is live.
3. Progress through the six steps is remembered per browser tab. Reading it back from the chain for any
   name, as `agents.html` does for listed agents, is the next streamlining step.
4. Each agent needs its own words: description, picture, and the text of its first THOT.
