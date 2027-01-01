// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin, IERC20} from "../../core/base/coin.sol";
import {Phi} from "../../core/base/phi.sol";
import {IHRC719} from "./hedera_well.sol";

interface IWellSwap {
    function usdc() external view returns (address);
    function pai() external view returns (address);
    function deposit(uint256 usdcIn, address to) external returns (uint256 paiOut);
    function redeem(uint256 paiIn, address to) external returns (uint256 usdcOut);
}

interface IHbarPAI {
    function token() external view returns (address);
}

/// @dev SaucerSwap V1 router, the Uniswap v2 shape. HBAR goes in and comes out as itself.
interface IV2Router {
    function swapExactETHForTokens(uint256 minOut, address[] calldata path, address to, uint256 deadline) external payable returns (uint256[] memory);
    function swapExactTokensForETH(uint256 amountIn, uint256 minOut, address[] calldata path, address to, uint256 deadline) external returns (uint256[] memory);
}

/// @title HederaSwap: HBAR to and from PAI in one transaction, through SaucerSwap and the HederaWell.
/// @notice No owner. Holds nothing between transactions. The caller names the least they accept.
/// @dev Full description: hedera_swap.md
/// @author Professor Codephreak
contract HederaSwap {
    uint256 public constant SCALE = 1e12;
    /// @notice Gas the call cannot measure itself.
    uint256 public constant FEE_OVERHEAD_GAS = 42_000;
    IWellSwap public immutable well;
    address public immutable pai;
    address public immutable usdc;
    IV2Router public immutable router;
    address public immutable whbar;
    address payable public immutable treasury;

    /// @dev 1 free, 2 held.
    uint256 private locked = 1;

    event Bought(address indexed from, address indexed to, uint256 hbarIn, uint256 usdcMid, uint256 paiOut);
    event Sold(address indexed from, address indexed to, uint256 paiIn, uint256 usdcMid, uint256 hbarOut);
    event PhiFee(address indexed payer, uint256 gasFee, uint256 fee);

    error AssociationFailed(address token, uint256 responseCode);

    constructor(address _well, address _router, address _whbar, address payable _treasury) {
        require(_well != address(0) && _router != address(0) && _whbar != address(0) && _treasury != address(0), "SWAP/zero");
        well = IWellSwap(_well);
        pai = well.pai();
        usdc = well.usdc();
        require(usdc != address(0), "SWAP/no-well-here");
        router = IV2Router(_router);
        whbar = _whbar;
        treasury = _treasury;
    }

    modifier guarded(uint256 deadline) {
        require(locked == 1, "SWAP/reentered");
        require(block.timestamp <= deadline, "SWAP/late");
        locked = 2;
        _;
        locked = 1;
    }

    /// @notice Anyone. A contract must be associated before it can hold an HTS token.
    function associate() external {
        _associate(usdc);
        _associate(IHbarPAI(pai).token());
    }

    function _associate(address t) private {
        uint256 rc = IHRC719(t).associate();
        if (rc != 22 && rc != 194) revert AssociationFailed(t, rc); // SUCCESS, already associated
    }

    /// @notice HBAR → USDC → PAI 1:1, to `to`. msg.value is `hbarIn` and the fee budget; what is not used returns.
    function buy(uint256 hbarIn, uint256 minPai, address to, uint256 deadline) external payable guarded(deadline) returns (uint256 paiOut) {
        uint256 g0 = gasleft();
        require(to != address(0) && hbarIn > 0 && msg.value >= hbarIn, "SWAP/bad-args");
        uint256 before = IERC20(usdc).balanceOf(address(this));
        router.swapExactETHForTokens{value: hbarIn}((minPai + SCALE - 1) / SCALE, _path(whbar, usdc), address(this), deadline);
        uint256 usdcMid = IERC20(usdc).balanceOf(address(this)) - before; // only what arrived
        Coin.approve(usdc, address(well), usdcMid);
        paiOut = well.deposit(usdcMid, to);
        require(paiOut >= minPai, "SWAP/min-out");
        emit Bought(msg.sender, to, hbarIn, usdcMid, paiOut);
        _phiFee(g0, msg.value - hbarIn);
    }

    /// @notice PAI → USDC 1:1 → HBAR, to `to`. Approve this contract on the PAI token first. msg.value is the fee budget.
    function sell(uint256 paiIn, uint256 minHbar, address to, uint256 deadline) external payable guarded(deadline) returns (uint256 hbarOut) {
        uint256 g0 = gasleft();
        require(to != address(0) && to != address(this) && paiIn > 0 && paiIn % SCALE == 0, "SWAP/bad-args");
        Coin.transferFrom(IHbarPAI(pai).token(), msg.sender, address(this), paiIn / SCALE);
        uint256 usdcMid = well.redeem(paiIn, address(this));
        Coin.approve(usdc, address(router), usdcMid);
        uint256[] memory out = router.swapExactTokensForETH(usdcMid, minHbar, _path(usdc, whbar), to, deadline);
        hbarOut = out[out.length - 1];
        require(hbarOut >= minHbar, "SWAP/min-out");
        require(IERC20(usdc).allowance(address(this), address(router)) == 0, "SWAP/unspent"); // the router took all of it
        emit Sold(msg.sender, to, paiIn, usdcMid, hbarOut);
        _phiFee(g0, msg.value);
    }

    /// @notice Send at least this; what is not used returns.
    function phiFee(uint256 gasUsed, uint256 gasPrice) external pure returns (uint256) {
        return Phi.fee((gasUsed + FEE_OVERHEAD_GAS) * gasPrice);
    }

    /// @dev Fee on the gas used since `g0`, to the Treasury; the rest of `budget` back to the caller.
    function _phiFee(uint256 g0, uint256 budget) private {
        uint256 gasFee = (g0 - gasleft() + FEE_OVERHEAD_GAS) * tx.gasprice;
        uint256 fee = Phi.fee(gasFee);
        require(budget >= fee, "SWAP/fee");
        if (fee > 0) Coin.send(treasury, fee);
        if (budget > fee) Coin.send(msg.sender, budget - fee);
        emit PhiFee(msg.sender, gasFee, fee);
    }

    function _path(address a, address b) private pure returns (address[] memory p) {
        p = new address[](2);
        (p[0], p[1]) = (a, b);
    }
}
