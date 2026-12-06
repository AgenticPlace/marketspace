// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

interface IOracleView {
    function fallbackMedian() external view returns (uint256);
}

/// @title DeterministicBreaker: a circuit breaker no key controls.
/// @notice Tripped is: the fallback median and the Pyth read differ by more than maxDivergeBps.
///         It clears by itself when they agree again. Salt: pythai.net/breaker/v1.
/// @author Professor Codephreak
contract DeterministicBreaker {
    IOracleView public immutable oracle;
    uint256 public immutable maxDivergeBps;

    constructor(address _oracle, uint256 _bps) {
        oracle = IOracleView(_oracle);
        maxDivergeBps = _bps;
    }

    /// @notice True is: stop minting and liquidation. A pure function of oracle state.
    /// @param pythRead The current Pyth reference, passed in by a caller who has just updated Pyth.
    function tripped(uint256 pythRead) external view returns (bool) {
        uint256 med = oracle.fallbackMedian();
        if (med == 0 || pythRead == 0) return true; // no data → safe-stop
        uint256 hi = pythRead > med ? pythRead : med;
        uint256 lo = pythRead > med ? med : pythRead;
        return (hi - lo) * 10_000 > lo * maxDivergeBps;
    }
}
