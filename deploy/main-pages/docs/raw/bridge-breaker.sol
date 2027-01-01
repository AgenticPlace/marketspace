// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

interface IOracleView {
    function fallbackMedian() external view returns (uint256);
}

/// @title DeterministicBreaker: trips when two prices differ by more than maxDivergeBps. No key controls it.
/// @dev Full description: breaker.md
/// @author Professor Codephreak
contract DeterministicBreaker {
    IOracleView public immutable oracle;
    uint256 public immutable maxDivergeBps;

    constructor(address _oracle, uint256 _bps) {
        oracle = IOracleView(_oracle);
        maxDivergeBps = _bps;
    }

    /// @notice True: stop. Also true when either price is missing.
    function tripped(uint256 pythRead) external view returns (bool) {
        uint256 med = oracle.fallbackMedian();
        if (med == 0 || pythRead == 0) return true; // no data → safe-stop
        uint256 hi = pythRead > med ? pythRead : med;
        uint256 lo = pythRead > med ? med : pythRead;
        return (hi - lo) * 10_000 > lo * maxDivergeBps;
    }
}
