// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title AgentNames: an ENSv2 subname registrar. Anyone mints label.PARENT by paying its price, in one transaction.
/// @notice Follows the pattern in the ENS documentation ("Issuing Subnames in ENSv2: Automate Registration with a
///         Registrar"; "For Contract Developers"): the parent's own registry (a UserRegistry) stores the names and
///         mints the tokens, and this contract sits in front of it with the price and the label rules. The holder of
///         the parent grants this contract ROLE_REGISTRAR on that registry, and takes it away to stop it.
/// @dev    Each name gets its own PermissionedResolver, deployed through the ENS VerifiableFactory in the same
///         transaction with the owner's address record already written and every resolver role granted to the owner.
///         So the buyer owns the token, may transfer it, may change its resolver, and is the only one who can edit
///         its records. This contract keeps no role on the resolver and holds no money: the payment goes straight to
///         the payee. It can only register names that are free. It cannot change or remove a registered name.
///         The controller sets prices, payee, reserved labels and open/closed, and can hand control on.
///         This contract imports nothing.
interface IUserRegistry {
    function register(string calldata label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256);
    function findOwner(string calldata label) external view returns (address);
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

contract AgentNames {
    struct Grant {
        address account;
        uint256 roleBitmap;
    }

    IUserRegistry public immutable REGISTRY;
    IVerifiableFactory public immutable FACTORY;
    address public immutable RESOLVER_IMPL;
    /// @notice How long a name is registered for, in seconds, from the moment it is minted.
    uint64 public immutable TERM;
    /// @notice The parent in DNS wire form, for example 0x0c "agenticplace" 0x03 "eth" 0x00.
    bytes public parentDns;

    /// @dev What the owner may do with the token: set a child registry, set the resolver, hand those on, transfer.
    uint256 public constant TOKEN_ROLES = (1 << 20) | ((1 << 20) << 128) | (1 << 24) | ((1 << 24) << 128) | ((1 << 28) << 128);
    /// @dev Every resolver role and its admin role, all granted to the owner.
    uint256 public constant RESOLVER_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;

    address public controller;
    /// @notice Price by length, in wei: index 0 is 1 to 3 characters, 1 is 4, ... 7 is 10, 8 is 11 or more.
    uint256[9] public prices;
    address public payee;
    bool public open;
    mapping(bytes32 => bool) public reserved;
    uint256 public minted;
    uint256 private lock = 1;

    event ControllerSet(address indexed controller);
    event PricesSet(uint256[9] prices);
    event PayeeSet(address indexed payee);
    event OpenSet(bool open);
    event Reserved(string label, bool reserved);
    event Minted(string label, address indexed owner, address indexed payer, address resolver, uint256 tokenId, uint256 price, uint64 expiry);

    error NotController();
    error Closed();
    error Taken();
    error BadLabel();
    error BadOwner();
    error IsReserved();
    error NoPrice();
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

    function reserve(string[] calldata labels, bool on) external onlyController {
        for (uint256 i; i < labels.length; ++i) {
            reserved[keccak256(bytes(labels[i]))] = on;
            emit Reserved(labels[i], on);
        }
    }

    /// @notice True while the registry has no owner for label.PARENT.
    function available(string calldata label) public view returns (bool) {
        return REGISTRY.findOwner(label) == address(0);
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

    function priceOf(string calldata label) public view returns (uint256) {
        uint256 n = bytes(label).length;
        return prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
    }

    /// @notice Everything a page needs about one label, in one call. Same shape as NameMint.quote.
    function quote(string calldata label) external view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen) {
        isValid = valid(label);
        isFree = isValid && available(label);
        isReserved = reserved[keccak256(bytes(label))];
        isOpen = open && payee != address(0);
        price = isValid ? priceOf(label) : 0;
        canMint = isValid && isFree && !isReserved && isOpen && price != 0;
    }

    /// @notice label.PARENT in DNS wire form.
    function dnsName(string calldata label) public view returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, parentDns);
    }

    /// @notice Pay the price and receive label.PARENT: the token, and its own resolver with the address record set.
    function mint(string calldata label, address owner) external payable returns (uint256 tokenId, address resolver) {
        if (lock != 1) revert Reentered();
        lock = 2;
        address to = payee;
        if (!open || to == address(0)) revert Closed();
        if (owner == address(0) || owner == address(this)) revert BadOwner();
        if (!valid(label)) revert BadLabel();
        if (reserved[keccak256(bytes(label))]) revert IsReserved();
        if (!available(label)) revert Taken();
        uint256 price = priceOf(label);
        if (price == 0) revert NoPrice();
        if (msg.value != price) revert WrongPayment();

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
        emit Minted(label, owner, msg.sender, resolver, tokenId, price, expiry);

        (bool sent,) = to.call{value: price}("");
        if (!sent) revert PaymentFailed();
        lock = 1;
    }
}
