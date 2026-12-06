// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NameMint: anyone mints a subname of one wrapped ENS name by paying its price, in one transaction.
/// @notice The holder of a wrapped .eth name (ENSv1 NameWrapper) approves this contract on the NameWrapper. The
///         approval covers every name the holder has there, so this contract is written to touch exactly one: PARENT.
///         It only creates subnames that do not exist yet. It has no function that transfers, unwraps, renews or
///         changes PARENT, burns a fuse, or overwrites an existing subname.
/// @dev    Control follows the name: whoever holds PARENT in the NameWrapper sets the prices, the payee, the reserved
///         labels and whether minting is open. There is no owner variable and nothing to upgrade. The holder stops
///         everything at any time with setOpen(false) or by revoking the approval on the NameWrapper.
///         The price depends only on the label's length. It is paid in TOKEN (an ERC-20) or, when TOKEN is the zero
///         address, in the chain's coin. The payment goes straight to the payee: this contract keeps nothing.
///         Subnames are created with no fuses, so the holder of PARENT can still replace or remove them: a subname is
///         only as permanent as the parent's holder makes it. This contract imports nothing.
interface INameWrapper {
    function ownerOf(uint256 id) external view returns (address);
    function setSubnodeRecord(bytes32 parentNode, string calldata label, address owner, address resolver, uint64 ttl, uint32 fuses, uint64 expiry) external returns (bytes32);
}

interface IRegistry {
    function owner(bytes32 node) external view returns (address);
}

interface IAddrResolver {
    function setAddr(bytes32 node, address a) external;
}

contract NameMint {
    INameWrapper public immutable WRAPPER;
    IRegistry public immutable REGISTRY;
    address public immutable RESOLVER;
    bytes32 public immutable PARENT;
    /// @notice The ERC-20 the price is paid in, or the zero address for the chain's coin.
    address public immutable TOKEN;

    /// @notice Price by length, in TOKEN's smallest unit: index 0 is 1 to 3 characters, 1 is 4, ... 7 is 10, 8 is 11 or more.
    uint256[9] public prices;
    /// @notice Who receives every payment.
    address public payee;
    /// @notice Minting is possible only while this is true.
    bool public open;
    /// @notice Labels nobody can mint here, by keccak256 of the label.
    mapping(bytes32 => bool) public reserved;
    /// @notice How many subnames this contract has minted.
    uint256 public minted;

    uint256 private lock = 1;

    event PricesSet(uint256[9] prices, address indexed by);
    event PayeeSet(address indexed payee, address indexed by);
    event OpenSet(bool open, address indexed by);
    event Reserved(string label, bool reserved);
    event Minted(bytes32 indexed node, string label, address indexed owner, address indexed payer, uint256 price);

    error NotHolder();
    error Closed();
    error Taken();
    error BadLabel();
    error BadOwner();
    error IsReserved();
    error NoPrice();
    error WrongPayment();
    error PaymentFailed();
    error Reentered();

    constructor(INameWrapper wrapper, IRegistry registry, address resolver, bytes32 parent, address token) {
        WRAPPER = wrapper;
        REGISTRY = registry;
        RESOLVER = resolver;
        PARENT = parent;
        TOKEN = token;
    }

    modifier onlyHolder() {
        if (msg.sender != holder()) revert NotHolder();
        _;
    }

    /// @notice The account that holds PARENT in the NameWrapper now.
    function holder() public view returns (address) {
        return WRAPPER.ownerOf(uint256(PARENT));
    }

    function setPrices(uint256[9] calldata p) external onlyHolder {
        prices = p;
        emit PricesSet(p, msg.sender);
    }

    function setPayee(address p) external onlyHolder {
        payee = p;
        emit PayeeSet(p, msg.sender);
    }

    function setOpen(bool o) external onlyHolder {
        open = o;
        emit OpenSet(o, msg.sender);
    }

    /// @notice Reserve labels, or release them. A reserved label cannot be minted here.
    function reserve(string[] calldata labels, bool on) external onlyHolder {
        for (uint256 i; i < labels.length; ++i) {
            reserved[keccak256(bytes(labels[i]))] = on;
            emit Reserved(labels[i], on);
        }
    }

    function nodeOf(string calldata label) public view returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT, keccak256(bytes(label))));
    }

    /// @notice True while nothing exists at label.PARENT, wrapped or not.
    function available(string calldata label) public view returns (bool) {
        return REGISTRY.owner(nodeOf(label)) == address(0);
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

    /// @notice The price of a label, by its length. Zero means no price is set for that length: it cannot be minted.
    function priceOf(string calldata label) public view returns (uint256) {
        uint256 n = bytes(label).length;
        return prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
    }

    /// @notice Everything a page needs about one label, in one call.
    function quote(string calldata label) external view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen) {
        isValid = valid(label);
        isFree = isValid && available(label);
        isReserved = reserved[keccak256(bytes(label))];
        isOpen = open && payee != address(0);
        price = isValid ? priceOf(label) : 0;
        canMint = isValid && isFree && !isReserved && isOpen && price != 0;
    }

    /// @notice Pay the price and receive label.PARENT, with its address record pointing at `owner`. Anyone may call.
    /// @dev    The subname is created held by this contract, its address record is written, and it is handed to
    ///         `owner`. If `owner` is a contract that cannot receive ERC-1155 tokens, everything reverts. The payment
    ///         moves last, straight to the payee; if it fails, everything reverts and nothing was minted.
    function mint(string calldata label, address owner) external payable returns (bytes32 node) {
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
        if (msg.value != (TOKEN == address(0) ? price : 0)) revert WrongPayment();

        node = WRAPPER.setSubnodeRecord(PARENT, label, address(this), RESOLVER, 0, 0, 0);
        IAddrResolver(RESOLVER).setAddr(node, owner);
        WRAPPER.setSubnodeRecord(PARENT, label, owner, RESOLVER, 0, 0, 0);
        unchecked { ++minted; }
        emit Minted(node, label, owner, msg.sender, price);

        if (TOKEN == address(0)) {
            (bool sent,) = to.call{value: price}("");
            if (!sent) revert PaymentFailed();
        } else {
            // transferFrom(payer, payee, price); tokens that return nothing (USDT) and tokens that return true both pass
            (bool done, bytes memory ret) = TOKEN.call(abi.encodeWithSelector(0x23b872dd, msg.sender, to, price));
            if (!done || TOKEN.code.length == 0 || (ret.length != 0 && !abi.decode(ret, (bool)))) revert PaymentFailed();
        }
        lock = 1;
    }

    /// @dev The NameWrapper mints the new subname to this contract for a moment; only it is accepted.
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external view returns (bytes4) {
        require(msg.sender == address(WRAPPER), "only the NameWrapper");
        return this.onERC1155Received.selector;
    }

    /// @dev Part of the ERC-1155 receiver interface. The NameWrapper never sends a batch here, so it is refused.
    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external pure returns (bytes4) {
        revert("no batches");
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0x4e2312e0; // ERC-165, ERC-1155 receiver
    }
}
