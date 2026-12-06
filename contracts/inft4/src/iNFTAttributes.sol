// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IAttrAccountRegistry {
    function account(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId)
        external
        view
        returns (address);
}

interface IAttr721 {
    function ownerOf(uint256 tokenId) external view returns (address);
    function getApproved(uint256 tokenId) external view returns (address);
    function isApprovedForAll(address holder, address operator) external view returns (bool);
}

interface IAttr1155 {
    function balanceOf(address account, uint256 id) external view returns (uint256);
}

interface IAttrThot {
    function ownerOf(uint256 tokenId) external view returns (address);
    function rootOf(uint256 tokenId) external view returns (bytes32);
}

interface IAttrEvolution {
    function versionCount(uint256 tokenId) external view returns (uint256);
}

/// @title  iNFTAttributes — one place to ask "what is attribute X of this iNFT?"
/// @notice iNFT_7857 is not upgradeable, so it cannot gain new stored fields. What an agent becomes lives
///         around it: THOT tokens and other tokens held by the iNFT's own account, and plain values. This
///         registry gives each of those a name per iNFT, so another contract can read an attribute with one
///         call and without knowing where it is kept.
///
///         An attribute is one of:
///         - Value:     bytes written here;
///         - Thot:      a THOT token; it counts only while the iNFT's account holds it, and reads as its root;
///         - Token721:  a token of another ERC-721 contract (for example a dNFT); counts only while held;
///         - Token1155: a token id of an ERC-1155 contract; counts only while the account's balance is not zero;
///         - Owned:     a contract the iNFT's account owns (for example a dNFT collection the agent issues, or a
///                      tool it deployed); counts only while that contract itself says so, through `owner()` or
///                      AccessControl's default admin role;
///         - Version:   a version of the agent in iNFTEvolution (an evolutionary action); counts while that
///                      version exists, and reads as its number and whether it is the latest.
///
///         **The iNFT is never touched.** This contract only reads. Every read of another contract is a
///         staticcall with a gas cap that copies one word of the answer, so a token or an owned contract that
///         misbehaves can make its own attribute stop counting and nothing else. An attribute cannot name the
///         iNFT contract, the iNFT's account or this registry as an owned contract.
///
///         Who may name an attribute: the iNFT's holder, an approved operator, or the iNFT's own account
///         (the agent acting for itself). A held attribute stops counting the moment the token leaves the
///         account, with no transaction here. Values written by an earlier holder stay until replaced; every
///         attribute records who set it and when, so a reader can require the present holder.
///
/// @dev    Ownerless and immutable. It reads iNFT_7857, THOT and the ERC-6551 registry and changes none of them.
contract iNFTAttributes {
    enum Kind {
        None,
        Value,
        Thot,
        Token721,
        Token1155,
        Owned,
        Version
    }

    struct Attribute {
        Kind kind;
        address source; // the token contract (zero for Value)
        uint256 id;     // the token id (zero for Value)
        uint40 setAt;
        address setBy;
        bytes value;    // Value only
    }

    error NotAuthorized();
    error BadKey();
    error BadAttribute();
    error ValueTooLong();
    error NotHeld();
    error NoSuchAttribute();

    event AttributeSet(uint256 indexed tokenId, string key, Kind kind, address indexed source, uint256 id, address indexed setBy);
    event AttributeCleared(uint256 indexed tokenId, string key, address indexed clearedBy);

    uint256 public constant MAX_KEY = 64;
    uint256 public constant MAX_VALUE = 1024;
    uint256 public constant MAX_KEYS = 256;
    uint256 public constant VIEW_GAS = 100_000;

    IAttr721 public immutable inft;
    IAttrThot public immutable thot;
    IAttrAccountRegistry public immutable registry;
    address public immutable accountImplementation;
    bytes32 public immutable accountSalt;
    address public immutable evolution; // iNFTEvolution, or zero when versions are not offered

    mapping(uint256 => mapping(bytes32 => Attribute)) private _attr;
    mapping(uint256 => string[]) private _keys;
    mapping(uint256 => mapping(bytes32 => uint256)) private _index; // position in _keys, plus one

    constructor(
        address inft_,
        address thot_,
        address registry_,
        address accountImplementation_,
        bytes32 accountSalt_,
        address evolution_
    ) {
        if (inft_ == address(0) || thot_ == address(0) || registry_ == address(0) || accountImplementation_ == address(0)) {
            revert BadAttribute();
        }
        inft = IAttr721(inft_);
        thot = IAttrThot(thot_);
        registry = IAttrAccountRegistry(registry_);
        accountImplementation = accountImplementation_;
        accountSalt = accountSalt_;
        evolution = evolution_;
    }

    /// @notice The iNFT's own account: the iNFT as a wallet (created or not yet).
    function accountOf(uint256 tokenId) public view returns (address) {
        return registry.account(accountImplementation, accountSalt, block.chainid, address(inft), tokenId);
    }

    function _authorized(uint256 tokenId) private view returns (bool) {
        address holder = inft.ownerOf(tokenId);
        return msg.sender == holder || msg.sender == inft.getApproved(tokenId)
            || inft.isApprovedForAll(holder, msg.sender) || msg.sender == accountOf(tokenId);
    }

    /// @dev staticcall with a gas cap; copies one word of the answer, whatever the target returns.
    function _word(address target, bytes memory data) private view returns (bool ok, uint256 word) {
        uint256 g = VIEW_GAS;
        assembly {
            let success := staticcall(g, target, add(data, 32), mload(data), 0, 0)
            if and(success, iszero(lt(returndatasize(), 32))) {
                returndatacopy(0, 0, 32)
                word := mload(0)
                ok := 1
            }
        }
    }

    function _versions(uint256 tokenId) private view returns (uint256) {
        if (evolution == address(0)) return 0;
        (bool ok, uint256 n) = _word(evolution, abi.encodeWithSelector(IAttrEvolution.versionCount.selector, tokenId));
        return ok ? n : 0;
    }

    function _held(uint256 tokenId, Kind kind, address source, uint256 id) private view returns (bool) {
        if (kind == Kind.Value) return true;
        if (kind == Kind.Version) return id != 0 && id <= _versions(tokenId);
        address account = accountOf(tokenId);
        bool ok;
        uint256 w;
        if (kind == Kind.Token1155) {
            (ok, w) = _word(source, abi.encodeWithSelector(IAttr1155.balanceOf.selector, account, id));
            return ok && w != 0;
        }
        if (kind == Kind.Owned) {
            (ok, w) = _word(source, abi.encodeWithSelector(0x8da5cb5b)); // owner()
            if (ok && w == uint256(uint160(account))) return true;
            (ok, w) = _word(source, abi.encodeWithSelector(0x91d14854, bytes32(0), account)); // hasRole(DEFAULT_ADMIN_ROLE, account)
            return ok && w == 1;
        }
        (ok, w) = _word(source, abi.encodeWithSelector(IAttr721.ownerOf.selector, id));
        return ok && w == uint256(uint160(account));
    }

    /// @notice Name an attribute of `tokenId`, or replace the one already under `key`.
    /// @param source The contract for Token721, Token1155 and Owned; ignored for Value, Thot and Version.
    /// @param id     The token id for Thot, Token721 and Token1155; the version number for Version.
    /// @param value  The bytes for Value; must be empty otherwise.
    function set(uint256 tokenId, string calldata key, Kind kind, address source, uint256 id, bytes calldata value) external {
        if (!_authorized(tokenId)) revert NotAuthorized();
        uint256 klen = bytes(key).length;
        if (klen == 0 || klen > MAX_KEY) revert BadKey();
        if (kind == Kind.None) revert BadAttribute();
        if (kind == Kind.Value) {
            if (value.length > MAX_VALUE) revert ValueTooLong();
            source = address(0);
            id = 0;
        } else {
            if (value.length != 0) revert BadAttribute();
            if (kind == Kind.Thot) source = address(thot);
            if (kind == Kind.Version) source = evolution;
            if (kind == Kind.Owned) {
                id = 0;
                if (source == address(inft) || source == address(this) || source == accountOf(tokenId)) revert BadAttribute();
            }
            if (source == address(0) || source.code.length == 0) revert BadAttribute();
            if (!_held(tokenId, kind, source, id)) revert NotHeld();
        }
        bytes32 k = keccak256(bytes(key));
        if (_index[tokenId][k] == 0) {
            if (_keys[tokenId].length >= MAX_KEYS) revert BadKey();
            _keys[tokenId].push(key);
            _index[tokenId][k] = _keys[tokenId].length;
        }
        _attr[tokenId][k] = Attribute(kind, source, id, uint40(block.timestamp), msg.sender, value);
        emit AttributeSet(tokenId, key, kind, source, id, msg.sender);
    }

    function clear(uint256 tokenId, string calldata key) external {
        if (!_authorized(tokenId)) revert NotAuthorized();
        bytes32 k = keccak256(bytes(key));
        uint256 at = _index[tokenId][k];
        if (at == 0) revert NoSuchAttribute();
        string[] storage keys = _keys[tokenId];
        uint256 last = keys.length;
        if (at != last) {
            string memory moved = keys[last - 1];
            keys[at - 1] = moved;
            _index[tokenId][keccak256(bytes(moved))] = at;
        }
        keys.pop();
        delete _index[tokenId][k];
        delete _attr[tokenId][k];
        emit AttributeCleared(tokenId, key, msg.sender);
    }

    /// @notice The attribute under `key`. `counts` is false when there is none, or when it names a token the
    ///         iNFT's account no longer holds. `current` is the value: the bytes for Value, the THOT's root
    ///         for Thot (abi-encoded bytes32; or (source, id) when the THOT contract has no rootOf), abi.encode(version, isLatest) for Version, and
    ///         abi.encode(source, id) for the other kinds.
    function get(uint256 tokenId, string calldata key)
        external
        view
        returns (bool counts, Attribute memory attribute, bytes memory current)
    {
        attribute = _attr[tokenId][keccak256(bytes(key))];
        if (attribute.kind == Kind.None) return (false, attribute, current);
        counts = _held(tokenId, attribute.kind, attribute.source, attribute.id);
        if (attribute.kind == Kind.Value) {
            current = attribute.value;
        } else if (attribute.kind == Kind.Thot) {
            (bool ok, uint256 root) = _word(address(thot), abi.encodeWithSelector(IAttrThot.rootOf.selector, attribute.id));
            // A THOT contract without rootOf (THOT_v1) still counts while held; it reads as (source, id).
            current = ok ? abi.encode(bytes32(root)) : abi.encode(attribute.source, attribute.id);
        } else if (attribute.kind == Kind.Version) {
            current = abi.encode(attribute.id, attribute.id == _versions(tokenId));
        } else {
            current = abi.encode(attribute.source, attribute.id);
        }
    }

    /// @notice True when `key` is set and, for a held attribute, the iNFT's account still holds the token.
    function has(uint256 tokenId, string calldata key) external view returns (bool) {
        Attribute storage a = _attr[tokenId][keccak256(bytes(key))];
        return a.kind != Kind.None && _held(tokenId, a.kind, a.source, a.id);
    }

    /// @notice True when `key` counts and was set by the iNFT's present holder or its account.
    function hasFromHolder(uint256 tokenId, string calldata key) external view returns (bool) {
        Attribute storage a = _attr[tokenId][keccak256(bytes(key))];
        if (a.kind == Kind.None || !_held(tokenId, a.kind, a.source, a.id)) return false;
        return a.setBy == inft.ownerOf(tokenId) || a.setBy == accountOf(tokenId);
    }

    function keysOf(uint256 tokenId) external view returns (string[] memory) {
        return _keys[tokenId];
    }
}
