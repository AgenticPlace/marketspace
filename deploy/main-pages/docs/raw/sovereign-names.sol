// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title SovereignNames
/// @notice ENSv2 subname registrar where an owner can buy out removal by the parent holder
/// @dev Root roles cover every name and cannot be dropped for one so nobody holds the harmful ones
///      KEEPER holds REMOVE on each ordinary name and acts only for the present parent holder
///      Sovereign means reregistered to the same owner without REMOVE and sold only while locked() is true
interface IRegistry {
    function register(string calldata label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256);
    function unregister(uint256 anyId) external;
    function grantRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool);
    function revokeRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool);
    function unsafeTransfer(address to, uint256 tokenId, bytes calldata data) external;
    function findOwner(string calldata label) external view returns (address);
    function getTokenId(uint256 anyId) external view returns (uint256);
    function getExpiry(uint256 anyId) external view returns (uint64);
    function getResolver(string calldata label) external view returns (address);
    function getSubregistry(string calldata label) external view returns (address);
    function roles(uint256 anyId, address account) external view returns (uint256);
    function getAssigneeCount(uint256 anyId, uint256 roleBitmap) external view returns (uint256 counts, uint256 mask);
    function isEmancipated() external view returns (bool);
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

/// @dev Holds REMOVE on ordinary names and obeys only its deployer
contract NameKeeper {
    address public immutable MINTER = msg.sender;
    IRegistry public immutable REGISTRY;

    error NotMinter();

    constructor(IRegistry registry) {
        REGISTRY = registry;
    }

    function remove(uint256 id) external {
        if (msg.sender != MINTER) revert NotMinter();
        REGISTRY.unregister(id);
    }
}

