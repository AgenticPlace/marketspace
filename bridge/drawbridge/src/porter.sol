// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Owned} from "./base/owned.sol";

/// @notice The part of a LayerZero send library the Porter uses: fees it earned are held there until withdrawn.
interface ISendLibFees {
    function fees(address worker) external view returns (uint256);
    function withdrawFee(address to, uint256 amount) external;
}

/// @title Porter: the Drawbridge's own LayerZero executor, on the sending chain.
/// @notice LayerZero splits a crossing between verifiers, who attest that a message was sent, and an executor, who is
///         paid on the sending chain to deliver it on the other. This contract is the executor's sending half for one
///         bridge: the send library asks it the price of a delivery and credits it that price. The delivery itself is
///         made by the porter service (script/porter.mjs), which anyone could also do: on the destination, delivering
///         a verified message is open to every account.
///
///         What a Porter can and cannot do. It cannot forge, alter or redirect a message: the verifiers decide what
///         is true and the endpoint delivers only that. It can fail to deliver, in which case the message waits and
///         any account may deliver it. It sets a price, and MAX_FEE bounds that price for good.
///
///         Units. A fee is in this chain's own unit as the EVM sees it: wei on Base, tinybars on Hedera. Gas and
///         native drops are in the destination's unit.
/// @author Professor Codephreak
contract Porter is Owned {
    /// @notice What a delivery to one destination costs here.
    /// @param gasPrice This chain's units charged for one unit of destination gas. Zero: this destination is not served.
    /// @param coinRate This chain's units charged for 1e18 units of the destination's coin, for native drops.
    ///                 Zero: no native drop to this destination.
    /// @param overhead Destination gas added to every delivery, for the two transactions around the receiver's own work.
    /// @param maxDrop  The most destination coin one delivery may carry, in the destination's unit.
    struct Price {
        uint128 gasPrice;
        uint128 coinRate;
        uint64 overhead;
        uint128 maxDrop;
    }

    /// @notice The only caller of assignJob: the LayerZero send library on this chain.
    address public immutable SEND_LIB;
    /// @notice The only sender served: the Drawbridge.
    address public immutable CLIENT;
    /// @notice No delivery is ever priced above this, whatever the owner or keeper sets.
    uint256 public immutable MAX_FEE;

    /// @notice May set prices, and nothing else. The service's own key, so prices can follow gas without the owner.
    address public keeper;
    /// @notice Where collected fees go: the account that pays for deliveries.
    address public payee;
    mapping(uint32 eid => Price) public prices;

    uint8 internal constant OPTION_LZRECEIVE = 1;
    uint8 internal constant OPTION_NATIVE_DROP = 2;

    event JobAssigned(uint32 indexed dstEid, uint256 gas, uint256 drop, uint256 fee);
    event PriceSet(uint32 indexed dstEid, uint128 gasPrice, uint128 coinRate, uint64 overhead, uint128 maxDrop);
    event KeeperSet(address indexed keeper);
    event PayeeSet(address indexed payee);
    event Collected(address indexed payee, uint256 amount);

    error NotSendLib();
    error NotClient(address sender);
    error NotPricer();
    error NotServed(uint32 dstEid);
    error BadOptions();
    error Unsupported(uint8 optionType);
    error NoGas();
    error DropTooLarge(uint256 drop, uint256 maxDrop);
    error FeeAboveMax(uint256 fee, uint256 maxFee);
    error ZeroAddress();

    constructor(address _owner, address _sendLib, address _client, address _payee, uint256 _maxFee) Owned(_owner) {
        if (_sendLib == address(0) || _client == address(0) || _payee == address(0)) revert ZeroAddress();
        SEND_LIB = _sendLib;
        CLIENT = _client;
        MAX_FEE = _maxFee;
        payee = _payee;
        emit PayeeSet(_payee);
    }

    // ── what LayerZero calls ───────────────────────────────────────────────

    /// @notice The price of delivering one message to `dstEid` with these executor options.
    function getFee(uint32 dstEid, address sender, uint256, bytes calldata options) external view returns (uint256) {
        (uint256 fee,,) = _price(dstEid, sender, options);
        return fee;
    }

    /// @notice Called by the send library inside a send. It credits this contract the returned fee.
    function assignJob(uint32 dstEid, address sender, uint256, bytes calldata options) external returns (uint256 fee) {
        if (msg.sender != SEND_LIB) revert NotSendLib();
        uint256 gas;
        uint256 drop;
        (fee, gas, drop) = _price(dstEid, sender, options);
        emit JobAssigned(dstEid, gas, drop, fee);
    }

    // ── prices and money ───────────────────────────────────────────────────

    /// @notice Owner or keeper. MAX_FEE still bounds every job.
    function setPrice(uint32 dstEid, Price calldata p) external {
        if (msg.sender != owner && msg.sender != keeper) revert NotPricer();
        prices[dstEid] = p;
        emit PriceSet(dstEid, p.gasPrice, p.coinRate, p.overhead, p.maxDrop);
    }

    function setKeeper(address _keeper) external onlyOwner {
        keeper = _keeper;
        emit KeeperSet(_keeper);
    }

    function setPayee(address _payee) external onlyOwner {
        if (_payee == address(0)) revert ZeroAddress();
        payee = _payee;
        emit PayeeSet(_payee);
    }

    /// @notice Anyone. Move every fee earned so far from the send library to the payee.
    function collect() external returns (uint256 amount) {
        amount = ISendLibFees(SEND_LIB).fees(address(this));
        if (amount == 0) return 0;
        ISendLibFees(SEND_LIB).withdrawFee(payee, amount);
        emit Collected(payee, amount);
    }

    // ── the sum ────────────────────────────────────────────────────────────

    /// @dev fee = (gas asked + overhead) × gasPrice + drop × coinRate / 1e18, rounded up, never above MAX_FEE.
    function _price(uint32 dstEid, address sender, bytes calldata options)
        internal
        view
        returns (uint256 fee, uint256 gas, uint256 drop)
    {
        if (sender != CLIENT) revert NotClient(sender);
        Price memory p = prices[dstEid];
        if (p.gasPrice == 0) revert NotServed(dstEid);
        (gas, drop) = _read(options);
        if (gas == 0) revert NoGas();
        if (drop != 0 && (p.coinRate == 0 || drop > p.maxDrop)) {
            revert DropTooLarge(drop, p.coinRate == 0 ? 0 : p.maxDrop);
        }
        fee = (gas + p.overhead) * p.gasPrice + (drop * p.coinRate + 1e18 - 1) / 1e18;
        if (fee > MAX_FEE) revert FeeAboveMax(fee, MAX_FEE);
    }

    /// @dev Executor options as the send library passes them: [worker id 1][size 2][type 1][data size-1], repeated.
    ///      Delivery gas (type 1) and native drops (type 2) are summed. A value sent with the delivery, composed
    ///      messages and ordered delivery are not offered.
    function _read(bytes calldata o) internal pure returns (uint256 gas, uint256 drop) {
        uint256 i;
        while (i < o.length) {
            if (i + 4 > o.length) revert BadOptions();
            uint256 size = uint16(bytes2(o[i + 1:i + 3]));
            uint8 kind = uint8(o[i + 3]);
            if (size == 0 || i + 3 + size > o.length) revert BadOptions();
            bytes calldata d = o[i + 4:i + 3 + size];
            if (kind == OPTION_LZRECEIVE) {
                if (d.length != 16) revert Unsupported(kind); // 32 bytes would carry a value with the delivery
                gas += uint128(bytes16(d));
            } else if (kind == OPTION_NATIVE_DROP) {
                if (d.length != 48) revert BadOptions();
                drop += uint128(bytes16(d[:16]));
            } else {
                revert Unsupported(kind);
            }
            i += 3 + size;
        }
    }
}
