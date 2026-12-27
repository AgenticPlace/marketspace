// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title AgentSlots: agent names below a mindx.eth name, agent.yourname.mindx.eth
/// @notice The holder of yourname.mindx.eth opens a space, which is an ENS UserRegistry of its own, and mints agent
///         names in it. Three are included. More slots are bought once and stay: a pack of 1,000 for 0.87 USD, or any
///         number of single slots for 0.0011523 USD each, up to 100,000 in all. Each mint and each purchase also pays
///         the PHIfee, by the rule of the mindx.eth minter.
/// @dev    Rights follow the name: every call asks the mindx.eth registry who holds it now. Slots and agents belong to
///         the space, and count while the name points at it. So a sold name takes them along, a name made sovereign
///         keeps them, and a name removed and minted again starts with none. The money waits here for whoever the
///         mindx.eth minter names as payee, and can go nowhere else. No owner, no import, not upgradeable.
///         ENS lets a holder point a name at a registry of their own instead. The limit is a rule of this service.
interface IRegistry {
    function register(string calldata label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256);
    function unregister(uint256 anyId) external;
    function renew(uint256 anyId, uint64 expiry) external;
    function setParent(address parent, string calldata label) external;
    function findOwner(string calldata label) external view returns (address);
    function getSubregistry(string calldata label) external view returns (address);
    function getExpiry(uint256 anyId) external view returns (uint64);
    function isApprovedForAll(address owner, address operator) external view returns (bool);
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

interface IMinter {
    function REGISTRY() external view returns (address);
    function FACTORY() external view returns (address);
    function RESOLVER_IMPL() external view returns (address);
    function parentDns() external view returns (bytes memory);
    function payee() external view returns (address);
    function phiFee(uint256 gasFee) external pure returns (uint256);
    function valid(string calldata label) external pure returns (bool);
}

interface IFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80);
}

