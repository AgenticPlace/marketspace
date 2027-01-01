// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

struct Limit {
    uint128 limit; // PAI units (18 decimals) per window; 0 = nothing may pass
    uint64 window; // seconds
    uint128 used; // as of `at`
    uint64 at; // block time of the last update
}

/// @title Limits: an amount per time window that refills evenly.
/// @dev Full description: limits.md
/// @author Professor Codephreak
library Limits {
    /// @dev What still counts as used now.
    function decayed(Limit storage l) internal view returns (uint256) {
        if (l.window == 0) return l.used;
        uint256 decay = uint256(l.limit) * (block.timestamp - l.at) / l.window;
        return decay >= l.used ? 0 : l.used - decay;
    }

    /// @dev What may pass now.
    function room(Limit storage l) internal view returns (uint256) {
        uint256 u = decayed(l);
        return l.limit > u ? l.limit - u : 0;
    }

    /// @dev Count `amt` if it fits; otherwise false, and nothing changes.
    function take(Limit storage l, uint256 amt) internal returns (bool) {
        uint256 u = decayed(l) + amt;
        if (u > l.limit) return false;
        l.used = uint128(u);
        l.at = uint64(block.timestamp);
        return true;
    }

    /// @dev Take `amt` back off what was counted.
    function give(Limit storage l, uint256 amt) internal {
        uint256 u = decayed(l);
        l.used = uint128(u > amt ? u - amt : 0);
        l.at = uint64(block.timestamp);
    }

    /// @dev Settle at the old rate, then write the new limit.
    function set(Limit storage l, uint128 limit, uint64 window) internal {
        l.used = uint128(decayed(l));
        l.at = uint64(block.timestamp);
        l.limit = limit;
        l.window = window;
    }
}
