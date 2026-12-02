// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The THOT_v2 surface the rails use.
interface ITHOTForRails {
    function ownerOf(uint256 tokenId) external view returns (address);
    function authorOf(uint256 tokenId) external view returns (address);
    function isBound(uint256 tokenId) external view returns (bool);
    function getApproved(uint256 tokenId) external view returns (address);
    function isApprovedForAll(address owner, address operator) external view returns (bool);
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
}

/// @title  THOTRails — knowledge is owned, sold, shared and rented
/// @notice THOT is the reference; these are the rails it moves on, kept outside THOT so THOT stays exactly
///         what it is. Four rights over one THOT:
///         - **Own**: hold the THOT token (THOT_v2).
///         - **Sell**: the owner lists at a price; a buyer pays; the author's royalty and the seller's share are
///           credited and withdrawn (pull). Bound THOT cannot be sold.
///         - **Share**: the owner grants any number of addresses access until a time.
///         - **Rent**: the owner names a renter, or sets terms and anyone rents for whole days.
///         `hasAccess(tokenId, who)` answers the one question a storage gateway asks before releasing the bytes
///         or their decryption key: the owner, the current renter, or an unexpired grant.
///
///         Every grant, rental, listing and term belongs to the owner who made it. When the THOT changes hands,
///         all of them lapse at once, without anything being cleared: the new owner starts clean.
///
/// @dev    Ownerless and immutable. No protocol fee (whether a φ fee applies to knowledge trades is open:
///         OVERLORDiNFTtodo.md §5). Selling needs the owner's approval of this contract on THOT_v2.
contract THOTRails is ReentrancyGuard {
    struct Rental {
        address user;
        uint64 expires;
        address owner;     // the owner who granted it; the rental lapses if the THOT changes hands
    }

    struct Terms {
        address owner;
        uint128 pricePerDay;
        uint32 maxDays;
    }

    uint96 public constant MAX_ROYALTY_BPS = 1000; // 10%

    ITHOTForRails public immutable thot;

    // tokenId => granting owner => grantee => expiry
    mapping(uint256 => mapping(address => mapping(address => uint64))) private _grants;
    mapping(uint256 => Rental) private _rentals;
    mapping(uint256 => Terms) private _terms;
    // tokenId => listing owner => price (0 = not listed)
    mapping(uint256 => mapping(address => uint256)) private _prices;
    // tokenId => royalty, set once by the author
    mapping(uint256 => uint96) public royaltyBps;
    mapping(uint256 => bool) public royaltySet;
    mapping(address => uint256) public proceeds;

    event AccessGranted(uint256 indexed tokenId, address indexed owner, address indexed grantee, uint64 expires);
    event UserSet(uint256 indexed tokenId, address indexed owner, address indexed user, uint64 expires, uint256 paid);
    event TermsSet(uint256 indexed tokenId, address indexed owner, uint128 pricePerDay, uint32 maxDays);
    event Listed(uint256 indexed tokenId, address indexed owner, uint256 price);
    event Sold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price, uint256 royalty);
    event RoyaltySet(uint256 indexed tokenId, address indexed author, uint96 bps);
    event Withdrawn(address indexed to, uint256 amount);

    error ZeroAddress();
    error NotOwnerOrApproved(address caller);
    error NotAuthor(address caller);
    error RoyaltyAlreadySet(uint256 tokenId);
    error RoyaltyTooHigh(uint96 bps);
    error BoundThot(uint256 tokenId);
    error NotForRent(uint256 tokenId);
    error AlreadyRented(uint256 tokenId, address user);
    error BadDays(uint256 numDays);
    error WrongPayment(uint256 sent, uint256 due);
    error NotForSale(uint256 tokenId);
    error NothingToWithdraw();
    error WithdrawFailed();

    constructor(address thot_) {
        if (thot_ == address(0)) revert ZeroAddress();
        thot = ITHOTForRails(thot_);
    }

    // ───────────────────────── share ─────────────────────────

    /// @notice Share a THOT with `grantee` until `expires` (0 revokes).
    function grantAccess(uint256 tokenId, address grantee, uint64 expires) external {
        address holder = _requireOwnerOrApproved(tokenId);
        if (grantee == address(0)) revert ZeroAddress();
        _grants[tokenId][holder][grantee] = expires;
        emit AccessGranted(tokenId, holder, grantee, expires);
    }

    // ───────────────────────── rent ─────────────────────────

    /// @notice The owner names a renter directly (no payment through the rails). `user` 0 ends the rental.
    function setUser(uint256 tokenId, address user, uint64 expires) external {
        address holder = _requireOwnerOrApproved(tokenId);
        _rentals[tokenId] = Rental(user, expires, holder);
        emit UserSet(tokenId, holder, user, expires, 0);
    }

    /// @notice The owner offers the THOT for rent (pricePerDay 0 or maxDays 0 withdraws the offer).
    function setTerms(uint256 tokenId, uint128 pricePerDay, uint32 maxDays) external {
        address holder = _requireOwnerOrApproved(tokenId);
        _terms[tokenId] = Terms(holder, pricePerDay, maxDays);
        emit TermsSet(tokenId, holder, pricePerDay, maxDays);
    }

    /// @notice Rent on the owner's terms, for whole days. The payment is credited to the owner.
    function rent(uint256 tokenId, uint256 numDays) external payable nonReentrant {
        address holder = thot.ownerOf(tokenId);
        Terms memory t = _terms[tokenId];
        if (t.owner != holder || t.pricePerDay == 0 || t.maxDays == 0) revert NotForRent(tokenId);
        address current = userOf(tokenId);
        if (current != address(0)) revert AlreadyRented(tokenId, current);
        if (numDays == 0 || numDays > t.maxDays) revert BadDays(numDays);
        uint256 due = uint256(t.pricePerDay) * numDays;
        if (msg.value != due) revert WrongPayment(msg.value, due);
        uint64 expires = uint64(block.timestamp + numDays * 1 days);
        _rentals[tokenId] = Rental(msg.sender, expires, holder);
        proceeds[holder] += due;
        emit UserSet(tokenId, holder, msg.sender, expires, due);
    }

    /// @notice The current renter, if the rental is live and was granted by the current owner.
    function userOf(uint256 tokenId) public view returns (address) {
        Rental memory r = _rentals[tokenId];
        if (r.expires <= block.timestamp || r.owner != thot.ownerOf(tokenId)) return address(0);
        return r.user;
    }

    function terms(uint256 tokenId) external view returns (uint128 pricePerDay, uint32 maxDays) {
        Terms memory t = _terms[tokenId];
        if (t.owner != thot.ownerOf(tokenId)) return (0, 0);
        return (t.pricePerDay, t.maxDays);
    }

    // ───────────────────────── sell ─────────────────────────

    /// @notice The author sets their royalty on every sale through the rails, once.
    function setRoyalty(uint256 tokenId, uint96 bps) external {
        if (msg.sender != thot.authorOf(tokenId)) revert NotAuthor(msg.sender);
        if (royaltySet[tokenId]) revert RoyaltyAlreadySet(tokenId);
        if (bps > MAX_ROYALTY_BPS) revert RoyaltyTooHigh(bps);
        royaltySet[tokenId] = true;
        royaltyBps[tokenId] = bps;
        emit RoyaltySet(tokenId, msg.sender, bps);
    }

    /// @notice List a tradeable THOT at a price (0 delists). The owner must approve this contract on THOT_v2.
    function list(uint256 tokenId, uint256 price) external {
        address holder = _requireOwnerOrApproved(tokenId);
        if (thot.isBound(tokenId)) revert BoundThot(tokenId);
        _prices[tokenId][holder] = price;
        emit Listed(tokenId, holder, price);
    }

    function priceOf(uint256 tokenId) external view returns (uint256) {
        return _prices[tokenId][thot.ownerOf(tokenId)];
    }

    /// @notice Buy a listed THOT. The royalty goes to the author, the rest to the seller; both withdraw.
    function buy(uint256 tokenId) external payable nonReentrant {
        address seller = thot.ownerOf(tokenId);
        uint256 price = _prices[tokenId][seller];
        if (price == 0) revert NotForSale(tokenId);
        if (msg.value != price) revert WrongPayment(msg.value, price);
        address author = thot.authorOf(tokenId);
        uint256 royalty = author == seller ? 0 : (price * royaltyBps[tokenId]) / 10_000;
        delete _prices[tokenId][seller];
        if (royalty != 0) proceeds[author] += royalty;
        proceeds[seller] += price - royalty;
        thot.safeTransferFrom(seller, msg.sender, tokenId);
        emit Sold(tokenId, seller, msg.sender, price, royalty);
    }

    // ───────────────────────── access and money ─────────────────────────

    /// @notice What a storage gateway asks before releasing a THOT's bytes or key.
    function hasAccess(uint256 tokenId, address who) external view returns (bool) {
        if (who == address(0)) return false;
        address holder = thot.ownerOf(tokenId);
        if (who == holder) return true;
        if (userOf(tokenId) == who) return true;
        return _grants[tokenId][holder][who] > block.timestamp;
    }

    function accessExpires(uint256 tokenId, address who) external view returns (uint64) {
        return _grants[tokenId][thot.ownerOf(tokenId)][who];
    }

    /// @notice Withdraw rent, sales and royalties credited to the caller.
    function withdraw() external nonReentrant {
        uint256 amount = proceeds[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        proceeds[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert WithdrawFailed();
        emit Withdrawn(msg.sender, amount);
    }

    function _requireOwnerOrApproved(uint256 tokenId) internal view returns (address holder) {
        holder = thot.ownerOf(tokenId);
        if (msg.sender != holder && thot.getApproved(tokenId) != msg.sender && !thot.isApprovedForAll(holder, msg.sender)) {
            revert NotOwnerOrApproved(msg.sender);
        }
    }
}
