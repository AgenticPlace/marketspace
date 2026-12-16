# `agent_names.sol`: AgentNames, the subminter for yourname.mindx.eth

Source: [`agent_names.sol`](agent_names.sol). One file, no imports, Solidity 0.8.24.

AgentNames sells subnames of one ENSv2 name. Anyone pays the price and receives `label.mindx.eth` in one transaction:
a token in their wallet, and the name's own resolver with their address already in it. ENS's registry keeps the names
([`UserRegistry.md`](../../vendor/registry/UserRegistry.md)); this contract stands in front of it with the prices and the label rules.

## What is deployed

| | |
|---|---|
| Chain and signer | Ethereum, by bankon.eth, transaction 2 of the names launch |
| Factory | Create3d: the address follows from bankon.eth and the salt label only, not from the code or the arguments |
| `REGISTRY` | mindx.eth's own names registry, made in transaction 1 |
| `FACTORY`, `RESOLVER_IMPL` | ENS's VerifiableFactory and PermissionedResolver: each name's resolver is a new one |
| `parentDns` | `mindx.eth` in DNS form |
| `TERM` | 100 years. A name still lives only while mindx.eth is registered |
| `controller` | bankon.eth |

Those first five can never change. Addresses and salts: the Source and Salt grinder pages.

## One mint, step by step

`mint(label, owner)` with exactly the price:

1. Refuses when minting is closed, no payee is set, the label is not 1 to 63 of `a-z 0-9 -` (no hyphen first or last), it is reserved, it is taken, its price is zero, or the payment is not exact.
2. Has ENS's factory deploy a resolver for this name, with the owner's address record written and every resolver right given to the owner.
3. Registers the name in the registry to the owner, who may transfer it, change its resolver and create names under it.
4. Sends the whole payment to the payee. If that fails, everything is undone. The contract keeps no money.

| Call | Who | What |
|---|---|---|
| `mint` | anyone, when open | the above |
| `quote` | anyone, free | can it be minted, its price, and why not |
| `available`, `valid`, `priceOf`, `dnsName` | anyone, free | one answer each |
| `setPrices` | controller | nine prices: 1 to 3 characters, 4, 5, 6, 7, 8, 9, 10, 11 or more. Zero means not for sale |
| `setPayee` | controller | who receives payments |
| `setOpen` | controller | open or close minting |
| `reserve` | controller | labels that cannot be bought |
| `setController` | controller | hands these four settings on, in one step |
| `REGISTRY`, `FACTORY`, `RESOLVER_IMPL`, `TERM`, `parentDns`, `TOKEN_ROLES`, `RESOLVER_ROLES`, `controller`, `prices`, `payee`, `open`, `reserved`, `minted` | anyone, free | the settings and the number minted |

## Who can do what

- **bankon.eth (controller)** sets prices, payee, reserved labels and open or closed. It cannot change or take back a name, and it has no right on the registry.
- **The holder of mindx.eth** decides whether this contract may register names at all. It gives the contract one right, `ROLE_REGISTRAR`, and can take it away at any time. It can also mint names itself, for gas only, reserved ones included, whether minting is open or closed.
- **The buyer** owns the token and is the only one who can edit the name's records.

## Know before signing

- `setController` has no second step. A wrong address loses the settings for good. Setting it to the zero address gives them up on purpose: prices, payee and open or closed are then fixed.
- The payee must be able to receive ETH, or every mint fails until it is changed.
- The price must match exactly. If it changes while someone is minting, their mint fails and they lose only gas.
- The holder of mindx.eth keeps every right over the registry, so it could also change or remove a name. Buyers trust it for that.
- There is no pause, upgrade or withdrawal: closing is `setOpen(false)`.

Tested: `ens/test/rehearse-mindx-mainnet.sh` (57 checks on a copy of Ethereum) and `ens/test/mindx-login-fork.mjs` (25). Live on Sepolia for bankon.eth and agenticplace.eth. **No outside audit.**
