# `sovereign_names.sol`: SovereignNames, the subminter for yourname.mindx.eth

Source: [`sovereign_names.sol`](sovereign_names.sol). One file with two contracts and no imports, Solidity 0.8.24.

SovereignNames sells subnames of one ENSv2 name. Anyone pays the price and receives `label.mindx.eth` in one transaction:
a token in their wallet, and the name's own resolver with their address already in it. For one more fee the name becomes
**sovereign**: from then on nobody but its owner can remove, change or move it. ENS's registry keeps the names and enforces
this ([`UserRegistry.md`](../../vendor/registry/UserRegistry.md)).

## Ordinary and sovereign

| | Ordinary | Sovereign |
|---|---|---|
| Price | the price for its length | that, plus the sovereign fee, once |
| mindx.eth's holder can remove it | yes | no, never again |
| mindx.eth's holder can change it, or write its records | no | no |
| bankon.eth can touch it | no | no |
| Moves by the standard market transfer | no, ENS refuses; `unsafeTransfer` works | yes |
| Needs mindx.eth to stay registered | yes | yes |

The fee is the φ fee, `0.001618033988749894` ETH: the golden ratio's digits from 0.001618, to 18 decimals. It is the same for every name and goes to the same payee.

## Why it is built this way

A right over a whole ENS registry covers every name in it and cannot be given up for one name. So nobody has the dangerous
ones. The registry is created without them, and a right that nobody holds cannot be given back.

The right to remove sits on each ordinary name instead. It belongs to `KEEPER`, a small contract made by this one, which
obeys only this one, which obeys only whoever holds mindx.eth at that moment. Paying the fee removes the name and registers
it again to the same owner without that right, in one transaction. ENS has no other way to drop it.

One way round would remain: pointing mindx.eth at another registry. `locked()` is true only when nobody can do that any
more, and no sovereign name is sold until it is. The holder of mindx.eth makes it true by giving up that right, in the last
transaction of the launch. **That is permanent for as long as mindx.eth stays registered, for later owners too.**

## What is deployed

| | |
|---|---|
| Chain and signer | Ethereum, by the wallet that holds mindx.eth, transaction 2 of the names launch |
| Factory | Create3d: the address follows from that wallet and the salt label only, not from the code or the arguments |
| `REGISTRY` | mindx.eth's own names registry, made in transaction 1 |
| `PARENT`, `parentLabel` | ENS's .eth registry, and `mindx` in it |
| `FACTORY`, `RESOLVER_IMPL` | ENS's VerifiableFactory and PermissionedResolver: each name's resolver is a new one |
| `KEEPER` | made in the same transaction |
| `parentDns` | `mindx.eth` in DNS form |
| `TERM` | 100 years. A name still lives only while mindx.eth is registered |
| `controller` | the same wallet: it sets the prices, the fee and the payee |

All but the last can never change.

## Every call

| Call | Who | What |
|---|---|---|
| `mint` | anyone, when open | an ordinary name, for exactly the price |
| `mintSovereign` | anyone, when open and locked | a sovereign name, for exactly the price and the fee |
| `makeSovereign` | the name's owner, when locked | pays the fee; resolver, records, child registry and expiry stay |
| `issue` | the holder of mindx.eth | gives a name away, reserved ones included, open or closed. Always an ordinary one: only payment makes a name sovereign |
| `remove` | the holder of mindx.eth | removes an ordinary name, for use against bad actors, and reserves its label so that it cannot be bought again. There is no refund |
| `isSovereign`, `removable`, `locked`, `holder` | anyone, free | one answer each, read from ENS |
| `quote` | anyone, free | can it be minted, its price, and why not |
| `available`, `valid`, `priceOf`, `dnsName` | anyone, free | one answer each |
| `setPrices` | controller | nine prices: 1 to 3 characters, 4, 5, 6, 7, 8, 9, 10, 11 or more. Zero means not for sale |
| `setSovereignFee` | controller | the fee. Zero stops the sale; names already sovereign stay so |
| `setPayee`, `setOpen`, `reserve` | controller | who is paid; open or closed; labels that cannot be bought |
| `setController` | controller | hands these settings on, in one step |
| `onERC1155Received` | the registry, during a mint | lets this contract hold an ordinary name while it is made |
| `REGISTRY`, `PARENT`, `FACTORY`, `RESOLVER_IMPL`, `KEEPER`, `TERM`, `parentLabel`, `parentDns`, `TOKEN_ROLES`, `RESOLVER_ROLES`, `controller`, `prices`, `sovereignFee`, `payee`, `open`, `reserved`, `minted` | anyone, free | the settings and the number minted |

## Know before signing

- A sovereign name cannot be made ordinary again, and the fee is not returned.
- Making a name sovereign gives its token a new number, and ends any rights its owner gave others on the token.
- Removal of an ordinary name is at the holder's word, without refund. Buyers must be told, and the names page does.
- The holder of mindx.eth can also register a name in the registry directly, without this contract. Such a name is sovereign from the start. The names page never does this; it uses `issue`.
- Nobody can upgrade the registry, so later ENS fixes to it cannot be applied.
- The holder of mindx.eth can still stop new sales, by taking this contract's right to register. Making a name sovereign stops with it. Names already sold are not affected.
- If mindx.eth is ever left to expire, every name under it stops resolving, sovereign or not. Anyone may pay ENS to renew it.
- `setController` has no second step. A wrong address loses the settings for good.
- The payee must be able to receive ETH, or every sale fails until it is changed. Payments must be exact.

Tested: `ens/test/rehearse-mindx-mainnet.sh` (112 checks on a copy of Ethereum) and `ens/test/mindx-page-fork.mjs`. New: it has not been live on a testnet. Its older sibling without sovereign names, [AgentNames](agent_names.md), is live on Sepolia. **No outside audit.**
