// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin} from "./base/coin.sol";
import {Phi} from "./base/phi.sol";

/// @title Troll: the bridge's tollkeeper. It takes the toll, keeps the moat, and pays the Treasury its share.
/// @notice One Troll per Drawbridge. Only that Drawbridge can call it.
///         - The toll is callFee + Tfee, in the chain's coin. callFee is the crossing's gas fee.
///         - The Tfee is the golden ratio's digits one decimal position to the right of callFee's first digit
///           (a callFee of 0.002 has a Tfee of 0.0001618033988749…; base/phi.sol). It is not a share of callFee.
///           61.8% of the Tfee goes to the moat and 38.2% to the Treasury.
///         - The moat is the coin held to pay return messages. It receives the gas-fee part of every toll.
///         - collect() takes the toll and returns anything above it to the Drawbridge, which returns it to the payer.
///         - fundAck() is the moat's only way out: it pays the LayerZero fee of one return message.
///         Coin sent straight here joins the moat. Nothing here can be withdrawn by anyone.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§4 fees, the toll and the moat)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract Troll {
    /// @notice The golden ratio to 18 decimals. The Tfee is these digits, placed by the gas fee's first digit.
    uint256 public constant PHI_WAD = 1_618033988749894848;
    /// @notice The moat's share of the Tfee: 1/phi, 18 decimals. The Treasury gets the rest.
    uint256 public constant PHI_INV_WAD = 618033988749894848;
    uint256 public constant WAD = 1e18;

    /// @notice The only caller of collect() and fundAck().
    address public immutable drawbridge;
    /// @notice Where 38.2% of every Tfee is paid (treasury.sol).
    address payable public immutable treasury;

    /// @notice Coin held to pay return messages. Equals this contract's balance.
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

    /// @notice Take the toll for one crossing out of msg.value and return the rest to the Drawbridge.
    /// @param payer   Who raised the crossing (for the event only).
    /// @param callFee The crossing's gas fee as the Drawbridge measured it.
    /// @return refund What was paid above the toll, already sent back to the Drawbridge.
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

    /// @notice The Tfee on a gas fee of `callFee`: the golden ratio's digits one position right of its first digit.
    function tfeeOf(uint256 callFee) external pure returns (uint256) {
        return Phi.fee(callFee);
    }

    /// @notice The whole toll for a gas fee of `callFee`: the gas fee and its Tfee.
    function tollOf(uint256 callFee) external pure returns (uint256) {
        return callFee + Phi.fee(callFee);
    }

    /// @notice Send `fee` from the moat to the Drawbridge to pay one return message. Reverts if the moat holds less.
    function fundAck(bytes32 crossingId, uint256 fee) external onlyBridge {
        require(fee <= moat, "TROLL/moat-dry");
        moat -= fee;
        Coin.send(drawbridge, fee);
        emit AckFunded(crossingId, fee);
    }

    /// @notice Coin sent here deepens the moat.
    receive() external payable {
        moat += msg.value;
    }
}
