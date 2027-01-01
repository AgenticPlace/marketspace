# `sovereign_names.sol`: SovereignNames, the subminter for yourname.mindx.eth

Source: [`sovereign_names.sol`](sovereign_names.sol). One file with two contracts and no imports, Solidity 0.8.24.

SovereignNames sells subnames of one ENSv2 name. Anyone pays the price and receives `label.mindx.eth` in one transaction:
a token in their wallet, and the name's own resolver with their address already in it. A name with a price is
**sovereign** from its mint: nobody but its owner can remove, change or move it. A name long enough to have no price is
ordinary, minted for the gas and a service fee, and its owner can pay a fee to make it sovereign. ENS's registry keeps
the names and enforces this ([`UserRegistry.md`](../../vendor/registry/UserRegistry.md)).

## Ordinary and sovereign

| | Ordinary | Sovereign |
|---|---|---|
| Which names | a name with no price (13 characters or more), and a name mindx.eth issued | every name with a price (1 to 12 characters), and an ordinary name whose owner paid |
| Costs | the service fee | the price for its length, alone. For a name with no price: the sovereign fee, once, and the service fee |
| mindx.eth's holder can remove it | yes | no, never again |
| mindx.eth's holder can change it, or write its records | no | no |
| bankon.eth can touch it | no | no |
| Moves by the standard market transfer | no, ENS refuses; `unsafeTransfer` works | yes |
| Needs mindx.eth to stay registered | yes | yes |

A name with a price never pays the sovereign fee: `mint` and `mintSovereign` both take exactly its price and make it
sovereign. Because a sovereign name is sold only while `locked()` is true, a name with a price is not sold before the
lock; `quote` says so. A name with no price can be minted before it, as an ordinary one.

The sovereign fee is `0.000632` ETH, one dollar when it was set (2026-12-24), the same as the price of 10 to 12
characters. Only an ordinary name pays it, once, at its mint (`mintSovereign`) or later (`makeSovereign`), and both
calls also take the service fee below for bankon.eth. The agent or participant with no capital pays the gas and the
service fee and has a name; the one dollar is for the right never to lose it.

## Free names and the PHIfee

A name of `freeFrom` characters or more (13) has no price. `priceOf` answers 0 for it, as it does for a length that is
not for sale; `isGratis` tells the two apart, and `quote` says it can be minted. Its buyer pays the gas and a service fee:
the PHIfee on the mint's gas fee, held in the contract with the prices for the payee, bankon.eth. The PHIfee is never a
share. It is the golden ratio's digits, 1.618033988749894848, placed one decimal position to the right of the gas fee's
first digit: a gas fee of 0.002 ETH or of 0.0013 ETH pays 0.0001618033988749 ETH, and one of 0.01 ETH pays
0.0016180339887498. The gas fee is taken as `SERVICE_GAS`, 600,000, at the base fee of the block, so anyone can read
the exact amount beforehand with `serviceFee`. A free mint is paid exactly that, as a priced mint is paid exactly its
price: nothing is returned, and any other amount is refused with `WrongPayment`. The fee changes only when the base fee
moves the gas fee across a power of ten; a mint sent just before such a move does not go through. A free name minted
sovereign, or made sovereign later, pays the sovereign fee and the service fee.

## Funds

mindx.eth owns and controls the registry and the names. bankon.eth collects the money: every PHIprice, sovereign
fee and PHIfee. The two are kept apart so that the mindx.eth key, which has to be in use for minting, cannot reach the
payments if it is stolen.

- Everything paid stays in the contract until `redeem` sends all of it to `payee`, and nowhere else. The payee or the
  controller can ask; either way it goes to the payee.
- The controller names the payee once, in transaction 4 (bankon.eth). After that `setPayee` answers only to the payee
  itself, which can hand the payments on to another address. It cannot be set to nobody.
- So a thief with the controller's key cannot take what is held or turn later payments to itself. It can still do
  what the controller can: change prices, close minting, issue or remove ordinary names, and call other contracts as
  the minter with `execute`.
- If the payee's key is lost, what the contract holds can never be redeemed. A payee that cannot receive ETH makes
  `redeem` fail until that payee names another; sales go on.
- The `ServiceFee` event of each free mint keeps the count of the PHIfees inside what is held.

Nothing is sent to anyone during a mint, because that would raise the buyer's gas. Measured on a copy of Ethereum
2026-12-24, the same free mint cost 615,394 gas with the PHIfee sent to bankon.eth in the mint (an EIP-7702 account,
which runs code to receive), 612,739 sent to a plain wallet, 637,739 sent to a wallet never used before, 608,385 held
in a purse of its own, and 603,101 held with the prices as it is now: 12,293 less than sending it. A mint with a price
costs 503,839. One `redeem` costs its caller about 40,000 gas for any number of mints.

