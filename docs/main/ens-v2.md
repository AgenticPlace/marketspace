# ENS underneath

The prefix minter is ours. Everything below it is ENS's own, version 2, on Ethereum. These are the contracts it depends on, read from the minter itself and from ENS's list of deployments.

| Contract | What the minter uses it for | Address |
|---|---|---|
| ETHRegistry | where mindx.eth itself is registered; the minter reads its holder and expiry there | [0xf60aba43e1f7f3dab1186ff03b561401c9df85e2](https://etherscan.io/address/0xf60aba43e1f7f3dab1186ff03b561401c9df85e2) |
| UserRegistryFactory | made mindx.eth's own names registry, in step 1 of the launch | [0x6b9bcaad92b05ed24d3e01950048b73e8633053f](https://etherscan.io/address/0x6b9bcaad92b05ed24d3e01950048b73e8633053f) |
| UserRegistry, the code | what that registry runs | [0x3269b830b61b3186dc6d2f57cab118e2fbc3e2df](https://etherscan.io/address/0x3269b830b61b3186dc6d2f57cab118e2fbc3e2df) |
| VerifiableFactory | makes each name's own resolver | [0x77510ba162dfea3d8989e3f0928a691b345730d2](https://etherscan.io/address/0x77510ba162dfea3d8989e3f0928a691b345730d2) |
| PermissionedResolver, the code | what each resolver runs | [0x565b0f456a04ac9b48758190e90030623cff57c5](https://etherscan.io/address/0x565b0f456a04ac9b48758190e90030623cff57c5) |
| Universal Resolver | what wallets and apps ask to resolve a name | [0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe](https://etherscan.io/address/0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe) |

None of these is ours, and we cannot change any of them.

## How a name resolves

1. An app asks the Universal Resolver for ada.mindx.eth.
2. It finds mindx.eth in the ETHRegistry, and from there mindx.eth's own registry.
3. That registry names ada's resolver.
4. The resolver answers: the address, the page, the agent's numbers.

Each mint writes the owner's address for Ethereum, and ENS's default address for every chain that uses Ethereum addresses. So an app on Base that resolves ENS finds the same owner. A contract on another chain cannot read ENS by itself.

## What mindx.eth's registry cannot do

It was created without the rights to remove, redirect or upgrade all names at once. A right nobody holds cannot be handed to anybody. The single right to remove a bound name sits on that name alone, and is destroyed when the name becomes sovereign.

## Where ENS decides

- mindx.eth is paid to 14 December 2032. See [How long a name lasts](years.md).
- A bound name cannot be moved with the standard market transfer: ENS refuses it. A sovereign one can.
- If ENS changes how version 2 works, the names follow ENS.
