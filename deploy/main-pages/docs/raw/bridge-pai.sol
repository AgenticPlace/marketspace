// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Token} from "./base/token.sol";
import {Owned} from "./base/owned.sol";
import {SpanLedger} from "./base/span_ledger.sol";

/// @title PAI: the PAI token on an EVM chain. 1 PAI is 1 USDC in a CreditWell.
/// @dev Full description: pai.md
/// @author Professor Codephreak
contract PAI is Token, SpanLedger {
    constructor(
        address _well,
        address _drawbridge,
        string memory _name,
        string memory _symbol,
        address _owner,
        uint64 _delay,
        Terms memory _wellTerms,
        Terms memory _bridgeTerms
    ) Token(_name, _symbol, 18) Owned(_owner) SpanLedger(_well, _drawbridge, _delay, _wellTerms, _bridgeTerms) {}

    /// @notice Spans only, within their limits.
    function mint(address to, uint256 amt) external {
        _enterMint(amt);
        _mint(to, amt);
    }

    /// @notice Spans only. No allowance is needed: see SpanLedger._enterBurn.
    function burn(address from, uint256 amt) external {
        _enterBurn(from, amt);
        _burn(from, amt);
    }
}
