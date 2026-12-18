# `Create3d.sol`: the factory that fixes our addresses

Source: [`Create3d.sol`](Create3d.sol), 85 lines, no imports. More: [`README.md`](../README.md).

Deploys a contract to an address known beforehand, the same on every chain. **The address follows from this factory, the
deployer and the salt. It does not depend on the contract's code or arguments.** That is what makes a salt worth grinding.

| Call | Who | What |
|---|---|---|
| `deploy` | anyone | deploys the code given, at the caller's address for that salt |
| `addressOf` | anyone, free | the address a deployer and salt give |
| `isDeployed` | anyone, free | is something already there on this chain |

How: it places a tiny fixed proxy at `keccak256(deployer ++ salt)`, and the proxy creates the contract as its first act. An address
made that way depends only on the proxy.

The salt is mixed with the caller, so nobody else can take your address. No owner, no settings, no money. An address can be
used once. If the deployment fails, everything is undone and the salt is still free.

**In the launches:** already on Base and Ethereum at `0xa5A2581d564248801cc5e06DbB764c99c170320A`, so nothing is deployed there. On 0G
and Hedera it is transaction 1, sent from the published code and never from a fresh compile, or its address would differ.

Know before signing: the same address on two chains does not mean the same code. Check the code on each. **No outside audit.**
