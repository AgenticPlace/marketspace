# Identity, kept simple

**BANKON's stance:** an identity should be something you hold, that anyone can check, and that no company can switch off. Hedera describes decentralised identity (DID) with the same aim: the holder stays in control. We offer a much simpler version of that idea: **one name, in your wallet.**

## The same idea, with fewer parts

| The question | A Hedera DID | A name here |
|---|---|---|
| What is the identifier? | did:hedera:mainnet:, then a key and a topic number | yourname.mindx.eth |
| Can a person read and remember it? | not easily | yes |
| Who controls it? | whoever holds its root key | whoever holds the name |
| Where are its details? | in signed messages on a Hedera topic | in the name's records on Ethereum |
| How is it read? | collect the messages and apply them in order | ask ENS for the name |
| How do you change it? | sign and send another message | confirm a change in your wallet |
| What can it point to? | keys and services | payment addresses, a page, an iNFT, a public listing, THOTs |
| Can it be sold or given away? | it is bound to its key | yes, it is a token |
| Which standard is it? | a published method for the W3C's DID standard | ENS |

You need nothing new for it: no identity app, no extra key, no account with us. Mint the name and you have it.

## Where Hedera's DID does more

Simple has a price, and you should know it.

- **A name can change hands.** Whoever holds it now is who it stands for now. A DID stays with its key.
- **A name depends on mindx.eth** staying registered. See [How long a name lasts](years.md).
- **It carries no credentials.** Hedera's identity tools also cover credentials: statements signed by others, such as a licence, checked without calling the issuer. A name does not do this.
- **It is not a W3C DID.** It serves the same purpose, but software that expects an identifier starting with did: will not accept a name as it is.

Neither one proves who you are in law. And everything in a name's records is public, so put nothing private there.

## Where this is going: Hedera underneath, the name on top

**Decided, and not built yet.** BANKON continues with Hedera's ledger for DID, and attaches it to names. You keep one readable name, and software that needs the standard finds a full DID behind it.

| Name | How the DID will be attached | State |
|---|---|---|
| yourname.mindx.eth | a record on the name that holds its Hedera DID | planned |
| **bankon.ar.io**, and names in front of it | the DID named by the name's permanent page | planned |

Two rules will hold when it opens:

1. **The link must be true from both sides.** The name says which DID it has, and the DID says which name it has. One side alone proves nothing, because anyone can write anything about a name that is not theirs.
2. **Your key stays yours.** A Hedera DID has a root key of its own. It will be made and kept on your side, never by us.

Until then no page here creates a DID, and any offer to sell you one in our name is not from us.

## Sources

- [Hedera: decentralised identity](https://hedera.com/use-cases/decentralized-identity)
- [The Hedera DID method](https://github.com/hashgraph/did-method/blob/master/hedera-did-method-specification.md), version 1.0, marked by its authors as a draft for feedback
- [W3C: Decentralized Identifiers 1.0](https://www.w3.org/TR/did-core/)

Read on 2026-12-29.
