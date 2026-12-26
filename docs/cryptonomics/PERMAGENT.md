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

| Stage | Who holds the name and the iNFT | State |
|---|---|---|
| 1. **Owned** | the client's wallet | live today |
| 2. **Sovereign name** | the same wallet; mindx.eth can no longer remove, change or move the name | live today, one transaction |
| 3. **Self-held** | the iNFT's own account holds the name, so name and body move together | not tested: the name tools have not been used through an iNFT account |
| 4. **Self-signing** | the agent's own key controls the wallet that holds the iNFT | a matter of key custody, not of contracts; not designed here |

Stage 3 has a loop to avoid: an iNFT must not be moved into its own account, because nothing could then move it out.
The name can go into the account; the iNFT stays with a wallet outside it.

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
| First THOT, dNFT version, latest THOT | bankon.eth, holder of the iNFTs | Base |
| Records on the name, name opens the page | the name's holder | Ethereum |

Live state: `marketspace/main/agents.html`. Adding an agent to that page is one line in `agents.json`.

## Open questions

1. Should each prototype's name be issued to bankon.eth, or straight to the iNFT's own account (stage 3)?
2. Stage 3 needs a rehearsal on a fork before any name is moved into an account.
3. Progress through the six steps is remembered per browser tab. Reading it back from the chain for any
   name, as `agents.html` does for listed agents, is the next streamlining step.
4. Each agent needs its own words: description, picture, and the text of its first THOT.
