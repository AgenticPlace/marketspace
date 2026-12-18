// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @notice What THlNK uses of THOT v3.
interface ILinkedThot {
    function ownerOf(uint256 id) external view returns (address);
    function authorOf(uint256 id) external view returns (address);
    function payoutOf(address author) external view returns (address);
    function priceOf(uint256 id) external view returns (uint256);
    function locked(uint256 id) external view returns (bool);
    function royaltyDue(uint256 id, uint256 price) external view returns (uint256 toAuthor, uint256 toPlatform);
    function platform() external view returns (address);
    function phiFee(uint256 gasUnits) external view returns (uint256);
    function payRoyalty(uint256 id, uint256 declaredPrice) external payable;
    function buy(uint256 id, uint256 price) external payable;
    function transferFrom(address from, address to, uint256 id) external;
    function safeTransferFrom(address from, address to, uint256 id) external;
}

/// @title  THlNK: THOTs collected and linked, exchangeable as one token
/// @notice A THlNK collects up to 64 THOTs and records how they relate: in time, by cause, by likeness, by what one
///         predicts of another, or as parts of a new insight. Collecting is by reference: the THOT stays with its
///         holder. The holder of a THlNK can also put THOTs inside it, and those then change hands with it.
///
///         A THlNK is soulbound until its royalty is paid, and each paid move pays:
///         - the author of EVERY collected THOT, by that THOT's own terms, on an equal share of the price. So a THOT
///           cannot be wrapped in a THlNK and resold past its author;
///         - the curator who made the THlNK;
///         - the platform, its φ fee on the gas of the move, on top of the price, by THOT v3's rule.
///
/// @dev    No owner, role, pause or upgrade. Entries and links are only ever added. Links and their strengths are the
///         curator's statements. A buyer names the state they saw, so contents cannot be changed under a purchase.
///         As with THOT v3, percentages follow the declared price and only the fixed amounts are certain.
contract THlNK is ERC721, ReentrancyGuard {
    using Strings for uint256;
    using Strings for address;

    uint256 public constant MAX_THOTS = 64;
    uint256 public constant MAX_CURATOR_BPS = 1000;
    /// @notice The gas one paid move is priced at: this much, and this much more for each collected THOT. Sales
    ///         measure about 220,000 with three and 2,700,000 with 64, so the first digit's place comes out right.
    uint256 public constant MOVE_GAS_UNITS = 110_000;
    uint256 public constant GAS_UNITS_PER_THOT = 36_000;

    enum Relation { TEMPORAL, CAUSAL, CORRELATIVE, PREDICTIVE, COMPOSITE }

    struct Link {
        uint8 from;          // positions in the collection, counted from 0
        uint8 to;
        Relation relation;
        uint16 strengthBps;  // 0 to 10000
    }
    struct Terms {
        address curator;
        uint96 fixedWei;
        uint16 bps;
        uint40 createdAt;
    }

    ILinkedThot public immutable thot;
    uint256 public count;

    mapping(uint256 => Terms) public termsOf;
    mapping(uint256 => string) public titleOf;
    mapping(uint256 => uint256[]) private _thots;
    mapping(uint256 => Link[]) private _links;
    mapping(uint256 => mapping(uint256 => bool)) public collects;
    /// @notice Which THlNK holds a THOT inside it; 0 = none.
    mapping(uint256 => uint256) public insideOf;
    /// @notice Changes with every entry, link, deposit and removal. Name it when buying.
    mapping(uint256 => bytes32) public stateOf;
    mapping(uint256 => uint256) public priceOf;
    mapping(uint256 => address) public clearedBy;
    mapping(address => uint256) public balanceDue;

    event Created(uint256 indexed id, address indexed curator, string title);
    event Collected(uint256 indexed id, uint256 indexed thotId, uint256 position);
    event Linked(uint256 indexed id, uint256 indexed fromThot, uint256 indexed toThot, Relation relation, uint16 strengthBps);
    event PutIn(uint256 indexed id, uint256 indexed thotId);
    event TakenOut(uint256 indexed id, uint256 indexed thotId, address to);
    event Listed(uint256 indexed id, address indexed seller, uint256 price);
    event Sold(uint256 indexed id, address indexed seller, address indexed buyer, uint256 price);
    event SourcePaid(uint256 indexed id, uint256 indexed thotId, address indexed payee, uint256 amount);
    event RoyaltyPaid(uint256 indexed id, address indexed payer, uint256 price, uint256 toSources, uint256 toCurator, uint256 toPlatform);
    event Withdrawn(address indexed payee, address indexed to, uint256 amount);
    event Locked(uint256 tokenId);   // ERC-5192
    event Unlocked(uint256 tokenId); // ERC-5192

    error ZeroAddress();
    error NotHolder(address caller);
    error NotAllowed(address caller);
    error BadTitle();
    error BadLink();
    error Full(uint256 id);
    error AlreadyCollected(uint256 thotId);
    error NotInside(uint256 thotId);
    error RoyaltyTooHigh(uint256 bps);
    error RoyaltyNotPaid(uint256 id);
    error RoyaltyNotDue(uint256 id);
    error NotForSale(uint256 id);
    error StateChanged(uint256 id, bytes32 now_);
    error PriceBelowRoyalty(uint256 price, uint256 royalty);
    error PriceChanged(uint256 id, uint256 price);
    error WrongPayment(uint256 sent, uint256 due);
    error RefundFailed();
    error NothingToWithdraw();
    error WithdrawFailed();

    constructor(address thot_) ERC721("THlNK", "THLNK") {
        if (thot_ == address(0)) revert ZeroAddress();
        thot = ILinkedThot(thot_);
    }

    // ───────────────────────── collect and link ─────────────────────────

    /// @notice Make a THlNK. `fixedWei` and `bps` are the curator's royalty on each later move, for good.
    function create(address holder, string calldata title, uint96 fixedWei, uint16 bps, uint256[] calldata thotIds)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (bps > MAX_CURATOR_BPS) revert RoyaltyTooHigh(bps);
        _checkTitle(title);
        id = ++count;
        termsOf[id] = Terms(msg.sender, fixedWei, bps, uint40(block.timestamp));
        titleOf[id] = title;
        for (uint256 i; i < thotIds.length; ++i) _collect(id, thotIds[i]);
        emit Created(id, msg.sender, title);
        emit Locked(id);
        _safeMint(holder, id);
    }

    /// @notice Add THOTs by reference. They stay where they are; their authors share in every later move of this THlNK.
    function collect(uint256 id, uint256[] calldata thotIds) external {
        _requireHolder(id);
        for (uint256 i; i < thotIds.length; ++i) _collect(id, thotIds[i]);
    }

    /// @notice Record how collected THOTs relate.
    function link(uint256 id, Link[] calldata links) external {
        _requireHolder(id);
        uint256[] storage list = _thots[id];
        for (uint256 i; i < links.length; ++i) {
            Link calldata l = links[i];
            if (l.from == l.to || l.from >= list.length || l.to >= list.length || l.strengthBps > 10_000) revert BadLink();
            _links[id].push(l);
            _touch(id, keccak256(abi.encode("link", l)));
            emit Linked(id, list[l.from], list[l.to], l.relation, l.strengthBps);
        }
    }

    // ───────────────────────── THOTs held inside ─────────────────────────

    /// @notice Put your THOT inside your THlNK. Approve this contract on the THOT first. Pays the THOT's fixed
    ///         royalty and φ fee; what is sent beyond them comes back.
    ///         A bound or sealed THOT cannot go in; collect it by reference.
    function putIn(uint256 id, uint256 thotId) external payable nonReentrant {
        _requireHolder(id);
        if (thot.ownerOf(thotId) != msg.sender) revert NotAllowed(msg.sender);
        uint256 due = _payThotMove(thotId);
        thot.transferFrom(msg.sender, address(this), thotId);
        _placed(id, thotId);
        _settle(due);
    }

    /// @notice Buy a THOT at the price you saw straight into your THlNK: one move, one royalty, one φ fee.
    function buyIn(uint256 id, uint256 thotId, uint256 price) external payable nonReentrant {
        _requireHolder(id);
        (, uint256 fee) = thot.royaltyDue(thotId, price);
        uint256 due = price + fee;
        if (msg.value < due) revert WrongPayment(msg.value, due);
        thot.buy{value: due}(thotId, price);
        _placed(id, thotId);
        _settle(due);
    }

    /// @notice Take a THOT out. Pays its fixed royalty and φ fee. It stays collected by reference.
    function takeOut(uint256 id, uint256 thotId, address to) external payable nonReentrant {
        _requireHolder(id);
        if (insideOf[thotId] != id) revert NotInside(thotId);
        delete insideOf[thotId];
        _touch(id, keccak256(abi.encode("out", thotId)));
        uint256 due = _payThotMove(thotId);
        emit TakenOut(id, thotId, to);
        thot.safeTransferFrom(address(this), to, thotId);
        _settle(due);
    }

    /// @dev Only a purchase made by this contract may deliver a token here; anything else would be stuck.
    function onERC721Received(address operator, address, uint256, bytes calldata) external view returns (bytes4) {
        if (msg.sender != address(thot) || operator != address(this)) revert NotAllowed(operator);
        return this.onERC721Received.selector;
    }

    // ───────────────────────── exchange ─────────────────────────

    /// @notice What one move at `price` owes. On a sale the authors and the curator are paid out of the price, and the
    ///         platform's φ fee is on top of it.
    function royaltyDue(uint256 id, uint256 price) public view returns (uint256 toSources, uint256 toCurator, uint256 toPlatform) {
        _requireOwned(id);
        uint256[] storage list = _thots[id];
        uint256 n = list.length;
        for (uint256 i; i < n; ++i) toSources += _sourceDue(list[i], price / n);
        Terms storage t = termsOf[id];
        toCurator = _larger(t.fixedWei, (price * t.bps) / 10_000);
        toPlatform = thot.phiFee(MOVE_GAS_UNITS + n * GAS_UNITS_PER_THOT);
    }

    /// @notice Offer it at a price; 0 withdraws the offer.
    function setPrice(uint256 id, uint256 price) external {
        _requireHolder(id);
        if (price != 0) {
            (uint256 toSources, uint256 toCurator,) = royaltyDue(id, price);
            if (toSources + toCurator > price) revert PriceBelowRoyalty(price, toSources + toCurator);
        }
        priceOf[id] = price;
        emit Listed(id, msg.sender, price);
    }

    /// @notice Buy with the contents and at the price you saw: pass `stateOf(id)` and `priceOf(id)` as you read them, and
    ///         send the φ fee with the price. What is sent beyond both comes back.
    function buy(uint256 id, bytes32 state, uint256 price) external payable nonReentrant {
        address seller = _requireOwned(id);
        if (priceOf[id] == 0) revert NotForSale(id);
        if (priceOf[id] != price) revert PriceChanged(id, priceOf[id]);
        if (stateOf[id] != state) revert StateChanged(id, stateOf[id]);
        if (msg.sender == seller) revert NotAllowed(msg.sender);
        (uint256 royalty, uint256 fee) = _credit(id, price);
        if (royalty > price) revert PriceBelowRoyalty(price, royalty);
        balanceDue[seller] += price - royalty;
        _clear(id);
        _safeTransfer(seller, msg.sender, id);
        emit Sold(id, seller, msg.sender, price);
        _settle(price + fee);
    }

    /// @notice Pay the royalties and the φ fee and open one move, usable only by whoever paid. The holder or an operator.
    function payRoyalty(uint256 id, uint256 declaredPrice) external payable nonReentrant {
        if (!_isAuthorized(_requireOwned(id), msg.sender, id)) revert NotAllowed(msg.sender);
        if (clearedBy[id] == msg.sender) revert RoyaltyNotDue(id);
        (uint256 royalty, uint256 fee) = _credit(id, declaredPrice);
        _clear(id);
        _settle(royalty + fee);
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

    function thotsOf(uint256 id) external view returns (uint256[] memory) { return _thots[id]; }
    function linkCount(uint256 id) external view returns (uint256) { return _links[id].length; }
    function linkAt(uint256 id, uint256 i) external view returns (Link memory) { return _links[id][i]; }
    /// @notice For THOTRails, which rents and shares access: the curator is the author of a THlNK.
    function authorOf(uint256 id) external view returns (address) { _requireOwned(id); return termsOf[id].curator; }
    /// @notice How many of its THOTs are inside and would move with it.
    function heldCount(uint256 id) public view returns (uint256 n) {
        uint256[] storage list = _thots[id];
        for (uint256 i; i < list.length; ++i) if (insideOf[list[i]] == id) ++n;
    }
    /// @notice ERC-5192: true until a move has been paid for.
    function locked(uint256 id) external view returns (bool) { _requireOwned(id); return clearedBy[id] == address(0); }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return string.concat(
            'data:application/json;utf8,{"name":"', titleOf[id], '","curator":"', termsOf[id].curator.toHexString(),
            '","thots":', _thots[id].length.toString(), ',"inside":', heldCount(id).toString(), ',"links":',
            _links[id].length.toString(), ',"state":"', uint256(stateOf[id]).toHexString(32), '"}'
        );
    }

    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return interfaceId == 0xb45a3c0e /* ERC-5192 */ || super.supportsInterface(interfaceId);
    }

    // ───────────────────────── internals ─────────────────────────

    function _update(address to, uint256 id, address auth) internal override returns (address from) {
        from = _ownerOf(id);
        if (from != address(0)) {
            if (to == address(this)) revert NotAllowed(to);
            if (clearedBy[id] != msg.sender) revert RoyaltyNotPaid(id);
            delete clearedBy[id];
            delete priceOf[id];
            emit Locked(id);
        }
        return super._update(to, id, auth);
    }

    function _collect(uint256 id, uint256 thotId) private {
        uint256[] storage list = _thots[id];
        if (list.length == MAX_THOTS) revert Full(id);
        if (collects[id][thotId]) revert AlreadyCollected(thotId);
        thot.ownerOf(thotId); // reverts when there is no such THOT
        collects[id][thotId] = true;
        list.push(thotId);
        _touch(id, keccak256(abi.encode("thot", thotId)));
        emit Collected(id, thotId, list.length - 1);
    }

    function _placed(uint256 id, uint256 thotId) private {
        if (!collects[id][thotId]) _collect(id, thotId);
        insideOf[thotId] = id;
        _touch(id, keccak256(abi.encode("in", thotId)));
        emit PutIn(id, thotId);
    }

    /// @dev A locked THOT's fixed royalty and φ fee, exactly; an open THOT moves for nothing.
    function _payThotMove(uint256 thotId) private returns (uint256 due) {
        if (!thot.locked(thotId)) return 0;
        (uint256 a, uint256 p) = thot.royaltyDue(thotId, 0);
        due = a + p;
        if (msg.value < due) revert WrongPayment(msg.value, due);
        thot.payRoyalty{value: due}(thotId, 0);
    }

    /// @dev Enough was sent, and the rest goes back. Last, after every effect.
    function _settle(uint256 due) private {
        if (msg.value < due) revert WrongPayment(msg.value, due);
        if (msg.value == due) return;
        (bool ok,) = msg.sender.call{value: msg.value - due}("");
        if (!ok) revert RefundFailed();
    }

    function _credit(uint256 id, uint256 price) private returns (uint256 royalty, uint256 fee) {
        (uint256 toSources, uint256 toCurator, uint256 toPlatform) = royaltyDue(id, price);
        uint256[] storage list = _thots[id];
        uint256 n = list.length;
        for (uint256 i; i < n; ++i) {
            uint256 amount = _sourceDue(list[i], price / n);
            if (amount == 0) continue;
            address payee = _payee(thot.authorOf(list[i]));
            balanceDue[payee] += amount;
            emit SourcePaid(id, list[i], payee, amount);
        }
        balanceDue[_payee(termsOf[id].curator)] += toCurator;
        balanceDue[thot.platform()] += toPlatform;
        emit RoyaltyPaid(id, msg.sender, price, toSources, toCurator, toPlatform);
        return (toSources + toCurator, toPlatform);
    }

    function _sourceDue(uint256 thotId, uint256 share) private view returns (uint256 toAuthor) { (toAuthor,) = thot.royaltyDue(thotId, share); }

    /// @dev One payout address for an author's THOTs and THlNKs: the one named in THOT v3.
    function _payee(address author) private view returns (address) {
        address p = thot.payoutOf(author);
        return p == address(0) ? author : p;
    }

    function _touch(uint256 id, bytes32 change) private { stateOf[id] = keccak256(abi.encode(stateOf[id], change)); }
    function _clear(uint256 id) private { clearedBy[id] = msg.sender; emit Unlocked(id); }
    function _larger(uint256 a, uint256 b) private pure returns (uint256) { return a > b ? a : b; }
    function _requireHolder(uint256 id) private view { if (_requireOwned(id) != msg.sender) revert NotHolder(msg.sender); }

    /// @dev The title goes into JSON as it is: no quote, backslash or control byte.
    function _checkTitle(string calldata title) private pure {
        bytes calldata b = bytes(title);
        if (b.length == 0 || b.length > 128) revert BadTitle();
        for (uint256 i; i < b.length; ++i) if (b[i] < 0x20 || b[i] == '"' || b[i] == "\\" || b[i] == 0x7f) revert BadTitle();
    }
}
