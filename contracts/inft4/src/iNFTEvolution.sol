// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC6551Registry} from "./interfaces/IERC6551.sol";

/// @notice The read surface of iNFT_7857 (v4.3) that the evolution companion uses.
interface IINFT7857Evolvable {
    struct IntelligencePayload {
        bytes32 contentRoot;
        string storageURI;
        bytes32 metadataRoot;
        uint256 dimensions;
        uint8 parallelUnits;
        uint40 mintedAt;
        bytes32 sealedKeyHash;
        bool verified;
    }

    function ownerOf(uint256 tokenId) external view returns (address);
    function getApproved(uint256 tokenId) external view returns (address);
    function isApprovedForAll(address holder, address operator) external view returns (bool);
    function oracle() external view returns (address);
    function openMint(uint256 tokenId) external view returns (bool);
    function isRootUsed(bytes32 root) external view returns (bool);
    function paused() external view returns (bool);
    function getPayload(uint256 tokenId) external view returns (IntelligencePayload memory);
}

/// @notice The read surface of THOT_v2 that the evolution companion uses.
interface ITHOTReadable {
    function ownerOf(uint256 tokenId) external view returns (address);
    /// @notice THOT-Hash: sha256 of the bytes, the reference's identity.
    function rootOf(uint256 tokenId) external view returns (bytes32);
}

