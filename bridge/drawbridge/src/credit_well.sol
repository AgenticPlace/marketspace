// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";
import {ERC20} from "solmate/tokens/ERC20.sol";

interface IPAImGate {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

/// @title CreditWell: USDC in, PAI credit out, 1:1 (new work, AgenticPlace, 2026-12-03).
/// @notice The PAIm `gate`. An agent turns USDC revenue on Base (x402) into PAI, bridges it with DrawbridgeV2, and
///         swaps it to HBAR on Hedera (bridge/DESIGN.md, decision D1 = b). Before this, PAIm's gate was the Troll,
///         which has no deposit path, so no PAI could ever be created.
///         - No owner, no fee, no pause. USDC (6 decimals) maps to PAI (18 decimals) exactly: 1 USDC = 1e12 PAI units.
///         - redeem() burns exact multiples of 1e12 only, so no dust is ever destroyed or created.
///         - Deployed with usdc == address(0) on chains without a well (Hedera, 0G): deposit and redeem refuse there,
///           and PAI arrives only by bridge.
///         Backing: USDC held here x 1e12 == PAI supply on every chain + PAI in flight (tested with the bridge).
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§1 what it is, §2 contracts)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json (per chain: address, deploy transaction, verified source)
contract CreditWell {
    using SafeTransferLib for ERC20;

    uint256 public constant SCALE = 1e12;
    ERC20 public immutable usdc;
    IPAImGate public immutable pai;

    event Deposited(address indexed from, address indexed to, uint256 usdcIn, uint256 paiOut);
    event Redeemed(address indexed from, address indexed to, uint256 paiIn, uint256 usdcOut);

    constructor(address _usdc, address _pai) {
        require(_pai != address(0), "WELL/zero-pai");
        usdc = ERC20(_usdc); // may be zero: no well on this chain
        pai = IPAImGate(_pai);
    }

    modifier hasWell() {
        require(address(usdc) != address(0), "WELL/none-here");
        _;
    }

    function deposit(uint256 usdcIn, address to) external hasWell returns (uint256 paiOut) {
        require(usdcIn > 0 && to != address(0), "WELL/bad-args");
        uint256 before = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), usdcIn);
        require(usdc.balanceOf(address(this)) - before == usdcIn, "WELL/fee-on-transfer"); // mint only what arrived
        paiOut = usdcIn * SCALE;
        pai.mint(to, paiOut);
        emit Deposited(msg.sender, to, usdcIn, paiOut);
    }

    function redeem(uint256 paiIn, address to) external hasWell returns (uint256 usdcOut) {
        require(paiIn > 0 && paiIn % SCALE == 0 && to != address(0), "WELL/bad-args");
        usdcOut = paiIn / SCALE;
        pai.burn(msg.sender, paiIn); // effects before the transfer out
        usdc.safeTransfer(to, usdcOut);
        emit Redeemed(msg.sender, to, paiIn, usdcOut);
    }
}
