// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {ERC20} from "solmate/tokens/ERC20.sol";
import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

/// @title Treasury — holds the phi fees. Only the OVERLORD can redeem from it.
/// @notice New work (AgenticPlace, 2026-12-05; operator: "hold in treasury contract", "only OVERLORD can redeem from
///         treasury"). Anyone and any contract may pay in. One address, fixed at deployment, may take out: the
///         OVERLORD (bankon.eth). No setter, no transfer of that right, no upgrade, no pause: if the OVERLORD's key is
///         lost, what is here stays here.
/// @author Professor Codephreak — PYTHAI / BANKON
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md
contract Treasury {
    using SafeTransferLib for ERC20;

    address public immutable overlord;
    uint256 public received; // all native coin ever paid in
    uint256 public redeemed; // all native coin ever taken out

    event Paid(address indexed from, uint256 amount);
    event Redeemed(address indexed to, uint256 amount);
    event RedeemedToken(address indexed token, address indexed to, uint256 amount);

    error NotOverlord();

    constructor(address _overlord) {
        require(_overlord != address(0), "TREASURY/zero");
        overlord = _overlord;
    }

    modifier onlyOverlord() {
        if (msg.sender != overlord) revert NotOverlord();
        _;
    }

    receive() external payable {
        received += msg.value;
        emit Paid(msg.sender, msg.value);
    }

    /// @notice Take `amount` of the chain's coin out, to `to`. Only the OVERLORD.
    function redeem(address payable to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        redeemed += amount;
        SafeTransferLib.safeTransferETH(to, amount); // reverts if the treasury holds less
        emit Redeemed(to, amount);
    }

    /// @notice Take a token out (fees paid in tokens, or tokens sent here by mistake). Only the OVERLORD.
    function redeemToken(address token, address to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        ERC20(token).safeTransfer(to, amount);
        emit RedeemedToken(token, to, amount);
    }
}
