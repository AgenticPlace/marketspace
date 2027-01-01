// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin, IERC20} from "./base/coin.sol";

interface IPAI {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

/// @title CreditWell: the peg. USDC in, PAI out, 1:1, and back.
/// @notice No owner, fee, pause or upgrade.
/// @dev Full description: credit_well.md
/// @author Professor Codephreak
contract CreditWell {
    /// @notice PAI units (18 decimals) per USDC unit (6).
    uint256 public constant SCALE = 1e12;
    /// @notice Zero: no well on this chain.
    IERC20 public immutable usdc;
    IPAI public immutable pai;

    event Deposited(address indexed from, address indexed to, uint256 usdcIn, uint256 paiOut);
    event Redeemed(address indexed from, address indexed to, uint256 paiIn, uint256 usdcOut);

    constructor(address _usdc, address _pai) {
        require(_pai != address(0), "WELL/zero-pai");
        usdc = IERC20(_usdc);
        pai = IPAI(_pai);
    }

    modifier hasWell() {
        require(address(usdc) != address(0), "WELL/none-here");
        _;
    }

    /// @notice Take exactly `usdcIn` from the caller and mint usdcIn × 1e12 PAI to `to`.
    function deposit(uint256 usdcIn, address to) external hasWell returns (uint256 paiOut) {
        require(usdcIn > 0 && to != address(0), "WELL/bad-args");
        uint256 before = usdc.balanceOf(address(this));
        Coin.transferFrom(address(usdc), msg.sender, address(this), usdcIn);
        require(usdc.balanceOf(address(this)) - before == usdcIn, "WELL/fee-on-transfer");
        paiOut = usdcIn * SCALE;
        pai.mint(to, paiOut);
        emit Deposited(msg.sender, to, usdcIn, paiOut);
    }

    /// @notice Burn the caller's PAI, a multiple of 1e12, and pay USDC to `to`.
    function redeem(uint256 paiIn, address to) external hasWell returns (uint256 usdcOut) {
        require(paiIn > 0 && paiIn % SCALE == 0 && to != address(0), "WELL/bad-args");
        usdcOut = paiIn / SCALE;
        pai.burn(msg.sender, paiIn); // burn before paying out
        Coin.transfer(address(usdc), to, usdcOut);
        emit Redeemed(msg.sender, to, paiIn, usdcOut);
    }
}
