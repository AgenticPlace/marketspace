// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Token} from "./base/token.sol";

/// @title PAI: the PAI token on an EVM chain. 1 PAI is 1 USDC held in the CreditWell.
/// @notice An ERC-20 with 18 decimals and two minters, both fixed at deployment:
///         - `well` is the CreditWell: it mints on deposit and burns on redeem.
///         - `drawbridge` is the bridge: it burns when PAI leaves this chain and mints when it arrives.
///         No owner, no setter, no pause, no upgrade. The symbol is the chain's prefix plus PAI: basePAI on Base.
///         On Hedera PAI is an HTS token behind hbar_pai.sol, not this contract.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§1 what it is, §2 contracts)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract PAI is Token {
    /// @notice The CreditWell on this chain.
    address public immutable well;
    /// @notice The Drawbridge on this chain.
    address public immutable drawbridge;

    error NotMinter();

    constructor(address _well, address _drawbridge, string memory _name, string memory _symbol)
        Token(_name, _symbol, 18)
    {
        require(_well != address(0) && _drawbridge != address(0), "PAI/zero");
        well = _well;
        drawbridge = _drawbridge;
    }

    modifier onlyMinter() {
        if (msg.sender != well && msg.sender != drawbridge) revert NotMinter();
        _;
    }

    /// @notice Create `amt` for `to`. Well or Drawbridge only.
    function mint(address to, uint256 amt) external onlyMinter {
        _mint(to, amt);
    }

    /// @notice Destroy `amt` of `from`'s balance, with no allowance. Well or Drawbridge only.
    ///         Each calls it only with `from` equal to its own caller.
    function burn(address from, uint256 amt) external onlyMinter {
        _burn(from, amt);
    }
}
