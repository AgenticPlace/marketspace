// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Burnable.sol";
import "@openzeppelin/contracts/token/common/ERC2981.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

import {ITHOTCommitmentRegistry} from "./interfaces/ITHOTCommitmentRegistry.sol";

// ─────────────────────────────────────────────────────────────────────────────
// iNFT2 — the versioned iteration of the iNFT_7857 template.
//
// The template at ../inft/iNFT_7857.sol is FROZEN and still builds untouched under
// FOUNDRY_PROFILE=inft; that suite passing is the regression proof for this fork.
//
// What earns a new folder: a change to a deployed ABI, storage layout, or security invariant.
// What does not: NatSpec, comments, test helpers, new pure views.
//
// Changes in this iteration (see README.md / CHANGELOG.md in this folder):
//   1. mintOpenAgent — an honest path for an unsealed intelligence (zero sealedKeyHash + openMint).
//   2. mintAgent is unchanged, including its sealedKeyHash != 0 revert; both share _mintCore.
//   3. transferWithSealedKey reverts TokenIsOpen on an open token.
//   4. _update exempts open tokens from the sealed-key gate.
// `dimensions` stays uint256 here, matching this repo's tests and the salted 0G artifact; the
// DeltaVerse cognition-inft copy uses uint32 and is a downstream fork, not a target of this file.
// ─────────────────────────────────────────────────────────────────────────────

/// @title  iNFT_7857
/// @notice ERC-7857 Intelligent NFT for the mindX ecosystem.
///         Encrypted intelligence + persistent memory live in 0G Storage
///         (or any content-addressed store). The merkle root is anchored
///         on chain; the AES-256 key is sealed for the current owner and
///         re-sealed on transfer via an oracle-signed handoff.
///
///         Designed for inclusion in:
///           - mindX           (agnostic agentic infrastructure)
///           - AgenticPlace    (skill marketplace; offerOnAgenticPlace hook)
///           - BANKON          (encrypted credential vault; bankonVault binding)
///
/// @dev    Standards-aligned variant. The prior-art iNFT.sol (Apr 11 2026
///         commits fff941a7 / 468de468 / f07b025a) is preserved untouched
///         in the same directory.
interface IERC7857 {
    /* ───── Events ─────────────────────────────────────────────────── */
    event AgentMinted(uint256 indexed tokenId, bytes32 indexed contentRoot, uint256 dimensions, address indexed owner);
    event MetadataUpdated(uint256 indexed tokenId, bytes32 newRoot, string newURI);
    event SealedKeyRotated(uint256 indexed tokenId, address indexed newOwner, bytes32 newSealedKeyHash);
    event UsageAuthorized(uint256 indexed tokenId, address indexed executor, uint256 permissions, uint64 expiresAt, address indexed grantor);
    event UsageRevoked(uint256 indexed tokenId, address indexed executor, address indexed revoker);
    event AgentCloned(uint256 indexed parentTokenId, uint256 indexed childTokenId, address indexed cloner);
    event AgentBurned(uint256 indexed tokenId, address indexed burner);
    event OracleUpdated(address indexed oldOracle, address indexed newOracle);
    event AgentIdBound(uint256 indexed tokenId, bytes32 indexed agentIdHash, string agentId);
    event AgenticPlaceListed(uint256 indexed tokenId, address indexed marketplace, uint256 price, bool isETH, address paymentToken);
    event BankonVaultBound(uint256 indexed tokenId, address indexed vault, bytes32 vaultRef);
    event CloneFeeUpdated(uint256 oldFeeWei, uint256 newFeeWei);
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);

    /* ───── ERC-7857 core ─────────────────────────────────────────── */
    function transferWithSealedKey(
        address from,
        address to,
        uint256 tokenId,
        bytes calldata sealedKey,
        bytes calldata oracleProof
    ) external;

    function cloneAgent(
        uint256 tokenId,
        address to,
        bytes calldata sealedKey,
        bytes calldata oracleProof
    ) external payable returns (uint256 childId);

    function authorizeUsage(uint256 tokenId, address executor, uint256 permissions, uint64 expiresAt) external;

    function revokeUsage(uint256 tokenId, address executor) external;
}

