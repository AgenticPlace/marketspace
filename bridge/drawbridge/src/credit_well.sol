// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";
import {ERC20} from "solmate/tokens/ERC20.sol";

interface IPAI {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

/// @title CreditWell: USDC in, PAI out, 1:1. The peg.
/// @notice deposit() takes USDC and mints the same value of PAI. redeem() burns PAI and pays the same value of USDC.
///         USDC has 6 decimals and PAI 18, so 1 USDC unit is exactly 1e12 PAI units, in both directions.
///         No owner, no fee, no pause, no upgrade: the rate is this code and nothing can change it.
///         Backing, at all times: USDC held here x 1e12 = PAI on every chain + PAI in flight on the bridge.
///         On a chain with no well (usdc is the zero address) both functions refuse, and PAI arrives only by bridge.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§1 what it is, §2 contracts)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract CreditWell {
    using SafeTransferLib for ERC20;

    /// @notice PAI units per USDC unit.
    uint256 public constant SCALE = 1e12;
    /// @notice The USDC this well holds. Zero address: no well on this chain.
    ERC20 public immutable usdc;
    /// @notice The PAI token this well mints and burns.
    IPAI public immutable pai;

    event Deposited(address indexed from, address indexed to, uint256 usdcIn, uint256 paiOut);
    event Redeemed(address indexed from, address indexed to, uint256 paiIn, uint256 usdcOut);

    constructor(address _usdc, address _pai) {
        require(_pai != address(0), "WELL/zero-pai");
        usdc = ERC20(_usdc);
        pai = IPAI(_pai);
    }

    modifier hasWell() {
        require(address(usdc) != address(0), "WELL/none-here");
        _;
    }

    /// @notice Take `usdcIn` USDC from the caller (needs an allowance) and mint usdcIn x 1e12 PAI to `to`.
    /// @dev    Reverts unless exactly `usdcIn` arrived, so PAI is never minted against USDC that did not.
    function deposit(uint256 usdcIn, address to) external hasWell returns (uint256 paiOut) {
        require(usdcIn > 0 && to != address(0), "WELL/bad-args");
        uint256 before = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), usdcIn);
        require(usdc.balanceOf(address(this)) - before == usdcIn, "WELL/fee-on-transfer");
        paiOut = usdcIn * SCALE;
        pai.mint(to, paiOut);
        emit Deposited(msg.sender, to, usdcIn, paiOut);
    }

    /// @notice Burn `paiIn` PAI from the caller and pay paiIn / 1e12 USDC to `to`.
    /// @dev    `paiIn` must be a whole multiple of 1e12, so nothing is burned that USDC cannot pay for.
    function redeem(uint256 paiIn, address to) external hasWell returns (uint256 usdcOut) {
        require(paiIn > 0 && paiIn % SCALE == 0 && to != address(0), "WELL/bad-args");
        usdcOut = paiIn / SCALE;
        pai.burn(msg.sender, paiIn); // burn before paying out
        usdc.safeTransfer(to, usdcOut);
        emit Redeemed(msg.sender, to, paiIn, usdcOut);
    }
}
