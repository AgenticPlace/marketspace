// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  IRoyaltyPolicy — the slot a royalty implementation drops into
/// @notice AgenticPlace needs two numbers per sale that ERC-2981 cannot express together: what the
///         CREATOR is owed, and what the PLATFORM takes. ERC-2981 returns exactly one recipient, so a
///         marketplace that wants both must either bolt on a splitter or ask a policy contract. This
///         is that policy contract, kept as an interface so the implementation can be supplied
///         separately and swapped without touching the token.
///
/// @dev WHY AN INTERFACE AND NOT AN IMPLEMENTATION
///
///      The royalty math in this constellation is already settled and already deployed elsewhere:
///      `THOT/nft/NFRLT.sol` computes `max(fixedAmount, salePrice × percent / 100)` and caps at 25%,
///      matching iNFT2's `MAX_ROYALTY_BPS = 2500`. What does NOT exist anywhere is the platform cut —
///      `AgenticPlace.hireSkillETH` forwards `msg.value` wholesale to the seller and emits
///      `royaltyAmount` hardcoded to zero. So the creator half is solved and the platform half is a
///      policy decision (bps, recipient, on-chain splitter vs off-chain settlement) that belongs to
///      whoever runs the bazaar, not to a library.
///
///      THE RULES AN IMPLEMENTATION MUST FOLLOW, so the two halves compose without double-charging:
///
///        1. Both figures are basis points of the SAME gross `salePrice`, denominator 10000.
///           Never a cut of a cut: a platform fee taken from the post-royalty remainder, or a royalty
///           taken from the post-fee remainder, silently changes both rates.
///        2. `sellerProceeds = salePrice − platformCut − royaltyTotal`, computed once, in that order.
///        3. The caller MUST reject a fill where `platformCut + royaltyTotal > salePrice`. An
///           implementation that can return more than the sale price is a bug, not a configuration.
///        4. Charge once per ownership change. If an implementation also propagates royalties to
///           referenced or parent tokens, those come OUT OF the creator share, never on top of it.
///        5. A seller signs a maximum royalty at listing time; if the on-chain figure has RISEN above
///           it by the time the order fills, the fill reverts rather than quietly taxing the seller.
///           If it has fallen, the lower figure is paid. (This is the one protection the 2023-24 fee
///           wars actually established, and it costs nothing to keep.)
///
///      ENFORCEMENT, HONESTLY: none of the above binds a marketplace that does not call this
///      interface. Hard enforcement lives in the token's transfer path instead: iNFT_7857 can mint a
///      token that does not move until its royalty is paid (v4.2), with terms no role can change. It
///      costs venue access. A token minted without terms stays ADVISORY here, enforced only on the
///      settlement path this project controls — which is why `platformCut` exists on the same
///      interface as `royaltyInfo`. An enforced token must report zero here: charge once per move.
interface IRoyaltyPolicy {
    /// @notice The creator's royalty for a sale, ERC-2981-shaped so existing readers understand it.
    /// @param  tokenId    the token being sold
    /// @param  salePrice  gross sale price, in the sale's currency
    /// @return receiver   who is owed the royalty
    /// @return royaltyAmount  absolute amount, NOT a rate
    function royaltyInfo(uint256 tokenId, uint256 salePrice)
        external
        view
        returns (address receiver, uint256 royaltyAmount);

    /// @notice The platform's cut of the same gross sale price.
    /// @dev    Returns (address(0), 0) when no cut applies — a free venue is a valid policy and must
    ///         not require a separate code path in the caller.
    function platformCut(uint256 salePrice)
        external
        view
        returns (address receiver, uint256 cutAmount);

    /// @notice Every recipient for one sale, for implementations that split among several parties.
    /// @dev    Optional in spirit but declared here so a caller never has to guess whether a policy
    ///         supports splits: an implementation with a single creator returns one-element arrays.
    ///         Arrays exist because ERC-2981's single receiver is the limitation that forced
    ///         registries like Manifold's to return arrays at the read layer.
    /// @return recipients  in payment order
    /// @return amounts     absolute amounts, summing to at most `salePrice` minus the platform cut
    function royaltyBreakdown(uint256 tokenId, uint256 salePrice)
        external
        view
        returns (address[] memory recipients, uint256[] memory amounts);
}
