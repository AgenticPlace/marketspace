// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Test only: stands in for Hedera's exchange-rate system contract (0x168) on a local fork of another chain.
///         The rate is the one Hedera testnet gave on 2026-12-07: one dollar = 20.09929049 HBAR.
contract TestExchangeRate {
    function tinycentsToTinybars(uint256 tinycents) external pure returns (uint256) {
        return tinycents * 2009929049 / 10 ** 10;
    }
}
