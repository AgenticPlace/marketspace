# `iNFTAccount.sol`: the iNFT as a wallet

Source: [`iNFTAccount.sol`](iNFTAccount.sol). Accounts are created by [`ERC6551Registry.md`](ERC6551Registry.md).

Every iNFT has one of these. It holds ETH, ERC-20s, NFTs, THOTs and ERC-1155s, signs, and calls other contracts.
**Whoever holds the iNFT controls it, and control moves with the token.**

Deployed once, with no arguments, as the code every account shares. The deployed copy itself can hold and do nothing.
No owner, no upgrade, and it never runs another contract's code against its own storage (no delegatecall).

## The holder

| Call | What |
|---|---|
| `execute`, `executeBatch` | call anything; up to 32 calls at once, all or nothing |
| `setModulePermission` | lets a module (an agent's runtime, a service) call one function on one contract until a date; 0 takes it back |
| `setModuleEthAllowance` | how much ETH that module may still send |
| `setHandler` | answers a call the account does not know, through another contract, read-only |
| `declareInterface` | an extra interface to report |

A module uses `executeFromModule`, within its permission. All of these belong to the holder who set them: **a new holder
starts with no modules, handlers or interfaces.**

## Contracts the agent owns

| Call | What |
|---|---|
| `adoptContract` | records a contract the account already owns, accepting a pending ownership first. Up to 64 |
| `deployContract` | deploys a new one from the account |
| `releaseContract` | hands one to a new owner |
| `renounceContract` | gives one up for good |
| `forgetContract` | drops it from the record and touches nothing |
| `sync` | anyone may clear a record the chain no longer supports |

These go with the iNFT when it is sold. A module can move a contract's ownership only with a permission naming that
exact contract and function.

## Reads and receiving

`owner`, `token`, `state`, `isValidSigner`, `isValidSignature` (ERC-1271), `isModulePermitted`, `moduleEthAllowance`, `handlerOf`,
`ownedContracts`, `ownershipOf`, `supportsInterface`, and the constants `ANY_TARGET`, `ANY_SELECTOR`, `NO_SELECTOR`, `MAX_BATCH`, `MAX_OWNED`,
`VIEW_GAS`. It accepts tokens through `onERC721Received`, `onERC1155Received` and `onERC1155BatchReceived`, and refuses its own iNFT.

## Know before signing

- **Selling the iNFT sells everything in the account.** A buyer should check the contents at the moment of purchase: the holder can empty it until then.
- If the iNFT is burned, what the account holds is stuck. Empty it first.
- A sealed iNFT moves without asking the receiver, so the account cannot refuse it there. Sending an iNFT to its own account loses control; pages must refuse that.
- A signature by someone who holds several iNFTs is valid for each of their accounts, unless the other protocol includes the account's address.
- **No outside audit.**
