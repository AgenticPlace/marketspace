// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title HbarRate: how many tinybars a dollar amount costs now, from Hedera's own exchange rate.
/// @notice For NameRegistry on Hedera, paid in HBAR. Hedera keeps a dollar rate for HBAR in the network itself and
///         offers it to contracts at the system address 0x168 (`tinycentsToTinybars`, HIP-475): no outside feed and
///         no token. The network's rate is set by its governing council and changes about once an hour.
/// @dev    Inside a contract on Hedera `msg.value` is in tinybars (8 decimals), so the registry's HBAR amounts are
///         tinybars; wallets and JSON-RPC show the same value with 18 decimals. Nothing here can be changed.
contract HbarRate {
    address private constant EXCHANGE_RATE = address(0x168);
    /// @notice Decimals of the dollar unit as the registry stores it (6 for dollars as 1000000).
    uint8 public immutable UNIT_DECIMALS;

    error NoAnswer();

    constructor(uint8 unitDecimals) {
        UNIT_DECIMALS = unitDecimals;
    }

    /// @notice The HBAR, in tinybars, that `amount` of the dollar unit costs now, rounded up.
    function coinFor(uint256 amount) external view returns (uint256) {
        // one dollar is 100 cents, and one cent is 10**8 tinycents
        uint256 den = 10 ** uint256(UNIT_DECIMALS);
        uint256 tinycents = (amount * 10 ** 10 + den - 1) / den;
        (bool done, bytes memory ret) = EXCHANGE_RATE.staticcall(abi.encodeWithSelector(0x2e3cff6a, tinycents));
        if (!done || ret.length != 32) revert NoAnswer();
        uint256 tinybars = abi.decode(ret, (uint256));
        if (tinybars == 0) revert NoAnswer();
        return tinybars + 1; // the network rounds down; never undercharge by the remainder
    }
}