/// @title  iNFTEvolution — an iNFT changes by intelligent action
/// @notice A dNFT changes over time; an iNFT changes from intelligent action. iNFT_7857 fixes a token's
///         genesis intelligence (`contentRoot`) at mint, for ever: that is the agent's identity. This
///         companion records what the agent becomes after it, as numbered versions:
///         - the new encrypted intelligence (content root and storage URI),
///         - the key hash it is sealed under, and for whom,
///         - the THOT memory it grew from: a THOT token **held by the agent's own account** (the iNFT as a
///           wallet, see iNFTAccount), so the intelligence is the THOT collection the agent holds,
///         - the attestation of the inference that produced it (e.g. a 0G Compute TEE attestation).
///
///         Who may evolve: the holder, an approved operator, or **the token's own account**. The last is
///         intelligent action: the agent's runtime, as a module the holder granted on the account, evolves
///         the agent. For a sealed iNFT every version needs the iNFT's oracle to sign it (EIP-712, nonce,
///         deadline), exactly as a sealed transfer does. An open iNFT evolves without the oracle and stays open.
///
/// @dev    Ownerless and immutable; it reads iNFT_7857, THOT_v1 and the ERC-6551 registry, and changes
///         none of them. iNFT_7857 is unchanged, so this can launch with iNFT4 or after it. It follows the
///         iNFT's pause and its oracle: `setOracle` there applies here. A content root is never reused,
///         neither one the iNFT has minted nor one evolved here.
contract iNFTEvolution is EIP712, ReentrancyGuard {
    struct Version {
        bytes32 contentRoot;
        bytes32 sealedKeyHash;   // zero for an open iNFT
        address sealedFor;       // the holder the key was sealed for
        uint256 thotTokenId;     // the THOT memory this version grew from (0 = none)
        bytes32 thotRoot;        // that THOT's hash (thot:<sha256>), copied for readers
        bytes32 attestation;     // the inference attestation (0 = none)
        uint40 evolvedAt;
        address evolvedBy;       // holder, operator, or the agent's own account
        string storageURI;
    }

    struct Evolution {
        bytes32 contentRoot;
        string storageURI;
        bytes32 sealedKeyHash;
        uint256 thotTokenId;
        bytes32 attestation;
    }

    bytes32 public constant EVOLVE_TYPEHASH = keccak256(
        "Evolve(uint256 tokenId,address holder,uint256 version,bytes32 contentRoot,bytes32 storageURIHash,bytes32 sealedKeyHash,uint256 thotTokenId,bytes32 attestation,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant RESEAL_TYPEHASH = keccak256(
        "Reseal(uint256 tokenId,address holder,uint256 version,bytes32 contentRoot,bytes32 newSealedKeyHash,uint256 nonce,uint256 deadline)"
    );
    uint256 public constant MAX_URI_LENGTH = 2048;
    /// @notice The salt the agent's canonical account uses in the ERC-6551 registry.
    bytes32 public constant ACCOUNT_SALT = bytes32(0);

    IINFT7857Evolvable public immutable inft;
    ITHOTReadable public immutable thot;
    IERC6551Registry public immutable registry;
    address public immutable accountImplementation;

    mapping(uint256 => Version[]) private _versions;
    mapping(uint256 => uint256) public nonces;
    mapping(bytes32 => bool) public rootUsed;

    event Evolved(
        uint256 indexed tokenId,
        uint256 indexed version,
        bytes32 contentRoot,
        bytes32 sealedKeyHash,
        uint256 thotTokenId,
        bytes32 attestation,
        address indexed evolvedBy
    );
    event Resealed(uint256 indexed tokenId, uint256 indexed version, address indexed holder, bytes32 newSealedKeyHash);

    error ZeroAddress();
    error ZeroRoot();
    error RootAlreadyUsed(bytes32 root);
    error BadURI(uint256 length);
    error NotAuthorized(address caller);
    error InftPaused();
    error OpenStaysOpen();
    error SealedNeedsKey();
    error OracleUnset();
    error Expired(uint256 deadline);
    error BadOracleSignature();
    error ThotNotHeldByAgent(uint256 thotTokenId, address holder, address agentAccount);
    error NothingToReseal(uint256 tokenId);

    constructor(address inft_, address thot_, address registry_, address accountImplementation_)
        EIP712("iNFTEvolution", "1")
    {
        if (inft_ == address(0) || thot_ == address(0) || registry_ == address(0) || accountImplementation_ == address(0)) {
            revert ZeroAddress();
        }
        inft = IINFT7857Evolvable(inft_);
        thot = ITHOTReadable(thot_);
        registry = IERC6551Registry(registry_);
        accountImplementation = accountImplementation_;
    }

    // ───────────────────────── evolve ─────────────────────────

    /// @notice Record the agent's next version. `deadline` and `oracleSignature` are ignored for an open iNFT.
    function evolve(uint256 tokenId, Evolution calldata e, uint256 deadline, bytes calldata oracleSignature)
        external
        nonReentrant
        returns (uint256 version)
    {
        if (inft.paused()) revert InftPaused();
        address holder = inft.ownerOf(tokenId);
        _requireEvolver(tokenId, holder);

        if (e.contentRoot == bytes32(0)) revert ZeroRoot();
        if (rootUsed[e.contentRoot] || inft.isRootUsed(e.contentRoot)) revert RootAlreadyUsed(e.contentRoot);
        uint256 uriLength = bytes(e.storageURI).length;
        if (uriLength == 0 || uriLength > MAX_URI_LENGTH) revert BadURI(uriLength);

        bytes32 thotRoot;
        if (e.thotTokenId != 0) {
            address agentAccount = accountOf(tokenId);
            address thotHolder = thot.ownerOf(e.thotTokenId);
            if (thotHolder != agentAccount) revert ThotNotHeldByAgent(e.thotTokenId, thotHolder, agentAccount);
            thotRoot = thot.rootOf(e.thotTokenId);
        }

        version = _versions[tokenId].length + 1;
        uint256 nonce = nonces[tokenId]++;
        if (inft.openMint(tokenId)) {
            if (e.sealedKeyHash != bytes32(0)) revert OpenStaysOpen();
        } else {
            if (e.sealedKeyHash == bytes32(0)) revert SealedNeedsKey();
            _requireOracle(evolveDigest(tokenId, holder, version, e, nonce, deadline), deadline, oracleSignature);
        }

        rootUsed[e.contentRoot] = true;
        _versions[tokenId].push(Version({
            contentRoot: e.contentRoot,
            sealedKeyHash: e.sealedKeyHash,
            sealedFor: holder,
            thotTokenId: e.thotTokenId,
            thotRoot: thotRoot,
            attestation: e.attestation,
            evolvedAt: uint40(block.timestamp),
            evolvedBy: msg.sender,
            storageURI: e.storageURI
        }));
        emit Evolved(tokenId, version, e.contentRoot, e.sealedKeyHash, e.thotTokenId, e.attestation, msg.sender);
    }

    /// @notice After the iNFT changes hands, the latest version's key is still sealed for the previous
    ///         holder. The new holder has the oracle reseal it for them. Until then `current` reports
    ///         `keyCurrent = false`.
    function reseal(uint256 tokenId, bytes32 newSealedKeyHash, uint256 deadline, bytes calldata oracleSignature)
        external
        nonReentrant
    {
        if (inft.paused()) revert InftPaused();
        address holder = inft.ownerOf(tokenId);
        _requireEvolver(tokenId, holder);
        uint256 count = _versions[tokenId].length;
        if (count == 0 || inft.openMint(tokenId)) revert NothingToReseal(tokenId);
        if (newSealedKeyHash == bytes32(0)) revert SealedNeedsKey();

        Version storage latest = _versions[tokenId][count - 1];
        uint256 nonce = nonces[tokenId]++;
        _requireOracle(
            resealDigest(tokenId, holder, count, latest.contentRoot, newSealedKeyHash, nonce, deadline),
            deadline,
            oracleSignature
        );
        latest.sealedKeyHash = newSealedKeyHash;
        latest.sealedFor = holder;
        emit Resealed(tokenId, count, holder, newSealedKeyHash);
    }

    // ───────────────────────── reads ─────────────────────────

    /// @notice The agent's account address: the iNFT as a wallet (created or not yet).
    function accountOf(uint256 tokenId) public view returns (address) {
        return registry.account(accountImplementation, ACCOUNT_SALT, block.chainid, address(inft), tokenId);
    }

    function versionCount(uint256 tokenId) external view returns (uint256) {
        return _versions[tokenId].length;
    }

    /// @notice Version `v` (1-based). Version 0 is the genesis on the iNFT itself.
    function versionAt(uint256 tokenId, uint256 v) external view returns (Version memory) {
        return _versions[tokenId][v - 1];
    }

    /// @notice What the agent is now: the latest version, or the genesis when it has not evolved.
    ///         `keyCurrent` is false when the latest version's key is sealed for a previous holder.
    function current(uint256 tokenId)
        external
        view
        returns (uint256 version, bytes32 contentRoot, string memory storageURI, bytes32 sealedKeyHash, bool keyCurrent)
    {
        uint256 count = _versions[tokenId].length;
        if (count == 0) {
            IINFT7857Evolvable.IntelligencePayload memory p = inft.getPayload(tokenId);
            return (0, p.contentRoot, p.storageURI, p.sealedKeyHash, true);
        }
        Version storage latest = _versions[tokenId][count - 1];
        bool open = latest.sealedKeyHash == bytes32(0);
        return (count, latest.contentRoot, latest.storageURI, latest.sealedKeyHash,
            open || latest.sealedFor == inft.ownerOf(tokenId));
    }

    /// @notice The digest the oracle signs for an evolution.
    function evolveDigest(uint256 tokenId, address holder, uint256 version, Evolution calldata e, uint256 nonce, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(
            EVOLVE_TYPEHASH, tokenId, holder, version, e.contentRoot, keccak256(bytes(e.storageURI)),
            e.sealedKeyHash, e.thotTokenId, e.attestation, nonce, deadline
        )));
    }

    /// @notice The digest the oracle signs for a reseal.
    function resealDigest(
        uint256 tokenId,
        address holder,
        uint256 version,
        bytes32 contentRoot,
        bytes32 newSealedKeyHash,
        uint256 nonce,
        uint256 deadline
    ) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            RESEAL_TYPEHASH, tokenId, holder, version, contentRoot, newSealedKeyHash, nonce, deadline
        )));
    }

    // ───────────────────────── internals ─────────────────────────

    /// @dev Holder, approved operator, or the agent's own account (intelligent action).
    function _requireEvolver(uint256 tokenId, address holder) internal view {
        if (msg.sender == holder) return;
        if (msg.sender == accountOf(tokenId)) return;
        if (inft.getApproved(tokenId) == msg.sender) return;
        if (inft.isApprovedForAll(holder, msg.sender)) return;
        revert NotAuthorized(msg.sender);
    }

    function _requireOracle(bytes32 digest, uint256 deadline, bytes calldata signature) internal view {
        address oracle_ = inft.oracle();
        // An unset oracle means "any signature accepted" on the iNFT; here it means no sealed evolution.
        if (oracle_ == address(0)) revert OracleUnset();
        if (block.timestamp > deadline) revert Expired(deadline);
        if (!SignatureChecker.isValidSignatureNow(oracle_, digest, signature)) revert BadOracleSignature();
    }
}
