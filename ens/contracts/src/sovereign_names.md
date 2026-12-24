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

The fee is the φ fee, `0.001618033988749894` ETH: the golden ratio's digits from 0.001618, to 18 decimals. It is the same for every name.

## Free names and the PHIfee

A name of `freeFrom` characters or more (13) has no price. `priceOf` answers 0 for it, as it does for a length that is
not for sale; `isGratis` tells the two apart, and `quote` says it can be minted. Its buyer pays the gas and a service fee:
the PHIfee on the mint's gas fee, sent to `servicePayee` (bankon.eth) in the same transaction. The PHIfee is never a
share. It is the golden ratio's digits, 1.618033988749894848, placed one decimal position to the right of the gas fee's
first digit: a gas fee of 0.002 ETH or of 0.0013 ETH pays 0.0001618033988749 ETH, and one of 0.01 ETH pays
0.0016180339887498. The gas fee is taken as `SERVICE_GAS`, 600,000, at the base fee of the block, so anyone can read
the exact amount beforehand with `serviceFee`. A free mint is paid exactly that, as a priced mint is paid exactly its
price: nothing is returned, and any other amount is refused with `WrongPayment`. The fee changes only when the base fee
moves the gas fee across a power of ten; a mint sent just before such a move does not go through. A free name minted
sovereign pays the sovereign fee, which stays in the contract, and the service fee. If the service payee refuses the
payment, the name is not minted.

## Funds

Prices and fees stay in the contract until they are redeemed. `redeem` sends all held ETH to `payee`, and nowhere else.
The controller can change the payee at any time with `setPayee`; whatever is still held then goes to the new one. Anyone
can send ETH to the contract. ERC-20 tokens and ERC-721 tokens that land there by mistake are taken out with `rescue` and
`rescueNFT`, to the payee too.

## Owning other contracts

The minter can be the owner of other contracts, so features and settings can be added beside it while its own code stays
fixed. `execute` makes it call one; `owns` says whether one names it as owner. `execute` refuses the names registry, the
keeper, ENS's registry and factory and the minter itself, and spends only ETH sent with the call, so it can touch no name and
no payment held. How it works: [How a contract can own another contract](../../../docs/reference/CONTRACT_OWNERSHIP.md).

## Other blockchains

This contract works only on Ethereum, because ENS's registry is there. The names it sells are recognised elsewhere:

- Each mint writes the owner's address for Ethereum and ENS's default address for **every EVM chain** (ENSIP-19). Any app on Base, 0G, Hedera's EVM or Arbitrum that resolves ENS finds the owner.
- The default is left out when the owner is a smart-contract wallet, which may not exist at the same address on another chain. Its owner can add addresses by hand.
- The owner can add records for other chains, such as Bitcoin or Solana.
- A contract on another chain cannot read ENS by itself. It needs a proof or a message from Ethereum.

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
| Address | `0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b`, not deployed yet |
| Factory and salt | Create3d, salt label `mindx.agent.names.3rgxla`. The address follows from that wallet and the salt only, not from the code or the arguments |
| `REGISTRY` | mindx.eth's own names registry, `0xD5821d21e2cF4d1B1819aCED75114d195eFb8335`, made in transaction 1 |
| `PARENT`, `parentLabel` | ENS's .eth registry, and `mindx` in it |
| `FACTORY`, `RESOLVER_IMPL` | ENS's VerifiableFactory and PermissionedResolver: each name's resolver is a new one |
| `KEEPER` | made in the same transaction |
| `parentDns` | `mindx.eth` in DNS form |
| `TERM` | 100 years. A name still lives only while mindx.eth is registered |
| `controller` | the same wallet: it sets the prices, the fee, the payee, the reserved labels, and open or closed |
| `sovereignFee` | the φ fee, above |

