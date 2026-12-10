// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Agency} from "../src/Agency.sol";

/// @dev The launch every pre-v4.4.0 fixture assumed: the anvil gas figures, no price floor, no caps.
///      The suites written before the caps existed keep their exact numbers by constructing with this.
library AgencyLaunch {
    function open() internal pure returns (Agency.Launch memory) {
        return Agency.Launch({
            seatGasUnits: 310_000,
            creationGasUnits: 222_400,
            gasPriceFloor: 0,
            agenciesPerDay: type(uint256).max,
            seatCap: 50
        });
    }
}
