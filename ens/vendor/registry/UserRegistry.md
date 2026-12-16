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

A small proxy of our own that runs ENS's code. Transaction 1 of the names launch, signed by bankon.eth, calls ENS's
factory. The address follows from bankon.eth and the salt, not from the code or the settings.

| Right at creation | Holder | Meaning |
|---|---|---|
| all of them (`0x1111…1111`) | the holder of mindx.eth | register, remove, renew, set resolvers, set the parent, upgrade, and give rights to others |
| `ROLE_REGISTRAR` only (`0x1`) | AgentNames ([`agent_names.md`](../../contracts/src/agent_names.md)) | register names that are free, nothing else |

bankon.eth, who signs the deployment, gets no right. The launch page reads all this back before mindx.eth is linked.

## What the launch uses

| Call | Who | What |
|---|---|---|
| `initialize` | the factory, once, in transaction 1 | gives the two sets of rights above |
| `setParent` | the holder of mindx.eth, transaction 6 | tells the registry its name is mindx.eth |
| `setSubregistry` on ENS's main .eth registry | the holder of mindx.eth, transaction 7 | links mindx.eth to this registry: from then on its names resolve |
| `register` | AgentNames on each sale, or the holder of mindx.eth directly | makes a name |
| `grantRootRoles`, `revokeRootRoles` | the holder of mindx.eth | gives or takes rights, including AgentNames' |
| `findOwner`, `getResolver`, `roles`, `roleCount`, `getParent` | anyone, free | what the pages read |

## Know before signing

- **It can be upgraded** by whoever holds `ROLE_UPGRADE`: the holder of mindx.eth. ENS allows any new code until the registry is "emancipated", meaning nobody holds the rights that could harm a name. Ours is not, on purpose: mindx.eth keeps control.
- That holder could therefore change or remove names already sold. Giving the rights up later is possible, right by right.
- If mindx.eth expires or is linked to another registry, the names here stop resolving. The tokens stay.
