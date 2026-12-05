// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {ERC20} from "solmate/tokens/ERC20.sol";

/// @title PAI: the PAI token on an EVM chain. 1 PAI is 1 USDC held in the CreditWell.
/// @notice An ERC-20 with 18 decimals and two minters, both fixed at deployment:
///         - `well`, the CreditWell: mints when USDC is deposited, burns when PAI is redeemed.
///         - `drawbridge`, the bridge: burns when PAI leaves this chain, mints when it arrives.
///         No owner, no setter, no pause, no upgrade. The symbol carries the chain as a prefix: basePAI on Base,
///         gPAI on 0G. On Hedera PAI is an HTS token behind hbar_pai.sol, not this contract.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§1 what it is, §2 contracts)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract PAI is ERC20 {
    /// @notice The CreditWell on this chain.
    address public immutable well;
    /// @notice The Drawbridge on this chain.
    address public immutable drawbridge;

    error NotMinter();

    constructor(address _well, address _drawbridge, string memory _name, string memory _symbol)
        ERC20(_name, _symbol, 18)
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

    /// @notice Destroy `amt` of `from`'s balance, without an allowance. Well or Drawbridge only; each calls it
    ///         only with from == its own caller.
    function burn(address from, uint256 amt) external onlyMinter {
        _burn(from, amt);
    }
}
