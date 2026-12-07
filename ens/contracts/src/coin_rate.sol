// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title CoinRate: how much of the chain's coin one priced unit costs now, read from one on-chain price feed.
/// @notice NameRegistry asks `coinFor(amount)` when its prices are kept in a unit other than the coin: dollars, or
///         bitcoin. The buyer pays in the coin (ETH on Ethereum) and the payee receives the coin; no token is used.
///         The feed is a contract with Chainlink's read interface (`latestRoundData`, `decimals`). Two shapes:
///           coin priced in the unit   "ETH / USD": the answer is units per coin      -> COIN_PER_UNIT is false
///           unit priced in the coin   "BTC / ETH": the answer is coin per unit       -> COIN_PER_UNIT is true
///         An answer older than MAX_AGE seconds, or not above zero, is refused: nothing can be bought until the feed
///         answers again. A stale price is never used.
/// @dev    Nothing here can be changed: no owner, no setter. To use another feed, deploy another CoinRate and point
///         the registry at it (`setRate`). Whoever runs the feed can move the price; that is the trust taken on.
contract CoinRate {
    address public immutable FEED;
    bool public immutable COIN_PER_UNIT;
    /// @notice Decimals of the priced unit as the registry stores it (6 for dollars as 1000000, 8 for bitcoin in sats).
    uint8 public immutable UNIT_DECIMALS;
    uint8 public immutable FEED_DECIMALS;
    /// @notice Decimals of the chain's coin as a contract sees `msg.value`: 18 on most EVM chains, 8 on Hedera
    ///         (tinybars; on Hedera use HbarRate instead, which needs no feed).
    uint8 public immutable COIN_DECIMALS;
    uint256 public immutable MAX_AGE;

    error NoAnswer();
    error Stale();

    constructor(address feed, bool coinPerUnit, uint8 unitDecimals, uint8 coinDecimals, uint256 maxAge) {
        FEED = feed;
        COIN_DECIMALS = coinDecimals;
        COIN_PER_UNIT = coinPerUnit;
        UNIT_DECIMALS = unitDecimals;
        MAX_AGE = maxAge;
        (bool done, bytes memory ret) = feed.staticcall(abi.encodeWithSelector(0x313ce567)); // decimals()
        if (!done || ret.length != 32) revert NoAnswer();
        FEED_DECIMALS = abi.decode(ret, (uint8));
    }

    /// @notice The feed's answer now and when it was written. Reverts if it is missing, not positive, or too old.
    function answer() public view returns (uint256 value, uint256 updatedAt) {
        (bool done, bytes memory ret) = FEED.staticcall(abi.encodeWithSelector(0xfeaf968c)); // latestRoundData()
        if (!done || ret.length != 160) revert NoAnswer();
        int256 a;
        (, a,, updatedAt,) = abi.decode(ret, (uint80, int256, uint256, uint256, uint80));
        if (a <= 0) revert NoAnswer();
        if (updatedAt > block.timestamp || block.timestamp - updatedAt > MAX_AGE) revert Stale();
        value = uint256(a);
    }

    /// @notice The coin, in wei, that `amount` of the priced unit costs now, rounded up.
    function coinFor(uint256 amount) external view returns (uint256) {
        (uint256 a,) = answer();
        uint256 num;
        uint256 den;
        if (COIN_PER_UNIT) {
            num = amount * a * 10 ** uint256(COIN_DECIMALS);
            den = 10 ** (uint256(FEED_DECIMALS) + UNIT_DECIMALS);
        } else {
            num = amount * 10 ** (uint256(COIN_DECIMALS) + FEED_DECIMALS);
            den = a * 10 ** UNIT_DECIMALS;
        }
        return (num + den - 1) / den;
    }
}
