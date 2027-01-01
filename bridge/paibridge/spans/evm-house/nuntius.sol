// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Owned} from "../../core/base/owned.sol";
import {PAIVerifier} from "../../core/verifier.sol";

struct Origin {
    uint32 srcEid;
    bytes32 sender;
    uint64 nonce;
}

struct MessagingParams {
    uint32 dstEid;
    bytes32 receiver;
    bytes message;
    bytes options;
    bool payInLzToken;
}

struct MessagingFee {
    uint256 nativeFee;
    uint256 lzTokenFee;
}

struct MessagingReceipt {
    bytes32 guid;
    uint64 nonce;
    MessagingFee fee;
}

struct UlnConfig {
    uint64 confirmations;
    uint8 requiredDVNCount;
    uint8 optionalDVNCount;
    uint8 optionalDVNThreshold;
    address[] requiredDVNs;
    address[] optionalDVNs;
}

interface IClient {
    function lzReceive(Origin calldata o, bytes32 guid, bytes calldata message, address executor, bytes calldata extra) external payable;
}

/// @title Nuntius: PAI's own messenger. One per chain; answers the calls the Drawbridge makes to an endpoint.
/// @notice Delivers a message once, when PAIVerifier accepts both benches' signatures for it.
/// @dev Full description: nuntius.md
/// @author Professor Codephreak
contract Nuntius is Owned {
    struct Price {
        uint128 gasPrice; // this chain's unit, per gas there
        uint128 coinRate; // this chain's unit for 1e18 of the coin there
        uint64 overhead; // gas beyond what the message asks
        uint128 maxDrop; // most coin handed over with one delivery
    }

    /// @notice About a day of two-second blocks.
    uint64 public constant MAX_DEPTH = 50_000;

    uint32 public immutable EID;
    PAIVerifier public immutable VERIFIER;
    /// @notice No message is priced above this.
    uint256 public immutable MAX_FEE;

    /// @notice The one application served, at the same address on every chain. Named once.
    address public client;
    address public payee;
    /// @notice May set prices only.
    address public keeper;
    /// @notice Blocks a watcher waits. Only raised. Zero: not served.
    mapping(uint32 there => uint64) public depth;
    mapping(uint32 there => Price) public prices;
    mapping(uint32 there => uint64) public outNonce;
    /// @notice By header hash.
    mapping(bytes32 => bool) public delivered;

    /// @dev LayerZero's packet layout.
    event PacketSent(bytes encodedPayload, bytes options, address sendLibrary);
    event Delivered(bytes32 indexed guid, uint32 indexed srcEid, uint64 nonce, address by);
    event ClientNamed(address indexed client);
    event DepthSet(uint32 indexed there, uint64 depth);
    event PriceSet(uint32 indexed there, uint128 gasPrice, uint128 coinRate, uint64 overhead, uint128 maxDrop);
    event KeeperSet(address indexed keeper);
    event PayeeSet(address indexed payee);
    event Collected(address indexed payee, uint256 amount);

    error NotClient(address who);
    error NotServed(uint32 there);
    error WrongFee(uint256 sent, uint256 fee);
    error FeeAboveMax(uint256 fee, uint256 maxFee);
    error DropTooLarge(uint256 drop, uint256 maxDrop);
    error BadOptions();
    error BadHeader();
    error AlreadyDelivered(bytes32 headerHash);
    error CollectFailed();

    constructor(address _owner, uint32 _eid, PAIVerifier verifier, address _payee, uint256 maxFee) Owned(_owner) {
        require(_eid != 0 && _payee != address(0) && maxFee != 0 && address(verifier).code.length != 0, "NUN/zero");
        (EID, VERIFIER, MAX_FEE, payee) = (_eid, verifier, maxFee, _payee);
        emit PayeeSet(_payee);
    }

    function eid() external view returns (uint32) {
        return EID;
    }

    // ── sending ─────────────────────────────────────────────────────────────────────────────────────────────────

    function quote(MessagingParams calldata p, address) public view returns (MessagingFee memory) {
        return MessagingFee(_price(p.dstEid, p.options), 0);
    }

    /// @notice Client only. The fee must be exact.
    function send(MessagingParams calldata p, address) external payable returns (MessagingReceipt memory r) {
        if (msg.sender != client) revert NotClient(msg.sender);
        if (p.receiver != _asBytes(client)) revert NotClient(address(uint160(uint256(p.receiver))));
        if (p.payInLzToken) revert BadOptions();
        uint256 fee = _price(p.dstEid, p.options);
        if (msg.value != fee) revert WrongFee(msg.value, fee);
        uint64 nonce = ++outNonce[p.dstEid];
        bytes32 guid = _guid(nonce, EID, p.receiver, p.dstEid);
        emit PacketSent(
            abi.encodePacked(uint8(1), nonce, EID, _asBytes(msg.sender), p.dstEid, p.receiver, guid, p.message), p.options, address(this)
        );
        return MessagingReceipt(guid, nonce, MessagingFee(fee, 0));
    }

    // ── delivering ──────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice What the watchers sign through VERIFIER.digest: header, message and depth.
    function statement(bytes calldata header, bytes calldata message) public view returns (bytes32) {
        (uint32 src, uint64 nonce) = _readHeader(header);
        return keccak256(abi.encode("PAI Nuntius v1", keccak256(header), keccak256(abi.encodePacked(_guid(nonce, src, _asBytes(client), EID), message)), depth[src]));
    }

    /// @notice Anyone, with both benches' signatures. If the client refuses, it may be brought again.
    function deliver(bytes calldata header, bytes calldata message, bytes[] calldata first, bytes[] calldata second) external payable {
        (uint32 src, uint64 nonce) = _readHeader(header);
        if (depth[src] == 0) revert NotServed(src);
        bytes32 h = keccak256(header);
        if (delivered[h]) revert AlreadyDelivered(h);
        VERIFIER.verify(statement(header, message), first, second);
        delivered[h] = true; // before the call, so a client that calls back in cannot have it twice
        bytes32 guid = _guid(nonce, src, _asBytes(client), EID);
        emit Delivered(guid, src, nonce, msg.sender);
        IClient(client).lzReceive{value: msg.value}(Origin(src, _asBytes(client), nonce), guid, message, msg.sender, "");
    }

    /// @dev version 1 · nonce 8 · source 4 · sender 32 · destination 4 · receiver 32. Exactly 81 bytes.
    function _readHeader(bytes calldata b) private view returns (uint32 src, uint64 nonce) {
        bytes32 c = _asBytes(client);
        if (client == address(0) || b.length != 81 || uint8(b[0]) != 1) revert BadHeader();
        nonce = uint64(bytes8(b[1:9]));
        src = uint32(bytes4(b[9:13]));
        if (src == EID || uint32(bytes4(b[45:49])) != EID || bytes32(b[13:45]) != c || bytes32(b[49:81]) != c) revert BadHeader();
    }

    function _guid(uint64 nonce, uint32 src, bytes32 app, uint32 dst) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(nonce, src, app, dst, app));
    }

    function _asBytes(address a) private pure returns (bytes32) {
        return bytes32(uint256(uint160(a)));
    }

    // ── what the Drawbridge asks before it opens a lane ─────────────────────────────────────────────────────────

    function getSendLibrary(address, uint32) external view returns (address) {
        return address(this);
    }

    function isDefaultSendLibrary(address, uint32) external pure returns (bool) {
        return false; // there are no defaults here
    }

    function getReceiveLibrary(address, uint32) external view returns (address, bool) {
        return (address(this), false);
    }

    /// @notice The two benches as verifiers 1 and 2, and the depth. No benches: no lane opens.
    function getAppUlnConfig(address app, uint32 there) external view returns (UlnConfig memory c) {
        uint256 n = app == client && VERIFIER.seated() ? 2 : 0; // both are seated together
        c.confirmations = depth[there];
        c.requiredDVNCount = uint8(n);
        c.requiredDVNs = new address[](n);
        for (uint256 i; i < n; ++i) c.requiredDVNs[i] = address(uint160(i + 1));
    }

    // ── settings ────────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner, once.
    function nameClient(address c) external onlyOwner {
        require(client == address(0) && c != address(0), "NUN/named");
        client = c;
        emit ClientNamed(c);
    }

    /// @notice Owner. Never lowered.
    function raiseDepth(uint32 there, uint64 d) external onlyOwner {
        require(there != EID && d > depth[there] && d <= MAX_DEPTH, "NUN/depth");
        depth[there] = d;
        emit DepthSet(there, d);
    }

    /// @notice Owner or keeper.
    function setPrice(uint32 there, Price calldata p) external {
        require(msg.sender == owner || msg.sender == keeper, "NUN/not-pricer");
        prices[there] = p;
        emit PriceSet(there, p.gasPrice, p.coinRate, p.overhead, p.maxDrop);
    }

    function setKeeper(address k) external onlyOwner {
        keeper = k;
        emit KeeperSet(k);
    }

    function setPayee(address p) external onlyOwner {
        require(p != address(0), "NUN/zero");
        payee = p;
        emit PayeeSet(p);
    }

    /// @notice Anyone. All fees to the payee.
    function collect() external {
        uint256 amount = address(this).balance;
        (bool ok,) = payee.call{value: amount}("");
        if (!ok) revert CollectFailed();
        emit Collected(payee, amount);
    }

    /// @dev (gas + overhead) × gasPrice + coin × coinRate, rounded up.
    function _price(uint32 there, bytes calldata options) private view returns (uint256 fee) {
        Price memory p = prices[there];
        if (p.gasPrice == 0 || depth[there] == 0) revert NotServed(there);
        (uint256 gas_, uint256 drop) = _readOptions(options);
        if (gas_ == 0) revert BadOptions();
        if (drop > p.maxDrop || (drop != 0 && p.coinRate == 0)) revert DropTooLarge(drop, p.maxDrop);
        fee = (gas_ + p.overhead) * p.gasPrice + (drop * p.coinRate + 1e18 - 1) / 1e18;
        if (fee > MAX_FEE) revert FeeAboveMax(fee, MAX_FEE);
    }

    /// @dev Type 3, then [worker 1][size 2][kind 1][gas 16, maybe coin 16], repeated.
    function _readOptions(bytes calldata o) private pure returns (uint256 gas_, uint256 drop) {
        if (o.length < 2 || uint16(bytes2(o[:2])) != 3) revert BadOptions();
        for (uint256 i = 2; i < o.length;) {
            if (i + 4 > o.length) revert BadOptions();
            uint256 size = uint16(bytes2(o[i + 1:i + 3]));
            if (uint8(o[i]) != 1 || uint8(o[i + 3]) != 1 || (size != 17 && size != 33) || i + 3 + size > o.length) revert BadOptions();
            gas_ += uint128(bytes16(o[i + 4:i + 20]));
            if (size == 33) drop += uint128(bytes16(o[i + 20:i + 36]));
            i += 3 + size;
        }
    }
}
