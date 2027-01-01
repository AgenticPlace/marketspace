// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Fee} from "./Fee.sol";

/// @title  THOT v3: Transferable Hyper-Optimized Tensor
/// @notice A THOT is a reference for data: the hash of the bytes, where they live, what produced them and what they
///         descend from. v3 keeps that core from v2 and adds:
///         - the array: up to four axes and an element type. THOT8 is [8], THOT64 [8,8], THOT512 [8,8,8];
///         - the embedding: an optional vector root and the id of the model that made it;
///         - royalty by default: a THOT stays locked until its royalty is paid, and paying buys one move;
///         - a guard: a THOT can name, for good, the one contract that may move it. An encrypted THOT names THOTSeal;
///         - locators that can be added and never removed, so data can gain a home without losing one.
///
/// @dev    What the chain proves: who anchored what, when, on which terms, and that a ROYAL token did not move
///         without its royalty. What it does not prove: that the bytes have the stated array, model or vector root,
///         or that a recorded Arweave transaction holds them. A reader checks the bytes against `hash`.
///         The author's percentage follows the price the payer declares, so their fixed royalty is the only certain floor.
///         The platform takes no part of the price. It charges the φ fee on the gas of a paid move, on top: see `phiFee`.
///         The admin can name pillars and attesters and move the platform's payee. It cannot move, change or stop a
///         THOT, or change the fee rule, and it can renounce.
contract THOT_v3 is ERC721, AccessControl, ReentrancyGuard {
    using Strings for uint256;
    using Strings for address;

    bytes32 public constant PILLAR_ROLE = keccak256("PILLAR_ROLE");
    bytes32 public constant ATTESTER_ROLE = keccak256("ATTESTER_ROLE");
    uint256 public constant MAX_URI_LENGTH = 2048;
    /// @notice The author's percentage never passes this.
    uint256 public constant MAX_ROYALTY_BPS = 2500;
    /// @notice The gas one paid move is priced at: a sale measures about 115,000 to 136,000.
    uint256 public constant MOVE_GAS_UNITS = 120_000;

    enum Kind { DATASET, CHECKPOINT, INFT_DESCRIPTOR, RUN_MANIFEST }
    enum Permanence { REFERENCED, COMMITTED, STORED, ATTESTED }
    /// @notice ROYAL: locked until the royalty is paid. OPEN: moves freely. BOUND: never moves.
    enum Policy { ROYAL, OPEN, BOUND }
    enum Element { NONE, F32, F16, BF16, I8, TERNARY }

    struct Anchor {
        bytes32 hash;        // sha256 of the bytes: the identity
        Kind kind;
        Policy policy;
        Element element;     // NONE when the bytes are not an array
        uint32[4] shape;     // outermost axis first, unused axes zero; the last used axis is a multiple of 8
        bytes32 vectorRoot;  // commitment to an embedding of the bytes, or 0
        bytes32 modelId;     // hash of the embedding model's name; set exactly when vectorRoot is
        uint256 parentId;    // the THOT this descends from, or 0
        uint256 runId;       // the run manifest that produced it, or 0
        bytes32 provenance;  // an inference or training attestation, or 0
        address node;        // who computed it, or 0
        uint96 fixedWei;     // the author's royalty: at least this much per move
        uint16 bps;          // and this share of the price when that is more
        address guard;       // the only contract that may move it (THOTSeal for an encrypted THOT), or 0
        string locator;      // the first home of the bytes; may be empty
    }

    struct Reference {
        bytes32 hash;
        Kind kind;
        Policy policy;
        Element element;
        uint32[4] shape;
        bytes32 vectorRoot;
        bytes32 modelId;
        uint256 parentId;
        uint256 runId;
        bytes32 provenance;
        address node;
        address author;
        address guard;
        address pillar;      // who sent the anchor: the author, or a pillar for them
        uint40 timestamp;
        uint96 fixedWei;
        uint16 bps;
    }

    struct Evidence {
        bytes32 commitTx;    // claimed: the commitment is on Arweave
        bytes32 dataTx;      // claimed: the bytes are on Arweave
        bytes32 attestation; // an attester checked it
        address commitBy;
        address dataBy;
        address attester;
    }

    /// @notice Below this gas price the φ fee is priced at it, so the fee is never nothing. Set per chain, for good.
    uint256 public immutable GAS_PRICE_FLOOR;
    /// @notice Who the φ fee is owed to: bankon.eth.
    address public platform;

    mapping(uint256 => Reference) private _refs;
    mapping(uint256 => Evidence) private _evidence;
    mapping(uint256 => string[]) private _locators;
    /// @notice hash => the first THOT that anchored it. A lookup aid, not a claim of authorship.
    mapping(bytes32 => uint256) public hashIndex;
    /// @notice What a holder asks for a THOT; 0 = not for sale. Cleared by every move.
    mapping(uint256 => uint256) public priceOf;
    /// @notice Who paid for the one move now open; only they can make it.
    mapping(uint256 => address) public clearedBy;
    /// @notice Where an author's royalties go, when not to the author.
    mapping(address => address) public payoutOf;
    mapping(address => uint256) public balanceDue;

    event ThotAnchored(uint256 indexed tokenId, address indexed author, bytes32 indexed hash, address holder, address pillar, Kind kind, Policy policy);
    event LocatorAdded(uint256 indexed tokenId, uint256 index, string locator, address by);
    event PermanenceRaised(uint256 indexed tokenId, Permanence permanence, bytes32 evidence, address by);
    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);
    event RoyaltyPaid(uint256 indexed tokenId, address indexed payer, uint256 price, uint256 toAuthor, uint256 toPlatform);
    event PayoutSet(address indexed author, address payout);
    event PlatformSet(address indexed platform);
    event Withdrawn(address indexed payee, address indexed to, uint256 amount);
    event Locked(uint256 tokenId);   // ERC-5192
    event Unlocked(uint256 tokenId); // ERC-5192

    error ZeroBytes32();
    error ZeroAddress();
    error AlreadyAnchored(uint256 tokenId);
    error UnknownThot(uint256 tokenId);
    error ZeroFloor();
    error RunIsNotAManifest(uint256 runId);
    error BadLocator();
    error BadShape();
    error BadEmbedding();
    error RoyaltyTooHigh(uint256 bps);
    error Bound(uint256 tokenId);
    error RoyaltyNotPaid(uint256 tokenId);
    error RoyaltyNotDue(uint256 tokenId);
    error NotAllowed(address caller);
    error Guarded(uint256 tokenId, address guard);
    error AlreadyRecorded(uint256 tokenId);
    error NothingAnchoredYet(uint256 tokenId);
    error NotForSale(uint256 tokenId);
    error PriceBelowRoyalty(uint256 price, uint256 royalty);
    error PriceChanged(uint256 tokenId, uint256 price);
    error WrongPayment(uint256 sent, uint256 due);
    error RefundFailed();
    error NothingToWithdraw();
    error WithdrawFailed();

    constructor(string memory name_, string memory symbol_, address admin, address platform_, uint256 gasPriceFloor_)
        ERC721(name_, symbol_)
    {
        if (admin == address(0) || platform_ == address(0)) revert ZeroAddress();
        if (gasPriceFloor_ == 0) revert ZeroFloor();
        platform = platform_;
        GAS_PRICE_FLOOR = gasPriceFloor_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        emit PlatformSet(platform_);
    }

    // ───────────────────────── anchor ─────────────────────────

    /// @notice Anchor your own THOT and mint it to `holder`, for example an agent's account.
    function anchor(address holder, Anchor calldata a) external nonReentrant returns (uint256) {
        return _anchor(msg.sender, holder, a);
    }

    /// @notice A pillar, named by the admin, anchors for an author.
    function commit(address author, address holder, Anchor calldata a) external nonReentrant onlyRole(PILLAR_ROLE) returns (uint256) {
        if (author == address(0)) revert ZeroAddress();
        return _anchor(author, holder, a);
    }

    /// @notice The id an anchor gets. It includes the sender, so a pillar can never take an author's own id.
    function idOf(address author, address sender, bytes32 hash, bytes32 provenance, bytes32 vectorRoot, bytes32 modelId)
        public
        pure
        returns (uint256)
    {
        return uint256(keccak256(abi.encode(author, sender, hash, provenance, vectorRoot, modelId)));
    }

    function _anchor(address author, address holder, Anchor calldata a) private returns (uint256 id) {
        if (a.hash == bytes32(0)) revert ZeroBytes32();
        if ((a.vectorRoot == bytes32(0)) != (a.modelId == bytes32(0))) revert BadEmbedding();
        if (a.bps > MAX_ROYALTY_BPS) revert RoyaltyTooHigh(a.bps);
        _checkShape(a.element, a.shape);
        id = idOf(author, msg.sender, a.hash, a.provenance, a.vectorRoot, a.modelId);
        if (_ownerOf(id) != address(0)) revert AlreadyAnchored(id);
        if (a.parentId != 0 && _ownerOf(a.parentId) == address(0)) revert UnknownThot(a.parentId);
        if (a.runId != 0) {
            if (_ownerOf(a.runId) == address(0)) revert UnknownThot(a.runId);
            if (_refs[a.runId].kind != Kind.RUN_MANIFEST) revert RunIsNotAManifest(a.runId);
        }

        Reference storage r = _refs[id];
        r.hash = a.hash;
        r.kind = a.kind;
        r.policy = a.policy;
        r.element = a.element;
        r.shape = a.shape;
        r.vectorRoot = a.vectorRoot;
        r.modelId = a.modelId;
        r.parentId = a.parentId;
        r.runId = a.runId;
        r.provenance = a.provenance;
        r.node = a.node;
        r.guard = a.guard;
        r.author = author;
        r.pillar = msg.sender;
        r.timestamp = uint40(block.timestamp);
        r.fixedWei = a.fixedWei;
        r.bps = a.bps;
        if (hashIndex[a.hash] == 0) hashIndex[a.hash] = id;

        emit ThotAnchored(id, author, a.hash, holder, msg.sender, a.kind, a.policy);
        if (bytes(a.locator).length != 0) _addLocator(id, a.locator);
        if (a.policy != Policy.OPEN) emit Locked(id);
        _safeMint(holder, id);
    }

    // ───────────────────────── where the bytes live ─────────────────────────

    /// @notice Add a home for the bytes. The holder or the author. The hash decides whether what is found there is the THOT.
    function addLocator(uint256 id, string calldata locator) external {
        if (msg.sender != _requireThot(id) && msg.sender != _refs[id].author) revert NotAllowed(msg.sender);
        if (bytes(locator).length == 0) revert BadLocator();
        _addLocator(id, locator);
    }

    /// @notice The holder claims that the commitment is on Arweave. Set once.
    function recordCommit(uint256 id, bytes32 commitTx) external {
        _requireHolderOrPillar(id);
        if (commitTx == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[id];
        if (e.commitTx != bytes32(0)) revert AlreadyRecorded(id);
        (e.commitTx, e.commitBy) = (commitTx, msg.sender);
        emit PermanenceRaised(id, permanenceOf(id), commitTx, msg.sender);
    }

    /// @notice The holder claims that the bytes are on Arweave. Set once.
    function recordStorage(uint256 id, bytes32 dataTx) external {
        _requireHolderOrPillar(id);
        if (dataTx == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[id];
        if (e.dataTx != bytes32(0)) revert AlreadyRecorded(id);
        (e.dataTx, e.dataBy) = (dataTx, msg.sender);
        emit PermanenceRaised(id, permanenceOf(id), dataTx, msg.sender);
    }

    /// @notice An attester checked the claims.
    function recordAttestation(uint256 id, bytes32 attestation) external onlyRole(ATTESTER_ROLE) {
        _requireThot(id);
        if (attestation == bytes32(0)) revert ZeroBytes32();
        Evidence storage e = _evidence[id];
        if (e.commitTx == bytes32(0) && e.dataTx == bytes32(0)) revert NothingAnchoredYet(id);
        if (e.attestation != bytes32(0)) revert AlreadyRecorded(id);
        (e.attestation, e.attester) = (attestation, msg.sender);
        emit PermanenceRaised(id, Permanence.ATTESTED, attestation, msg.sender);
    }

    // ───────────────────────── royalty ─────────────────────────

    /// @notice The φ fee on `gasUnits` of gas at this transaction's gas price. φ's digits start one decimal place after
    ///         the first digit of the gas cost: 0.001 of gas adds 0.000161803398874989, so 0.001161803398874989 in all.
    /// @dev    In a read that names no gas price it answers for the floor. Name the most the transaction may pay per
    ///         gas to get the most it can be charged; what is not used comes back.
    function phiFee(uint256 gasUnits) public view returns (uint256) {
        return Fee.goldenFee(gasUnits * _larger(tx.gasprice, GAS_PRICE_FLOOR));
    }

    /// @notice What one move at `price` owes: the author the larger of their fixed amount and percentage, out of the
    ///         price when it is a sale, and the platform its φ fee, always on top.
    function royaltyDue(uint256 id, uint256 price) public view returns (uint256 toAuthor, uint256 toPlatform) {
        _requireThot(id);
        Reference storage r = _refs[id];
        toAuthor = _larger(r.fixedWei, (price * r.bps) / 10_000);
        toPlatform = phiFee(MOVE_GAS_UNITS);
    }

    /// @notice Offer a ROYAL or OPEN THOT at a price; 0 withdraws the offer. Holder only.
    function setPrice(uint256 id, uint256 price) external {
        if (msg.sender != _requireThot(id)) revert NotAllowed(msg.sender);
        if (_refs[id].policy == Policy.BOUND) revert Bound(id);
        if (_refs[id].guard != address(0)) revert Guarded(id, _refs[id].guard);
        if (price != 0) {
            (uint256 toAuthor,) = royaltyDue(id, price);
            if (toAuthor > price) revert PriceBelowRoyalty(price, toAuthor);
        }
        priceOf[id] = price;
        emit Listed(id, msg.sender, price);
    }

    /// @notice Buy at the price you saw, and send the φ fee with it. Royalty, proceeds and transfer happen together;
    ///         payees withdraw, and what you sent beyond the price and the fee comes back.
    function buy(uint256 id, uint256 price) external payable nonReentrant {
        address seller = _requireThot(id);
        if (priceOf[id] == 0) revert NotForSale(id);
        if (priceOf[id] != price) revert PriceChanged(id, priceOf[id]);
        if (msg.sender == seller) revert NotAllowed(msg.sender);
        (uint256 toAuthor, uint256 toPlatform) = _credit(id, price);
        balanceDue[seller] += price - toAuthor;
        if (_refs[id].policy == Policy.ROYAL) _clear(id);
        _safeTransfer(seller, msg.sender, id);
        emit Sold(id, seller, msg.sender, price);
        _settle(price + toPlatform);
    }

    /// @notice Pay the royalty and the φ fee on a ROYAL THOT and open one move, for a gift, another venue or another wallet.
    ///         The holder or an operator; only whoever pays can make the move. Anything sent beyond what is due comes back.
    function payRoyalty(uint256 id, uint256 declaredPrice) external payable nonReentrant {
        address holder = _requireThot(id);
        if (!_isAuthorized(holder, msg.sender, id)) revert NotAllowed(msg.sender);
        address guard = _refs[id].guard;
        if (guard != address(0) && msg.sender != guard) revert Guarded(id, guard); // nobody else could use the move
        if (_refs[id].policy != Policy.ROYAL || clearedBy[id] == msg.sender) revert RoyaltyNotDue(id);
        (uint256 toAuthor, uint256 toPlatform) = _credit(id, declaredPrice);
        _clear(id);
        _settle(toAuthor + toPlatform);
    }

    function setPayout(address payout) external {
        payoutOf[msg.sender] = payout;
        emit PayoutSet(msg.sender, payout);
    }

    function setPlatform(address platform_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (platform_ == address(0)) revert ZeroAddress();
        platform = platform_;
        emit PlatformSet(platform_);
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

    // ───────────────────────── reads ─────────────────────────

    function referenceOf(uint256 id) external view returns (Reference memory) { _requireThot(id); return _refs[id]; }
    function evidenceOf(uint256 id) external view returns (Evidence memory) { return _evidence[id]; }
    /// @notice The identity, as iNFTEvolution and iNFTAttributes read it.
    function rootOf(uint256 id) external view returns (bytes32) { _requireThot(id); return _refs[id].hash; }
    function authorOf(uint256 id) external view returns (address) { _requireThot(id); return _refs[id].author; }
    function isBound(uint256 id) external view returns (bool) { return _refs[id].policy == Policy.BOUND; }
    function locatorCount(uint256 id) external view returns (uint256) { return _locators[id].length; }
    function locatorAt(uint256 id, uint256 i) external view returns (string memory) { return _locators[id][i]; }

    /// @notice How many values the array holds; 0 when it is not an array.
    function cellsOf(uint256 id) external view returns (uint256 cells) {
        _requireThot(id);
        uint32[4] memory s = _refs[id].shape;
        if (s[0] == 0) return 0;
        cells = 1;
        for (uint256 i; i < 4 && s[i] != 0; ++i) cells *= s[i];
    }

    function permanenceOf(uint256 id) public view returns (Permanence) {
        Evidence storage e = _evidence[id];
        if (e.attestation != bytes32(0)) return Permanence.ATTESTED;
        if (e.dataTx != bytes32(0)) return Permanence.STORED;
        if (e.commitTx != bytes32(0)) return Permanence.COMMITTED;
        return Permanence.REFERENCED;
    }

    /// @notice ERC-5192: true while the THOT cannot move.
    function locked(uint256 id) external view returns (bool) {
        _requireThot(id);
        Policy p = _refs[id].policy;
        return p == Policy.BOUND || (p == Policy.ROYAL && clearedBy[id] == address(0));
    }

    /// @notice ERC-2981, for venues that ask. A ROYAL THOT answers 0: it collects its own, and must not be charged twice.
    function royaltyInfo(uint256 id, uint256 price) external view returns (address, uint256) {
        _requireThot(id);
        Reference storage r = _refs[id];
        return (_payee(r.author), r.policy == Policy.OPEN ? (price * r.bps) / 10_000 : 0);
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireThot(id);
        Reference storage r = _refs[id];
        string[4] memory kinds = ["dataset", "checkpoint", "inft-descriptor", "run-manifest"];
        string[3] memory policies = ["royal", "open", "bound"];
        string[6] memory elements = ["none", "f32", "f16", "bf16", "i8", "ternary"];
        string[4] memory rungs = ["referenced", "committed", "stored", "attested"];
        string memory head = string.concat(
            'data:application/json;utf8,{"name":"thot:', uint256(r.hash).toHexString(32),
            '","kind":"', kinds[uint256(r.kind)], '","policy":"', policies[uint256(r.policy)],
            '","element":"', elements[uint256(r.element)], '","shape":[', _shapeText(r.shape)
        );
        string memory made = string.concat(
            '],"author":"', r.author.toHexString(), '","model":"', uint256(r.modelId).toHexString(32),
            '","parent":"', r.parentId.toHexString(), '","run":"', r.runId.toHexString()
        );
        uint256 n = _locators[id].length;
        return string.concat(head, made,
            '","permanence":"', rungs[uint256(permanenceOf(id))],
            '","locator":"', n == 0 ? "" : _locators[id][n - 1], '"}');
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return interfaceId == 0xb45a3c0e /* ERC-5192 */ || interfaceId == 0x2a55205a /* ERC-2981 */ || super.supportsInterface(interfaceId);
    }

    // ───────────────────────── internals ─────────────────────────

    /// @dev Every transfer passes here. A move spends the clearance and the offer before any callback.
    function _update(address to, uint256 id, address auth) internal override returns (address from) {
        from = _ownerOf(id);
        if (from != address(0)) {
            Policy p = _refs[id].policy;
            if (p == Policy.BOUND) revert Bound(id);
            address guard = _refs[id].guard;
            if (guard != address(0) && msg.sender != guard) revert Guarded(id, guard);
            if (p == Policy.ROYAL) {
                if (clearedBy[id] != msg.sender) revert RoyaltyNotPaid(id);
                delete clearedBy[id];
                emit Locked(id);
            }
            delete priceOf[id];
        }
        return super._update(to, id, auth);
    }

    function _clear(uint256 id) private { clearedBy[id] = msg.sender; emit Unlocked(id); }

    /// @dev Enough was sent, and the rest goes back. Last, after every effect.
    function _settle(uint256 due) private {
        if (msg.value < due) revert WrongPayment(msg.value, due);
        if (msg.value == due) return;
        (bool ok,) = msg.sender.call{value: msg.value - due}("");
        if (!ok) revert RefundFailed();
    }

    function _credit(uint256 id, uint256 price) private returns (uint256 toAuthor, uint256 toPlatform) {
        (toAuthor, toPlatform) = royaltyDue(id, price);
        balanceDue[_payee(_refs[id].author)] += toAuthor;
        balanceDue[platform] += toPlatform;
        emit RoyaltyPaid(id, msg.sender, price, toAuthor, toPlatform);
    }

    function _payee(address author) private view returns (address) {
        address p = payoutOf[author];
        return p == address(0) ? author : p;
    }

    function _larger(uint256 a, uint256 b) private pure returns (uint256) { return a > b ? a : b; }

    function _requireThot(uint256 id) private view returns (address holder) {
        holder = _ownerOf(id);
        if (holder == address(0)) revert UnknownThot(id);
    }

    function _requireHolderOrPillar(uint256 id) private view {
        if (msg.sender != _requireThot(id) && !hasRole(PILLAR_ROLE, msg.sender)) revert NotAllowed(msg.sender);
    }

    /// @dev No gaps between axes, and the innermost is built from THOT8.
    function _checkShape(Element element, uint32[4] calldata s) private pure {
        uint256 used;
        while (used < 4 && s[used] != 0) ++used;
        for (uint256 i = used; i < 4; ++i) if (s[i] != 0) revert BadShape();
        if ((used == 0) != (element == Element.NONE)) revert BadShape();
        if (used != 0 && s[used - 1] % 8 != 0) revert BadShape();
    }

    function _shapeText(uint32[4] memory s) private pure returns (string memory out) {
        for (uint256 i; i < 4 && s[i] != 0; ++i) out = string.concat(out, i == 0 ? "" : ",", uint256(s[i]).toString());
    }

    /// @dev A locator goes into JSON as it is, so it may hold no quote, backslash or control byte.
    function _addLocator(uint256 id, string calldata locator) private {
        bytes calldata b = bytes(locator);
        if (b.length > MAX_URI_LENGTH) revert BadLocator();
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (c < 0x20 || c == '"' || c == "\\" || c == 0x7f) revert BadLocator();
        }
        _locators[id].push(locator);
        emit LocatorAdded(id, _locators[id].length - 1, locator, msg.sender);
    }
}
