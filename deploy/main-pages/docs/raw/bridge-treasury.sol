// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin} from "./base/coin.sol";

/// @title Treasury: holds the fees. Only the OVERLORD redeems.
/// @notice receive() writes storage: pay in with a call, not transfer().
/// @dev Full description: treasury.md
/// @author Professor Codephreak
contract Treasury {
    address public overlord;
    address public pendingOverlord;
    uint256 public received;
    uint256 public redeemed;

    event Paid(address indexed from, uint256 amount);
    event Redeemed(address indexed to, uint256 amount);
    event RedeemedToken(address indexed token, address indexed to, uint256 amount);
    event OverlordOffered(address indexed overlord, address indexed next);
    event OverlordChanged(address indexed previous, address indexed overlord);

    error NotOverlord();
    error NotOffered();

    constructor(address _overlord) {
        require(_overlord != address(0), "TREASURY/zero");
        overlord = _overlord;
        emit OverlordChanged(address(0), _overlord);
    }

    modifier onlyOverlord() {
        if (msg.sender != overlord) revert NotOverlord();
        _;
    }

    receive() external payable {
        received += msg.value;
        emit Paid(msg.sender, msg.value);
    }

    /// @notice OVERLORD. Offer the right; zero withdraws the offer.
    function offerOverlord(address next) external onlyOverlord {
        pendingOverlord = next;
        emit OverlordOffered(msg.sender, next);
    }

    /// @notice The offered address only.
    function acceptOverlord() external {
        if (msg.sender != pendingOverlord || msg.sender == address(0)) revert NotOffered();
        emit OverlordChanged(overlord, msg.sender);
        overlord = msg.sender;
        pendingOverlord = address(0);
    }

    /// @notice OVERLORD. Send coin.
    function redeem(address payable to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        redeemed += amount;
        Coin.send(to, amount);
        emit Redeemed(to, amount);
    }

    /// @notice OVERLORD. Send an ERC-20 held here.
    function redeemToken(address token, address to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        Coin.transfer(token, to, amount);
        emit RedeemedToken(token, to, amount);
    }
}
