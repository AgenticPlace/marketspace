# `THOTCommitmentRegistry.sol`: the record of THOT roots, and of revoked ones

Source: [`THOTCommitmentRegistry.sol`](THOTCommitmentRegistry.sol), with the proof code in [`THOTLib.sol`](../libraries/THOTLib.sol). mindX's contract,
Apache-2.0, unedited.

Records the Merkle root of a 4,096-dimension THOT, who issued it and where it is stored. Shorter versions of the same THOT
(768, 1,024 or 2,048 dimensions) are accepted only with a proof that they are its beginning. It also records how THOTs derive
from one another.

**Why the suite needs it:** the iNFT asks `isRevoked` before a sealed iNFT moves. A revoked root stops the move.

| Call | Who | What |
|---|---|---|
| `issueTHOT4096` | an authorised issuer | records a root, once |
| `recordEdge` | an authorised issuer | records that one THOT came from another: distillation, projection or federation |
| `registerPrefix` | anyone with the proof | records a shorter version |
| `authorizeIssuer`, `revokeIssuer` | the identity gate | chooses issuers |
| `revoke`, `unrevoke` | `CENSURA_ROLE` | marks a recorded root as revoked, with a reason, or lifts it. The record stays |
| `setBankonIdentityGate` | admin | replaces the gate |
| `grantRole`, `revokeRole`, `renounceRole` | admin; anyone for their own | OpenZeppelin's roles |
| `isRegistered`, `isRevoked`, `ternaryHeadOf`, `getPrefix`, `getPrefixRecord`, `parents`, `prefixes`, `edges`, `authorizedIssuers`, `revokedRoots`, `revocationReasons`, `bankonIdentityGate`, `hasRole`, `getRoleAdmin`, `supportsInterface`, `CENSURA_ROLE`, `DEFAULT_ADMIN_ROLE` | anyone, free | reads |

Deployed with bankon.eth as both the identity gate and the admin, who also holds `CENSURA_ROLE`.

## Know before signing

- **Whoever holds `CENSURA_ROLE` can stop sealed iNFTs with a recorded root from moving.** At launch that is bankon.eth alone. The source's own notes ask for a 2-of-3 and a 3-of-5 group. The role can be moved to one, or renounced.
- Only a root recorded here can be revoked. Open iNFTs are not affected.
- Nobody is an issuer until the gate authorises one.
- It stores the issuer's word: it does not check that a root matches real data.
- **No outside audit.**
