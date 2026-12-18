# `THlNK.sol`: THOTs collected and linked

Source: [`THlNK.sol`](THlNK.sol). Reads and pays through [`THOT_v3.md`](THOT_v3.md).

A THlNK is one ERC-721 token that collects up to 64 THOTs and records how they relate. Collecting is by reference: the
THOT stays with its holder. The holder of a THlNK can also put THOTs inside it, and those change hands with it.

Deployed with one argument: the address of THOT v3, fixed for good. Name `THlNK`, symbol `THLNK`. **No owner, role, pause
or upgrade.**

## Collect and link

| Call | Who | What |
|---|---|---|
| `create` | anyone | a new THlNK with a title, some THOTs, and the curator's royalty: a fixed amount and up to 10%, for good |
| `collect` | its holder | adds THOTs by reference; nothing is ever removed from the list |
| `link` | its holder | records how two collected THOTs relate: in time, by cause, by likeness, by prediction or as parts, with a strength from 0 to 10000. These are the curator's statements, not proofs |
| `putIn` | its holder | moves their own THOT inside. Approve this contract on the THOT first |
| `buyIn` | its holder | buys a THOT straight into it: one royalty, one φ fee |
| `takeOut` | its holder | moves a THOT out; it stays collected by reference |

## A THlNK moves only when its royalty is paid

It is soulbound (ERC-5192) until then. Each paid move pays:

- **the author of every collected THOT,** by that THOT's own terms, on an equal share of the price. Wrapping a THOT cannot get around its author;
- **the curator** who made the THlNK;
- **the platform,** the φ fee on the move's gas, on top of the price.

| Call | Who | What |
|---|---|---|
| `setPrice` | holder | offers it; 0 withdraws the offer |
| `buy` | anyone | names the contents (`stateOf`) and price they saw, so neither can change under them. What is sent beyond the price and fee comes back |
| `payRoyalty` | holder or operator | opens one move without a sale, for whoever paid |
| `withdraw` | anyone owed | takes what this contract holds for them |
| `royaltyDue`, `locked`, `thotsOf`, `linkCount`, `linkAt`, `heldCount`, `authorOf`, `tokenURI`, `supportsInterface`, `thot`, `count`, `termsOf`, `titleOf`, `collects`, `insideOf`, `stateOf`, `priceOf`, `clearedBy`, `balanceDue`, `MAX_THOTS`, `MAX_CURATOR_BPS`, `MOVE_GAS_UNITS`, `GAS_UNITS_PER_THOT` | anyone, free | reads |
| `onERC721Received` | refuses everything except this contract's own purchases | so a token sent by mistake is not lost |

The usual ERC-721 calls (`transferFrom`, `safeTransferFrom`, `approve`, `setApprovalForAll`, `ownerOf`, `balanceOf`, `getApproved`,
`isApprovedForAll`, `name`, `symbol`) work as normal, except that a transfer needs the royalty first.

## Know before signing

- Percentages follow the price the parties declare. Two people can declare a low price and settle elsewhere; only the fixed amounts are certain.
- Cost grows with the collection: a sale measured about 220,000 gas with three THOTs and 2,700,000 with 64.
- Nothing can be fixed after deployment. New on 2026-12-15, tested, **no outside audit.**
