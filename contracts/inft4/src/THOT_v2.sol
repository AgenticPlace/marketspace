// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title  THOT v2 — Transferable Hyper-Optimized Tensor: a reference for data, on chain
/// @notice THOT is simply what it is (mindX docs/blockchain/THOTpaper.md, THOT-ANS 0.2): a reference that says
///         "this is the hash of the bytes, this is where they live, this is what produced them, this is what
///         they descend from". Its identity is the hash, thot:<sha256 of the bytes>, not a transaction id, a URL
///         or a name, so the same bytes copied from S3 to Arweave to 0G remain one object. Each reference is
///         minted as a token to its author; the reference never changes, who holds it can.
///
///         Kinds are THOT-ANS's: dataset | checkpoint (a model's point of departure) | inft-descriptor |
///         run-manifest (a training run). Lineage is THOT-Parent (checkpoint -> dataset, inft-descriptor ->
///         checkpoint) and THOT-Run (the run-manifest that produced the item). THOT-Dim is the embedding
///         dimension (Matryoshka: one tensor, auditable at each prefix 64 ... 4096).
///
///         Permanence is derived, never asserted: referenced -> committed -> stored -> attested, computed from
///         which evidence is present. Evidence only accumulates; there is no field to lie in.
///
///         Everything else is built on THOT, not into it: what an iNFT is (.persona .skill .tool .agent .THOT)
///         is the iNFT's categorisation, a skill's curriculum is an ordered collection of THOT, and owning,
///         selling, sharing and renting run on THOTRails. Intelligence emerges as the THOT an agent holds.
///
/// @dev    The OVERLORD's decisions of 2026-12-01 (THOT review T1-T10): T2 pillars commit for any author and
///         anyone anchors their own THOT; T3 provenance is optional; T4 the identity is the sha256 of the bytes,
///         so the CIDv1 (raw codec 0x55, sha2-256) is rebuilt from it, and other CIDs and 0G roots are
///         locators; T5 tokenURI is derived on chain; T6 tradeable or bound, chosen at anchor; T9 balanceOf
///         counts, events index. Lineage uses token ids, so nobody can squat a hash and pose as a parent (C8).
///         Same constructor as THOT_v1, so it takes THOT's recorded create3d label and address.
contract THOT_v2 is ERC721, AccessControl {
    using Strings for uint256;
    using Strings for address;

    bytes32 public constant PILLAR_ROLE = keccak256("PILLAR_ROLE");
    /// @notice Independent operators who verify an anchored item (THOTpaper §3: ar-io-verify's role).
    bytes32 public constant ATTESTER_ROLE = keccak256("ATTESTER_ROLE");
    uint256 public constant MAX_URI_LENGTH = 2048;

    /// @notice THOT-Kind (THOT-ANS).
    enum Kind { DATASET, CHECKPOINT, INFT_DESCRIPTOR, RUN_MANIFEST }

    /// @notice THOTpaper §3, strictly increasing strength.
    enum Permanence { REFERENCED, COMMITTED, STORED, ATTESTED }

    /// @notice The reference. Every field here is fixed at anchor.
    struct Reference {
        bytes32 hash;        // THOT-Hash: sha256 of the bytes. The identity.
        Kind kind;           // THOT-Kind
        uint32 dim;          // THOT-Dim: embedding dimension, 0 when not a tensor
        bool bound;          // true: the token never changes owner
        uint40 timestamp;
        address author;      // whose reference it is
        address pillar;      // who anchored it (the author itself when self-anchored)
        uint256 parentId;    // THOT-Parent, or 0
        uint256 runId;       // THOT-Run: the run-manifest that produced it, or 0
        bytes32 provenance;  // PWOS TrustReport digest, or a 0G Compute attestation, or 0
        address node;        // the node that produced it (PWOS-Node / the inference provider), or 0
    }

    /// @notice Evidence of permanence. Each is set once; together they derive the rung.
    struct Evidence {
        bytes32 commitTx;    // THOT-Commit: Arweave tx of the anchored commitment
        bytes32 dataTx;      // THOT-Data: Arweave tx of the bytes themselves
        bytes32 attestation; // THOT-Attestation: the verifier's result
        address attester;
    }

    /// @notice What is supplied to anchor a THOT.
    struct Anchor {
        bytes32 hash;
        Kind kind;
        uint32 dim;
        bool bound;
        uint256 parentId;
        uint256 runId;
        bytes32 provenance;
        address node;
        string locator;      // THOT-Locator, most authoritative: ar://, s3://, ipfs://, 0g://, https://
    }

    mapping(uint256 => Reference) private _refs;
    mapping(uint256 => Evidence) private _evidence;
    mapping(uint256 => string) private _locators;
    /// @notice hash -> the first THOT that anchored it. A lookup aid, not a claim: lineage uses token ids.
    mapping(bytes32 => uint256) public hashIndex;

    event ThotAnchored(
        uint256 indexed tokenId,
        address indexed author,
        bytes32 indexed hash,
        Kind kind,
        uint32 dim,
        uint256 parentId,
        uint256 runId,
        bytes32 provenance,
        address pillar
    );
    event PermanenceRaised(uint256 indexed tokenId, Permanence permanence, bytes32 evidence, address by);

    error ZeroBytes32();
    error ZeroAddress();
    error UnknownThot(uint256 tokenId);
    error RunIsNotAManifest(uint256 runId);
    error BadLocator();
    error Bound(uint256 tokenId);
    error AlreadyRecorded(uint256 tokenId);
    error NothingAnchoredYet(uint256 tokenId);
    error NotOwnerOrPillar(address caller);

    constructor(string memory name_, string memory symbol_, address admin) ERC721(name_, symbol_) {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ───────────────────────── anchoring ─────────────────────────

    /// @notice A pillar (a reasoning loop the admin trusts) anchors a THOT on an author's behalf.
    function commit(address author, Anchor calldata a) external onlyRole(PILLAR_ROLE) returns (uint256) {
        if (author == address(0)) revert ZeroAddress();
        return _anchor(author, a);
    }

    /// @notice Anyone anchors their own THOT; the author is the caller. An agent's account anchors its own.
    function anchor(Anchor calldata a) external returns (uint256) {
        return _anchor(msg.sender, a);
    }

    /// @dev Idempotent: the same (author, hash, provenance) returns the existing token.
    function _anchor(address author, Anchor calldata a) internal returns (uint256 tokenId) {
        if (a.hash == bytes32(0)) revert ZeroBytes32();
        tokenId = uint256(keccak256(abi.encodePacked(author, a.hash, a.provenance)));
        if (_ownerOf(tokenId) != address(0)) return tokenId;
        if (a.parentId != 0 && _ownerOf(a.parentId) == address(0)) revert UnknownThot(a.parentId);
        if (a.runId != 0) {
            if (_ownerOf(a.runId) == address(0)) revert UnknownThot(a.runId);
            if (_refs[a.runId].kind != Kind.RUN_MANIFEST) revert RunIsNotAManifest(a.runId);
        }
        _checkLocator(a.locator);

        _refs[tokenId] = Reference({
            hash: a.hash,
            kind: a.kind,
            dim: a.dim,
            bound: a.bound,
            timestamp: uint40(block.timestamp),
            author: author,
            pillar: msg.sender,
            parentId: a.parentId,
            runId: a.runId,
            provenance: a.provenance,
            node: a.node
        });
        if (bytes(a.locator).length != 0) _locators[tokenId] = a.locator;
        if (hashIndex[a.hash] == 0) hashIndex[a.hash] = tokenId;

        _safeMint(author, tokenId);
        emit ThotAnchored(tokenId, author, a.hash, a.kind, a.dim, a.parentId, a.runId, a.provenance, msg.sender);
    }

    // ───────────────────────── permanence: evidence only accumulates ─────────────────────────

    /// @notice The commitment is anchored on Arweave (the data itself may stay private). Owner or pillar.
    function recordCommit(uint256 tokenId, bytes32 commitTx) external {
        _requireOwnerOrPillar(tokenId);
        if (commitTx == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[tokenId];
        if (e.commitTx != bytes32(0)) revert AlreadyRecorded(tokenId);
        e.commitTx = commitTx;
        emit PermanenceRaised(tokenId, permanenceOf(tokenId), commitTx, msg.sender);
    }

    /// @notice The bytes themselves are on Arweave. Owner or pillar.
    function recordStorage(uint256 tokenId, bytes32 dataTx) external {
        _requireOwnerOrPillar(tokenId);
        if (dataTx == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[tokenId];
        if (e.dataTx != bytes32(0)) revert AlreadyRecorded(tokenId);
        e.dataTx = dataTx;
        emit PermanenceRaised(tokenId, permanenceOf(tokenId), dataTx, msg.sender);
    }

    /// @notice An independent operator verified it. Refuses until something is anchored (THOTpaper §2).
    function recordAttestation(uint256 tokenId, bytes32 attestation) external onlyRole(ATTESTER_ROLE) {
        _requireOwned(tokenId);
        if (attestation == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[tokenId];
        if (e.commitTx == bytes32(0) && e.dataTx == bytes32(0)) revert NothingAnchoredYet(tokenId);
        if (e.attestation != bytes32(0)) revert AlreadyRecorded(tokenId);
        e.attestation = attestation;
        e.attester = msg.sender;
        emit PermanenceRaised(tokenId, Permanence.ATTESTED, attestation, msg.sender);
    }

    /// @notice Derived from the evidence present, never stored.
    function permanenceOf(uint256 tokenId) public view returns (Permanence) {
        Evidence storage e = _evidence[tokenId];
        if (e.attestation != bytes32(0)) return Permanence.ATTESTED;
        if (e.dataTx != bytes32(0)) return Permanence.STORED;
        if (e.commitTx != bytes32(0)) return Permanence.COMMITTED;
        return Permanence.REFERENCED;
    }

    // ───────────────────────── reads ─────────────────────────

    function referenceOf(uint256 tokenId) external view returns (Reference memory) {
        if (_ownerOf(tokenId) == address(0)) revert UnknownThot(tokenId);
        return _refs[tokenId];
    }

    function evidenceOf(uint256 tokenId) external view returns (Evidence memory) {
        return _evidence[tokenId];
    }

    /// @notice THOT-Hash, the identity (used by iNFTEvolution).
    function rootOf(uint256 tokenId) external view returns (bytes32) {
        if (_ownerOf(tokenId) == address(0)) revert UnknownThot(tokenId);
        return _refs[tokenId].hash;
    }

    function authorOf(uint256 tokenId) external view returns (address) {
        if (_ownerOf(tokenId) == address(0)) revert UnknownThot(tokenId);
        return _refs[tokenId].author;
    }

    function isBound(uint256 tokenId) external view returns (bool) {
        return _refs[tokenId].bound;
    }

    function locatorOf(uint256 tokenId) external view returns (string memory) {
        return _locators[tokenId];
    }

    /// @notice Metadata derived from the record itself (T5), in THOT-ANS terms.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        Reference storage r = _refs[tokenId];
        return string.concat(
            'data:application/json;utf8,{"name":"thot:', Strings.toHexString(uint256(r.hash), 32),
            '","kind":"', _kindName(r.kind),
            '","dim":', uint256(r.dim).toString(),
            ',"author":"', r.author.toHexString(),
            '","parent":"', r.parentId.toHexString(),
            '","run":"', r.runId.toHexString(),
            '","permanence":"', _permanenceName(permanenceOf(tokenId)),
            '","bound":', r.bound ? "true" : "false",
            ',"locator":"', _locators[tokenId], '"}'
        );
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    // ───────────────────────── internals ─────────────────────────

    /// @dev A bound THOT never changes owner.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0) && from != to && _refs[tokenId].bound) revert Bound(tokenId);
        return super._update(to, tokenId, auth);
    }

    function _requireOwnerOrPillar(uint256 tokenId) internal view {
        address holder = _requireOwned(tokenId);
        if (msg.sender != holder && !hasRole(PILLAR_ROLE, msg.sender)) revert NotOwnerOrPillar(msg.sender);
    }

    /// @dev The locator goes into JSON as is, so it may not contain quotes, backslashes or control bytes.
    function _checkLocator(string calldata locator) internal pure {
        bytes calldata b = bytes(locator);
        if (b.length > MAX_URI_LENGTH) revert BadLocator();
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (c < 0x20 || c == '"' || c == "\\" || c == 0x7f) revert BadLocator();
        }
    }

    function _kindName(Kind k) internal pure returns (string memory) {
        if (k == Kind.DATASET) return "dataset";
        if (k == Kind.CHECKPOINT) return "checkpoint";
        if (k == Kind.INFT_DESCRIPTOR) return "inft-descriptor";
        return "run-manifest";
    }

    function _permanenceName(Permanence p) internal pure returns (string memory) {
        if (p == Permanence.REFERENCED) return "referenced";
        if (p == Permanence.COMMITTED) return "committed";
        if (p == Permanence.STORED) return "stored";
        return "attested";
    }
}
