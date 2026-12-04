// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {ERC20} from "solmate/tokens/ERC20.sol";

/// @title PAIm — multichain PAI. Minters fixed at construction via CREATE2 precompute.
/// @notice Only the Troll/Spring (deposit/redeem) and Drawbridge (bridge) may mint/burn.
///         No owner. No setter. Addresses are precomputed with CREATE2 and pinned.
/// @author Professor Codephreak — PYTHAI / BANKON
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§1 what it is, §2 contracts)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json (per chain: address, deploy transaction, verified source)
contract PAIm is ERC20 {
    address public immutable gate; // per-chain USDC well (Troll or Spring)
    address public immutable drawbridge; // LayerZero V2 burn-and-mint transport

    error NotMinter();

    /// Symbol per chain, a small-letter prefix where needed (bridge/DESIGN.md, Naming): PAI on Base (the well chain),
    /// gPAI on 0G, hPAI on Hedera (HTS, via the Hedera adapter). Change (AgenticPlace, 2026-12-03): was fixed "PAI".
    constructor(address _gate, address _drawbridge, string memory _name, string memory _symbol)
        ERC20(_name, _symbol, 18)
    {
        require(_gate != address(0) && _drawbridge != address(0), "PAI/zero");
        gate = _gate;
        drawbridge = _drawbridge;
    }

    modifier onlyMinter() {
        if (msg.sender != gate && msg.sender != drawbridge) revert NotMinter();
        _;
    }

    function mint(address to, uint256 amt) external onlyMinter {
        _mint(to, amt);
    }

    function burn(address from, uint256 amt) external onlyMinter {
        _burn(from, amt);
    }
}
