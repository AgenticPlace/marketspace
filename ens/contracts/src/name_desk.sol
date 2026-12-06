// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NameDesk: registers subnames of one wrapped ENS name, and can do nothing else.
/// @notice The holder of a wrapped .eth name (ENSv1 NameWrapper) approves this contract on the NameWrapper. The
///         approval covers every name the holder has there, so this contract is written to touch exactly one: PARENT.
///         It only creates subnames that do not exist yet. It has no function that transfers, unwraps, renews or
///         changes PARENT, burns a fuse, or overwrites an existing subname.
/// @dev    Control follows the name: whoever holds PARENT in the NameWrapper is the only account that can name the
///         desk (the account allowed to register). There is no owner variable and nothing to upgrade. The holder
///         stops everything at any time by revoking the approval on the NameWrapper, or with setDesk(address(0)).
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

contract NameDesk {
    INameWrapper public immutable WRAPPER;
    IRegistry public immutable REGISTRY;
    address public immutable RESOLVER;
    bytes32 public immutable PARENT;

    /// @notice The only account that may register. Set by the holder of PARENT.
    address public desk;
    /// @notice How many subnames this contract has registered.
    uint256 public registered;

    event DeskSet(address indexed desk, address indexed by);
    event Registered(bytes32 indexed node, string label, address indexed owner);

    error NotHolder();
    error NotDesk();
    error Taken();
    error BadLabel();
    error BadOwner();

    constructor(INameWrapper wrapper, IRegistry registry, address resolver, bytes32 parent) {
        WRAPPER = wrapper;
        REGISTRY = registry;
        RESOLVER = resolver;
        PARENT = parent;
    }

    /// @notice The account that holds PARENT in the NameWrapper now.
    function holder() public view returns (address) {
        return WRAPPER.ownerOf(uint256(PARENT));
    }

    /// @notice Name the account that may register, or address(0) to close the desk. Only the holder of PARENT.
    function setDesk(address newDesk) external {
        if (msg.sender != holder()) revert NotHolder();
        desk = newDesk;
        emit DeskSet(newDesk, msg.sender);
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

    /// @notice Register label.PARENT to `owner`, with its address record pointing at `owner`. Only the desk.
    /// @dev    Three calls: the subname is created held by this contract, its address record is written, and it is
    ///         handed to `owner`. If `owner` is a contract that cannot receive ERC-1155 tokens, everything reverts.
    function register(string calldata label, address owner) external returns (bytes32 node) {
        if (msg.sender != desk) revert NotDesk();
        if (owner == address(0) || owner == address(this)) revert BadOwner();
        if (!valid(label)) revert BadLabel();
        if (!available(label)) revert Taken();
        node = WRAPPER.setSubnodeRecord(PARENT, label, address(this), RESOLVER, 0, 0, 0);
        IAddrResolver(RESOLVER).setAddr(node, owner);
        WRAPPER.setSubnodeRecord(PARENT, label, owner, RESOLVER, 0, 0, 0);
        unchecked { ++registered; }
        emit Registered(node, label, owner);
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
