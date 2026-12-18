# THOT v3 and THlNK

Source: [`THOT_v3.sol`](THOT_v3.sol) and [`THlNK.sol`](THlNK.sol). THlNK also has its own page: [`THlNK.md`](THlNK.md).

Both are new (2026-12-15), tested, and have had no outside audit. Neither can be upgraded or paused.

## THOT_v3.sol

A THOT is a fixed reference to data. It records the sha256 of the bytes, the array they form (up to four axes built from
THOT8), an optional embedding with its model, what it descends from, and the author's royalty.

| Part | What it does |
|---|---|
| `anchor(holder, a)` | Anyone anchors their own THOT, minted to the holder they name, such as an agent's account |
| `commit(author, holder, a)` | A pillar anchors for an author. The id includes the sender, so a pillar cannot take an author's id |
| `setPrice`, `buy(id, price)` | Sale at the price the buyer names, plus the φ fee. Anything more comes back. Author, platform and seller are credited, and withdraw |
| `phiFee(gasUnits)` | The platform's fee on that much gas |
| `payRoyalty` | Pays the royalty and the φ fee and opens one move, usable only by whoever paid |
| `addLocator` | Adds a home for the bytes. None can be removed |
| `recordCommit`, `recordStorage`, `recordAttestation` | Evidence of permanence, each naming who claimed it |
| `guard` | The one contract that may move the THOT. An encrypted THOT names THOTSeal |
| `rootOf` | The hash, as `iNFTEvolution` and `iNFTAttributes` read it |

Policies: `ROYAL` (default, locked until paid), `OPEN` (moves freely), `BOUND` (never moves).

**The platform takes nothing from the price.** On each paid move bankon.eth is owed the φ fee on the gas, on top: φ's digits
one decimal place after the first digit of the gas cost. 0.001 of gas adds 0.000161803398874989, 0.001161803398874989 in
all. The gas is a fixed 120,000 units at the transaction's gas price, and never below the chain's floor. The admin (bankon.eth) can name pillars and attesters and change who the platform's share is paid to. It cannot move, stop
or change a THOT, and it can renounce.

## The rest of THOT_v3.sol

| Call | Who | What |
|---|---|---|
| `setPayout` | an author | where their royalties go from now on, when not to their own address |
| `withdraw` | anyone owed | takes what the contract holds for them |
| `setPlatform` | admin | who receives the platform's fee |
| `referenceOf`, `evidenceOf`, `permanenceOf` | anyone, free | the whole record; the claims that the bytes are kept; and how strong those are: referenced, committed, stored or attested |
| `authorOf`, `payoutOf`, `isBound`, `locked`, `cellsOf`, `locatorCount`, `locatorAt`, `priceOf`, `clearedBy`, `balanceDue`, `platform` | anyone, free | reads |
| `royaltyDue`, `royaltyInfo` | anyone, free | what one move owes; ERC-2981, where a ROYAL THOT answers zero because it collects its own |
| `idOf` | anyone, free | the id an anchor will get |
| `hashIndex` | anyone, free | the first THOT that recorded a hash. An aid for looking up, not proof of authorship |
| `GAS_PRICE_FLOOR`, `MOVE_GAS_UNITS`, `MAX_ROYALTY_BPS`, `MAX_URI_LENGTH`, `PILLAR_ROLE`, `ATTESTER_ROLE` | anyone, free | constants |

The usual ERC-721 calls: `ownerOf`, `balanceOf`, `approve`, `getApproved`, `setApprovalForAll`, `isApprovedForAll`, `transferFrom`, `safeTransferFrom`, `name`, `symbol`, `tokenURI`, `supportsInterface`.

`grantRole`, `revokeRole` (the admin), `renounceRole` (anyone, for their own), `hasRole`, `getRoleAdmin`, `DEFAULT_ADMIN_ROLE`: OpenZeppelin's roles.

## THlNK.sol

A THlNK collects up to 64 THOTs and links them: temporal, causal, correlative, predictive or composite. It has no owner
and no role.

| Part | What it does |
|---|---|
| `create`, `collect`, `link` | Collect by reference; the THOT stays with its holder. Entries and links are only added |
| `putIn`, `buyIn`, `takeOut` | Keep THOTs inside, so they change hands with the THlNK |
| `setPrice`, `buy(id, state, price)`, `payRoyalty` | The same rule as a THOT. The buyer names the contents they saw |

Each paid move credits the author of every collected THOT, by that THOT's own terms on an equal share of the price, then
the curator. The φ fee is on top, on 110,000 units of gas and 36,000 for each collected THOT. Wrapping a THOT does not get around its author.

## Limits

- The chain does not check the bytes, the shape, the model or a link's strength. Those are statements by whoever made them.
- Percentages follow the price the payer declares. Only an author's fixed amount and the φ fee are certain.
- The φ fee covers the gas price the chain reports. On Base that leaves out the fee for posting to Ethereum.
- Selling an agent, or any account, that holds THOTs does not pay the THOTs' authors.
- A full THlNK of 64 authors costs about 2.7 million gas to sell.