contract SovereignNames {
    struct Grant {
        address account;
        uint256 roleBitmap;
    }

    IRegistry public immutable REGISTRY;
    /// @dev Registry that holds the parent
    IRegistry public immutable PARENT;
    IVerifiableFactory public immutable FACTORY;
    address public immutable RESOLVER_IMPL;
    NameKeeper public immutable KEEPER;
    /// @dev Seconds from mint to expiry
    uint64 public immutable TERM;
    /// @dev Parent label and parent in DNS wire form
    string public parentLabel;
    bytes public parentDns;

    /// @dev SET_SUBREGISTRY and SET_RESOLVER with their admins plus CAN_TRANSFER_ADMIN
    uint256 public constant TOKEN_ROLES = (1 << 20) | ((1 << 20) << 128) | (1 << 24) | ((1 << 24) << 128) | ((1 << 28) << 128);
    /// @dev Every resolver role and admin
    uint256 public constant RESOLVER_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;
    uint256 private constant REMOVE = 1 << 12;
    uint256 private constant REMOVE_ADMIN = REMOVE << 128;
    uint256 private constant SUBREGISTRY = (1 << 20) | ((1 << 20) << 128);
    uint256 private constant UPGRADE = (1 << 124) | ((1 << 124) << 128);

    address public controller;
    /// @dev Wei by label length where index 0 is 1 to 3 and index 8 is 11 or more
    uint256[9] public prices;
    /// @dev Label length from which a name is free where 0 means no length is free
    uint8 public freeFrom = 13;
    /// @dev Golden ratio to 18 decimals
    uint256 public constant PHI_WAD = 1_618033988749894848;
    /// @dev Gas a mint is taken to use when the service fee of a free name is worked out
    uint256 public constant SERVICE_GAS = 600_000;
    /// @dev Flat wei an ordinary name pays to become sovereign where 0 stops it and a priced name never pays it
    uint256 public sovereignFee;
    address public payee;
    bool public open;
    mapping(bytes32 => bool) public reserved;
    uint256 public minted;
    uint256 private lock = 1;

    event ControllerSet(address indexed controller);
    event PricesSet(uint256[9] prices);
    event FreeFromSet(uint8 length);
    event ServiceFee(address indexed payee, address indexed payer, uint256 fee);
    event SovereignFeeSet(uint256 fee);
    event PayeeSet(address indexed payee);
    event OpenSet(bool open);
    event Reserved(string label, bool reserved);
    event Minted(string label, address indexed owner, address indexed payer, address resolver, uint256 tokenId, uint256 price, uint64 expiry);
    event Sovereign(string label, address indexed owner, uint256 tokenId, uint256 fee);
    event Redeemed(address indexed payee, uint256 amount);
    event Rescued(address indexed token, address indexed payee, uint256 value);
    event Executed(address indexed target, uint256 value, bytes data);
    event Removed(string label, address indexed owner, address indexed by);

    error NotController();
    error NotPayee();
    error BadPayee();
    error NotHolder();
    error NotOwner();
    error Closed();
    error Taken();
    error BadLabel();
    error BadOwner();
    error IsReserved();
    error NoPrice();
    error WrongPayment();
    error TransferFailed();
    error Forbidden();
    error CallFailed();
    error Reentered();
    error NotLocked();
    error AlreadySovereign();

    constructor(IRegistry registry, IRegistry parent, IVerifiableFactory factory, address resolverImpl, string memory parentLabel_, bytes memory parentDns_, uint64 term, address controller_, uint256 fee) {
        REGISTRY = registry;
        PARENT = parent;
        FACTORY = factory;
        RESOLVER_IMPL = resolverImpl;
        KEEPER = new NameKeeper(registry);
        parentLabel = parentLabel_;
        parentDns = parentDns_;
        TERM = term;
        controller = controller_;
        sovereignFee = fee;
        emit ControllerSet(controller_);
        emit SovereignFeeSet(fee);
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

    function setController(address c) external onlyController {
        controller = c;
        emit ControllerSet(c);
    }

    function setPrices(uint256[9] calldata p) external onlyController {
        prices = p;
        emit PricesSet(p);
    }

    function setFreeFrom(uint8 length) external onlyController {
        freeFrom = length;
        emit FreeFromSet(length);
    }

    function setSovereignFee(uint256 fee) external onlyController {
        sovereignFee = fee;
        emit SovereignFeeSet(fee);
    }

    /// @notice Names who is paid which the controller does once and after that only the payee itself can
    /// @dev A stolen controller key cannot turn the payments or what is held to another address
    function setPayee(address p) external {
        address now_ = payee;
        if (msg.sender != (now_ == address(0) ? controller : now_)) revert NotPayee();
        if (p == address(0)) revert BadPayee();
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

    /// @notice True while the label has no owner
    function available(string calldata label) public view returns (bool) {
        return REGISTRY.findOwner(label) == address(0);
    }

    /// @notice 1 to 63 of a to z and 0 to 9 and inner hyphens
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

    /// @dev A free length returns 0 like a length with no price so ask isGratis to tell them apart
    function priceOf(string calldata label) public view returns (uint256) {
        uint256 n = bytes(label).length;
        if (_gratis(n)) return 0;
        return prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
    }

    /// @notice True when a label of this length is minted for no price
    function isGratis(string calldata label) public view returns (bool) {
        return _gratis(bytes(label).length);
    }

    /// @notice Mint state of one label in one call
    function quote(string calldata label) external view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen) {
        isValid = valid(label);
        isFree = isValid && available(label);
        isReserved = reserved[keccak256(bytes(label))];
        isOpen = _selling();
        price = isValid ? priceOf(label) : 0;
        // a priced name is sovereign so it is sold only while locked
        canMint = isValid && isFree && !isReserved && isOpen && (price != 0 ? locked() : isGratis(label));
    }

    /// @notice Full name in DNS wire form
    function dnsName(string calldata label) public view returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(label).length), label, parentDns);
    }

    /// @notice Present owner of the parent
    function holder() public view returns (address) {
        return PARENT.findOwner(parentLabel);
    }

    /// @notice True when the parent link is permanent and no root role can harm a name
    /// @dev Cannot revert to false while the parent stays registered
    function locked() public view returns (bool) {
        uint256 id = uint256(keccak256(bytes(parentLabel)));
        return _linked()
            && _nobody(PARENT, id, SUBREGISTRY | REMOVE | REMOVE_ADMIN) && PARENT.isEmancipated()
            && _nobody(REGISTRY, 0, UPGRADE) && REGISTRY.isEmancipated();
    }

    /// @notice True when the name is owned and nobody can remove it
    function isSovereign(string calldata label) public view returns (bool) {
        return !available(label) && _nobody(REGISTRY, _id(label), REMOVE | REMOVE_ADMIN) && locked();
    }

    /// @notice True when the parent holder can remove the name
    function removable(string calldata label) public view returns (bool) {
        return !available(label) && (REGISTRY.roles(_id(label), address(KEEPER)) & REMOVE) != 0;
    }

    /// @notice Mint a name with its own resolver where a priced name is sovereign for the exact price and a free name is ordinary
    /// @dev A free name is minted for exactly serviceFee and nothing is ever returned
    function mint(string calldata label, address owner) external payable once returns (uint256 tokenId, address resolver) {
        uint256 price = _sale(label);
        if (price != 0) return _paid(label, owner, price);
        uint256 service = serviceFee();
        if (msg.value != service) revert WrongPayment();
        (tokenId, resolver) = _make(label, owner, 0, false);
        _service(service);
    }

    /// @notice Mint a sovereign name where a priced name costs its exact price and a free name the fee plus serviceFee
    function mintSovereign(string calldata label, address owner) external payable once returns (uint256 tokenId, address resolver) {
        uint256 price = _sale(label);
        if (price != 0) return _paid(label, owner, price);
        uint256 fee = _fee();
        uint256 service = serviceFee();
        if (msg.value != fee + service) revert WrongPayment();
        (tokenId, resolver) = _make(label, owner, 0, true);
        emit Sovereign(label, owner, tokenId, fee);
        _service(service);
    }

    /// @notice Owner pays the fee plus serviceFee to make an ordinary name sovereign for good
    /// @dev Keeps resolver and child registry and expiry while the token id changes and delegated roles end
    function makeSovereign(string calldata label) external payable once returns (uint256 tokenId) {
        if (REGISTRY.findOwner(label) != msg.sender) revert NotOwner();
        uint256 id = _id(label);
        if (_nobody(REGISTRY, id, REMOVE | REMOVE_ADMIN)) revert AlreadySovereign();
        uint256 fee = _fee();
        uint256 service = serviceFee();
        if (msg.value != fee + service) revert WrongPayment();
        // roles the owner gave up stay gone
        uint256 keep = REGISTRY.roles(id, msg.sender) & TOKEN_ROLES;
        address resolver = REGISTRY.getResolver(label);
        address child = REGISTRY.getSubregistry(label);
        uint64 expiry = REGISTRY.getExpiry(id);
        KEEPER.remove(id);
        tokenId = REGISTRY.register(label, msg.sender, child, resolver, keep, expiry);
        emit Sovereign(label, msg.sender, tokenId, fee);
        _service(service);
    }

    /// @notice Parent holder mints an ordinary name for free even when closed or reserved
    function issue(string calldata label, address owner) external once returns (uint256 tokenId, address resolver) {
        if (msg.sender != holder()) revert NotHolder();
        if (!valid(label)) revert BadLabel();
        if (!available(label)) revert Taken();
        (tokenId, resolver) = _make(label, owner, 0, false);
    }

    /// @notice Parent holder removes an ordinary name and reserves its label
    /// @dev The registry refuses for a sovereign name
    function remove(string calldata label) external once {
        if (msg.sender != holder()) revert NotHolder();
        address owner = REGISTRY.findOwner(label);
        KEEPER.remove(_id(label));
        reserved[keccak256(bytes(label))] = true;
        emit Reserved(label, true);
        emit Removed(label, owner, msg.sender);
    }

    /// @notice Sends all held ETH which is every price and fee to the payee
    function redeem() external once returns (uint256 amount) {
        address to = _sweep();
        amount = address(this).balance;
        (bool sent,) = to.call{value: amount}("");
        if (!sent) revert TransferFailed();
        emit Redeemed(to, amount);
    }

    /// @notice Sends held ERC20 tokens to the payee
    function rescue(address token, uint256 amount) external once {
        _rescue(token, amount, abi.encodeWithSignature("transfer(address,uint256)", _sweep(), amount));
    }

    /// @notice Sends a held ERC721 token to the payee
    function rescueNFT(address token, uint256 id) external once {
        _rescue(token, id, abi.encodeWithSignature("transferFrom(address,address,uint256)", address(this), _sweep(), id));
    }

    /// @notice Controller calls another contract as this one so this one can own it
    /// @dev Never reaches the names or their machinery and spends only ETH sent with the call
    function execute(address target, bytes calldata data) external payable onlyController once returns (bytes memory out) {
        if (
            target == address(this) || target == address(REGISTRY) || target == address(PARENT)
                || target == address(KEEPER) || target == address(FACTORY) || target == RESOLVER_IMPL
        ) revert Forbidden();
        if (target.code.length == 0) revert CallFailed();
        bool ok;
        (ok, out) = target.call{value: msg.value}(data);
        if (!ok) {
            if (out.length == 0) revert CallFailed();
            // pass on the reason the target gave
            assembly { revert(add(out, 32), mload(out)) }
        }
        emit Executed(target, msg.value, data);
    }

    /// @notice True when the target reports this contract as its owner
    function owns(address target) external view returns (bool) {
        (bool ok, bytes memory out) = target.staticcall(abi.encodeWithSignature("owner()"));
        return ok && out.length == 32 && uint256(bytes32(out)) == uint160(address(this));
    }

    receive() external payable {}

    /// @dev Accepts only what this contract is registering since any other name would be stuck here
    function onERC1155Received(address operator, address, uint256, uint256, bytes calldata) external view returns (bytes4) {
        if (msg.sender != address(REGISTRY) || operator != address(this)) revert BadOwner();
        return this.onERC1155Received.selector;
    }

    /// @dev Funds leave only to the payee when the controller or payee asks and the controller cannot change who that is
    function _sweep() private view returns (address to) {
        to = payee;
        if (msg.sender != controller && msg.sender != to) revert NotController();
        if (to == address(0)) revert Closed();
    }

    /// @dev Tolerates tokens that return nothing
    function _rescue(address token, uint256 value, bytes memory data) private {
        if (token.code.length == 0) revert TransferFailed();
        (bool ok, bytes memory out) = token.call(data);
        if (!ok || (out.length != 0 && !abi.decode(out, (bool)))) revert TransferFailed();
        emit Rescued(token, payee, value);
    }

    function _id(string calldata label) private pure returns (uint256) {
        return uint256(keccak256(bytes(label)));
    }

    function _nobody(IRegistry registry, uint256 id, uint256 bitmap) private view returns (bool) {
        (uint256 counts,) = registry.getAssigneeCount(id, bitmap);
        return counts == 0;
    }

    /// @dev False when the parent has lapsed or uses another registry so its names resolve nowhere
    function _linked() private view returns (bool) {
        return PARENT.getSubregistry(parentLabel) == address(REGISTRY);
    }

    function _selling() private view returns (bool) {
        return open && payee != address(0) && _linked();
    }

    function _sale(string calldata label) private view returns (uint256 price) {
        if (!_selling()) revert Closed();
        if (!valid(label)) revert BadLabel();
        if (reserved[keccak256(bytes(label))]) revert IsReserved();
        if (!available(label)) revert Taken();
        price = priceOf(label);
        if (price == 0 && !isGratis(label)) revert NoPrice();
    }

    /// @notice Golden ratio fee on a gas fee which is never a share of it
    /// @dev The digits of the golden ratio one decimal place right of the first digit of the gas fee
    function phiFee(uint256 gasFee) public pure returns (uint256) {
        if (gasFee == 0) return 0;
        uint256 place = 1;
        while (gasFee / place >= 10) place *= 10;
        return place >= 1e19 ? PHI_WAD * (place / 1e19) : PHI_WAD * place / 1e19;
    }

    /// @notice Service fee a free name is minted for in this block which is the golden ratio fee on its gas fee
    /// @dev The gas fee is taken as SERVICE_GAS at the base fee of the block so the buyer can read the exact amount
    function serviceFee() public view returns (uint256) {
        return phiFee(SERVICE_GAS * block.basefee);
    }

    /// @dev The service fee stays here with the prices for the payee and the event keeps its count since sending it in the mint would cost the buyer more gas
    function _service(uint256 fee) private {
        if (fee == 0) return;
        emit ServiceFee(payee, msg.sender, fee);
    }

    /// @dev A priced name is sovereign from its mint with no fee on top of the price
    function _paid(string calldata label, address owner, uint256 price) private returns (uint256 tokenId, address resolver) {
        if (!locked()) revert NotLocked();
        if (msg.value != price) revert WrongPayment();
        (tokenId, resolver) = _make(label, owner, price, true);
        emit Sovereign(label, owner, tokenId, 0);
    }

    function _gratis(uint256 n) private view returns (bool) {
        uint256 from = freeFrom;
        return from != 0 && n >= from;
    }

    function _fee() private view returns (uint256 fee) {
        if (!locked()) revert NotLocked();
        if (payee == address(0)) revert Closed();
        fee = sovereignFee;
        if (fee == 0) revert NoPrice();
    }

    function _make(string calldata label, address owner, uint256 price, bool sovereign) private returns (uint256 tokenId, address resolver) {
        if (owner == address(0) || owner == address(this) || owner == address(KEEPER)) revert BadOwner();
        Grant[] memory grants = new Grant[](1);
        grants[0] = Grant(owner, RESOLVER_ROLES);
        // ENSIP19 default record resolves on every EVM chain and is skipped for contract owners except EIP7702
        bytes[] memory calls = new bytes[](owner.code.length == 0 || owner.code.length == 23 ? 2 : 1);
        calls[0] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dnsName(label), uint256(60), abi.encodePacked(owner));
        if (calls.length == 2) calls[1] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dnsName(label), uint256(1 << 31), abi.encodePacked(owner));
        resolver = FACTORY.deployProxy(
            RESOLVER_IMPL,
            uint256(keccak256(abi.encodePacked(label, minted))),
            abi.encodeWithSignature("initialize((address,uint256)[],bytes[])", grants, calls)
        );
        uint64 expiry = uint64(block.timestamp) + TERM;
        if (sovereign) {
            tokenId = REGISTRY.register(label, owner, address(0), resolver, TOKEN_ROLES, expiry);
        } else {
            // grant REMOVE to KEEPER then drop its admin then transfer
            uint256 id = _id(label);
            REGISTRY.register(label, address(this), address(0), resolver, TOKEN_ROLES | REMOVE_ADMIN, expiry);
            REGISTRY.grantRoles(id, REMOVE, address(KEEPER));
            REGISTRY.revokeRoles(id, REMOVE_ADMIN, address(this));
            tokenId = REGISTRY.getTokenId(id);
            REGISTRY.unsafeTransfer(owner, tokenId, "");
        }
        unchecked { ++minted; }
        emit Minted(label, owner, msg.sender, resolver, tokenId, price, expiry);
    }
}
