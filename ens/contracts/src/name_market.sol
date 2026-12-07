// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NameMarket: hand an ENSv2 subname to someone else, or put it up for sale, in one transaction.
/// @notice Works on names in one registry (the parent's own UserRegistry). The owner of a name approves this
///         contract on that registry once (`setApprovalForAll`), and can then send a name or list it at a price.
///         A handover does three things together: it gives the name a new resolver that only the receiver can
///         edit, with the receiver's address written in it; it points the name at that resolver; and it moves the
///         token. The old resolver, which the previous owner can still edit, is no longer used by the name.
/// @dev    The approval is the registry's own: an approved operator may act on every name the owner holds in that
///         registry. This contract only ever acts on a name its owner sent or listed here, and only moves a listed
///         name to a buyer who pays the listed price in full. It holds no money: the price goes to the seller in
///         the same transaction. It has no owner, no fee and no settings. It imports nothing.
///         The token is moved with `unsafeTransfer`, the registry's transfer without the "registry is emancipated"
///         check, so it works whether or not the parent's holder has given up its root roles on the registry.
interface IRegistry {
    function findOwner(string calldata label) external view returns (address);
    function getTokenId(uint256 anyId) external view returns (uint256);
    function setResolver(uint256 anyId, address resolver) external;
    function unsafeTransfer(address to, uint256 tokenId, bytes calldata data) external;
    function isApprovedForAll(address owner, address operator) external view returns (bool);
}

interface IFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

contract NameMarket {
    struct Grant {
        address account;
        uint256 roleBitmap;
    }

    struct Listing {
        address seller;
        uint256 price;
    }

    IRegistry public immutable REGISTRY;
    IFactory public immutable FACTORY;
    address public immutable RESOLVER_IMPL;
    /// @notice The parent in DNS wire form, for example 0x06 "bankon" 0x03 "eth" 0x00.
    bytes public parentDns;

    /// @dev Every resolver role and its admin role, all granted to the receiver.
    uint256 public constant RESOLVER_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;

    mapping(bytes32 => Listing) private _listings;
    uint256 public handovers;
    uint256 private lock = 1;

    event Listed(string label, address indexed seller, uint256 price);
    event Unlisted(string label, address indexed seller);
    event Sold(string label, address indexed seller, address indexed buyer, address indexed to, uint256 price, address resolver);
    event Sent(string label, address indexed from, address indexed to, address resolver);

    error NotOwner();
    error NotApproved();
    error NotListed();
    error BadReceiver();
    error NoPrice();
    error WrongPayment();
    error PaymentFailed();
    error Reentered();

    modifier once() {
        if (lock != 1) revert Reentered();
        lock = 2;
        _;
        lock = 1;
    }

    constructor(IRegistry registry, IFactory factory, address resolverImpl, bytes memory parentDns_) {
        REGISTRY = registry;
        FACTORY = factory;
        RESOLVER_IMPL = resolverImpl;
        parentDns = parentDns_;
    }

    /// @notice Give a name you own to `to`. Free. Needs this contract approved on the registry.
    function send(string calldata label, address to) external once returns (address resolver) {
        if (REGISTRY.findOwner(label) != msg.sender) revert NotOwner();
        delete _listings[keccak256(bytes(label))];
        resolver = _handover(label, msg.sender, to);
        emit Sent(label, msg.sender, to, resolver);
    }

    /// @notice Put a name you own up for sale at `price` wei, or change its price.
    function list(string calldata label, uint256 price) external {
        if (REGISTRY.findOwner(label) != msg.sender) revert NotOwner();
        if (price == 0) revert NoPrice();
        if (!REGISTRY.isApprovedForAll(msg.sender, address(this))) revert NotApproved();
        _listings[keccak256(bytes(label))] = Listing(msg.sender, price);
        emit Listed(label, msg.sender, price);
    }

    /// @notice Take your listing down.
    function unlist(string calldata label) external {
        bytes32 k = keccak256(bytes(label));
        if (_listings[k].seller != msg.sender) revert NotListed();
        delete _listings[k];
        emit Unlisted(label, msg.sender);
    }

    /// @notice Buy a listed name for `to` by paying exactly its price. The seller is paid in the same transaction.
    function buy(string calldata label, address to) external payable once returns (address resolver) {
        bytes32 k = keccak256(bytes(label));
        Listing memory l = _listings[k];
        if (l.seller == address(0) || REGISTRY.findOwner(label) != l.seller) revert NotListed();
        if (msg.value != l.price) revert WrongPayment();
        delete _listings[k];
        resolver = _handover(label, l.seller, to);
        emit Sold(label, l.seller, msg.sender, to, l.price, resolver);
        (bool sent,) = l.seller.call{value: l.price}("");
        if (!sent) revert PaymentFailed();
    }

    /// @notice Everything a page needs about one label, in one call.
    /// @return owner    Who holds the name now (zero if it is not registered).
    /// @return seller   Who listed it (zero if it is not listed, or the lister no longer holds it).
    /// @return price    The listed price in wei.
    /// @return canBuy   True when a buyer paying `price` would receive the name now.
    function quote(string calldata label) external view returns (address owner, address seller, uint256 price, bool canBuy) {
        owner = REGISTRY.findOwner(label);
        Listing memory l = _listings[keccak256(bytes(label))];
        if (l.seller != address(0) && l.seller == owner) {
            seller = l.seller;
            price = l.price;
            canBuy = REGISTRY.isApprovedForAll(owner, address(this));
        }
    }

    function dnsName(string calldata label) public view returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, parentDns);
    }

    function _handover(string calldata label, address from, address to) private returns (address resolver) {
        if (to == address(0) || to == address(this) || to == from) revert BadReceiver();
        if (!REGISTRY.isApprovedForAll(from, address(this))) revert NotApproved();
        Grant[] memory grants = new Grant[](1);
        grants[0] = Grant(to, RESOLVER_ROLES);
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dnsName(label), uint256(60), abi.encodePacked(to));
        resolver = FACTORY.deployProxy(
            RESOLVER_IMPL,
            uint256(keccak256(abi.encodePacked(label, to, handovers))),
            abi.encodeWithSignature("initialize((address,uint256)[],bytes[])", grants, calls)
        );
        unchecked { ++handovers; }
        uint256 id = uint256(keccak256(bytes(label)));
        REGISTRY.setResolver(id, resolver);
        REGISTRY.unsafeTransfer(to, REGISTRY.getTokenId(id), "");
    }
}
