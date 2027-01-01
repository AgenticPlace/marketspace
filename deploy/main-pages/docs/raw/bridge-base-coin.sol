// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @notice The ERC-20 calls made on tokens we did not write.
interface IERC20 {
    function balanceOf(address a) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @title Coin: sends coin and moves ERC-20 tokens; every failure reverts.
/// @notice A token may answer nothing or true. An address without code is refused.
/// @dev Full description: coin.md
/// @author Professor Codephreak
library Coin {
    error CoinNotSent(address to, uint256 amount);
    error TokenCallFailed(address token);

    function send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert CoinNotSent(to, amount);
    }

    function transfer(address token, address to, uint256 amount) internal {
        _call(token, abi.encodeCall(IERC20.transfer, (to, amount)));
    }

    function transferFrom(address token, address from, address to, uint256 amount) internal {
        _call(token, abi.encodeCall(IERC20.transferFrom, (from, to, amount)));
    }

    function approve(address token, address spender, uint256 amount) internal {
        _call(token, abi.encodeCall(IERC20.approve, (spender, amount)));
    }

    function _call(address token, bytes memory data) private {
        (bool ok, bytes memory ret) = token.call(data);
        bool answered = ret.length == 0 ? token.code.length != 0 : (ret.length == 32 && abi.decode(ret, (bool)));
        if (!ok || !answered) revert TokenCallFailed(token);
    }
}
