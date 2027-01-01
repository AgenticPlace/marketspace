// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {CreditWell} from "../../core/credit_well.sol";

/// @notice What every HTS token answers at its own address (HIP-719).
interface IHRC719 {
    function associate() external returns (uint256 responseCode);
}

/// @title HederaWell: the CreditWell for Hedera's own USDC, an HTS token.
/// @dev Full description: hedera_well.md
/// @author Professor Codephreak
contract HederaWell is CreditWell {
    uint256 internal constant SUCCESS = 22;
    uint256 internal constant ALREADY_ASSOCIATED = 194;

    event Associated(address indexed token);

    error AssociationFailed(uint256 responseCode);

    constructor(address _usdc, address _pai) CreditWell(_usdc, _pai) {}

    /// @notice Anyone. A contract must be associated before it can hold an HTS token.
    function associate() external hasWell {
        uint256 rc = IHRC719(address(usdc)).associate();
        if (rc != SUCCESS && rc != ALREADY_ASSOCIATED) revert AssociationFailed(rc);
        emit Associated(address(usdc));
    }
}