contract iNFT_7857 is
    ERC721,
    ERC721URIStorage,
    ERC721Burnable,
    ERC2981,
    AccessControl,
    Pausable,
    ReentrancyGuard,
    EIP712,
    IERC7857
{
    using ECDSA for bytes32;

    /* ───── Roles ─────────────────────────────────────────────────── */
    bytes32 public constant MINTER_ROLE   = keccak256("MINTER_ROLE");
    bytes32 public constant ORACLE_ROLE   = keccak256("ORACLE_ROLE");
    bytes32 public constant PAUSER_ROLE   = keccak256("PAUSER_ROLE");
    bytes32 public constant TREASURER_ROLE = keccak256("TREASURER_ROLE");

    /* ───── Errors ────────────────────────────────────────────────── */
    error TransferRequiresSealedKey();   // standard transfer attempted; must use transferWithSealedKey
    error InvalidDimension(uint256 d);
    error ZeroAddress();
    error ZeroBytes32();
    error EmptyString();
    error StringTooLong(uint256 len);
    error ContentRootAlreadyMinted(bytes32 root);
    error TokenDoesNotExist(uint256 tokenId);
    error NotAuthorized(address caller);
    error BadOracleProof();
    error ExpiryInPast(uint64 expiry);
    error CloneFeeUnderpaid(uint256 sent, uint256 required);
    error AgentIdAlreadyBound(uint256 tokenId);
    error TreasuryUnset();
    error EthTransferFailed();
    error WrongOracleSigner(address recovered, address expected);
    // THOT commitment-registry binding
    error ThotRootNotRegistered(bytes32 root);
    error ThotRootRevoked(bytes32 root);
    error ThotRootAlreadyAttached(uint256 tokenId);
    error CommitmentRegistryUnset();
    // iNFT2 — the open (unsealed) mint path
    error TokenIsOpen(uint256 tokenId);  // a sealed-key operation was attempted on a token that seals nothing

    /* ───── Events added in iNFT2 ─────────────────────────────────── */
    /// @notice An OPEN intelligence was minted: sealedKeyHash is zero and no key is claimed.
    event OpenAgentMinted(uint256 indexed tokenId, bytes32 indexed contentRoot, address indexed owner);

    /* ───── Storage ───────────────────────────────────────────────── */
    struct IntelligencePayload {
        bytes32 contentRoot;       // 0G Storage merkle root or IPFS-CID-as-bytes32
        string  storageURI;        // gateway hint, e.g. "0g://galileo/<root>" or "ipfs://<cid>"
        bytes32 metadataRoot;      // unencrypted metadata root (separate manifest)
        uint256 dimensions;        // THOT dimension — a whitelisted value up to type(uint256).max
                                   // (the ceiling = 2^256-1 = SCIEN·TIFIC total supply — the scientific maximum)
        uint8   parallelUnits;
        uint40  mintedAt;
        bytes32 sealedKeyHash;     // hash of the AES-256 key sealed for the current owner
        bool    verified;
    }

    struct UsageGrant {
        uint256 permissions;       // bitmap interpreted off-chain
        uint64  expiresAt;
        address grantor;
    }

    /// EIP-712 typehashes — domain-separated to prevent cross-protocol replay
    bytes32 public constant SEALED_KEY_TYPEHASH = keccak256(
        "SealedKeyHandoff(uint256 tokenId,address from,address to,bytes32 contentRoot,bytes32 newSealedKeyHash,uint256 nonce)"
    );
    bytes32 public constant CLONE_TYPEHASH = keccak256(
        "AgentClone(uint256 parentTokenId,address to,bytes32 contentRoot,bytes32 newSealedKeyHash,uint256 nonce)"
    );

    uint256 public constant MAX_URI_LENGTH      = 2048;
    uint256 public constant MAX_AGENTID_LENGTH  = 64;
    uint96  public constant MAX_ROYALTY_BPS     = 2500;   // 25% hard cap
    uint16  public constant MAX_THOT_DIMENSIONS = 12;     // for off-chain enumeration (incl. 384 pgvector)

    address public oracle;             // ECDSA signer trusted to authorize re-encryption
    address public treasury;           // receives clone fees
    uint256 public cloneFeeWei;        // payment required per clone (0 = free)
    uint256 private _nextTokenId;

    mapping(uint256 => IntelligencePayload) private _payload;
    mapping(uint256 => mapping(address => UsageGrant)) private _grants;
    mapping(bytes32 => bool) private _rootEverUsed;       // includes burned tokens — roots are one-shot

    // iNFT2: true for a token minted through mintOpenAgent — an intelligence that is deliberately
    // NOT sealed. Set once at mint and never cleared: openness is a property of the intelligence,
    // not a setting an owner can flip. Appended after the existing mappings so the storage layout of
    // every slot the template already used is unchanged.
    mapping(uint256 => bool) public openMint;

    // Per-token oracle nonces (replay protection for sealed-key handoffs)
    mapping(uint256 => uint256) private _oracleNonce;

    // mindX/AgenticPlace/BANKON binding
    mapping(uint256 => string)  private _agentId;
    mapping(uint256 => bytes32) private _agentIdHash;
    mapping(uint256 => address) public  agenticPlaceFor;     // last marketplace this token was listed on
    mapping(uint256 => address) public  bankonVaultFor;      // BANKON vault holding the sealed key escrow
    mapping(uint256 => bytes32) public  bankonVaultRef;      // opaque ref the vault uses to look up the key

    // Clone tracking
    mapping(uint256 => uint256) public cloneCount;
    mapping(uint256 => uint256) public clonedFrom;           // 0 if root, else parent tokenId

    // THOT commitment-registry binding. The registry is the cryptographic
    // substrate that asserts a THOT4096 Merkle root has been canonically
    // issued (and not censura-revoked). A token may opt in to a registered
    // root via attachThotRoot; once attached, the root is consulted on
    // every transferWithSealedKey to enforce revocation.
    ITHOTCommitmentRegistry public commitmentRegistry;
    mapping(uint256 => bytes32) public thotRootOf;          // tokenId => attached THOT4096 root

    // Transfer gate — set true while we're inside transferWithSealedKey or cloneAgent
    bool private _gateOpen;

    // iNFT4.1 — the bond (ERC-5192). 0 = transferable · 1 = bound on delivery (locks at its next move)
    // · 2 = locked (soulbound). One-way: 0 → 1 → 2, or 0 → 2. There is no unbind, and burning stays
    // open to the holder. One contract mints either kind, or both side by side; the bond is per token.
    mapping(uint256 => uint8) private _bond;

    // iNFT4.2 — optional hard-enforced royalty, chosen at mint and fixed for the token's life. A token
    // with terms cannot move until its royalty is paid; paying buys one move. No role can change the
    // terms, and a token minted without them behaves exactly as it did before this was added.
    struct RoyaltyTerms {
        address receiver;  // non-zero once enforced; address(0) means this token has no terms
        uint96  fixedWei;  // minimum royalty per move, and the only floor a low declared price can't dodge
        uint16  bps;       // percentage of the declared price, capped by MAX_ROYALTY_BPS
    }
    uint8 private constant ROYALTY_DUE      = 0;  // locked until paid
    uint8 private constant ROYALTY_CLEARED  = 1;  // paid; one move available
    uint8 private constant ROYALTY_DELIVERY = 2;  // minted to its minter; one free move to its first holder

    mapping(uint256 => RoyaltyTerms) private _royaltyTerms;
    mapping(uint256 => uint8) private _royaltyState;
    mapping(address => uint256) public royaltyBalance;  // what each receiver can withdraw
    uint256 public totalRoyaltyHeld;                    // excluded from sweepEth

    // Audit N-2 (2026-11-27): the owner of the token when each usage grant was made. A grant is live only
    // while that is still the owner, so a sale (or a burn) ends every grant the previous owner made.
    // Appended after every existing slot.
    mapping(uint256 => mapping(address => address)) private _grantOwner;
    /// Audit A2/B1 (2026-11-28): grants are bound to an ownership EPOCH, not an owner address, so a grant
    /// that died on a sale stays dead when the token comes back. Bumped on every change of owner.
    mapping(uint256 => uint256) private _ownerEpoch;
    mapping(uint256 => mapping(address => uint256)) private _grantEpoch;
    /// Audit A6 (2026-11-28): who paid the open royalty clearance. Only that caller can spend it.
    mapping(uint256 => address) private _clearedBy;

    event EthSwept(address indexed to, uint256 amount);                      // audit C11b
    event DefaultRoyaltyUpdated(address indexed receiver, uint96 feeBps);     // audit C11b
    event TokenRoyaltyUpdated(uint256 indexed tokenId, address indexed receiver, uint96 feeBps); // audit C11b

    event RoyaltyEnforced(uint256 indexed tokenId, address indexed receiver, uint96 fixedWei, uint16 bps);
    event RoyaltyPaid(uint256 indexed tokenId, address indexed payer, uint256 declaredPrice, uint256 amount);
    event RoyaltyWithdrawn(address indexed receiver, address indexed to, uint256 amount);
    event Unlocked(uint256 tokenId);                            // ERC-5192: a paid royalty opened one move

    error RoyaltyUnpaid(uint256 tokenId);
    error RoyaltyNotEnforced(uint256 tokenId);
    error RoyaltyNotDue(uint256 tokenId);
    error RoyaltyBpsTooHigh(uint16 bps);
    error RoyaltyPaymentMismatch(uint256 sent, uint256 required);
    error NothingToWithdraw();
    error SweepExceedsSurplus(uint256 requested, uint256 surplus);

    /* ───── THOT-binding events (contract-local) ──────────────────── */
    event CommitmentRegistryUpdated(address indexed oldRegistry, address indexed newRegistry);
    event ThotRootAttached(uint256 indexed tokenId, bytes32 indexed root);

    /* ───── Bond events (ERC-5192 + contract-local) ──────────────── */
    event Locked(uint256 tokenId);                              // ERC-5192: the token is soulbound now
    event BondDeclared(uint256 indexed tokenId, bool onDelivery); // onDelivery: locks at its next move
    error Soulbound(uint256 tokenId);
    error AlreadyBound(uint256 tokenId);

    /* ───── Constructor ───────────────────────────────────────────── */
    constructor(
        string memory name_,
        string memory symbol_,
        address admin,
        address royaltyReceiver,
        uint96  royaltyFeeBps,
        address oracle_,
        address treasury_,
        uint256 cloneFeeWei_
    )
        ERC721(name_, symbol_)
        EIP712(name_, "1")
    {
        if (admin == address(0)) revert ZeroAddress();
        if (royaltyReceiver == address(0)) revert ZeroAddress();
        if (royaltyFeeBps > MAX_ROYALTY_BPS) revert ZeroBytes32(); // reuse error sparingly
        _setDefaultRoyalty(royaltyReceiver, royaltyFeeBps);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MINTER_ROLE,        admin);
        _grantRole(PAUSER_ROLE,        admin);
        _grantRole(TREASURER_ROLE,     admin);
        if (oracle_ != address(0)) {
            oracle = oracle_;
            _grantRole(ORACLE_ROLE, oracle_);
            emit OracleUpdated(address(0), oracle_);
        }
        if (treasury_ != address(0)) {
            treasury = treasury_;
            emit TreasuryUpdated(address(0), treasury_);
        }
        cloneFeeWei = cloneFeeWei_;
        emit CloneFeeUpdated(0, cloneFeeWei_);
    }

    /* ───── Dimension whitelist (mirrors iNFT.sol prior art) ──────────
       384 = pgvector-compatible, the headline THOT dimension on the
       agenticplace.pythai.net/register minter — added so the EVM iNFT
       accepts every dimension the register (Algorand ARC-69) mint offers
       {384, 64, 512, 768} plus the full mindX tensor ladder. ──────── */
    function _isValidDimension(uint256 d) internal pure returns (bool) {
        return (
            d == 8       || d == 64      || d == 256     ||
            d == 384     || d == 512     || d == 768     ||
            d == 1024    || d == 2048    || d == 4096    ||
            d == 8192    || d == 65536   || d == 1048576
        );
    }

    // The whitelist is expandable without limit up to type(uint256).max — the same 2^256-1
    // ceiling that is SCIEN·TIFIC's total supply (the scientific maximum). New rungs beyond
    // THOT2048 (4096/8192/65536/1048576 … up to 2^256-1) are added here + in the AVM twin.
    function validDimensions() external pure returns (uint256[12] memory dims) {
        dims = [
            uint256(8), 64, 256, 384, 512, 768, 1024, 2048, 4096, 8192, 65536, 1048576
        ];
    }

    /* ───── Admin ─────────────────────────────────────────────────── */
    function setOracle(address newOracle) external onlyRole(DEFAULT_ADMIN_ROLE) {
        address old = oracle;
        if (old != address(0)) _revokeRole(ORACLE_ROLE, old);
        oracle = newOracle;
        if (newOracle != address(0)) _grantRole(ORACLE_ROLE, newOracle);
        emit OracleUpdated(old, newOracle);
    }

    function setTreasury(address newTreasury) external onlyRole(TREASURER_ROLE) {
        address old = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(old, newTreasury);
    }

    /// @notice Point this iNFT at a THOTCommitmentRegistry instance. Once
    ///         set, attachThotRoot becomes callable by MINTER_ROLE and
    ///         transferWithSealedKey will refuse to move an attached
    ///         token whose root has been revoked.
    /// @dev    Setting to address(0) detaches the registry (and disables
    ///         attachThotRoot + the revoke gate). Existing thotRootOf
    ///         entries are preserved for off-chain audit.
    function setCommitmentRegistry(ITHOTCommitmentRegistry r)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        address old = address(commitmentRegistry);
        commitmentRegistry = r;
        emit CommitmentRegistryUpdated(old, address(r));
    }

    /// @notice Bind a registered THOT4096 root to an existing iNFT token.
    ///         The root must already live in the commitment registry and
    ///         must not be revoked. Once attached, the binding is
    ///         immutable (can never be re-attached to a different root
    ///         on the same token).
    /// @dev    Optional. Tokens minted without attachThotRoot behave
    ///         exactly as before. MINTER_ROLE-gated because attaching is
    ///         a privileged assertion that the root corresponds to the
    ///         sealed payload — the registry only proves the root
    ///         exists, not that THIS payload matches THAT root.
    function attachThotRoot(uint256 tokenId, bytes32 thotRoot)
        external
        onlyRole(MINTER_ROLE)
        whenNotPaused
    {
        if (address(commitmentRegistry) == address(0)) revert CommitmentRegistryUnset();
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        // Audit C2 (2026-11-28): attaching is permanent and arms the revoke gate, so a minter alone must not
        // be able to do it to someone else's token. The minter must hold the token or be approved for it.
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (thotRootOf[tokenId] != bytes32(0)) revert ThotRootAlreadyAttached(tokenId);
        if (thotRoot == bytes32(0)) revert ZeroBytes32();
        if (!commitmentRegistry.isRegistered(thotRoot)) revert ThotRootNotRegistered(thotRoot);
        if (commitmentRegistry.isRevoked(thotRoot))    revert ThotRootRevoked(thotRoot);
        thotRootOf[tokenId] = thotRoot;
        emit ThotRootAttached(tokenId, thotRoot);
    }

    function setCloneFee(uint256 newFeeWei) external onlyRole(TREASURER_ROLE) {
        uint256 old = cloneFeeWei;
        cloneFeeWei = newFeeWei;
        emit CloneFeeUpdated(old, newFeeWei);
    }

    function setDefaultRoyalty(address receiver, uint96 feeBps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (receiver == address(0)) revert ZeroAddress();
        if (feeBps > MAX_ROYALTY_BPS) revert StringTooLong(feeBps);
        _setDefaultRoyalty(receiver, feeBps);
        emit DefaultRoyaltyUpdated(receiver, feeBps);
    }

    function setTokenRoyalty(uint256 tokenId, address receiver, uint96 feeBps)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist(tokenId);
        if (receiver == address(0)) revert ZeroAddress();
        if (feeBps > MAX_ROYALTY_BPS) revert StringTooLong(feeBps);
        _setTokenRoyalty(tokenId, receiver, feeBps);
        emit TokenRoyaltyUpdated(tokenId, receiver, feeBps);
    }

    function pause()   external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }

    /* ───── Mint ──────────────────────────────────────────────────── */
    /// @notice Mint a new iNFT-7857 whose intelligence is SEALED. Restricted to MINTER_ROLE so
    ///         AgenticPlace, BANKON vault, IDManagerAgent etc. can be granted minting rights.
    /// @dev    iNFT2: behaviour is IDENTICAL to the template, including the `sealedKeyHash == 0`
    ///         revert. An intelligence that is honestly unsealed must use `mintOpenAgent`; it must
    ///         never pass a fabricated hash here, because a non-zero sealedKeyHash tells every
    ///         ERC-7857-aware reader that a sealed key exists.
    function mintAgent(
        address to,
        bytes32 contentRoot,
        string calldata storageURI,
        bytes32 metadataRoot,
        uint256 dimensions,
        uint8   parallelUnits,
        bytes32 sealedKeyHash,
        string  calldata tokenURI_
    )
        external
        whenNotPaused
        onlyRole(MINTER_ROLE)
        nonReentrant
        returns (uint256 tokenId)
    {
        if (sealedKeyHash == bytes32(0)) revert ZeroBytes32();
        tokenId = _mintCore(to, contentRoot, storageURI, metadataRoot, dimensions, parallelUnits,
                            sealedKeyHash, tokenURI_);
    }

    /// @notice Mint an OPEN (unsealed) intelligence — `sealedKeyHash` is zero and `openMint` is true.
    /// @dev    iNFT2 addition. Some intelligences are deliberately inspectable: an oversight officer
    ///         whose whole value is that a stranger can read it seals nothing, and the template gave
    ///         it no honest way to mint. The two dishonest workarounds were a fabricated key hash
    ///         (claims a capability that does not exist) or a sentinel constant (same claim, wearing
    ///         a label). This path states the truth on chain instead: zero hash, explicit flag, its
    ///         own event.
    ///
    ///         Consequences, all deliberate: `transferWithSealedKey` REVERTS on an open token
    ///         (rotating a key that does not exist would silently convert it to a sealed one), and
    ///         `_update` lets an open token move by ordinary transfer, because demanding a sealed-key
    ///         handoff from a token that seals nothing is incoherent. Openness is one-way; there is
    ///         no `sealOpenAgent`, and adding one would be a new folder, not an edit.
    function mintOpenAgent(
        address to,
        bytes32 contentRoot,
        string calldata storageURI,
        bytes32 metadataRoot,
        uint256 dimensions,
        uint8   parallelUnits,
        string  calldata tokenURI_
    )
        external
        whenNotPaused
        onlyRole(MINTER_ROLE)
        nonReentrant
        returns (uint256 tokenId)
    {
        tokenId = _mintCore(to, contentRoot, storageURI, metadataRoot, dimensions, parallelUnits,
                            bytes32(0), tokenURI_);
        openMint[tokenId] = true;
        emit OpenAgentMinted(tokenId, contentRoot, to);
    }

    /// @notice `mintAgent`, plus a hard-enforced royalty fixed for the token's life.
    /// @dev    iNFT4.2. If `to` is the minter itself, the token gets one free move to its first holder
    ///         (how a factory delivers). Otherwise it is locked from the moment it exists.
    function mintAgentWithRoyalty(
        address to,
        bytes32 contentRoot,
        string calldata storageURI,
        bytes32 metadataRoot,
        uint256 dimensions,
        uint8   parallelUnits,
        bytes32 sealedKeyHash,
        string  calldata tokenURI_,
        RoyaltyTerms calldata terms
    )
        external
        whenNotPaused
        onlyRole(MINTER_ROLE)
        nonReentrant
        returns (uint256 tokenId)
    {
        if (sealedKeyHash == bytes32(0)) revert ZeroBytes32();
        _setRoyaltyTerms(to, terms);
        tokenId = _mintCore(to, contentRoot, storageURI, metadataRoot, dimensions, parallelUnits,
                            sealedKeyHash, tokenURI_);
        _announceRoyalty(tokenId, terms);
    }

    /// @notice `mintOpenAgent`, plus a hard-enforced royalty fixed for the token's life.
    function mintOpenAgentWithRoyalty(
        address to,
        bytes32 contentRoot,
        string calldata storageURI,
        bytes32 metadataRoot,
        uint256 dimensions,
        uint8   parallelUnits,
        string  calldata tokenURI_,
        RoyaltyTerms calldata terms
    )
        external
        whenNotPaused
        onlyRole(MINTER_ROLE)
        nonReentrant
        returns (uint256 tokenId)
    {
        _setRoyaltyTerms(to, terms);
        tokenId = _mintCore(to, contentRoot, storageURI, metadataRoot, dimensions, parallelUnits,
                            bytes32(0), tokenURI_);
        openMint[tokenId] = true;
        emit OpenAgentMinted(tokenId, contentRoot, to);
        _announceRoyalty(tokenId, terms);
    }

    /// @dev Written BEFORE the mint, against the id `_mintCore` is about to assign, so a recipient's
    ///      onERC721Received can never see this token without its terms. nonReentrant on both callers
    ///      keeps that id from being taken in between.
    function _setRoyaltyTerms(address to, RoyaltyTerms calldata terms) private {
        if (terms.receiver == address(0)) revert ZeroAddress();
        if (terms.bps > MAX_ROYALTY_BPS) revert RoyaltyBpsTooHigh(terms.bps);
        uint256 id = _nextTokenId + 1;
        _royaltyTerms[id] = terms;
        if (to == msg.sender) _royaltyState[id] = ROYALTY_DELIVERY;
    }

    function _announceRoyalty(uint256 tokenId, RoyaltyTerms calldata terms) private {
        emit RoyaltyEnforced(tokenId, terms.receiver, terms.fixedWei, terms.bps);
        if (_royaltyState[tokenId] == ROYALTY_DUE) emit Locked(tokenId);
    }

    /* ───── Hard-enforced royalty (iNFT4.2) ───────────────────────── */
    /// @notice Pay the royalty and unlock the token for one move. Not refundable.
    /// @dev    Callable by the owner or an approved operator, which is how a marketplace settles: it
    ///         pays on its real price, then transfers. A sealed token still needs its sealed-key
    ///         handoff after this. `declaredPrice` is the caller's own statement, so only
    ///         `fixedWei` is a floor that always holds. Zero declares a gift and pays that floor.
    function payRoyalty(uint256 tokenId, uint256 declaredPrice) external payable whenNotPaused nonReentrant {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (_bond[tokenId] == 2) revert Soulbound(tokenId);  // it can never move, so don't take payment
        if (_royaltyState[tokenId] != ROYALTY_DUE) revert RoyaltyNotDue(tokenId);
        uint256 due = royaltyDue(tokenId, declaredPrice);
        if (msg.value != due) revert RoyaltyPaymentMismatch(msg.value, due);

        _royaltyState[tokenId] = ROYALTY_CLEARED;
        _clearedBy[tokenId] = msg.sender;
        _creditRoyalty(tokenId, declaredPrice, due);
        emit Unlocked(tokenId);
    }

    /// @notice Withdraw the caller's royalties to `to`.
    /// @dev    Deliberately not whenNotPaused: a pause must never trap money already earned. Pull
    ///         payment also means a receiver that rejects ETH cannot block a sale.
    function withdrawRoyalty(address payable to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = royaltyBalance[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        delete royaltyBalance[msg.sender];
        totalRoyaltyHeld -= amount;
        emit RoyaltyWithdrawn(msg.sender, to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }

    /// @notice The royalty on one move of this token at `price`: the greater of fixed and percentage.
    function royaltyDue(uint256 tokenId, uint256 price) public view returns (uint256) {
        RoyaltyTerms storage t = _royaltyTerms[tokenId];
        if (t.receiver == address(0)) revert RoyaltyNotEnforced(tokenId);
        uint256 byBps = (price * t.bps) / 10_000;
        return t.fixedWei > byBps ? t.fixedWei : byBps;
    }

    /// @notice A zero receiver means this token has no enforced royalty.
    function royaltyTermsOf(uint256 tokenId) external view returns (RoyaltyTerms memory) {
        return _royaltyTerms[tokenId];
    }

    /// @notice ERC-2981. An enforced token reports zero: the token collects its own royalty, and a
    ///         venue honouring this figure as well would charge the seller twice for one move.
    function royaltyInfo(uint256 tokenId, uint256 salePrice) public view override returns (address, uint256) {
        address receiver = _royaltyTerms[tokenId].receiver;
        if (receiver != address(0)) return (receiver, 0);
        return super.royaltyInfo(tokenId, salePrice);
    }

    function _creditRoyalty(uint256 tokenId, uint256 declaredPrice, uint256 amount) private {
        royaltyBalance[_royaltyTerms[tokenId].receiver] += amount;
        totalRoyaltyHeld += amount;
        emit RoyaltyPaid(tokenId, msg.sender, declaredPrice, amount);
    }

    /// @dev Shared mint body. Every guard the template applied still applies here; the ONLY
    ///      difference between the two entry points is the sealed-key requirement, which each one
    ///      checks for itself before calling in.
    function _mintCore(
        address to,
        bytes32 contentRoot,
        string calldata storageURI,
        bytes32 metadataRoot,
        uint256 dimensions,
        uint8   parallelUnits,
        bytes32 sealedKeyHash,
        string  calldata tokenURI_
    )
        internal
        returns (uint256 tokenId)
    {
        if (to == address(0))                         revert ZeroAddress();
        if (contentRoot == bytes32(0))                revert ZeroBytes32();
        if (parallelUnits == 0)                       revert InvalidDimension(uint256(parallelUnits));
        if (!_isValidDimension(dimensions))           revert InvalidDimension(dimensions);
        if (_rootEverUsed[contentRoot])               revert ContentRootAlreadyMinted(contentRoot);
        uint256 storageURIlen = bytes(storageURI).length;
        if (storageURIlen == 0)                       revert EmptyString();
        if (storageURIlen > MAX_URI_LENGTH)           revert StringTooLong(storageURIlen);
        uint256 tokenURIlen   = bytes(tokenURI_).length;
        if (tokenURIlen > MAX_URI_LENGTH)             revert StringTooLong(tokenURIlen);

        unchecked { tokenId = ++_nextTokenId; }

        _payload[tokenId] = IntelligencePayload({
            contentRoot:   contentRoot,
            storageURI:    storageURI,
            metadataRoot:  metadataRoot,
            dimensions:    dimensions,
            parallelUnits: parallelUnits,
            mintedAt:      uint40(block.timestamp),
            sealedKeyHash: sealedKeyHash,
            verified:      true
        });

        // Mark root used AFTER state was set but BEFORE _safeMint, so a revert
        // in onERC721Received doesn't leave us with the payload but no token.
        _rootEverUsed[contentRoot] = true;

        // NOTE: do NOT open the transfer gate around _safeMint. A mint is already exempt from the
        // gate in _update (isMint == true), so no gate is needed here — and opening it would let a
        // malicious recipient's onERC721Received callback slip a plain (ungated) transferFrom
        // through while the gate is open (transferFrom is not nonReentrant). Keep the gate closed.
        _safeMint(to, tokenId);

        if (tokenURIlen > 0) {
            _setTokenURI(tokenId, tokenURI_);
        }
        emit AgentMinted(tokenId, contentRoot, dimensions, to);
    }

    /* ───── Transfer with sealed key (ERC-7857) ───────────────────── */
    /// @notice Transfer a token AND deliver a re-sealed key to the new owner.
    ///         The oracle ECDSA-signs (tokenId, from, to, contentRoot,
    ///         newSealedKeyHash, nonce) under EIP-712 to prove the sealed key
    ///         was generated in a TEE for `to`. `sealedKey` is the off-chain
    ///         ciphertext (we only store its hash).
    function transferWithSealedKey(
        address from,
        address to,
        uint256 tokenId,
        bytes calldata sealedKey,
        bytes calldata oracleProof
    )
        external
        override
        whenNotPaused
        nonReentrant
    {
        if (to == address(0)) revert ZeroAddress();
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (tokenOwner != from)       revert NotAuthorized(from);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        // iNFT2: an OPEN token asserts no sealed key. Accepting a "rotation" here would write a
        // non-zero sealedKeyHash onto it and silently convert an inspectable intelligence into a
        // sealed one — a change of security model nobody opted into. Refuse instead.
        if (openMint[tokenId]) revert TokenIsOpen(tokenId);

        // THOT commitment-registry revoke gate. If a root was attached to
        // this token and has since been censura-revoked, refuse to move
        // the sealed key. See THOT/commitment/THOTCommitmentRegistry.sol
        // revoke() and the MD doc §C (post-mint revocation flow).
        _requireThotRootNotRevoked(tokenId);

        bytes32 newSealedKeyHash = keccak256(sealedKey);
        uint256 nonce = _oracleNonce[tokenId]++;
        _verifyOracleSignature(
            keccak256(abi.encode(
                SEALED_KEY_TYPEHASH,
                tokenId,
                from,
                to,
                _payload[tokenId].contentRoot,
                newSealedKeyHash,
                nonce
            )),
            oracleProof
        );

        _payload[tokenId].sealedKeyHash = newSealedKeyHash;
        // Delegations made by the previous owner end here: each grant is bound to the owner it was
        // made under (_grantOwner), so the new owner starts clean without iterating executors.
        _gateOpen = true;
        _transfer(from, to, tokenId);
        _gateOpen = false;

        emit SealedKeyRotated(tokenId, to, newSealedKeyHash);
        emit MetadataUpdated(tokenId, _payload[tokenId].contentRoot, _payload[tokenId].storageURI);
    }

    /* ───── Clone (ERC-7857) ──────────────────────────────────────── */
    function cloneAgent(
        uint256 tokenId,
        address to,
        bytes calldata sealedKey,
        bytes calldata oracleProof
    )
        external
        payable
        override
        whenNotPaused
        nonReentrant
        returns (uint256 childId)
    {
        if (to == address(0)) revert ZeroAddress();
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        // iNFT2: cloning is the OTHER sealed-key door, and it must not become a way around the one
        // transferWithSealedKey closes. This function derives the child's key hash from `sealedKey`
        // and writes it into the child's payload, so cloning an OPEN parent would mint a SEALED child
        // that claims a key over the parent's own inspectable contentRoot — the exact conversion this
        // fork exists to prevent, arriving by a different route.
        //
        // Producing an OPEN child instead would make `sealedKey` and `oracleProof` meaningless here,
        // so it belongs in its own entry point rather than in a silent branch. `cloneOpenAgent` is a
        // DELIBERATE OMISSION, recorded in CHANGELOG.md beside `sealOpenAgent`.
        if (openMint[tokenId]) revert TokenIsOpen(tokenId);
        // Audit N-1 (2026-11-27): the THOT revoke gate on transferWithSealedKey applies here too. Without
        // it, a censura-revoked intelligence could be replicated to a new owner under a fresh sealed key,
        // and the child (which carries no thotRootOf) would then move freely.
        _requireThotRootNotRevoked(tokenId);
        // Audit A5 (2026-11-28): a soulbound intelligence clones only to its own holder. Otherwise clone-to-
        // buyer then burn sells what the bond says cannot be sold.
        if (_bond[tokenId] == 2 && to != tokenOwner) revert Soulbound(tokenId);
        // iNFT4.2: otherwise a clone sent to a buyer would hand over the intelligence with no royalty.
        // The fixed floor is charged on top of the clone fee, and the child inherits the terms.
        RoyaltyTerms memory terms = _royaltyTerms[tokenId];
        uint256 required = cloneFeeWei + terms.fixedWei;
        // Audit B3/C5 (2026-11-28): exact, like payRoyalty. An overpayment used to go to the treasury, and a
        // fee cut landing before the clone was pocketed. Read CloneFeeUnderpaid as "fee mismatch".
        if (msg.value != required) revert CloneFeeUnderpaid(msg.value, required);

        bytes32 newSealedKeyHash = keccak256(sealedKey);
        uint256 nonce = _oracleNonce[tokenId]++;
        IntelligencePayload memory parent = _payload[tokenId];

        _verifyOracleSignature(
            keccak256(abi.encode(
                CLONE_TYPEHASH,
                tokenId,
                to,
                parent.contentRoot,
                newSealedKeyHash,
                nonce
            )),
            oracleProof
        );

        unchecked { childId = ++_nextTokenId; }

        _payload[childId] = IntelligencePayload({
            contentRoot:   parent.contentRoot,
            storageURI:    parent.storageURI,
            metadataRoot:  parent.metadataRoot,
            dimensions:    parent.dimensions,
            parallelUnits: parent.parallelUnits,
            mintedAt:      uint40(block.timestamp),
            sealedKeyHash: newSealedKeyHash,
            verified:      true
        });
        clonedFrom[childId] = tokenId;
        unchecked { ++cloneCount[tokenId]; }
        // Audit A3 (2026-11-28): the child carries the parent's THOT root, so a later censura revocation
        // reaches every clone, including those made before it.
        bytes32 parentRoot = thotRootOf[tokenId];
        if (parentRoot != bytes32(0)) {
            thotRootOf[childId] = parentRoot;
            emit ThotRootAttached(childId, parentRoot);
        }

        if (terms.receiver != address(0)) {
            _royaltyTerms[childId] = terms;  // before _safeMint: the child never exists unenforced
            _creditRoyalty(tokenId, 0, terms.fixedWei);
            emit RoyaltyEnforced(childId, terms.receiver, terms.fixedWei, terms.bps);
        }

        // Pay the clone fee to treasury (best-effort revert on send failure)
        uint256 toTreasury = msg.value - terms.fixedWei;
        if (toTreasury > 0) {
            if (treasury == address(0)) revert TreasuryUnset();
            (bool ok,) = treasury.call{value: toTreasury}("");
            if (!ok) revert EthTransferFailed();
        }

        // Gate stays closed: the mint of childId is exempt (isMint), and opening it would expose
        // the same onERC721Received ungated-transfer bypass. See mintAgent.
        _safeMint(to, childId);

        // A clone of a soulbound intelligence is soulbound to whoever receives it: cloning must not
        // become the way a bound intelligence turns transferable.
        bool parentBound = _bond[tokenId] == 2;
        if (parentBound) _bond[childId] = 2;
        if (parentBound || terms.receiver != address(0)) emit Locked(childId);

        emit AgentCloned(tokenId, childId, msg.sender);
    }

    /* ───── Usage authorization ───────────────────────────────────── */
    function authorizeUsage(uint256 tokenId, address executor, uint256 permissions, uint64 expiresAt)
        external
        override
        whenNotPaused
    {
        if (executor == address(0)) revert ZeroAddress();
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (expiresAt <= block.timestamp) revert ExpiryInPast(expiresAt);

        _grants[tokenId][executor] = UsageGrant({
            permissions: permissions,
            expiresAt:   expiresAt,
            grantor:     msg.sender
        });
        _grantOwner[tokenId][executor] = tokenOwner;
        _grantEpoch[tokenId][executor] = _ownerEpoch[tokenId];
        emit UsageAuthorized(tokenId, executor, permissions, expiresAt, msg.sender);
    }

    function revokeUsage(uint256 tokenId, address executor) external override whenNotPaused {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        delete _grants[tokenId][executor];
        delete _grantOwner[tokenId][executor];
        emit UsageRevoked(tokenId, executor, msg.sender);
    }

    /// @notice True while the grant is unexpired AND the token still belongs to the owner it was made
    ///         under. A transfer or burn ends every grant made before it (audit N-2).
    function isUsageAuthorized(uint256 tokenId, address executor) external view returns (bool) {
        if (executor == address(0)) return false;
        if (!_grantIsCurrent(tokenId, executor)) return false;
        UsageGrant memory g = _grants[tokenId][executor];
        return (g.expiresAt >= block.timestamp && g.expiresAt != 0);
    }

    /// @notice The grant, or an empty one if it was made under a previous owner.
    function getUsageGrant(uint256 tokenId, address executor) external view returns (UsageGrant memory g) {
        if (_grantIsCurrent(tokenId, executor)) g = _grants[tokenId][executor];
    }

    function _grantIsCurrent(uint256 tokenId, address executor) internal view returns (bool) {
        address madeUnder = _grantOwner[tokenId][executor];
        return madeUnder != address(0) && madeUnder == _ownerOf(tokenId)
            && _grantEpoch[tokenId][executor] == _ownerEpoch[tokenId];
    }

    /* ───── Burn (ERC721Burnable + state cleanup) ─────────────────── */
    function burn(uint256 tokenId) public override(ERC721Burnable) nonReentrant {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);

        // Gate stays closed: a burn is exempt in _update (isBurn) and takes no receiver callback.
        super.burn(tokenId);

        // Cleanup intelligence payload + grants storage. Root remains in
        // _rootEverUsed to prevent silent re-mint with leaked content.
        delete _payload[tokenId];
        delete agenticPlaceFor[tokenId];
        delete bankonVaultFor[tokenId];
        delete bankonVaultRef[tokenId];
        // _grants per-executor cannot be iterated from chain; off-chain must
        // observe UsageRevoked events to know they are stale post-burn.

        emit AgentBurned(tokenId, msg.sender);
    }

    /* ───── mindX agent_id binding ────────────────────────────────── */
    /// @notice Bind this iNFT to a mindX agent identifier. One-shot per token.
    function bindAgentId(uint256 tokenId, string calldata agentId) external {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (_agentIdHash[tokenId] != bytes32(0)) revert AgentIdAlreadyBound(tokenId);
        uint256 len = bytes(agentId).length;
        if (len == 0)                  revert EmptyString();
        if (len > MAX_AGENTID_LENGTH)  revert StringTooLong(len);

        bytes32 h = keccak256(bytes(agentId));
        _agentId[tokenId]     = agentId;
        _agentIdHash[tokenId] = h;
        emit AgentIdBound(tokenId, h, agentId);
    }

    function getAgentId(uint256 tokenId) external view returns (string memory) {
        return _agentId[tokenId];
    }

    function getAgentIdHash(uint256 tokenId) external view returns (bytes32) {
        return _agentIdHash[tokenId];
    }

    /* ───── AgenticPlace marketplace hook ─────────────────────────── */
    /// @notice Record a marketplace listing. The actual offerSkill() call
    ///         happens via the marketplace contract directly; this stores
    ///         the binding so off-chain readers can correlate.
    function offerOnAgenticPlace(
        uint256 tokenId,
        address marketplace,
        uint256 price,
        bool    isETH,
        address paymentToken
    ) external whenNotPaused {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (marketplace == address(0)) revert ZeroAddress();
        agenticPlaceFor[tokenId] = marketplace;
        emit AgenticPlaceListed(tokenId, marketplace, price, isETH, paymentToken);
    }

    /* ───── BANKON vault binding ──────────────────────────────────── */
    /// @notice Register that the sealed key for this token is escrowed in a
    ///         BANKON vault (encrypted under the owner's BANKON identity).
    ///         `vaultRef` is opaque — vault uses it to look up the key.
    function bindBankonVault(uint256 tokenId, address vault, bytes32 vaultRef) external whenNotPaused {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        if (vault == address(0)) revert ZeroAddress();
        bankonVaultFor[tokenId] = vault;
        bankonVaultRef[tokenId] = vaultRef;
        emit BankonVaultBound(tokenId, vault, vaultRef);
    }

    /* ───── Read helpers ──────────────────────────────────────────── */
    function getPayload(uint256 tokenId) external view returns (IntelligencePayload memory) {
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist(tokenId);
        return _payload[tokenId];
    }

    /// @notice Dimension as a NOW-efficient uint64 (every real THOT dimension — up to 2^20
    ///         and far beyond — fits in 64 bits). The stored field is uint256 so the whitelist
    ///         can expand for the quantum future all the way to type(uint256).max (= 2^256-1,
    ///         SCIEN·TIFIC's total supply — the scientific maximum); this accessor gives indexers
    ///         and clients a cheap 64-bit read for today's values. Reverts only if a dimension
    ///         ever exceeds uint64 — a deliberate 100+ year signal to widen the reader, not a
    ///         cost paid now.
    function dimensions64(uint256 tokenId) external view returns (uint64) {
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist(tokenId);
        uint256 d = _payload[tokenId].dimensions;
        require(d <= type(uint64).max, "dimension exceeds uint64: read getPayload().dimensions");
        return uint64(d);
    }

    function totalMinted() external view returns (uint256) {
        return _nextTokenId;
    }

    function exists(uint256 tokenId) external view returns (bool) {
        return _ownerOf(tokenId) != address(0);
    }

    function oracleNonce(uint256 tokenId) external view returns (uint256) {
        return _oracleNonce[tokenId];
    }

    function isRootUsed(bytes32 root) external view returns (bool) {
        return _rootEverUsed[root];
    }

    /// @notice Build the EIP-712 digest a caller would need to sign for a
    ///         sealed-key handoff. Useful for off-chain testing + UI.
    function sealedKeyDigest(
        uint256 tokenId,
        address from,
        address to,
        bytes32 contentRoot,
        bytes32 newSealedKeyHash,
        uint256 nonce
    ) external view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            SEALED_KEY_TYPEHASH, tokenId, from, to, contentRoot, newSealedKeyHash, nonce
        )));
    }

    function cloneDigest(
        uint256 parentTokenId,
        address to,
        bytes32 contentRoot,
        bytes32 newSealedKeyHash,
        uint256 nonce
    ) external view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            CLONE_TYPEHASH, parentTokenId, to, contentRoot, newSealedKeyHash, nonce
        )));
    }

    /// @dev The THOT revoke gate, shared by both sealed-key doors (transferWithSealedKey, cloneAgent).
    function _requireThotRootNotRevoked(uint256 tokenId) internal view {
        bytes32 attachedRoot = thotRootOf[tokenId];
        if (attachedRoot != bytes32(0) && address(commitmentRegistry) != address(0)) {
            if (commitmentRegistry.isRevoked(attachedRoot)) revert ThotRootRevoked(attachedRoot);
        }
    }

    /* ───── Internal: oracle signature verification ───────────────── */
    function _verifyOracleSignature(bytes32 structHash, bytes calldata sig) internal view {
        if (oracle == address(0)) {
            // No oracle configured = any signature accepted (dev mode). Production
            // deployments MUST set an oracle in the constructor or via setOracle.
            return;
        }
        bytes32 digest = _hashTypedDataV4(structHash);
        address recovered = digest.recover(sig);
        if (recovered != oracle) revert WrongOracleSigner(recovered, oracle);
    }

    /* ───── Bond (ERC-5192 soulbound) ─────────────────────────────── */
    /// @notice Bind a token to its holder. Only the current owner may bind, and it is one-way.
    ///         A MINTER_ROLE holder (the Agency, or the OVERLORD minting from the factory) binds ON
    ///         DELIVERY: the token makes exactly one more move, to its recipient, and locks there.
    ///         Any other holder binds the token to themselves, now.
    function bind(uint256 tokenId) external whenNotPaused {
        if (_ownerOf(tokenId) != msg.sender) revert NotAuthorized(msg.sender);
        if (_bond[tokenId] != 0) revert AlreadyBound(tokenId);
        if (hasRole(MINTER_ROLE, msg.sender)) {
            _bond[tokenId] = 1;
            emit BondDeclared(tokenId, true);
        } else {
            _bond[tokenId] = 2;
            emit BondDeclared(tokenId, false);
            emit Locked(tokenId);
        }
    }

    /// @notice ERC-5192. True once the token is soulbound, or while it has an unpaid enforced royalty.
    ///         A token bound on delivery is not locked until it arrives.
    function locked(uint256 tokenId) external view returns (bool) {
        if (_ownerOf(tokenId) == address(0)) revert TokenDoesNotExist(tokenId);
        return _bond[tokenId] == 2
            || (_royaltyTerms[tokenId].receiver != address(0) && _royaltyState[tokenId] == ROYALTY_DUE);
    }

    /// @notice 0 transferable · 1 bound on delivery · 2 locked.
    function bondOf(uint256 tokenId) external view returns (uint8) {
        return _bond[tokenId];
    }

    /* ───── dNFT (ERC-4906) ───────────────────────────────────────── */
    /// @notice The holder, or an approved operator, evolves the token's presentation metadata.
    ///         contentRoot and storageURI do not move: it is still the intelligence that was minted,
    ///         and what changes is how it presents. Soulbound tokens stay dynamic. ERC721URIStorage
    ///         emits ERC-4906 MetadataUpdate.
    function setTokenURI(uint256 tokenId, string calldata tokenURI_) external whenNotPaused {
        address tokenOwner = _ownerOf(tokenId);
        if (tokenOwner == address(0)) revert TokenDoesNotExist(tokenId);
        if (!_isAuthorized(tokenOwner, msg.sender, tokenId)) revert NotAuthorized(msg.sender);
        uint256 len = bytes(tokenURI_).length;
        if (len == 0) revert EmptyString();
        if (len > MAX_URI_LENGTH) revert StringTooLong(len);
        _setTokenURI(tokenId, tokenURI_);
    }

    /* ───── Transfer gate ─────────────────────────────────────────── */
    /// @dev Enforce that NON-mint NON-burn transfers can only happen through
    ///      transferWithSealedKey() or cloneAgent(). This is the heart of the
    ///      ERC-7857 security model.
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721)
        returns (address)
    {
        address from = _ownerOf(tokenId);
        bool isMint = (from == address(0));
        bool isBurn = (to == address(0));
        // Audit C1 (2026-11-28): a pause stops every move except a burn, so a holder can always leave. A
        // pause followed by a renounce would otherwise freeze every token, exit included, for ever.
        if (!isBurn) _requireNotPaused();
        // iNFT2: an OPEN token is exempt. The gate exists so that intelligence cannot move without
        // its key moving too; a token that seals nothing has no key to hand over, so demanding the
        // handoff would only make it untransferable while protecting nothing.
        if (!isMint && !isBurn && !_gateOpen && !openMint[tokenId]) {
            revert TransferRequiresSealedKey();
        }
        // iNFT4.1: a locked token never moves (burn excepted); a token bound on delivery makes this
        // one move and locks where it lands. Applies on every path, the sealed-key handoff included.
        bool lockOnArrival = false;
        if (!isMint && !isBurn) {
            // iNFT4.2: an enforced token moves only by spending a paid clearance or its one delivery.
            // Spent before super._update, so a safeTransfer recipient's callback finds it locked.
            if (_royaltyTerms[tokenId].receiver != address(0)) {
                if (_royaltyState[tokenId] == ROYALTY_DUE) revert RoyaltyUnpaid(tokenId);
                // Audit A6 (2026-11-28): a paid clearance is spent only by whoever paid it (a venue that pays
                // then transfers is msg.sender both times). The factory's free delivery has no payer.
                address payer = _clearedBy[tokenId];
                if (payer != address(0) && payer != msg.sender) revert NotAuthorized(msg.sender);
                delete _clearedBy[tokenId];
                delete _royaltyState[tokenId];
                lockOnArrival = true;
            }
            uint8 bond = _bond[tokenId];
            if (bond == 2) revert Soulbound(tokenId);
            if (bond == 1) {
                _bond[tokenId] = 2;
                lockOnArrival = true;
            }
        }
        if (!isMint && from != to) {
            // Audit A2/B1/A7 (2026-11-28): a new owner starts clean. Every earlier usage grant ends (epoch),
            // and the seller's listing and key-escrow pointers do not follow the token.
            unchecked { ++_ownerEpoch[tokenId]; }
            delete agenticPlaceFor[tokenId];
            delete bankonVaultFor[tokenId];
            delete bankonVaultRef[tokenId];
        }
        address prev = super._update(to, tokenId, auth);
        if (lockOnArrival) emit Locked(tokenId);
        return prev;
    }

    /* ───── Required overrides ────────────────────────────────────── */
    function tokenURI(uint256 tokenId)
        public view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public view
        override(ERC721, ERC721URIStorage, ERC2981, AccessControl)
        returns (bool)
    {
        return interfaceId == type(IERC7857).interfaceId
            || interfaceId == 0xb45a3c0e // ERC-5192 locked(uint256)
            || super.supportsInterface(interfaceId); // ERC721URIStorage answers ERC-4906 (0x49064906)
    }

    /// @notice Receive function for direct ETH funding (clone fees route via
    ///         the cloneAgent payable path; this is a fallback for treasury top-up).
    receive() external payable {
        if (treasury == address(0)) {
            // accumulate in the contract; only TREASURER_ROLE can sweep
        }
    }

    /// @notice Sweep stuck ETH to the configured treasury (operator escape hatch).
    /// @dev    iNFT4.2: royalties belong to their receivers, so only the surplus can be swept.
    function sweepEth(uint256 amount) external onlyRole(TREASURER_ROLE) {
        if (treasury == address(0)) revert TreasuryUnset();
        uint256 surplus = address(this).balance - totalRoyaltyHeld;
        if (amount > surplus) revert SweepExceedsSurplus(amount, surplus);
        // Slither arbitrary-send-eth, triaged intended (audit 2026-11-27): TREASURER_ROLE only, to the
        // role-set treasury, and only the surplus above totalRoyaltyHeld.
        emit EthSwept(treasury, amount); // before the call: checks, effects (the event), interaction
        // slither-disable-next-line arbitrary-send-eth
        (bool ok,) = treasury.call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }
}
