// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// The part of LayerZero V2 this bridge uses, written out here so the bridge imports nothing. The types and function
// shapes are LayerZero's (EndpointV2, deployed on each chain); the code is ours.

struct Origin {
    uint32 srcEid; // the sending chain's endpoint id
    bytes32 sender; // the sending application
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

struct EnforcedOptionParam {
    uint32 eid;
    uint16 msgType;
    bytes options;
}

/// @notice The endpoint calls the bridge makes directly. Settings calls go through LzClient.applyConfig().
interface ILzEndpoint {
    function quote(MessagingParams calldata params, address sender) external view returns (MessagingFee memory);
    function send(MessagingParams calldata params, address refundAddress) external payable returns (MessagingReceipt memory);
}

/// @title LzClient: sending and receiving LayerZero V2 messages, the lane's minimum options, and timelocked settings.
/// @notice What a contract needs to be a LayerZero application, and no more:
///         - peers: the one application on each other chain whose messages are accepted. Set by the inheriting
///           contract only (_setPeer).
///         - lzReceive(): accepts a message only from the endpoint and only from that chain's peer.
///         - _lzSend(), _lzFee(): send a message, paying the fee in the chain's coin from this contract's balance.
///         - enforcedOptions: the minimum options (delivery gas) for each lane and message kind, added to whatever a
///           caller asks for.
///         - LayerZero settings (which libraries, which verifiers): this application never names a delegate. A
///           settings call is proposed by the inheriting contract, waits out a delay in public, and is then sent to
///           the endpoint by this contract itself. Only three endpoint calls can be proposed.
/// @author Professor Codephreak
abstract contract LzClient {
    /// @notice The LayerZero V2 endpoint on this chain.
    address public immutable endpoint;
    /// @notice The accepted application on each other chain, by endpoint id. Zero: none.
    mapping(uint32 => bytes32) public peers;
    /// @notice Minimum LayerZero options by lane and message kind.
    mapping(uint32 => mapping(uint16 => bytes)) public enforcedOptions;
    /// @notice When a proposed settings call may be applied, by the hash of its call data. Zero: not proposed.
    mapping(bytes32 => uint64) public configReadyAt;

    event PeerSet(uint32 eid, bytes32 peer);
    event EnforcedOptionSet(EnforcedOptionParam[] _enforcedOptions);
    event ConfigProposed(bytes32 indexed id, bytes call, uint64 readyAt);
    event ConfigCancelled(bytes32 indexed id);
    event ConfigApplied(bytes32 indexed id);

    error OnlyEndpoint(address addr);
    error OnlyPeer(uint32 eid, bytes32 sender);
    error NoPeer(uint32 eid);
    error NotEnoughNative(uint256 balance);
    error InvalidOptions(bytes options);
    error ConfigNotAllowed();
    error ConfigNotReady();
    error ConfigFailed();

    // The only endpoint calls that can be proposed: verifier and executor settings, and the two library choices.
    bytes4 constant SET_CONFIG = bytes4(keccak256("setConfig(address,address,(uint32,uint32,bytes)[])"));
    bytes4 constant SET_SEND_LIBRARY = bytes4(keccak256("setSendLibrary(address,uint32,address)"));
    bytes4 constant SET_RECEIVE_LIBRARY = bytes4(keccak256("setReceiveLibrary(address,uint32,address,uint256)"));

    constructor(address _endpoint) {
        require(_endpoint.code.length != 0, "LZ/no-endpoint");
        endpoint = _endpoint;
    }

    // ── receiving ───────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Called by the endpoint to deliver a verified message. Anyone may trigger a delivery at the endpoint.
    function lzReceive(Origin calldata origin, bytes32 guid, bytes calldata message, address executor, bytes calldata extraData)
        external
        payable
    {
        if (msg.sender != endpoint) revert OnlyEndpoint(msg.sender);
        if (_peerOrRevert(origin.srcEid) != origin.sender) revert OnlyPeer(origin.srcEid, origin.sender);
        _lzReceive(origin, guid, message, executor, extraData);
    }

    function _lzReceive(Origin calldata origin, bytes32 guid, bytes calldata message, address executor, bytes calldata extraData)
        internal
        virtual;

    /// @notice The endpoint asks this before it accepts a first message on a path: only a lane's peer may open one.
    function allowInitializePath(Origin calldata origin) external view returns (bool) {
        return origin.sender != bytes32(0) && peers[origin.srcEid] == origin.sender;
    }

    /// @notice Zero: messages may be delivered in any order.
    function nextNonce(uint32, bytes32) external pure returns (uint64) {
        return 0;
    }

    /// @notice This application composes no messages; only itself would be an accepted composer.
    function isComposeMsgSender(Origin calldata, bytes calldata, address sender) external view returns (bool) {
        return sender == address(this);
    }

    /// @notice The LayerZero application interface versions this contract follows: sender 1, receiver 2.
    function oAppVersion() external pure returns (uint64 senderVersion, uint64 receiverVersion) {
        return (1, 2);
    }

    // ── sending ─────────────────────────────────────────────────────────────────────────────────────────────────

    function _peerOrRevert(uint32 eid) internal view returns (bytes32 peer) {
        peer = peers[eid];
        if (peer == bytes32(0)) revert NoPeer(eid);
    }

    function _setPeer(uint32 eid, bytes32 peer) internal {
        peers[eid] = peer;
        emit PeerSet(eid, peer);
    }

    /// @dev The fee in this chain's coin for `message` to `eid` with `options`.
    function _lzFee(uint32 eid, bytes memory message, bytes memory options) internal view returns (uint256) {
        return ILzEndpoint(endpoint).quote(MessagingParams(eid, _peerOrRevert(eid), message, options, false), address(this)).nativeFee;
    }

    /// @dev Send `message` to the peer on `eid`, paying `fee` from this contract's balance. What the endpoint does
    ///      not use is returned to `refundTo`.
    function _lzSend(uint32 eid, bytes memory message, bytes memory options, uint256 fee, address refundTo) internal {
        if (address(this).balance < fee) revert NotEnoughNative(address(this).balance);
        ILzEndpoint(endpoint).send{value: fee}(MessagingParams(eid, _peerOrRevert(eid), message, options, false), refundTo);
    }

    // ── options ─────────────────────────────────────────────────────────────────────────────────────────────────

    /// @dev LayerZero type-3 options with one instruction to the executor: deliver with `gas` and no coin.
    ///      Layout: type 3 (2 bytes), worker 1 = executor, size 17, option 1 = lzReceive, gas (16 bytes).
    function _gasOptions(uint128 gas) internal pure returns (bytes memory) {
        return abi.encodePacked(uint16(3), uint8(1), uint16(17), uint8(1), gas);
    }

    function _setEnforcedOptions(EnforcedOptionParam[] calldata params) internal {
        for (uint256 i; i < params.length; ++i) {
            _requireType3(params[i].options);
            enforcedOptions[params[i].eid][params[i].msgType] = params[i].options;
        }
        emit EnforcedOptionSet(params);
    }

    /// @notice The options a message of kind `msgType` to `eid` is sent with: the lane's minimum, then `extra`.
    function combineOptions(uint32 eid, uint16 msgType, bytes calldata extra) public view returns (bytes memory) {
        bytes memory enforced = enforcedOptions[eid][msgType];
        if (enforced.length == 0) return extra;
        if (extra.length == 0) return enforced;
        _requireType3(extra);
        return bytes.concat(enforced, extra[2:]);
    }

    function _requireType3(bytes memory options) private pure {
        if (options.length < 2 || options[0] != 0x00 || options[1] != 0x03) revert InvalidOptions(options);
    }

    // ── LayerZero settings, behind a delay ──────────────────────────────────────────────────────────────────────

    /// @dev Queue an endpoint settings call for this application. `call` is the full call data.
    function _proposeConfig(bytes calldata call, uint64 delay) internal returns (bytes32 id) {
        if (call.length < 36) revert ConfigNotAllowed();
        bytes4 sel = bytes4(call[:4]);
        if (sel != SET_CONFIG && sel != SET_SEND_LIBRARY && sel != SET_RECEIVE_LIBRARY) revert ConfigNotAllowed();
        // each of the three takes the application as its first argument: it must be this contract
        if (abi.decode(call[4:36], (address)) != address(this)) revert ConfigNotAllowed();
        id = keccak256(call);
        uint64 readyAt = uint64(block.timestamp) + delay;
        configReadyAt[id] = readyAt;
        emit ConfigProposed(id, call, readyAt);
    }

    function _cancelConfig(bytes32 id) internal {
        delete configReadyAt[id];
        emit ConfigCancelled(id);
    }

    /// @dev Send a queued settings call to the endpoint once its delay has passed. Each proposal applies once.
    function _applyConfig(bytes calldata call) internal {
        bytes32 id = keccak256(call);
        uint64 readyAt = configReadyAt[id];
        if (readyAt == 0 || block.timestamp < readyAt) revert ConfigNotReady();
        delete configReadyAt[id];
        (bool ok,) = endpoint.call(call);
        if (!ok) revert ConfigFailed();
        emit ConfigApplied(id);
    }
}
