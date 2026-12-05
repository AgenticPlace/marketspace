// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {ERC20} from "solmate/tokens/ERC20.sol";
import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

interface IWellSwap {
    function usdc() external view returns (address);
    function pai() external view returns (address);
    function deposit(uint256 usdcIn, address to) external returns (uint256 paiOut);
    function redeem(uint256 paiIn, address to) external returns (uint256 usdcOut);
}

/// Uniswap v3 SwapRouter02 (swap-router-contracts IV3SwapRouter): exactInput has no deadline of its own.
interface IV3SwapRouter {
    struct ExactInputParams {
        bytes path;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
    }

    function exactInput(ExactInputParams calldata params) external payable returns (uint256 amountOut);
}

interface IWETH9 {
    function deposit() external payable;
    function withdraw(uint256) external;
}

/// @title swapPAI — redeem PAI into another coin, or pay for PAI with another coin, in one transaction.
/// @notice New work (AgenticPlace, 2026-12-05; operator: "build option A, redeemer pays"). It stands BESIDE the
///         CreditWell and changes nothing about the peg: the well still holds only USDC, equal to all PAI.
///         redeemAs: PAI -> (CreditWell.redeem, 1:1) -> USDC -> (Uniswap v3) -> the coin you asked for.
///         payWith:  your coin -> (Uniswap v3) -> USDC -> (CreditWell.deposit, 1:1) -> PAI.
///         The market sets the price (no oracle). The caller pays the pool fee and the price impact, and sets the
///         least they accept (minOut); below it the whole transaction reverts and nothing moves.
///         The phi fee (operator, 2026-12-05): on top of the network's gas, the caller pays 16.18...% of this call's gas
///         fee (phi/10, the same surcharge rate as the bridge toll, troll.sol) in the chain's own coin. All of it goes to
///         the Treasury contract (treasury.sol), which holds it; only the OVERLORD can redeem from it. Send a little more than the fee; the rest comes back.
///         No owner, no setter, no pause, and it holds nothing between transactions.
/// @author Professor Codephreak — PYTHAI / BANKON
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md
contract swapPAI {
    using SafeTransferLib for ERC20;

    uint256 public constant SCALE = 1e12; // PAI 18 decimals, USDC 6
    uint256 public constant PHI_FEE_WAD = 161803398874989485; // phi/10 of the gas fee, 18 dp (Troll.GOLDEN_TOLL_WAD - 1)
    uint256 public constant FEE_OVERHEAD_GAS = 42_000; // the part of the transaction this call cannot measure (as drawbridge.sol)
    IWellSwap public immutable well;
    ERC20 public immutable pai;
    ERC20 public immutable usdc;
    IV3SwapRouter public immutable router;
    address public immutable weth;
    address payable public immutable treasury; // treasury.sol: holds every phi fee; only the OVERLORD redeems

    uint256 private locked = 1;

    event RedeemedAs(address indexed from, address indexed to, address indexed tokenOut, uint256 paiIn, uint256 usdcMid, uint256 amountOut);
    event PhiFee(address indexed payer, uint256 gasFee, uint256 fee);
    event PaidWith(address indexed from, address indexed to, address indexed tokenIn, uint256 amountIn, uint256 usdcMid, uint256 paiOut);

    constructor(address _well, address _router, address _weth, address payable _treasury) {
        require(_well != address(0) && _router != address(0) && _weth != address(0) && _treasury != address(0), "SWAP/zero");
        treasury = _treasury;
        well = IWellSwap(_well);
        pai = ERC20(well.pai());
        usdc = ERC20(well.usdc());
        require(address(usdc) != address(0), "SWAP/no-well-here");
        router = IV3SwapRouter(_router);
        weth = _weth;
    }

    modifier lock() {
        require(locked == 1, "SWAP/reentered");
        locked = 2;
        _;
        locked = 1;
    }

    modifier live(uint256 deadline) {
        require(block.timestamp <= deadline, "SWAP/late");
        _;
    }

    /// The phi fee for the gas used since `g0`, out of `budget` (the coin sent for it); the rest is returned.
    function _phiFee(uint256 g0, uint256 budget) private {
        uint256 gasFee = (g0 - gasleft() + FEE_OVERHEAD_GAS) * tx.gasprice;
        uint256 fee = gasFee * PHI_FEE_WAD / 1e18;
        require(budget >= fee, "SWAP/fee");
        if (fee > 0) SafeTransferLib.safeTransferETH(treasury, fee);
        if (budget > fee) SafeTransferLib.safeTransferETH(msg.sender, budget - fee);
        emit PhiFee(msg.sender, gasFee, fee);
    }

    /// What to send for the fee at a given gas use and price (send more; the rest is returned).
    function phiFee(uint256 gasUsed, uint256 gasPrice) external pure returns (uint256) {
        return (gasUsed + FEE_OVERHEAD_GAS) * gasPrice * PHI_FEE_WAD / 1e18;
    }

    receive() external payable {
        require(msg.sender == weth, "SWAP/only-weth"); // ETH arrives only from unwrapping
    }

    /// @notice Burn `paiIn` PAI for USDC at 1:1, swap the USDC along `path`, and send the result to `to`.
    /// @param path A Uniswap v3 path that STARTS with USDC (token, fee, token, ...).
    /// @param minOut The least of the final coin the caller accepts.
    /// @param asEth True to receive ETH: the path must end in WETH, which is unwrapped.
    function redeemAs(uint256 paiIn, bytes calldata path, uint256 minOut, address to, bool asEth, uint256 deadline)
        external
        payable
        lock
        live(deadline)
        returns (uint256 amountOut)
    {
        uint256 g0 = gasleft();
        require(to != address(0) && paiIn > 0 && paiIn % SCALE == 0, "SWAP/bad-args");
        require(_first(path) == address(usdc), "SWAP/path-start");
        address tokenOut = _last(path);
        require(tokenOut != address(usdc) && tokenOut != address(pai), "SWAP/path-end");
        require(!asEth || tokenOut == weth, "SWAP/not-weth");

        pai.safeTransferFrom(msg.sender, address(this), paiIn);
        uint256 usdcMid = well.redeem(paiIn, address(this)); // burns this contract's PAI, pays USDC here
        usdc.safeApprove(address(router), usdcMid);
        amountOut = router.exactInput(
            IV3SwapRouter.ExactInputParams({path: path, recipient: asEth ? address(this) : to, amountIn: usdcMid, amountOutMinimum: minOut})
        );
        require(amountOut >= minOut, "SWAP/min-out");
        require(usdc.allowance(address(this), address(router)) == 0, "SWAP/unspent"); // the router took all of it
        if (asEth) {
            IWETH9(weth).withdraw(amountOut);
            SafeTransferLib.safeTransferETH(to, amountOut);
        }
        emit RedeemedAs(msg.sender, to, asEth ? address(0) : tokenOut, paiIn, usdcMid, amountOut);
        _phiFee(g0, msg.value);
    }

    /// @notice Swap `amountIn` of a coin along `path` into USDC and deposit all of it for PAI at 1:1, minted to `to`.
    /// @param path A Uniswap v3 path that ENDS with USDC.
    /// @param withEth True to pay in ETH: the path starts in WETH and msg.value carries `amountIn` plus the phi fee.
    /// @param minPai The least PAI the caller accepts (18 decimals).
    function payWith(bytes calldata path, uint256 amountIn, uint256 minPai, address to, bool withEth, uint256 deadline)
        external
        payable
        lock
        live(deadline)
        returns (uint256 paiOut)
    {
        uint256 g0 = gasleft();
        uint256 feeBudget = msg.value;
        require(to != address(0) && amountIn > 0, "SWAP/bad-args");
        require(_last(path) == address(usdc), "SWAP/path-end");
        address tokenIn = _first(path);
        require(tokenIn != address(usdc) && tokenIn != address(pai), "SWAP/path-start");
        if (withEth) {
            require(tokenIn == weth && msg.value >= amountIn, "SWAP/eth");
            feeBudget = msg.value - amountIn;
            IWETH9(weth).deposit{value: amountIn}();
        } else {
            uint256 before = ERC20(tokenIn).balanceOf(address(this));
            ERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
            amountIn = ERC20(tokenIn).balanceOf(address(this)) - before; // spend only what arrived
        }
        ERC20(tokenIn).safeApprove(address(router), amountIn);
        uint256 usdcMid = router.exactInput(
            IV3SwapRouter.ExactInputParams({path: path, recipient: address(this), amountIn: amountIn, amountOutMinimum: minPai / SCALE})
        );
        require(ERC20(tokenIn).allowance(address(this), address(router)) == 0, "SWAP/unspent");
        usdc.safeApprove(address(well), usdcMid);
        paiOut = well.deposit(usdcMid, to);
        require(paiOut >= minPai, "SWAP/min-out");
        emit PaidWith(msg.sender, to, withEth ? address(0) : tokenIn, amountIn, usdcMid, paiOut);
        _phiFee(g0, feeBudget);
    }

    // a v3 path is token(20) [fee(3) token(20)]+
    function _first(bytes calldata path) private pure returns (address a) {
        require(path.length >= 43 && (path.length - 20) % 23 == 0, "SWAP/path");
        a = address(bytes20(path[:20]));
    }

    function _last(bytes calldata path) private pure returns (address a) {
        require(path.length >= 43 && (path.length - 20) % 23 == 0, "SWAP/path");
        a = address(bytes20(path[path.length - 20:]));
    }
}
