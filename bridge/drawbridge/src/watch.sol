// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Owned} from "./base/owned.sol";

interface ISendLibFees {
    function fees(address worker) external view returns (uint256);
    function withdrawFee(address to, uint256 amount) external;
}

interface IReceiveLib {
    function verify(bytes calldata packetHeader, bytes32 payloadHash, uint64 confirmations) external;
}

/// @title Watch: the Drawbridge's own LayerZero verifier (a DVN), one contract per chain, same address on each.
/// @notice A verifier attests on the destination that a message was really sent on the source. The bridge names the
///         verifiers it requires, and a message is delivered only when every one of them has attested it. The Watch
///         is meant to be one of them, beside verifiers run by other parties: then no message crosses unless our own
///         watchers saw it sent, and the Watch alone can pass nothing.
///
///         On the sending chain the send library asks the Watch its fee and credits it (assignJob). On the
///         destination, the watch service (script/watch.mjs) brings signatures from the watchers; with enough of
///         them the Watch tells the receive library the message is verified (attest).
///
///         What the Watch can do. Withhold: if the watchers stop, messages wait. It cannot deliver, alter or
///         redirect a message. NEVER name the Watch as a bridge's only verifier: then whoever holds the watchers'
///         keys, or the owner who names them, could pass a message that was never sent.
/// @author Professor Codephreak
contract Watch is Owned {
    address public immutable SEND_LIB;
    address public immutable RECEIVE_LIB;
    /// @notice The only bridge served: the sender here and the receiver here. Its peer has the same address.
    address public immutable CLIENT;
    /// @notice No attestation is ever priced above this.
    uint256 public immutable MAX_FEE;

    mapping(address => bool) public isWatcher;
    address[] internal _watchers;
    /// @notice How many watchers must sign one attestation.
    uint256 public quorum;
    /// @notice The fee for one message to a destination, in this chain's unit. Zero: not served.
    mapping(uint32 eid => uint256) public fee;
    address public payee;

    struct AssignJobParam {
        uint32 dstEid;
        bytes packetHeader;
        bytes32 payloadHash;
        uint64 confirmations;
        address sender;
    }

    event JobAssigned(
        uint32 indexed dstEid, bytes32 indexed headerHash, bytes32 payloadHash, uint64 confirmations, uint256 fee
    );
    event Attested(bytes32 indexed headerHash, bytes32 payloadHash, uint64 confirmations, uint256 signatures);
    event WatchersSet(address[] watchers, uint256 quorum);
    event FeeSet(uint32 indexed dstEid, uint256 fee);
    event PayeeSet(address indexed payee);
    event Collected(address indexed payee, uint256 amount);

    error NotSendLib();
    error NotClient(address who);
    error NotServed(uint32 dstEid);
    error FeeAboveMax(uint256 fee, uint256 maxFee);
    error BadHeader();
    error BadQuorum();
    error BadSignature();
    error NotWatcherOrOutOfOrder(address signer);
    error TooFewSignatures(uint256 got, uint256 need);
    error ZeroAddress();

    constructor(address _owner, address _sendLib, address _receiveLib, address _client, address _payee, uint256 _maxFee)
        Owned(_owner)
    {
        if (_sendLib == address(0) || _receiveLib == address(0) || _client == address(0) || _payee == address(0)) {
            revert ZeroAddress();
        }
        SEND_LIB = _sendLib;
        RECEIVE_LIB = _receiveLib;
        CLIENT = _client;
        MAX_FEE = _maxFee;
        payee = _payee;
        emit PayeeSet(_payee);
    }

    // ── sending chain: what LayerZero calls ────────────────────────────────

    function getFee(uint32 dstEid, uint64, address sender, bytes calldata) external view returns (uint256) {
        return _fee(dstEid, sender);
    }

    /// @notice Called by the send library inside a send. It credits this contract the returned fee.
    function assignJob(AssignJobParam calldata p, bytes calldata) external payable returns (uint256 f) {
        if (msg.sender != SEND_LIB) revert NotSendLib();
        f = _fee(p.dstEid, p.sender);
        emit JobAssigned(p.dstEid, keccak256(p.packetHeader), p.payloadHash, p.confirmations, f);
    }

    function _fee(uint32 dstEid, address sender) internal view returns (uint256 f) {
        if (sender != CLIENT) revert NotClient(sender);
        f = fee[dstEid];
        if (f == 0) revert NotServed(dstEid);
    }

    // ── destination: the attestation ───────────────────────────────────────

    /// @notice What the watchers sign for one message, bound to this chain and this contract.
    function digest(bytes calldata packetHeader, bytes32 payloadHash, uint64 confirmations)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                "Drawbridge Watch v1", block.chainid, address(this), keccak256(packetHeader), payloadHash, confirmations
            )
        );
    }

    /// @notice Anyone may bring the signatures. With `quorum` watchers' signatures over digest(), in ascending order
    ///         of signer address, the Watch records the message as verified by it in the receive library.
    ///         Only messages from the bridge's peer to the bridge are attested.
    function attest(bytes calldata packetHeader, bytes32 payloadHash, uint64 confirmations, bytes[] calldata signatures)
        external
    {
        // header: version 1 · nonce 8 · srcEid 4 · sender 32 · dstEid 4 · receiver 32
        if (packetHeader.length != 81) revert BadHeader();
        bytes32 client = bytes32(uint256(uint160(CLIENT)));
        if (bytes32(packetHeader[13:45]) != client) {
            revert NotClient(address(uint160(uint256(bytes32(packetHeader[13:45])))));
        }
        if (bytes32(packetHeader[49:81]) != client) {
            revert NotClient(address(uint160(uint256(bytes32(packetHeader[49:81])))));
        }
        if (quorum == 0) revert BadQuorum();
        if (signatures.length < quorum) revert TooFewSignatures(signatures.length, quorum);
        bytes32 h = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", digest(packetHeader, payloadHash, confirmations))
        );
        address last;
        for (uint256 i; i < signatures.length; ++i) {
            address s = _recover(h, signatures[i]);
            if (!isWatcher[s] || s <= last) revert NotWatcherOrOutOfOrder(s);
            last = s;
        }
        IReceiveLib(RECEIVE_LIB).verify(packetHeader, payloadHash, confirmations);
        emit Attested(keccak256(packetHeader), payloadHash, confirmations, signatures.length);
    }

    function _recover(bytes32 h, bytes calldata sig) internal pure returns (address s) {
        if (sig.length != 65) revert BadSignature();
        bytes32 r = bytes32(sig[:32]);
        bytes32 v = bytes32(sig[32:64]);
        uint8 y = uint8(sig[64]);
        // the upper half of the curve is refused, so one signature has one form
        if (uint256(v) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) revert BadSignature();
        s = ecrecover(h, y, r, v);
        if (s == address(0)) revert BadSignature();
    }

    // ── the owner's part ───────────────────────────────────────────────────

    /// @notice Replace the watchers and the quorum.
    function setWatchers(address[] calldata watchers_, uint256 quorum_) external onlyOwner {
        for (uint256 i; i < _watchers.length; ++i) {
            isWatcher[_watchers[i]] = false;
        }
        delete _watchers;
        for (uint256 i; i < watchers_.length; ++i) {
            address w = watchers_[i];
            if (w == address(0)) revert ZeroAddress();
            if (isWatcher[w]) revert NotWatcherOrOutOfOrder(w); // listed twice
            isWatcher[w] = true;
            _watchers.push(w);
        }
        if (quorum_ == 0 || quorum_ > watchers_.length) revert BadQuorum();
        quorum = quorum_;
        emit WatchersSet(watchers_, quorum_);
    }

    function watchers() external view returns (address[] memory) {
        return _watchers;
    }

    function setFee(uint32 dstEid, uint256 f) external onlyOwner {
        if (f > MAX_FEE) revert FeeAboveMax(f, MAX_FEE);
        fee[dstEid] = f;
        emit FeeSet(dstEid, f);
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
}
