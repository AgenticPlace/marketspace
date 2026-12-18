# `ERC6551Registry.sol`: gives every token a wallet address

Source: [`ERC6551Registry.sol`](ERC6551Registry.sol), 69 lines. Written from the ERC-6551 text; the standard's calls and address rule.

For any token it derives one account address, and creates the account there when asked. For an iNFT that account is the
agent's own wallet ([`iNFTAccount.md`](iNFTAccount.md)).

| Call | Who | What |
|---|---|---|
| `account` | anyone, free | the address, before or after it exists |
| `createAccount` | anyone, pays the gas | creates it; if it is already there, returns it |

The address follows from this registry's own address, the account code, a salt, the chain id, the token contract and the
token id. The account is a minimal proxy (ERC-1167) whose code ends with the last four values, so it always knows its token.

No constructor arguments, no owner, no settings, no money. **Creating an account gives nobody control of it:** the account
answers to whoever holds the token.

Know before signing: accounts made here have different addresses from those of the public ERC-6551 registry, because the
registry's own address is part of the rule. Tools must be pointed at this one. **No outside audit.**
