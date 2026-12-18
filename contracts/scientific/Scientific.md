# `Scientific.sol`: SCIEN·TIFIC

Source: [`Scientific.sol`](Scientific.sol). One file, no imports. Where it is live and where it goes next: [`README.md`](README.md).

An ERC-20 whose supply is the largest number the chain can hold, 2^256 - 1. Name **SCIEN**, symbol **TIFIC**, 18 decimals.
All of it is minted to bankon.eth at deployment, and there is no way to make more.

| Call | Who | What |
|---|---|---|
| `transfer`, `approve`, `transferFrom` | any holder | as in any ERC-20 |
| `transferOverlord` | overlord | hands the role on, in one step |
| `sendValue`, `sendToken` | overlord | sends ETH or tokens the contract itself holds |
| `name`, `symbol`, `decimals`, `TOTAL_SUPPLY`, `totalSupply`, `balanceOf`, `allowance`, `overlord` | anyone, free | reads |

The overlord role covers only what the contract itself holds; it cannot touch other wallets. `transferOverlord` has no second step, so a
wrong address loses the role for good. The address depends on the exact code and argument (CREATE2), so this file must
not be edited: the copies on further chains have to match the four already live. **No outside audit.**
