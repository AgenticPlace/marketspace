# `BankonPythai.sol` — BANKON PYTHAI, the token that represents PYTHAI

Source: [`BankonPythai.sol`](BankonPythai.sol).

A fixed-supply ERC-20. Name **BANKON**, symbol **PYTHAI**, 18 decimals, **111,111.111111111111111111** in all,
minted once to the overlord (bankon.eth) at construction and never again. One file, no imports, about 300 lines.
The review is [`../AUDIT.md`](../AUDIT.md); the deployment is section 4 of `deploy/OVERLORD_HANDOFF.md`.

Operator decisions recorded against it: it is the token that represents PYTHAI (2026-12-10); the BKPY design in
`thot_proposal/` is not adopted; its address is `0x1111114b410DbD1d47B874a211Df1BF025487999`, salt label
`bankon.pythai.p0wtm` (2026-12-10); it lives on Ethereum only.

## Where it lands, and why there

The token is placed through the Create3d factory `0xa5A2…320A`:

    address = f(factory, deployer, keccak256(label))

The address depends on the factory, on **who signs** (bankon.eth) and on the label, and on nothing else: not on
the bytecode, not on the constructor argument. So the label `bankon.pythai.p0wtm` gives `0x111111…7999` for
bankon.eth on every EVM chain, and a different address for any other signer. The label was ground for an address
that opens with six 1s (eleven 1s in all), the repunit of the supply in the address itself.

Two consequences an operator must hold on to:

- **Only bankon.eth can put the token at this address**, on any chain, for ever (AUDIT R-7).
- **The same address on another chain would be a second, separate supply** of 111,111.111… (AUDIT R-5). The
  plan is Ethereum only; other chains are reached later through a lockbox bridge, never by deploying again.

## Supply

```solidity
uint256 public constant TOTAL_SUPPLY = 111111111111111111111111;   // 111111.111111111111111111 × 10^18
uint256 public immutable totalSupply;
```

The constructor writes the whole supply to `overlord_` and emits one `Transfer(0, overlord_, TOTAL_SUPPLY)`.
There is no `mint`, no `burn`, no rebase, no fee on transfer and no reflection. `totalSupply` is immutable, so
it can be read without a storage load and can never change.

## The constructor argument

```solidity
constructor(address overlord_)
```

`overlord_` receives the supply, the overlord role and the liquidity-wallet role, and is exempt from the trade
caps. It must be given explicitly: under Create3d `msg.sender` is the factory's one-use proxy, so an earlier
version (BKPY.sol) that fell back to `msg.sender` would have minted the whole supply to an address nobody
controls. Zero is refused. On Ethereum (chain 1) the constructor also sets `primaryPairAsset` to wBTC; on any
other chain it stays unset, because wBTC's Ethereum address means nothing elsewhere.

## ERC-20 surface

`transfer`, `approve`, `transferFrom`, `balanceOf`, `allowance`, `totalSupply`, `name`, `symbol`, `decimals`,
with the standard events. Details that differ from a library token:

- An allowance of `type(uint256).max` is never decreased (the usual infinite-approval convention).
- A transfer to `address(0)` reverts; there is no other way to destroy tokens.
- Reverts carry the prefix `PYTHAI:` as strings (not custom errors).
- There is **no `permit`** (EIP-2612) and **no EIP-3009**. Approvals are on-chain transactions; Permit2-based
  routers work after one ordinary approval to Permit2 (AUDIT R-4).

Because nothing happens on transfer except the balance move, every DEX and aggregator quotes it as a plain ERC-20.

## Trade caps: DEX-only, raise-only, switchable

```solidity
uint256 public maxBuy  = 1000 * 10 ** 18;
uint256 public maxSell = 1000 * 10 ** 18;
bool    public limitsEnabled = true;
mapping(address => bool) public isDEX;
mapping(address => bool) public isLimitExempt;
```

A **buy** is a transfer out of a registered pair to a non-pair; a **sell** is a transfer into a pair from a
non-pair. Only those are capped, at 1,000 PYTHAI each by default. A wallet-to-wallet transfer is never capped,
at any amount. An exempt sender or receiver skips the check.

- `raiseMaxBuy` / `raiseMaxSell` only raise: there is no path to lower a cap or set it to zero.
- `setLimitsEnabled(false)` removes the caps; turning them back on restores the current maxima, never tighter.
- `setDEX(pair, true)` and `registerLiquidityPair` accept only a contract, so a holder's ordinary wallet can never
  be marked as a pair. A smart-contract wallet is a contract; see "Sharp edges".
- `wouldBeLimited(from, to, value)` lets a page warn before a wallet signs.

The caps slow a first-block sweep; they are per transfer, not per wallet or per block (AUDIT R-2). A pool that
lives inside a shared contract (Uniswap v4's PoolManager, Balancer's Vault) cannot be capped without capping every
pool in it (AUDIT R-3).

