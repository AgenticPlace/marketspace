# `UserRegistry.sol`: mindx.eth's own names registry

Source, ENS's own, unedited: [`UserRegistry.sol`](UserRegistry.sol), on [`UpgradeablePermissionedRegistry.sol`](UpgradeablePermissionedRegistry.sol),
on [`PermissionedRegistry.sol`](PermissionedRegistry.sol), with the rights listed in [`RegistryRolesLib.sol`](RegistryRolesLib.sol). The address comes
from [`VerifiableFactory.sol`](VerifiableFactory.sol) and [`UUPSProxyLogic.sol`](UUPSProxyLogic.sol).

**We did not write this contract.** ENS wrote and deployed it, and published its source on Sourcify as an exact match:
the registry at `0x3269b830b61b3186dc6d2f57cab118e2fbc3e2df`, the factory at `0x6b9bcaad92b05ed24d3e01950048b73e8633053f`. The files
here are copied from there (2026-12-16). Imports they need are not copied.

It stores every name under mindx.eth: who owns it, its resolver, when it expires, and who may do what. Each name is an
ERC-1155 token with exactly one owner.

## What is deployed

A small proxy of our own that runs ENS's code. Transaction 1 of the names launch, signed by the mindx.eth wallet, calls ENS's
factory. The address follows from that wallet and the salt, not from the code or the settings.

| Right at creation | Holder | Meaning |
|---|---|---|
| `0x0111111111111111111111110001011101111111111111111111111110010111` | the holder of mindx.eth | register, renew, set the parent and the token picture link, name the contract, and give those rights to others |
| `ROLE_REGISTRAR` only (`0x1`) | SovereignNames ([`sovereign_names.md`](../../contracts/src/sovereign_names.md)) | register names that are free, nothing else |
| remove, set resolver, set child registry, transfer, upgrade, over all names | **nobody** | what could harm a name somebody owns. No one can give these out later, because no one holds the right to |

bankon.eth has no right and signs nothing. The launch page reads all this back before mindx.eth is linked.

## What the launch uses

| Call | Who | What |
|---|---|---|
| `initialize` | the factory, once, in transaction 1 | gives the two sets of rights above |
| `setParent` | the holder of mindx.eth, transaction 6 | tells the registry its name is mindx.eth |
| `setSubregistry` on ENS's main .eth registry | the holder of mindx.eth, transaction 7 | links mindx.eth to this registry: from then on its names resolve |
| `register` | SovereignNames on each sale, or the holder of mindx.eth directly | makes a name |
| `grantRootRoles`, `revokeRootRoles` | the holder of mindx.eth | gives or takes rights, including SovereignNames' |
| `revokeRoles` on ENS's main .eth registry | the holder of mindx.eth, the last transaction | gives up the right to link mindx.eth to another registry, for good |
| `grantRoles`, `revokeRoles`, `unsafeTransfer` | SovereignNames, while it makes an ordinary name | leaves its keeper the right to remove that one name |
| `unregister` | the keeper | removes an ordinary name |
| `findOwner`, `getResolver`, `roles`, `roleCount`, `getParent` | anyone, free | what the pages read |

## Know before signing

- **It cannot be upgraded.** ENS's code allows it to whoever holds `ROLE_UPGRADE`, and nobody does. Later fixes by ENS cannot be applied.
- It is "emancipated" from the start, ENS's word for a registry where nobody can harm all its names. `isEmancipated()` says so.
- One ordinary name can be removed by the holder of mindx.eth, through SovereignNames. A sovereign one cannot.
- Until the last transaction, the holder can still link mindx.eth to another registry. After it, nobody can.
- If mindx.eth expires, the names here stop resolving. The tokens stay.
