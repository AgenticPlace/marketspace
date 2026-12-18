// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice What THOTSeal uses of THOT v3.
interface ISealableThot {
    function ownerOf(uint256 id) external view returns (address);
    function locked(uint256 id) external view returns (bool);
    function royaltyDue(uint256 id, uint256 price) external view returns (uint256 toAuthor, uint256 toPlatform);
    function payRoyalty(uint256 id, uint256 declaredPrice) external payable;
    function transferFrom(address from, address to, uint256 id) external;
}

/// @title  THOTSeal: the private field of a THOT
/// @notice The private bytes are encrypted before they reach any network. This contract records the hash of the
///         ciphertext, where it lives, and the content key sealed to each reader's public key. It never holds a
///         plaintext or a usable key. A THOT anchored with this contract as its guard can change hands only here,
///         and only with its key: the oracle signs that the sealed key opens the ciphertext for the new holder, and
///         payment, royalty, key and token then move in one transaction.
///
/// @dev    Limits, which no contract removes:
///         - a former holder keeps what they already decrypted. A new holder can append a version under a new key;
///         - buyers trust the oracle's check. The owner chooses the oracle for later deals; an open offer keeps the
///           oracle it was made under. Neither can move a THOT, take a payment or read a field;
///         - sealed keys are public ciphertext for good, so a broken cipher would open them.
///         An offer cannot be withdrawn before its deadline: the sealed key is readable by the buyer as soon as the
///         seller's transaction is broadcast, and a buyer who could cancel then would have the key for nothing.
contract THOTSeal is EIP712, Ownable2Step, ReentrancyGuard {
    struct Field {
        bytes32 cipherHash;   // sha256 of the ciphertext
        bytes32 plainCommit;  // sha256(32 random bytes ++ plaintext): provable later, not guessable now
        bytes32 scheme;       // names the ciphers, e.g. keccak256("xchacha20poly1305+x25519-sealedbox")
        address sealedBy;
        uint40 sealedAt;
        string locator;
    }
    struct Offer {
        address buyer;
        uint40 deadline;
        uint32 version;
        address oracle;
        bytes32 readingKey;   // keccak256 of the buyer's reading key when the offer was made
        uint256 thotId;
        uint256 amount;       // 0 once settled
    }

    bytes32 public constant DELIVERY_TYPEHASH = keccak256(
        "Delivery(uint256 thotId,uint256 version,bytes32 cipherHash,address from,address to,bytes32 readingKey,bytes32 sealedKey,uint256 offerId)"
    );
    uint256 public constant MAX_BYTES = 2048;
    uint256 public constant MIN_OPEN = 1 hours;
    uint256 public constant MAX_OPEN = 30 days;

    ISealableThot public immutable thot;
    address public oracle;
    uint256 public offerCount;

    mapping(uint256 => Field[]) private _fields;
    mapping(uint256 => mapping(uint256 => mapping(address => bytes))) private _sealedKeys;
    mapping(address => bytes) public readingKeyOf;
    mapping(uint256 => Offer) public offers;
    mapping(address => uint256) public balanceDue;

    event ReadingKeySet(address indexed reader, bytes key);
    event Sealed(uint256 indexed thotId, uint256 indexed version, address indexed by, bytes32 cipherHash, string locator);
    event KeyDelivered(uint256 indexed thotId, uint256 indexed version, address indexed reader);
    event Offered(uint256 indexed offerId, uint256 indexed thotId, address indexed buyer, uint256 amount, uint40 deadline);
    event OfferExpired(uint256 indexed offerId);
    event Delivered(uint256 indexed thotId, address indexed from, address indexed to, uint256 price);
    event OracleSet(address oracle);
    event Withdrawn(address indexed payee, address indexed to, uint256 amount);

    error ZeroAddress();
    error ZeroBytes32();
    error BadLength(uint256 length);
    error NotHolder(address caller);
    error NotSealed(uint256 thotId);
    error NoReadingKey(address reader);
    error NoOracle();
    error BadDeadline(uint256 deadline);
    error NoOffer(uint256 offerId);
    error OfferStillOpen(uint256 offerId);
    error OfferOutdated(uint256 offerId);
    error BadDeliveryProof();
    error WrongPayment(uint256 sent, uint256 due);
    error PriceBelowRoyalty(uint256 price, uint256 royalty);
    error RefundFailed();
    error NothingToWithdraw();
    error WithdrawFailed();

    constructor(address thot_, address owner_, address oracle_) EIP712("THOTSeal", "1") Ownable(owner_) {
        if (thot_ == address(0)) revert ZeroAddress();
        thot = ISealableThot(thot_);
        oracle = oracle_;
        emit OracleSet(oracle_);
    }

    // ───────────────────────── the field ─────────────────────────

    /// @notice Publish the public key others seal content keys to. Keep its private half; losing it loses the fields.
    function setReadingKey(bytes calldata key) external {
        if (key.length < 32 || key.length > MAX_BYTES) revert BadLength(key.length);
        readingKeyOf[msg.sender] = key;
        emit ReadingKeySet(msg.sender, key);
    }

    /// @notice Append a version of the private field, with its key sealed to the holder. Earlier versions stay.
    function seal(uint256 thotId, bytes32 cipherHash, bytes32 plainCommit, bytes32 scheme, string calldata locator, bytes calldata sealedKey)
        external
        returns (uint256 version)
    {
        _requireHolder(thotId);
        if (cipherHash == bytes32(0) || plainCommit == bytes32(0) || scheme == bytes32(0)) revert ZeroBytes32();
        if (bytes(locator).length == 0 || bytes(locator).length > MAX_BYTES) revert BadLength(bytes(locator).length);
        _fields[thotId].push(Field(cipherHash, plainCommit, scheme, msg.sender, uint40(block.timestamp), locator));
        version = _fields[thotId].length;
        emit Sealed(thotId, version, msg.sender, cipherHash, locator);
        _deliver(thotId, version, msg.sender, sealedKey);
    }

    /// @notice Let a reader in on the current version. It cannot be taken back.
    function share(uint256 thotId, address reader, bytes calldata sealedKey) external {
        _requireHolder(thotId);
        if (readingKeyOf[reader].length == 0) revert NoReadingKey(reader);
        _deliver(thotId, _current(thotId), reader, sealedKey);
    }

    // ───────────────────────── changing hands with the key ─────────────────────────

    /// @notice Put money down for a sealed THOT. It stays until the deadline, then comes back if nobody delivered.
    function offer(uint256 thotId, uint40 deadline) external payable returns (uint256 offerId) {
        if (msg.value == 0) revert WrongPayment(0, 1);
        if (oracle == address(0)) revert NoOracle();
        if (readingKeyOf[msg.sender].length == 0) revert NoReadingKey(msg.sender);
        if (deadline < block.timestamp + MIN_OPEN || deadline > block.timestamp + MAX_OPEN) revert BadDeadline(deadline);
        offerId = ++offerCount;
        offers[offerId] = Offer(msg.sender, deadline, uint32(_current(thotId)), oracle, keccak256(readingKeyOf[msg.sender]), thotId, msg.value);
        emit Offered(offerId, thotId, msg.sender, msg.value, deadline);
    }

    /// @notice After the deadline the money returns to the buyer. Anyone may call it.
    function expire(uint256 offerId) external {
        Offer storage o = offers[offerId];
        if (o.amount == 0) revert NoOffer(offerId);
        if (block.timestamp <= o.deadline) revert OfferStillOpen(offerId);
        balanceDue[o.buyer] += o.amount;
        o.amount = 0;
        emit OfferExpired(offerId);
    }

    /// @notice The holder accepts an offer. The royalty and the φ fee come out of it. Simulate first: once broadcast, the buyer can read `sealedKey`.
    /// @dev    The holder must have approved this contract on the THOT.
    function fill(uint256 offerId, bytes calldata sealedKey, bytes calldata proof) external nonReentrant {
        Offer memory o = offers[offerId];
        if (o.amount == 0 || block.timestamp > o.deadline) revert NoOffer(offerId);
        _requireHolder(o.thotId);
        if (o.version != _current(o.thotId)) revert OfferOutdated(offerId);
        offers[offerId].amount = 0;
        uint256 royalty = _royalty(o.thotId, o.amount);
        if (royalty > o.amount) revert PriceBelowRoyalty(o.amount, royalty);
        balanceDue[msg.sender] += o.amount - royalty;
        _hand(o.thotId, o.version, o.buyer, o.readingKey, sealedKey, proof, o.oracle, offerId, o.amount, royalty);
    }

    /// @notice Give a sealed THOT away, or move it to another wallet, with its key. Pays the royalty on a price of 0
    ///         and the φ fee; what is sent beyond them comes back.
    function give(uint256 thotId, address to, bytes calldata sealedKey, bytes calldata proof) external payable nonReentrant {
        _requireHolder(thotId);
        if (readingKeyOf[to].length == 0) revert NoReadingKey(to);
        uint256 royalty = _royalty(thotId, 0);
        if (msg.value < royalty) revert WrongPayment(msg.value, royalty);
        _hand(thotId, _current(thotId), to, keccak256(readingKeyOf[to]), sealedKey, proof, oracle, 0, 0, royalty);
        if (msg.value == royalty) return;
        (bool ok,) = msg.sender.call{value: msg.value - royalty}("");
        if (!ok) revert RefundFailed();
    }

    function withdraw(address payable to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = balanceDue[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        delete balanceDue[msg.sender];
        emit Withdrawn(msg.sender, to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert WithdrawFailed();
    }

    function setOracle(address oracle_) external onlyOwner {
        oracle = oracle_;
        emit OracleSet(oracle_);
    }

    // ───────────────────────── reads ─────────────────────────

    function versionCount(uint256 thotId) external view returns (uint256) { return _fields[thotId].length; }
    /// @notice Version `v`, counted from 1.
    function fieldAt(uint256 thotId, uint256 v) external view returns (Field memory) { return _fields[thotId][v - 1]; }
    /// @notice The content key of version `v`, sealed to `reader`; empty when none was delivered.
    function sealedKeyOf(uint256 thotId, uint256 v, address reader) external view returns (bytes memory) { return _sealedKeys[thotId][v][reader]; }
    /// @notice Whether the present holder was given the current key.
    function holderCanRead(uint256 thotId) external view returns (bool) {
        return _sealedKeys[thotId][_fields[thotId].length][thot.ownerOf(thotId)].length != 0;
    }

    /// @notice What the oracle signs after checking that `sealedKey` opens the ciphertext for `to`.
    function deliveryDigest(uint256 thotId, uint256 version, address from, address to, bytes32 readingKey, bytes32 sealedKeyHash, uint256 offerId)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(
            DELIVERY_TYPEHASH, thotId, version, _fields[thotId][version - 1].cipherHash, from, to, readingKey, sealedKeyHash, offerId
        )));
    }

    // ───────────────────────── internals ─────────────────────────

    /// @dev transferFrom, not safeTransferFrom: a buyer that refused the token here would keep the key unpaid.
    function _hand(
        uint256 thotId, uint256 version, address to, bytes32 readingKey, bytes calldata sealedKey, bytes calldata proof,
        address oracle_, uint256 offerId, uint256 price, uint256 royalty
    ) private {
        if (oracle_ == address(0)) revert NoOracle();
        bytes32 digest = deliveryDigest(thotId, version, msg.sender, to, readingKey, keccak256(sealedKey), offerId);
        if (!SignatureChecker.isValidSignatureNow(oracle_, digest, proof)) revert BadDeliveryProof();
        _deliver(thotId, version, to, sealedKey);
        if (thot.locked(thotId)) thot.payRoyalty{value: royalty}(thotId, price);
        thot.transferFrom(msg.sender, to, thotId);
        emit Delivered(thotId, msg.sender, to, price);
    }

    /// @dev A THOT that is not locked (OPEN) owes nothing on a move.
    function _royalty(uint256 thotId, uint256 price) private view returns (uint256) {
        if (!thot.locked(thotId)) return 0;
        (uint256 toAuthor, uint256 toPlatform) = thot.royaltyDue(thotId, price);
        return toAuthor + toPlatform;
    }

    function _deliver(uint256 thotId, uint256 version, address reader, bytes calldata sealedKey) private {
        if (sealedKey.length < 32 || sealedKey.length > MAX_BYTES) revert BadLength(sealedKey.length);
        _sealedKeys[thotId][version][reader] = sealedKey;
        emit KeyDelivered(thotId, version, reader);
    }

    function _current(uint256 thotId) private view returns (uint256 version) {
        version = _fields[thotId].length;
        if (version == 0) revert NotSealed(thotId);
    }

    function _requireHolder(uint256 thotId) private view {
        if (msg.sender != thot.ownerOf(thotId)) revert NotHolder(msg.sender);
    }
}
