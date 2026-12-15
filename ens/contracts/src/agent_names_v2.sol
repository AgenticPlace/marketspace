// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title AgentNamesV2: an ENSv2 subname registrar that sells label.PARENT at a price, by asking price or by an offer
///        the controller accepts, and can sell a name as "exclusive": no one, the parent's holder included, can
///        override it afterwards.
/// @notice Follows the ENS documentation ("Issuing Subnames in ENSv2: Automate Registration with a Registrar"; "For
///         Contract Developers"): the parent's own registry (a UserRegistry) stores the names and mints the tokens;
///         this contract sits in front of it with prices and label rules and holds ROLE_REGISTRAR on that registry.
///         AgentNames (agent_names.sol) is the version live on Sepolia; this one adds asks, offers, exclusive names
///         and the parent powers. It keeps AgentNames' mint and quote unchanged in meaning.
/// @dev    Each name gets its own PermissionedResolver, deployed through the ENS VerifiableFactory in the same
///         transaction, with the owner's address record written and every resolver role granted to the owner. The
///         owner receives TOKEN_ROLES on the name, which include ROLE_SET_SUBREGISTRY and its admin: the owner may
///         attach a registry of its own and mint names under label.PARENT. Sale money goes to the payee in the same
///         transaction. The only money this contract holds is open offers, each withdrawable by its buyer until
///         accepted.
///
///         Exclusive names. ENSv2 roles granted on a registry's ROOT_RESOURCE apply to every name in it, so the
///         parent's holder can normally change any name's resolver or subregistry, unregister it, or upgrade the
///         registry. A per-name promise therefore needs a gate: the holder grants this contract the three
///         name-changing roles on ROOT_RESOURCE (ROLE_UNREGISTER, ROLE_SET_SUBREGISTRY, ROLE_SET_RESOLVER) and
///         revokes from everyone, itself included, those roles, their admin roles, ROLE_CAN_TRANSFER_ADMIN and
///         ROLE_UPGRADE with its admin. guarded() reads that state from the registry's own role counts. While it is
///         true, the controller can still change a normal name through parentSet*/parentUnregister, and those calls
///         revert on an exclusive name. An exclusive name can be sold only while guarded() is true, so a buyer is
///         never charged for a promise the chain does not keep. What this contract cannot see: the parent's owner in
///         the registry above (for label.eth, the ETHRegistry) can detach this whole registry unless it has given up
///         ROLE_SET_SUBREGISTRY on its own name; and every name ends when the parent's registration ends. Pages must
///         read and state both.
///         This contract imports nothing.
interface IUserRegistry {
    function register(string calldata label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256);
    function findOwner(string calldata label) external view returns (address);
    function setResolver(uint256 anyId, address resolver) external;
    function setSubregistry(uint256 anyId, address registry) external;
    function unregister(uint256 anyId) external;
    function roleCount(uint256 resource) external view returns (uint256);
    function hasRootRoles(uint256 roleBitmap, address account) external view returns (bool);
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

contract AgentNamesV2 {
    struct Grant {
        address account;
        uint256 roleBitmap;
    }

    struct Ask {
        uint256 price;
        address buyer; // address(0): anyone
    }

    struct Offer {
        uint256 amount;
        address owner; // who receives the name
        bool exclusive;
    }

    IUserRegistry public immutable REGISTRY;
    IVerifiableFactory public immutable FACTORY;
    address public immutable RESOLVER_IMPL;
    /// @notice How long a name is registered for, in seconds, from the moment it is issued.
    uint64 public immutable TERM;
    /// @notice The parent in DNS wire form, for example 0x05 "mindx" 0x03 "eth" 0x00.
    bytes public parentDns;

    // Role bits (docs.ens.domains/ensv2/permissioned-registry, "Roles"). Admin of a role = role << 128.
    uint256 private constant ROLE_UNREGISTER = 1 << 12;
    uint256 private constant ROLE_SET_SUBREGISTRY = 1 << 20;
    uint256 private constant ROLE_SET_RESOLVER = 1 << 24;
    uint256 private constant ROLE_UPGRADE = 1 << 124;
    /// @notice The roles this contract must hold, alone, on ROOT_RESOURCE for exclusive names.
    uint256 public constant PARENT_POWERS = ROLE_UNREGISTER | ROLE_SET_SUBREGISTRY | ROLE_SET_RESOLVER;
    /// @notice Roles no account may hold on ROOT_RESOURCE for exclusive names: the admins of the parent powers,
    ///         CAN_TRANSFER_ADMIN, and the upgrade role with its admin (a UserRegistry is upgradeable).
    uint256 public constant NOBODY = (PARENT_POWERS << 128) | ((1 << 28) << 128) | ROLE_UPGRADE | (ROLE_UPGRADE << 128);

    /// @dev What the owner may do with the token: set a child registry, set the resolver, hand those on, transfer.
    uint256 public constant TOKEN_ROLES = (1 << 20) | ((1 << 20) << 128) | (1 << 24) | ((1 << 24) << 128) | ((1 << 28) << 128);
    /// @dev Every resolver role and its admin role, all granted to the owner.
    uint256 public constant RESOLVER_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;

    address public controller;
    /// @notice Price by length, in wei: index 0 is 1 to 3 characters, 1 is 4, ... 7 is 10, 8 is 11 or more.
    uint256[9] public prices;
    address public payee;
    bool public open;
    /// @notice The extra price of an exclusive name, in wei. 0: not offered.
    uint256 public exclusiveFee;
    mapping(bytes32 => bool) public reserved;
    mapping(bytes32 => bool) public exclusive;
    mapping(bytes32 => Ask) public asks;
    mapping(bytes32 => mapping(address => Offer)) public offers;
    /// @notice The sum of open offers: the only money this contract holds.
    uint256 public held;
    uint256 public minted;
    uint256 private lock = 1;

    event ControllerSet(address indexed controller);
    event PricesSet(uint256[9] prices);
    event PayeeSet(address indexed payee);
    event OpenSet(bool open);
    event Reserved(string label, bool reserved);
    event ExclusiveFeeSet(uint256 fee);
    event AskSet(string label, uint256 price, address indexed buyer);
    event Offered(string label, address indexed buyer, address indexed owner, uint256 amount, bool exclusive);
    event OfferWithdrawn(string label, address indexed buyer, uint256 amount);
    event OfferAccepted(string label, address indexed buyer, address indexed owner, uint256 amount, bool exclusive);
    event Exclusive(string label, address indexed owner, uint256 fee);
    event Minted(string label, address indexed owner, address indexed payer, address resolver, uint256 tokenId, uint256 price, uint64 expiry);
    event ParentChanged(string label, bytes4 what, address value);

    error NotController();
    error NotOwner();
    error Closed();
    error Taken();
    error BadLabel();
    error BadOwner();
    error IsReserved();
    error IsExclusive();
    error NotGuarded();
    error NoExclusive();
    error NoPrice();
    error NotYourAsk();
    error NoOffer();
    error WrongPayment();
    error PaymentFailed();
    error Reentered();

    constructor(IUserRegistry registry, IVerifiableFactory factory, address resolverImpl, bytes memory parentDns_, uint64 term, address controller_) {
        REGISTRY = registry;
        FACTORY = factory;
        RESOLVER_IMPL = resolverImpl;
        parentDns = parentDns_;
        TERM = term;
        controller = controller_;
        emit ControllerSet(controller_);
    }

    modifier onlyController() {
        if (msg.sender != controller) revert NotController();
        _;
    }

    modifier once() {
        if (lock != 1) revert Reentered();
        lock = 2;
        _;
        lock = 1;
    }

    // ---- controller ----

    function setController(address c) external onlyController {
        controller = c;
        emit ControllerSet(c);
    }

    function setPrices(uint256[9] calldata p) external onlyController {
        prices = p;
        emit PricesSet(p);
    }

    function setPayee(address p) external onlyController {
        payee = p;
        emit PayeeSet(p);
    }

    function setOpen(bool o) external onlyController {
        open = o;
        emit OpenSet(o);
    }

    function setExclusiveFee(uint256 fee) external onlyController {
        exclusiveFee = fee;
        emit ExclusiveFeeSet(fee);
    }

    function reserve(string[] calldata labels, bool on) external onlyController {
        for (uint256 i; i < labels.length; ++i) {
            reserved[keccak256(bytes(labels[i]))] = on;
            emit Reserved(labels[i], on);
        }
    }

    /// @notice A fixed price for one label, which also opens a reserved label for sale. buyer 0: anyone. price 0 removes it.
    function setAsk(string calldata label, uint256 price, address buyer) external onlyController {
        if (!valid(label)) revert BadLabel();
        bytes32 h = keccak256(bytes(label));
        if (price == 0) delete asks[h];
        else asks[h] = Ask(price, buyer);
        emit AskSet(label, price, buyer);
    }

    /// @notice Take an offer. amount must equal the offer as read, so the buyer cannot swap it under the controller.
    ///         Works on reserved labels and while minting is closed. Other offers on the label stay withdrawable.
    function acceptOffer(string calldata label, address buyer, uint256 amount) external onlyController once returns (uint256 tokenId, address resolver) {
        bytes32 h = keccak256(bytes(label));
        Offer memory o = offers[h][buyer];
        if (o.amount == 0) revert NoOffer();
        if (o.amount != amount) revert WrongPayment();
        delete offers[h][buyer];
        held -= o.amount;
        if (!available(label)) revert Taken();
        if (o.exclusive && !guarded()) revert NotGuarded();
        (tokenId, resolver) = _issue(label, o.owner, buyer, o.amount, o.exclusive);
        emit OfferAccepted(label, buyer, o.owner, o.amount, o.exclusive);
        _pay(o.amount);
    }

    /// @notice The parent powers, for normal names only. They revert on an exclusive name.
    function parentSetResolver(string calldata label, address resolver) external onlyController {
        REGISTRY.setResolver(_normalId(label), resolver);
        emit ParentChanged(label, this.parentSetResolver.selector, resolver);
    }

    function parentSetSubregistry(string calldata label, address registry) external onlyController {
        REGISTRY.setSubregistry(_normalId(label), registry);
        emit ParentChanged(label, this.parentSetSubregistry.selector, registry);
    }

    function parentUnregister(string calldata label) external onlyController {
        REGISTRY.unregister(_normalId(label));
        emit ParentChanged(label, this.parentUnregister.selector, address(0));
    }

    // ---- buyers ----

    /// @notice Pay the price and receive label.PARENT. With exclusive, pay the price plus exclusiveFee.
    ///         An ask on the label sets the price and may limit the buyer; without one, the label must not be reserved.
    function mint(string calldata label, address owner, bool excl) public payable once returns (uint256 tokenId, address resolver) {
        if (!open || payee == address(0)) revert Closed();
        uint256 price = _priceFor(label, msg.sender);
        if (excl) price += _exclusiveFee();
        if (msg.value != price) revert WrongPayment();
        bytes32 h = keccak256(bytes(label));
        if (asks[h].price != 0) delete asks[h];
        (tokenId, resolver) = _issue(label, owner, msg.sender, price, excl);
        _pay(price);
    }

    /// @notice AgentNames' mint, kept for pages and scripts that call it: a normal name.
    function mint(string calldata label, address owner) external payable returns (uint256 tokenId, address resolver) {
        return mint(label, owner, false);
    }

    /// @notice Offer msg.value for label, to be issued to owner. A second call from the same buyer adds to the
    ///         offer and updates owner and exclusive. The money waits here until accepted or withdrawn.
    function offer(string calldata label, address owner, bool excl) external payable once {
        if (!valid(label)) revert BadLabel();
        if (owner == address(0) || owner == address(this)) revert BadOwner();
        if (!available(label)) revert Taken();
        if (msg.value == 0) revert WrongPayment();
        if (excl) _exclusiveFee();
        Offer storage o = offers[keccak256(bytes(label))][msg.sender];
        o.amount += msg.value;
        o.owner = owner;
        o.exclusive = excl;
        held += msg.value;
        emit Offered(label, msg.sender, owner, o.amount, excl);
    }

    /// @notice Take back your offer, any time before it is accepted.
    function withdrawOffer(string calldata label) external once {
        bytes32 h = keccak256(bytes(label));
        uint256 amount = offers[h][msg.sender].amount;
        if (amount == 0) revert NoOffer();
        delete offers[h][msg.sender];
        held -= amount;
        emit OfferWithdrawn(label, msg.sender, amount);
        (bool sent,) = msg.sender.call{value: amount}("");
        if (!sent) revert PaymentFailed();
    }

    /// @notice The owner of a normal name makes it exclusive by paying exclusiveFee.
    function makeExclusive(string calldata label) external payable once {
        if (REGISTRY.findOwner(label) != msg.sender) revert NotOwner();
        bytes32 h = keccak256(bytes(label));
        if (exclusive[h]) revert IsExclusive();
        uint256 fee = _exclusiveFee();
        if (msg.value != fee) revert WrongPayment();
        exclusive[h] = true;
        emit Exclusive(label, msg.sender, fee);
        _pay(fee);
    }

    // ---- views ----

    /// @notice True while the registry has no owner for label.PARENT.
    function available(string calldata label) public view returns (bool) {
        return REGISTRY.findOwner(label) == address(0);
    }

    /// @notice True when this contract alone holds the parent powers on the registry's ROOT_RESOURCE and no account
    ///         holds their admins, CAN_TRANSFER_ADMIN or the upgrade roles. Only then can an exclusive name be sold.
    function guarded() public view returns (bool) {
        uint256 counts = REGISTRY.roleCount(0);
        // Counts are one nybble per role (0 to 15 holders). Every NOBODY nybble must be 0; every parent-power nybble
        // exactly 1, and that one holder must be this contract.
        if (counts & (NOBODY * 15) != 0) return false;
        if (counts & (PARENT_POWERS * 15) != PARENT_POWERS) return false;
        return REGISTRY.hasRootRoles(PARENT_POWERS, address(this));
    }

    /// @notice The label rule: 1 to 63 characters of a-z, 0-9 and hyphen, with no hyphen first or last.
    function valid(string calldata label) public pure returns (bool) {
        bytes calldata b = bytes(label);
        uint256 n = b.length;
        if (n == 0 || n > 63 || b[0] == "-" || b[n - 1] == "-") return false;
        for (uint256 i; i < n; ++i) {
            bytes1 ch = b[i];
            if (!((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "-")) return false;
        }
        return true;
    }

    /// @notice The price by length.
    function priceOf(string calldata label) public view returns (uint256) {
        uint256 n = bytes(label).length;
        return prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
    }

    /// @notice Everything a page needs about one label, in one call. Same shape as AgentNames.quote; the price is the
    ///         ask when there is one, and canMint is for msg.sender-free reading (an ask limited to one buyer counts).
    function quote(string calldata label) external view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen) {
        isValid = valid(label);
        isFree = isValid && available(label);
        bytes32 h = keccak256(bytes(label));
        isReserved = reserved[h];
        isOpen = open && payee != address(0);
        Ask memory a = asks[h];
        price = !isValid ? 0 : a.price != 0 ? a.price : priceOf(label);
        canMint = isValid && isFree && isOpen && price != 0 && (a.price != 0 || !isReserved);
    }

    /// @notice What else a page needs: the ask, whether the name is exclusive, the exclusive fee (0 if not on sale
    ///         now), and whether the registry is guarded.
    function terms(string calldata label) external view returns (uint256 askPrice, address askBuyer, bool isExclusive, uint256 fee, bool isGuarded) {
        bytes32 h = keccak256(bytes(label));
        Ask memory a = asks[h];
        isGuarded = guarded();
        return (a.price, a.buyer, exclusive[h], isGuarded ? exclusiveFee : 0, isGuarded);
    }

    /// @notice label.PARENT in DNS wire form.
    function dnsName(string calldata label) public view returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, parentDns);
    }

    // ---- internals ----

    function _priceFor(string calldata label, address buyer) private view returns (uint256) {
        bytes32 h = keccak256(bytes(label));
        Ask memory a = asks[h];
        if (a.price != 0) {
            if (a.buyer != address(0) && a.buyer != buyer) revert NotYourAsk();
            return a.price;
        }
        if (reserved[h]) revert IsReserved();
        uint256 p = priceOf(label);
        if (p == 0) revert NoPrice();
        return p;
    }

    function _exclusiveFee() private view returns (uint256) {
        if (exclusiveFee == 0) revert NoExclusive();
        if (!guarded()) revert NotGuarded();
        return exclusiveFee;
    }

    function _normalId(string calldata label) private view returns (uint256) {
        bytes32 h = keccak256(bytes(label));
        if (exclusive[h]) revert IsExclusive();
        return uint256(h); // the registry accepts the labelhash as anyId
    }

    function _issue(string calldata label, address owner, address payer, uint256 price, bool excl) private returns (uint256 tokenId, address resolver) {
        if (owner == address(0) || owner == address(this)) revert BadOwner();
        if (!valid(label)) revert BadLabel();
        if (!available(label)) revert Taken();
        bytes32 h = keccak256(bytes(label));
        if (excl) {
            exclusive[h] = true;
        } else if (exclusive[h]) {
            // a name that was exclusive, expired and is issued again starts normal
            exclusive[h] = false;
        }
        Grant[] memory grants = new Grant[](1);
        grants[0] = Grant(owner, RESOLVER_ROLES);
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dnsName(label), uint256(60), abi.encodePacked(owner));
        resolver = FACTORY.deployProxy(
            RESOLVER_IMPL,
            uint256(keccak256(abi.encodePacked(label, minted))),
            abi.encodeWithSignature("initialize((address,uint256)[],bytes[])", grants, calls)
        );
        uint64 expiry = uint64(block.timestamp) + TERM;
        tokenId = REGISTRY.register(label, owner, address(0), resolver, TOKEN_ROLES, expiry);
        unchecked { ++minted; }
        emit Minted(label, owner, payer, resolver, tokenId, price, expiry);
        if (excl) emit Exclusive(label, owner, exclusiveFee);
    }

    function _pay(uint256 amount) private {
        (bool sent,) = payee.call{value: amount}("");
        if (!sent) revert PaymentFailed();
    }
}
