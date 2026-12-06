// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title mintPAI: pay for a name with PAI, USDC, the chain's coin or any coin Uniswap can turn into USDC.
/// @notice Whatever comes in becomes PAI first, and PAI pays. USDC becomes PAI at the CreditWell at 1:1. Any other
///         coin is swapped to USDC on Uniswap and deposited, through swapPAI. The exact price in PAI then goes into
///         the NameEscrow as a pending request made for the payer, and anything over the price returns to the payer
///         as PAI in the same transaction.
/// @dev    The payer is the escrow's requester: a rejection, or a withdrawal after the escrow's wait, pays the payer
///         in PAI, which the CreditWell redeems for USDC at 1:1. This contract keeps nothing between calls, has no
///         owner and no setting, and imports nothing.
interface IToken {
    function balanceOf(address) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IWell {
    function usdc() external view returns (address);
    function pai() external view returns (address);
    function deposit(uint256 usdcIn, address to) external returns (uint256 paiOut);
}

interface ISwapPAI {
    function payWith(bytes calldata path, uint256 amountIn, uint256 minPai, address to, bool withEth, uint256 deadline) external payable returns (uint256 paiOut);
}

interface IEscrow {
    function PAI() external view returns (address);
    function price(string calldata label) external view returns (uint256);
    function requestFor(string calldata label, address owner, address refundTo) external returns (uint256 id);
}

contract mintPAI {
    /// @notice PAI units (18 decimals) per USDC unit (6 decimals).
    uint256 public constant SCALE = 1e12;

    IEscrow public immutable ESCROW;
    IWell public immutable WELL;
    ISwapPAI public immutable SWAP;
    IToken public immutable PAI;
    IToken public immutable USDC;

    uint256 private locked = 1;

    event Paid(uint256 indexed id, address indexed payer, string label, address indexed owner, address coin, uint256 coinIn, uint256 price, uint256 change);

    error TokenFailed();
    error CoinNotSent();
    error Reentered();
    error WrongPAI();

    constructor(IEscrow escrow, IWell well, ISwapPAI swap) {
        ESCROW = escrow;
        WELL = well;
        SWAP = swap;
        PAI = IToken(well.pai());
        USDC = IToken(well.usdc());
        if (escrow.PAI() != address(PAI)) revert WrongPAI();
    }

    modifier lock() {
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    /// @notice What `label` costs: in PAI units, and in USDC units (rounded up).
    function quote(string calldata label) external view returns (uint256 pai, uint256 usdc) {
        pai = ESCROW.price(label);
        usdc = (pai + SCALE - 1) / SCALE;
    }

    /// @notice Pay in PAI. Needs an allowance of the price.
    function payWithPAI(string calldata label, address owner) external lock returns (uint256 id) {
        uint256 price = ESCROW.price(label);
        _call(address(PAI), abi.encodeCall(IToken.transferFrom, (msg.sender, address(this), price)));
        id = _settle(label, owner, price, address(PAI), price);
    }

    /// @notice Pay in USDC, 1:1. Needs an allowance of the price in USDC units.
    function payWithUSDC(string calldata label, address owner) external lock returns (uint256 id) {
        uint256 price = ESCROW.price(label);
        uint256 usdcIn = (price + SCALE - 1) / SCALE;
        _call(address(USDC), abi.encodeCall(IToken.transferFrom, (msg.sender, address(this), usdcIn)));
        _call(address(USDC), abi.encodeCall(IToken.approve, (address(WELL), usdcIn)));
        WELL.deposit(usdcIn, address(this));
        id = _settle(label, owner, price, address(USDC), usdcIn);
    }

    /// @notice Pay in the chain's coin. `amountIn` of msg.value is swapped; the rest of msg.value is the budget for
    ///         swapPAI's fee, and what is not used returns. The swap must give at least the price; PAI over the
    ///         price returns to the payer.
    /// @param path A Uniswap v3 path from the wrapped coin to USDC.
    function payWithCoin(string calldata label, address owner, bytes calldata path, uint256 amountIn, uint256 deadline) external payable lock returns (uint256 id) {
        uint256 price = ESCROW.price(label);
        SWAP.payWith{value: msg.value}(path, amountIn, price, address(this), true, deadline);
        id = _settle(label, owner, price, address(0), amountIn);
        uint256 left = address(this).balance;
        if (left != 0) {
            (bool ok,) = msg.sender.call{value: left}("");
            if (!ok) revert CoinNotSent();
        }
    }

    /// @notice Pay in a token Uniswap can turn into USDC. Needs an allowance of `amountIn`; msg.value is the budget
    ///         for swapPAI's fee, and what is not used returns.
    /// @param path A Uniswap v3 path from the token to USDC.
    function payWithToken(string calldata label, address owner, bytes calldata path, uint256 amountIn, uint256 deadline) external payable lock returns (uint256 id) {
        uint256 price = ESCROW.price(label);
        address token = address(bytes20(path[:20]));
        uint256 before = IToken(token).balanceOf(address(this));
        _call(token, abi.encodeCall(IToken.transferFrom, (msg.sender, address(this), amountIn)));
        uint256 got = IToken(token).balanceOf(address(this)) - before;
        _call(token, abi.encodeCall(IToken.approve, (address(SWAP), got)));
        SWAP.payWith{value: msg.value}(path, got, price, address(this), false, deadline);
        id = _settle(label, owner, price, token, got);
        uint256 left = address(this).balance;
        if (left != 0) {
            (bool ok,) = msg.sender.call{value: left}("");
            if (!ok) revert CoinNotSent();
        }
    }

    /// @dev Put exactly the price into the escrow for the payer, and send every other PAI held here to the payer.
    function _settle(string calldata label, address owner, uint256 price, address coin, uint256 coinIn) private returns (uint256 id) {
        _call(address(PAI), abi.encodeCall(IToken.approve, (address(ESCROW), price)));
        id = ESCROW.requestFor(label, owner, msg.sender);
        uint256 change = PAI.balanceOf(address(this));
        if (change != 0) _call(address(PAI), abi.encodeCall(IToken.transfer, (msg.sender, change)));
        emit Paid(id, msg.sender, label, owner, coin, coinIn, price, change);
    }

    function _call(address token, bytes memory data) private {
        (bool ok, bytes memory ret) = token.call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || (ret.length == 0 && token.code.length == 0)) revert TokenFailed();
    }

    /// @dev swapPAI returns the unused part of its fee budget here; it is forwarded to the payer in the same call.
    receive() external payable {}
}
