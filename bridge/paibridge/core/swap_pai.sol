// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Coin, IERC20} from "./base/coin.sol";
import {Phi} from "./base/phi.sol";

interface IWellSwap {
    function usdc() external view returns (address);
    function pai() external view returns (address);
    function deposit(uint256 usdcIn, address to) external returns (uint256 paiOut);
    function redeem(uint256 paiIn, address to) external returns (uint256 usdcOut);
}

/// @dev Uniswap SwapRouter02: no deadline of its own.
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

/// @title swapPAI: PAI to and from another coin in one transaction, through the CreditWell and Uniswap v3.
/// @notice No owner. Holds nothing between transactions. The caller names the least they accept.
/// @dev Full description: swap_pai.md
/// @author Professor Codephreak
contract swapPAI {
    uint256 public constant SCALE = 1e12;
    uint256 public constant PHI_WAD = 1_618033988749894848;
    /// @notice Gas the call cannot measure itself.
    uint256 public constant FEE_OVERHEAD_GAS = 42_000;
    IWellSwap public immutable well;
    IERC20 public immutable pai;
    IERC20 public immutable usdc;
    IV3SwapRouter public immutable router;
    address public immutable weth;
    address payable public immutable treasury;

    /// @dev 1 free, 2 held.
    uint256 private locked = 1;

    event RedeemedAs(address indexed from, address indexed to, address indexed tokenOut, uint256 paiIn, uint256 usdcMid, uint256 amountOut);
    event PhiFee(address indexed payer, uint256 gasFee, uint256 fee);
    event PaidWith(address indexed from, address indexed to, address indexed tokenIn, uint256 amountIn, uint256 usdcMid, uint256 paiOut);

    constructor(address _well, address _router, address _weth, address payable _treasury) {
        require(_well != address(0) && _router != address(0) && _weth != address(0) && _treasury != address(0), "SWAP/zero");
        treasury = _treasury;
        well = IWellSwap(_well);
        pai = IERC20(well.pai());
        usdc = IERC20(well.usdc());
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

    /// @dev Fee on the gas used since `g0`, to the Treasury; the rest of `budget` back to the caller.
    function _phiFee(uint256 g0, uint256 budget) private {
        uint256 gasFee = (g0 - gasleft() + FEE_OVERHEAD_GAS) * tx.gasprice;
        uint256 fee = Phi.fee(gasFee);
        require(budget >= fee, "SWAP/fee");
        if (fee > 0) Coin.send(treasury, fee);
        if (budget > fee) Coin.send(msg.sender, budget - fee);
        emit PhiFee(msg.sender, gasFee, fee);
    }

    /// @notice Send at least this; what is not used returns.
    function phiFee(uint256 gasUsed, uint256 gasPrice) external pure returns (uint256) {
        return Phi.fee((gasUsed + FEE_OVERHEAD_GAS) * gasPrice);
    }

    receive() external payable {
        require(msg.sender == weth, "SWAP/only-weth"); // coin arrives only from unwrapping WETH
    }

    /// @notice PAI → USDC 1:1 → the last coin of `path`, to `to`. msg.value is the fee budget.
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

        Coin.transferFrom(address(pai), msg.sender, address(this), paiIn);
        uint256 usdcMid = well.redeem(paiIn, address(this));
        Coin.approve(address(usdc), address(router), usdcMid);
        amountOut = router.exactInput(
            IV3SwapRouter.ExactInputParams({path: path, recipient: asEth ? address(this) : to, amountIn: usdcMid, amountOutMinimum: minOut})
        );
        require(amountOut >= minOut, "SWAP/min-out");
        require(usdc.allowance(address(this), address(router)) == 0, "SWAP/unspent"); // the router took all of it
        if (asEth) {
            IWETH9(weth).withdraw(amountOut);
            Coin.send(to, amountOut);
        }
        emit RedeemedAs(msg.sender, to, asEth ? address(0) : tokenOut, paiIn, usdcMid, amountOut);
        _phiFee(g0, msg.value);
    }

    /// @notice The first coin of `path` → USDC → PAI 1:1, to `to`. With coin, msg.value is `amountIn` + the fee budget.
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
            uint256 before = IERC20(tokenIn).balanceOf(address(this));
            Coin.transferFrom(tokenIn, msg.sender, address(this), amountIn);
            amountIn = IERC20(tokenIn).balanceOf(address(this)) - before; // spend only what arrived
        }
        Coin.approve(tokenIn, address(router), amountIn);
        uint256 usdcMid = router.exactInput(
            IV3SwapRouter.ExactInputParams({path: path, recipient: address(this), amountIn: amountIn, amountOutMinimum: minPai / SCALE})
        );
        require(IERC20(tokenIn).allowance(address(this), address(router)) == 0, "SWAP/unspent");
        Coin.approve(address(usdc), address(well), usdcMid);
        paiOut = well.deposit(usdcMid, to);
        require(paiOut >= minPai, "SWAP/min-out");
        emit PaidWith(msg.sender, to, withEth ? address(0) : tokenIn, amountIn, usdcMid, paiOut);
        _phiFee(g0, feeBudget);
    }

    /// @dev token (20) then one or more of fee (3) + token (20).
    function _first(bytes calldata path) private pure returns (address a) {
        require(path.length >= 43 && (path.length - 20) % 23 == 0, "SWAP/path");
        a = address(bytes20(path[:20]));
    }

    function _last(bytes calldata path) private pure returns (address a) {
        require(path.length >= 43 && (path.length - 20) % 23 == 0, "SWAP/path");
        a = address(bytes20(path[path.length - 20:]));
    }
}
