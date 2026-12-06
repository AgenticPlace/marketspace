// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title FreeNames: the resolver of a parent name whose free subnames are kept off chain
/// @notice Set as the resolver of PARENT (for example bankon.eth). A lookup for PARENT itself is answered on chain
///         by the resolver that held its records before, which must itself take ENSIP-10 resolve(name, data) calls. A lookup for a subname that has no entry in the registry
///         is sent to a gateway (ERC-3668, CCIP-Read) and the answer is accepted only when `signer` signed it.
///
///         What this contract fixes, whatever the gateway says:
///         - only one label directly under PARENT is served, never a name beneath a subname;
///         - the label has at least MIN_LENGTH characters, each a-z or 0-9.
///         So a short name can never be given away by the gateway, or by whoever holds its key.
///
///         A subname that is registered in the registry with its own resolver never reaches this contract: the
///         Universal Resolver uses the deepest resolver it finds. Free names can therefore be edited and removed by
///         the gateway's operator, while a paid, registered name is out of this contract's reach.
contract FreeNames {
    error OffchainLookup(address sender, string[] urls, bytes callData, bytes4 callbackFunction, bytes extraData);
    error NotServed();
    error AnswerExpired();
    error WrongSigner();
    error NotOwner();
    error ZeroAddress();

    event SignerSet(address indexed signer);
    event GatewaysSet(string[] urls);
    event OwnerOffered(address indexed to);
    event OwnerSet(address indexed owner);

    bytes32 public immutable PARENT_HASH; // keccak256 of PARENT in DNS wire format
    address public immutable ONCHAIN;     // the resolver that answers for PARENT itself
    uint256 public immutable MIN_LENGTH;
    uint256 private immutable PARENT_LENGTH;

    address public owner;
    address public offeredOwner;
    address public signer;
    string[] private _urls;

    constructor(bytes memory parentDns, address onchain, uint256 minLength, address signer_, string[] memory urls_, address owner_) {
        if (onchain == address(0) || signer_ == address(0) || owner_ == address(0)) revert ZeroAddress();
        PARENT_HASH = keccak256(parentDns);
        PARENT_LENGTH = parentDns.length;
        ONCHAIN = onchain;
        MIN_LENGTH = minLength;
        signer = signer_;
        for (uint256 i; i < urls_.length; ++i) _urls.push(urls_[i]);
        owner = owner_;
        emit SignerSet(signer_);
        emit GatewaysSet(urls_);
        emit OwnerSet(owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function urls() external view returns (string[] memory) {
        return _urls;
    }

    /// @notice True when `name` (DNS wire format) is a free name this contract sends to the gateway.
    function served(bytes calldata name) public view returns (bool) {
        if (name.length == 0) return false;
        uint256 len = uint8(name[0]);
        if (len < MIN_LENGTH || name.length != 1 + len + PARENT_LENGTH) return false;
        if (keccak256(name[1 + len:]) != PARENT_HASH) return false;
        for (uint256 i = 1; i <= len; ++i) {
            bytes1 ch = name[i];
            if (!((ch >= 0x61 && ch <= 0x7a) || (ch >= 0x30 && ch <= 0x39))) return false;
        }
        return true;
    }

    /// @notice ENSIP-10 entry point.
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory) {
        if (keccak256(name) == PARENT_HASH) {
            // The resolver that holds PARENT's own records is asked the same question, name and all.
            (bool ok, bytes memory out) = ONCHAIN.staticcall(abi.encodeWithSelector(this.resolve.selector, name, data));
            if (!ok) {
                assembly {
                    revert(add(out, 32), mload(out))
                }
            }
            return abi.decode(out, (bytes));
        }
        if (!served(name)) revert NotServed();
        bytes memory request = abi.encodeWithSelector(this.resolve.selector, name, data);
        revert OffchainLookup(address(this), _urls, request, this.answer.selector, request);
    }

    /// @notice The hash the gateway signs for one answer.
    function answerHash(bytes memory request, bytes memory result, uint64 expires) public view returns (bytes32) {
        return keccak256(abi.encodePacked(hex"1900", address(this), block.chainid, expires, keccak256(request), keccak256(result)));
    }

    /// @notice ERC-3668 callback: `response` is abi.encode(result, expires, signature).
    function answer(bytes calldata response, bytes calldata request) external view returns (bytes memory) {
        (bytes memory result, uint64 expires, bytes memory sig) = abi.decode(response, (bytes, uint64, bytes));
        if (expires < block.timestamp) revert AnswerExpired();
        if (sig.length != 65) revert WrongSigner();
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(sig, 32))
            s := mload(add(sig, 64))
            v := byte(0, mload(add(sig, 96)))
        }
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) revert WrongSigner();
        address who = ecrecover(answerHash(request, result, expires), v, r, s);
        if (who == address(0) || who != signer) revert WrongSigner();
        return result;
    }

    function setSigner(address signer_) external onlyOwner {
        if (signer_ == address(0)) revert ZeroAddress();
        signer = signer_;
        emit SignerSet(signer_);
    }

    function setGateways(string[] calldata urls_) external onlyOwner {
        delete _urls;
        for (uint256 i; i < urls_.length; ++i) _urls.push(urls_[i]);
        emit GatewaysSet(urls_);
    }

    function offerOwner(address to) external onlyOwner {
        offeredOwner = to;
        emit OwnerOffered(to);
    }

    function acceptOwner() external {
        if (msg.sender != offeredOwner) revert NotOwner();
        owner = msg.sender;
        offeredOwner = address(0);
        emit OwnerSet(msg.sender);
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0x9061b923; // ERC-165, IExtendedResolver
    }
}
