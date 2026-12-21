// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @title Phi: the golden-ratio fee.
/// @notice The fee on a gas fee is NOT a share of it. It is the golden ratio's digits, 1.618033988749894848, placed
///         one decimal position to the right of the gas fee's first digit and carried to the coin's last unit:
///
///             gas fee 0.002      fee 0.0001618033988749…      together 0.0021618033988749…
///             gas fee 0.0013     fee 0.0001618033988749…      (the same first position, the same fee)
///             gas fee 0.01       fee 0.0016180339887498…
///
///         The rule works in whatever unit the chain counts its coin in (wei, or Hedera's tinybars): the digits are
///         cut at that unit. A gas fee of zero pays nothing. (Operator, 2026-12-01 and 2026-12-20. The same
///         arithmetic as xTHRUST's PhiFee.sol and SPINTRADE's lib/phifee.mjs.)
library Phi {
    /// @notice The golden ratio to 18 decimals.
    uint256 internal constant PHI_WAD = 1_618033988749894848;

    /// @notice The golden-ratio fee on `gasFee`, in the same unit.
    function fee(uint256 gasFee) internal pure returns (uint256) {
        if (gasFee == 0) return 0;
        uint256 place = 1;
        while (gasFee / place >= 10) place *= 10; // the position of the first digit
        // phi moved one position below it; `place` is a power of ten, so both forms are exact
        return place >= 1e19 ? PHI_WAD * (place / 1e19) : PHI_WAD * place / 1e19;
    }
}
