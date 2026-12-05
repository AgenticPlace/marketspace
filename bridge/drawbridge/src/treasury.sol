// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {ERC20} from "solmate/tokens/ERC20.sol";
import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

/// @title Treasury: holds the fees. Only the OVERLORD can redeem from it.
/// @notice Two fees are paid in: 38.2% of every Tfee, the troll fee on a bridge crossing (troll.sol), and the phi
///         fee of swapPAI (swap_pai.sol). Anyone else may pay in too. One address may take out: the OVERLORD.
///         The OVERLORD can pass that right to another wallet or contract, in two steps so it cannot go astray:
///         1. offerOverlord(next): the OVERLORD names who may take the right. Nothing changes yet, and the OVERLORD
///            can name someone else, or the zero address to withdraw the offer, at any time.
///         2. acceptOverlord(): the named address calls this itself and becomes the OVERLORD. The offer is cleared.
///         So the right moves only to an address that has shown it can act, only by the OVERLORD's own choice, and
///         no one else can start, redirect or complete a handover. The right cannot be given up.
///         There is no upgrade and no pause.
/// @dev    receive() writes storage, so it needs more than the 2,300 gas of a Solidity transfer() or send().
///         Pay in with a call.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§4 fees, the toll and the moat)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract Treasury {
    using SafeTransferLib for ERC20;

    /// @notice The only address that can redeem, and the only one that can offer the right to another.
    address public overlord;
    /// @notice Who the OVERLORD has offered the right to. Zero address: no offer.
    address public pendingOverlord;
    /// @notice All native coin ever paid in.
    uint256 public received;
    /// @notice All native coin ever redeemed.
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

    /// @notice OVERLORD only. Offer the right to `next`, replacing any earlier offer. The zero address withdraws
    ///         the offer. The OVERLORD keeps the right until `next` accepts.
    function offerOverlord(address next) external onlyOverlord {
        pendingOverlord = next;
        emit OverlordOffered(msg.sender, next);
    }

    /// @notice Only the address the OVERLORD offered the right to. It becomes the OVERLORD, and the offer is cleared.
    function acceptOverlord() external {
        if (msg.sender != pendingOverlord || msg.sender == address(0)) revert NotOffered();
        emit OverlordChanged(overlord, msg.sender);
        overlord = msg.sender;
        pendingOverlord = address(0);
    }

    /// @notice Send `amount` of the chain's coin to `to`. OVERLORD only. Reverts if less is held.
    function redeem(address payable to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        redeemed += amount;
        SafeTransferLib.safeTransferETH(to, amount);
        emit Redeemed(to, amount);
    }

    /// @notice Send `amount` of an ERC-20 held here to `to`. OVERLORD only.
    function redeemToken(address token, address to, uint256 amount) external onlyOverlord {
        require(to != address(0), "TREASURY/zero");
        ERC20(token).safeTransfer(to, amount);
        emit RedeemedToken(token, to, amount);
    }
}
