// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IERC1155Receiver} from "@openzeppelin/contracts/token/ERC1155/IERC1155Receiver.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC6551Account, IERC6551Executable} from "./interfaces/IERC6551.sol";

/// @title  iNFTAccount — the iNFT as a wallet (an ERC-6551 token-bound account)
/// @notice Every iNFT has an account address, derived by the ERC6551Registry from the token. The account
///         holds anything a wallet holds: ETH, ERC-20s, ERC-721s (other iNFTs, and the THOT memories that
///         make up the agent's intelligence) and ERC-1155s. Whoever holds the iNFT controls the account,
///         and control moves with the token, through `transferWithSealedKey` like the token itself.
///
///         Modular and extensible, without delegatecall:
///         - **Modules** are addresses the holder lets act for the account, each scoped to (target, selector)
///           pairs with an expiry, plus an optional ETH allowance. A module is how an agent's runtime, a
///           service or another contract operates the account within limits the holder set.
///         - **Handlers** extend the account's interface: the holder maps a function selector to a handler
///           contract, which the account `staticcall`s, so a handler can answer (new receiver hooks, custom
///           views) but can never change state.
///         - **Interfaces** the holder declares are reported by `supportsInterface`.
///         Every grant is keyed by the holder who made it: a new holder starts with no modules, handlers or
///         declared interfaces, without anything having to be cleared.
///
///         **Owned contracts: the agent expands and contracts.** A contract can own contracts, and so can an
///         iNFT. The holder has the account adopt a contract it owns (Ownable, Ownable2Step via
///         `acceptOwnership`, or AccessControl's default admin), deploy a new one that it owns (CREATE2 from the
///         account), release one to a new owner, renounce one, or forget one. Ownership is read back from the
///         contract before any record changes. The record belongs to the account, not the holder, so owned
///         contracts move with the iNFT.
///
///         **An owned contract cannot corrupt its owner.** The account never delegatecalls, so no contract runs
///         code against its storage. Every state-changing entry point is non-reentrant and answers only to the
///         holder (or a module within its grant), so an owned contract calling back gets nothing. Ownership calls
///         neither bubble nor copy the target's return data (no return bombs), and reads are gas-capped. The
///         account refuses to adopt itself or its own token contract (a control cycle). Modules cannot move an
///         owned contract's ownership without a grant naming that exact contract and selector: wildcards don't
///         count there.
///
/// @dev    Deployed once as an implementation; each account is an ERC-1167 proxy created by the registry
///         with (salt, chainId, tokenContract, tokenId) appended to its code. Only operation 0 (CALL) is
///         supported. Hardening standard: no tx.origin, no code-length checks, no delegatecall, signatures
///         through SignatureChecker (ECDSA or ERC-1271). The standard's rule against user-chosen call targets
///         is waived for `execute` by design: an account exists to call what its holder chooses. Modules,
///         which are not the holder, are held to it: allowlisted target and selector.
contract iNFTAccount is
    IERC165,
    IERC1271,
    IERC6551Account,
    IERC6551Executable,
    IERC721Receiver,
    IERC1155Receiver,
    ReentrancyGuard
{
    struct Call {
        address to;
        uint256 value;
        bytes data;
    }

    /// @notice Wildcards for module grants. A grant on ANY_TARGET or ANY_SELECTOR is explicit, never implied.
    address public constant ANY_TARGET = address(0);
    bytes4 public constant ANY_SELECTOR = 0xffffffff;
    /// @notice Selector recorded for a call with no calldata (a plain ETH transfer).
    bytes4 public constant NO_SELECTOR = 0x00000000;
    uint256 public constant MAX_BATCH = 32;
    /// @notice How many contracts one agent can own on record. Bounded so no list can grow without limit.
    uint256 public constant MAX_OWNED = 64;
    /// @notice Gas for each read of an owned contract (owner(), pendingOwner(), hasRole()).
    uint256 public constant VIEW_GAS = 100_000;

    enum OwnershipKind { NONE, OWNABLE, ACCESS_CONTROL }

    bytes4 private constant OWNER_SEL = 0x8da5cb5b;          // owner()
    bytes4 private constant PENDING_OWNER_SEL = 0xe30c3978;  // pendingOwner()
    bytes4 private constant ACCEPT_SEL = 0x79ba5097;         // acceptOwnership()
    bytes4 private constant TRANSFER_SEL = 0xf2fde38b;       // transferOwnership(address)
    bytes4 private constant RENOUNCE_SEL = 0x715018a6;       // renounceOwnership()
    bytes4 private constant HAS_ROLE_SEL = 0x91d14854;       // hasRole(bytes32,address)
    bytes4 private constant GRANT_SEL = 0x2f2ff15d;          // grantRole(bytes32,address)
    bytes4 private constant REVOKE_SEL = 0xd547741f;         // revokeRole(bytes32,address)
    bytes4 private constant RENOUNCE_ROLE_SEL = 0x36568abe;  // renounceRole(bytes32,address)

    address private immutable _implementation;
    uint256 private _state;

    // holder => module => target => selector => expiry (0 = no grant)
    mapping(address => mapping(address => mapping(address => mapping(bytes4 => uint64)))) private _grants;
    // holder => module => wei the module may still send
    mapping(address => mapping(address => uint256)) private _ethAllowance;
    // holder => selector => handler
    mapping(address => mapping(bytes4 => address)) private _handlers;
    // holder => interface id => declared
    mapping(address => mapping(bytes4 => bool)) private _interfaces;
    // the contracts this account owns, on record (account-level: they move with the iNFT)
    address[] private _owned;
    mapping(address => uint256) private _ownedIndex; // 1-based; 0 = not on record
    mapping(address => OwnershipKind) private _ownedKind;

    event Executed(address indexed by, address indexed to, uint256 value, bytes4 selector);
    event ModulePermissionSet(address indexed holder, address indexed module, address indexed target, bytes4 selector, uint64 expiresAt);
    event ModuleEthAllowanceSet(address indexed holder, address indexed module, uint256 amount);
    event HandlerSet(address indexed holder, bytes4 indexed selector, address handler);
    event InterfaceDeclared(address indexed holder, bytes4 indexed interfaceId, bool supported);
    event ContractAdopted(address indexed target, OwnershipKind kind);
    event ContractDeployed(address indexed target, bytes32 salt, OwnershipKind kind);
    event ContractReleased(address indexed target, address indexed newOwner);
    event ContractReleasePending(address indexed target, address indexed newOwner);
    event ContractRenounced(address indexed target);
    event ContractForgotten(address indexed target);

    error NotHolder(address caller);
    error NotPermitted(address module, address target, bytes4 selector);
    error EthAllowanceExceeded(address module, uint256 value, uint256 allowance);
    error OnlyCallOperation(uint8 operation);
    error BatchTooLong(uint256 length);
    error SelfCall();
    error OwnTokenRefused();
    error ImplementationOnly();
    error ZeroAddress();
    error NoHandler(bytes4 selector);
    error PastExpiry(uint64 expiresAt);
    error BadOwnedTarget(address target);
    error AlreadyOwnedOnRecord(address target);
    error NotOwnedOnRecord(address target);
    error TooManyOwned();
    error NotOwnedByAccount(address target);
    error OwnershipCallFailed(address target, bytes4 selector);
    error OwnershipNotMoved(address target);
    error StillOwned(address target);
    error DeployFailed();
    error OwnershipSelectorNeedsExactGrant(address target, bytes4 selector);

    constructor() {
        _implementation = address(this);
    }

    receive() external payable override {}

    // ───────────────────────── ERC-6551 ─────────────────────────

    /// @inheritdoc IERC6551Account
    function token() public view override returns (uint256 chainId, address tokenContract, uint256 tokenId) {
        bytes memory footer = new bytes(0x60);
        assembly {
            // The registry's footer: salt (0x2d..0x4d), then chainId, tokenContract, tokenId.
            extcodecopy(address(), add(footer, 0x20), 0x4d, 0x60)
        }
        return abi.decode(footer, (uint256, address, uint256));
    }

    /// @notice The current holder of the bound token, or address(0) if the token lives on another chain,
    ///         is burned, or the token contract does not answer. Assets in an account whose token is burned
    ///         are stranded: burn an iNFT only after emptying its account.
    function owner() public view returns (address) {
        if (address(this) == _implementation) return address(0);
        (uint256 chainId, address tokenContract, uint256 tokenId) = token();
        if (chainId != block.chainid) return address(0);
        try IERC721(tokenContract).ownerOf(tokenId) returns (address holder) {
            return holder;
        } catch {
            return address(0);
        }
    }

    /// @inheritdoc IERC6551Account
    function state() external view override returns (uint256) {
        return _state;
    }

    /// @inheritdoc IERC6551Account
    function isValidSigner(address signer, bytes calldata) external view override returns (bytes4) {
        address holder = owner();
        if (holder != address(0) && signer == holder) return IERC6551Account.isValidSigner.selector;
        return bytes4(0);
    }

    /// @notice ERC-1271: a signature by the holder (an EOA, or a contract wallet through its own ERC-1271)
    ///         is the account's signature. As with any token-bound account, the same raw hash signed by a
    ///         holder of several accounts is valid for each; protocols should hash the account address in.
    function isValidSignature(bytes32 hash, bytes calldata signature) external view override returns (bytes4) {
        address holder = owner();
        if (holder != address(0) && SignatureChecker.isValidSignatureNow(holder, hash, signature)) {
            return IERC1271.isValidSignature.selector;
        }
        return bytes4(0xffffffff);
    }

    /// @inheritdoc IERC6551Executable
    /// @dev The holder calls anything. Operation 0 (CALL) only.
    function execute(address to, uint256 value, bytes calldata data, uint8 operation)
        external
        payable
        override
        nonReentrant
        returns (bytes memory)
    {
        if (operation != 0) revert OnlyCallOperation(operation);
        _requireHolder();
        ++_state;
        return _call(to, value, data);
    }

    /// @notice Several calls by the holder in one transaction, all or nothing.
    function executeBatch(Call[] calldata calls) external payable nonReentrant returns (bytes[] memory results) {
        if (calls.length > MAX_BATCH) revert BatchTooLong(calls.length);
        _requireHolder();
        ++_state;
        results = new bytes[](calls.length);
        for (uint256 i; i < calls.length; ++i) {
            results[i] = _call(calls[i].to, calls[i].value, calls[i].data);
        }
    }

    // ───────────────────────── modules ─────────────────────────

    /// @notice A module acts for the account within the holder's grant for (target, selector).
    function executeFromModule(address to, uint256 value, bytes calldata data)
        external
        nonReentrant
        returns (bytes memory)
    {
        if (to == address(this)) revert SelfCall();
        address holder = owner();
        if (holder == address(0)) revert NotHolder(msg.sender);
        bytes4 selector = data.length >= 4 ? bytes4(data[:4]) : NO_SELECTOR;
        if (!_permitted(holder, msg.sender, to, selector)) revert NotPermitted(msg.sender, to, selector);
        // Moving an owned contract's ownership needs a grant naming that contract and that selector exactly.
        if (_ownedIndex[to] != 0 && _isOwnershipSelector(selector)
            && _grants[holder][msg.sender][to][selector] <= block.timestamp) {
            revert OwnershipSelectorNeedsExactGrant(to, selector);
        }
        if (value != 0) {
            uint256 allowance = _ethAllowance[holder][msg.sender];
            if (value > allowance) revert EthAllowanceExceeded(msg.sender, value, allowance);
            _ethAllowance[holder][msg.sender] = allowance - value;
        }
        ++_state;
        return _call(to, value, data);
    }

    /// @notice The holder grants (expiresAt in the future) or revokes (expiresAt 0) a module's permission to
    ///         call `selector` on `target`. ANY_TARGET and ANY_SELECTOR are explicit wildcards.
    function setModulePermission(address module, address target, bytes4 selector, uint64 expiresAt)
        external
        nonReentrant
    {
        address holder = _requireHolder();
        if (module == address(0)) revert ZeroAddress();
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert PastExpiry(expiresAt);
        _grants[holder][module][target][selector] = expiresAt;
        ++_state;
        emit ModulePermissionSet(holder, module, target, selector, expiresAt);
    }

    /// @notice The holder sets how much ETH a module may still send (replaces, does not add).
    function setModuleEthAllowance(address module, uint256 amount) external nonReentrant {
        address holder = _requireHolder();
        if (module == address(0)) revert ZeroAddress();
        _ethAllowance[holder][module] = amount;
        ++_state;
        emit ModuleEthAllowanceSet(holder, module, amount);
    }

    function isModulePermitted(address module, address target, bytes4 selector) external view returns (bool) {
        address holder = owner();
        return holder != address(0) && _permitted(holder, module, target, selector);
    }

    function moduleEthAllowance(address module) external view returns (uint256) {
        return _ethAllowance[owner()][module];
    }


    // ───────────────────────── owned contracts ─────────────────────────

    /// @notice Put a contract this account owns on record. If the contract is Ownable2Step and this account
    ///         is its pending owner, the account accepts ownership first. Ownership is read back before the
    ///         record is written.
    function adoptContract(address target) external nonReentrant returns (OwnershipKind kind) {
        _requireHolder();
        _checkOwnedTarget(target);
        if (_ownedIndex[target] != 0) revert AlreadyOwnedOnRecord(target);
        if (_owned.length >= MAX_OWNED) revert TooManyOwned();
        kind = _detect(target);
        if (kind == OwnershipKind.NONE) {
            (bool ok, address pending) = _readAddress(target, PENDING_OWNER_SEL);
            if (ok && pending == address(this)) {
                _ownershipCall(target, abi.encodeWithSelector(ACCEPT_SEL));
                kind = _detect(target);
            }
        }
        if (kind == OwnershipKind.NONE) revert NotOwnedByAccount(target);
        _record(target, kind);
        ++_state;
        emit ContractAdopted(target, kind);
    }

    /// @notice Deploy a contract from this account with CREATE2 (its address depends on the account, the salt
    ///         and the code). If it names the account as its owner or admin, it goes on record at once.
    function deployContract(bytes32 salt, bytes calldata initCode, uint256 value)
        external
        payable
        nonReentrant
        returns (address deployed)
    {
        _requireHolder();
        if (initCode.length == 0) revert DeployFailed();
        bytes memory code = initCode;
        assembly {
            deployed := create2(value, add(code, 0x20), mload(code), salt)
        }
        if (deployed == address(0)) revert DeployFailed();
        OwnershipKind kind = _detect(deployed);
        if (kind != OwnershipKind.NONE && _owned.length < MAX_OWNED) _record(deployed, kind);
        ++_state;
        emit ContractDeployed(deployed, salt, kind);
    }

    /// @notice Hand an owned contract to `newOwner`. Ownable moves at once; Ownable2Step waits for the new
    ///         owner to accept (the record stays until `sync` sees it gone); AccessControl grants the admin
    ///         role to `newOwner` and renounces it here.
    function releaseContract(address target, address newOwner) external nonReentrant {
        _requireHolder();
        OwnershipKind kind = _ownedKind[target];
        if (kind == OwnershipKind.NONE) revert NotOwnedOnRecord(target);
        if (newOwner == address(0) || newOwner == address(this)) revert ZeroAddress();
        if (kind == OwnershipKind.OWNABLE) {
            _ownershipCall(target, abi.encodeWithSelector(TRANSFER_SEL, newOwner));
            (bool ok, address o) = _readAddress(target, OWNER_SEL);
            if (ok && o == newOwner) {
                _unrecord(target);
                emit ContractReleased(target, newOwner);
            } else {
                (bool pk, address pending) = _readAddress(target, PENDING_OWNER_SEL);
                if (!(pk && pending == newOwner)) revert OwnershipNotMoved(target);
                emit ContractReleasePending(target, newOwner);
            }
        } else {
            _ownershipCall(target, abi.encodeWithSelector(GRANT_SEL, bytes32(0), newOwner));
            _ownershipCall(target, abi.encodeWithSelector(RENOUNCE_ROLE_SEL, bytes32(0), address(this)));
            if (!_hasAdminRole(target, newOwner) || _hasAdminRole(target, address(this))) revert OwnershipNotMoved(target);
            _unrecord(target);
            emit ContractReleased(target, newOwner);
        }
        ++_state;
    }

    /// @notice Give up an owned contract for good: renounceOwnership, or renounce the admin role.
    function renounceContract(address target) external nonReentrant {
        _requireHolder();
        OwnershipKind kind = _ownedKind[target];
        if (kind == OwnershipKind.NONE) revert NotOwnedOnRecord(target);
        if (kind == OwnershipKind.OWNABLE) {
            _ownershipCall(target, abi.encodeWithSelector(RENOUNCE_SEL));
        } else {
            _ownershipCall(target, abi.encodeWithSelector(RENOUNCE_ROLE_SEL, bytes32(0), address(this)));
        }
        if (_detect(target) != OwnershipKind.NONE) revert OwnershipNotMoved(target);
        _unrecord(target);
        ++_state;
        emit ContractRenounced(target);
    }

    /// @notice Drop a contract from the record without touching it (e.g. one that misbehaves). The holder only.
    function forgetContract(address target) external nonReentrant {
        _requireHolder();
        if (_ownedIndex[target] == 0) revert NotOwnedOnRecord(target);
        _unrecord(target);
        ++_state;
        emit ContractForgotten(target);
    }

    /// @notice Anyone may clear a record the chain no longer supports (ownership moved elsewhere). It only
    ///         ever removes, and only what the contract itself says is no longer this account's.
    function sync(address target) external nonReentrant {
        if (_ownedIndex[target] == 0) revert NotOwnedOnRecord(target);
        if (_detect(target) != OwnershipKind.NONE) revert StillOwned(target);
        _unrecord(target);
        ++_state;
        emit ContractForgotten(target);
    }

    function ownedContracts() external view returns (address[] memory) {
        return _owned;
    }

    function ownershipOf(address target) external view returns (OwnershipKind) {
        return _ownedKind[target];
    }

    // ───────────────────────── handlers and interfaces ─────────────────────────

    /// @notice The holder maps a selector the account does not implement to a handler (address(0) removes).
    ///         The account `staticcall`s the handler with the calldata plus the original caller appended.
    function setHandler(bytes4 selector, address handler) external nonReentrant {
        address holder = _requireHolder();
        _handlers[holder][selector] = handler;
        ++_state;
        emit HandlerSet(holder, selector, handler);
    }

    function handlerOf(bytes4 selector) external view returns (address) {
        return _handlers[owner()][selector];
    }

    /// @notice The holder declares an extra interface id for `supportsInterface` (e.g. one a handler serves).
    function declareInterface(bytes4 interfaceId, bool supported) external nonReentrant {
        address holder = _requireHolder();
        _interfaces[holder][interfaceId] = supported;
        ++_state;
        emit InterfaceDeclared(holder, interfaceId, supported);
    }

    /// @dev Unknown selectors go to the holder's handler, read-only. Plain ETH arrives through `receive`.
    fallback() external {
        address handler = _handlers[owner()][msg.sig];
        if (handler == address(0)) revert NoHandler(msg.sig);
        (bool ok, bytes memory ret) = handler.staticcall(abi.encodePacked(msg.data, msg.sender));
        assembly {
            switch ok
            case 0 { revert(add(ret, 0x20), mload(ret)) }
            default { return(add(ret, 0x20), mload(ret)) }
        }
    }

    function supportsInterface(bytes4 interfaceId) external view override returns (bool) {
        return interfaceId == type(IERC165).interfaceId
            || interfaceId == type(IERC6551Account).interfaceId
            || interfaceId == type(IERC6551Executable).interfaceId
            || interfaceId == type(IERC1271).interfaceId
            || interfaceId == type(IERC721Receiver).interfaceId
            || interfaceId == type(IERC1155Receiver).interfaceId
            || _interfaces[owner()][interfaceId];
    }

    // ───────────────────────── receiving ─────────────────────────

    /// @notice Accepts any ERC-721 except its own bound token: an account that held its own token could
    ///         never be controlled again. Note: a sealed iNFT moves by `transferWithSealedKey`, which makes
    ///         no receiver call, so this guard cannot see that path; front-ends must refuse it.
    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external view override returns (bytes4) {
        (uint256 chainId, address tokenContract, uint256 boundId) = token();
        if (chainId == block.chainid && msg.sender == tokenContract && tokenId == boundId) revert OwnTokenRefused();
        return IERC721Receiver.onERC721Received.selector;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure override returns (bytes4) {
        return IERC1155Receiver.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        pure
        override
        returns (bytes4)
    {
        return IERC1155Receiver.onERC1155BatchReceived.selector;
    }

    // ───────────────────────── internals ─────────────────────────

    function _requireHolder() internal view returns (address holder) {
        if (address(this) == _implementation) revert ImplementationOnly();
        holder = owner();
        if (holder == address(0) || msg.sender != holder) revert NotHolder(msg.sender);
    }

    function _permitted(address holder, address module, address target, bytes4 selector) internal view returns (bool) {
        mapping(address => mapping(bytes4 => uint64)) storage g = _grants[holder][module];
        return g[target][selector] > block.timestamp
            || g[target][ANY_SELECTOR] > block.timestamp
            || g[ANY_TARGET][selector] > block.timestamp
            || g[ANY_TARGET][ANY_SELECTOR] > block.timestamp;
    }

    function _checkOwnedTarget(address target) internal view {
        (, address tokenContract,) = token();
        // Not nothing, not itself, not the contract of its own token: owning that would loop control back.
        if (target == address(0) || target == address(this) || target == tokenContract) revert BadOwnedTarget(target);
    }

    /// @dev Which ownership model, if any, says this account owns `target`. Read-only and gas-capped.
    function _detect(address target) internal view returns (OwnershipKind) {
        (bool ok, address o) = _readAddress(target, OWNER_SEL);
        if (ok && o == address(this)) return OwnershipKind.OWNABLE;
        if (_hasAdminRole(target, address(this))) return OwnershipKind.ACCESS_CONTROL;
        return OwnershipKind.NONE;
    }

    /// @dev staticcall a no-argument getter returning an address; copies at most 32 bytes of the answer.
    function _readAddress(address target, bytes4 selector) internal view returns (bool ok, address value) {
        uint256 g = VIEW_GAS;
        assembly {
            let ptr := mload(0x40)
            mstore(ptr, selector)
            let success := staticcall(g, target, ptr, 4, ptr, 0x20)
            if and(success, iszero(lt(returndatasize(), 0x20))) {
                let word := mload(ptr)
                if iszero(shr(160, word)) {
                    ok := 1
                    value := word
                }
            }
        }
    }

    /// @dev hasRole(DEFAULT_ADMIN_ROLE, who), gas-capped, at most 32 bytes copied.
    function _hasAdminRole(address target, address who) internal view returns (bool yes) {
        bytes memory data = abi.encodeWithSelector(HAS_ROLE_SEL, bytes32(0), who);
        uint256 g = VIEW_GAS;
        assembly {
            let success := staticcall(g, target, add(data, 0x20), mload(data), 0x00, 0x20)
            yes := and(success, and(iszero(lt(returndatasize(), 0x20)), eq(mload(0x00), 1)))
        }
    }

    /// @dev A state-changing call on an owned contract. Copies none of its return data and never bubbles it,
    ///      so a hostile contract cannot return-bomb the account or forge the account's own errors.
    function _ownershipCall(address target, bytes memory data) internal {
        bool success;
        assembly {
            success := call(gas(), target, 0, add(data, 0x20), mload(data), 0, 0)
        }
        if (!success) revert OwnershipCallFailed(target, bytes4(data));
    }

    function _isOwnershipSelector(bytes4 s) internal pure returns (bool) {
        return s == TRANSFER_SEL || s == RENOUNCE_SEL || s == ACCEPT_SEL
            || s == GRANT_SEL || s == REVOKE_SEL || s == RENOUNCE_ROLE_SEL;
    }

    function _record(address target, OwnershipKind kind) internal {
        _owned.push(target);
        _ownedIndex[target] = _owned.length;
        _ownedKind[target] = kind;
    }

    function _unrecord(address target) internal {
        uint256 index = _ownedIndex[target];
        uint256 last = _owned.length;
        if (index != last) {
            address moved = _owned[last - 1];
            _owned[index - 1] = moved;
            _ownedIndex[moved] = index;
        }
        _owned.pop();
        delete _ownedIndex[target];
        delete _ownedKind[target];
    }

    function _call(address to, uint256 value, bytes calldata data) internal returns (bytes memory ret) {
        bool ok;
        (ok, ret) = to.call{value: value}(data);
        if (!ok) {
            assembly {
                revert(add(ret, 0x20), mload(ret))
            }
        }
        emit Executed(msg.sender, to, value, data.length >= 4 ? bytes4(data[:4]) : NO_SELECTOR);
    }
}
