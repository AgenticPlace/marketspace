// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

/// @title Troll: the bridge's tollkeeper. Takes the toll, keeps the moat, pays the Treasury its share of the Tfee.
/// @notice One Troll per Drawbridge, and only that Drawbridge can call it.
///         - collect(): the Drawbridge passes the gas fee it measured for a crossing (`callFee`). The toll is
///           callFee x 1.161803398874989485, in the chain's coin: the gas fee once more, which goes to the moat,
///           plus the Tfee (the troll fee), 16.18...% of the gas fee. 61.8% of the Tfee goes to the moat and 38.2%
///           to the Treasury, in the same call. Anything paid above the toll is returned to the Drawbridge, which
///           returns it to the payer.
///         - fundAck(): the moat's only way out. It pays the LayerZero fee for the message the Drawbridge sends back
///           to the origin chain to settle a crossing.
///         Coin sent straight to this contract is added to the moat. Nothing here can be withdrawn by anyone.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§4 fees, the toll and the moat)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract Troll {
    /// @notice Toll per unit of gas fee: 1 + phi/10, 18 decimals.
    uint256 public constant GOLDEN_TOLL_WAD = 1_161803398874989485;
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
        uint256 toll = callFee * GOLDEN_TOLL_WAD / WAD;
        if (msg.value < toll) revert TollUnpaid();
        uint256 tfee = toll - callFee;
        uint256 toMoat = tfee * PHI_INV_WAD / WAD;
        uint256 toTreasury = tfee - toMoat; // the remainder, so no unit is lost to rounding
        moat += callFee + toMoat;
        SafeTransferLib.safeTransferETH(treasury, toTreasury);
        refund = msg.value - toll;
        if (refund > 0) SafeTransferLib.safeTransferETH(payable(msg.sender), refund);
        emit TollTaken(payer, callFee, toll, callFee + toMoat, toTreasury);
    }

    /// @notice Send `fee` from the moat to the Drawbridge to pay one return message. Reverts if the moat holds less.
    function fundAck(bytes32 crossingId, uint256 fee) external onlyBridge {
        require(fee <= moat, "TROLL/moat-dry");
        moat -= fee;
        SafeTransferLib.safeTransferETH(payable(drawbridge), fee);
        emit AckFunded(crossingId, fee);
    }

    /// @notice Coin sent here deepens the moat.
    receive() external payable {
        moat += msg.value;
    }
}
