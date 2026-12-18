# `mastermind.sol`: MasterMind, the MIND coin and its controller

Source: [`mastermind.sol`](mastermind.sol). One file, no imports, Solidity 0.8.24. Review: [`AUDIT.md`](../AUDIT.md).

Two things in one contract: a coin with a fixed supply, and a treasury that can run lists of calls.

## The coin

Name **MASTER**, symbol **MIND**, 18 decimals. **221,200,200** in all, minted once to bankon.eth at deployment. There is no way to make
more. `transfer`, `approve`, `transferFrom`, `balanceOf`, `allowance` and `totalSupply` work as in any ERC-20. No fee, pause or blacklist.

## Who controls it

`controller` is bankon.eth (the overlord) until an iNFT is bound. From then on it is whoever holds that iNFT, so **selling the
iNFT hands over the treasury**. If the iNFT is burned, unreadable or held by this contract, control returns to the overlord.
The launch deploys it with no iNFT.

| Call | Who | What |
|---|---|---|
| `bindAgent`, `unbindAgent` | controller | ties control to an iNFT, or back to the overlord |
| `transferOverlord`, `acceptOverlord` | overlord, then the new one | hands the overlord role on in two steps |
| `orchestrate` | controller, or an executor the iNFT's holder has permitted | runs 1 to 32 calls in order, all or nothing |
| `allowExecutorCall` | controller | the calls an ordinary executor may make |
| `sendValue`, `sendToken` | controller | sends ETH or tokens this contract holds |
| `canOrchestrate`, `grantOf`, `executorMayCall`, `overlord`, `pendingOverlord`, `agentNFT`, `agentId`, `agentBound`, `campaigns` | anyone, free | reads |

An **ordinary executor** can make only allowed calls, can never move tokens through the standard calls, and cannot spend the contract's ETH. One
with the treasury right as well (`ORCHESTRATE_TREASURY`) has the controller's full reach. Permissions lapse when the iNFT changes hands.

It can receive ETH and NFTs (`onERC721Received`, `onERC1155Received`, `onERC1155BatchReceived`, `supportsInterface`). Constants: `name`, `symbol`,
`decimals`, `MINT`, `TOTAL_SUPPLY`, `LINEAGE`, `MINT_NFT`, `COIN_IMAGE`, `ORCHESTRATE`, `ORCHESTRATE_TREASURY`, `MAX_STEPS`.

## Know before signing

- The controller can spend everything **this contract** holds. It can never touch coins in other wallets.
- The whole supply starts in one wallet, bankon.eth. Buyers will see that.
- An NFT in the treasury leaves through `orchestrate`, not `sendToken`.
- **No outside audit.**
