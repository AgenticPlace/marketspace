# `iNFTAttributes.sol`: what is attribute X of this iNFT?

Source: [`iNFTAttributes.sol`](iNFTAttributes.sol).

Gives named attributes to an iNFT without touching it. Another contract can then read one with a single call. An attribute
is one of:

| Kind | What it names | Counts while |
|---|---|---|
| Value | bytes written here, up to 1,024 | until replaced |
| Thot | a THOT | the iNFT's account holds it |
| Token721, Token1155 | a token of another contract | the iNFT's account holds it |
| Owned | a contract | that contract says the iNFT's account owns it |
| Version | a version in iNFTEvolution | that version exists |

| Call | Who | What |
|---|---|---|
| `set` | the iNFT's holder, an approved operator, or the iNFT's own account | names or replaces an attribute. Keys up to 64 bytes, 256 for each iNFT |
| `clear` | the same | removes one |
| `get` | anyone, free | does it count, the record, and its present value |
| `has` | anyone, free | does it count |
| `hasFromHolder` | anyone, free | does it count, and did the present holder or the iNFT's account set it |
| `keysOf`, `accountOf`, `inft`, `thot`, `registry`, `accountImplementation`, `accountSalt`, `evolution`, `MAX_KEY`, `MAX_VALUE`, `MAX_KEYS`, `VIEW_GAS` | anyone, free | reads |

Deployed with six fixed values: the iNFT, THOT v3, the ERC-6551 registry, the account code, its salt (zero) and
iNFTEvolution. No owner, no settings, no money. It reads other contracts with a gas limit and takes one word of the answer,
so a bad token can spoil only its own attribute.

## Know before signing

- A held attribute stops counting the moment the token leaves the account.
- **Values set by an earlier holder stay until replaced.** Anything that depends on the present holder should use `hasFromHolder`.
- A Value is the holder's own claim, not a proof.
- **No outside audit.**
