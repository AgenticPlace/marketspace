// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin} from "./base/coin.sol";
import {Phi} from "./base/phi.sol";

/// @title Troll: takes the toll, keeps the moat that pays answers, sends the Treasury its share.
/// @notice Only its Drawbridge calls it. Nothing can be withdrawn.
/// @dev Full description: troll.md
/// @author Professor Codephreak
contract Troll {
    uint256 public constant PHI_WAD = 1_618033988749894848;
    /// @notice The moat's share of the Tfee: 1/phi.
    uint256 public constant PHI_INV_WAD = 618033988749894848;
    uint256 public constant WAD = 1e18;

    address public immutable drawbridge;
    address payable public immutable treasury;

    /// @notice Coin held to pay answers.
    uint256 public moat;

    event TollTaken(address indexed payer, uint256 callFee, uint256 toll, uint256 toMoat, uint256 toTreasury);
    event AckFunded(bytes32 indexed crossingId, uint256 fee);

    error NotDrawbridge();
    error TollUnpaid();

    constructor(address _drawbridge, address payable _treasury) {
        require(_drawbridge != address(0) && _treasury != address(0), "TROLL/zero");
        drawbridge = _drawbridge;
        treasury = _treasury;
    }

    modifier onlyBridge() {
        if (msg.sender != drawbridge) revert NotDrawbridge();
        _;
    }

    /// @notice Take callFee + Tfee from msg.value; the rest goes back to the Drawbridge.
    function collect(address payer, uint256 callFee) external payable onlyBridge returns (uint256 refund) {
        uint256 tfee = Phi.fee(callFee);
        uint256 toll = callFee + tfee;
        if (msg.value < toll) revert TollUnpaid();
        uint256 toMoat = tfee * PHI_INV_WAD / WAD;
        uint256 toTreasury = tfee - toMoat; // the remainder, so no unit is lost to rounding
        moat += callFee + toMoat;
        Coin.send(treasury, toTreasury);
        refund = msg.value - toll;
        if (refund > 0) Coin.send(msg.sender, refund);
        emit TollTaken(payer, callFee, toll, callFee + toMoat, toTreasury);
    }

    /// @notice The Tfee on a gas fee.
    function tfeeOf(uint256 callFee) external pure returns (uint256) {
        return Phi.fee(callFee);
    }

    /// @notice Gas fee plus Tfee.
    function tollOf(uint256 callFee) external pure returns (uint256) {
        return callFee + Phi.fee(callFee);
    }

    /// @notice The moat's only way out: the fee of one answer.
    function fundAck(bytes32 crossingId, uint256 fee) external onlyBridge {
        require(fee <= moat, "TROLL/moat-dry");
        moat -= fee;
        Coin.send(drawbridge, fee);
        emit AckFunded(crossingId, fee);
    }

    receive() external payable {
        moat += msg.value;
    }
}
