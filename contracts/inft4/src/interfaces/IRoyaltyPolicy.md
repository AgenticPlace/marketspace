# `IRoyaltyPolicy.sol` — the slot a royalty implementation drops into

Two numbers per sale that ERC-2981 cannot express together: what the **creator** is owed, and what
the **platform** takes.

```solidity
function royaltyInfo(uint256 tokenId, uint256 salePrice)
    external view returns (address receiver, uint256 royaltyAmount);
function platformCut(uint256 salePrice)
    external view returns (address receiver, uint256 cutAmount);
function royaltyBreakdown(uint256 tokenId, uint256 salePrice)
    external view returns (address[] memory recipients, uint256[] memory amounts);
```

## Why an interface and not an implementation

The creator half is **already solved** in this constellation: `THOT/nft/NFRLT.sol` computes
`max(fixedAmount, salePrice × percent / 100)` and caps at 25%, which matches `iNFT_7857`'s
`MAX_ROYALTY_BPS = 2500`. It is the descendant of the ROYALNFT line and it works.

The platform half **does not exist anywhere**. `AgenticPlace.hireSkillETH` forwards `msg.value`
wholesale to the seller and emits `royaltyAmount` hardcoded to zero. So the gap is real, and what
fills it — bps, recipient, on-chain splitter versus off-chain settlement — is a policy decision
belonging to whoever runs the bazaar. A library is the wrong place to make one silently.

## The composition rules an implementation must follow

These exist so the two halves cannot double-charge:

1. **Both figures are basis points of the same gross `salePrice`**, denominator 10000. Never a cut of
   a cut: a platform fee taken from the post-royalty remainder, or a royalty from the post-fee
   remainder, silently changes both rates.
2. `sellerProceeds = salePrice − platformCut − royaltyTotal`, computed once, in that order.
3. The caller **must reject** a fill where `platformCut + royaltyTotal > salePrice`. An
   implementation that can return more than the sale price is a bug, not a configuration.
4. **Charge once per ownership change.** If an implementation also propagates royalties to
   referenced or parent tokens, those come *out of* the creator share, never on top of it.
5. A seller signs a **maximum royalty at listing time**. If the on-chain figure has risen above it by
   the time the order fills, the fill reverts rather than quietly taxing the seller; if it has fallen,
   the lower figure is paid. This is the one protection the 2023-24 marketplace fee wars actually
   established, and it costs nothing to keep.

## Why arrays

`royaltyBreakdown` returns arrays because ERC-2981 returns exactly **one** receiver, and that single
limitation is what forced registries like Manifold's `RoyaltyEngineV1` to expose array-shaped reads
in the first place. OpenZeppelin removed `PaymentSplitter` in 5.0 and never replaced it, so any
multi-recipient split is the implementer's own code. An implementation with a single creator returns
one-element arrays; a caller should never have to guess whether splits are supported.

## Enforcement, stated honestly

**The position is hard enforcement, chosen per token.** Nothing in this interface binds a marketplace that
does not call it, so the rule lives in the token's own transfer path: `iNFT_7857` can mint a token that does
not move until its royalty is paid (v4.2, `iNFT_7857.md`), from the original contract or through `Agency`.
Payment buys one move, and the token locks again for the next owner. It needs no admin key: the terms are
fixed at mint and no role can change them.

What it still costs, and what it cannot reach:

- **Venue access.** An outside marketplace's fill reverts unless the royalty was paid first.
- **The percentage depends on the stated price.** A seller can declare low and settle the rest privately, so
  only the fixed amount is a true floor.
- **Control can change without a transfer.** Selling a key or a smart account, or an `authorizeUsage` grant,
  hands over the agent while the token stays put.

**A token minted without terms stays advisory:** ERC-2981 for discovery, with hard enforcement only on the
in-contract sale, where the split happens before anyone can skip it. `platformCut` lives on the same interface
as `royaltyInfo` for that reason. An enforced token reports zero through `iNFT_7857.royaltyInfo`, so the two
systems cannot charge one move twice, as rule 4 requires. A policy implementation serving enforced tokens must
do the same.

## How `Agency` uses it

`Agency.royaltyFor(agencyId, agentTokenId, salePrice)` routes the question and computes nothing. With
no policy set it returns zeros rather than inventing a number. Each agency may carry its own policy
address, falling back to the contract default.