Anyone can send ETH to the contract. ERC-20 tokens, and ERC-721 tokens sent with a plain `transferFrom`, are held and
taken out with `rescue` and `rescueNFT`, to the payee. An ERC-721 `safeTransferFrom` and any ERC-1155 token that is
not a name the contract is registering are refused, so nothing can be stuck there that has no way out. The controller
can also move any asset the contract holds with `execute`, which calls the token as the contract; `execute` spends
only the ETH sent with it, never what the contract holds for the payee.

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
| Chain and signer | Ethereum, by the wallet that holds mindx.eth, transaction 2 of the names launch, 2026-12-25 |
| Address | `0x6665a32C4E10131dB66f693CDF00fa01191b6666`, live since 2026-12-25; open and locked |
| Factory and salt | Create3d, salt label `mindx.agent.names.w1gw5`. The address follows from that wallet and the salt only, not from the code or the arguments |
| `REGISTRY` | mindx.eth's own names registry, `0x66600D1e6a6893C03026A7E232c5a949eE291666`, made in transaction 1 |
| `PARENT`, `parentLabel` | ENS's .eth registry, and `mindx` in it |
| `FACTORY`, `RESOLVER_IMPL` | ENS's VerifiableFactory and PermissionedResolver: each name's resolver is a new one |
| `KEEPER` | made in the same transaction, `0x4ab8eD971A74827B925aF184c9C80Bf01b7B5639` |
| `parentDns` | `mindx.eth` in DNS form |
| `TERM` | the term in the plan, 200 years. A name still lives only while mindx.eth is registered |
| `controller` | the same wallet: it sets the prices, the fee, the reserved labels, and open or closed, and names the payee once |
| `sovereignFee` | 0.000632 ETH, above |

All but the last two can never change. `payee` started empty and was set in transaction 4 to bankon.eth, `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`.

## Every call

| Call | Who | What |
|---|---|---|
| `mint` | anyone, when open; a name with a price only when locked | a name with a price, sovereign, for exactly the price; a name with no price, ordinary, for exactly `serviceFee` |
| `mintSovereign` | anyone, when open and locked | a sovereign name: with a price for exactly the price, with no price for exactly the fee and `serviceFee` |
| `makeSovereign` | the owner of an ordinary name, when locked | pays exactly the fee and `serviceFee`; resolver, records, child registry and expiry stay |
| `issue` | the holder of mindx.eth | gives a name away, reserved ones included, open or closed. Always an ordinary one: only payment makes a name sovereign |
| `remove` | the holder of mindx.eth | removes an ordinary name, for use against bad actors, and reserves its label so that it cannot be bought again. There is no refund |
| `isSovereign`, `removable`, `locked`, `holder` | anyone, free | one answer each, read from ENS |
| `quote` | anyone, free | can it be minted, its price, and why not |
| `available`, `valid`, `priceOf`, `dnsName` | anyone, free | one answer each |
| `setPrices` | controller | nine prices: 1 to 3 characters, 4, 5, 6, 7, 8, 9, 10, 11 or more. Zero means not for sale |
| `setFreeFrom` | controller | the label length from which a name has no price. It starts at 13; 0 means no length is free |
| `isGratis`, `phiFee`, `serviceFee` | anyone, free | is a label of this length free; the golden ratio fee on a gas fee; the service fee a free name is minted for in this block |
| `setSovereignFee` | controller | the fee. Zero stops the sale; names already sovereign stay so |
| `redeem` | controller or payee | sends all held ETH to the payee |
| `setPayee` | the controller once, then only the payee | who is paid. Never nobody |
| `serviceFee`, `phiFee`, `isGratis` | anyone, free | the fee of a free mint in this block; the PHIfee on any gas fee; whether a label has no price |
| `rescue`, `rescueNFT` | controller or payee | sends held ERC-20 or ERC-721 tokens to the payee |
| `execute` | controller | calls another contract as the minter, to use what it owns |
| `owns` | anyone, free | does that contract name the minter as its owner |
| `setOpen`, `reserve` | controller | open or closed; labels that cannot be bought |
| `setController` | controller | hands these settings on, in one step |
| a plain ETH transfer | anyone | is kept for the payee until `redeem` |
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
| `NotLocked`, `AlreadySovereign`, `NotOwner` | a sovereign sale before the lock, which every name with a price is; it already is; the caller does not own the name |
| `NotHolder`, `NotController` | the caller may not do this |
| `TransferFailed` | `redeem`, `rescue` or `rescueNFT` could not send. Nothing is lost |
| `NotPayee`, `BadPayee` | `setPayee` from anyone but the payee, or the controller after the first time; the payee would be nobody |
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
- A name lasts its term, 200 years in the plan, and its owner cannot extend that, sovereign or not. The holder of mindx.eth can. At the end the label is free to buy again. Roadmap: [the 100 year plan](../../../docs/project/100yearplan.md).
- The payee must be able to receive ETH, or `redeem` fails until the payee names another. Sales go on. Payments must be exact.
- Whoever has the controller's key cannot change the payee or take what is held, but commands the settings and every contract the minter owns. Whoever has the payee's key commands the payments.

Tested 2026-12-24, after names with a price became sovereign from their mint and bankon.eth became the payee of every price and fee, with short random runs only (the full-length run has not finished on this machine since): `ens/test/rehearse-mindx-mainnet.sh` (191 checks on a copy of Ethereum), `ens/contracts/test/sovereign_execute.t.sol` (Foundry, 15 tests that attack `execute`) and `ens/contracts/test/sovereign_names.t.sol` (Foundry, 33 tests of the rest, with random buyers; 48 in all). Not run again since that change, and written for the rule before it: `ens/test/mindx-opener-fork.mjs`, `ens/test/mindx-page-fork.mjs`, `ens/test/mindx-login-fork.mjs` and `ens/test/subminter-fork.mjs`. It went live on Ethereum on 2026-12-25 without a testnet run of its own. Its older sibling without sovereign names, [AgentNames](agent_names.md), is live on Sepolia. **No outside audit.**
