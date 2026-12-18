# `iNFTEvolution.sol`: what an agent becomes

Source: [`iNFTEvolution.sol`](iNFTEvolution.sol). Shown as a token by [`dNFTEvolution.md`](dNFTEvolution.md).

An iNFT's first intelligence is fixed at its mint and never changes: that is its identity. This contract records each
later version beside it, numbered from 1. A version holds the new content root and where it is stored, the hash of the key
it is sealed with and for whom, the THOT it grew from, the attestation of the work that produced it, when, and by whom.

Deployed with four fixed addresses: the iNFT, THOT v3, the ERC-6551 registry and the account code. **No owner, no
upgrade.** It changes none of them. It follows the iNFT's pause and its oracle.

| Call | Who | What |
|---|---|---|
| `evolve` | the iNFT's holder, an approved operator, or the iNFT's own account (the agent acting for itself) | adds a version |
| `reseal` | the same | after a sale, the new holder has the latest key sealed for them |
| `current` | anyone, free | the latest version, or the first intelligence when there is none; and whether its key is for the present holder |
| `versionAt`, `versionCount`, `accountOf`, `evolveDigest`, `resealDigest`, `nonces`, `rootUsed`, `eip712Domain` | anyone, free | reads |
| `inft`, `thot`, `registry`, `accountImplementation`, `EVOLVE_TYPEHASH`, `RESEAL_TYPEHASH`, `MAX_URI_LENGTH`, `ACCOUNT_SALT` | anyone, free | what it was built with |

## Rules

- **Sealed iNFT:** each version needs the iNFT's oracle to sign it (EIP-712, used once, with a deadline). With no oracle set it cannot evolve.
- **Open iNFT:** evolves without the oracle and stays open.
- A named THOT must be held by the agent's own account at that moment.
- A content root is used once, across the iNFT and this contract.

## Know before signing

- The contract checks who recorded a version, not whether the intelligence is better or the attestation true. It stores the attestation as given, except that the oracle signs it for a sealed iNFT.
- The launch points it at THOT v3 for good. A THOT from the older THOT_v1 cannot be cited.
- **No outside audit.**
