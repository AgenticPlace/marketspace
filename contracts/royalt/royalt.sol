// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @notice The pull payment of an iNFT with enforced royalties: it pays the caller's credit to `to`.
interface IRoyaltySource {
    function withdrawRoyalty(address payable to) external;
}

/// @title RoyalT: the royalty collector for the marketspace (iNFT sales and THOT distribution).
/// @notice An extension of iNFT. It is not part of the bridge and nothing in the bridge refers to it.
///         RoyalT receives royalties and answers ERC-2981 royaltyInfo at 1.618...% of a sale price. render(),
///         callable by anyone, sends everything accrued to CROWN.
///         An iNFT with enforced royalties does not send them: it credits the receiver, who must collect. collect(),
///         callable by anyone, makes RoyalT collect its credit from such an iNFT. This file imports nothing. CROWN is a constant: it must be set to the
///         collecting address before this is compiled for deployment. As written it is the burn address, so a
///         deployment of this file as it stands would destroy what it collects.
/// @author Professor Codephreak
contract RoyalT {
    /// @notice Where render() pays. A placeholder: set it before compiling for deployment.
    address public constant CROWN = 0x000000000000000000000000000000000000dEaD;

    /// @notice The royalty rate: 1.6180339887498948%, 18 decimals.
    uint256 public constant GOLDEN_ROYALTY_WAD = 16180339887498948;

    uint256 public accrued;
    uint256 public renderedTotal;

    event Tribute(address indexed source, uint256 amount);
    event Rendered(address indexed caller, uint256 amount);

    receive() external payable {
        accrued += msg.value;
        emit Tribute(msg.sender, msg.value);
    }

    /// @notice Collect what `source` has credited to RoyalT. Anyone may call. The coin arrives through receive()
    ///         and is counted there. Reverts if `source` holds no credit for RoyalT.
    function collect(address source) external {
        IRoyaltySource(source).withdrawRoyalty(payable(address(this)));
    }

    /// @notice Send everything accrued to CROWN. Anyone may call.
    function render() external {
        uint256 a = accrued;
        require(a > 0, "ROYALT/empty");
        accrued = 0;
        renderedTotal += a;
        (bool ok,) = CROWN.call{value: a}("");
        require(ok, "ROYALT/not-sent");
        emit Rendered(msg.sender, a);
    }

    /// @notice ERC-2981: the receiver is CROWN and the royalty is 1.618...% of `salePrice`, for every token id.
    function royaltyInfo(uint256, uint256 salePrice)
        external
        pure
        returns (address receiver, uint256 royaltyAmount)
    {
        receiver = CROWN;
        royaltyAmount = salePrice * GOLDEN_ROYALTY_WAD / 1e18;
    }
}