All but the last two can never change. `payee` starts empty and is set in transaction 4; nothing can be sold or redeemed without one.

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
| `setFreeFrom` | controller | the label length from which a name has no price. It starts at 13; 0 means no length is free |
| `setServicePayee` | controller | who receives the service fee of a free name. It starts as the address of bankon.eth; the zero address means no fee |
| `isGratis`, `phiFee`, `serviceFee` | anyone, free | is a label of this length free; the golden ratio fee on a gas fee; the service fee a free name is minted for in this block |
| `setSovereignFee` | controller | the fee. Zero stops the sale; names already sovereign stay so |
| `redeem` | controller or payee | sends all held ETH to the payee |
| `rescue`, `rescueNFT` | controller or payee | sends held ERC-20 or ERC-721 tokens to the payee |
| `execute` | controller | calls another contract as the minter, to use what it owns |
| `owns` | anyone, free | does that contract name the minter as its owner |
| `setPayee`, `setOpen`, `reserve` | controller | the address payments are redeemed to; open or closed; labels that cannot be bought |
| `setController` | controller | hands these settings on, in one step |
| a plain ETH transfer | anyone | is kept until `redeem` |
| `onERC1155Received` | the registry | accepts only the name this contract is registering at that moment. Any other name sent here is refused, because it would be stuck |
| `REGISTRY`, `PARENT`, `FACTORY`, `RESOLVER_IMPL`, `KEEPER`, `TERM`, `parentLabel`, `parentDns`, `TOKEN_ROLES`, `RESOLVER_ROLES`, `controller`, `prices`, `sovereignFee`, `payee`, `open`, `reserved`, `minted` | anyone, free | the settings and the number minted |

## Events and refusals

Events: `Minted`, `Sovereign`, `Removed`, `Reserved`, `Redeemed`, `Rescued`, `Executed`, `ControllerSet`, `PricesSet`,
`SovereignFeeSet`, `PayeeSet`, `OpenSet`.

| Refusal | When |
|---|---|
| `Closed` | minting is closed, no payee is set, or mindx.eth has lapsed or uses another registry, so a new name would resolve nowhere |
| `BadLabel`, `IsReserved`, `Taken` | the label is not 1 to 63 of `a-z 0-9 -` (no hyphen first or last); it cannot be bought; somebody has it |
| `NoPrice` | the price or the fee is zero, so it is not for sale |
| `WrongPayment` | the payment is not exact |
| `BadOwner` | the owner would be nobody, this contract or its keeper |
| `NotLocked`, `AlreadySovereign`, `NotOwner` | a sovereign sale before the lock; it already is; the caller does not own the name |
| `NotHolder`, `NotController` | the caller may not do this |
| `TransferFailed` | `redeem`, `rescue` or `rescueNFT` could not send. Nothing is lost |
| `Forbidden` | `execute` was aimed at the names, their machinery or the minter itself |
| `CallFailed` | `execute` was aimed at an address with no code, or the target refused without a reason. If it gives one, that comes back instead |
| `Reentered` | a call from inside another one |

Removing a sovereign name is refused by ENS's registry itself.

## Know before signing

- A sovereign name cannot be made ordinary again, and the fee is not returned.
- Making a name sovereign gives its token a new number, and ends any rights its owner gave others on the token.
- Removal of an ordinary name is at the holder's word, without refund. Buyers must be told, and the names page does.
- The holder of mindx.eth can also register a name in the registry directly, without this contract. Such a name is sovereign from the start. The names page never does this; it uses `issue`.
- Nobody can upgrade the registry, so later ENS fixes to it cannot be applied.
- The holder of mindx.eth can still stop new sales, by taking this contract's right to register. Making a name sovereign stops with it. Names already sold are not affected.
- If mindx.eth is ever left to expire, every name under it stops resolving, sovereign or not, and the minter stops selling by itself. Anyone may pay ENS to renew it.
- What the controller approves through `execute`, such as a token allowance, stays approved after the controller changes.
- `setController` has no second step. A wrong address loses the settings for good.
- A name lasts 100 years and its owner cannot extend that, sovereign or not. The holder of mindx.eth can. At the end the label is free to buy again. Roadmap: [the 100 year plan](../../../docs/project/100yearplan.md).
- The payee must be able to receive ETH, or `redeem` fails until it is changed. Sales go on. Payments must be exact.
- Whoever has the controller's key can change the payee and take what is held. Redeem often, to a wallet whose key is kept elsewhere. The same key commands every contract the minter owns.

Tested: `ens/test/rehearse-mindx-mainnet.sh` (171 checks on a copy of Ethereum), `ens/contracts/test/sovereign_execute.t.sol` (Foundry, 15 tests that attack `execute`), `ens/contracts/test/sovereign_names.t.sol` (Foundry, 23 tests of the rest, with random buyers), `ens/test/mindx-opener-fork.mjs` (28, the payee and Redeem), `ens/test/mindx-page-fork.mjs` (86), `ens/test/mindx-login-fork.mjs` (25) and `ens/test/subminter-fork.mjs` (44). New: it has not been live on a testnet. Its older sibling without sovereign names, [AgentNames](agent_names.md), is live on Sepolia. **No outside audit.**