interface ICoin {
    function decimals() external view returns (uint8);
    function balanceOf(address) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

contract AgentSlots {
    struct Grant {
        address account;
        uint256 roleBitmap;
    }

    struct Space {
        bytes32 name;
        address opener;
        uint32 used;
        uint32 bought;
    }

    IMinter public immutable MINTER;
    /// @dev mindx.eth's own registry, which says who holds yourname
    IRegistry public immutable REGISTRY;
    IVerifiableFactory public immutable RESOLVER_FACTORY;
    address public immutable RESOLVER_IMPL;
    IVerifiableFactory public immutable REGISTRY_FACTORY;
    address public immutable REGISTRY_IMPL;
    /// @dev Chainlink, US dollars for one ETH
    IFeed public immutable FEED;
    uint256 private immutable FEED_UNIT;
    bytes public parentDns;

    uint256 public constant INCLUDED = 3;
    uint256 public constant PACK = 1_000;
    uint256 public constant MOST = 100_000;
    /// @dev US dollars to 18 decimals. A single slot is 0.11523 cents
    uint256 public constant PACK_USD = 0.87e18;
    uint256 public constant SINGLE_USD = 0.0011523e18;
    /// @dev The oldest price of ETH that is still used. The feed is renewed at least hourly
    uint256 public constant FRESH = 2 hours;
    /// @dev Gas the PHIfee is worked out on, close to what each call uses
    uint256 public constant MINT_GAS = 600_000;
    uint256 public constant SLOTS_GAS = 100_000;

    /// @dev What an agent's holder may do with its token: SET_SUBREGISTRY and SET_RESOLVER with their admins, and move it
    uint256 public constant TOKEN_ROLES = (1 << 20) | ((1 << 20) << 128) | (1 << 24) | ((1 << 24) << 128) | ((1 << 28) << 128);
    uint256 public constant RESOLVER_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;
    /// @dev What this contract may do in a space: register, set the parent once, remove and renew. Never upgrade it
    uint256 private constant SPACE_ROLES = (1 << 0) | (1 << 8) | (1 << 12) | (1 << 16);

    mapping(address => Space) public spaces;
    /// @notice The newest space made for a name, by the hash of its label. It counts only once the name points at it
    mapping(bytes32 => address) public newest;
    /// @dev An agent label that takes up a slot of a space
    mapping(address => mapping(bytes32 => bool)) public taken;
    /// @notice Coins taken at one US dollar
    mapping(address => bool) public coins;
    uint256 private made;
    uint256 private lock = 1;

    event Opened(string label, address indexed holder, address indexed space);
    event AgentMinted(address indexed space, string label, string agent, address indexed owner, address resolver, uint256 tokenId, uint256 fee, uint64 expiry);
    event AgentRetired(address indexed space, string label, string agent, address indexed by);
    event SlotsBought(address indexed space, string label, address indexed payer, uint256 packs, uint256 singles, uint256 limit, address coin, uint256 paid, uint256 fee);
    event CoinSet(address indexed coin, bool on);
    event Redeemed(address indexed coin, address indexed payee, uint256 amount);

    error NotHolder();
    error NotPayee();
    error NoSpace();
    error AlreadyOpen();
    error BadLabel();
    error BadOwner();
    error NoSlot();
    error NotMinted();
    error TooMany();
    error WrongPayment();
    error BadCoin();
    error StalePrice();
    error TransferFailed();
    error Reentered();

    constructor(IMinter minter, IVerifiableFactory registryFactory, address registryImpl, IFeed feed, address[] memory dollars) {
        MINTER = minter;
        REGISTRY = IRegistry(minter.REGISTRY());
        RESOLVER_FACTORY = IVerifiableFactory(minter.FACTORY());
        RESOLVER_IMPL = minter.RESOLVER_IMPL();
        parentDns = minter.parentDns();
        REGISTRY_FACTORY = registryFactory;
        REGISTRY_IMPL = registryImpl;
        FEED = feed;
        FEED_UNIT = 10 ** feed.decimals();
        for (uint256 i; i < dollars.length; ++i) _coin(dollars[i], true);
    }

    modifier once() {
        if (lock != 1) revert Reentered();
        lock = 2;
        _;
        lock = 1;
    }

    // ---- reading ----

    /// @notice The space a name points at: how many slots are used, and how many it has. Zero when it points at none
    function spaceOf(string calldata label) public view returns (address space, uint256 used, uint256 limit) {
        space = REGISTRY.getSubregistry(label);
        Space storage s = spaces[space];
        if (space == address(0) || s.name != keccak256(bytes(label))) return (address(0), 0, 0);
        return (space, s.used, limitOf(space));
    }

    function limitOf(address space) public view returns (uint256 n) {
        if (spaces[space].name == 0) return 0;
        n = INCLUDED + spaces[space].bought;
    }

    /// @notice What slots cost in a coin, without the PHIfee. The zero address is ETH
    function priceOf(uint256 packs, uint256 singles, address coin) public view returns (uint256) {
        if (packs > MOST || singles > MOST) revert TooMany();
        uint256 usd = packs * PACK_USD + singles * SINGLE_USD;
        if (coin == address(0)) {
            (, int256 answer,, uint256 at,) = FEED.latestRoundData();
            if (answer <= 0 || at + FRESH < block.timestamp) revert StalePrice();
            return _up(usd * FEED_UNIT, uint256(answer));
        }
        if (!coins[coin]) revert BadCoin();
        return _up(usd, 10 ** (18 - ICoin(coin).decimals()));
    }

    /// @notice The PHIfee of a mint and of a purchase in this block. A free read often runs at a base fee of zero and
    ///         answers zero, so work it out from the block's base fee with the minter's phiFee
    function mintFee() public view returns (uint256) {
        return MINTER.phiFee(MINT_GAS * block.basefee);
    }

    function slotsFee() public view returns (uint256) {
        return MINTER.phiFee(SLOTS_GAS * block.basefee);
    }

    // ---- the holder of the name ----

    /// @notice Make a space for a name. The holder then points the name at it with setSubregistry on REGISTRY
    function begin(string calldata label) external once returns (address space) {
        space = _begin(label);
    }

    /// @notice Make a space and mint its first agent in one transaction. It answers once the name points at the space
    function beginWith(string calldata label, string calldata agent, address owner) external payable once returns (address space, uint256 tokenId, address resolver) {
        space = _begin(label);
        (tokenId, resolver) = _mint(space, label, agent, owner);
    }

    /// @notice Mint agent.label.mindx.eth to an owner, with a resolver of its own, for exactly the PHIfee
    function mint(string calldata label, string calldata agent, address owner) external payable once returns (uint256 tokenId, address resolver) {
        _onlyHolder(label);
        return _mint(_open(label), label, agent, owner);
    }

    /// @notice Remove an agent name. Its slot is free again
    function retire(string calldata label, string calldata agent) external once {
        _onlyHolder(label);
        address space = _open(label);
        bytes32 key = keccak256(bytes(agent));
        if (!taken[space][key]) revert NotMinted();
        taken[space][key] = false;
        --spaces[space].used;
        if (IRegistry(space).findOwner(agent) != address(0)) IRegistry(space).unregister(uint256(key));
        emit AgentRetired(space, label, agent, msg.sender);
    }

    /// @notice Bring an agent's end date up to that of the name above it. Anyone may
    function extend(string calldata label, string calldata agent) external once {
        address space = _open(label);
        if (!taken[space][keccak256(bytes(agent))]) revert NotMinted();
        IRegistry(space).renew(uint256(keccak256(bytes(agent))), REGISTRY.getExpiry(uint256(keccak256(bytes(label)))));
    }

    // ---- slots ----

    /// @notice PAImint: buy packs, single slots or both for a name, once and for good. Anyone may pay. The PHIfee is
    ///         always in ETH. Exactly the price goes through, and nothing else does. The last pack fills up to MOST
    function paiMint(string calldata label, uint256 packs, uint256 singles, address coin) external payable once returns (uint256 limit) {
        address space = _open(label);
        uint256 price = priceOf(packs, singles, coin);
        if (price == 0) revert WrongPayment();
        limit = limitOf(space);
        uint256 wanted = limit + packs * PACK + singles;
        if (limit >= MOST || (wanted > MOST && (singles != 0 || wanted - MOST >= PACK))) revert TooMany();
        limit = wanted > MOST ? MOST : wanted;
        spaces[space].bought = uint32(limit - INCLUDED);
        uint256 fee = slotsFee();
        if (msg.value != (coin == address(0) ? price + fee : fee)) revert WrongPayment();
        if (coin != address(0)) {
            uint256 before = ICoin(coin).balanceOf(address(this));
            _call(coin, abi.encodeCall(ICoin.transferFrom, (msg.sender, address(this), price)));
            if (ICoin(coin).balanceOf(address(this)) < before + price) revert WrongPayment();
        }
        emit SlotsBought(space, label, msg.sender, packs, singles, limit, coin, price, fee);
    }

    // ---- the payee ----

    /// @notice Send everything held in a coin to the payee of the mindx.eth minter. Anyone may ask; it goes nowhere else
    function redeem(address coin) external once returns (uint256 amount) {
        address to = MINTER.payee();
        if (to == address(0)) revert NotPayee();
        if (coin == address(0)) {
            amount = address(this).balance;
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert TransferFailed();
        } else {
            amount = ICoin(coin).balanceOf(address(this));
            _call(coin, abi.encodeCall(ICoin.transfer, (to, amount)));
        }
        emit Redeemed(coin, to, amount);
    }

    /// @notice Take another coin worth one US dollar, such as PAI once it is on this chain, or stop taking one
    function setCoin(address coin, bool on) external {
        if (msg.sender != MINTER.payee()) revert NotPayee();
        _coin(coin, on);
    }

    // ---- inside ----

    function _onlyHolder(string calldata label) private view {
        address holder = REGISTRY.findOwner(label);
        if (holder == address(0) || (msg.sender != holder && !REGISTRY.isApprovedForAll(holder, msg.sender))) revert NotHolder();
    }

    function _open(string calldata label) private view returns (address space) {
        (space,,) = spaceOf(label);
        if (space == address(0)) revert NoSpace();
    }

    function _begin(string calldata label) private returns (address space) {
        _onlyHolder(label);
        (space,,) = spaceOf(label);
        if (space != address(0)) revert AlreadyOpen();
        Grant[] memory grants = new Grant[](1);
        grants[0] = Grant(address(this), SPACE_ROLES);
        space = REGISTRY_FACTORY.deployProxy(REGISTRY_IMPL, _salt(label), abi.encodeWithSignature("initialize((address,uint256)[])", grants));
        bytes32 name = keccak256(bytes(label));
        spaces[space] = Space(name, msg.sender, 0, 0);
        newest[name] = space;
        IRegistry(space).setParent(address(REGISTRY), label);
        emit Opened(label, msg.sender, space);
    }

    function _mint(address space, string calldata label, string calldata agent, address owner) private returns (uint256 tokenId, address resolver) {
        if (!MINTER.valid(agent)) revert BadLabel();
        if (owner == address(0) || owner == address(this) || owner == space) revert BadOwner();
        uint256 fee = mintFee();
        if (msg.value != fee) revert WrongPayment();
        bytes32 key = keccak256(bytes(agent));
        // an agent that ran out still has its slot
        if (!taken[space][key]) {
            if (spaces[space].used >= limitOf(space)) revert NoSlot();
            taken[space][key] = true;
            ++spaces[space].used;
        }
        bytes memory dns = abi.encodePacked(uint8(bytes(agent).length), agent, uint8(bytes(label).length), label, parentDns);
        Grant[] memory grants = new Grant[](1);
        grants[0] = Grant(owner, RESOLVER_ROLES);
        // ENSIP-19's address for every EVM chain is left out for a contract, which may not exist there (EIP-7702 is a wallet)
        bytes[] memory calls = new bytes[](owner.code.length == 0 || owner.code.length == 23 ? 2 : 1);
        calls[0] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dns, uint256(60), abi.encodePacked(owner));
        if (calls.length == 2) calls[1] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", dns, uint256(1 << 31), abi.encodePacked(owner));
        resolver = RESOLVER_FACTORY.deployProxy(RESOLVER_IMPL, _salt(agent), abi.encodeWithSignature("initialize((address,uint256)[],bytes[])", grants, calls));
        uint64 expiry = REGISTRY.getExpiry(uint256(keccak256(bytes(label))));
        tokenId = IRegistry(space).register(agent, owner, address(0), resolver, TOKEN_ROLES, expiry);
        emit AgentMinted(space, label, agent, owner, resolver, tokenId, fee, expiry);
    }

    function _salt(string calldata label) private returns (uint256) {
        return uint256(keccak256(abi.encode(label, ++made)));
    }

    function _coin(address coin, bool on) private {
        if (on && (coin.code.length == 0 || ICoin(coin).decimals() > 18)) revert BadCoin();
        coins[coin] = on;
        emit CoinSet(coin, on);
    }

    function _up(uint256 a, uint256 b) private pure returns (uint256) {
        return (a + b - 1) / b;
    }

    /// @dev Some coins, USDT among them, answer nothing
    function _call(address coin, bytes memory data) private {
        (bool ok, bytes memory ret) = coin.call(data);
        if (!ok || coin.code.length == 0 || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
