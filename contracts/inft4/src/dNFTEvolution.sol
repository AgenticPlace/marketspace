// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

interface IDnftInft {
    function ownerOf(uint256 tokenId) external view returns (address);
}

interface IDnftEvolution {
    function accountOf(uint256 tokenId) external view returns (address);
    function versionCount(uint256 tokenId) external view returns (uint256);
    function current(uint256 tokenId)
        external
        view
        returns (uint256 version, bytes32 contentRoot, string memory storageURI, bytes32 sealedKeyHash, bool keyCurrent);
}

/// @title  dNFTEvolution — an iNFT's evolution, shown as a dynamic NFT its own account holds
/// @notice iNFT_7857 fixes an agent's genesis for ever, and iNFTEvolution records what it becomes. This contract
///         makes that visible to anything that understands an NFT: one token per iNFT, with the same token id,
///         whose metadata is built on chain from the agent's current version and so changes each time the agent
///         evolves (ERC-4906 tells indexers to read it again).
///
///         The token is minted to the iNFT's own account and never moves (ERC-5192: locked). The account goes
///         with the iNFT, so the evolution token goes with it too: whoever holds the iNFT holds its history.
///         Anyone may mint an iNFT's token, once, and anyone may call `refresh`; neither can change what the
///         metadata says, which only iNFTEvolution decides.
///
/// @dev    Ownerless and immutable. It reads iNFT_7857 and iNFTEvolution and changes neither.
contract dNFTEvolution is ERC721 {
    using Strings for uint256;

    error Bound();
    error NoSuchAgent(uint256 tokenId);

    /// @dev ERC-4906
    event MetadataUpdate(uint256 _tokenId);
    /// @dev ERC-5192
    event Locked(uint256 tokenId);

    IDnftInft public immutable inft;
    IDnftEvolution public immutable evolution;

    constructor(address inft_, address evolution_) ERC721("iNFT Evolution", "dEVO") {
        inft = IDnftInft(inft_);
        evolution = IDnftEvolution(evolution_);
    }

    /// @notice Mint the evolution token of iNFT `tokenId` to that iNFT's own account. Once per iNFT.
    function mint(uint256 tokenId) external {
        if (inft.ownerOf(tokenId) == address(0)) revert NoSuchAgent(tokenId);
        _mint(evolution.accountOf(tokenId), tokenId);
        emit Locked(tokenId);
        emit MetadataUpdate(tokenId);
    }

    /// @notice Tell indexers the metadata changed. Call after the agent evolves; harmless at any other time.
    function refresh(uint256 tokenId) external {
        _requireOwned(tokenId);
        emit MetadataUpdate(tokenId);
    }

    /// @notice ERC-5192: the token never leaves the iNFT's account.
    function locked(uint256 tokenId) external view returns (bool) {
        _requireOwned(tokenId);
        return true;
    }

    /// @notice The agent's current version (0 = still the genesis).
    function versionOf(uint256 tokenId) external view returns (uint256) {
        _requireOwned(tokenId);
        return evolution.versionCount(tokenId);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from != address(0)) revert Bound(); // only the mint moves it
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        (uint256 version, bytes32 root, string memory uri,, bool keyCurrent) = evolution.current(tokenId);
        string memory json = string.concat(
            '{"name":"iNFT #', tokenId.toString(), " evolution, version ", version.toString(),
            '","description":"What this agent is now. Version 0 is its genesis; each later version is an evolution recorded in iNFTEvolution.",',
            '"attributes":[{"trait_type":"version","display_type":"number","value":', version.toString(),
            '},{"trait_type":"content root","value":"', Strings.toHexString(uint256(root), 32),
            '"},{"trait_type":"storage","value":"', _escape(uri),
            '"},{"trait_type":"key current","value":"', keyCurrent ? "yes" : "no", '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    /// @dev JSON-escape a holder-written string: quotes and backslashes are escaped, control bytes dropped.
    function _escape(string memory s) private pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(b.length * 2);
        uint256 n;
        for (uint256 i; i < b.length; ++i) {
            bytes1 ch = b[i];
            if (ch < 0x20) continue;
            if (ch == '"' || ch == "\\") out[n++] = "\\";
            out[n++] = ch;
        }
        assembly {
            mstore(out, n)
        }
        return string(out);
    }

    function supportsInterface(bytes4 id) public view override returns (bool) {
        return id == 0x49064906 || id == 0xb45a3c0e || super.supportsInterface(id); // ERC-4906, ERC-5192
    }
}
