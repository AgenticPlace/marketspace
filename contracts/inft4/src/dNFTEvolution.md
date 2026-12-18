# `dNFTEvolution.sol`: an agent's history as a changing NFT

Source: [`dNFTEvolution.sol`](dNFTEvolution.sol). Reads [`iNFTEvolution.md`](iNFTEvolution.md).

One token for each iNFT, with the same number. Its picture of the agent is written on chain from the agent's current
version, so it changes each time the agent evolves. Name `iNFT Evolution`, symbol `dEVO`.

The token is minted to the iNFT's own account and **never moves** (ERC-5192). The account goes with the iNFT, so the history
goes with it too.

| Call | Who | What |
|---|---|---|
| `mint` | anyone, once for each iNFT | makes its token, in the iNFT's account |
| `refresh` | anyone | tells marketplaces to read the metadata again (ERC-4906); changes nothing |
| `tokenURI`, `versionOf`, `locked`, `inft`, `evolution`, `supportsInterface` | anyone, free | reads |

The usual ERC-721 calls exist (`transferFrom`, `safeTransferFrom`, `approve`, `setApprovalForAll`, `ownerOf`, `balanceOf`, `getApproved`,
`isApprovedForAll`, `name`, `symbol`), but every transfer is refused.

Deployed with two fixed addresses: the iNFT and iNFTEvolution. No owner, no settings, no money. Nobody who mints or
refreshes can change what the metadata says. The storage address in it is the holder's own text, escaped. **No outside audit.**
