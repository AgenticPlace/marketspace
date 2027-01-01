// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @title Phi: the golden-ratio fee on a gas fee.
/// @notice The digits 1.618033988749894848, placed one decimal position right of the gas fee's first digit.
/// @dev Full description: phi.md
/// @author Professor Codephreak
library Phi {
    uint256 internal constant PHI_WAD = 1_618033988749894848;

    function fee(uint256 gasFee) internal pure returns (uint256) {
        if (gasFee == 0) return 0;
        uint256 place = 1;
        while (gasFee / place >= 10) place *= 10; // the position of the first digit
        return place >= 1e19 ? PHI_WAD * (place / 1e19) : PHI_WAD * place / 1e19;
    }
}