## Liquidity pairs

```solidity
struct LiquidityPair { address quoteAsset; address pair; bool active; }
LiquidityPair[] public liquidityPairs;
address public primaryPairAsset;
```

`registerLiquidityPair(quoteAsset, pair)` records a pair (once), marks it a DEX and returns its index.
`setLiquidityPairActive` switches one on or off (and its DEX mark with it). `pairFor(quoteAsset)` returns the first
active pair for that asset; `allLiquidityPairs` and `liquidityPairCount` list them. `primaryPairAsset` is a label
for pages and indexers (wBTC on Ethereum); the contract does not price anything with it, and it calls no router.

## The overlord role

| function | effect |
|---|---|
| `transferOverlord(to)` | step 1: propose `to`. Proposing zero cancels a proposal. Balances do not move |
| `acceptOverlord()` | step 2: only the proposed address can accept. It becomes overlord and is made exempt |
| `setLiquidityWallet(w)` | records the liquidity wallet and makes it exempt |
| `setLimitExempt(a, bool)` | exempts or un-exempts an address from the caps |

The overlord holds no tokens by virtue of the role and cannot move anyone's balance. What the role can do to a
holder is limited to the caps (only on trades against a marked contract, never below 1,000) and to marking which
contracts count as pairs. After a handover the old overlord keeps its exemption until cleared (AUDIT R-1).

## Rescue

`rescueToken`, `rescueTokenAll` and `rescueETH` return what was **sent to the token contract by mistake**: ETH,
any ERC-20 (tolerating tokens that return nothing, such as USDT), or PYTHAI itself. The contract holds nothing on
anyone's behalf (no fee pool, no staking), so a rescue cannot reach a holder's balance. Only the overlord can call
them, and the destination cannot be zero.

## Every function, in one table

| function | who | effect |
|---|---|---|
| `transfer`, `approve`, `transferFrom` | anyone | ERC-20, with the trade caps on pair transfers |
| `wouldBeLimited` | view | whether a transfer would hit a cap |
| `raiseMaxBuy`, `raiseMaxSell` | overlord | raise a cap; never lower |
| `setLimitsEnabled` | overlord | caps on or off |
| `setDEX` | overlord | mark or unmark a contract as a pair |
| `setLimitExempt` | overlord | exempt or un-exempt an address |
| `setLiquidityWallet` | overlord | record the liquidity wallet (made exempt) |
| `transferOverlord`, `acceptOverlord` | overlord, then the proposed address | two-step handover |
| `registerLiquidityPair`, `setLiquidityPairActive`, `setPrimaryPairAsset` | overlord | pair bookkeeping |
| `pairFor`, `allLiquidityPairs`, `liquidityPairCount` | view | pair reads |
| `rescueToken`, `rescueTokenAll`, `rescueETH` | overlord | return what was sent to the contract by mistake |

## Build

solc 0.8.24, EVM **shanghai**, optimizer 200, no via-IR. Shanghai because the Create3d factory itself uses PUSH0;
the token never meets a chain older than that. Runtime 8,925 bytes. The explorer input is
`../standard-input/BankonPythai.json`; the constructor argument is bankon.eth's address.

## Sharp edges an operator must know before signing

- **The deployment is one-way.** The salt is spent on Ethereum and the supply exists from that block.
- **bankon.eth carries EIP-7702 delegated code on Ethereum.** Whoever controls that delegate can act as
  bankon.eth: the overlord of this token and the holder of the whole supply. Accept it in writing or clear the
  delegation before signing (handoff, section 3).
- **A smart-contract wallet can be marked as a pair.** `setDEX` checks only that the address is a contract, and a
  Safe is one. Its trades would then be capped per transfer at no less than 1,000 PYTHAI; it could never be blocked,
  and wallet-to-wallet transfers stay uncapped.
- **No permit, no EIP-3009, no on-chain votes, no burn.** None can be added later. The operator chose this token
  over the BKPY design that has them (2026-12-10).
- **Never deploy it on a second chain** with the same label: that is a second supply.

## Tests

25 pass (`forge test` in `contracts/bankon-pythai`), two of them invariants; the first 13 also at 20,000 fuzz
runs. The fork rehearsal (`script/rehearse.sh`) checks on a copy of Ethereum that the supply is bankon.eth's,
the factory's proxy holds nothing, wBTC is the first pair asset, and a transfer moves.

## Settings anyone can read

`pendingOverlord` is the address proposed for the overlord role, until it accepts. `liquidityWallet` is the wallet kept for liquidity; it
starts as the overlord and is never capped. `MAINNET_WBTC` is WBTC's address on Ethereum, set as the first pair asset there.
